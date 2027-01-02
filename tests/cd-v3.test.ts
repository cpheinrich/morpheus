import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  ADMISSION_WINDOW_MS,
  REPLAY_AFTER_MS,
  admissionContent,
  checkAdmissionHistory,
  grantContent,
  historySince,
  parseStagingReceipt,
  parseUtcInstant,
  promotionEligibility,
  reconcileDispatch,
  verifyAdmission,
  verifyGrant,
  type AdmissionFields,
  type GrantFields,
  type OccurrenceRun,
  type PersistedDispatch,
  type PromotionExpectation,
} from "../src/cd-v3/index.js";

// Synthetic protocol fixtures only: a fixed test seed, an example repository and fake identities.
const seed = Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), Buffer.alloc(32, 7)]);
const privateKey = createPrivateKey({ key: seed, format: "der", type: "pkcs8" });
const publicKey = createPublicKey(privateKey);
const publicPem = publicKey.export({ type: "spki", format: "pem" }).toString();

const STAGING = "example-cd-v3 staging/1";
const PRODUCTION = "example-cd-v3 production/1";
const GRANT = "example-cd-v3 grant/1";
const REPO = "example-org/example-app";
const SOURCE = "a".repeat(40);
const NEWER = "b".repeat(40);

const admission: AdmissionFields = {
  repository: REPO,
  channel: "staging",
  schedulerId: "example-staging",
  scheduledFor: "2026-01-01T06:00:00Z",
  upload: true,
};
const expectedAdmission = { repository: REPO, schedulerId: "example-staging", channel: "staging" };
// Pinned bytes: a signature an existing adapter already issued must keep verifying.
const ADMISSION_BYTES = [
  STAGING,
  "repository=example-org/example-app",
  "channel=staging",
  "scheduler-id=example-staging",
  "scheduled-for=2026-01-01T06:00:00Z",
  "upload=true",
  "source-sha=-",
].join("\n");
const ADMISSION_SIGNATURE = "IrSo9d1/L8JFtJA7zYOfMmXdITyopqj8ftZ68OhTKjWN+Hb4oncilRyI8vPWpHaVfS33XhUu8rtK84TV83DpBg==";
// The same occurrence in the millisecond spelling another existing adapter issues, signed verbatim.
const MILLIS = "2026-01-01T06:00:00.000Z";
const MILLIS_BYTES = ADMISSION_BYTES.replace("scheduled-for=2026-01-01T06:00:00Z", `scheduled-for=${MILLIS}`);
const MILLIS_SIGNATURE = "t394ICdfG21BJr92LYsgub+aDfP3m4Al+c28Ecc5KXEM+IJxXugtT4PxvHZmLa8hn0JzAkSyirQ/s/orlRh2Dw==";
// Malformed instants every layer refuses: naive, date-only, offset, other precision, impossible.
const BAD_INSTANTS = [
  "2026-01-01T06:00:00", "2026-01-01", "2026-01-01 06:00:00Z", "2026-01-01T06:00:00+00:00", "2026-01-01T06:00:00z",
  "2026-01-01T06:00Z", "2026-01-01T06:00:00.0Z", "2026-01-01T06:00:00.000000Z", "2026-02-30T06:00:00Z", "2026-01-01T24:00:00Z", "Thu, 01 Jan 2026 06:00:00 GMT",
];

const grant: GrantFields = { repository: REPO, channel: "staging", runId: 1001, runAttempt: 2, sourceSha: SOURCE };
const GRANT_SIGNATURE = "5nfIqqfSdbcpUj1ubVAlrmZGZlc+PMPRJpcsloEmjefqtnKOGcGwvhyxmHdp76siChG8nuDU90jtoBCmPEHIAA==";

function signWith(key: KeyObject, content: string): string {
  return sign(null, Buffer.from(content, "utf8"), key).toString("base64");
}

function admit(fields: Partial<AdmissionFields> & Record<string, unknown> = {}, options: { header?: string; signature?: unknown; key?: KeyObject | string; expected?: typeof expectedAdmission } = {}) {
  const merged = { ...admission, ...fields } as AdmissionFields;
  return verifyAdmission({
    header: options.header ?? STAGING,
    publicKey: options.key ?? publicPem,
    signature: "signature" in options ? options.signature : ADMISSION_SIGNATURE,
    fields: merged,
    expected: options.expected ?? expectedAdmission,
  });
}

