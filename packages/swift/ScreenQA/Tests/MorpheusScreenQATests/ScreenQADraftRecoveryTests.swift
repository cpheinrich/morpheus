import Foundation
import SwiftUI
import Testing
import UIKit

@testable import MorpheusScreenQA

// Synthetic accounts, screenshots and accessory bytes only. Each test discards what it writes.

@MainActor
func syntheticCandidate(color: UIColor = .systemTeal) throws -> ScreenCommentCandidate {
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
private func folder(_ session: ScreenCommentSession, _ uid: String) -> URL { session.folderURL(for: uid) }

@MainActor
struct ScreenQADraftRecoveryTests {
    @Test func stagedPinAndUnsavedTextSurviveRelaunchWithTheOriginalScreenshot() throws {
        let uid = "draft-recovery-\(UUID().uuidString)"
        let candidate = try syntheticCandidate()
        let first = makeSession()
        first.useAccount(uid)
        defer { try? first.discard() }
        try first.stage(candidate)
        try first.updatePendingMessage("Half-typed synthetic note")
        let image = first.pendingImageURL(candidate.id.uuidString, uid: uid)
        #expect(try Data(contentsOf: image) == candidate.jpeg)
        // The simulator does not report data protection classes; the write requests
        // `.completeFileProtection` and the folder is created with `.complete`.
        #expect(try folder(first, uid).resourceValues(forKeys: [.isExcludedFromBackupKey]).isExcludedFromBackup == true)
        #expect(first.records.isEmpty)

        // A fresh process: same account, nothing in memory.
        let relaunched = makeSession()
        relaunched.useAccount(uid)
        let draft = try #require(relaunched.pendingDraft)
        #expect(draft.id == candidate.id.uuidString)
        #expect(draft.message == "Half-typed synthetic note")
        #expect(draft.metadata.screenID == candidate.metadata.screenID)
        #expect(relaunched.pendingImage()?.jpegData(compressionQuality: 1) != nil)
        #expect(relaunched.records.isEmpty)

        // Save commits to the stored comment with the same id and screenshot, without sending.
        try relaunched.savePendingDraft(message: "Final synthetic note")
        #expect(relaunched.pendingDraft == nil)
        #expect(relaunched.records.map(\.id) == [candidate.id.uuidString])
        #expect(relaunched.records[0].message == "Final synthetic note")
        #expect(relaunched.records[0].uploaded == false)
        #expect(relaunched.image(for: relaunched.records[0]) != nil)
        let reopened = makeSession()
        reopened.useAccount(uid)
        #expect(reopened.pendingDraft == nil)
        #expect(reopened.records.map(\.message) == ["Final synthetic note"])
    }

    @Test func nothingUploadsBeforeSendAndASuccessfulSendKeepsAnUnsavedPin() async throws {
        let uid = "draft-send-\(UUID().uuidString)"
        let session = makeSession()
        session.useAccount(uid)
        defer { try? session.discard() }
        try addComments(1, to: session)
        let pending = try syntheticCandidate(color: .systemPink)
        try session.stage(pending)
        try session.updatePendingMessage("Not saved yet")
        let scope = try #require(session.pendingDraftScope)
        let firstBatch = session.sessionID
        try session.beginAccessoryOperation("op-send", scope: scope)
        var sent: [String] = []
        await session.submit(currentUserID: uid, isAllowed: true) { record, _, _, _, _, _ in sent.append(record.id) }
        #expect(sent.count == 1)
        #expect(!sent.contains(pending.id.uuidString))
        #expect(session.didComplete)
        #expect(session.records.isEmpty)
        #expect(session.pendingDraft?.message == "Not saved yet")
        #expect(session.pendingImage() != nil)
        let relaunched = makeSession()
        relaunched.useAccount(uid)
        #expect(relaunched.pendingDraft?.id == pending.id.uuidString)
        #expect(relaunched.sessionID == session.sessionID)
        #expect(relaunched.sessionID != firstBatch)
        // A scope read before the send still commits exactly once after it.
        #expect(try relaunched.commitAccessoryText("after send", operationID: "op-send", scope: scope) == .inserted)
        #expect(relaunched.pendingDraft?.message == "Not saved yet after send")
    }

    @Test func discardRemovesScreenshotAndAccessoryFilesAndStaleCallbacksFail() throws {
        let uid = "draft-discard-\(UUID().uuidString)"
        let session = makeSession()
        session.useAccount(uid)
        defer { try? session.discard() }
        let candidate = try syntheticCandidate()
        try session.stage(candidate)
        let scope = try #require(session.pendingDraftScope)
        let directory = try session.accessoryDirectory(for: scope)
        try Data([0x00, 0x01, 0xFF]).write(to: directory.appending(path: "chunk-1.bin"))
        try session.beginAccessoryOperation("op-1", scope: scope)
        #expect(throws: ScreenCommentSessionError.accessoryPending) {
            try session.savePendingDraft(message: "Blocked while a recording is pending")
        }
        try session.discardPendingDraft()
        #expect(session.pendingDraft == nil)
        #expect(!FileManager.default.fileExists(atPath: directory.path))
        #expect(!FileManager.default.fileExists(atPath: session.pendingImageURL(candidate.id.uuidString, uid: uid).path))
        #expect(throws: ScreenCommentSessionError.draftUnavailable) {
            try session.commitAccessoryText("late", operationID: "op-1", scope: scope)
        }
        let relaunched = makeSession()
        relaunched.useAccount(uid)
        #expect(relaunched.pendingDraft == nil)
    }

    @Test func accessoryCommitIsDurableAndExactlyOnceAcrossACrashBeforeLedgerClear() throws {
        let uid = "draft-accessory-\(UUID().uuidString)"
        let session = makeSession()
        session.useAccount(uid)
        defer { try? session.discard() }
        try session.stage(try syntheticCandidate())
        try session.updatePendingMessage("Typed")
        let scope = try #require(session.pendingDraftScope)
        #expect(scope.ownerID == uid && scope.batchID == session.sessionID && scope.fieldID == "comment")
        let directory = try session.accessoryDirectory(for: scope)
        let ledger = directory.appending(path: "ledger.json")
        try Data(#"{"op":"op-7","text":"transcribed words"}"#.utf8).write(to: ledger)
        try session.beginAccessoryOperation("op-7", scope: scope)
        #expect(try session.commitAccessoryText("transcribed words", operationID: "op-7", scope: scope) == .inserted)
        // Crash here: the host never cleared its ledger. A new process replays it.
        let relaunched = makeSession()
        relaunched.useAccount(uid)
        let recoveredScope = try #require(relaunched.pendingDraftScope)
        #expect(recoveredScope == scope)
        #expect(FileManager.default.fileExists(atPath: try relaunched.accessoryDirectory(for: recoveredScope).appending(path: "ledger.json").path))
        #expect(try relaunched.commitAccessoryText("transcribed words", operationID: "op-7", scope: recoveredScope) == .alreadyApplied)
        #expect(relaunched.pendingDraft?.message == "Typed transcribed words")
        #expect(relaunched.pendingDraft?.pendingOperations.isEmpty == true)
        // Save disposes the accessory directory with the draft.
        try relaunched.savePendingDraft(message: "Typed transcribed words")
        #expect(!FileManager.default.fileExists(atPath: directory.path))
        #expect(relaunched.records.last?.message == "Typed transcribed words")
    }

    @Test func accountSwitchIsolatesDraftsAndRejectsTheOtherAccountsScope() throws {
        let a = "draft-account-a-\(UUID().uuidString)"
        let b = "draft-account-b-\(UUID().uuidString)"
        let session = makeSession()
        session.useAccount(a)
        try session.stage(try syntheticCandidate())
        try session.updatePendingMessage("Account A only")
        let scopeA = try #require(session.pendingDraftScope)
        session.useAccount(b)
        defer { try? session.discard() }
        #expect(session.pendingDraft == nil)
        #expect(session.pendingImage() == nil)
        #expect(throws: ScreenCommentSessionError.wrongAccount) {
            try session.commitAccessoryText("leak", operationID: "x", scope: scopeA)
        }
        #expect(throws: ScreenCommentSessionError.wrongAccount) { try session.accessoryDirectory(for: scopeA) }
        session.useAccount(a)
        #expect(session.pendingDraft?.message == "Account A only")
        try session.discard()
    }

    @Test func anEditOfASavedCommentSurvivesRelaunchAndDiscardKeepsTheSavedText() throws {
        let uid = "draft-edit-\(UUID().uuidString)"
        let session = makeSession()
        session.useAccount(uid)
        defer { try? session.discard() }
        try addComments(1, to: session)
        let record = session.records[0]
        try session.stageEdit(of: record.id)
        try session.updatePendingMessage("Comment 1, revised but unsaved")
        let relaunched = makeSession()
        relaunched.useAccount(uid)
        #expect(relaunched.pendingDraft?.editsSavedComment == true)
        #expect(relaunched.pendingDraft?.message == "Comment 1, revised but unsaved")
        #expect(relaunched.records[0].message == "Comment 1")
        #expect(relaunched.pendingImage() != nil)
        try relaunched.discardPendingDraft()
        #expect(relaunched.records[0].message == "Comment 1")
        #expect(relaunched.image(for: relaunched.records[0]) != nil)

        try relaunched.stageEdit(of: record.id)
        try relaunched.dropPendingDraftIfUnchanged()
        #expect(relaunched.pendingDraft == nil)
        try relaunched.stageEdit(of: record.id)
        try relaunched.savePendingDraft(message: "Comment 1, revised")
        #expect(relaunched.pendingDraft == nil)
        #expect(relaunched.records.map(\.message) == ["Comment 1, revised"])
        let reopened = makeSession()
        reopened.useAccount(uid)
        #expect(reopened.records.map(\.message) == ["Comment 1, revised"])
        #expect(reopened.pendingDraft == nil)
    }

    @Test func olderManifestWithoutAPendingDraftStillLoads() throws {
        let uid = "draft-compat-\(UUID().uuidString)"
        let session = makeSession()
        session.useAccount(uid)
        defer { try? session.discard() }
        try addComments(1, to: session)
        // Rewrite the manifest in the earlier format, without the new key.
        let url = session.manifestURL(for: uid)
        var json = try #require(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
        #expect(json["pendingDraft"] == nil)
        json["notes"] = "legacy notes"
        try JSONSerialization.data(withJSONObject: json).write(to: url)
        let relaunched = makeSession()
        relaunched.useAccount(uid)
        #expect(relaunched.records.count == 1)
        #expect(relaunched.notes == "legacy notes")
        #expect(relaunched.pendingDraft == nil)
    }

    @Test func aCorruptManifestLoadsAsEmptyWithoutCrashing() throws {
        let uid = "draft-corrupt-\(UUID().uuidString)"
        let session = makeSession()
        session.useAccount(uid)
        defer { try? session.discard() }
        try session.stage(try syntheticCandidate())
        try Data("{\"sessionID\":\"trunc".utf8).write(to: session.manifestURL(for: uid))
        let relaunched = makeSession()
        relaunched.useAccount(uid)
        #expect(relaunched.pendingDraft == nil)
        #expect(relaunched.records.isEmpty)
    }

    @Test func configuredByteLimitsAcceptTheBoundaryAndKeepOverLimitTextEditable() async throws {
        let uid = "draft-limits-\(UUID().uuidString)"
        let session = makeSession()
        session.useAccount(uid)
        defer { try? session.discard() }
        session.textLimits = ScreenQATextLimits(commentMaximumUTF8Bytes: 12, notesMaximumUTF8Bytes: 6)
        try session.stage(try syntheticCandidate())
        let over = "ééééééx" // 13 UTF-8 bytes, 7 characters
        #expect(throws: ScreenCommentSessionError.commentTooLong(bytes: 13, limit: 12)) {
            try session.savePendingDraft(message: over)
        }
        #expect(session.pendingDraft?.message == over)
        let relaunched = makeSession()
        relaunched.useAccount(uid)
        #expect(relaunched.pendingDraft?.message == over)
        try session.savePendingDraft(message: "éééééé") // exactly 12 bytes
        #expect(session.records.count == 1)

        session.updateNotes("€€€") // 9 bytes, 3 UTF-16 units: kept intact, not clipped
        #expect(session.notes == "€€€")
        var sent = 0
        await session.submit(currentUserID: uid, isAllowed: true) { _, _, _, _, _, _ in sent += 1 }
        #expect(sent == 0)
        #expect(session.uploadError == ScreenCommentSessionError.notesTooLong(bytes: 9, limit: 6).localizedDescription)
        session.updateNotes("€€") // exactly 6 bytes
        await session.submit(currentUserID: uid, isAllowed: true) { _, _, _, _, _, _ in sent += 1 }
        #expect(sent == 1)
    }

    @Test func scalarLimitRetainsOverflowAndSendsExactlyTheMaximum() async throws {
        let uid = "draft-scalar-limit-\(UUID().uuidString)"
        let candidate = try syntheticCandidate()
        let session = makeSession()
        session.useAccount(uid)
        defer { try? session.discard() }
        session.textLimits = ScreenQATextLimits(
            commentMaximumUTF8Bytes: 400_000, commentMaximumUnicodeScalars: 100_000)
        let overflow = String(repeating: "a", count: 100_001)
        try session.stage(candidate)
        #expect(session.textLimits.allowsSaveAttempt(overflow))
        #expect(throws: ScreenQACommentScalarLimitError(count: 100_001, limit: 100_000)) {
            try session.savePendingDraft(message: overflow)
        }
        #expect(session.records.isEmpty)
        let relaunched = makeSession()
        relaunched.useAccount(uid)
        relaunched.textLimits = session.textLimits
        #expect(relaunched.pendingDraft?.message == overflow)
        #expect(try Data(contentsOf: relaunched.pendingImageURL(candidate.id.uuidString, uid: uid)) == candidate.jpeg)

        let exact = String(repeating: "🧪", count: 100_000)
        try relaunched.savePendingDraft(message: exact)
        var sent: [String] = []
        await relaunched.submit(currentUserID: uid, isAllowed: true) { record, photo, _, _, _, _ in
            #expect(photo == candidate.jpeg)
            sent.append(record.message)
        }
        #expect(sent == [exact])
        #expect(relaunched.records.isEmpty)
    }

    @Test func oversizedLegacySavedCommentRemainsEditableAfterSendPreflight() async throws {
        let uid = "draft-legacy-scalars-\(UUID().uuidString)"
        let candidate = try syntheticCandidate()
        let legacy = makeSession()
        legacy.useAccount(uid)
        defer { try? legacy.discard() }
        let overflow = String(repeating: "e" + String(repeating: "\u{0301}", count: 25), count: 4_000)
        #expect(overflow.count == 4_000)
        #expect(overflow.unicodeScalars.count == 104_000)
        try legacy.stage(candidate)
        try legacy.savePendingDraft(message: overflow)

        let upgraded = makeSession()
        upgraded.useAccount(uid)
        upgraded.textLimits = ScreenQATextLimits(
            commentMaximumUTF8Bytes: 400_000, commentMaximumUnicodeScalars: 100_000)
        var sent: [String] = []
        await upgraded.submit(currentUserID: uid, isAllowed: true) { record, _, _, _, _, _ in
            sent.append(record.message)
        }
        #expect(sent.isEmpty)
        #expect(upgraded.uploadError == ScreenQACommentScalarLimitError(count: 104_000, limit: 100_000).localizedDescription)
        let record = try #require(upgraded.records.first)
        #expect(record.sendStarted != true)
        #expect(upgraded.canEdit(record))
        try upgraded.stageEdit(of: record.id)
        #expect(upgraded.pendingDraft?.message == overflow)

        // Composing the first accent per grapheme saves 4,000 scalars without changing the words.
        let exact = String(repeating: "é" + String(repeating: "\u{0301}", count: 24), count: 4_000)
        #expect(exact == overflow)
        #expect(exact.unicodeScalars.count == 100_000)
        #expect(!exact.utf8.elementsEqual(overflow.utf8))
        try upgraded.updatePendingMessage(exact)
        try upgraded.dropPendingDraftIfUnchanged()

        let relaunched = makeSession()
        relaunched.useAccount(uid)
        relaunched.textLimits = upgraded.textLimits
        let pending = try #require(relaunched.pendingDraft)
        #expect(pending.message.utf8.elementsEqual(exact.utf8))
        try relaunched.savePendingDraft(message: pending.message)
        await relaunched.submit(currentUserID: uid, isAllowed: true) { record, photo, _, _, _, _ in
            #expect(record.id == candidate.id.uuidString)
            #expect(photo == candidate.jpeg)
            sent.append(record.message)
        }
        #expect(sent.count == 1)
        #expect(try #require(sent.first).utf8.elementsEqual(exact.utf8))
    }

    @Test func defaultLimitsAreUnchanged() {
        let limits = ScreenQATextLimits()
        #expect(limits.allowsSaveAttempt(String(repeating: "a", count: 5_000)))
        #expect(!limits.allowsSaveAttempt(String(repeating: "a", count: 5_001)))
        let session = makeSession()
        session.useAccount("draft-default-\(UUID().uuidString)")
        defer { try? session.discard() }
        session.updateNotes(String(repeating: "n", count: 2_001))
        #expect(session.notes.utf16.count == 2_000)
    }

    @Test func recoveredEditorRendersTheOriginalScreenshotAndUnsavedText() throws {
        let uid = "draft-render-\(UUID().uuidString)"
        let session = makeSession()
        session.useAccount(uid)
        defer { try? session.discard() }
        let candidate = try syntheticCandidate(color: .systemOrange)
        try session.stage(candidate)
        try session.updatePendingMessage("Synthetic unsaved text recovered after relaunch")
        let relaunched = makeSession()
        relaunched.useAccount(uid)
        let draft = try #require(relaunched.pendingDraft)
        for style in [UIUserInterfaceStyle.light, .dark] {
            let editor = ScreenCommentEditor(
                theme: .standard, dictation: nil, image: relaunched.pendingImage(), metadata: draft.metadata, number: 1,
                draft: .constant(draft.message), recovered: true, onDiscard: {}
            ) { _ in }
            let image = renderWindow(UIHostingController(rootView: editor), style: style)
            let name = style == .dark ? "dark" : "light"
            Attachment.record(try #require(image.pngData()), named: "ScreenQA-recovered-draft-\(name).png")
            // The navigation title band (between Cancel and Save) must read against its own bar.
            let band = try titleBandLuminance(image)
            let ratio = (band.max + 0.05) / (band.min + 0.05)
            #expect(ratio >= 4.5, "\(name) title contrast \(ratio)")
        }
    }

    @Test func controllerReopensTheStoredPinAndDismissalKeepsOnlyWorthwhileDrafts() throws {
        let uid = "draft-controller-\(UUID().uuidString)"
        let session = makeSession()
        session.useAccount(uid)
        defer { try? session.discard() }
        let controller = ScreenQAController(session: session)
        let candidate = try syntheticCandidate()
        try session.stage(candidate)
        // A second pin is refused while one is pending: the single pending scope.
        #expect(throws: ScreenCommentSessionError.draftUnavailable) { try session.stage(try syntheticCandidate()) }
        try session.updatePendingMessage("Keep me")
        controller.editorDismissed()
        #expect(session.pendingDraft?.message == "Keep me")

        let relaunched = makeSession()
        relaunched.useAccount(uid)
        let reopened = ScreenQAController(session: relaunched)
        #expect(reopened.resumePendingDraft())
        #expect(reopened.candidate?.id == candidate.id)
        #expect(reopened.recoveredDraftID == candidate.id.uuidString)
        #expect(reopened.candidate?.metadata.screenID == candidate.metadata.screenID)
        try relaunched.updatePendingMessage("   ")
        reopened.editorDismissed()
        // An image-only pin is work: it stays until an explicit Save or Discard.
        #expect(relaunched.pendingDraft?.id == candidate.id.uuidString)
        #expect(reopened.recoveredDraftID == nil)
        try relaunched.discardPendingDraft()
        #expect(relaunched.pendingDraft == nil)
    }
}

