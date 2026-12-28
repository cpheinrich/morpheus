import { describe, expect, it } from "vitest";
import cases from "../packages/swift/Subscriptions/Tests/MorpheusSubscriptionsTests/cases.json" with { type: "json" };
import {
  effectiveSubscriptionStatus,
  grantsSubscriptionAccess,
  subscriptionStatus,
  type SubscriptionStatus,
} from "../src/subscriptions/index.js";

describe("the subscription timing contract shared with Swift, at t = 0 ms", () => {
  it.each(cases.transactions)("$name", (facts) => {
    expect(subscriptionStatus(facts, 0)).toBe(facts.expected);
  });

  it.each(cases.stored)("reads $status with expiry $expiresAtMs and grace $graceExpiresAtMs", (record) => {
    expect(effectiveSubscriptionStatus(record.status as SubscriptionStatus, record, 0)).toBe(record.expected);
  });

  it("grants only paid and grace access", () => {
    const states = ["active", "grace_period", "expired", "billing_retry", "revoked", "none"] as const;
    expect(states.filter(grantsSubscriptionAccess)).toEqual(["active", "grace_period"]);
  });

  it("does not extend access with invalid times", () => {
    for (const invalid of [Infinity, -Infinity, NaN]) {
      expect(effectiveSubscriptionStatus("active", { expiresAtMs: invalid }, 0)).toBe("expired");
      expect(effectiveSubscriptionStatus("active", { expiresAtMs: 1 }, invalid)).toBe("expired");
    }
  });
});
