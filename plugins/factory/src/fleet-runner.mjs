import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { open, rename, rm } from "node:fs/promises";
import { dirname, isAbsolute } from "node:path";
import { artifactCountFailure } from "./fleet-artifacts.mjs";
import { pullRequestsInEvidence } from "./fleet-display.mjs";
import { fleetDiagnostic, invocationReceipt, notLaunched } from "./fleet-receipt.mjs";
import { leaseMs, legacyLeaseMs } from "./fleet-claims.mjs";
import { repairProfile as repairProfiles, reviewProfile } from "./fleet-manager-repair.mjs";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const states = ["claiming", "preparing", "running", "waiting", "finishing"];
const maxJournalBytes = 64 * 1024;
const failed = "TASK_STATE_FAILED";
const canceled = "TASK_STATE_CANCELED";
const submitted = "TASK_STATE_SUBMITTED";
const isId = (value) => typeof value === "string" && uuid.test(value);

function identity(record) {
  return { taskId: record.taskId, attemptId: record.attemptId };
}

function validJournal(record) {
  return record?.version === 1 && states.includes(record.phase) &&
    isId(record.taskId) && isId(record.attemptId) &&
    (["claiming", "preparing", "finishing"].includes(record.phase) || isId(record.admissionId)) &&
    (record.phase !== "waiting" || isId(record.questionId)) &&
    (record.phase !== "finishing" || validSettlement(record));
}

function validSettlement(record) {
  const { settlement } = record;
  const invocation = invocationReceipt.safeParse(settlement?.invocation).data;
  return invocation?.admissionId === (record.admissionId ?? null) &&
    [failed, canceled, "TASK_STATE_COMPLETED", submitted].includes(settlement.outcome);
}

async function loadJournal(path) {
  const flags = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;
  const file = await open(path, flags).catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!file) return null;
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.uid !== process.getuid() || (stat.mode & 0o077) || stat.size > maxJournalBytes)
      throw new Error("Unsafe Factory runner journal.");
    const record = JSON.parse(await file.readFile("utf8"));
    if (!validJournal(record)) throw new Error("Invalid Factory runner journal.");
    return record;
  } finally {
    await file.close();
  }
}

async function syncDirectory(path) {
  const handle = await open(dirname(path), "r");
  try { await handle.sync(); } finally { await handle.close(); }
}

async function writeJournal(path, record, reserve = false) {
  const temporary = reserve ? path : `${path}.${randomUUID()}.tmp`;
  const handle = await open(temporary, "wx", 0o600);
  try {
    await handle.writeFile(JSON.stringify(record));
    await handle.sync();
  } finally {
    await handle.close();
  }
  if (!reserve) await rename(temporary, path);
  await syncDirectory(path);
}

function answerFor(snapshot, record) {
  const answer = snapshot.answer;
  if (snapshot.task?.state !== "TASK_STATE_WORKING" || !answer ||
      snapshot.task.answerId !== answer.messageId || answer.replyTo !== record.questionId ||
      answer.messageId === record.answerId || typeof answer.text !== "string")
    return null;
  return answer;
}

function questionText(output) {
  const text = output?.result?.question;
  if (output?.result?.outcome !== "needs_input" || !output.sessionId ||
      typeof text !== "string" || !text.trim() || Buffer.byteLength(text) > 64 * 1024)
    return null;
  return text;
}

function artifactCountExceeded(output) {
  return output?.diagnosticCode === "executor_invocation_failed" && output.result?.summary === artifactCountFailure;
}

