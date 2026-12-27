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
//# sourceMappingURL=index.js.map