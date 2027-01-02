import { z } from "zod";
/**
 * Read-only staging-to-production promotion eligibility. The caller reads the staging receipt
 * from its own trusted store (never a run's self-report alone), proves source ancestry against
 * what production last received, and owns every provider call and the promotion itself.
 */
const digits = z.string().regex(/^[1-9][0-9]*$/);
const token = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/);
/** Apple's internal build states in which internal testers can install the build. */
export const INTERNALLY_READY_STATES = ["READY_FOR_BETA_TESTING", "IN_BETA_TESTING"];
export const stagingReceiptSchema = z.object({
    schemaVersion: z.literal(1),
    role: z.string(),
    synthetic: z.boolean(),
    repository: z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/),
    /** The lane's version/profile, the same value its signing header names. */
    profile: z.string().min(1),
    sourceSha: z.string().regex(/^[0-9a-f]{40}$/),
    appId: digits,
    bundleId: z.string().regex(/^[A-Za-z0-9.-]+$/),
    groupId: token,
    uploadId: z.string().regex(/^[A-Za-z0-9-]{1,128}$/),
    buildId: token,
    runId: digits,
    runAttempt: digits,
    buildNumber: digits,
    processingState: z.string(),
    internalBuildState: z.string(),
    /** The internal group the readback saw the build in. */
    internalGroupId: token,
    observedAt: z.iso.datetime(),
});
/** Parses receipt JSON text or an already-parsed value; null when absent or malformed. */
export function parseStagingReceipt(value) {
    let data = value;
    if (typeof value === "string") {
        try {
            data = JSON.parse(value);
        }
        catch {
            return null;
        }
    }
    const parsed = stagingReceiptSchema.safeParse(data);
    return parsed.success ? parsed.data : null;
}
function identityRefusals(receipt, expected) {
    const checks = [
        ["wrong-role", receipt.role !== "staging"],
        ["synthetic-receipt", receipt.synthetic],
        ["wrong-repository", receipt.repository !== expected.repository],
        ["wrong-profile", receipt.profile !== expected.profile],
        ["stale-source", receipt.sourceSha !== expected.sourceSha],
        ["wrong-app", receipt.appId !== expected.appId],
        ["wrong-bundle", receipt.bundleId !== expected.bundleId],
        ["wrong-group", receipt.groupId !== expected.groupId || receipt.internalGroupId !== expected.groupId],
        ["wrong-run", mismatch(expected.runId, receipt.runId) || mismatch(expected.runAttempt, receipt.runAttempt)],
        ["wrong-upload", mismatch(expected.uploadId, receipt.uploadId)],
        ["wrong-build", mismatch(expected.buildId, receipt.buildId)],
        ["wrong-build-number", mismatch(expected.buildNumber, receipt.buildNumber)],
        ["processing-not-valid", receipt.processingState !== "VALID"],
        ["not-internally-ready", !INTERNALLY_READY_STATES.includes(receipt.internalBuildState)],
    ];
    return checks.filter(([, failed]) => failed).map(([reason]) => reason);
}
function mismatch(expected, actual) {
    return expected !== undefined && expected !== actual;
}
/** Every reason a promotion is refused, or the receipt that makes it eligible. */
export function promotionEligibility(input) {
    if (input.receipt === undefined || input.receipt === null || input.receipt === "")
        return { eligible: false, reasons: ["missing-receipt"] };
    const receipt = parseStagingReceipt(input.receipt);
    if (!receipt)
        return { eligible: false, reasons: ["malformed-receipt"] };
    const reasons = identityRefusals(receipt, input.expected);
    if (input.ancestry === "behind" || input.ancestry === "diverged")
        reasons.push("source-regression");
    else if (input.ancestry !== "first" && input.ancestry !== "same" && input.ancestry !== "ahead")
        reasons.push("ancestry-unproven");
    return reasons.length === 0 ? { eligible: true, receipt } : { eligible: false, reasons };
}
//# sourceMappingURL=promotion.js.map