function resultFor(output) {
  const result = output?.result;
  if (output?.diagnosticCode === "deadline_reached")
    return { summary: "Worker reached its invocation deadline. Any returned artifacts are partial.", diagnosticCode: "deadline_reached", artifacts: result?.artifacts ?? [] };
  if (result?.outcome !== "completed") {
    const diagnosticCode = fleetDiagnostic.safeParse(output?.diagnosticCode).data;
    const summary = artifactCountExceeded(output) ? artifactCountFailure : "Worker did not complete the task.";
    return { summary, ...(diagnosticCode && { diagnosticCode }) };
  }
  const summary = typeof result.summary === "string" ? result.summary.slice(0, 8192) : "";
  const pullRequests = pullRequestsInEvidence(result.evidence);
  return { summary, ...(Array.isArray(result.artifacts) && { artifacts: result.artifacts }),
    ...(pullRequests.length && { pullRequests }) };
}

function verifiedInvocation(record, output) {
  if (output?.terminationVerified !== true) return undefined;
  const invocation = invocationReceipt.safeParse(output.invocation).data;
  if (invocation?.admissionId === record.admissionId) return invocation;
}

function finishIdentity(record) {
  return record.admissionId ? { admissionId: record.admissionId } : {};
}

// One supervised process owns this journal and slot. RPC deadlines and process
// termination are the caller's responsibility. The runner never replays a spawn.
export function createFleetRunner({ call, execute, prepare, recover = async () => false, cleanupInputs, journalPath, capacity = () => 1, quotaObservation, checkLaunchQuota, repairProfile }) {
  if (!isAbsolute(journalPath)) throw new Error("Factory runner journal path must be absolute.");
  if (repairProfile !== undefined && !repairProfiles.safeParse(repairProfile).success)
    throw new Error("Factory runner does not support this repair profile.");
  const capabilities = repairProfile
    ? { repairProfile, ...(repairProfile === reviewProfile && { privateInputs: true }) }
    : cleanupInputs ? { privateInputs: true } : {};
  let busy = false;
  let stopping = false;
  let active;
  let pendingQuestion;
  let leaseDeadline = -Infinity;
  let leaseTimer;

  const leaseIsCurrent = () => performance.now() < leaseDeadline;

  function expireLease() {
    if (!active || (active.done && active.completedAt < leaseDeadline)) return;
    active.stopReason ??= "lease-expired";
    active.controller.abort();
  }

  function checkLeaseBoundary() {
    if (!leaseIsCurrent()) expireLease();
  }

  function markDone(run) {
    run.completedAt = performance.now();
    run.done = true;
  }

  async function renew(record) {
    // Measure from before the RPC, so latency and wall-clock skew cannot add
    // time to what the service actually granted.
    const startedAt = performance.now();
    const reply = await call("renew", identity(record));
    checkLeaseBoundary();
    if (reply?.renewed !== true) return false;
    // Older services omit the duration and can only grant the original lease.
    const duration = reply.leaseMs === undefined ? legacyLeaseMs : reply.leaseMs;
    if (!Number.isSafeInteger(duration) || duration < legacyLeaseMs || duration > leaseMs) return false;
    leaseDeadline = startedAt + duration - 1_000;
    clearTimeout(leaseTimer);
    leaseTimer = setTimeout(expireLease, Math.max(0, leaseDeadline - performance.now()));
    leaseTimer.unref?.();
    return leaseIsCurrent();
  }

  async function forget() {
    await rm(journalPath, { force: true });
    await syncDirectory(journalPath);
    active = undefined;
    pendingQuestion = undefined;
    clearTimeout(leaseTimer);
    leaseDeadline = -Infinity;
  }

  async function finish(record, outcome, result, cleanupVerified, invocation) {
    // A restarted review cannot re-establish the exact sealed-input proof.
    const clearReview = outcome === "TASK_STATE_COMPLETED" && invocation?.profile === reviewProfile;
    if (cleanupVerified && invocation && !clearReview) {
      // A process can die after the receipt is ready but before Firestore commits.
      const next = { ...record, phase: "finishing", settlement: { outcome, result, invocation } };
      await writeJournal(journalPath, next);
    }
    return postFinish(record, outcome, result, cleanupVerified, invocation);
  }

  async function postFinish(record, outcome, result, cleanupVerified, invocation) {
    if (cleanupVerified && record.inputSource && !await cleanupInputs(record.admissionId, identity(record), record.inputSource))
      return "held";
    const receipt = invocation ? { ...finishIdentity(record), invocation } : {};
    const reply = await call("finish", { ...identity(record), outcome, result, cleanupVerified, ...receipt });
    if (cleanupVerified && reply?.settled === true) {
      await forget();
      return "settled";
    }
    return "held";
  }

  function finishBeforeLaunch(record, outcome, summary, diagnosticCode) {
    return finish(record, outcome, { summary, ...(diagnosticCode ? { diagnosticCode } : {}) }, true, notLaunched(record.admissionId));
  }

  async function claudeContinuationGate(record, task) {
    try { await checkLaunchQuota(task.selection); }
    catch { return "waiting"; }
    const current = await observeLease(record);
    if (current.task?.attempt?.id !== record.attemptId) return "held";
    if (current.task.cancelRequestedAt != null) return finishWaiting(record, task, canceled, "Canceled while waiting for quota.");
    if (!current.renewed) return finishExpired(record, current.task);
    return null;
  }

  async function start(record, task, prompt, answerId = null) {
    if (task.selection?.provider === "claude" && answerId && !stopping && leaseIsCurrent()) {
      const gated = await claudeContinuationGate(record, task);
      if (gated) return gated;
    }
    const admissionId = randomUUID();
    const resume = answerId ? record.admissionId : null;
    const next = { ...record, phase: "running", admissionId, answerId };
    if (task.inputs?.length) next.inputSource = { project: task.source.project, checkout: task.source.checkout };
    delete next.invocation;
    await writeJournal(journalPath, next);
    if (stopping)
      return finishBeforeLaunch(next, failed, "Runner stopped before launching the worker.");
    if (!leaseIsCurrent())
      return finishBeforeLaunch(next, failed, "Runner lease expired before launching the worker.");
    const controller = new AbortController();
    const run = { controller, done: false, output: null, stopReason: null };
    active = run;
    Promise.resolve()
      .then(() => execute({ task, admissionId, resume, prompt, signal: controller.signal }))
      .then((output) => { run.output = output; }, () => {})
      .finally(() => markDone(run));
    return "running";
  }

  async function prepareSource(record, task) {
    const next = { ...record, phase: "preparing" };
    await writeJournal(journalPath, next);
    if (!leaseIsCurrent())
      return finishBeforeLaunch(next, failed, "Runner lease expired before preparing source.");
    const run = { controller: new AbortController(), done: false, output: false, stopReason: null };
    active = run;
    Promise.resolve()
      .then(() => prepare(task, run.controller.signal))
      .then((ready) => { run.output = ready === true; run.quotaHeld = ready?.quotaHeld === true; run.diagnosticCode = fleetDiagnostic.safeParse(ready?.diagnosticCode).data; }, () => {})
      .finally(() => markDone(run));
    return "preparing";
  }

  async function drivePreparing(record, task) {
    if (active && !active.done) return "preparing";
    if (task.cancelRequestedAt != null)
      return finishBeforeLaunch(record, canceled, "Canceled before launching the worker.");
    if (active?.quotaHeld && !active.stopReason)
      return finishBeforeLaunch(record, submitted, "Waiting for fresh Claude gateway quota.");
    if (!active?.output || active.stopReason || stopping)
      return finishBeforeLaunch(record, failed, "Studio source preparation failed or was interrupted before launch.", active?.diagnosticCode);
    return start(record, task, task.brief.text);
  }

  function abort(reason) {
    if (!active || active.done) return;
    active.stopReason ??= reason;
    active.controller.abort();
  }

  async function sendQuestion(record) {
    const reply = await call("question", {
      ...identity(record), questionId: record.questionId, text: pendingQuestion,
    });
    if (reply?.reason) return "held";
    pendingQuestion = undefined;
    return "waiting";
  }

  async function completeTurn(record, task) {
    const { output, stopReason } = active;
    if (output?.terminationVerified !== true)
      return recoverTurn(record, task, !stopReason && !stopping && task.cancelRequestedAt == null);
    const invocation = verifiedInvocation(record, output);
    if (task.cancelRequestedAt != null)
      return finish(record, canceled, { summary: "Worker stopped after cancellation." }, true, invocation);
    if (stopReason)
      return finish(record, failed, { summary: "Worker stopped after losing runner authority." }, true, invocation);
    const question = task.repairWorker ? undefined : questionText(output);
    if (question) {
      const next = { ...record, phase: "waiting", questionId: randomUUID(), invocation };
      await writeJournal(journalPath, next);
      active = undefined;
      pendingQuestion = question;
      return sendQuestion(next);
    }
    const outcome = output.result?.outcome === "completed" ? "TASK_STATE_COMPLETED" : failed;
    return finish(record, outcome, resultFor(output), true, invocation);
  }

  async function recoverTurn(record, task, restoreOutput = false) {
    const remaining = Math.floor(leaseDeadline - performance.now());
    const restore = restoreOutput && remaining > 0 ? recoveryAuthority(remaining) : undefined;
    const recovered = await recover(record.admissionId, task, restore);
    const proven = recovered === true || recovered?.terminationVerified === true;
    const invocation = verifiedInvocation(record, recovered);
    const completed = recovered?.result?.outcome === "completed";
    if (restore?.canPublish() && invocation?.launch === "session" && (completed || artifactCountExceeded(recovered)))
      return finish(record, completed ? "TASK_STATE_COMPLETED" : failed, resultFor(recovered), true, invocation);
    return finish(record, failed, {
      summary: proven ? "Recovered verified worker cleanup after supervision was interrupted." : "Worker termination could not be verified.",
    }, proven, invocation);
  }

  function recoveryAuthority(remaining) {
    const signal = AbortSignal.timeout(remaining);
    return { signal, canPublish: () => !signal.aborted && leaseIsCurrent() && !stopping };
  }

  async function driveRunning(record, task) {
    if (!active) return recoverTurn(record, task);
    if (task.cancelRequestedAt != null) abort("canceled");
    if (active.done) return completeTurn(record, task);
    return "running";
  }

  async function driveWaiting(record, snapshot) {
    const { task } = snapshot;
    if (task.cancelRequestedAt != null)
      return finishWaiting(record, task, canceled, "Canceled while waiting for input.");
    const answer = answerFor(snapshot, record);
    if (answer) return stopping ? "waiting" : start(record, task, answer.text, answer.messageId);
    if (pendingQuestion) return sendQuestion(record);
    if (task.state === "TASK_STATE_INPUT_REQUIRED" && task.questionId === record.questionId)
      return "waiting";
    return finishWaiting(record, task, failed, "Worker question could not be recovered.");
  }

  async function finishWaiting(record, task, outcome, summary) {
    const invocation = invocationReceipt.safeParse(record.invocation).data;
    if (invocation?.admissionId === record.admissionId) return finish(record, outcome, { summary }, true, invocation);
    const recovered = await recover(record.admissionId, task);
    return finish(record, outcome, { summary }, true, verifiedInvocation(record, recovered));
  }

  async function finishExpired(record, task) {
    const summary = "Runner lease could not be renewed.";
    if (record.phase === "preparing") return finishBeforeLaunch(record, failed, summary);
    if (record.phase === "waiting") return finishWaiting(record, task, failed, summary);
    const output = active?.output?.terminationVerified === true ? active.output : await recover(record.admissionId, task);
    const proven = output === true || output?.terminationVerified === true;
    return finish(record, failed, { summary }, proven, verifiedInvocation(record, output));
  }

  async function observeLease(record) {
    const snapshot = await call("inspect", identity(record));
    checkLeaseBoundary();
    if (snapshot?.task?.attempt?.id !== record.attemptId) return snapshot;
    if (snapshot.task.cancelRequestedAt != null) abort("canceled");
    const renewed = await renew(record);
    // A successful grant can arrive after a later cancellation. Re-read before
    // launching from source preparation or resuming from a saved answer.
    const current = renewed && record.phase !== "running"
      ? await call("inspect", identity(record))
      : snapshot;
    checkLeaseBoundary();
    if (current?.task?.cancelRequestedAt != null) abort("canceled");
    return { ...current, renewed: renewed && leaseIsCurrent() };
  }

  async function drive(record) {
    let snapshot;
    try {
      snapshot = await observeLease(record);
    } catch (error) {
      if (error?.retryable === true && active && !active.stopReason && leaseIsCurrent()) return "reconciling";
      abort("lost-contact");
      throw error;
    }
    try {
      if (!snapshot?.task?.attempt && snapshot?.task?.lastAttempt?.id === record.attemptId) {
        await forget();
        return "settled";
      }
      if (snapshot?.task?.attempt?.id !== record.attemptId) {
        abort("lost-attempt");
        return "held";
      }
      if (!snapshot.renewed) {
        abort("lost-lease");
        if (active && !active.done) return "held";
        return finishExpired(record, snapshot.task);
      }
      if (record.phase === "preparing") return drivePreparing(record, snapshot.task);
      return record.phase === "running"
        ? await driveRunning(record, snapshot.task)
        : await driveWaiting(record, snapshot);
    } catch (error) {
      abort("lost-contact");
      throw error;
    }
  }

  async function claim(record, recovered) {
    const reply = await call("claim", { ...identity(record), ...capabilities });
    if (reply?.reason === "lease-expired" || reply?.reason === "attempt-held")
      return finishBeforeLaunch(record, failed, "Runner recovered an attempt that never launched.");
    if (reply?.reason) {
      await forget();
      return "idle";
    }
    if (reply?.attempt?.id !== record.attemptId) throw new Error("Invalid Factory claim response.");
    if (recovered || reply.replay || stopping)
      return finishBeforeLaunch(record, failed, "Runner recovered an attempt that never launched.");
    const renewed = await renew(record);
    const { task } = await call("inspect", identity(record));
    if (task?.attempt?.id !== record.attemptId) return "held";
    if (task.cancelRequestedAt != null)
      return finishBeforeLaunch(record, canceled, "Canceled before launching the worker.");
    if (task.state !== "TASK_STATE_WORKING") return "held";
    if (!renewed || !leaseIsCurrent())
      return finishBeforeLaunch(record, failed, "Runner lease expired before launch.");
    if (prepare && task.source?.checkout === "git") return prepareSource(record, task);
    return start(record, task, task.brief.text);
  }

  function driveJournal(record) {
    if (record.phase === "claiming") return claim(record, true);
    if (record.phase === "finishing") {
      const { outcome, result, invocation } = record.settlement;
      return postFinish(record, outcome, result, true, invocation);
    }
    return drive(record);
  }

  async function tick() {
    if (busy) return "busy";
    busy = true;
    try {
      const record = await loadJournal(journalPath);
      if (record) return await driveJournal(record);
      const free = stopping ? 0 : await capacity();
      const available = Number.isSafeInteger(free) && free > 0;
      const quota = quotaObservation?.();
      const { tasks } = await call("heartbeat", { available, capacity: available ? free : 0,
        ...(quota ? { quota } : {}), ...capabilities });
      if (!available || !tasks?.length) return "idle";
      for (const taskId of tasks) {
        if (!isId(taskId)) throw new Error("Invalid Factory task candidate.");
        const next = { version: 1, taskId, attemptId: randomUUID(), phase: "claiming" };
        await writeJournal(journalPath, next, true);
        const state = await claim(next, false);
        if (state !== "idle") return state;
      }
      return "idle";
    } finally {
      busy = false;
    }
  }

  return {
    tick,
    stop() { stopping = true; abort("stopping"); },
  };
}