describe("signed admission", () => {
  it("verifies the pinned bytes and signature of an existing adapter", () => {
    expect(admissionContent(STAGING, admission)).toBe(ADMISSION_BYTES);
    expect(admit()).toEqual({ ok: true, content: ADMISSION_BYTES });
    expect(admit({ upload: "true" }).ok).toBe(true);
    expect(admit({}, { key: publicKey }).ok).toBe(true);
  });

  it("signs an absent source as '-' and a present source verbatim", () => {
    for (const absent of [undefined, null, ""]) expect(admissionContent(STAGING, { ...admission, sourceSha: absent })).toBe(ADMISSION_BYTES);
    const pinned = { ...admission, sourceSha: SOURCE };
    expect(admissionContent(STAGING, pinned).endsWith(`\nsource-sha=${SOURCE}`)).toBe(true);
    expect(admit({ sourceSha: SOURCE })).toMatchObject({ ok: false, reason: "bad-signature" });
    expect(admit({ sourceSha: SOURCE }, { signature: signWith(privateKey, admissionContent(STAGING, pinned)) }).ok).toBe(true);
  });

  it("refuses a signature from another lane or profile", () => {
    expect(admit({}, { header: PRODUCTION, expected: expectedAdmission })).toMatchObject({ ok: false, reason: "bad-signature" });
    const production = { ...admission, channel: "production" };
    expect(admit(production)).toMatchObject({ ok: false, reason: "wrong-channel" });
    expect(admit({}, { expected: { ...expectedAdmission, repository: "example-org/other-app" } })).toMatchObject({ ok: false, reason: "wrong-repository" });
  });

  it("refuses a wrong scheduler identity even with a valid signature for it", () => {
    const other = { ...admission, schedulerId: "example-other" };
    const signature = signWith(privateKey, admissionContent(STAGING, other));
    expect(admit(other, { signature })).toMatchObject({ ok: false, reason: "wrong-scheduler" });
  });

  it("refuses tampered inputs", () => {
    expect(admit({ upload: false })).toMatchObject({ ok: false, reason: "bad-signature" });
    expect(admit({ scheduledFor: "2026-01-01T12:00:00Z" })).toMatchObject({ ok: false, reason: "bad-signature" });
  });

  it("refuses missing fields and CR, LF or '=' in values", () => {
    for (const name of ["repository", "channel", "schedulerId", "scheduledFor", "upload"] as const) {
      expect(admit({ [name]: undefined }), name).toMatchObject({ ok: false, reason: "missing-field" });
      expect(admit({ [name]: "" }), name).toMatchObject({ ok: false, reason: "missing-field" });
    }
    for (const bad of ["staging\n", "stag\ring", "chan=nel"]) expect(admit({ channel: bad }), bad).toMatchObject({ ok: false, reason: "invalid-field" });
    expect(admit({ sourceSha: "a=b" })).toMatchObject({ ok: false, reason: "invalid-field" });
    expect(admit({ upload: 1 as unknown as boolean })).toMatchObject({ ok: false, reason: "invalid-field" });
    for (const header of ["", "two\nlines", "cr\r"]) expect(admit({}, { header }), JSON.stringify(header)).toMatchObject({ ok: false, reason: "invalid-header" });
  });

  it("verifies both strict UTC spellings over their exact issued bytes, without normalizing", () => {
    expect(MILLIS_BYTES).toContain("\nscheduled-for=2026-01-01T06:00:00.000Z\n");
    expect(admissionContent(STAGING, { ...admission, scheduledFor: MILLIS })).toBe(MILLIS_BYTES);
    expect(admit({ scheduledFor: MILLIS }, { signature: MILLIS_SIGNATURE })).toEqual({ ok: true, content: MILLIS_BYTES });
    expect(admit({}, { signature: ADMISSION_SIGNATURE })).toEqual({ ok: true, content: ADMISSION_BYTES });
    // Each spelling's proof covers only its own bytes.
    expect(admit({ scheduledFor: MILLIS }, { signature: ADMISSION_SIGNATURE })).toMatchObject({ ok: false, reason: "bad-signature" });
    expect(admit({}, { signature: MILLIS_SIGNATURE })).toMatchObject({ ok: false, reason: "bad-signature" });
    expect(parseUtcInstant(MILLIS)!.getTime()).toBe(Date.UTC(2026, 0, 1, 6));
    expect(parseUtcInstant(admission.scheduledFor)!.getTime()).toBe(Date.UTC(2026, 0, 1, 6));
    expect(parseUtcInstant("2026-01-01T06:00:00.123Z")!.getTime()).toBe(Date.UTC(2026, 0, 1, 6, 0, 0, 123));
  });

  it("refuses a malformed occurrence instant", () => {
    for (const bad of [...BAD_INSTANTS, undefined, 0]) expect(parseUtcInstant(bad), String(bad)).toBeNull();
    for (const scheduledFor of BAD_INSTANTS) {
      const fields = { ...admission, scheduledFor };
      expect(admit(fields, { signature: signWith(privateKey, admissionContent(STAGING, fields)) }), scheduledFor)
        .toMatchObject({ ok: false, reason: "invalid-scheduled-for" });
    }
  });

  it("refuses malformed signatures", () => {
    const url = ADMISSION_SIGNATURE.replace(/\+/g, "-").replace(/\//g, "_");
    for (const signature of [undefined, 42, "", "not base64!", ADMISSION_SIGNATURE.slice(0, -2), `${ADMISSION_SIGNATURE}AA`, url, ` ${ADMISSION_SIGNATURE}`]) {
      expect(admit({}, { signature }), String(signature)).toMatchObject({ ok: false, reason: "malformed-signature" });
    }
    expect(admit({}, { signature: `${"A".repeat(86)}==` })).toMatchObject({ ok: false, reason: "bad-signature" });
  });

  it("refuses keys that are not Ed25519 public keys", () => {
    const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 }).publicKey;
    const ed448 = generateKeyPairSync("ed448").publicKey;
    for (const key of [rsa, ed448, privateKey]) expect(admit({}, { key }), key.asymmetricKeyType).toMatchObject({ ok: false, reason: "wrong-key-type" });
    expect(admit({}, { key: "-----BEGIN PUBLIC KEY-----\nnot a key\n-----END PUBLIC KEY-----" })).toMatchObject({ ok: false, reason: "invalid-key" });
    const unrelated = generateKeyPairSync("ed25519").publicKey;
    expect(admit({}, { key: unrelated })).toMatchObject({ ok: false, reason: "bad-signature" });
  });
});