@MainActor
func renderWindow(_ controller: UIViewController, style: UIUserInterfaceStyle) -> UIImage {
    let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 390, height: 844))
    window.overrideUserInterfaceStyle = style
    window.rootViewController = controller
    window.isHidden = false
    defer { window.isHidden = true }
    window.layoutIfNeeded()
    RunLoop.main.run(until: Date().addingTimeInterval(0.3))
    window.layoutIfNeeded()
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    return UIGraphicsImageRenderer(bounds: window.bounds, format: format).image { context in
        window.layer.render(in: context.cgContext)
    }
}

/// Min and max relative luminance across the inline title band of a rendered sheet.
private func titleBandLuminance(_ image: UIImage) throws -> (min: CGFloat, max: CGFloat) {
    let cg = try #require(image.cgImage)
    let navigationBar = CGRect(x: 120, y: 0, width: 150, height: 96)
    let crop = try #require(cg.cropping(to: navigationBar))
    var pixels = [UInt8](repeating: 0, count: 4 * crop.width * crop.height)
    try pixels.withUnsafeMutableBytes { bytes in
        let context = try #require(
            CGContext(
                data: bytes.baseAddress, width: crop.width, height: crop.height, bitsPerComponent: 8,
                bytesPerRow: 4 * crop.width, space: CGColorSpaceCreateDeviceRGB(),
                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
        context.draw(crop, in: CGRect(x: 0, y: 0, width: crop.width, height: crop.height))
    }
    func linear(_ byte: UInt8) -> CGFloat {
        let value = CGFloat(byte) / 255
        return value <= 0.04045 ? value / 12.92 : pow((value + 0.055) / 1.055, 2.4)
    }
    let values = stride(from: 0, to: pixels.count, by: 4).map { i in
        0.2126 * linear(pixels[i]) + 0.7152 * linear(pixels[i + 1]) + 0.0722 * linear(pixels[i + 2])
    }
    return (values.min() ?? 0, values.max() ?? 0)
}
