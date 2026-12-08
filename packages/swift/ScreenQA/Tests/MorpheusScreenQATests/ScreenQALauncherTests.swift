import SwiftUI
import Testing
import UIKit

@testable import MorpheusScreenQA

@MainActor
@Suite struct ScreenQALauncherTests {
    @Test func frameUsesTheSelectedPhysicalSafeArea() {
        let bounds = CGRect(x: 12, y: 20, width: 460, height: 300)
        let safeArea = UIEdgeInsets(top: 28, left: 62, bottom: 16, right: 21)
        #expect(
            ScreenCommentLauncher.frame(in: bounds, safeArea: safeArea, edge: .leading)
                == CGRect(x: 109, y: 48, width: 44, height: 44))
        #expect(
            ScreenCommentLauncher.frame(in: bounds, safeArea: safeArea, edge: .trailing)
                == CGRect(x: 372, y: 48, width: 44, height: 44))
    }

    @Test(arguments: [LayoutDirection.leftToRight, .rightToLeft])
    func reservationsFollowTheHostDirection(direction: LayoutDirection) throws {
        let rtl = direction == .rightToLeft
        let defaultConfiguration = configuration()
        #expect(defaultConfiguration.inactiveLauncherEdge == nil)
        try checkLayout(defaultConfiguration, direction, leading: rtl ? 79 : 0, trailing: rtl ? 0 : 79, height: 65)
        try checkLayout(configuration(edge: .trailing), direction, leading: 0, trailing: 79, height: 65)
        try checkLayout(configuration(edge: .leading), direction, leading: 79, trailing: 0, height: 65)
        try checkLayout(
            configuration(edge: .leading), direction, leading: 79, trailing: 0, height: 20, reserveRow: false)
        try checkLayout(configuration(edge: .leading), direction, leading: 79, trailing: 0, height: 65, capturing: true)
        try checkLayout(
            configuration(edge: .leading, showsLauncher: false), direction, leading: 0, trailing: 0, height: 20)
    }

    @Test(arguments: [LayoutDirection.leftToRight, .rightToLeft])
    func launcherDrawsAndReceivesTouchesOnTheSameEdge(direction: LayoutDirection) throws {
        let rtl = direction == .rightToLeft
        try checkLauncher(edge: nil, direction: direction, x: 288, screenshot: rtl ? nil : "launcher-default.png")
        try checkLauncher(edge: .trailing, direction: direction, x: rtl ? 47 : 288)
        try checkLauncher(
            edge: .leading, direction: direction, x: rtl ? 288 : 47,
            screenshot: rtl ? "launcher-leading-rtl.png" : "launcher-leading.png")
    }

    private func configuration(edge: HorizontalEdge? = nil, showsLauncher: Bool = true) -> ScreenQAConfiguration {
        var configuration = ScreenQAConfiguration(
            appName: "Sample App", accountID: nil, isAvailable: false, isForeground: true,
            showsLauncher: showsLauncher, screenName: "Example", accessExplanation: "QA access required",
            send: { _, _, _, _, _, _ in })
        if let edge { configuration.inactiveLauncherEdge = edge }
        return configuration
    }

    private struct InsetProbe: View {
        @Environment(\.screenQAInactiveLauncherLeadingInset) private var leading
        @Environment(\.screenQAInactiveLauncherTrailingInset) private var trailing
        let report: (CGFloat, CGFloat) -> Void

        var body: some View {
            report(leading, trailing)
            return Color.white.frame(width: 390, height: 20)
        }
    }

    private func checkLayout(
        _ configuration: ScreenQAConfiguration, _ direction: LayoutDirection, leading: CGFloat, trailing: CGFloat,
        height: CGFloat, reserveRow: Bool = true, capturing: Bool = false
    ) throws {
        let controller = ScreenQAController(session: makeSession())
        controller.capturing = capturing
        var insets: [CGFloat] = []
        let host = ScreenQAHost(controller: controller, configuration: configuration) {
            InsetProbe { insets = [$0, $1] }.screenQAReserveLauncherRow(when: reserveRow)
        }
        .environment(\.layoutDirection, direction)
        let renderer = ImageRenderer(content: host)
        let image = try #require(renderer.uiImage)
        #expect(insets == [leading, trailing])
        #expect(image.size.height == height)
    }

    private func checkLauncher(
        edge: HorizontalEdge?, direction: LayoutDirection, x: CGFloat, screenshot: String? = nil
    ) throws {
        let bounds = CGRect(x: 0, y: 0, width: 390, height: 148)
        let frame = ScreenCommentLauncher.frame(
            in: bounds, safeArea: UIEdgeInsets(top: 38, left: 12, bottom: 0, right: 23),
            edge: edge, direction: direction)
        #expect(frame == CGRect(x: x, y: 38, width: 44, height: 44))
        let launcher = ScreenCommentHeaderWindow(frame: bounds)
        launcher.launcherFrame = frame
        launcher.isHidden = false
        defer { launcher.isHidden = true }

        var theme = ScreenQATheme.standard
        theme.primary = .black
        theme.colorScheme = .light
        let root = ScreenCommentLauncherOverlay(theme: theme, frame: frame, enabled: true, onToggle: {})
            .frame(width: bounds.width, height: bounds.height)
            .overlay(alignment: .topTrailing) {
                Image(systemName: "line.3.horizontal.decrease.circle")
                    .font(.title2)
                    .frame(width: 44, height: 44)
                    .padding(.top, 38)
                    .padding(.trailing, 8)
            }
            .background(.white)
            .environment(\.layoutDirection, direction)
        let hosting = UIHostingController(rootView: root)
        launcher.rootViewController = hosting
        launcher.layoutIfNeeded()
        let center = CGPoint(x: x + 22, y: 60)
        #expect(launcher.hitTest(center, with: nil) != nil)
        #expect(launcher.hitTest(CGPoint(x: x + 1, y: 60), with: nil) != nil)
        #expect(launcher.hitTest(CGPoint(x: x - 1, y: 60), with: nil) == nil)
        #expect(launcher.hitTest(CGPoint(x: bounds.width - center.x, y: 60), with: nil) == nil)

        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let image = UIGraphicsImageRenderer(bounds: bounds, format: format).image { context in
            hosting.view.layer.render(in: context.cgContext)
        }
        let pixels = try #require(image.cgImage)
        #expect(try hasDarkGlyph(in: pixels, around: center))
        #expect(try !hasDarkGlyph(in: pixels, around: CGPoint(x: bounds.width - center.x, y: 60)))
        if let screenshot {
            Attachment.record(try #require(image.pngData()), named: screenshot)
        }
    }

    private func hasDarkGlyph(in image: CGImage, around center: CGPoint) throws -> Bool {
        let rect = CGRect(x: center.x - 10, y: center.y - 10, width: 20, height: 20)
        let crop = try #require(image.cropping(to: rect))
        var pixels = [UInt8](repeating: 0, count: 20 * 20 * 4)
        try pixels.withUnsafeMutableBytes { bytes in
            let context = try #require(
                CGContext(
                    data: bytes.baseAddress, width: 20, height: 20, bitsPerComponent: 8,
                    bytesPerRow: 80, space: CGColorSpaceCreateDeviceRGB(),
                    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
            context.draw(crop, in: CGRect(origin: .zero, size: rect.size))
        }
        return stride(from: 0, to: pixels.count, by: 4).contains { offset in
            pixels[offset] < 100 && pixels[offset + 1] < 100 && pixels[offset + 2] < 100 && pixels[offset + 3] == 255
        }
    }
}
