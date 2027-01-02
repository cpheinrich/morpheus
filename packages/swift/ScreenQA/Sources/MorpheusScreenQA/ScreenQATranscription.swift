import Combine
import SwiftUI

/// A repeatable transcription of an immutable clip. Never write to the dismissed editor binding.
public typealias ScreenQATranscription = @MainActor () async throws -> String

@MainActor
final class ScreenQADictationBridge: ObservableObject {
    var operationID: String?
    @Published var finish: (@MainActor () throws -> ScreenQATranscription)?
}

extension EnvironmentValues {
    @Entry var screenQADictationBridge: ScreenQADictationBridge? = nil
}

private struct ScreenQASaveRegistration: ViewModifier {
    @Environment(\.screenQADictationBridge) var bridge
    let phase: String?
    let operationID: String?
    let finish: @MainActor () throws -> ScreenQATranscription

    func body(content: Content) -> some View {
        content.onChange(of: phase, initial: true) {
            bridge?.operationID = operationID
            if phase != nil { bridge?.finish = finish } else { bridge?.finish = nil }
        }
        .onDisappear { bridge?.finish = nil }
    }
}

extension View {
    /// Set a distinct phase while recording or transcribing, nil otherwise. On Save stop the
    /// microphone synchronously and transfer ownership of the clip to the returned operation.
    public func screenQADictationSave(
        phase: String?, operationID: String? = nil, finish: @escaping @MainActor () throws -> ScreenQATranscription
    ) -> some View {
        modifier(ScreenQASaveRegistration(phase: phase, operationID: operationID, finish: finish))
    }
}

extension ScreenCommentSession {
    var batchBusy: Bool { isUploading || isSendingInBackground }
    var transcribing: Bool { !transcriptions.isEmpty }

    /// Publish the pending marker before releasing the editor. A relaunch can never turn an
    /// unfinished recording into a sendable empty (or partially typed) comment.
    func queueRecording(id: String, message: String, operationID: String? = nil, finish: () throws -> ScreenQATranscription) throws {
        guard let draft = pendingDraft, draft.id == id, let uid = userID,
            !batchBusy, handoffOption == nil, !draftStorageUnavailable
        else { throw ScreenCommentSessionError.draftUnavailable }
        guard draft.pendingOperations == (operationID.map { [$0] } ?? []) else {
            throw ScreenCommentSessionError.accessoryPending
        }
        try textLimits.validate(comment: message)
        var saved = draft
        saved.message = message
        let old = records
        if let index = records.firstIndex(where: { $0.id == id }) {
            guard draft.editsSavedComment == true, canEdit(records[index]) else {
                throw ScreenCommentSessionError.draftUnavailable
            }
            records[index].qa = nil
            records[index].message = message
            records[index].photoIDs = draft.photoIDs
            records[index].queuedDraft = saved
        } else {
            guard !membershipFrozen else { throw ScreenCommentSessionError.uploadInProgress(appName: appName) }
            guard records.count < 20 else { throw ScreenCommentSessionError.tooManyComments }
            records.append(ScreenCommentRecord(
                id: id, kindRaw: recordKind, message: message, metadata: draft.metadata,
                capturedAt: draft.capturedAt, uploaded: false, snapshot: draft.snapshot,
                photoIDs: draft.photoIDs, queuedDraft: saved))
        }
        pendingDraft = nil
        do { try persist() } catch {
            records = old
            pendingDraft = draft
            throw error
        }
        reviewTasks.removeValue(forKey: id)?.cancel()
        reviewTaskTokens.removeValue(forKey: id)
        retryClips[id] = nil
        unauthorizedClips.remove(id)
        do {
            retryClips[id] = try finish()
            retryTranscription(id)
        } catch {
            // The clip may already have been stopped. Keep the draft and its recovery files.
            uploadError = "Recording interrupted. Open Review to finish this comment."
        }
        removeUnusedPhotos(old.first { $0.id == id }?.photoIDs ?? [], uid: uid)
    }

    private func canRetryClip(_ id: String) -> Bool {
        pendingDraft?.id != id && records.contains(where: { $0.id == id && $0.queuedDraft != nil })
    }

