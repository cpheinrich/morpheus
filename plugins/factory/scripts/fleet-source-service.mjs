import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { z } from "zod";
import { createFleetApi } from "../src/fleet-api.mjs";
import { readFleetConfig } from "../src/fleet-client.mjs";
import { warmSourceEnrollment } from "../src/fleet-warm-source.mjs";
import { createSourceInspectionReader, deepSourceEnrollment } from "../src/fleet-deep-source.mjs";

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const schema = z.strictObject({
  firebaseProjectId: id,
  firebaseApiKey: id,
  port: z.number().int().min(1024).max(65535),
  grants: z.record(id, z.array(id).min(1).max(16)),
  projects: warmSourceEnrollment,
  deepSource: deepSourceEnrollment.optional(),
});

const timestamp = z.int().nonnegative();
const accountLookup = z.object({
  users: z.tuple([z.object({
    localId: id,
    disabled: z.literal(false),
    validSince: z.union([z.number(), z.string().regex(/^\d+$/).transform(Number)]).pipe(timestamp),
  })]),
});

export function createSourceTokenVerifier({ auth, users, firebaseApiKey, lookupFetch = fetch }) {
  const endpoint = new URL("https://identitytoolkit.googleapis.com/v1/accounts:lookup");
  endpoint.searchParams.set("key", firebaseApiKey);
  return async token => {
    const identity = await auth.verifyIdToken(token, false);
    const provider = identity.firebase?.sign_in_provider;
    if (typeof provider !== "string" || !provider || provider === "anonymous" || identity.firebase.tenant !== undefined)
      throw new Error("Invalid source identity");
    // Let Fleet return its usual enrollment refusal without sending the token to the lookup API.
    if (!Object.hasOwn(users, identity.uid)) return identity;
    if (!timestamp.safeParse(identity.auth_time).success) throw new Error("Invalid source identity");

    const response = await lookupFetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: token }),
      redirect: "error",
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) throw new Error("Source account lookup failed");
    const lookup = accountLookup.safeParse(await response.json());
    if (!lookup.success) throw new Error("Invalid source account");
    const [account] = lookup.data.users;
    // Identity Platform and Firebase auth_time both use Unix seconds.
    if (account.localId !== identity.uid || identity.auth_time < account.validSince)
      throw new Error("Invalid source account");
    return identity;
  };
}

async function main() {
  const [path] = process.argv.slice(2);
  if (!path || process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error("Production source authentication required");
  const config = schema.parse(await readFleetConfig(path));
  const users = Object.fromEntries(Object.entries(config.grants).map(([uid, projects]) => {
    if (projects.some(project => !Object.hasOwn(config.projects, project))) throw new Error("Unknown source project grant");
    return [uid, { role: "source_reader", projects }];
  }));
  if (!Object.keys(users).length) throw new Error("Source inspection grants required");
  const auth = getAuth(initializeApp({ projectId: config.firebaseProjectId }));
  const verifyToken = createSourceTokenVerifier({ auth, users, firebaseApiKey: config.firebaseApiKey });
  const source = createSourceInspectionReader(config.projects, config.deepSource);
  const api = createFleetApi({ config: { users }, verifyToken: token => verifyToken(token).catch(() => null),
    inspectSource: source.inspectSource });
  const server = createServer({ requestTimeout: 10_000, headersTimeout: 5_000 }, api);
  server.once("error", () => {
    console.error("Factory source inspection could not bind its loopback port");
    process.exitCode = 1;
  });
  const stop = () => { server.close(); void source.close(); };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  server.listen(config.port, "127.0.0.1", () => console.log("Factory source inspection listening on loopback"));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main();
  } catch {
    console.error("Factory source inspection requires valid private configuration and Firebase authentication");
    process.exitCode = 1;
  }
}
