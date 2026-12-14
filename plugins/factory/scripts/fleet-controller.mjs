#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fleetControllerPath } from "../src/config.mjs";
import { configureController, requestPasswordReset, verifyController } from "../src/fleet-controller-setup.mjs";

const usage = `Usage:
  node scripts/fleet-controller.mjs configure PROFILE EMAIL --checkout PROJECT PATH [--checkout PROJECT PATH ...]
  node scripts/fleet-controller.mjs verify [--deny PROJECT]
  node scripts/fleet-controller.mjs reset-password PROFILE EMAIL

Configure reads one password line from stdin. Use the hidden terminal command in the Factory README.`;

async function passwordFromStdin() {
  if (process.stdin.isTTY) throw new Error(usage);
  let input = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) {
    input += chunk;
    if (input.length > 4098) throw new Error("Provide one Fleet password line on stdin.");
  }
  return input.replace(/\r?\n$/, "");
}

function readProfile(file) {
  return readFile(file, "utf8").then(JSON.parse).catch(() => {
    throw new Error("Could not read the Fleet operator profile as JSON.");
  });
}

async function configure([file, email, ...args]) {
  if (!file || !email || !args.length || args.length % 3) throw new Error(usage);
  const paths = new Map();
  for (let i = 0; i < args.length; i += 3) {
    const [flag, project, path] = args.slice(i, i + 3);
    if (flag !== "--checkout" || !project || !path || paths.has(project)) throw new Error(usage);
    paths.set(project, resolve(path));
  }
  return configureController(fleetControllerPath(), await readProfile(file), paths, email, passwordFromStdin);
}

async function verify(args) {
  if (args.length && (args.length !== 2 || args[0] !== "--deny" || !args[1])) throw new Error(usage);
  return verifyController(fleetControllerPath(), args[1]);
}

function printReadiness(ready) {
  for (const { project, placementCandidate } of ready) {
    const status = placementCandidate ? "eligible slot available" : "no eligible slot currently available";
    console.log(`${project}: Codex readiness verified, ${status}.`);
  }
}

async function main([command, ...args]) {
  switch (command) {
    case "--help":
    case "-h":
      console.log(usage);
      break;
    case "configure":
      printReadiness(await configure(args));
      console.log("Saved owner-only Fleet controller config.");
      break;
    case "verify":
      printReadiness(await verify(args));
      if (args.length) console.log("Out-of-scope project denied (403).");
      break;
    case "reset-password":
      if (args.length !== 2) throw new Error(usage);
      await requestPasswordReset(await readProfile(args[0]), args[1]);
      console.log("Firebase accepted the password reset request. Follow the emailed link to set your own password.");
      break;
    default:
      throw new Error(usage);
  }
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  // System and service errors can contain input. Emit only an input-independent diagnostic.
  console.error(error.code ? "Could not access the Fleet controller configuration." : error.message);
  process.exitCode = 1;
}