describe("signed rerun grant", () => {
  const verify = (claimed: Partial<GrantFields>, expected: Partial<GrantFields> = {}, header = GRANT, signature: unknown = GRANT_SIGNATURE) =>
    verifyGrant({ header, publicKey: publicPem, signature, grant: { ...grant, ...claimed }, expected: { ...grant, ...expected } });

  it("verifies the pinned bytes for exactly one run attempt and source", () => {
    expect(grantContent(GRANT, grant)).toBe(`${GRANT}\nrepository=${REPO}\nchannel=staging\nrun=1001:2\nsource-sha=${SOURCE}`);
    expect(verify({})).toMatchObject({ ok: true });
  });

  it("refuses another attempt, run, source, channel or lane", () => {
    expect(verify({}, { runAttempt: 3 })).toMatchObject({ ok: false, reason: "wrong-run" });
    expect(verify({}, { runId: 1002 })).toMatchObject({ ok: false, reason: "wrong-run" });
    expect(verify({}, { sourceSha: NEWER })).toMatchObject({ ok: false, reason: "wrong-source" });
    expect(verify({}, { channel: "production" })).toMatchObject({ ok: false, reason: "wrong-channel" });
    expect(verify({}, { repository: "example-org/other-app" })).toMatchObject({ ok: false, reason: "wrong-repository" });
    // A grant re-labelled for this attempt does not carry a signature for it.
    expect(verify({ runAttempt: 3 }, { runAttempt: 3 })).toMatchObject({ ok: false, reason: "bad-signature" });
    expect(verify({}, {}, "example-cd-v3 grant/2")).toMatchObject({ ok: false, reason: "bad-signature" });
  });

  it("refuses malformed run numbers, sources and signatures", () => {
    for (const runAttempt of [0, -1, 1.5, Number.NaN]) expect(verify({ runAttempt }, { runAttempt }), String(runAttempt)).toMatchObject({ ok: false, reason: "invalid-field" });
    expect(verify({ sourceSha: "" }, { sourceSha: "" })).toMatchObject({ ok: false, reason: "missing-field" });
    expect(verify({}, {}, GRANT, "AAAA")).toMatchObject({ ok: false, reason: "malformed-signature" });
  });
});

