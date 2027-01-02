import Foundation
import SwiftUI
import Testing
import UIKit

@testable import MorpheusScreenQA

// Synthetic accounts, screenshots and operation IDs only. Each test discards what it writes.

@MainActor
private func pin(_ color: UIColor = .systemIndigo) throws -> ScreenCommentCandidate {
    let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 120, height: 240))
    let image = UIGraphicsImageRenderer(size: window.bounds.size).image { context in
        color.setFill()
        context.fill(window.bounds)
    }
    let (metadata, target) = ScreenCommentTargetResolver.capture(
        in: window, point: CGPoint(x: 30, y: 60), hitView: nil, tab: "Synthetic")
    return ScreenCommentCandidate(
        image: image, jpeg: try ScreenCommentCapture.jpeg(from: image), metadata: metadata, liveTarget: target)
}

@MainActor
private func configuration(uid: String, accessory: Bool) -> ScreenQAConfiguration {
    ScreenQAConfiguration(
        appName: "Sample App", accountID: uid, isAvailable: true, isForeground: true, showsLauncher: true,
        screenName: "Synthetic", send: { _, _, _, _, _, _ in },
        dictation: { _, _, _ in AnyView(Text("legacy microphone")) },
        draftAccessory: accessory ? { _ in AnyView(Text("durable microphone")) } : nil)
}

@MainActor
struct ScreenQADraftLifecycleTests {
    @Test func lockedStorageKeepsTheHiddenDraftRefusesMutationsAndReloadsOnUnlock() throws {
        let uid = "draft-locked-\(UUID().uuidString)"
        let writer = makeSession()
        writer.useAccount(uid)
        let candidate = try pin()
        try writer.stage(candidate)
        try writer.updatePendingMessage("Hidden synthetic draft")
        let manifest = writer.manifestURL(for: uid)
        let stored = try Data(contentsOf: manifest)

        // A prewarmed launch before first unlock: the manifest exists but cannot be read.
        let prewarmed = makeSession()
        prewarmed.readStoredData = { _ in throw CocoaError(.fileReadNoPermission) }
        prewarmed.useAccount(uid)
        defer { try? prewarmed.discard() }
        #expect(prewarmed.draftStorageUnavailable)
        #expect(prewarmed.pendingDraft == nil)
        #expect(throws: ScreenCommentSessionError.storageUnavailable) { try prewarmed.stage(try pin(.systemRed)) }
        #expect(throws: ScreenCommentSessionError.storageUnavailable) { try addComments(1, to: prewarmed) }
        #expect(throws: ScreenCommentSessionError.storageUnavailable) { try prewarmed.discard() }
        // Opted into durable dictation: no silent fallback to the ephemeral microphone.
        #expect(prewarmed.editorDictation(configuration(uid: uid, accessory: true), durable: false) == nil)
        #expect(prewarmed.editorDictation(configuration(uid: uid, accessory: true), durable: true) == nil)
        #expect(prewarmed.editorDictation(configuration(uid: uid, accessory: false), durable: false) != nil)
        // The same account retried while still locked stays closed.
        prewarmed.useAccount(uid)
        #expect(prewarmed.draftStorageUnavailable)
        #expect(try Data(contentsOf: manifest) == stored)
        #expect(FileManager.default.fileExists(atPath: prewarmed.pendingImageURL(candidate.id.uuidString, uid: uid).path))

        // Unlock: the system notification reloads the same account's draft once.
        prewarmed.readStoredData = { try Data(contentsOf: $0) }
        prewarmed.activate()
        NotificationCenter.default.post(name: UIApplication.protectedDataDidBecomeAvailableNotification, object: nil)
        #expect(!prewarmed.draftStorageUnavailable)
        #expect(prewarmed.isActive)
        #expect(prewarmed.pendingDraft?.id == candidate.id.uuidString)
        #expect(prewarmed.pendingDraft?.message == "Hidden synthetic draft")
        #expect(prewarmed.pendingImage() != nil)
        // A later notification never replaces text edited after the reload.
        try prewarmed.updatePendingMessage("Edited after unlock")
        NotificationCenter.default.post(name: UIApplication.protectedDataDidBecomeAvailableNotification, object: nil)
        #expect(prewarmed.pendingDraft?.message == "Edited after unlock")
    }

