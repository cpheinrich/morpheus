import { createServer } from "node:http";
import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { z } from "zod";
import { createFleetApi } from "../src/fleet-api.mjs";
import { readFleetConfig } from "../src/fleet-client.mjs";
import { createWarmSourceReader, warmSourceEnrollment } from "../src/fleet-warm-source.mjs";

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const schema = z.strictObject({
  firebaseProjectId: id,
  port: z.number().int().min(1024).max(65535),
  grants: z.record(id, z.array(id).min(1).max(16)),
  projects: warmSourceEnrollment,
});

try {
  const [path] = process.argv.slice(2);
  if (!path || process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error("Production source authentication required");
  const config = schema.parse(await readFleetConfig(path));
  const users = Object.fromEntries(Object.entries(config.grants).map(([uid, projects]) => {
    if (projects.some(project => !Object.hasOwn(config.projects, project))) throw new Error("Unknown source project grant");
    return [uid, { role: "source_reader", projects }];
  }));
  if (!Object.keys(users).length) throw new Error("Source inspection grants required");
  const app = initializeApp({ projectId: config.firebaseProjectId, credential: applicationDefault() });
  const auth = getAuth(app);
  const api = createFleetApi({ config: { users }, verifyToken: token => auth.verifyIdToken(token, true),
    inspectSource: createWarmSourceReader(config.projects) });
  const server = createServer({ requestTimeout: 10_000, headersTimeout: 5_000 }, api);
  server.once("error", () => {
    console.error("Factory source inspection could not bind its loopback port");
    process.exitCode = 1;
  });
  const stop = () => server.close();
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  server.listen(config.port, "127.0.0.1", () => console.log("Factory source inspection listening on loopback"));
} catch {
  console.error("Factory source inspection requires valid private configuration and Firebase authentication");
  process.exitCode = 1;
}