const OCCURRENCE = { schedulerId: "example-staging", scheduledFor: "2026-01-01T06:00:00Z" };
const SLOT = Date.parse(OCCURRENCE.scheduledFor);
const TITLE = "Example delivery [schedule:example-staging:2026-01-01T06:00:00Z]";
const marker = (attempt: number, conclusion: string | null = "success") => ({
  id: attempt * 10,
  run_attempt: attempt,
  steps: [
    { name: "Scheduler admission", status: "completed", conclusion: "success" },
    { name: "Scheduler occurrence admitted", status: "completed", conclusion },
  ],
});
const at = (ms: number) => new Date(SLOT + ms).toISOString();
function run(id: number, overrides: Partial<OccurrenceRun> = {}): OccurrenceRun {
  return { id, display_title: TITLE, created_at: at(60_000), conclusion: null, jobs: [], ...overrides };
}

describe("admission history", () => {
  const check = (runs: OccurrenceRun[] | null, runAttempt = 1, runId = 1) => checkAdmissionHistory({ ...OCCURRENCE, runId, runAttempt, runs });

  it("admits the first run of an occurrence", () => {
    expect(check([run(1), run(9, { display_title: "Example delivery [schedule:example-staging:2026-01-01T12:00:00Z]", conclusion: "cancelled" })]))
      .toMatchObject({ kind: "admit" });
  });

  it("rejects a run missing from its own history or not named for the occurrence", () => {
    expect(check([run(2)])).toMatchObject({ kind: "reject", reason: expect.stringContaining("missing") });
    expect(check([run(1, { display_title: "Example delivery" })])).toMatchObject({ kind: "reject" });
  });

  it("rejects creation more than 24 hours after the occurrence, at one millisecond", () => {
    expect(check([run(1, { created_at: at(ADMISSION_WINDOW_MS) })])).toMatchObject({ kind: "admit" });
    expect(check([run(1, { created_at: at(ADMISSION_WINDOW_MS + 1) })])).toMatchObject({ kind: "reject", reason: expect.stringContaining("24 hours") });
  });

  it("rejects an occurrence another run explicitly withdrew or already admitted", () => {
    expect(check([run(1), run(2, { conclusion: "cancelled", withdrawn: true })])).toMatchObject({ kind: "reject", runId: 2, reason: expect.stringContaining("withdrawn") });
    expect(check([run(1), run(2, { withdrawn: true, jobs: null })])).toMatchObject({ kind: "reject", runId: 2 });
    expect(check([run(1, { withdrawn: true })])).toMatchObject({ kind: "reject", runId: 1, reason: "this run was withdrawn" });
    expect(check([run(1), run(3, { conclusion: "failure", jobs: [marker(1)] })])).toMatchObject({ kind: "reject", runId: 3 });
    expect(check([run(1), run(3, { conclusion: "cancelled", jobs: [marker(1)] })])).toMatchObject({ kind: "reject", runId: 3 });
    expect(check([run(1), run(3, { jobs: [marker(1, "skipped")] })])).toMatchObject({ kind: "admit" });
  });

  it("admits a replay whose pending original was cancelled without admission or withdrawal", () => {
    const replaced = run(1, { created_at: at(30_000), conclusion: "cancelled" });
    expect(check([replaced, run(2, { created_at: at(11 * 60_000) })], 1, 2)).toMatchObject({ kind: "admit" });
    expect(check([replaced, run(2), run(3, { conclusion: "cancelled", jobs: null })], 1, 2)).toMatchObject({ kind: "hold" });
  });

  it("decodes either strict spelling of the occurrence and its run times", () => {
    const millis = (runs: OccurrenceRun[]) => checkAdmissionHistory({ schedulerId: OCCURRENCE.schedulerId, scheduledFor: MILLIS, runId: 1, runAttempt: 1, runs });
    const titled = (id: number, overrides: Partial<OccurrenceRun> = {}) => run(id, { display_title: `Example delivery [schedule:example-staging:${MILLIS}]`, ...overrides });
    // GitHub reports whole seconds; the 24-hour boundary decodes to the same millisecond either way.
    expect(millis([titled(1, { created_at: "2026-01-02T06:00:00Z" })])).toMatchObject({ kind: "admit" });
    expect(millis([titled(1, { created_at: "2026-01-02T06:00:00.001Z" })])).toMatchObject({ kind: "reject", reason: expect.stringContaining("24 hours") });
    expect(check([run(1, { created_at: "2026-01-02T06:00:01Z" })])).toMatchObject({ kind: "reject", reason: expect.stringContaining("24 hours") });
    // A run named in the other spelling is the same occurrence.
    expect(millis([titled(1), run(2, { jobs: [marker(1)] })])).toMatchObject({ kind: "reject", runId: 2 });
    expect(check([run(1), titled(2, { jobs: [marker(1)] })])).toMatchObject({ kind: "reject", runId: 2 });
    // A sub-second instant is a different occurrence from its whole second.
    const subSecond = "2026-01-01T06:00:00.123Z";
    const own = run(1, { display_title: `Example delivery [schedule:example-staging:${subSecond}]` });
    expect(checkAdmissionHistory({ ...OCCURRENCE, scheduledFor: subSecond, runId: 1, runAttempt: 1, runs: [own, run(2, { jobs: [marker(1)] })] })).toMatchObject({ kind: "admit" });
    for (const created_at of ["2026-01-01T06:01:00", "2026-01-01", "2026-01-01T06:01:00+00:00"]) {
      expect(check([run(1, { created_at })]), created_at).toMatchObject({ kind: "hold" });
    }
    for (const scheduledFor of BAD_INSTANTS) {
      expect(checkAdmissionHistory({ ...OCCURRENCE, scheduledFor, runId: 1, runAttempt: 1, runs: [run(1)] }), scheduledFor).toMatchObject({ kind: "reject" });
    }
  });

  it("rejects a rerun whose earlier attempt admitted, and reconciles the exact original attempt later", () => {
    const late = run(1, { created_at: at(ADMISSION_WINDOW_MS + 60_000), conclusion: "success", jobs: [marker(1)] });
    expect(check([late, run(2, { conclusion: "cancelled" })], 1)).toMatchObject({ kind: "reconcile" });
    // A later explicit withdrawal does not mask the admission this attempt already made.
    expect(check([{ ...late, withdrawn: true }, run(2, { conclusion: "cancelled", withdrawn: true })], 1)).toMatchObject({ kind: "reconcile" });
    expect(check([late], 2)).toMatchObject({ kind: "reject", reason: expect.stringContaining("grant") });
  });

  it("holds when history or jobs are unreadable", () => {
    expect(check(null)).toMatchObject({ kind: "hold" });
    expect(check([run(1, { jobs: null })])).toMatchObject({ kind: "hold" });
    expect(check([run(1), run(2, { jobs: undefined })])).toMatchObject({ kind: "hold" });
    expect(check([run(1, { created_at: "yesterday" })])).toMatchObject({ kind: "hold" });
  });
});