    func retryTranscription(_ id: String) {
        guard let work = retryClips[id], transcriptions[id] == nil, let uid = userID,
            !batchBusy, canRetryClip(id)
        else { return }
        let token = UUID()
        let runtime = makeBackgroundRuntime()
        runtime.beginFallback(name: "Transcribing screen comment") {
            MainActor.assumeIsolated { runtime.endFallback() }
        }
        let task = Task { @MainActor [weak self] in
            defer { runtime.endFallback() }
            do {
                try Task.checkCancellation()
                let words = try await work().trimmingCharacters(in: .whitespacesAndNewlines)
                try Task.checkCancellation()
                guard let self, self.transcriptions[id]?.token == token, self.userID == uid,
                    let i = self.records.firstIndex(where: { $0.id == id }), !words.isEmpty
                else { throw ScreenCommentSessionError.draftUnavailable }
                try self.commitTranscript(words, at: i, uid: uid)
            } catch {
                guard let self, self.transcriptions[id]?.token == token else { return }
                self.recordTranscriptionFailure(error, id: id)
            }
            if self?.transcriptions[id]?.token == token { self?.transcriptions[id] = nil }
        }
        transcriptions[id] = (token, task)
    }

    private func recordTranscriptionFailure(_ error: Error, id: String) {
        if error is ScreenQAAuthenticationError {
            unauthorizedClips.insert(id)
        } else {
            unauthorizedClips.remove(id)
        }
        uploadError = transcriptionFailure(id)
    }

    func transcriptionFailure(_ id: String) -> String {
        unauthorizedClips.contains(id)
            ? "Sign-in could not be verified. Keep this draft and retry with the same account."
            : "Transcription unfinished. Retry or edit the comment in Review, then send again."
    }

    private func commitTranscript(_ words: String, at index: Int, uid: String) throws {
        let old = records[index]
        let message = [old.message, words].filter { !$0.isEmpty }.joined(separator: " ")
        records[index].message = message
        records[index].queuedDraft = nil
        records[index].qa = reviewer == nil ? nil : ScreenCommentReviewState()
        do { try persist() } catch { records[index] = old; throw error }
        retryClips[old.id] = nil
        unauthorizedClips.remove(old.id)
        if failedRecordID == old.id || !records.contains(where: { $0.queuedDraft != nil }) {
            failedRecordID = nil
            uploadError = nil
        }
        removeAccessoryFiles(of: old.id, uid: uid)
    }

    func cancelTranscriptions() {
        for job in transcriptions.values { job.task.cancel() }
        transcriptions = [:]
        retryClips = [:]
        unauthorizedClips = []
    }
}

/// A Stop followed by Save shares the same request. A failed request can be retried explicitly.
@MainActor
public final class ScreenQAClip {
    private let operation: ScreenQATranscription
    private var task: Task<String, Error>?

    public init(_ operation: @escaping ScreenQATranscription) { self.operation = operation }

    public func transcript() async throws -> String {
        if let task { return try await task.value }
        let request = Task { try await operation() }
        task = request
        do {
            return try await request.value
        } catch {
            task = nil
            throw error
        }
    }

    public func cancel() { task?.cancel() }
}

/// Hosts map only a rejected credential (HTTP 401) to this error.
/// Never replay permission denials, timeouts or ambiguous server failures.
public enum ScreenQAAuthenticationError: Error {
    case unauthorized
}

/// Retry one immutable clip with fresh credentials for its original owner.
/// The host must bind token acquisition and upload to that owner, including across awaits.
@MainActor
public func transcribeScreenQAClip(
    isCurrentOwner: () -> Bool,
    attempt: (_ forceRefresh: Bool) async throws -> String
) async throws -> String {
    func checkOwner() throws {
        try Task.checkCancellation()
        guard isCurrentOwner() else { throw ScreenCommentSessionError.wrongAccount }
    }
    try checkOwner()
    let words: String
    do {
        words = try await attempt(false)
    } catch ScreenQAAuthenticationError.unauthorized {
        try checkOwner()
        words = try await attempt(true)
    }
    try checkOwner()
    return words
}
