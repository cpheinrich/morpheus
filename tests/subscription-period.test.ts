import { describe, expect, it } from "vitest";
import { selectSubscriptionPeriod, type SubscriptionLedgerPeriod } from "../src/subscriptions/index.js";

const date = (ms: number) => new Date(ms).toISOString();
const current = Object.freeze({
  transactionId: "current", purchasedAt: date(10), expiresAt: date(100), revokedAt: date(20),
});
const ledger = Object.freeze({ period: current, lastSignedAt: date(22) });
const next = { transactionId: "next", purchasedAt: date(11), expiresAt: date(30) };

describe("verified events for one subscription", () => {
  it("starts with the incoming period", () => {
    expect(selectSubscriptionPeriod(null, next, date(22))).toStrictEqual({
      period: next, stale: false, historical: false,
    });
  });

  it.each([current, next, { transactionId: "older" }])("ignores older signatures before comparing IDs: $transactionId", (period) => {
    expect(selectSubscriptionPeriod(ledger, period, date(21))).toStrictEqual({
      period: current, stale: true, historical: false,
    });
  });

  it("allows an equal signature and a shorter replacement period", () => {
    expect(selectSubscriptionPeriod(ledger, next, date(22))).toStrictEqual({
      period: next, stale: false, historical: false,
    });
  });

  it("clears a reversed refund without losing omitted dates or changing the original", () => {
    expect(selectSubscriptionPeriod(ledger, { transactionId: "current" }, date(23))).toStrictEqual({
      period: { ...current, revokedAt: undefined }, stale: false, historical: false,
    });
    expect(current.revokedAt).toBe(date(20));
  });

  it("applies a refund and corrected dates to the same transaction", () => {
    const update = { ...current, purchasedAt: date(9), expiresAt: date(19), revokedAt: date(23) };
    expect(selectSubscriptionPeriod(ledger, update, date(23))).toStrictEqual({
      period: update, stale: false, historical: false,
    });
  });

  const comparisons: [string, Partial<SubscriptionLedgerPeriod>, Partial<SubscriptionLedgerPeriod>, boolean][] = [
    ["an old refund with later expiry", current, { purchasedAt: date(9), expiresAt: date(101), revokedAt: date(23) }, true],
    ["equal purchases with later expiry", current, { purchasedAt: date(10), expiresAt: date(101) }, false],
    ["missing purchase and equal expiry", current, { expiresAt: date(100) }, true],
    ["missing prior purchase", { expiresAt: date(50) }, { purchasedAt: date(51) }, false],
    ["neither period dated", {}, {}, true],
    ["missing prior expiry", { purchasedAt: date(10) }, { expiresAt: date(9) }, true],
  ];
  it.each(comparisons)("%s", (_, before, after, historical) => {
    const period = { transactionId: "previous", ...before };
    const incoming = { transactionId: "different", ...after };
    expect(selectSubscriptionPeriod({ ...ledger, period }, incoming, date(23))).toStrictEqual({
      period: historical ? period : incoming, stale: false, historical,
    });
  });
});
