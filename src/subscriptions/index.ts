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

function timestamp(value?: string): number | undefined {
  const ms = Date.parse(value ?? "");
  return Number.isFinite(ms) ? ms : undefined;
}

function startsLater(incoming: SubscriptionLedgerPeriod, current: SubscriptionLedgerPeriod): boolean {
  const start = timestamp(incoming.purchasedAt);
  const prior = timestamp(current.purchasedAt);
  // A shorter replacement plan can expire before the plan it supersedes.
  if (start !== undefined && prior !== undefined && start !== prior) return start > prior;
  return (timestamp(incoming.expiresAt) ?? start ?? 0) > (timestamp(current.expiresAt) ?? prior ?? 0);
}

/**
 * Compare verified events for the same subscription, owner and environment.
 * Both signing times must be canonical UTC ISO strings from Date.toISOString().
 * A stale statement is ignored. A historical event can still carry current provider status.
 */
export function selectSubscriptionPeriod(
  existing: { period: SubscriptionLedgerPeriod; lastSignedAt: string } | null,
  incoming: SubscriptionLedgerPeriod,
  signedAt: string,
): SubscriptionPeriodDecision {
  if (!existing) return { period: incoming, historical: false, stale: false };
  const current = existing.period;
  if (existing.lastSignedAt > signedAt) return { period: current, historical: false, stale: true };
  if (current.transactionId === incoming.transactionId) {
    // A refund reversal clears revocation even if the new statement omits other dates.
    const period = { ...current, ...incoming, revokedAt: incoming.revokedAt };
    return { period, historical: false, stale: false };
  }
  const historical = !startsLater(incoming, current);
  return { period: historical ? current : incoming, historical, stale: false };
}
