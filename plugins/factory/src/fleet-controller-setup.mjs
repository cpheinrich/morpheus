import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { link, lstat, mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import { connectFleet, readFleetConfig, sendFleetPasswordReset } from "./fleet-client.mjs";
import { githubRepository } from "./fleet-display.mjs";
import { checkoutInfo, gitEnv, MAX_TARGETS } from "./workspace.mjs";

const exec = promisify(execFile);
const projectId = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/).refine(id => !Object.hasOwn(Object.prototype, id));
const passwordSchema = z.string().min(1).max(4096).regex(/^[^\0\r\n]+$/);
const emailSchema = z.email().max(254);
// The readiness operation shares the controller scope contract, so it requires a root ID even
// though readiness itself creates no task context. Setup probes use this fixed, nonsecret root.
export const setupRootId = "factory-collab-config-verification";
const endpoint = z.url().refine(value => {
  const url = new URL(value);
  return url.protocol === "https:" && [url.origin, url.origin + "/"].includes(value);
});
const firebase = z.strictObject({
  apiKey: z.string().regex(/^AIza[A-Za-z0-9_-]{35}$/),
  projectId: z.string().regex(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/),
  appId: z.string().regex(/^1:\d+:web:[a-f0-9]+$/),
  authDomain: z.hostname().optional(),
  storageBucket: z.hostname().optional(),
  messagingSenderId: z.string().regex(/^\d+$/).optional(),
  measurementId: z.string().regex(/^G-[A-Z0-9]+$/).optional(),
});
const profile = z.strictObject({
  endpoint, firebase,
  databaseId: z.string().regex(/^(?:\(default\)|[a-z][a-z0-9-]{2,61}[a-z0-9])$/),
  repositories: z.array(z.strictObject({
    project: projectId,
    repository: z.string().max(150).regex(githubRepository),
  })).min(1).max(MAX_TARGETS),
});
const localConfig = profile.extend({
  email: emailSchema,
  password: passwordSchema,
  projects: z.record(projectId, z.string().refine(isAbsolute)),
});

function validated(schema, value, message) {
  const result = schema.safeParse(value);
  if (!result.success) throw new Error(message);
  return result.data;
}

async function checkoutOrigin(cwd) {
  const { stdout } = await exec("git", ["-C", cwd, "config", "--get-all", "remote.origin.url"], {
    env: gitEnv(), timeout: 5000, maxBuffer: 4096,
  });
  const match = /^(?:https:\/\/github\.com\/|git@github\.com:)([^\s]+)\n?$/.exec(stdout);
  const identity = match?.[1].replace(/\.git$/, "").toLowerCase();
  return identity && githubRepository.test(identity) ? identity : null;
}

async function validatedProjects(repositories, paths) {
  const ids = new Set(repositories.map(entry => entry.project));
  const origins = new Set(repositories.map(entry => entry.repository.toLowerCase()));
  if (ids.size !== repositories.length || origins.size !== repositories.length ||
      paths.size !== ids.size || [...ids].some(id => !paths.has(id)))
    throw new Error("Provide one checkout for each distinct project and repository in the Fleet profile.");
  const checkouts = await Promise.all(repositories.map(async ({ project, repository }) => {
    const checkout = await checkoutInfo(paths.get(project)).catch(() => null);
    if (!checkout?.git || checkout.cwd !== checkout.top ||
        await checkoutOrigin(checkout.cwd).catch(() => null) !== repository.toLowerCase())
      throw new Error(`Checkout must be a Git root with the operator-supplied origin for ${project}.`);
    return checkout;
  }));
  if (new Set(checkouts.map(checkout => checkout.project)).size !== checkouts.length)
    throw new Error("Fleet projects must refer to distinct local repositories.");
  return Object.fromEntries(repositories.map(({ project }, index) => [project, checkouts[index].cwd]));
}

async function probeReadiness(config, connect, denied) {
  const client = await connect(config).catch(() => {
    throw new Error("Factory sign-in failed. Check the Firebase profile and your own email and password.");
  });
  try {
    const results = [];
    for (const project of Object.keys(config.projects)) {
      const readiness = await client.call("readiness", { rootId: setupRootId, project, provider: "codex" }).catch(() => null);
      if (readiness?.project !== project || readiness.selection?.provider !== "codex" ||
          !Array.isArray(readiness.slots) || !readiness.slots.length)
        throw new Error(`Factory Codex readiness could not be verified for ${project}.`);
      results.push({ project, placementCandidate: readiness.slots.some(slot => slot?.placementCandidate === true) });
    }
    if (denied) {
      const status = await client.call("readiness", { rootId: setupRootId, project: denied, provider: "codex" })
        .then(() => null, error => error.status);
      if (status !== 403) throw new Error("Fleet did not return the expected 403 for the out-of-scope project.");
    }
    return results;
  } finally {
    await client.close().catch(() => {});
  }
}

const existingEnrollment = "A Fleet controller config already exists. Use verify or archive it privately before configuring again.";

async function saveEnrollment(path, config) {
  const directory = dirname(path);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const info = await lstat(directory);
  if (!info.isDirectory() || info.uid !== process.getuid() || (info.mode & 0o077))
    throw new Error("Factory home must be an owner-only directory.");
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, JSON.stringify(config, null, 2) + "\n", { flag: "wx", mode: 0o600 });
    // Atomic creation of a complete file without replacing any concurrent enrollment.
    await link(temporary, path).catch(error => {
      if (error.code === "EEXIST") throw new Error(existingEnrollment);
      throw error;
    });
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function configureController(path, input, paths, email, readPassword, connect = connectFleet) {
  if (await lstat(path).catch(error => {
    if (error.code !== "ENOENT") throw error;
  })) throw new Error(existingEnrollment);
  const approved = validated(profile, input, "Invalid Fleet operator profile.");
  const projects = await validatedProjects(approved.repositories, paths);
  const config = validated(localConfig, { ...approved, projects, email, password: await readPassword() },
    "Provide a valid Fleet sign-in email and one password line.");
  const ready = await probeReadiness(config, connect);
  await saveEnrollment(path, config);
  return ready;
}

export async function verifyController(path, denied, connect = connectFleet) {
  const message = "Use an owner-only Fleet controller config generated by configure.";
  const input = await readFleetConfig(path).catch(() => { throw new Error(message); });
  const config = validated(localConfig, input, message);
  if (denied && (!projectId.safeParse(denied).success || Object.hasOwn(config.projects, denied)))
    throw new Error("Choose an out-of-scope Fleet project ID for --deny.");
  await validatedProjects(config.repositories, new Map(Object.entries(config.projects)));
  return probeReadiness(config, connect, denied);
}

// Account bootstrap: the operator discards the initial password, and the collaborator sets their
// own through Firebase's reset email. Runs only when explicitly invoked.
export async function requestPasswordReset(input, email, reset = sendFleetPasswordReset) {
  const { firebase: web } = validated(profile, input, "Invalid Fleet operator profile.");
  const address = validated(emailSchema, email, "Provide a valid Fleet sign-in email.");
  await reset(web, address).catch(() => {
    throw new Error("Firebase password reset request failed. Check the Fleet profile and email.");
  });
}