    @Test func aLockedAccountNeverReloadsIntoADifferentOwnerAndTheHostEntryRetries() throws {
        let a = "draft-locked-a-\(UUID().uuidString)"
        let b = "draft-locked-b-\(UUID().uuidString)"
        let writer = makeSession()
        writer.useAccount(a)
        try writer.stage(try pin())
        let session = makeSession()
        session.readStoredData = { _ in throw CocoaError(.fileReadNoPermission) }
        session.useAccount(a)
        #expect(session.draftStorageUnavailable)
        session.readStoredData = { try Data(contentsOf: $0) }
        session.useAccount(b)
        defer { try? session.discard() }
        NotificationCenter.default.post(name: UIApplication.protectedDataDidBecomeAvailableNotification, object: nil)
        #expect(session.pendingDraft == nil)
        #expect(throws: ScreenCommentSessionError.wrongAccount) {
            try session.accessoryDirectory(for: try #require(writer.pendingDraftScope))
        }
        // The QA button's entry point (useAccount with the same ID) retries a locked load.
        session.readStoredData = { _ in throw CocoaError(.fileReadNoPermission) }
        session.useAccount(a)
        session.readStoredData = { try Data(contentsOf: $0) }
        let controller = ScreenQAController(session: session)
        controller.configuration = configuration(uid: a, accessory: false)
        session.useAccount(controller.configuration?.accountID)
        #expect(session.pendingDraft?.id == writer.pendingDraft?.id)
        try session.discard()
    }

    @Test func sendRefusesAnOrphanedEditAndKeepsASeparateNewPinAfterTheManifestCommit() async throws {
        let uid = "draft-orphan-\(UUID().uuidString)"
        let session = makeSession()
        session.useAccount(uid)
        defer { try? session.discard() }
        try addComments(1, to: session)
        let record = session.records[0]
        try session.stageEdit(of: record.id)
        try session.updatePendingMessage("Comment 1, revised but unsaved")
        var sent = 0
        await session.submit(currentUserID: uid, isAllowed: true) { _, _, _, _, _, _ in sent += 1 }
        #expect(sent == 0)
        #expect(session.uploadError == ScreenCommentSessionError.unsavedEditPending(number: 1).localizedDescription)
        #expect(session.pendingDraft?.message == "Comment 1, revised but unsaved")
        #expect(session.records.map(\.id) == [record.id])

        try session.savePendingDraft(message: "Comment 1, revised")
        let separate = try pin(.systemGreen)
        try session.stage(separate)
        let sentImage = session.imageURL(for: session.records[0], uid: uid)
        await session.submit(currentUserID: uid, isAllowed: true) { _, _, _, _, _, _ in sent += 1 }
        #expect(sent == 1)
        #expect(session.records.isEmpty)
        #expect(session.pendingDraft?.id == separate.id.uuidString)
        #expect(!FileManager.default.fileExists(atPath: sentImage.path))
        let relaunched = makeSession()
        relaunched.useAccount(uid)
        #expect(relaunched.records.isEmpty)
        #expect(relaunched.pendingImage() != nil)
    }

    @Test func relaunchPrunesInterruptedFirstPinWithoutManifest() throws {
        let uid = "first-" + UUID().uuidString
        let session = makeSession()
        session.useAccount(uid)
        defer { try? session.discard() }
        let orphan = session.contextURL(UUID().uuidString, uid: uid)
        try FileManager.default.createDirectory(at: orphan.deletingLastPathComponent(), withIntermediateDirectories: true)
        try Data("interrupted".utf8).write(to: orphan)
        let restored = makeSession()
        restored.useAccount(uid)
        #expect(!FileManager.default.fileExists(atPath: orphan.path))
    }

    @Test func relaunchPrunesOnlyUnownedPinHistory() throws {
        let uid = "history-" + UUID().uuidString
        let session = makeSession()
        session.useAccount(uid)
        defer { try? session.discard() }
        var saved = try pin(.systemBlue)
        saved.context = Data("retained".utf8)
        try session.stage(saved)
        let owned = session.contextURL(saved.id.uuidString, uid: uid)
        let orphan = session.contextURL(UUID().uuidString, uid: uid)
        try Data("stale".utf8).write(to: orphan)
        let restored = makeSession()
        restored.useAccount(uid)
        #expect(try Data(contentsOf: owned) == saved.context)
        #expect(!FileManager.default.fileExists(atPath: orphan.path))
    }