describe("lost-dispatch reconciliation", () => {
  const requestedAt = at(30_000);
  const inputs = { "scheduler-id": "example-staging", "scheduled-for": OCCURRENCE.scheduledFor, upload: "true", signature: ADMISSION_SIGNATURE };
  const dispatch: PersistedDispatch = { ...OCCURRENCE, requestedAt, inputs };
  const since = historySince(dispatch).toISOString();
  const history = (runs: OccurrenceRun[], overrides = {}) => ({ complete: true, since, runs, ...overrides });
  const after = (ms: number, base = requestedAt) => new Date(Date.parse(base) + ms);

  it("reads history from an hour before the request", () => {
    expect(since).toBe(new Date(Date.parse(requestedAt) - 60 * 60_000).toISOString());
  });

  it("replays the same inputs only at ten minutes since the request", () => {
    expect(reconcileDispatch(dispatch, history([]), after(REPLAY_AFTER_MS - 1)))
      .toEqual({ kind: "wait", until: after(REPLAY_AFTER_MS).toISOString() });
    const replay = reconcileDispatch(dispatch, history([]), after(REPLAY_AFTER_MS));
    expect(replay).toEqual({ kind: "replay", inputs });
    if (replay.kind === "replay") expect(replay.inputs).not.toBe(inputs);
  });

  it("measures the replay interval from the last replay", () => {
    const replayed = { ...dispatch, lastReplayAt: at(20 * 60_000) };
    expect(reconcileDispatch(replayed, history([]), after(REPLAY_AFTER_MS - 1, replayed.lastReplayAt))).toMatchObject({ kind: "wait" });
    expect(reconcileDispatch(replayed, history([]), after(REPLAY_AFTER_MS, replayed.lastReplayAt))).toEqual({ kind: "replay", inputs });
  });

  it("prefers the admitted run, else the earliest, matching title or name", () => {
    const earliest = run(5, { created_at: at(40_000), jobs: [marker(1, "skipped")] });
    const admitted = run(7, { created_at: at(90_000), jobs: [marker(1)] });
    const named = run(4, { display_title: undefined, name: TITLE, created_at: at(50_000) });
    const other = run(3, { display_title: "Example delivery [schedule:example-production:2026-01-01T06:00:00Z]", created_at: at(1) });
    const late = after(24 * 60 * 60_000);
    expect(reconcileDispatch(dispatch, history([earliest, admitted, named, other]), late)).toEqual({ kind: "found", runId: 7, admitted: true });
    expect(reconcileDispatch(dispatch, history([named, earliest, other]), late)).toEqual({ kind: "found", runId: 5, admitted: false });
    expect(reconcileDispatch(dispatch, history([other]), late)).toEqual({ kind: "replay", inputs });
  });

  it("ignores a pending original cancelled without admission and replays, then finds the replay", () => {
    const original = run(5, { created_at: at(40_000), conclusion: "cancelled" });
    const replayRun = run(6, { created_at: at(11 * 60_000) });
    expect(reconcileDispatch(dispatch, history([original]), after(REPLAY_AFTER_MS - 1))).toMatchObject({ kind: "wait" });
    expect(reconcileDispatch(dispatch, history([original]), after(REPLAY_AFTER_MS))).toEqual({ kind: "replay", inputs });
    const replayed = { ...dispatch, lastReplayAt: after(REPLAY_AFTER_MS).toISOString() };
    expect(reconcileDispatch(replayed, history([original, replayRun]), after(REPLAY_AFTER_MS * 3))).toEqual({ kind: "found", runId: 6, admitted: false });
    expect(reconcileDispatch(replayed, history([original, run(6, { jobs: [marker(1)] })]), after(REPLAY_AFTER_MS * 3))).toEqual({ kind: "found", runId: 6, admitted: true });
    // A cancelled run that had admitted still took the occurrence.
    expect(reconcileDispatch(dispatch, history([{ ...original, jobs: [marker(1)] }]), after(REPLAY_AFTER_MS))).toEqual({ kind: "found", runId: 5, admitted: true });
  });

  it("never replays an explicitly withdrawn occurrence, without masking an earlier admission", () => {
    const late = after(REPLAY_AFTER_MS * 10);
    const withdrawn = run(5, { created_at: at(40_000), conclusion: "cancelled", withdrawn: true });
    expect(reconcileDispatch(dispatch, history([withdrawn]), late)).toEqual({ kind: "withdrawn", runId: 5 });
    expect(reconcileDispatch(dispatch, history([withdrawn, run(6, { created_at: at(20_000) })]), late)).toEqual({ kind: "withdrawn", runId: 5 });
    expect(reconcileDispatch(dispatch, history([withdrawn, run(6, { jobs: [marker(1)] })]), late)).toEqual({ kind: "found", runId: 6, admitted: true });
    expect(reconcileDispatch(dispatch, history([{ ...withdrawn, jobs: [marker(1)] }]), late)).toEqual({ kind: "found", runId: 5, admitted: true });
    expect(reconcileDispatch(dispatch, history([{ ...withdrawn, jobs: null }]), late)).toMatchObject({ kind: "hold" });
  });

  it("decodes both strict spellings of persisted times and refuses malformed ones", () => {
    const seconds = { ...dispatch, requestedAt: "2026-01-01T06:00:30Z", lastReplayAt: "2026-01-01T06:20:00.000Z" };
    expect(historySince(seconds).toISOString()).toBe("2026-01-01T05:00:30.000Z");
    expect(reconcileDispatch(seconds, history([]), new Date("2026-01-01T06:29:59.999Z"))).toEqual({ kind: "wait", until: "2026-01-01T06:30:00.000Z" });
    expect(reconcileDispatch(seconds, history([], { since: "2026-01-01T05:00:30Z" }), new Date("2026-01-01T06:30:00Z"))).toEqual({ kind: "replay", inputs });
    expect(reconcileDispatch({ ...dispatch, scheduledFor: MILLIS }, history([run(5, { display_title: `X [schedule:example-staging:${MILLIS}]` })]), after(REPLAY_AFTER_MS)))
      .toEqual({ kind: "found", runId: 5, admitted: false });
    const late = after(REPLAY_AFTER_MS * 10);
    for (const bad of BAD_INSTANTS) {
      expect(reconcileDispatch({ ...dispatch, requestedAt: bad }, history([]), late), bad).toMatchObject({ kind: "hold" });
      expect(reconcileDispatch({ ...dispatch, lastReplayAt: bad }, history([]), late), bad).toMatchObject({ kind: "hold" });
      expect(reconcileDispatch({ ...dispatch, scheduledFor: bad }, history([]), late), bad).toMatchObject({ kind: "hold" });
      expect(reconcileDispatch(dispatch, history([], { since: bad }), late), bad).toMatchObject({ kind: "hold" });
      expect(reconcileDispatch(dispatch, history([run(5, { created_at: bad })]), late), bad).toMatchObject({ kind: "hold" });
      expect(() => historySince({ requestedAt: bad }), bad).toThrow();
    }
    for (const now of [new Date(Number.NaN), "2026-01-02T00:00:00Z" as unknown as Date, undefined as unknown as Date]) {
      expect(reconcileDispatch(dispatch, history([]), now), String(now)).toEqual({ kind: "hold", reason: "the current time is unreadable" });
    }
  });

  it("holds on unreadable truth instead of replaying", () => {
    const late = after(REPLAY_AFTER_MS * 10);
    expect(reconcileDispatch(dispatch, null, late)).toMatchObject({ kind: "hold" });
    expect(reconcileDispatch(dispatch, history([], { complete: false }), late)).toMatchObject({ kind: "hold" });
    expect(reconcileDispatch(dispatch, history([], { since: requestedAt }), late)).toMatchObject({ kind: "hold" });
    expect(reconcileDispatch(dispatch, history([run(5, { jobs: null })]), late)).toMatchObject({ kind: "hold" });
    expect(reconcileDispatch({ ...dispatch, requestedAt: "soon" }, history([]), late)).toMatchObject({ kind: "hold" });
    expect(reconcileDispatch({ ...dispatch, lastReplayAt: "soon" }, history([]), late)).toMatchObject({ kind: "hold" });
  });
});

