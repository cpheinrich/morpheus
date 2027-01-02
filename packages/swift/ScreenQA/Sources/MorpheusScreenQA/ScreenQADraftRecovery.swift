import Foundation
import SwiftUI
import UIKit

// Durable recovery for the one unsaved pin.
//
// Storage: the pin's JPEG (`<draft id>.jpg`) and its `pendingDraft` entry in the account's
// `pending.json` live in the existing per-account folder, which is excluded from backup and
// written with complete file protection. Every state change is one atomic manifest write, so a
// crash leaves either the previous or the next draft, never a partial one. Accessory files live in
// `accessories/<draft id>/<draft revision>/` in the same folder. They belong to that one staged
// draft revision, including a queued recording, and are removed with it.
//
// Lifecycle: `stage` (pin) → `updatePendingMessage` (each edit) → `savePendingDraft` (Save: the
// draft becomes a saved comment with the same id and screenshot) or `discardPendingDraft`
// (Discard). Nothing uploads until Send, and a successful Send keeps an unsaved pin.

/// Optional limits aligned to the host's backend. `nil` keeps the package's original limits.
public struct ScreenQATextLimits: Equatable, Sendable {
    /// Maximum UTF-8 bytes of a trimmed pinned comment, checked at Save and Send.
    public var commentMaximumUTF8Bytes: Int?
    /// Maximum UTF-8 bytes of trimmed batch Notes, checked at Send. Notes are never clipped.
    public var notesMaximumUTF8Bytes: Int?

    /// Maximum Unicode scalars of a trimmed pinned comment, checked before Save and Send.
    public var commentMaximumUnicodeScalars: Int?

    public init(commentMaximumUTF8Bytes: Int? = nil, notesMaximumUTF8Bytes: Int? = nil) {
        self.init(
            commentMaximumUTF8Bytes: commentMaximumUTF8Bytes, notesMaximumUTF8Bytes: notesMaximumUTF8Bytes,
            commentMaximumUnicodeScalars: nil)
    }

    public init(
        commentMaximumUTF8Bytes: Int? = nil, notesMaximumUTF8Bytes: Int? = nil,
        commentMaximumUnicodeScalars: Int?
    ) {
        self.commentMaximumUTF8Bytes = commentMaximumUTF8Bytes
        self.notesMaximumUTF8Bytes = notesMaximumUTF8Bytes
        self.commentMaximumUnicodeScalars = commentMaximumUnicodeScalars
    }

    static let defaultCommentCharacters = 5_000

    func validate(comment: String) throws {
        let trimmed = comment.trimmingCharacters(in: .whitespacesAndNewlines)
        if let limit = commentMaximumUnicodeScalars {
            let count = trimmed.unicodeScalars.count
            guard count <= limit else { throw ScreenQACommentScalarLimitError(count: count, limit: limit) }
        }
        if let limit = commentMaximumUTF8Bytes, trimmed.utf8.count > limit {
            throw ScreenCommentSessionError.commentTooLong(bytes: trimmed.utf8.count, limit: limit)
        }
    }

    func validate(notes: String) throws {
        let trimmed = notes.trimmingCharacters(in: .whitespacesAndNewlines)
        if let limit = notesMaximumUTF8Bytes, trimmed.utf8.count > limit {
            throw ScreenCommentSessionError.notesTooLong(bytes: trimmed.utf8.count, limit: limit)
        }
    }

    /// Whether the editor may offer Save. A configured limit always offers Save, which explains
    /// an overflow; the default keeps the original 5,000-character rule.
    func allowsSaveAttempt(_ message: String) -> Bool {
        commentMaximumUTF8Bytes != nil || commentMaximumUnicodeScalars != nil
            || message.count <= Self.defaultCommentCharacters
    }
}

struct ScreenQACommentScalarLimitError: LocalizedError, Equatable {
    let count: Int
    let limit: Int

