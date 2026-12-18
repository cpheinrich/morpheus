import Foundation
import Testing
import UIKit

@testable import MorpheusScreenQA

@MainActor
struct ScreenQAPhotoTests {
    @Test func photosRecoverAndRetryWithoutReplacingThePinnedScreenshot() async throws {
        let owner = "photo-retry-\(UUID().uuidString)"
        let session = makeSession()
        session.useAccount(owner)
        defer { try? session.discard() }
        let pin = try syntheticCandidate(color: .red)
        let comment = try syntheticCandidate(color: .green).jpeg
        let batch = try syntheticCandidate(color: .blue).jpeg
        try session.stage(pin)
        try session.addPhoto(comment, to: .comment(try #require(session.pendingDraftScope)))
        try session.addPhoto(batch, to: try #require(session.batchPhotoScope))
        try session.savePendingDraft(message: "Synthetic report.")
        let second = try syntheticCandidate(color: .yellow)
        try session.add(second, message: "Second synthetic report.")

        let recovered = makeSession()
        recovered.useAccount(owner)
        var sends: [String] = []
        var firstPhotoIDs: [UUID]?
        var configuration = ScreenQAConfiguration(
            appName: "Probe", accountID: owner, isAvailable: true, isForeground: true,
            showsLauncher: true, screenName: "Track", send: { _, _, _, _, _, _ in Issue.record("Missing photo sender.") })
        configuration.sendWithPhotos = { record, screenshot, _, _, _, photos, _ in
            sends.append(record.id)
            if record.id == pin.id.uuidString {
                #expect(screenshot == pin.jpeg)
                #expect(photos.comment.map(\.jpeg) == [comment])
                #expect(photos.batch.map(\.jpeg) == [batch])
                let ids = (photos.comment + photos.batch).map(\.id)
                if let firstPhotoIDs {
                    #expect(ids == firstPhotoIDs)
                } else {
                    firstPhotoIDs = ids
                    throw URLError(.timedOut)
                }
            } else {
                #expect(screenshot == second.jpeg)
                #expect(photos.comment.isEmpty)
                #expect(photos.batch.isEmpty)
            }
        }
        await configuration.submit(recovered)
        #expect(!recovered.canEditNotes)
        await configuration.submit(recovered)
        #expect(recovered.didComplete)
        #expect(sends == [pin.id.uuidString, pin.id.uuidString, second.id.uuidString])
    }

    @Test(arguments: [true, false])
    func aMissingPhotoCanBeRemovedBeforeTheReportOrHandoffLocks(batch: Bool) async throws {
        let owner = "missing-photo-\(UUID().uuidString)"
        let session = makeSession()
        session.useAccount(owner)
        defer { try? session.discard() }
        let pin = try syntheticCandidate()
        try session.stage(pin)
        let scope: ScreenQAPhotoScope = try batch
            ? #require(session.batchPhotoScope)
            : .comment(#require(session.pendingDraftScope))
        try session.addPhoto(pin.jpeg, to: scope)
        let missing = try #require(session.photoIDs(in: scope).first)
        try session.savePendingDraft(message: "Original pin.")
        try FileManager.default.removeItem(at: session.folderURL(for: owner).appending(path: "photos/\(missing.uuidString).jpg"))
        var sent: [String] = []
        var configuration = ScreenQAConfiguration(
            appName: "Probe", accountID: owner, isAvailable: true, isForeground: true,
            showsLauncher: true, screenName: "Track", send: { _, _, _, _, _, _ in Issue.record("Missing photo sender.") })
        configuration.sendWithPhotos = { record, screenshot, _, _, _, photos, _ in
            sent.append(record.id)
            #expect(screenshot == pin.jpeg)
            #expect(photos.comment.isEmpty && photos.batch.isEmpty)
        }

        await configuration.submit(session, handoff: true)
        #expect(sent.isEmpty)
        #expect(session.failedRecordID == (batch ? nil : pin.id.uuidString))
        #expect(session.handoffOption == nil)
        #expect(session.canEditNotes)
        #expect(session.canEdit(try #require(session.records.first)))
        if batch {
            try session.removePhoto(missing, from: scope)
        } else {
            try session.stageEdit(of: pin.id.uuidString)
            try session.removePhoto(missing, from: .comment(try #require(session.pendingDraftScope)))
            try session.savePendingDraft(message: "Original pin.")
        }
        await configuration.submit(session)
        #expect(sent == [pin.id.uuidString])
        #expect(session.didComplete)
    }

    @Test func discardingAnEditKeepsItsSavedPhotosAndRefusesStalePickerCallbacks() throws {
        let owner = "photo-edit-\(UUID().uuidString)"
        let session = makeSession()
        session.useAccount(owner)
        defer { try? session.discard() }
        let pin = try syntheticCandidate()
        try session.stage(pin)
        let originalScope = ScreenQAPhotoScope.comment(try #require(session.pendingDraftScope))
        for _ in 0..<ScreenQAAttachedPhotos.limitPerField {
            try session.addPhoto(pin.jpeg, to: originalScope)
        }
        #expect(throws: ScreenQAPhotoError.self) { try session.addPhoto(pin.jpeg, to: originalScope) }
        let original = session.photoIDs(in: originalScope)
        try session.savePendingDraft(message: "Synthetic report.")
        try session.stageEdit(of: pin.id.uuidString)
        let edit = ScreenQAPhotoScope.comment(try #require(session.pendingDraftScope))
        let removed = try #require(original.first)
        try session.removePhoto(removed, from: edit)
        #expect(session.photoIDs(in: edit) == Array(original.dropFirst()))
        try session.dropPendingDraftIfUnchanged()
        #expect(session.photoIDs(in: edit) == Array(original.dropFirst()))
        try session.discardPendingDraft()
        let saved = try #require(session.records.first)
        #expect(saved.photoIDs == original)
        #expect(try session.attachedPhotos(for: saved, owner: owner).comment.map(\.id) == original)
        try session.stageEdit(of: pin.id.uuidString)
        #expect(throws: ScreenCommentSessionError.self) { try session.addPhoto(pin.jpeg, to: edit) }
        let nextEdit = ScreenQAPhotoScope.comment(try #require(session.pendingDraftScope))
        #expect(session.photoIDs(in: nextEdit) == original)
    }
}
