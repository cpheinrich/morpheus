import Foundation
import SwiftUI
import Testing
import UIKit

@testable import MorpheusScreenQA

// Ownership boundaries of the pending draft: storage read failures, retained accessory bindings,
// single-use operations and accessory cleanup. Synthetic accounts, screenshots, operation IDs and
// marker bytes only; each test discards what it writes and restores any permission it changes.

@MainActor
private func accessoryContext(
    _ session: ScreenCommentSession, uid: String
) throws -> ScreenQADraftAccessoryContext {
    var captured: ScreenQADraftAccessoryContext?
    let configuration = ScreenQAConfiguration(
        appName: "Sample App", accountID: uid, isAvailable: true, isForeground: true, showsLauncher: true,
        screenName: "Synthetic", send: { _, _, _, _, _, _ in },
        draftAccessory: { context in
            captured = context
            return AnyView(Text("durable microphone"))
        })
    let dictation = try #require(session.editorDictation(configuration, durable: true))
    // The editor's own text binding is not what the accessory keeps; pass an unrelated one.
    _ = dictation(.constant("editor text"), .constant(false), {})
    return try #require(captured)
}

/// Runs `body` with `url` set to `permissions`, restoring the original permissions afterwards.
@MainActor
private func withPermissions<T>(
    _ permissions: Int, on url: URL, _ body: @MainActor () async throws -> T
) async throws -> T {
    let fileManager = FileManager.default
    let original = try #require(try fileManager.attributesOfItem(atPath: url.path)[.posixPermissions] as? Int)
    try fileManager.setAttributes([.posixPermissions: permissions], ofItemAtPath: url.path)
    do {
        let result = try await body()
        try fileManager.setAttributes([.posixPermissions: original], ofItemAtPath: url.path)
        return result
    } catch {
        try? fileManager.setAttributes([.posixPermissions: original], ofItemAtPath: url.path)
        throw error
    }
}

@MainActor
private func waitUntil(_ condition: () -> Bool) async {
    for _ in 0..<100 where !condition() { try? await Task.sleep(for: .milliseconds(20)) }
}

private func entries(_ url: URL) -> [String] {
    ((try? FileManager.default.contentsOfDirectory(atPath: url.path)) ?? []).sorted()
}

@MainActor
struct ScreenQADraftBoundaryTests {
    // MARK: Read failures (SQA-02)