    var errorDescription: String? {
        "This comment has \(count.formatted()) characters. Shorten it to \(limit.formatted()) and try again."
    }
}

/// The one unsaved pin: original screenshot (on disk, by `id`), pin metadata and editor text.
public struct ScreenQAPendingDraft: Codable, Equatable, Identifiable {
    /// The pin's id. Saving keeps it as the comment's (and the report's) stable id.
    public let id: String
    public let metadata: ScreenCommentMetadata
    public let capturedAt: Date
    public internal(set) var message: String
    var snapshot: QASnapshot?
    var photoIDs: [UUID]? = nil
    /// Accessory operations started and not yet committed or cancelled. Save waits for them.
    public internal(set) var pendingOperations: [String] = []
    /// Accessory operations whose text is already in `message`, persisted in the same write.
    public internal(set) var appliedOperations: [String] = []
    /// Accessory operations cancelled for this draft revision. They stay refused until the draft is
    /// disposed, so replaying `begin` after a relaunch never revives one. Optional so manifests
    /// written before this key still decode.
    var cancelledOperationIDs: [String]? = nil
    var cancelledOperations: [String] { cancelledOperationIDs ?? [] }
    /// True when this draft edits the saved comment with the same id; its screenshot is that
    /// comment's and stays on Discard.
    public internal(set) var editsSavedComment: Bool? = nil
    /// A fresh value each time a draft is staged, so reopening the same saved comment never
    /// accepts callbacks for a disposed draft with the same id.
    // Recovery reuses the protected files but must never reactivate a previous editor binding.
    var recoveryToken: UUID? = nil
    public internal(set) var revision: String? = UUID().uuidString

    public static func == (lhs: Self, rhs: Self) -> Bool {
        lhs.id == rhs.id && lhs.recoveryToken == rhs.recoveryToken && lhs.revision == rhs.revision && lhs.message.utf8.elementsEqual(rhs.message.utf8)
            && lhs.pendingOperations == rhs.pendingOperations
            && lhs.appliedOperations == rhs.appliedOperations && lhs.cancelledOperations == rhs.cancelledOperations
            && lhs.capturedAt == rhs.capturedAt && lhs.photoIDs == rhs.photoIDs
    }
}

/// A host accessory's stable identity for one draft field. Equal scopes name the same field of
/// the same draft for the same account and batch, across relaunches.
public struct ScreenQADraftScope: Hashable, Sendable {
    /// The account ID the host configured.
    public let ownerID: String
    /// The batch (session) UUID the comment would be sent in when the scope was read. It is
    /// informational: sending other comments moves an unsaved pin to a new batch, and a scope
    /// read earlier still commits. Owner, draft and field identify the field.
    public let batchID: String
    /// The pending pin's id, which becomes the saved comment's id.
    public let draftID: String
    /// The field within the draft. The pin editor uses `"comment"`.
    public let fieldID: String
    /// The staged draft instance. Reopening a saved comment after Save or Discard gets a new one.
    public let draftRevision: String?
    let recoveryToken: UUID?
}

/// The result of committing accessory text.
public enum ScreenQAAccessoryCommit: Equatable, Sendable {
    /// The text was appended and the operation recorded, durably, in one write.
    case inserted
    /// This operation was already committed; nothing changed. Clear the host ledger.
    case alreadyApplied
}

