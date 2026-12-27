import Foundation

/// Timing only. The host verifies the app, owner, product and transaction first.
public nonisolated enum SubscriptionStatus: String, CaseIterable, Sendable {
    case active
    case gracePeriod = "grace_period"
    case billingRetry = "billing_retry"
    case expired
    case revoked
    case noSubscription = "none"

    public var grantsAccess: Bool { self == .active || self == .gracePeriod }

    /// Classify one verified period when no authoritative provider override applies.
    public static func transaction(
        expiresAt: Date?, revoked: Bool, inBillingRetry: Bool, graceExpiresAt: Date?, now: Date
    ) -> Self {
        if revoked { return .revoked }
        if isFuture(expiresAt, now: now) { return .active }
        if !inBillingRetry { return .expired }
        return isFuture(graceExpiresAt, now: now) ? .gracePeriod : .billingRetry
    }

    /// Recheck a validated record at read time. A future date cannot revive a denial.
    public func effective(expiresAt: Date?, graceExpiresAt: Date?, now: Date) -> Self {
        guard grantsAccess else { return self }
        if Self.isFuture(expiresAt, now: now) { return .active }
        return Self.isFuture(graceExpiresAt, now: now) ? .gracePeriod : .expired
    }

    private static func isFuture(_ end: Date?, now: Date) -> Bool {
        guard let end else { return false }
        return end.timeIntervalSinceReferenceDate.isFinite && now.timeIntervalSinceReferenceDate.isFinite && end > now
    }
}
