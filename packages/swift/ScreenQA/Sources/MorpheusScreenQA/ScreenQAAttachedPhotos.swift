import Foundation
import UIKit

/// Context images opted into by the host. The original screenshot is sent separately.
public struct ScreenQAAttachedPhotos: Sendable {
    public static let limitPerField = 3
    public static let maximumJPEGBytes = 1_000_000
    public static let empty = Self(comment: [], batch: [])

    public struct Photo: Sendable {
        public let id: UUID
        public let jpeg: Data
    }

    public let comment: [Photo]
    /// Present on the first report in the batch, so the same images are uploaded only once.
    public let batch: [Photo]
}

enum ScreenQAPhotoScope: Hashable {
    case comment(ScreenQADraftScope)
    case batch(owner: String, id: String)
}

enum ScreenQAPhotoError: LocalizedError {
    case unreadable, limit

    var errorDescription: String? {
        switch self {
        case .unreadable: "This photo couldn’t be read. Try choosing it again."
        case .limit: "You can add up to \(ScreenQAAttachedPhotos.limitPerField) photos."
        }
    }
}

extension ScreenCommentSession {
    func commentPhotoAccess(_ configuration: ScreenQAConfiguration) -> ScreenQAPhotoAccess? {
        guard configuration.sendWithPhotos != nil, let scope = pendingDraftScope else { return nil }
        return ScreenQAPhotoAccess(session: self, scope: .comment(scope), identifier: "addScreenQACommentPhotos")
    }

    var batchPhotoScope: ScreenQAPhotoScope? {
        userID.map { .batch(owner: $0, id: sessionID) }
    }

    func photoIDs(in scope: ScreenQAPhotoScope) -> [UUID] {
        switch scope {
        case .comment(let scope): (try? requireCurrent(scope))?.photoIDs ?? []
        case .batch(let owner, let id): owner == userID && id == sessionID ? batchPhotoIDs : []
        }
    }

    func photoImage(_ id: UUID, in scope: ScreenQAPhotoScope) -> UIImage? {
        guard let uid = userID, photoIDs(in: scope).contains(id) else { return nil }
        return UIImage(contentsOfFile: photoURL(id, uid: uid).path)
    }

    func addPhoto(_ jpeg: Data, to scope: ScreenQAPhotoScope) throws {
        let uid = try requirePhotoEditor(scope)
        let ids = photoIDs(in: scope)
        guard ids.count < ScreenQAAttachedPhotos.limitPerField else { throw ScreenQAPhotoError.limit }
        guard !jpeg.isEmpty, jpeg.count <= ScreenQAAttachedPhotos.maximumJPEGBytes else {
            throw ScreenQAPhotoError.unreadable
        }
        let id = UUID()
        let url = photoURL(id, uid: uid)
        try FileManager.default.createDirectory(
            at: url.deletingLastPathComponent(), withIntermediateDirectories: true,
            attributes: [.protectionKey: FileProtectionType.complete])
        try jpeg.write(to: url, options: [.atomic, .completeFileProtection])
        do {
            try commitPhotoIDs(ids + [id], in: scope)
        } catch {
            try? FileManager.default.removeItem(at: url)
            throw error
        }
    }

    func removePhoto(_ id: UUID, from scope: ScreenQAPhotoScope) throws {
        let uid = try requirePhotoEditor(scope)
        try commitPhotoIDs(photoIDs(in: scope).filter { $0 != id }, in: scope)
        removeUnusedPhotos([id], uid: uid)
    }

    private func requirePhotoEditor(_ scope: ScreenQAPhotoScope) throws -> String {
        guard let uid = userID else { throw ScreenCommentSessionError.wrongAccount }
        switch scope {
        case .comment(let scope):
            guard !isUploading, handoffOption == nil else { throw ScreenCommentSessionError.draftUnavailable }
            try requireCurrent(scope)
        case .batch(let owner, let id):
            guard uid == owner, id == sessionID, canEditNotes else { throw ScreenCommentSessionError.draftUnavailable }
        }
        return uid
    }

    private func commitPhotoIDs(_ ids: [UUID], in scope: ScreenQAPhotoScope) throws {
        switch scope {
        case .comment(let scope):
            var draft = try requireCurrent(scope)
            let previous = draft
            draft.photoIDs = ids.isEmpty ? nil : ids
            try write(draft, restoring: previous)
        case .batch:
            let previous = batchPhotoIDs
            batchPhotoIDs = ids
            do { try persist() } catch {
                batchPhotoIDs = previous
                throw error
            }
        }
    }

    /// A local file error must remain editable. Check before selecting a handoff or locking a report.
    func checkPendingPhotos(uid: String) throws {
        for record in records where !record.uploaded {
            _ = try attachedPhotos(for: record, owner: uid)
        }
    }

    func attachedPhotos(for record: ScreenCommentRecord, owner: String?) throws -> ScreenQAAttachedPhotos {
        guard let uid = userID, uid == owner else { throw ScreenCommentSessionError.wrongAccount }
        let batch = record.id == records.first?.id ? batchPhotoIDs : []
        return ScreenQAAttachedPhotos(
            comment: try loadPhotos(record.photoIDs ?? [], uid: uid),
            batch: try loadPhotos(batch, uid: uid))
    }

    private func loadPhotos(_ ids: [UUID], uid: String) throws -> [ScreenQAAttachedPhotos.Photo] {
        try ids.map { id in
            guard let jpeg = try? Data(contentsOf: photoURL(id, uid: uid)) else { throw ScreenQAPhotoError.unreadable }
            return .init(id: id, jpeg: jpeg)
        }
    }

    private func photoURL(_ id: UUID, uid: String) -> URL {
        folderURL(for: uid).appending(path: "photos/\(id.uuidString).jpg")
    }

    func removeUnusedPhotos(_ ids: [UUID], uid: String) {
        let kept = Set(records.flatMap { $0.photoIDs ?? [] } + (pendingDraft?.photoIDs ?? []) + batchPhotoIDs)
        for id in ids where !kept.contains(id) {
            try? FileManager.default.removeItem(at: photoURL(id, uid: uid))
        }
    }

    func pruneUnusedPhotos(uid: String) {
        let folder = folderURL(for: uid).appending(path: "photos", directoryHint: .isDirectory)
        let files = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []
        let ids = files.filter { $0.pathExtension == "jpg" }.compactMap {
            UUID(uuidString: $0.deletingPathExtension().lastPathComponent)
        }
        removeUnusedPhotos(ids, uid: uid)
    }
}