/// What an opt-in editor accessory receives. Generic: the package knows nothing about audio.
///
/// Contract:
/// - `artifactDirectory` exists, is protected, excluded from backup, and is scoped to this draft
///   revision. Keep durable private work there. The package deletes it on Save, Discard, session
///   discard and when the account's draft is otherwise removed; a later edit of the same saved
///   comment gets a new, empty directory. A `draftUnavailable` or `wrongAccount` error means the
///   scope is over: drop any host ledger for it and do not insert text. A missing directory alone
///   is not proof of disposal while protected storage is unavailable; callbacks then throw
///   `storageUnavailable`, and the host keeps its ledger and retries.
/// - `text` reads and writes only this scope's draft. After an account change or disposal it reads
///   an empty string and ignores writes.
/// - Call `begin(operationID)` before durable work starts. Save is refused with
///   `accessoryPending` until the operation is committed or cancelled, or the tester discards.
///   Operation IDs are single-use per draft revision: a cancelled ID is refused by `begin` and
///   `commit` with `accessoryOperationUnknown`, including after a relaunch.
/// - `commit(text, operationID)` appends text to the editable draft and records the id in the same
///   atomic write. Replaying the same id returns `.alreadyApplied` and never inserts twice. Only
///   after a successful return should the host clear its ledger. A thrown error means nothing was
///   committed: keep the ledger and retry later.
/// - `wrongAccount` / `draftUnavailable` follow an account change or disposal; they are final for
///   that scope.
@MainActor
public struct ScreenQADraftAccessoryContext {
    public let scope: ScreenQADraftScope
    public let artifactDirectory: URL
    /// Live editor text, for accessories that edit inline as Dictation does.
    public let text: Binding<String>
    /// Set while the accessory is busy; Save is disabled meanwhile.
    public let isBusy: Binding<Bool>
    /// Ends editor focus, for example when recording starts.
    public let endEditing: () -> Void
    /// Operations begun and not yet resolved, including those recovered after relaunch.
    public let pendingOperations: [String]
    let session: ScreenCommentSession

    public func begin(operationID: String) throws {
        try session.beginAccessoryOperation(operationID, scope: scope)
    }

    @discardableResult
    public func commit(text: String, operationID: String) throws -> ScreenQAAccessoryCommit {
        try session.commitAccessoryText(text, operationID: operationID, scope: scope)
    }

    public func cancel(operationID: String) throws {
        try session.cancelAccessoryOperation(operationID, scope: scope)
    }
}

extension ScreenCommentSession {
    static let commentField = "comment"

    /// The accessory scope of the pending pin's comment, or nil without one.
    public var pendingDraftScope: ScreenQADraftScope? {
        guard let uid = userID, let pendingDraft else { return nil }
        return ScreenQADraftScope(
            ownerID: uid, batchID: sessionID, draftID: pendingDraft.id, fieldID: Self.commentField,
            draftRevision: pendingDraft.revision, recoveryToken: pendingDraft.recoveryToken)
    }

    /// Persists a fresh pin and its screenshot before the editor opens. One pending pin at a time.
    func stage(_ candidate: ScreenCommentCandidate) throws {
        guard handoffOption == nil, !batchBusy else { throw ScreenCommentSessionError.uploadInProgress(appName: appName) }
        guard let uid = userID else { throw ScreenCommentSessionError.wrongAccount }
        guard !draftStorageUnavailable else { throw ScreenCommentSessionError.storageUnavailable }
        guard pendingDraft == nil else { throw ScreenCommentSessionError.draftUnavailable }
        guard !membershipFrozen else { throw ScreenCommentSessionError.uploadInProgress(appName: appName) }
        guard records.count < 20 else { throw ScreenCommentSessionError.tooManyComments }
        let draft = ScreenQAPendingDraft(
            id: candidate.id.uuidString, metadata: candidate.metadata, capturedAt: candidate.capturedAt,
            message: "", snapshot: candidate.snapshot)
        try FileManager.default.createDirectory(
            at: folderURL(for: uid), withIntermediateDirectories: true,
            attributes: [.protectionKey: FileProtectionType.complete])
        let image = pendingImageURL(draft.id, uid: uid)
        try candidate.jpeg.write(to: image, options: [.atomic, .completeFileProtection])
        try protect(image)
        try? candidate.context?.write(to: contextURL(draft.id, uid: uid), options: [.atomic, .completeFileProtection])
        pendingDraft = draft
        liveTargets[draft.id] = candidate.liveTarget
        do { try persist() } catch {
            pendingDraft = nil
            try? FileManager.default.removeItem(at: image)
            try? FileManager.default.removeItem(at: contextURL(draft.id, uid: uid))
            throw error
        }
    }

