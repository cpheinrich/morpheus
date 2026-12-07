import { appendFileSync, readFileSync } from "node:fs";
import { register } from "node:module";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { createFleetApi } from "../src/fleet-api.mjs";

// Preloaded only by the stdio test child. Exercise the real MCP and Fleet HTTP client
// without credentials, network calls, or a Firestore emulator.
const root = process.env.FACTORY_HOME;
const log = (...event) => appendFileSync(join(root, "events"), JSON.stringify(event) + "\n");
const control = () => JSON.parse(readFileSync(join(root, "control.json"), "utf8"));
const hooks = `export async function resolve(specifier, context, next) {
  if (specifier === "firebase/auth" || specifier === "firebase/firestore")
    return { url: ${JSON.stringify(import.meta.url)}, shortCircuit: true };
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`, import.meta.url);

let signIns = 0;
const live = new Map();
export const getAuth = app => ({ app });
export function sendPasswordResetEmail() { throw new Error("Unexpected password reset"); }

export async function signInWithEmailAndPassword(auth) {
  const id = ++signIns;
  live.set(auth.app, id);
  log("sign-in", id);
  const { signIn } = control();
  if (signIn === "hang") await new Promise(() => setInterval(() => {}, 1000));
  while (control().signIn === "paused") await setTimeout(10);
  await setTimeout(60);
  if (signIn === "fail") throw new Error("Fixture password verification refused");
  return { user: { uid: "fixture", async getIdToken(...args) {
    if (args.length) throw new Error("Unexpected forced refresh");
    const { tokenError } = control();
    if (tokenError) throw Object.assign(new Error(tokenError), { code: tokenError });
    return `session-${id}`;
  } } };
}

export const getFirestore = app => live.get(app);
export const doc = db => db;
export function onSnapshot(id) {
  log("listen", id);
  const keepAlive = setInterval(() => {}, 1000);
  return () => {
    clearInterval(keepAlive);
    log("unsubscribe", id);
  };
}
export async function terminate(id) { log("terminate", id); }
export async function signOut(auth) {
  log("sign-out", live.get(auth.app));
  live.delete(auth.app);
}

function verifierFailure(token, code) {
  const api = createFleetApi({
    verifyToken: async () => { throw Object.assign(new Error("Private verifier details"), { code }); },
  });
  const request = { method: "POST", url: "/v1", headers: { authorization: token } };
  const response = { setHeader() {}, end(body) { this.value = new Response(body, { status: this.statusCode }); } };
  return api(request, response).then(() => response.value);
}

globalThis.fetch = async (url, { body, headers }) => {
  if (url.hostname !== "example.invalid" || url.pathname !== "/v1") throw new Error("Unexpected fixture endpoint");
  const { op, rootId, taskId } = JSON.parse(body);
  const { errors, owners, state, revision, verifierError } = control();
  const token = headers.Authorization;
  log("request", token, op, rootId, taskId ?? null);
  if (verifierError) return verifierFailure(token, verifierError);
  if (errors?.[op]) {
    const [status, error] = errors[op];
    return Response.json({ error }, { status });
  }
  if (owners?.[taskId] && owners[taskId] !== rootId)
    return Response.json({ error: "Fixture task outside root" }, { status: 403 });
  if (op === "download") return Response.json({ artifact: { name: "result.txt" }, bytes: "cmVzdWx0" });
  if (op === "cancel") return Response.json({ canceled: true });
  return Response.json({ task: { id: taskId, state: state ?? "TASK_STATE_COMPLETED", source: { revision } } });
};

process.once("exit", code => log("exit", code));
