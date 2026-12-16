// Explicit unattended admission is separate from desktop task/permission discovery.
import { z } from 'zod';
import { constants } from 'node:fs';
import { access, link, mkdir, open, readFile, realpath, rm, stat } from 'node:fs/promises';
import { join, dirname, isAbsolute, relative } from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn, execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { homedir } from 'node:os';
import { home, modelIdPattern, MOVING_MODEL_ALIASES, secretRef, codexPermission, withoutReferencedSecrets, workerSpeed } from './config.mjs';
import { checkCodex, codexArgs, applyCodexEvent } from './codex-exec.mjs';
import { workerHandoff } from './handoff.mjs';
import { checkClaude, claudeArgs, applyClaudeEvent } from './claude.mjs';
import { claudeOverage } from './fleet-claude.mjs';
import { atomic, readJSON, key } from './store.mjs';
import { materializeInputs, privateInputPrompt, removeInputs } from './fleet-input-files.mjs';
import { managerClaudeArgs, managerDecision, managerEnrollment, managerPacket, managerProfile, managerProject, managerRequest, managerRunSeconds, matchesManagerSource } from './fleet-manager-triage.mjs';
import { assertInspectionRoute, inspectionCodexArgs, inspectionConfig, inspectionProfile, prepareInspection } from './fleet-inspection.mjs';
import { implementationProfile, repairProfile, reviewProfile } from './fleet-manager-repair.mjs';
import { assertRepairRoute, assertReviewInvocation, loadReviewBuilder, repairInputDigest, repairPacket, repairTurnPatch, repairWorkerConfig,
  reviewPacket, reviewTurnVerdict } from './fleet-repair-worker.mjs';

import { workspaceHost, enrolledWorkspace, singleProjectCredentials, credentialEnrollment, checkoutSingleProjectCredentials, operatorControls } from './fleet-workspace-checkout.mjs';

