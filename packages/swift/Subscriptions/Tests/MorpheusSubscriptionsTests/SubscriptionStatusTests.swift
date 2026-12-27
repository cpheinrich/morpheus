import Foundation
import MorpheusSubscriptions
import Testing

private struct Cases: Decodable {
    struct Transaction: Decodable {
        let name: String
        let expiresAtMs: Double?
        let revoked: Bool
        let inBillingRetry: Bool
        let graceExpiresAtMs: Double?
        let expected: String
    }

    struct Stored: Decodable {
        let status: String
        let expiresAtMs: Double?
        let graceExpiresAtMs: Double?
        let expected: String
    }

    let transactions: [Transaction]
    let stored: [Stored]
}

@Suite
struct SubscriptionStatusTests {
    private let now = Date(timeIntervalSince1970: 0)

    private func date(_ ms: Double?) -> Date? {
        ms.map { Date(timeIntervalSince1970: $0 / 1000) }
    }

    @Test func sharedCases() throws {
        let url = try #require(Bundle.module.url(forResource: "cases", withExtension: "json"))
        let cases = try JSONDecoder().decode(Cases.self, from: Data(contentsOf: url))
        #expect(cases.transactions.count == 12)
        #expect(cases.stored.count == 10)
        for row in cases.transactions {
            let status = SubscriptionStatus.transaction(
                expiresAt: date(row.expiresAtMs), revoked: row.revoked, inBillingRetry: row.inBillingRetry,
                graceExpiresAt: date(row.graceExpiresAtMs), now: now)
            #expect(status.rawValue == row.expected, "\(row.name)")
        }
        for row in cases.stored {
            let stored = try #require(SubscriptionStatus(rawValue: row.status))
            let status = stored.effective(
                expiresAt: date(row.expiresAtMs), graceExpiresAt: date(row.graceExpiresAtMs), now: now)
            #expect(status.rawValue == row.expected, "Stored \(row.status)")
        }
    }

    @Test func access() {
        #expect(SubscriptionStatus.allCases.filter(\.grantsAccess) == [.active, .gracePeriod])
    }

    @Test func invalidTimes() {
        for value in [Double.infinity, -.infinity, .nan] {
            let invalid = Date(timeIntervalSince1970: value)
            let status = SubscriptionStatus.active
            #expect(status.effective(expiresAt: invalid, graceExpiresAt: nil, now: now) == .expired)
            #expect(status.effective(expiresAt: now, graceExpiresAt: nil, now: invalid) == .expired)
        }
    }
}
