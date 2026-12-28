export function grantsSubscriptionAccess(status) {
    return status === "active" || status === "grace_period";
}
function isFuture(endMs, nowMs) {
    return typeof endMs === "number" && Number.isFinite(endMs) && Number.isFinite(nowMs) && endMs > nowMs;
}
/** Classify one verified period when no authoritative provider override applies. */
export function subscriptionStatus(facts, nowMs) {
    if (facts.revoked)
        return "revoked";
    if (isFuture(facts.expiresAtMs, nowMs))
        return "active";
    if (!facts.inBillingRetry)
        return "expired";
    return isFuture(facts.graceExpiresAtMs, nowMs) ? "grace_period" : "billing_retry";
}
/** Recheck a validated record at read time. A future date cannot revive a denial. */
export function effectiveSubscriptionStatus(stored, period, nowMs) {
    if (!grantsSubscriptionAccess(stored))
        return stored;
    if (isFuture(period.expiresAtMs, nowMs))
        return "active";
    return isFuture(period.graceExpiresAtMs, nowMs) ? "grace_period" : "expired";
}
function timestamp(value) {
    const ms = Date.parse(value ?? "");
    return Number.isFinite(ms) ? ms : undefined;
}
function startsLater(incoming, current) {
    const start = timestamp(incoming.purchasedAt);
    const prior = timestamp(current.purchasedAt);
    // A shorter replacement plan can expire before the plan it supersedes.
    if (start !== undefined && prior !== undefined && start !== prior)
        return start > prior;
    return (timestamp(incoming.expiresAt) ?? start ?? 0) > (timestamp(current.expiresAt) ?? prior ?? 0);
}
/**
 * Compare verified events for the same subscription, owner and environment.
 * Both signing times must be canonical UTC ISO strings from Date.toISOString().
 * A stale statement is ignored. A historical event can still carry current provider status.
 */
export function selectSubscriptionPeriod(existing, incoming, signedAt) {
    if (!existing)
        return { period: incoming, historical: false, stale: false };
    const current = existing.period;
    if (existing.lastSignedAt > signedAt)
        return { period: current, historical: false, stale: true };
    if (current.transactionId === incoming.transactionId) {
        // A refund reversal clears revocation even if the new statement omits other dates.
        const period = { ...current, ...incoming, revokedAt: incoming.revokedAt };
        return { period, historical: false, stale: false };
    }
    const historical = !startsLater(incoming, current);
    return { period: historical ? current : incoming, historical, stale: false };
}
//# sourceMappingURL=index.js.map