describe("staging promotion eligibility", () => {
  const receipt = {
    schemaVersion: 1,
    role: "staging",
    synthetic: false,
    repository: REPO,
    profile: STAGING,
    sourceSha: SOURCE,
    appId: "1000000001",
    bundleId: "com.example.app",
    groupId: "example-internal-group",
    uploadId: "00000000-0000-4000-8000-000000000001",
    buildId: "example-build-1",
    runId: "1001",
    runAttempt: "1",
    buildNumber: "42",
    processingState: "VALID",
    internalBuildState: "IN_BETA_TESTING",
    internalGroupId: "example-internal-group",
    observedAt: "2026-01-01T07:00:00Z",
  };
  const expected: PromotionExpectation = {
    repository: REPO,
    profile: STAGING,
    sourceSha: SOURCE,
    appId: "1000000001",
    bundleId: "com.example.app",
    groupId: "example-internal-group",
    runId: "1001",
    runAttempt: "1",
    uploadId: receipt.uploadId,
    buildId: "example-build-1",
    buildNumber: "42",
  };
  const decide = (value: unknown, overrides: Partial<PromotionExpectation> = {}, ancestry: Parameters<typeof promotionEligibility>[0]["ancestry"] = "ahead") =>
    promotionEligibility({ receipt: value, expected: { ...expected, ...overrides }, ancestry });
  const refused = (value: unknown, overrides: Partial<PromotionExpectation> = {}) => {
    const decision = decide(value, overrides);
    return decision.eligible ? [] : decision.reasons;
  };

  it("promotes the exact source a trusted staging receipt proves, from text or object", () => {
    for (const ancestry of ["first", "same", "ahead"] as const) expect(decide(receipt, {}, ancestry)).toMatchObject({ eligible: true });
    expect(decide(JSON.stringify(receipt))).toEqual({ eligible: true, receipt });
    expect(decide({ ...receipt, internalBuildState: "READY_FOR_BETA_TESTING" })).toMatchObject({ eligible: true });
    const minimal = { ...expected, runId: undefined, runAttempt: undefined, uploadId: undefined, buildId: undefined, buildNumber: undefined };
    expect(promotionEligibility({ receipt, expected: minimal, ancestry: "ahead" })).toMatchObject({ eligible: true });
  });

  it("refuses missing and malformed receipts", () => {
    for (const value of [undefined, null, ""]) expect(refused(value)).toEqual(["missing-receipt"]);
    for (const value of ["{", "[]", { ...receipt, buildId: undefined }, { ...receipt, sourceSha: "abc" }, { ...receipt, runAttempt: 1 }, { ...receipt, schemaVersion: 2 }, { ...receipt, observedAt: "later" }]) {
      expect(refused(value)).toEqual(["malformed-receipt"]);
    }
    expect(parseStagingReceipt("{")).toBeNull();
  });

  it("refuses wrong-role, synthetic and stale receipts", () => {
    expect(refused({ ...receipt, role: "production" })).toEqual(["wrong-role"]);
    expect(refused({ ...receipt, synthetic: true })).toEqual(["synthetic-receipt"]);
    expect(refused(receipt, { sourceSha: NEWER })).toEqual(["stale-source"]);
  });

  it("refuses a receipt from another lane, app or attempt", () => {
    expect(refused(receipt, { profile: PRODUCTION })).toEqual(["wrong-profile"]);
    expect(refused(receipt, { repository: "example-org/other-app" })).toEqual(["wrong-repository"]);
    expect(refused(receipt, { appId: "1000000002" })).toEqual(["wrong-app"]);
    expect(refused(receipt, { bundleId: "com.example.other" })).toEqual(["wrong-bundle"]);
    expect(refused({ ...receipt, internalGroupId: "example-other-group" })).toEqual(["wrong-group"]);
    expect(refused(receipt, { runAttempt: "2" })).toEqual(["wrong-run"]);
    expect(refused(receipt, { uploadId: "00000000-0000-4000-8000-000000000002" })).toEqual(["wrong-upload"]);
    expect(refused(receipt, { buildId: "example-build-2" })).toEqual(["wrong-build"]);
    expect(refused(receipt, { buildNumber: "43" })).toEqual(["wrong-build-number"]);
  });

  it("refuses builds without valid processing and internal readiness", () => {
    expect(refused({ ...receipt, processingState: "PROCESSING" })).toEqual(["processing-not-valid"]);
    expect(refused({ ...receipt, internalBuildState: "PROCESSING_EXCEPTION" })).toEqual(["not-internally-ready"]);
  });

  it("refuses a source that would regress or whose ancestry is unproven", () => {
    for (const ancestry of ["behind", "diverged"] as const) expect(decide(receipt, {}, ancestry)).toEqual({ eligible: false, reasons: ["source-regression"] });
    expect(decide(receipt, {}, "unknown")).toEqual({ eligible: false, reasons: ["ancestry-unproven"] });
    expect(decide(receipt, {}, "newer" as never)).toEqual({ eligible: false, reasons: ["ancestry-unproven"] });
    // A newer staging receipt promotes its own source only; the older one is stale for it.
    expect(refused({ ...receipt, sourceSha: NEWER })).toEqual(["stale-source"]);
    expect(decide({ ...receipt, sourceSha: NEWER }, { sourceSha: NEWER }, "ahead")).toMatchObject({ eligible: true });
  });
});
