import Foundation
@testable import MorpheusScreenQA
import Testing

@MainActor
struct ScreenQABatchReferencesTests {
    @Test func collisionThenRelaunchUsesPersistedReference() async throws {
        let uid = UUID().uuidString
        var calls = 0
        var boundSession: String?
        let references = ScreenQABatchReferences(projectPrefix: "DW") { account, sessionID, candidate in
            #expect(account == uid)
            #expect(candidate.wholeMatch(of: #/DW-QA-[A-Z0-9]{3}/#) != nil)
            calls += 1
            if calls == 1 { return nil }
            if let boundSession { #expect(boundSession == sessionID) }
            boundSession = sessionID
            return "DW-QA-A9Z"
        }
        let original = ScreenCommentSession(batchReferences: references, backgroundRuntime: { NoBackgroundRuntime() })
        original.useAccount(uid)
        try addComments(2, to: original)
        let batch = original.sessionID
        #expect(original.batchReference == nil)
        var sent = 0
        await original.submit(currentUserID: uid, isAllowed: true) { _, _, sessionID, _, _, _ in
            #expect(sessionID == batch && boundSession == batch)
            #expect(original.batchReference == "DW-QA-A9Z")
            sent += 1
            if sent == 2 { throw URLError(.timedOut) }
        }
        #expect(calls == 2)
        #expect(original.savedCount == 1)
        #expect(original.completedBatchReference == nil)
        let resumed = ScreenCommentSession(batchReferences: references, backgroundRuntime: { NoBackgroundRuntime() })
        resumed.useAccount(uid)
        defer { try? resumed.discard() }
        await resumed.submit(currentUserID: uid, isAllowed: true) { _, _, sessionID, _, _, _ in
            #expect(sessionID == batch)
            sent += 1
        }
        #expect(calls == 3 && sent == 3)
        #expect(resumed.completedBatchReference == "DW-QA-A9Z")
        try addComments(1, to: resumed)
        #expect(resumed.batchReference == nil)
    }

    @Test func collisionsAndInvalidResponsesNeverUpload() async throws {
        let uid = UUID().uuidString
        var calls = 0
        let references = ScreenQABatchReferences(projectPrefix: "TEST") { _, _, candidate in
            calls += 1
            return calls <= 8 ? nil : "TEST-QA-a00"
        }
        let session = ScreenCommentSession(batchReferences: references, backgroundRuntime: { NoBackgroundRuntime() })
        session.useAccount(uid)
        defer { try? session.discard() }
        try addComments(1, to: session)
        for expected in [8, 9] {
            await session.submit(currentUserID: uid, isAllowed: true) { _, _, _, _, _, _ in
                Issue.record("Sent without a valid reservation")
            }
            #expect(calls == expected)
            #expect(session.remainingCount == 1)
            #expect(session.uploadError != nil)
            #expect(session.completedBatchReference == nil)
        }
    }

    @Test func accountSwitchDuringReservationStopsCollisionRetries() async throws {
        let uid = UUID().uuidString
        var calls = 0
        weak var active: ScreenCommentSession?
        let references = ScreenQABatchReferences(projectPrefix: "MO") { _, _, _ in
            calls += 1
            active?.useAccount(nil)
            return nil
        }
        let session = ScreenCommentSession(batchReferences: references, backgroundRuntime: { NoBackgroundRuntime() })
        active = session
        session.useAccount(uid)
        try addComments(1, to: session)
        await session.submit(currentUserID: uid, isAllowed: true) { _, _, _, _, _, _ in
            Issue.record("An old account uploaded")
        }
        #expect(calls == 1)
        #expect(session.completedBatchReference == nil)
        session.useAccount(uid)
        defer { try? session.discard() }
        #expect(session.remainingCount == 1)
    }

    @Test(arguments: ["KA-QA-A\u{212A}1", "\u{212A}A-QA-A01", "KA-QA-A1", "KA-QA-ABC0", "KO-QA-A01"])
    func invalidSavedReferencesAreRejected(saved: String) async {
        let references = ScreenQABatchReferences(projectPrefix: "KA") { _, _, _ in saved }
        await #expect(throws: ScreenQABatchReferences.ReservationError.invalid) {
            try await references.reference(accountID: "owner", sessionID: UUID().uuidString) { true }
        }
    }

    @Test(arguments: ["A", "ABCDE", "xx", "C2", "ÉÓ", "\u{212A}A"])
    func malformedPrefixesNeverReachTheHost(prefix: String) async {
        let references = ScreenQABatchReferences(projectPrefix: prefix) { _, _, _ in
            Issue.record("Invalid prefix reached the host")
            return nil
        }
        await #expect(throws: ScreenQABatchReferences.ReservationError.invalid) {
            try await references.reference(accountID: "owner", sessionID: UUID().uuidString) { true }
        }
    }
}
