/** Timing only. The caller verifies the app, owner, product and transaction first. */
export type SubscriptionStatus = "active" | "grace_period" | "billing_retry" | "expired" | "revoked" | "none";
export interface SubscriptionPeriod {
    expiresAtMs?: number | null;
    graceExpiresAtMs?: number | null;
}
export interface SubscriptionTransaction extends SubscriptionPeriod {
    revoked: boolean;
    inBillingRetry: boolean;
}
export declare function grantsSubscriptionAccess(status: SubscriptionStatus): boolean;
/** Classify one verified period when no authoritative provider override applies. */
export declare function subscriptionStatus(facts: SubscriptionTransaction, nowMs: number): SubscriptionStatus;
/** Recheck a validated record at read time. A future date cannot revive a denial. */
export declare function effectiveSubscriptionStatus(stored: SubscriptionStatus, period: SubscriptionPeriod, nowMs: number): SubscriptionStatus;
/** One verified paid period. Dates use UTC ISO strings from Date.toISOString(). */
export interface SubscriptionLedgerPeriod {
    transactionId: string;
    purchasedAt?: string;
    expiresAt?: string;
    revokedAt?: string;
}
export interface SubscriptionPeriodDecision {
    period: SubscriptionLedgerPeriod;
    historical: boolean;
    stale: boolean;
}
/**
 * Compare verified events for the same subscription, owner and environment.
 * Both signing times must be canonical UTC ISO strings from Date.toISOString().
 * A stale statement is ignored. A historical event can still carry current provider status.
 */
export declare function selectSubscriptionPeriod(existing: {
    period: SubscriptionLedgerPeriod;
    lastSignedAt: string;
} | null, incoming: SubscriptionLedgerPeriod, signedAt: string): SubscriptionPeriodDecision;
