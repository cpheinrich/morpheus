import { execFileSync } from "node:child_process";
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { applyScheduledFleetRepair, requestScheduledFleetRepair, scheduledRepairProof,
  scheduledRepairRun, scheduledRepairWorkflow } from "../../../dist/gh-manager/fleet-repair-controller.js";
import { fetchFleetRepairState } from "../../../dist/gh-manager/github.js";
import { connectFleet, readFleetConfig, submitFleetTask, waitForFleetTask } from "../../../plugins/factory/src/fleet-client.mjs";
import { readRepairArtifact } from "./fleet-repair-artifact.mjs";

function githubApi(repository, token) {
  return async path => {
    const response = await fetch(`https://api.github.com/repos/${repository}${path}`, {
      redirect: "manual", signal: AbortSignal.timeout(20_000),
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
    });
    if (!response.ok && response.status !== 302) throw new Error("GitHub read unavailable");
    return response;
  };
}

function fetchSource(checkout, target, token) {
  const { repo, baseSha, head } = target;
  const git = args => execFileSync("/usr/bin/git", args, { cwd: checkout,
    stdio: ["ignore", "pipe", "pipe"], timeout: 180_000, maxBuffer: 256 * 1024,
    env: { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1",
      GIT_TERMINAL_PROMPT: "0", GIT_CONFIG_COUNT: "2", GIT_CONFIG_KEY_0: "http.followRedirects",
      GIT_CONFIG_VALUE_0: "false", GIT_CONFIG_KEY_1: "http.https://github.com/.extraheader",
      GIT_CONFIG_VALUE_1: `Authorization: Basic ${Buffer.from(`x-access-token:${token}`).toString("base64")}` },
  });
  git(["init", "--bare", "--template=", "--object-format=sha1"]);
  git(["fetch", "--no-tags", "--no-recurse-submodules", `https://github.com/${repo}.git`, baseSha, head]);
  git(["update-ref", "--no-deref", "HEAD", head]);
}

function summary(message, link = "") {
  const line = `Manager Fleet repair: ${message}${link}\n`;
  process.stdout.write(line);
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, line);
}

async function runController({ workflow, run, checkout, connect, evidence: sweep, token, proofPath }) {
  const result = await requestScheduledFleetRepair({ enabled: true, dryRun: false, ...workflow, runContext: workflow.context,
    sweep, checkout }, {
    readRun: async () => run,
    readLive: target => fetchFleetRepairState(target.repo, target.pr, token), now: () => new Date(),
    connect: async () => {
      const client = await connect();
      return { ...client, submit: request => submitFleetTask(client, request, "submit_manager_repair"),
        wait: scope => waitForFleetTask(client, scope, 420, { retryTransient: true }) };
    },
  });
  if (result.status === "hold") return summary(`held (${result.reason})`);
  writeFileSync(proofPath, JSON.stringify(scheduledRepairProof(workflow, result)), { mode: 0o600, flag: "wx" });
  appendFileSync(process.env.GITHUB_OUTPUT, "verified=true\n");
  summary("verified both Factory receipts");
}

async function runApply({ workflow, run, checkout, connect, evidence: proof, artifactId, token }) {
  const client = await connect();
  try {
    const result = await applyScheduledFleetRepair({ workflow, run, proof, checkout, token }, client);
    const { repository, runId } = workflow.context;
    summary(result.status === "applied" ? `applied ${result.observedHead}` : `held (${result.reason})`,
      ` ([private receipt](https://github.com/${repository}/actions/runs/${runId}/artifacts/${artifactId}))`);
  } finally { await client.close(); }
}

async function main(mode, configPath, proofPath) {
  const writeToken = process.env.REPAIR_WRITE_TOKEN;
  delete process.env.REPAIR_WRITE_TOKEN;
  const applying = mode === "apply";
  if (applying && !writeToken) return summary("held (missing-apply-credential)");
  const workflow = scheduledRepairWorkflow(process.env);
  if (!workflow || workflow.config.approval.target.repo !== process.env.TARGET ||
      !process.env.REPAIR_ACTIONS_TOKEN || !process.env.REPAIR_READ_TOKEN) return summary("held (outside-caller)");
  const { REPAIR_ARTIFACT_ID: id, REPAIR_ARTIFACT_NAME: name, REPAIR_ARTIFACT_DIGEST: digest } = process.env;
  const { context } = workflow;
  const api = githubApi(context.repository, process.env.REPAIR_ACTIONS_TOKEN);
  const run = await api(`/actions/runs/${context.runId}`).then(response => response.json());
  const request = scheduledRepairRun(workflow, run);
  if (!request) return summary("held (outside-schedule)");
  const scratch = mkdtempSync(join(process.env.RUNNER_TEMP, "manager-repair-"));
  try {
    const evidence = await readRepairArtifact(api, { id, name, digest, context, limit: applying ? 4096 : 2 * 1024 * 1024 },
      applying ? "proof.json" : "sweep.json", scratch);
    if (!applying && evidence?.fleetRepair !== request.target.pr) return summary("held (outside-route)");
    const checkout = mkdtempSync(join(scratch, "source-"));
    fetchSource(checkout, request.target, process.env.REPAIR_READ_TOKEN);
    const connect = async () => connectFleet(await readFleetConfig(configPath));
    const input = { workflow, run, checkout, connect, evidence };
    return applying ? await runApply({ ...input, token: writeToken, artifactId: id })
      : await runController({ ...input, token: process.env.REPAIR_READ_TOKEN, proofPath });
  } finally { rmSync(scratch, { recursive: true, force: true }); }
}

await main(...process.argv.slice(2)).catch(() => {
  // Provider and Git errors may include private request or credential material.
  summary("held (controller, source or proof unavailable)");
  process.exitCode = 1;
});
