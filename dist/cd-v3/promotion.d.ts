import { z } from "zod";
/** Apple's internal build states in which internal testers can install the build. */
export declare const INTERNALLY_READY_STATES: readonly ["READY_FOR_BETA_TESTING", "IN_BETA_TESTING"];
export declare const stagingReceiptSchema: z.ZodObject<{
    schemaVersion: z.ZodLiteral<1>;
    role: z.ZodString;
    synthetic: z.ZodBoolean;
    repository: z.ZodString;
    profile: z.ZodString;
    sourceSha: z.ZodString;
    appId: z.ZodString;
    bundleId: z.ZodString;
    groupId: z.ZodString;
    uploadId: z.ZodString;
    buildId: z.ZodString;
    runId: z.ZodString;
    runAttempt: z.ZodString;
    buildNumber: z.ZodString;
    processingState: z.ZodString;
    internalBuildState: z.ZodString;
    internalGroupId: z.ZodString;
    observedAt: z.ZodISODateTime;
}, z.core.$strip>;
export type StagingReceipt = z.infer<typeof stagingReceiptSchema>;
export interface PromotionExpectation {
    repository: string;
    profile: string;
    /** The exact source to promote. */
    sourceSha: string;
    appId: string;
    bundleId: string;
    groupId: string;
    /** Each optional identity, when the caller already knows it, must match the receipt exactly. */
    runId?: string;
    runAttempt?: string;
    uploadId?: string;
    buildId?: string;
    buildNumber?: string;
}
/**
 * The candidate source compared with the source production last received, as the caller proved
 * it (for example GitHub compare): `first` when production has none, `ahead` when the candidate
 * strictly contains it. `behind`, `diverged` and `unknown` never promote.
 */
export type SourceRelation = "first" | "same" | "ahead" | "behind" | "diverged" | "unknown";
export type PromotionRefusal = "missing-receipt" | "malformed-receipt" | "wrong-role" | "synthetic-receipt" | "wrong-repository" | "wrong-profile" | "stale-source" | "wrong-app" | "wrong-bundle" | "wrong-group" | "wrong-run" | "wrong-upload" | "wrong-build" | "wrong-build-number" | "processing-not-valid" | "not-internally-ready" | "source-regression" | "ancestry-unproven";
export type PromotionDecision = {
    eligible: true;
    receipt: StagingReceipt;
} | {
    eligible: false;
    reasons: PromotionRefusal[];
};
/** Parses receipt JSON text or an already-parsed value; null when absent or malformed. */
export declare function parseStagingReceipt(value: unknown): StagingReceipt | null;
/** Every reason a promotion is refused, or the receipt that makes it eligible. */
export declare function promotionEligibility(input: {
    receipt: unknown;
    expected: PromotionExpectation;
    ancestry: SourceRelation;
}): PromotionDecision;
