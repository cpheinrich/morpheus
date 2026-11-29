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

        var requestedNotesAccessory = false
        let configuration = ScreenQAConfiguration(
            appName: "Sample App", accountID: account, isAvailable: true, isForeground: true,
            showsLauncher: false, screenName: "Example", accessExplanation: "",
            send: { _, _, _, _, _, _ in },
            dictation: { _, _, _ in
                requestedNotesAccessory = true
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
        #expect(requestedNotesAccessory == showsBatchNotes)
        let filename = showsBatchNotes ? "ScreenQA-Review-with-notes.png" : "ScreenQA-Review-without-notes.png"
        Attachment.record(try #require(image.pngData()), named: filename)
    }
}