    /// Persists an edit of a saved, unsent comment before Save. Reopening the same edit reuses it.
    func stageEdit(of recordID: String) throws {
        if pendingDraft?.id == recordID { return }
        guard !draftStorageUnavailable else { throw ScreenCommentSessionError.storageUnavailable }
        guard pendingDraft == nil, userID != nil,
            let record = records.first(where: { $0.id == recordID }), canEdit(record)
        else { throw ScreenCommentSessionError.draftUnavailable }
        if var recovery = record.queuedDraft {
            recovery.recoveryToken = UUID()
            recovery.editsSavedComment = true
            pendingDraft = recovery
            do { try persist() } catch { pendingDraft = nil; throw error }
            return
        }
        pendingDraft = ScreenQAPendingDraft(
            id: record.id, metadata: record.metadata, capturedAt: record.capturedAt,
            message: record.message, snapshot: nil, photoIDs: record.photoIDs, editsSavedComment: true)
        do { try persist() } catch {
            pendingDraft = nil
            throw error
        }
        // A saved comment never owns accessory files; clear any left by an interrupted cleanup.
        if let uid = userID { removeAccessoryFiles(of: record.id, uid: uid) }
    }

    /// The pending pin's original screenshot, read from protected storage.
    public func pendingImage() -> UIImage? {
        guard let uid = userID, let pendingDraft,
            let data = try? Data(contentsOf: pendingImageURL(pendingDraft.id, uid: uid))
        else { return nil }
        return UIImage(data: data)
    }

    /// Persists unsaved editor text. A failed write restores the last durable text.
    func updatePendingMessage(_ message: String) throws {
        // Canonically equivalent strings can have different counts under the host's text limits.
        guard var draft = pendingDraft, !draft.message.utf8.elementsEqual(message.utf8) else { return }
        let previous = draft
        draft.message = message
        try write(draft, restoring: previous)
    }

    /// Save: the pending pin becomes a saved comment with the same id and screenshot.
    func savePendingDraft(message: String, reviewAllowed: Bool = false) throws {
        guard let draft = pendingDraft else { throw ScreenCommentSessionError.draftUnavailable }
        guard handoffOption == nil, !batchBusy else { throw ScreenCommentSessionError.uploadInProgress(appName: appName) }
        guard let uid = userID else { throw ScreenCommentSessionError.wrongAccount }
        guard draft.pendingOperations.isEmpty else { throw ScreenCommentSessionError.accessoryPending }
        // Keep the text durable even when validation fails, so nothing is lost.
        try updatePendingMessage(message)
        try textLimits.validate(comment: message)
        if draft.editsSavedComment == true {
            try saveEdit(draftWithMessage(draft, message), reviewAllowed: reviewAllowed)
            removeAccessoryFiles(of: draft.id, uid: uid)
            return
        }
        guard !membershipFrozen else { throw ScreenCommentSessionError.uploadInProgress(appName: appName) }
        guard records.count < 20 else { throw ScreenCommentSessionError.tooManyComments }
        let record = ScreenCommentRecord(
            id: draft.id, kindRaw: recordKind, message: message, metadata: draft.metadata,
            capturedAt: draft.capturedAt, uploaded: false,
            qa: reviewer == nil ? nil : ScreenCommentReviewState(), snapshot: draft.snapshot, photoIDs: draft.photoIDs)
        records.append(record)
        pendingDraft = nil
        do { try persist() } catch {
            records.removeLast()
            pendingDraft = pendingDraft ?? draftWithMessage(draft, message)
            throw error
        }
        removeAccessoryFiles(of: draft.id, uid: uid)
    }

