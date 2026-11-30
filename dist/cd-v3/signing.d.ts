import { type KeyObject } from "node:crypto";
/**
 * CD V3 signed admission and rerun grants. The signed bytes are a caller-supplied header that names
 * the lane's version/profile, then `name=value` lines joined by `\n` with no trailing newline. The
 * header is trusted caller policy, so an existing adapter keeps its established bytes per lane and
 * a signature made for one lane never verifies in another. Every value is signed verbatim; in
 * particular `scheduled-for` keeps whichever strict UTC spelling the adapter issued.
 */
export interface AdmissionFields {
    repository: string;
    channel: string;
    schedulerId: string;
    scheduledFor: string;
    /** Signed as `String(upload)`, so `true` and `"true"` sign the same bytes. */
    upload: boolean | string;
    /** Absent (undefined, null or empty) signs as `-`. */
    sourceSha?: string | null;
}
export interface GrantFields {
    repository: string;
    channel: string;
    runId: number;
    runAttempt: number;
    sourceSha: string;
}
export type SignatureRefusal = "invalid-header" | "missing-field" | "invalid-field" | "invalid-scheduled-for" | "wrong-repository" | "wrong-channel" | "wrong-scheduler" | "wrong-run" | "wrong-source" | "invalid-key" | "wrong-key-type" | "malformed-signature" | "bad-signature";
export type Verification = {
    ok: true;
    content: string;
} | {
    ok: false;
    reason: SignatureRefusal;
    detail: string;
};
/** Raised by the content builders; verification turns it into a refusal. */
export declare class ContentError extends Error {
    readonly reason: SignatureRefusal;
    constructor(reason: SignatureRefusal, message: string);
}
/** The exact bytes an admission signature covers. Throws `ContentError` on a missing or unsafe field. */
export declare function admissionContent(signingHeader: string, fields: AdmissionFields): string;
/** The exact bytes a rerun grant covers: one run attempt of one source in one lane. */
export declare function grantContent(signingHeader: string, fields: GrantFields): string;
export interface AdmissionVerification {
    /** The lane's trusted version/profile header. */
    header: string;
    publicKey: KeyObject | string;
    signature: unknown;
    /** The inputs the run was dispatched with. */
    fields: AdmissionFields;
    /** What this run trusts: its own repository and the lane's scheduler policy. */
    expected: {
        repository: string;
        schedulerId: string;
        channel?: string;
    };
}
/** Verifies a scheduled dispatch's signed inputs. Never throws for bad input; returns the refusal. */
export declare function verifyAdmission(input: AdmissionVerification): Verification;
export interface GrantVerification {
    header: string;
    publicKey: KeyObject | string;
    signature: unknown;
    /** The fields the grant claims. */
    grant: GrantFields;
    /** This exact run attempt, as the runner reports it, and the source it checked out. */
    expected: GrantFields;
}
/**
 * Verifies a failed-job rerun grant. A grant authorizes exactly one run attempt of one source; it
 * never stands in for a missing dispatch, and withdrawal stays with the consumer.
 */
export declare function verifyGrant(input: GrantVerification): Verification;
