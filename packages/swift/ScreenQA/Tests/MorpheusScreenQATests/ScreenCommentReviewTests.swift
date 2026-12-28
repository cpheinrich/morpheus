import SwiftUI
import Testing
import UIKit

@testable import MorpheusScreenQA

@MainActor
struct ScreenCommentReviewTests {
    @Test func hostsSeeBatchNotesByDefault() {
        let configuration = ScreenQAConfiguration(
            appName: "Sample App", accountID: nil, isAvailable: false, isForeground: true,
            showsLauncher: false, screenName: "Example", accessExplanation: "",
            send: { _, _, _, _, _, _ in })
        #expect(configuration.showsBatchNotes)
    }

    @Test(arguments: [true, false])
    func reviewOffersBatchNotesOnlyWhenEnabled(showsBatchNotes: Bool) throws {
        let account = "screen-qa-review-\(UUID().uuidString)"
        let session = makeSession()
        session.useAccount(account)
        defer { try? session.discard() }
        try addComments(1, to: session)

        session.updateNotes("Initial notes")
        var notesBinding: Binding<String>?
        var busyBinding: Binding<Bool>?
        let configuration = ScreenQAConfiguration(
            appName: "Sample App", accountID: account, isAvailable: true, isForeground: true,
            showsLauncher: false, screenName: "Example", accessExplanation: "",
            send: { _, _, _, _, _, _ in },
            dictation: { notes, busy, _ in
                notesBinding = notes
                busyBinding = busy
                return AnyView(EmptyView())
            },
            showsBatchNotes: showsBatchNotes)

        let controller = UIHostingController(
            rootView: ScreenCommentReview(configuration: configuration, session: session)
                .environment(\.colorScheme, .light))
        let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 390, height: 720))
        window.rootViewController = controller
        window.isHidden = false
        defer { window.isHidden = true }
        window.layoutIfNeeded()
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let image = UIGraphicsImageRenderer(bounds: window.bounds, format: format).image { context in
            controller.view.layer.render(in: context.cgContext)
        }
        if showsBatchNotes {
            let notes = try #require(notesBinding)
            let busy = try #require(busyBinding)
            #expect(notes.wrappedValue == "Initial notes")
            #expect(!busy.wrappedValue)
            busy.wrappedValue = true
            notes.wrappedValue = "Dictated notes"
            #expect(session.notes == "Dictated notes")
            #expect(busy.wrappedValue)
        } else {
            #expect(notesBinding == nil)
            #expect(busyBinding == nil)
        }
        let filename = showsBatchNotes ? "ScreenQA-Review-with-notes.png" : "ScreenQA-Review-without-notes.png"
        Attachment.record(try #require(image.pngData()), named: filename)
    }
}

extension ScreenCommentReviewTests {
    @Test func setupHelpExplainsIndependentHostRequirements() {
        let dictation = ScreenQASetupButton.Action.dictation.message
        let photos = ScreenQASetupButton.Action.photos.message
        #expect(dictation.contains("OpenAI API key"))
        #expect(dictation.contains("server"))
        #expect(photos.contains("sendWithPhotos"))
        #expect(photos.contains("OpenAI API key"))
    }

    @Test func editableNotesReserveSpaceForActionsWithoutHostServices() throws {
        func notes(editable: Bool) -> ScreenQAReviewNotes {
            ScreenQAReviewNotes(
                title: "Notes", prompt: "Add notes", accessibilityIdentifier: "notes", theme: .standard,
                draft: .constant("Synthetic notes"), isEditable: editable, dictation: nil, isDictating: .constant(false))
        }
        let size = CGSize(width: 390, height: 844)
        let enabled = UIHostingController(rootView: notes(editable: true))
        let disabled = UIHostingController(rootView: notes(editable: false))
        #expect(enabled.sizeThatFits(in: size).height >= disabled.sizeThatFits(in: size).height + 44)
        let image = renderWindow(enabled, style: .light)
        Attachment.record(try #require(image.pngData()), named: "ScreenQA-notes-setup.png")
    }
}