    /// Commits an edit draft to its saved comment in one write.
    private func saveEdit(_ draft: ScreenQAPendingDraft, reviewAllowed: Bool) throws {
        guard let index = records.firstIndex(where: { $0.id == draft.id }), canEdit(records[index])
        else { throw ScreenCommentSessionError.draftUnavailable }
        let original = records[index]
        records[index].queuedDraft = nil
        records[index].photoIDs = draft.photoIDs
        pendingDraft = nil
        do {
            if records[index].message.utf8.elementsEqual(draft.message.utf8) {
                try persist()
            } else {
                try updateMessage(for: draft.id, message: draft.message, reviewAllowed: reviewAllowed)
            }
        } catch {
            records[index] = original
            pendingDraft = draft
            throw error
        }
        retryClips[draft.id] = nil
        if let uid = userID { removeUnusedPhotos(original.photoIDs ?? [], uid: uid) }
    }

    /// Discard: removes the pending pin, its screenshot and accessory files.
    func discardPendingDraft() throws {
        guard let draft = pendingDraft else { return }
        guard let uid = userID else { throw ScreenCommentSessionError.wrongAccount }
        pendingDraft = nil
        do { try persist() } catch {
            pendingDraft = draft
            throw error
        }
        if draft.editsSavedComment != true {
            liveTargets.removeValue(forKey: draft.id)
            try? FileManager.default.removeItem(at: pendingImageURL(draft.id, uid: uid))
            try? FileManager.default.removeItem(at: contextURL(draft.id, uid: uid))
        }
        if !records.contains(where: { $0.id == draft.id && $0.queuedDraft != nil }) {
            removeAccessoryFiles(of: draft.id, uid: uid)
        }
        removeUnusedPhotos(draft.photoIDs ?? [], uid: uid)
    }

    /// After the editor closes without Save or Discard: drops only an edit equal to its saved
    /// comment with no accessory work. A new pin, even image-only, stays until Save or Discard.
    func dropPendingDraftIfUnchanged() throws {
        guard let draft = pendingDraft, draft.editsSavedComment == true, draft.pendingOperations.isEmpty,
            draft.appliedOperations.isEmpty, let saved = records.first(where: { $0.id == draft.id }),
            saved.message.utf8.elementsEqual(draft.message.utf8), saved.photoIDs == draft.photoIDs
        else { return }
        try discardPendingDraft()
    }

    /// Whether the pending draft edits this saved comment, so Discard keeps the saved comment.
    func isPendingEdit(of recordID: String) -> Bool {
        pendingDraft?.id == recordID && pendingDraft?.editsSavedComment == true
    }

    /// Removes loose screenshots and accessory folders left by an interrupted cleanup. Bounded,
    /// and only package-named artifacts: UUID-named JPEGs that neither a saved comment nor the
    /// pending draft owns, UUID-named accessory folders of any draft other than the pending one,
    /// and the pending draft's UUID-named folders for other revisions. Accessory files belong to
    /// a pending draft or a queued recording until it commits.
    func pruneUnownedArtifacts(uid: String, limit: Int = 64) {
        let folder = folderURL(for: uid)
        let ownedImages = Set(records.map(\.id) + [pendingDraft?.id].compactMap { $0 })
        let images = children(of: folder).compactMap { file -> (URL, String, Set<String>)? in
            let name = file.lastPathComponent
            guard let suffix = [".jpg", ".context.json"].first(where: { name.hasSuffix($0) }) else { return nil }
            return (file, String(name.dropLast(suffix.count)), ownedImages)
        }
        let owners = Set(records.filter { $0.queuedDraft != nil }.map(\.id) + [pendingDraft?.id].compactMap { $0 })
        let draftFolders = children(of: folder.appending(path: "accessories", directoryHint: .isDirectory))
            .map { ($0, $0.lastPathComponent, owners) }
        // A draft from before revisions keeps its files directly in its folder; leave them.
        let revisionFolders = pendingDraft.flatMap { draft in
            draft.revision.map { revision in
                children(of: accessoryDirectoryURL(draft.id, uid: uid)).map { ($0, $0.lastPathComponent, Set([revision])) }
            }
        } ?? []
        for (url, name, owners) in (images + draftFolders + revisionFolders).prefix(limit)
        where UUID(uuidString: name) != nil && !owners.contains(name) {
            try? FileManager.default.removeItem(at: url)
        }
    }