const gatewaySchema = provider => z.strictObject({
  name: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),
  provider: z.literal(provider),
  baseUrl: z.string().url(),
  keyRef: secretRef,
});
const fixedModel = z.string().regex(modelIdPattern).refine(v => !MOVING_MODEL_ALIASES.has(v.toLowerCase()));
const schema = z.strictObject({
  version: z.literal(1),
  jobId: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),
  cwd: z.string().refine(isAbsolute),
  gateway: gatewaySchema('codex'),
  model: fixedModel,
  effort: z.enum(['none', 'low', 'medium', 'high', 'xhigh', 'max']),
  speed: workerSpeed.optional(),
  sandbox: z.enum(['read-only', 'workspace-write', 'danger-full-access']),
  approvalPolicy: z.literal('never'),
  fleetWorkspace: workspaceHost.optional(),
  fleetCredentials: singleProjectCredentials.optional(),
  fleetClaude: z.strictObject({ gateway: gatewaySchema('claude'), model: fixedModel, effort: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).optional() }).optional(),
  fleetManagerTriage: z.strictObject({
    claudeBinary: z.string().refine(isAbsolute),
    enrollment: managerEnrollment.extend({ sourceMirror: z.string().refine(isAbsolute) }).optional(),
  }).optional(),
  fleetManagerRepair: z.strictObject({
    claudeBinary: z.string().refine(isAbsolute),
    enrollment: repairWorkerConfig,
    candidateKit: z.string().refine(isAbsolute).optional(),
  }).optional(),
  fleetInspection: inspectionConfig.optional(),
  maxRunSeconds: z.number().int().min(1).max(28800),
  maxLogBytes: z.number().int().min(256).max(16 * 1024 * 1024),
});
const inside = (root, path) => { const rel = relative(root, path); return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel)); };
async function configAuthority(path) {
  const info = await stat(path);
  if (info.isFile() && info.uid === process.getuid() && !(info.mode & 0o077)) return 'worker';
  if (info.isFile() && info.uid === 0 && !(info.mode & 0o037) && await operatorControls(path))
    return 'operator';
  throw new Error('Configuration must be an owner-only regular file or a protected operator file');
}
function normalizeGateway(gateway) {
  const url = new URL(gateway.baseUrl);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || /["\\\s]/.test(gateway.baseUrl))
    throw new Error('Gateway URL must be an explicit credential-free HTTP(S) endpoint');
  gateway.baseUrl = gateway.baseUrl.replace(/\/+$/, '');
}
export async function readWorkerConfig(path) {
  const configPath = await realpath(path);
  const authority = await configAuthority(configPath);
  let config;
  try { config = schema.parse(JSON.parse(await readFile(configPath, 'utf8'))); }
  catch { throw new Error('Invalid unattended worker configuration'); }
  config.cwd = await realpath(config.cwd);
  await validateWorkerPolicies(config, authority, path === configPath);
  // A service authority file cannot be part of an agent-editable checkout.
  let workspaceRoot;
  try { workspaceRoot = await realpath(execFileSync('git', ['-C', dirname(configPath), 'rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()); } catch {}
  if (workspaceRoot || inside(config.cwd, configPath)) throw new Error('Configuration must be outside workspaces');
  normalizeGateway(config.gateway);
  if (config.fleetClaude) normalizeGateway(config.fleetClaude.gateway);
  return Object.assign(config, { authority });
}
async function validateWorkerPolicies(config, authority, canonical) {
  if (config.fleetWorkspace && authority !== 'operator') throw new Error('Workspace policy requires protected operator configuration');
  if (config.fleetCredentials && (authority !== 'operator' || !canonical || config.fleetWorkspace))
    throw new Error('Single-project credentials require canonical protected operator configuration without a workspace policy');
  if (config.fleetClaude && authority !== 'operator') throw new Error('Fleet Claude requires protected operator configuration');
  if (config.fleetManagerTriage) await validateManagerConfig(config, authority, canonical);
  if (config.fleetManagerRepair) await validateRepairConfig(config, authority, canonical);
  if (config.fleetInspection) validateInspectionPolicy(config, authority, canonical);
}
async function validateRepairConfig(config, authority, canonical) {
  const { claudeBinary, enrollment, candidateKit } = config.fleetManagerRepair;
  if (config.fleetManagerTriage || config.fleetInspection || process.platform !== 'darwin' || !process.getuid() ||
      config.effort === 'none' || (config.speed && config.speed !== 'standard') ||
      !await validPacketConfig(config, authority, canonical, claudeBinary) ||
      !await protectedRepairMirror(enrollment.sourceMirror))
    throw new Error('Manager repair requires a dedicated protected read-only Claude worker');
  const workspace = await stat(config.cwd);
  if (!workspace.isDirectory() || workspace.uid !== process.getuid() || (workspace.mode & 0o077))
    throw new Error('Manager repair checkout root must be worker-private');
  await access(claudeBinary, constants.X_OK);
  await access('/usr/bin/sandbox-exec', constants.X_OK);
  if (enrollment.profile === reviewProfile) {
    if (!candidateKit) throw new Error('Manager review requires an installed candidate kit');
    config.fleetManagerRepair.buildReview = await loadReviewBuilder(candidateKit);
  }
}
async function protectedRepairMirror(mirror) {
  for (const path of [mirror, join(mirror, 'config'), join(mirror, 'objects')])
    if (await realpath(path) !== path || !await operatorControls(path)) return false;
  return true;
}
function validateInspectionPolicy(config, authority, canonical) {
  if (authority !== 'operator' || !canonical || config.sandbox !== 'read-only' ||
      config.fleetWorkspace || config.fleetCredentials || config.fleetClaude || config.fleetManagerTriage)
    throw new Error('Inspection requires a dedicated protected read-only Codex configuration');
}
async function validateManagerConfig(config, authority, canonical) {
  const { claudeBinary, enrollment } = config.fleetManagerTriage;
  if (!await validPacketConfig(config, authority, canonical, claudeBinary))
    throw new Error('Manager triage requires a dedicated protected read-only Claude worker');
  if (enrollment && await realpath(enrollment.sourceMirror) !== enrollment.sourceMirror)
    throw new Error('Manager triage requires a canonical source mirror');
}
async function validPacketConfig(config, authority, canonical, binary) {
  return authority === 'operator' && canonical && config.fleetClaude && config.sandbox === 'read-only' &&
    !config.fleetWorkspace && !config.fleetCredentials && config.maxRunSeconds <= managerRunSeconds &&
    await realpath(binary) === binary && (await stat(binary)).isFile() && await operatorControls(binary);
}

export function assertManagerRoute(config, source, provider, resume, inputs) {
  const worker = config.fleetManagerTriage;
  const scoped = source?.project === managerProject || source?.profile === managerProfile;
  if (!worker && !scoped) return;
  if (!worker || !matchesManagerSource(source, worker.enrollment) || provider !== 'claude' || resume || inputs ||
      (worker.enrollment && !z.number().int().positive().safeParse(source.pr).success))
    throw new Error('Manager triage admission does not match the protected packet route');
}
// The admitted speed reaches only the launch arguments, never the admission binding, so a
// task admitted before an upgrade keeps its continuation and session home. Omitted is Standard.
export function fleetWorkerRoute(config, selection) {
  const route = selection?.provider === 'codex' ? config : config.fleetClaude;
  if (!route || selection?.provider !== route.gateway.provider || selection.gateway !== route.gateway.name || selection.model !== route.model)
    throw new Error('Fleet selection does not match an enrolled worker route');
  const speed = selection.speed ?? 'standard';
  if (!workerSpeed.safeParse(speed).success) throw new Error('Fleet selection names an unsupported speed');
  const effort = route.effort ?? config.effort;
  if (selection.provider === 'claude' && (speed !== 'standard' || effort === 'none'))
    throw new Error('Fleet Claude requires Standard speed and a supported effort');
  return { gateway: route.gateway, effort, model: route.model, speed };
}
export async function enrolledSandbox(config, source) {
  if (config.fleetManagerRepair) return repairSandbox(config, source);
  if (config.fleetManagerTriage) return config.authority === 'operator' &&
    matchesManagerSource(source, config.fleetManagerTriage.enrollment) && process.platform === 'darwin' && process.getuid() !== 0;
  const { sandbox, authority } = config;
  if (sandbox === 'workspace-write') return true;
  if (authority !== 'operator' ||
      source?.checkout !== 'git' || process.getuid() === 0)
    return false;
  if (sandbox !== 'danger-full-access' && !inspectionSandbox(config, source)) return false;
  const info = await stat(homedir());
  return info.isDirectory() && info.uid === process.getuid() && !(info.mode & 0o077);
}
function repairSandbox(config, source) {
  return config.authority === 'operator' && source?.profile === config.fleetManagerRepair.enrollment.profile &&
    config.fleetManagerRepair.enrollment.project === source.project;
}
function inspectionSandbox(config, source) {
  return config.sandbox === 'read-only' && config.fleetInspection?.project === source.project &&
    source.profile === inspectionProfile && process.platform === 'darwin';
}
function assertWorkerInputs(prompt, admissionId) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(admissionId)) throw new Error('Invalid admission UUID');
  if (typeof prompt !== 'string' || !prompt.trim() || Buffer.byteLength(prompt) > 1024 * 1024)
    throw new Error('Prompt must contain 1 to 1048576 bytes');
}
async function workerStateRoot(config) {
  const root = join(home(), 'unattended');
  await mkdir(root, { recursive: true, mode: 0o700 });
  const canonicalRoot = await realpath(root);
  if (inside(config.cwd, canonicalRoot)) throw new Error('Worker state must be outside its workspace');
  const stateInfo = await stat(canonicalRoot);
  if ((stateInfo.mode & 0o077) || stateInfo.uid !== process.getuid()) throw new Error('Worker state must be owner-only');
  return root;
}
// The caller persists this ID before invocation. Exclusive reservation is never
// reclaimed: retrying that operation reads evidence instead of launching again.
async function existingAdmission(directory, admissionId, binding) {
  try {
    await mkdir(directory, { mode: 0o700 });
    return null;
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const existing = await workerResult(admissionId);
    if (JSON.stringify(existing.binding) !== JSON.stringify(binding))
      throw new Error('Admission ID belongs to a different job binding');
    return existing;
  }
}
function legacyBinding(binding) {
  const legacy = { ...binding };
  delete legacy.fleet;
  return legacy;
}
async function continuationSession(resume, binding) {
  if (!/^[0-9a-f-]{36}$/.test(resume)) throw new Error('Invalid continuation admission ID');
  const previous = await workerResult(resume);
  // An upgrade may resume a pre-receipt admission with the checkout's old binding.
  const upgrading = binding.gateway.provider === 'codex' && binding.fleet && !binding.fleet.credentialEnrollment && !previous.binding?.fleet;
  const expected = upgrading ? legacyBinding(binding) : binding;
  if (JSON.stringify(previous.binding) !== JSON.stringify(expected) || !previous.terminationVerified || !previous.sessionId)
    throw new Error('Continuation requires a terminated session with the same job, checkout and gateway binding');
  return { sessionId: previous.sessionId, legacySessionHome: !!(upgrading || previous.legacySessionHome === true), standaloneSpeed: previous.standaloneSpeed };
}
// This branch always resolves the named gateway key. No native authentication path.
async function gatewayEnv(config, root, binding, step) {
  step.summary = 'Gateway credential resolution failed; no fallback';
  const claude = config.gateway.provider === 'claude';
  const keyName = claude ? 'ANTHROPIC_AUTH_TOKEN' : 'OPENAI_API_KEY';
  const checkProvider = claude ? checkClaude : checkCodex;
  let { env } = await checkProvider(config.cwd, undefined, config.gateway);
  if (!env[keyName]?.trim()) throw new Error('Gateway credential is empty; no fallback');
  step.summary = 'Worker preparation failed; no launch.';
  const providerKey = env[keyName];
  env = withoutReferencedSecrets(env, { gateways: [config.gateway] });
  const isolated = {};
  for (const name of ['PATH', 'HOME', 'USER', 'LOGNAME', 'TMPDIR', 'LANG', 'LC_ALL'])
    if (env[name]) isolated[name] = env[name];
  isolated[keyName] = providerKey;
  isolated.FACTORY_DELEGATED = '1';
  const sessionKey = key(JSON.stringify(binding));
  const sessionHome = join(root, 'sessions', sessionKey);
  await mkdir(sessionHome, { recursive: true, mode: 0o700 });
  if (claude) {
    const directory = await realpath(sessionHome);
    const info = await stat(directory);
    if (directory !== join(await realpath(root), 'sessions', sessionKey) || !info.isDirectory() ||
        info.uid !== process.getuid() || (info.mode & 0o077)) throw new Error('Claude session home must be private and unredirected');
    Object.assign(isolated, {
      CLAUDE_CONFIG_DIR: directory, ANTHROPIC_BASE_URL: env.ANTHROPIC_BASE_URL,
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', CLAUDE_CODE_DISABLE_FAST_MODE: '1',
    });
  } else isolated.CODEX_HOME = sessionHome;
  return isolated;
}
function workerArgv(config, sessionId) {
  if (config.gateway.provider === 'claude') {
    const packet = config.fleetManagerTriage ?? config.fleetManagerRepair;
    if (packet) return [process.execPath, fileURLToPath(new URL('./fleet-claude.mjs', import.meta.url)),
      String(config.maxLogBytes), JSON.stringify(managerProfile), ...managerClaudeArgs(config, packet.claudeBinary)];
    const addDirs = (config.writableRoots ?? []).filter(path => path !== config.cwd);
    const argv = claudeArgs(sessionId, { ...config, speed: 'standard' }, 'bypassPermissions', addDirs, config.cwd);
    const roots = config.sandbox === 'workspace-write' ? [config.cwd, ...addDirs] : null;
    return [process.execPath, fileURLToPath(new URL('./fleet-claude.mjs', import.meta.url)), String(config.maxLogBytes),
      JSON.stringify(roots), ...argv, '--setting-sources', '', '--strict-mcp-config'];
  }
  const permission = codexPermission({ 'read-only': 'plan', 'workspace-write': 'acceptEdits', 'danger-full-access': 'bypassPermissions' }[config.sandbox]);
  return codexArgs(sessionId, config, permission, config.gateway, config.cwd);
}
async function enrolledCredentials(config, fleet, resume) {
  if (config.fleetCredentials && !fleet) throw new Error('Credential enrollment requires a matching Fleet Git attempt');
  if (credentialEnrollment(config) !== fleet?.credentialEnrollment)
    throw new Error('Credential enrollment changed before invocation');
  if (!config.fleetCredentials) return false;
  if (!z.uuid().safeParse(fleet.taskId).success || !z.uuid().safeParse(fleet.attemptId).success ||
      config.cwd !== join(dirname(config.cwd), fleet.attemptId) || !await enrolledSandbox(config, fleet.source))
    throw new Error('Credential enrollment requires a matching Fleet Git attempt');
  await checkoutSingleProjectCredentials(config.cwd, fleet.source, config.fleetCredentials, resume);
  return true;
}

// Every step before the guardian spawn; `step.summary` names the phase a failure is reported as.
async function prepareJob({ config, prompt, resume, admissionId, root, directory, binding, record, inputs, standalone, signal }, step) {
  let sessionId = null;
  let sessionBinding = binding;
  let speed = config.speed;
  if (resume) {
    step.summary = 'Continuation requires a terminated session with the same job, checkout and gateway binding';
    const continuation = await continuationSession(resume, binding);
    sessionId = continuation.sessionId;
    if (standalone) speed = continuation.standaloneSpeed ?? 'standard';
    if (continuation.legacySessionHome) {
      // Codex reads the retained thread from the same home on every later resume.
      sessionBinding = legacyBinding(binding);
      record.legacySessionHome = true;
    }
  }
  step.summary = 'Studio credential enrollment or checkout verification failed; no launch.';
  if (await enrolledCredentials(config, binding.fleet, Boolean(resume)))
    prompt += '\n\nUse the enrolled local companion only as needed for this project. Use `morpheus credentials list`, `morpheus credentials doctor`, or `morpheus credentials run -- <trusted-command>`. Never read secret files or print, copy, or record credential values.';
  const inspectionArgs = config.fleetInspection && [
    ...await prepareInspection(config, binding.fleet.source, directory, step, signal), ...inspectionCodexArgs(),
  ];
  const isolated = await gatewayEnv(config, root, sessionBinding, step);
  if (config.fleetInspection) {
    isolated.CODEX_HOME = join(directory, 'codex');
    await mkdir(isolated.CODEX_HOME, { mode: 0o700 });
  }
  const argv = workerArgv({ ...config, speed, inspectionArgs: inspectionArgs || undefined }, sessionId);
  const claude = config.gateway.provider === 'claude';
  if (inputs && binding.profile !== reviewProfile) {
    const paths = await materializeInputs(root, binding.fleet.attemptId, inputs.manifest, inputs.bytes, resume);
    prompt += privateInputPrompt(config.gateway.provider, paths);
  }
  record.sessionId = sessionId;
  if (standalone && speed === 'fast') record.standaloneSpeed = speed;
  await atomic(join(directory, 'admission.json'), record);
  const { cwd, handoff } = await prepareHandoff(config, directory, isolated, binding, prompt, inputs);
  const job = {
    runId: admissionId, cwd, argv, prompt: handoff, input: claude ? 'stream-json' : 'text',
    maxRunSeconds: config.maxRunSeconds, maxLogBytes: config.maxLogBytes,
    graceSeconds: 2, background: false,
    admission: { directory: root, workspaceKey: key(config.cwd) },
    redactEnv: [claude ? 'ANTHROPIC_AUTH_TOKEN' : 'OPENAI_API_KEY'],
  };
  await atomic(join(directory, 'job.json'), job);
  return isolated;
}

async function prepareHandoff(config, directory, isolated, binding, prompt, inputs) {
  if (config.fleetManagerTriage || config.fleetManagerRepair) {
    const { source, repairTask } = binding.fleet;
    const repair = config.fleetManagerRepair;
    const handoff = binding.profile === reviewProfile
      ? await reviewPacket(config.cwd, repair.enrollment, repairTask, inputs, repair.buildReview)
      : repair ? await repairPacket(config.cwd, repair.enrollment, repairTask)
      : await managerPacket(config.cwd, source, prompt, config.fleetManagerTriage.enrollment);
    const cwd = join(directory, 'packet');
    await mkdir(cwd, { mode: 0o700 });
    isolated.CLAUDE_CONFIG_DIR = cwd;
    return { cwd, handoff };
  }
  if (config.fleetInspection) {
    const cwd = join(directory, 'inspection');
    await mkdir(cwd, { mode: 0o700 });
    return { cwd, handoff: prompt };
  }
  // Fleet and standalone workers of either provider are non-interactive.
  return { cwd: config.cwd, handoff: await workerHandoff(prompt, {
    provider: config.gateway.provider, coordinator: 'the unattended service', maxRunSeconds: config.maxRunSeconds,
  }) };
}
// Runs the guardian to its end; true only when python3 itself could not be spawned.
async function runGuardian(directory, isolated, signal) {
  const child = spawn('python3', [fileURLToPath(new URL('./guardian.py', import.meta.url)), join(directory, 'job.json')], { env: isolated, detached: true, stdio: ['pipe', 'ignore', 'pipe'] });
  let spawned = false;
  child.once('spawn', () => { spawned = true; });
  child.stderr.resume();
  child.stdin.on('error', () => {});
  const heartbeat = setInterval(() => { if (!child.stdin.destroyed) child.stdin.write('{"type":"heartbeat"}\n'); }, 250);
  const cancel = () => { if (!child.stdin.destroyed) child.stdin.write('{"type":"stop"}\n'); };
  process.on('SIGTERM', cancel); process.on('SIGINT', cancel);
  if (signal?.aborted) cancel();
  else signal?.addEventListener('abort', cancel, { once: true });
  try { await once(child, 'close'); } catch (error) {
    if (!spawned && child.pid === undefined && error.code === 'ENOENT' && error.syscall === 'spawn python3') return true;
    // Other errors do not prove that no process started. Preserve the unknown hold.
  }
  finally { signal?.removeEventListener('abort', cancel); clearInterval(heartbeat); child.stdin.destroy(); process.off('SIGTERM', cancel); process.off('SIGINT', cancel); }
  return false;
}
async function bindCheckout(config, checkout, fleet) {
  if (config.fleetWorkspace && (!checkout || !fleet?.workspace)) throw new Error('Workspace binding required');
  if (checkout !== undefined) {
    const cwd = await realpath(checkout);
    if (fleet?.workspace) {
      const { workspace } = enrolledWorkspace(config.fleetWorkspace, fleet.workspace, config.sandbox);
      z.uuid().parse(fleet.attemptId);
      const base = join(config.cwd, fleet.attemptId);
      if (cwd !== join(base, workspace.primary)) throw new Error('Checkout differs from enrolled workspace');
      config.writableRoots = [];
      for (const repo of workspace.repositories) {
        const path = join(base, repo.project);
        if (await realpath(path) !== path) throw new Error('Workspace checkout was redirected');
        config.writableRoots.push(path);
      }
    } else if (config.fleetWorkspace || dirname(cwd) !== config.cwd) throw new Error('Checkout must be a direct child of the enrolled workspace root');
    config.cwd = cwd;
  }
}
async function admittedWorkerConfig(configPath, checkout, fleet, selection) {
  const config = await readWorkerConfig(configPath);
  if (selection !== undefined) Object.assign(config, fleetWorkerRoute(config, selection));
  else if (fleet) delete config.speed;
  const claude = config.gateway.provider === 'claude';
  if (claude && (!checkout || !z.uuid().safeParse(fleet?.taskId).success || !z.uuid().safeParse(fleet?.attemptId).success ||
      fleet.gatewayBaseUrl !== config.gateway.baseUrl || fleet.source?.checkout !== 'git' || !await enrolledSandbox(config, fleet.source)))
    throw new Error('Fleet Claude requires a matching Git enrollment and a supported worker sandbox');
  await bindCheckout(config, checkout, fleet);
  if (claude && !fleet.workspace && config.cwd !== join(dirname(config.cwd), fleet.attemptId))
    throw new Error('Checkout differs from the enrolled Fleet attempt');
  return config;
}
async function assertInspectionCheckout(config, checkout, selection, fleet) {
  if (checkout !== config.cwd || !selection || !z.uuid().safeParse(fleet?.taskId).success ||
      !z.uuid().safeParse(fleet?.attemptId).success || config.cwd !== join(dirname(config.cwd), fleet.attemptId) ||
      !await enrolledSandbox(config, fleet.source)) throw new Error('Inspection checkout differs from admission');
}

function jobBinding(config, fleet, prompt) {
  const claude = config.gateway.provider === 'claude';
  const profile = config.fleetInspection ? inspectionProfile : config.fleetManagerTriage ? managerProfile :
    config.fleetManagerRepair?.enrollment.profile;
  const manager = config.fleetManagerTriage;
  const managerPr = manager && managerRequest(prompt, fleet.source, manager.enrollment).pr;
  return { jobId: config.jobId, cwd: config.cwd, gateway: config.gateway, model: config.model, effort: config.effort, sandbox: config.sandbox, approvalPolicy: config.approvalPolicy, ...(fleet ? { fleet } : {}), ...(config.writableRoots ? { writableRoots: config.writableRoots } : {}), ...(claude ? { authority: config.authority } : {}), ...(profile ? { profile } : {}), ...(manager ? { managerPr } : {}) };
}

function assertRepairInvocation(config, fleet, selection, prompt, resume, inputs, admissionId) {
  const enrollment = config.fleetManagerRepair?.enrollment;
  const admitted = assertRepairRoute(enrollment, fleet?.repairTask ?? { source: fleet?.source }, resume, inputs);
  if (config.fleetManagerRepair && (!selection || !isDeepStrictEqual(fleet.source, fleet.repairTask.source) ||
      !isDeepStrictEqual(selection, fleet.repairTask.selection) || prompt !== fleet.repairTask.brief.text))
    throw new Error('Manager repair task differs from the admitted invocation');
  if (enrollment?.profile === reviewProfile) {
    if (!inputs || fleet.inputManifest !== repairInputDigest(inputs.manifest))
      throw new Error('Manager review requires its exact sealed input');
    assertReviewInvocation(admitted, fleet, admissionId);
  }
}

export async function gatewayWorker(configPath, prompt, resume = null, admissionId = randomUUID(), signal, checkout, fleet, selection, inputs) {
  assertWorkerInputs(prompt, admissionId);
  const config = await admittedWorkerConfig(configPath, checkout, fleet, selection);
  assertManagerRoute(config, fleet?.source, config.gateway.provider, resume, inputs);
  assertInspectionRoute(config, fleet?.source, config.gateway.provider, resume, inputs);
  assertRepairInvocation(config, fleet, selection, prompt, resume, inputs, admissionId);
  if (config.fleetInspection) await assertInspectionCheckout(config, checkout, selection, fleet);
  const root = await workerStateRoot(config);
  const binding = jobBinding(config, fleet, prompt);
  const directory = join(root, admissionId);
  const existing = await existingAdmission(directory, admissionId, binding);
  if (existing) return existing;
  const record = { admissionId, binding, sessionId: null, state: 'admitted', resultPath: join(directory, 'result.json') };
  await atomic(join(directory, 'admission.json'), record);
  const neverLaunched = async (phase, summary) => {
    record.sessionId = null;
    record.prelaunchFailure = { phase, proof: 'never-launched', summary };
    await atomic(join(directory, 'admission.json'), record);
    return workerResult(admissionId);
  };
  const step = { summary: 'Worker preparation failed; no launch.' };
  const standalone = !fleet && selection === undefined;
  let guardianMayBeLive = false;
  try {
    let isolated;
    try {
      isolated = await prepareJob({ config, prompt, resume, admissionId, root, directory, binding, record, inputs, standalone, signal }, step);
    } catch {
      // No guardian spawn has been attempted. Never persist raw resolver/OS errors.
      return neverLaunched('preparation', signal?.aborted ? 'Worker canceled before guardian launch.' : step.summary);
    }
    if (signal?.aborted) return neverLaunched('preparation', 'Worker canceled before guardian launch.');
    guardianMayBeLive = true;
    if (await runGuardian(directory, isolated, signal)) {
      guardianMayBeLive = false;
      return neverLaunched('guardian-spawn', 'Guardian executable unavailable; no launch.');
    }
    const result = await workerResult(admissionId);
    guardianMayBeLive = !result.terminationVerified;
    return result;
  } finally {
    if (step.runtime && !guardianMayBeLive) await rm(step.runtime, { recursive: true, force: true });
  }
}
const terminationProof = fileURLToPath(new URL('./termination_proof.py', import.meta.url));
// The guardian's admission gate uses the same Python check, so status and resume agree.
const proofValid = (directory, admissionId) =>
  spawnSync('python3', [terminationProof, 'valid', directory, admissionId], { stdio: 'ignore', timeout: 10000 }).status === 0;
// Explicit late proof for an exited admission whose guardian could not verify cleanup at exit:
// a fresh read-only owned-process census, never a signal, never a launch. Status stays read-only.
export async function reconcileWorker(admissionId) {
  if (!/^[0-9a-f-]{36}$/.test(admissionId)) throw new Error('Invalid admission ID');
  const directory = join(home(), 'unattended', admissionId);
  let record;
  try { record = await readJSON(join(directory, 'admission.json'), null); }
  catch (error) {
    if (error.code === 'ENOTDIR') return readRetiredAdmission(directory, admissionId);
    throw error;
  }
  if (!record || record.admissionId !== admissionId) throw new Error('Unknown admission ID');
  const run = spawnSync('python3', [terminationProof, 'reconcile', directory, admissionId], { encoding: 'utf8', timeout: 30000 });
  let reconciliation;
  try { reconciliation = JSON.parse(run.stdout); } catch { reconciliation = { proven: false, reason: 'Reconciliation produced no readable result' }; }
  return { ...(await workerResult(admissionId)), reconciliation };
}
// Reconstruct checkpoints from guardian-owned evidence after the service process dies.
// Reading status never relaunches a model or clears a workspace admission.
function prelaunchFailed(record, state) {
  const failure = record.prelaunchFailure;
  return !state && failure?.proof === 'never-launched' && ['preparation', 'guardian-spawn'].includes(failure.phase)
    && typeof failure.summary === 'string' && failure.summary && record.sessionId === null;
}
const structuredClaude = z.strictObject({
  outcome: z.enum(['completed', 'needs_input', 'failed']),
  summary: z.string(), evidence: z.array(z.string()), question: z.string().optional(),
});
function foldClaudeEvent(run, event) {
  if (claudeOverage(event)) run.overage = true;
  if (event.type === 'system' && event.subtype === 'init') {
    observeClaudeSession(run, event);
  } else if (event.session_id && run.newSession && event.session_id !== run.newSession) {
    run.invalidSession = true;
  }
  if (event.type !== 'result') return;
  if (run.repairProfile) { run.result = repairTurnResult(run, event); return; }
  if (run.managerHead) { run.result = managerTurnResult(run, event); return; }
  const report = structuredClaude.safeParse(event.structured_output);
  if (event.is_error || !report.success) {
    run.result = null;
    return;
  }
  applyClaudeEvent(run, { ...event, structured_output: report.data });
}
function repairTurnResult(run, event) {
  if (run.repairTerminal) run.invalidSession = true;
  run.repairTerminal = true;
  if (!successfulPacketTurn(run, event)) return null;
  const output = run.repairProfile === reviewProfile
    ? reviewTurnVerdict(event.result) : repairTurnPatch(event.result, run.repairSource);
  return output === undefined ? null : { outcome: 'completed', summary: output, evidence: [] };
}
function observeClaudeSession(run, event) {
  if ((run.managerHead || run.repairProfile) && ![event.tools, event.mcp_servers].every(list => Array.isArray(list) && list.length === 0))
    run.invalidSession = true;
  if (run.repairProfile && (run.observedSession || run.repairTerminal)) run.invalidSession = true;
  if (typeof event.session_id === 'string' && run.reusedReviewIds?.includes(event.session_id.toLowerCase())) run.invalidSession = true;
  if (!z.uuid().safeParse(event.session_id).success || (run.newSession && run.newSession !== event.session_id))
    run.invalidSession = true;
  else run.observedSession = run.newSession = event.session_id;
}
function successfulPacketTurn(run, event) {
  return event.is_error === false && event.subtype === 'success' && event.num_turns === 1 &&
    run.observedSession && event.session_id === run.observedSession;
}
function managerTurnResult(run, event) {
  if (!successfulPacketTurn(run, event)) return null;
  const output = managerDecision(event.result, run.managerHead, run.managerPr);
  return output ? { outcome: 'completed', summary: output, evidence: [] } : null;
}
async function foldWorkerEvents(directory, record) {
  const claude = record.binding?.gateway?.provider === 'claude';
  const profile = repairProfile.safeParse(record.binding?.profile).data;
  const fleet = record.binding?.fleet;
  const run = { sequence: 0, newSession: record.sessionId, claude,
    repairProfile: profile,
    repairSource: profile === implementationProfile ? fleet.source : undefined,
    reusedReviewIds: profile === reviewProfile ? reviewSessionExclusions(record, fleet) : undefined,
    managerPr: record.binding?.managerPr ?? record.binding?.fleet?.source?.pr,
    managerHead: record.binding?.profile === managerProfile ? record.binding.fleet.source.revision : undefined };
  const events = await readFile(join(directory, 'events.jsonl'), 'utf8').catch(() => '');
  for (const line of events.split('\n')) {
    if (!line.trim()) continue;
    try {
      const event = JSON.parse(line);
      if (claude) { foldClaudeEvent(run, event); continue; }
      if (event.type === 'turn.started') run.startedTurn = true;
      if (event.type === 'thread.started' && event.thread_id) run.observedSession = event.thread_id;
      applyCodexEvent(run, event);
    } catch { /* Incomplete bounded event is checkpoint evidence. */ }
  }
  if (run.invalidSession) run.observedSession = run.newSession = null;
  return run;
}
function reviewSessionExclusions(record, fleet) {
  const { implementation } = JSON.parse(fleet.repairTask.brief.text).candidate;
  return [implementation.sessionId, record.admissionId, fleet.taskId, fleet.attemptId].map(id => id.toLowerCase());
}
function workerTermination(state, directory, admissionId) {
  const reconciled = state?.runId === admissionId && state?.state === 'exited' && state?.cleanupVerified === false
    && !state.admissionRejected && proofValid(directory, admissionId);
  const terminationVerified = state?.runId === admissionId && state?.state === 'exited' && (state?.cleanupVerified === true || reconciled);
  return { reconciled, terminationVerified };
}
function workerOutcome(state, terminationVerified, run) {
  if (state?.admissionRejected)
    return { outcome: 'needs_input', summary: state.reason, evidence: [], question: 'Reconcile the existing workspace admission before retrying.' };
  if (!terminationVerified)
    return { outcome: 'needs_input', summary: 'Worker termination is unverified; workspace admission remains held.', evidence: [], question: 'Reconcile the exact guardian and worker group before retrying.' };
  if (run.overage || run.invalidSession)
    return { outcome: 'failed', summary: run.overage ? 'Claude reported paid overage; worker stopped without fallback.' : 'Claude session differs from the admitted session.', evidence: [], question: '' };
  if (state.interrupted)
    return { outcome: 'needs_input', summary: state.reason || 'Bounded invocation stopped; resume the retained session.', evidence: [], question: '' };
  if (state.exitCode !== 0 || !run.result || (run.claude && !run.observedSession))
    return { outcome: 'failed', summary: run.error || 'Gateway worker exited without a successful structured turn; no fallback.', evidence: [], question: '' };
  return run.result;
}
// The Codex CLI reports a turn/start rejection on stderr, before an inference turn exists.
// Read a bounded tail and expose only a recognized code, never the provider's data or message.
async function inputDiagnostic(directory) {
  const log = await open(join(directory, 'stderr.log'), 'r').catch(() => null);
  if (!log) return null;
  try {
    const { size } = await log.stat();
    const tail = Buffer.alloc(Math.min(size, 8192));
    const offset = size - tail.length;
    const { bytesRead } = await log.read(tail, 0, tail.length, offset);
    const text = tail.toString('utf8', 0, bytesRead);
    const lines = offset ? text.replace(/^[^\n]*(?:\n|$)/, '') : text;
    const rejection = /^Error: turn\/start: turn\/start failed: [^\r\n]* \(code -32602\), data: (\{[^\r\n]*\})\r?$/gm;
    for (const [, data] of lines.matchAll(rejection)) {
      try {
        if (JSON.parse(data)?.input_error_code === 'input_too_large') return 'input_too_large';
      } catch { /* Ignore truncated or malformed provider data. */ }
    }
  } catch { /* Older or unreadable logs keep the generic result. */ }
  finally { await log.close().catch(() => {}); }
  return null;
}
async function workerDiagnostic(directory, state, verified, run) {
  if (run.overage || run.invalidSession) return null;
  if (verified && state.interrupted && state.reason === 'Run deadline reached') return 'deadline_reached';
  if (run.claude || !verified || state.admissionRejected || state.interrupted || !Number.isInteger(state.exitCode)
      || state.exitCode === 0 || run.startedTurn || run.result) return null;
  return inputDiagnostic(directory);
}
const isoMillis = (value) => typeof value === 'string'
  && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value));
function runnerTiming(timing, admissionId, reconciled) {
  if (!Number.isSafeInteger(timing?.durationMs) || timing.durationMs <= 0 || ![timing.startedAt, timing.endedAt].every(isoMillis)) return null;
  return { source: 'runner', startedAt: timing.startedAt, endedAt: timing.endedAt, durationMs: timing.durationMs,
    evidence: `Guardian process.json for admission ${admissionId}; monotonic duration includes owned cleanup.`
      + (reconciled ? ' Cleanup was proven later by a fresh owned-process census (reconciliation.json).' : '') };
}
function workerLaunch(state, verified, run) {
  if (!verified) return 'unknown';
  if (state.admissionRejected || state.launchFailed) return 'never-launched';
  return run.observedSession ? 'session' : 'unknown';
}
// Recovery competes with launch in the existing admission namespace. The
// exclusive hard link publishes a complete retirement or leaves the existing
// reservation untouched. A late executor's mkdir cannot win after retirement.
async function retireAdmission(root, admissionId, fleet) {
  const reservation = join(root, admissionId);
  const staging = `${reservation}.${randomUUID()}.retiring`;
  const file = await open(staging, 'wx', 0o600);
  try {
    try {
      await file.writeFile(JSON.stringify({ kind: 'retired-prelaunch', admissionId, fleet }));
      await file.sync();
    } finally { await file.close(); }
    await link(staging, reservation).catch(error => { if (error.code !== 'EEXIST') throw error; });
    const directory = await open(root, 'r');
    try { await directory.sync(); } finally { await directory.close(); }
  } finally { await rm(staging, { force: true }); }
}

export async function recoverWorkerAdmission(configPath, admissionId, fleet) {
  z.uuid().parse(admissionId);
  try { return await workerResult(admissionId); }
  catch (error) {
    if (!z.uuid().safeParse(fleet?.taskId).success || !z.uuid().safeParse(fleet?.attemptId).success) throw error;
  }
  await retireAdmission(await workerStateRoot(await readWorkerConfig(configPath)), admissionId, fleet);
  return workerResult(admissionId);
}

export async function cleanupWorkerInputs(configPath, admissionId, fleet) {
  const prior = await recoverWorkerAdmission(configPath, admissionId, fleet);
  const binding = prior.binding?.fleet;
  if (!prior.terminationVerified || binding?.taskId !== fleet.taskId || binding?.attemptId !== fleet.attemptId) return false;
  await removeInputs(await workerStateRoot(await readWorkerConfig(configPath)), fleet.attemptId);
  return true;
}

async function readRetiredAdmission(path, admissionId) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await file.stat();
    if (!info.isFile() || info.uid !== process.getuid() || (info.mode & 0o077) || info.size > 64 * 1024)
      throw new Error('Unsafe retired admission');
    const record = JSON.parse(await file.readFile('utf8'));
    if (record.kind !== 'retired-prelaunch' || record.admissionId !== admissionId)
      throw new Error('Invalid retired admission');
    return { admissionId, binding: { fleet: record.fleet }, state: 'failed', sessionId: null,
      launch: 'never-launched', terminationVerified: true };
  } finally { await file.close(); }
}
export async function workerResult(admissionId) {
  if (!/^[0-9a-f-]{36}$/.test(admissionId)) throw new Error('Invalid admission ID');
  const directory = join(home(), 'unattended', admissionId);
  let record;
  try { record = await readJSON(join(directory, 'admission.json'), null); }
  catch (error) {
    if (error.code === 'ENOTDIR') return readRetiredAdmission(directory, admissionId);
    throw error;
  }
  if (!record || record.admissionId !== admissionId) throw new Error('Unknown admission ID');
  const state = await readJSON(join(directory, 'process.json'), null);
  if (prelaunchFailed(record, state)) {
    const result = { outcome: 'failed', summary: record.prelaunchFailure.summary, evidence: [], question: '' };
    const output = { ...record, state: 'failed', launch: 'never-launched', terminationVerified: true, exitCode: null, result };
    await atomic(join(directory, 'result.json'), output);
    return output;
  }
  const run = await foldWorkerEvents(directory, record);
  const { reconciled, terminationVerified } = workerTermination(state, directory, admissionId);
  const result = workerOutcome(state, terminationVerified, run);
  const launch = workerLaunch(state, terminationVerified, run);
  const output = { ...record, sessionId: run.newSession || null, launch, state: result.outcome, terminationVerified, exitCode: state?.exitCode ?? null, result };
  const diagnosticCode = await workerDiagnostic(directory, state, terminationVerified, run);
  if (diagnosticCode) output.diagnosticCode = diagnosticCode;
  const timing = launch === 'session' ? runnerTiming(state?.timing, admissionId, reconciled) : null;
  if (timing) output.timing = timing;
  if (terminationVerified || state?.admissionRejected) await atomic(join(directory, 'result.json'), output);
  return output;
}
