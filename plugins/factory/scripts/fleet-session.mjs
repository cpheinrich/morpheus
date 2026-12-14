import { isDeepStrictEqual } from "node:util";
import { fleetControllerPath } from "../src/config.mjs";

let current;
let reading = Promise.resolve();
let stopping = false;
const sessions = new Set();

function dispose(session) {
  void session.client.then(client => client.close()).catch(() => {}).finally(() => {
    sessions.delete(session.closed);
    session.finishClose();
  });
}

function retire(session = current) {
  if (!session || session !== current) return;
  current = undefined;
  if (session.active === 0) dispose(session);
}

function start(key, config, connect) {
  const { promise: closed, resolve: finishClose } = Promise.withResolvers();
  const session = { key, closed, finishClose, active: 0 };
  session.client = connect(config).then(client => ({
    ...client,
    async call(op, body, beforeSend) {
      try { return await client.call(op, body, beforeSend); }
      catch (error) {
        if (authenticationRejected(error)) retire(session);
        throw error;
      }
    },
  }), error => {
    retire(session);
    throw error;
  });
  sessions.add(closed);
  return session;
}

// Order reads and session acquisition together. An older file read must not replace a
// newer enrollment, and the queue must never wait for sign-in or a Fleet operation.
function readEnrollment(use) {
  const next = reading.then(async () => {
    if (stopping) throw new Error("Factory MCP is closing.");
    const { readFleetConfig, connectFleet } = await import("../src/fleet-client.mjs");
    const path = fleetControllerPath();
    const config = await readFleetConfig(path).catch(error => {
      retire();
      throw error;
    });
    if (stopping) throw new Error("Factory MCP is closing.");
    const { endpoint, firebase, databaseId, email, password } = config ?? {};
    const key = { path, endpoint, firebase, databaseId, email, password };
    if (current && !isDeepStrictEqual(current.key, key)) retire();
    return use(config, key, connectFleet);
  });
  reading = next.then(() => {}, () => {});
  return next;
}

export function readControllerEnrollment() {
  return readEnrollment(config => config);
}

const invalidCredentials = new Set([
  "auth/user-token-expired", "auth/invalid-user-token", "auth/user-disabled", "auth/user-not-found",
]);

function authenticationRejected(error) {
  // Only the Fleet API's own identity rejection qualifies as a server-side auth failure.
  return invalidCredentials.has(error?.code) ||
    (error?.status === 401 && error.message === "Invalid Factory identity");
}

export async function withFleetSession(operation) {
  const session = await readEnrollment((config, key, connect) => {
    const session = current ??= start(key, config, connect);
    session.active++;
    return session;
  });
  const reread = () => readEnrollment(config => {
    if (session !== current) throw new Error("Factory authentication changed during the write. Retry explicitly.");
    return config;
  });
  try { return await operation(await session.client, reread); }
  finally {
    session.active--;
    if (session.active === 0 && session !== current) dispose(session);
  }
}

export function closeFleetSession() {
  stopping = true;
  retire();
  return Promise.all(sessions);
}