    private func children(of directory: URL) -> [URL] {
        (try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)) ?? []
    }

    /// Removes every revision's accessory files for a draft ID. Best effort: a relaunch prunes
    /// anything left behind, because no saved comment owns accessory files.
    func removeAccessoryFiles(of draftID: String, uid: String) {
        try? FileManager.default.removeItem(at: accessoryDirectoryURL(draftID, uid: uid))
    }

    /// The editor's dictation slot. A host that opted into a durable accessory never falls back
    /// to the ephemeral `dictation` when scoped storage is unavailable; the editor shows setup help.
    func editorDictation(_ configuration: ScreenQAConfiguration, durable: Bool) -> ScreenQAConfiguration.Dictation? {
        guard let accessory = configuration.draftAccessory else { return configuration.dictation }
        return durable ? accessoryDictation(accessory) : nil
    }

    /// The scoped, protected directory for an accessory's private files, created on demand.
    public func accessoryDirectory(for scope: ScreenQADraftScope) throws -> URL {
        try requireCurrent(scope)
        let url = accessoryDirectoryURL(scope.draftID, revision: scope.draftRevision, uid: scope.ownerID)
        try FileManager.default.createDirectory(
            at: url, withIntermediateDirectories: true, attributes: [.protectionKey: FileProtectionType.complete])
        return url
    }

    func beginAccessoryOperation(_ operationID: String, scope: ScreenQADraftScope) throws {
        var draft = try requireCurrent(scope)
        // Single use: a cancelled operation never restarts, even when a host replays `begin`.
        guard !draft.cancelledOperations.contains(operationID) else {
            throw ScreenCommentSessionError.accessoryOperationUnknown
        }
        guard !draft.appliedOperations.contains(operationID), !draft.pendingOperations.contains(operationID)
        else { return }
        let previous = draft
        draft.pendingOperations.append(operationID)
        try write(draft, restoring: previous)
    }

    func commitAccessoryText(
        _ text: String, operationID: String, scope: ScreenQADraftScope
    ) throws -> ScreenQAAccessoryCommit {
        var draft = try requireCurrent(scope)
        if draft.appliedOperations.contains(operationID) { return .alreadyApplied }
        // A cancelled or never-begun operation is stale: never insert its text.
        guard draft.pendingOperations.contains(operationID) else {
            throw ScreenCommentSessionError.accessoryOperationUnknown
        }
        let previous = draft
        let separator = draft.message.isEmpty || draft.message.hasSuffix(" ") || draft.message.hasSuffix("\n") ? "" : " "
        draft.message += separator + text
        draft.pendingOperations.removeAll { $0 == operationID }
        draft.appliedOperations.append(operationID)
        try write(draft, restoring: previous)
        return .inserted
    }

    /// Resolves an operation without text and records the cancellation for the life of this draft
    /// revision, in the same write. Cancelling an applied or already cancelled ID changes nothing;
    /// cancelling an ID before its `begin` reaches the package refuses that later `begin`.
    func cancelAccessoryOperation(_ operationID: String, scope: ScreenQADraftScope) throws {
        var draft = try requireCurrent(scope)
        guard !draft.appliedOperations.contains(operationID), !draft.cancelledOperations.contains(operationID)
        else { return }
        let previous = draft
        draft.pendingOperations.removeAll { $0 == operationID }
        draft.cancelledOperationIDs = draft.cancelledOperations + [operationID]
        try write(draft, restoring: previous)
    }

    /// Persists editor text for one scope only, so a retained binding never writes another draft.
    func updatePendingMessage(_ message: String, scope: ScreenQADraftScope) throws {
        try requireCurrent(scope)
        try updatePendingMessage(message)
    }

    /// Rejects a callback for another account, batch or a disposed draft.
    @discardableResult
    func requireCurrent(_ scope: ScreenQADraftScope) throws -> ScreenQAPendingDraft {
        guard userID == scope.ownerID else { throw ScreenCommentSessionError.wrongAccount }
        // Locked storage is temporary, not a disposal: the host keeps its ledger and retries.
        guard !draftStorageUnavailable else { throw ScreenCommentSessionError.storageUnavailable }
        // The batch is informational: a send of other comments moves the unsaved pin to a new
        // batch without changing its identity, so owner, draft and field decide.
        guard let draft = pendingDraft, draft.id == scope.draftID, draft.revision == scope.draftRevision,
            draft.recoveryToken == scope.recoveryToken, scope.fieldID == Self.commentField
        else { throw ScreenCommentSessionError.draftUnavailable }
        return draft
    }

    func write(_ draft: ScreenQAPendingDraft, restoring previous: ScreenQAPendingDraft) throws {
        pendingDraft = draft
        do { try persist() } catch {
            pendingDraft = previous
            throw error
        }
    }

    private func draftWithMessage(_ draft: ScreenQAPendingDraft, _ message: String) -> ScreenQAPendingDraft {
        var copy = draft
        copy.message = message
        return copy
    }

    /// The editor binding for the durable pending text, scoped to the draft pending when it is
    /// read. A failed write is reported and the last durable text stays.
    var pendingTextBinding: Binding<String> { textBinding(for: pendingDraftScope) }

    /// Text of one draft scope. Once the account, draft or revision changes it reads an empty
    /// string and drops writes, so a retained binding never reads or writes another draft.
    func textBinding(for scope: ScreenQADraftScope?) -> Binding<String> {
        Binding(
            get: { scope.flatMap { try? self.requireCurrent($0).message } ?? "" },
            set: { value in
                guard let scope else { return }
                do { try self.updatePendingMessage(value, scope: scope) } catch ScreenCommentSessionError.wrongAccount {
                } catch ScreenCommentSessionError.draftUnavailable {
                } catch { self.uploadError = error.localizedDescription }
            })
    }

    /// Adapts an opt-in draft accessory to the editor's dictation slot, scoped to the pending
    /// draft; nil without an accessory or a pending draft.
    func accessoryDictation(_ accessory: ScreenQAConfiguration.DraftAccessory?) -> ScreenQAConfiguration.Dictation? {
        guard let accessory, let scope = pendingDraftScope, let directory = try? accessoryDirectory(for: scope)
        else { return nil }
        let pending = pendingDraft?.pendingOperations ?? []
        let text = textBinding(for: scope)
        return { _, busy, endEditing in
            accessory(
                ScreenQADraftAccessoryContext(
                    scope: scope, artifactDirectory: directory, text: text, isBusy: busy,
                    endEditing: endEditing, pendingOperations: pending, session: self))
        }
    }

    func pendingImageURL(_ id: String, uid: String) -> URL {
        folderURL(for: uid).appending(path: "\(id).jpg")
    }

    /// Every revision's accessory files for one draft ID.
    func accessoryDirectoryURL(_ id: String, uid: String) -> URL {
        folderURL(for: uid).appending(path: "accessories/\(id)", directoryHint: .isDirectory)
    }

    /// One draft revision's accessory files. A draft stored before revisions uses its ID folder.
    func accessoryDirectoryURL(_ id: String, revision: String?, uid: String) -> URL {
        let folder = accessoryDirectoryURL(id, uid: uid)
        return revision.map { folder.appending(path: $0, directoryHint: .isDirectory) } ?? folder
    }
}
