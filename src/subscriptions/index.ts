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

export function grantsSubscriptionAccess(status: SubscriptionStatus): boolean {
  return status === "active" || status === "grace_period";
}

function isFuture(endMs: number | null | undefined, nowMs: number): boolean {
  return typeof endMs === "number" && Number.isFinite(endMs) && Number.isFinite(nowMs) && endMs > nowMs;
}

/** Classify one verified period when no authoritative provider override applies. */
export function subscriptionStatus(facts: SubscriptionTransaction, nowMs: number): SubscriptionStatus {
  if (facts.revoked) return "revoked";
  if (isFuture(facts.expiresAtMs, nowMs)) return "active";
  if (!facts.inBillingRetry) return "expired";
  return isFuture(facts.graceExpiresAtMs, nowMs) ? "grace_period" : "billing_retry";
}

/** Recheck a validated record at read time. A future date cannot revive a denial. */
export function effectiveSubscriptionStatus(
  stored: SubscriptionStatus,
  period: SubscriptionPeriod,
  nowMs: number,
): SubscriptionStatus {
  if (!grantsSubscriptionAccess(stored)) return stored;
  if (isFuture(period.expiresAtMs, nowMs)) return "active";
  return isFuture(period.graceExpiresAtMs, nowMs) ? "grace_period" : "expired";
}