    @Test func onlyAnExplicitMissingFileReadsAsANewAccount() throws {
        #expect(ScreenCommentSession.isMissingFile(CocoaError(.fileReadNoSuchFile)))
        #expect(ScreenCommentSession.isMissingFile(CocoaError(.fileNoSuchFile)))
        #expect(ScreenCommentSession.isMissingFile(POSIXError(.ENOENT)))
        #expect(ScreenCommentSession.isMissingFile(
            CocoaError(.fileReadNoSuchFile, userInfo: [NSUnderlyingErrorKey: POSIXError(.ENOENT) as NSError])))
        #expect(!ScreenCommentSession.isMissingFile(
            CocoaError(.fileReadNoSuchFile, userInfo: [NSUnderlyingErrorKey: POSIXError(.EACCES) as NSError])))
        #expect(!ScreenCommentSession.isMissingFile(CocoaError(.fileReadNoPermission)))
        #expect(!ScreenCommentSession.isMissingFile(POSIXError(.EACCES)))
        #expect(!ScreenCommentSession.isMissingFile(POSIXError(.EPERM)))
        #expect(!ScreenCommentSession.isMissingFile(CocoaError(.fileReadUnknown)))
        #expect(!ScreenCommentSession.isMissingFile(URLError(.cannotOpenFile)))

        // A genuinely absent account folder is a new, writable account.
        let uid = "draft-absent-\(UUID().uuidString)"
        let session = makeSession()
        #expect(!FileManager.default.fileExists(atPath: session.folderURL(for: uid).path))
        session.useAccount(uid)
        defer { try? session.discard() }
        #expect(!session.draftStorageUnavailable)
        try session.stage(try syntheticCandidate())
        #expect(session.pendingDraft != nil)
    }

    /// A real permission denial on the manifest's folder hides the file from an existence probe.
    /// The session must still treat it as locked storage, refuse the next write and recover the
    /// original draft when access returns, with the unlock notification posted off the main thread.
    @Test func aDeniedManifestLookupKeepsTheDraftAndRecoversItBeforeTheNextWrite() async throws {
        let uid = "draft-denied-folder-\(UUID().uuidString)"
        let writer = makeSession()
        writer.useAccount(uid)
        defer { try? writer.discard() }
        let candidate = try syntheticCandidate(color: .systemPurple)
        try writer.stage(candidate)
        try writer.updatePendingMessage("Original synthetic draft")
        let folder = writer.folderURL(for: uid)
        let manifest = writer.manifestURL(for: uid)
        let stored = try Data(contentsOf: manifest)

        let session = makeSession()
        try await withPermissions(0, on: folder) {
            // The old Boolean probe could not see the file through the denied folder.
            #expect(!FileManager.default.fileExists(atPath: manifest.path))
            session.useAccount(uid)
            #expect(session.draftStorageUnavailable)
            #expect(session.pendingDraft == nil)
            session.activate()
            session.updateNotes("Notes typed while locked")
            #expect(session.notes == "")
            #expect(session.uploadError == ScreenCommentSessionError.storageUnavailable.localizedDescription)
            #expect(throws: ScreenCommentSessionError.storageUnavailable) { try session.stage(try syntheticCandidate()) }
            // Retrying the same account while still denied stays locked.
            session.useAccount(uid)
            #expect(session.draftStorageUnavailable)
        }
        #expect(try Data(contentsOf: manifest) == stored)

        // Access returns: the system notification arrives from another thread.
        session.activate()
        await Task.detached {
            NotificationCenter.default.post(name: UIApplication.protectedDataDidBecomeAvailableNotification, object: nil)
        }.value
        await waitUntil { !session.draftStorageUnavailable }
        #expect(!session.draftStorageUnavailable)
        #expect(session.isActive)
        #expect(session.pendingDraft?.id == candidate.id.uuidString)
        #expect(session.pendingDraft?.message == "Original synthetic draft")
        #expect(session.pendingImage() != nil)

        // The next write keeps the recovered draft in the manifest.
        session.updateNotes("Notes after access returned")
        let relaunched = makeSession()
        relaunched.useAccount(uid)
        #expect(relaunched.notes == "Notes after access returned")
        #expect(relaunched.pendingDraft?.message == "Original synthetic draft")
    }

    @Test func aDeniedManifestFileIsLockedStorageToo() async throws {
        let uid = "draft-denied-file-\(UUID().uuidString)"
        let writer = makeSession()
        writer.useAccount(uid)
        defer { try? writer.discard() }
        try writer.stage(try syntheticCandidate())
        try writer.updatePendingMessage("File-level denial")
        let session = makeSession()
        try await withPermissions(0, on: writer.manifestURL(for: uid)) {
            session.useAccount(uid)
            #expect(session.draftStorageUnavailable)
        }
        session.useAccount(uid)
        #expect(!session.draftStorageUnavailable)
        #expect(session.pendingDraft?.message == "File-level denial")
    }

    // MARK: Retained bindings (SQA-01)

    @Test func aRetainedAccessoryBindingNeverReadsOrWritesAnotherAccountsDraft() throws {
        let a = "draft-binding-a-\(UUID().uuidString)"
        let b = "draft-binding-b-\(UUID().uuidString)"
        let session = makeSession()
        session.useAccount(a)
        try session.stage(try syntheticCandidate())
        try session.updatePendingMessage("A text")
        let context = try accessoryContext(session, uid: a)
        let editorBinding = session.pendingTextBinding
        #expect(context.text.wrappedValue == "A text")
        #expect(editorBinding.wrappedValue == "A text")

        session.useAccount(b)
        defer { try? session.discard() }
        try session.stage(try syntheticCandidate(color: .systemGreen))
        try session.updatePendingMessage("B only")
        #expect(context.text.wrappedValue == "")
        #expect(editorBinding.wrappedValue == "")
        context.text.wrappedValue = "A stale write"
        editorBinding.wrappedValue = "A stale editor write"
        #expect(session.pendingDraft?.message == "B only")
        #expect(session.uploadError == nil)
        #expect(throws: ScreenCommentSessionError.wrongAccount) {
            try context.commit(text: "A stale commit", operationID: "op-a")
        }
        let relaunchedB = makeSession()
        relaunchedB.useAccount(b)
        #expect(relaunchedB.pendingDraft?.message == "B only")
        let relaunchedA = makeSession()
        relaunchedA.useAccount(a)
        #expect(relaunchedA.pendingDraft?.message == "A text")
        try relaunchedA.discard()
    }

    @Test func aBindingFromADiscardedEditNeverReachesTheReopenedEdit() throws {
        let uid = "draft-binding-revision-\(UUID().uuidString)"
        let session = makeSession()
        session.useAccount(uid)
        defer { try? session.discard() }
        try addComments(1, to: session)
        let recordID = session.records[0].id
        let savedText = session.records[0].message
        try session.stageEdit(of: recordID)
        let first = try accessoryContext(session, uid: uid)
        let firstEditor = session.pendingTextBinding
        first.text.wrappedValue = "First edit"
        #expect(session.pendingDraft?.message == "First edit")
        try session.discardPendingDraft()
        try session.stageEdit(of: recordID)
        #expect(session.pendingDraft?.message == savedText)
        #expect(first.text.wrappedValue == "")
        #expect(firstEditor.wrappedValue == "")
        first.text.wrappedValue = "Stale revision write"
        firstEditor.wrappedValue = "Stale editor write"
        #expect(session.pendingDraft?.message == savedText)
        let second = try accessoryContext(session, uid: uid)
        second.text.wrappedValue = "Second edit"
        #expect(session.pendingDraft?.message == "Second edit")
        #expect(second.scope != first.scope)
    }

    // MARK: Single-use operations (SQA-03)

    @Test func aCancelledOperationStaysRefusedAfterARelaunchAndABeginReplay() throws {
        let uid = "draft-cancel-replay-\(UUID().uuidString)"
        let session = makeSession()
        session.useAccount(uid)
        defer { try? session.discard() }
        try session.stage(try syntheticCandidate())
        try session.updatePendingMessage("Typed")
        let context = try accessoryContext(session, uid: uid)
        try context.begin(operationID: "r")
        try context.cancel(operationID: "r")
        // A host that cancels before its begin reaches the package also never revives it.
        try context.cancel(operationID: "q")

        let relaunched = makeSession()
        relaunched.useAccount(uid)
        let replay = try accessoryContext(relaunched, uid: uid)
        #expect(replay.pendingOperations.isEmpty)
        #expect(throws: ScreenCommentSessionError.accessoryOperationUnknown) { try replay.begin(operationID: "r") }
        #expect(throws: ScreenCommentSessionError.accessoryOperationUnknown) {
            try replay.commit(text: "cancelled words", operationID: "r")
        }
        #expect(throws: ScreenCommentSessionError.accessoryOperationUnknown) { try replay.begin(operationID: "q") }
        #expect(relaunched.pendingDraft?.message == "Typed")
        #expect(relaunched.pendingDraft?.pendingOperations == [])
        // A fresh operation still works, and Save is not blocked by the cancelled ones.
        try replay.begin(operationID: "s")
        #expect(try replay.commit(text: "kept", operationID: "s") == .inserted)
        try relaunched.savePendingDraft(message: try #require(relaunched.pendingDraft?.message))
        #expect(relaunched.records.last?.message == "Typed kept")
    }

    @Test func aDraftStoredWithoutTheNewOptionalKeysStillDecodes() throws {
        let uid = "draft-compat-keys-\(UUID().uuidString)"
        let session = makeSession()
        session.useAccount(uid)
        defer { try? session.discard() }
        try session.stage(try syntheticCandidate())
        let scope = try #require(session.pendingDraftScope)
        try session.beginAccessoryOperation("old", scope: scope)
        try session.cancelAccessoryOperation("old", scope: scope)
        let url = session.manifestURL(for: uid)
        var json = try #require(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
        var draft = try #require(json["pendingDraft"] as? [String: Any])
        #expect(draft["cancelledOperationIDs"] as? [String] == ["old"])
        draft["cancelledOperationIDs"] = nil
        draft["revision"] = nil
        draft["editsSavedComment"] = nil
        json["pendingDraft"] = draft
        try JSONSerialization.data(withJSONObject: json).write(to: url)
        let relaunched = makeSession()
        relaunched.useAccount(uid)
        let loaded = try #require(relaunched.pendingDraft)
        #expect(loaded.cancelledOperations == [])
        #expect(loaded.revision == nil)
        // A draft from before revisions keeps its accessory files in its ID folder.
        let legacyScope = try #require(relaunched.pendingDraftScope)
        #expect(try relaunched.accessoryDirectory(for: legacyScope).standardizedFileURL
            == relaunched.accessoryDirectoryURL(loaded.id, uid: uid).standardizedFileURL)
    }

    // MARK: Accessory cleanup (SQA-04)

    @Test func savedCommentsNeverKeepAccessoryFilesAfterAnInterruptedSaveCleanup() throws {
        let uid = "draft-save-cleanup-\(UUID().uuidString)"
        let session = makeSession()
        session.useAccount(uid)
        defer { try? session.discard() }
        let candidate = try syntheticCandidate(color: .systemOrange)
        try session.stage(candidate)
        let id = candidate.id.uuidString
        let directory = try session.accessoryDirectory(for: try #require(session.pendingDraftScope))
        try session.savePendingDraft(message: "Saved")
        // The state between the manifest commit and the accessory delete.
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try Data([0x51]).write(to: directory.appending(path: "marker.bin"))

        // In the same process, a new edit of the saved comment starts empty.
        try session.stageEdit(of: id)
        let reopened = try session.accessoryDirectory(for: try #require(session.pendingDraftScope))
        #expect(reopened != directory)
        #expect(entries(reopened).isEmpty)
        #expect(!FileManager.default.fileExists(atPath: directory.path))
        try session.discardPendingDraft()

        // After a relaunch, the saved comment keeps its JPEG and no accessory files.
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try Data([0x52]).write(to: directory.appending(path: "marker.bin"))
        let relaunched = makeSession()
        relaunched.useAccount(uid)
        #expect(!FileManager.default.fileExists(atPath: relaunched.accessoryDirectoryURL(id, uid: uid).path))
        #expect(relaunched.records.map(\.message) == ["Saved"])
        #expect(relaunched.image(for: relaunched.records[0]) != nil)
        try relaunched.stageEdit(of: id)
        #expect(entries(try relaunched.accessoryDirectory(for: try #require(relaunched.pendingDraftScope))).isEmpty)
        #expect(relaunched.image(for: relaunched.records[0]) != nil)
    }

    @Test func aDiscardedEditNeverLeavesAccessoryFilesWithItsSavedComment() throws {
        let uid = "draft-discard-cleanup-\(UUID().uuidString)"
        let session = makeSession()
        session.useAccount(uid)
        defer { try? session.discard() }
        try addComments(1, to: session)
        let record = session.records[0]
        try session.stageEdit(of: record.id)
        try session.updatePendingMessage("Unsaved change")
        let directory = try session.accessoryDirectory(for: try #require(session.pendingDraftScope))
        try Data([0x61]).write(to: directory.appending(path: "marker.bin"))
        try session.discardPendingDraft()
        #expect(!FileManager.default.fileExists(atPath: directory.path))
        // The state between the manifest commit and the accessory delete.
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try Data([0x62]).write(to: directory.appending(path: "marker.bin"))

        let relaunched = makeSession()
        relaunched.useAccount(uid)
        #expect(!FileManager.default.fileExists(atPath: relaunched.accessoryDirectoryURL(record.id, uid: uid).path))
        #expect(relaunched.records.map(\.message) == [record.message])
        #expect(relaunched.image(for: relaunched.records[0]) != nil)
        try relaunched.stageEdit(of: record.id)
        #expect(entries(try relaunched.accessoryDirectory(for: try #require(relaunched.pendingDraftScope))).isEmpty)
    }

    @Test func aRelaunchPrunesOnlyOtherPackageRevisionsOfThePendingDraft() throws {
        let uid = "draft-revision-prune-\(UUID().uuidString)"
        let session = makeSession()
        session.useAccount(uid)
        defer { try? session.discard() }
        try session.stage(try syntheticCandidate())
        let draftID = try #require(session.pendingDraft?.id)
        let current = try session.accessoryDirectory(for: try #require(session.pendingDraftScope))
        try Data([0x71]).write(to: current.appending(path: "ledger.bin"))
        let staleRevision = session.accessoryDirectoryURL(draftID, revision: UUID().uuidString, uid: uid)
        try FileManager.default.createDirectory(at: staleRevision, withIntermediateDirectories: true)
        let hostFile = session.accessoryDirectoryURL(draftID, uid: uid).appending(path: "host-notes.bin")
        try Data([0x72]).write(to: hostFile)
        let relaunched = makeSession()
        relaunched.useAccount(uid)
        #expect(!FileManager.default.fileExists(atPath: staleRevision.path))
        #expect(FileManager.default.fileExists(atPath: hostFile.path))
        #expect(entries(current) == ["ledger.bin"])
    }

    // MARK: Transactional Remove (SQA-06)

    @Test func aFailedRemoveKeepsTheCommentItsEditAndCheckpointUntilARemoveSucceeds() async throws {
        let uid = "draft-remove-denied-\(UUID().uuidString)"
        let session = makeSession()
        session.useAccount(uid)
        defer { try? session.discard() }
        try session.add(try syntheticCandidate(color: .systemGreen), message: "Saved synthetic comment")
        let record = try #require(session.records.first)
        let target = try #require(session.liveTargets[record.id])
        let jpeg = try Data(contentsOf: session.imageURL(for: record, uid: uid))
        try session.stageEdit(of: record.id)
        try session.updatePendingMessage("Unsaved synthetic edit")
        let scope = try #require(session.pendingDraftScope)
        let checkpoint = try session.accessoryDirectory(for: scope).appending(path: "checkpoint.bin")
        try Data([0x61, 0x62]).write(to: checkpoint)
        try session.beginAccessoryOperation("op-b", scope: scope)
        try session.beginAccessoryOperation("op-a", scope: scope)
        let draft = try #require(session.pendingDraft)
        let folder = session.folderURL(for: uid)
        let manifest = session.manifestURL(for: uid)
        let stored = try Data(contentsOf: manifest)

        try await withPermissions(0o555, on: folder) {
            #expect(throws: (any Error).self) { try session.remove(record) }
        }
        #expect(try Data(contentsOf: manifest) == stored)
        #expect(session.records.map(\.id) == [record.id] && session.records[0].message == record.message)
        #expect(session.pendingDraft == draft)
        #expect(session.pendingDraft?.revision == scope.draftRevision)
        #expect(session.pendingDraft?.pendingOperations == ["op-b", "op-a"])
        #expect(session.liveTargets[record.id] === target)
        #expect(try Data(contentsOf: checkpoint) == Data([0x61, 0x62]))

        // Access returns: the next write keeps the comment and its edit, and so does a relaunch.
        session.updateNotes("Notes after the failed Remove")
        let relaunched = makeSession()
        relaunched.useAccount(uid)
        #expect(relaunched.notes == "Notes after the failed Remove")
        #expect(relaunched.records.map(\.id) == [record.id] && relaunched.records[0].message == record.message)
        #expect(try Data(contentsOf: relaunched.imageURL(for: record, uid: uid)) == jpeg)
        #expect(relaunched.pendingDraft?.message == "Unsaved synthetic edit")
        #expect(relaunched.pendingDraftScope == scope)
        #expect(relaunched.pendingDraft?.pendingOperations == ["op-b", "op-a"])
        #expect(try Data(contentsOf: checkpoint) == Data([0x61, 0x62]))

        // A successful Remove drops the comment, its edit, screenshot and accessory files.
        try relaunched.remove(record)
        #expect(relaunched.records.isEmpty && relaunched.pendingDraft == nil)
        #expect(relaunched.liveTargets[record.id] == nil)
        #expect(!FileManager.default.fileExists(atPath: relaunched.imageURL(for: record, uid: uid).path))
        #expect(!FileManager.default.fileExists(atPath: relaunched.accessoryDirectoryURL(record.id, uid: uid).path))
        let reopened = makeSession()
        reopened.useAccount(uid)
        #expect(reopened.records.isEmpty && reopened.pendingDraft == nil)
        #expect(reopened.notes == "Notes after the failed Remove")
    }

    // MARK: Review discard copy (SQA-05)

    @Test func reviewOpensAPendingEditWithTheDiscardChangesCopy() throws {
        let uid = "draft-review-copy-\(UUID().uuidString)"
        let session = makeSession()
        session.useAccount(uid)
        defer { try? session.discard() }
        try addComments(1, to: session)
        let record = session.records[0]
        #expect(!session.isPendingEdit(of: record.id))
        try session.stageEdit(of: record.id)
        #expect(session.isPendingEdit(of: record.id))
        try session.updatePendingMessage("Synthetic unsaved edit from Review")
        for style in [UIUserInterfaceStyle.light, .dark] {
            let editor = ScreenCommentEditor(
                // No screenshot, so the Discard section is inside the rendered frame.
                theme: .standard, dictation: nil, image: nil, metadata: record.metadata,
                number: 1, savedMessage: record.message, draft: session.pendingTextBinding,
                editsSavedComment: session.isPendingEdit(of: record.id), onDiscard: {}
            ) { _ in }
            let image = renderWindow(UIHostingController(rootView: editor), style: style)
            let name = style == .dark ? "dark" : "light"
            Attachment.record(try #require(image.pngData()), named: "ScreenQA-review-edit-discard-\(name).png")
        }
        // A new pin is not an edit of a saved comment.
        try session.discardPendingDraft()
        let candidate = try syntheticCandidate()
        try session.stage(candidate)
        #expect(!session.isPendingEdit(of: candidate.id.uuidString))
    }
}
