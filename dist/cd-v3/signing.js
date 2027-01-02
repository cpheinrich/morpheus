import { createPublicKey, verify } from "node:crypto";
import { parseUtcInstant } from "./occurrence.js";
/** Raised by the content builders; verification turns it into a refusal. */
export class ContentError extends Error {
    reason;
    constructor(reason, message) {
        super(message);
        this.reason = reason;
    }
}
/** Ed25519 signatures are 64 bytes: exactly 86 base64 characters plus `==` padding. */
const SIGNATURE = /^[A-Za-z0-9+/]{86}==$/;
function header(text) {
    if (typeof text !== "string" || text === "" || /[\r\n]/.test(text)) {
        throw new ContentError("invalid-header", "the signing header must be one non-empty line");
    }
    return text;
}
function line(name, value) {
    if (value === undefined || value === null || value === "")
        throw new ContentError("missing-field", `${name} is missing`);
    if (typeof value !== "string")
        throw new ContentError("invalid-field", `${name} must be a string`);
    if (/[\r\n=]/.test(value))
        throw new ContentError("invalid-field", `${name} must not contain CR, LF or "="`);
    return `${name}=${value}`;
}
function positive(name, value) {
    if (!Number.isSafeInteger(value) || value < 1)
        throw new ContentError("invalid-field", `${name} must be a positive integer`);
    return String(value);
}
/** The exact bytes an admission signature covers. Throws `ContentError` on a missing or unsafe field. */
export function admissionContent(signingHeader, fields) {
    const upload = typeof fields.upload === "boolean" ? String(fields.upload) : fields.upload;
    const source = fields.sourceSha === undefined || fields.sourceSha === null || fields.sourceSha === "" ? "-" : fields.sourceSha;
    return [
        header(signingHeader),
        line("repository", fields.repository),
        line("channel", fields.channel),
        line("scheduler-id", fields.schedulerId),
        line("scheduled-for", fields.scheduledFor),
        line("upload", upload),
        line("source-sha", source),
    ].join("\n");
}
/** The exact bytes a rerun grant covers: one run attempt of one source in one lane. */
export function grantContent(signingHeader, fields) {
    return [
        header(signingHeader),
        line("repository", fields.repository),
        line("channel", fields.channel),
        line("run", `${positive("run id", fields.runId)}:${positive("run attempt", fields.runAttempt)}`),
        line("source-sha", fields.sourceSha),
    ].join("\n");
}
function refuse(reason, detail) {
    return { ok: false, reason, detail };
}
function publicKey(key) {
    let object;
    try {
        object = typeof key === "string" ? createPublicKey(key) : key;
    }
    catch {
        return refuse("invalid-key", "the verification key is not a readable public key");
    }
    if (object.type !== "public" || object.asymmetricKeyType !== "ed25519") {
        return refuse("wrong-key-type", `the verification key must be an Ed25519 public key, not ${object.asymmetricKeyType ?? object.type}`);
    }
    return object;
}
function signed(content, key, signature) {
    let bytes;
    try {
        bytes = content();
    }
    catch (error) {
        if (error instanceof ContentError)
            return refuse(error.reason, error.message);
        throw error;
    }
    const object = publicKey(key);
    if ("ok" in object)
        return object;
    if (typeof signature !== "string" || !SIGNATURE.test(signature)) {
        return refuse("malformed-signature", "the signature must be 64 bytes of padded standard base64");
    }
    if (!verify(null, Buffer.from(bytes, "utf8"), object, Buffer.from(signature, "base64"))) {
        return refuse("bad-signature", "the signature does not cover these inputs for this lane");
    }
    return { ok: true, content: bytes };
}
/** Verifies a scheduled dispatch's signed inputs. Never throws for bad input; returns the refusal. */
export function verifyAdmission(input) {
    const { fields, expected } = input;
    return signed(() => {
        const content = admissionContent(input.header, fields);
        if (!parseUtcInstant(fields.scheduledFor)) {
            throw new ContentError("invalid-scheduled-for", "scheduled-for must be a strict UTC instant like 2026-01-01T00:00:00Z or 2026-01-01T00:00:00.000Z");
        }
        if (fields.repository !== expected.repository)
            throw new ContentError("wrong-repository", "admission is for another repository");
        if (expected.channel !== undefined && fields.channel !== expected.channel)
            throw new ContentError("wrong-channel", "admission is for another channel");
        if (fields.schedulerId !== expected.schedulerId)
            throw new ContentError("wrong-scheduler", "admission names another scheduler identity");
        return content;
    }, input.publicKey, input.signature);
}
/**
 * Verifies a failed-job rerun grant. A grant authorizes exactly one run attempt of one source; it
 * never stands in for a missing dispatch, and withdrawal stays with the consumer.
 */
export function verifyGrant(input) {
    const { grant, expected } = input;
    return signed(() => {
        const content = grantContent(input.header, grant);
        grantContent(input.header, expected);
        if (grant.repository !== expected.repository)
            throw new ContentError("wrong-repository", "grant is for another repository");
        if (grant.channel !== expected.channel)
            throw new ContentError("wrong-channel", "grant is for another channel");
        if (grant.runId !== expected.runId || grant.runAttempt !== expected.runAttempt) {
            throw new ContentError("wrong-run", `grant is for run ${grant.runId}:${grant.runAttempt}, not ${expected.runId}:${expected.runAttempt}`);
        }
        if (grant.sourceSha !== expected.sourceSha)
            throw new ContentError("wrong-source", "grant is for another source");
        return content;
    }, input.publicKey, input.signature);
}
//# sourceMappingURL=signing.js.map