    @Test func anImageOnlyPinSurvivesDismissalAndRelaunchUntilDiscarded() throws {
        let uid = "draft-image-only-\(UUID().uuidString)"
        let session = makeSession()
        session.useAccount(uid)
        defer { try? session.discard() }
        let controller = ScreenQAController(session: session)
        let candidate = try pin()
        try session.stage(candidate)
        controller.editorDismissed()
        #expect(session.pendingDraft?.id == candidate.id.uuidString)
        let relaunched = makeSession()
        relaunched.useAccount(uid)
        #expect(relaunched.pendingDraft?.message == "")
        #expect(relaunched.pendingImage() != nil)
        // An unchanged edit with dictated text applied is not dropped as unchanged.
        try relaunched.discardPendingDraft()
        #expect(relaunched.pendingDraft == nil)
        try addComments(1, to: relaunched)
        try relaunched.stageEdit(of: relaunched.records[0].id)
        let scope = try #require(relaunched.pendingDraftScope)
        try relaunched.beginAccessoryOperation("op-a", scope: scope)
        _ = try relaunched.commitAccessoryText("dictated", operationID: "op-a", scope: scope)
        try relaunched.dropPendingDraftIfUnchanged()
        #expect(relaunched.pendingDraft?.message == "Comment 1 dictated")
    }

    @Test func staleOrCancelledCommitsAreRejectedAndAReopenedEditGetsANewIdentity() throws {
        let uid = "draft-stale-\(UUID().uuidString)"
        let session = makeSession()
        session.useAccount(uid)
        defer { try? session.discard() }
        try session.stage(try pin())
        try session.updatePendingMessage("Typed")
        let scope = try #require(session.pendingDraftScope)
        try session.beginAccessoryOperation("op-cancelled", scope: scope)
        try session.cancelAccessoryOperation("op-cancelled", scope: scope)
        #expect(throws: ScreenCommentSessionError.accessoryOperationUnknown) {
            try session.commitAccessoryText("late", operationID: "op-cancelled", scope: scope)
        }
        #expect(throws: ScreenCommentSessionError.accessoryOperationUnknown) {
            try session.commitAccessoryText("never begun", operationID: "op-unknown", scope: scope)
        }
        #expect(session.pendingDraft?.message == "Typed")
        try session.beginAccessoryOperation("op-ok", scope: scope)
        #expect(try session.commitAccessoryText("words", operationID: "op-ok", scope: scope) == .inserted)
        #expect(try session.commitAccessoryText("words", operationID: "op-ok", scope: scope) == .alreadyApplied)
        #expect(session.pendingDraft?.message == "Typed words")
        try session.savePendingDraft(message: "Typed words")

        // Reopening the same saved report: the disposed draft's scope no longer reaches it.
        let recordID = session.records[0].id
        try session.stageEdit(of: recordID)
        let first = try #require(session.pendingDraftScope)
        try session.beginAccessoryOperation("op-edit", scope: first)
        try session.discardPendingDraft()
        try session.stageEdit(of: recordID)
        let second = try #require(session.pendingDraftScope)
        #expect(second.draftID == first.draftID)
        #expect(second != first)
        #expect(throws: ScreenCommentSessionError.draftUnavailable) {
            try session.commitAccessoryText("stale", operationID: "op-edit", scope: first)
        }
        #expect(throws: ScreenCommentSessionError.draftUnavailable) { try session.beginAccessoryOperation("x", scope: first) }
        #expect(session.pendingDraft?.message == "Typed words")
        let relaunched = makeSession()
        relaunched.useAccount(uid)
        #expect(relaunched.pendingDraftScope == second)
    }

    @Test func aRelaunchPrunesOnlyUnownedPackageArtifactsFromAnInterruptedCleanup() throws {
        let uid = "draft-prune-\(UUID().uuidString)"
        let session = makeSession()
        session.useAccount(uid)
        defer { try? session.discard() }
        try addComments(1, to: session)
        let candidate = try pin()
        try session.stage(candidate)
        let folder = session.folderURL(for: uid)
        let looseImage = folder.appending(path: "\(UUID().uuidString).jpg")
        let looseAccessory = session.accessoryDirectoryURL(UUID().uuidString, uid: uid)
        let ownedAccessory = try session.accessoryDirectory(for: try #require(session.pendingDraftScope))
        let foreign = folder.appending(path: "host-notes.jpg")
        try Data([0x01]).write(to: looseImage)
        try Data([0x02]).write(to: foreign)
        try FileManager.default.createDirectory(at: looseAccessory, withIntermediateDirectories: true)
        let relaunched = makeSession()
        relaunched.useAccount(uid)
        #expect(!FileManager.default.fileExists(atPath: looseImage.path))
        #expect(!FileManager.default.fileExists(atPath: looseAccessory.path))
        #expect(FileManager.default.fileExists(atPath: foreign.path))
        #expect(FileManager.default.fileExists(atPath: ownedAccessory.path))
        #expect(relaunched.image(for: relaunched.records[0]) != nil)
        #expect(relaunched.pendingImage() != nil)
    }
}
