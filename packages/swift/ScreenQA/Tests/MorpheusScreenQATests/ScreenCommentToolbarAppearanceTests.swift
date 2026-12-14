import Foundation
import SwiftUI
import Testing
import UIKit

@testable import MorpheusScreenQA

// Renders the toolbar with a synthetic session; no app or user data is involved.

private func renderedLuminance(in rect: CGRect, image: CGImage) throws -> [CGFloat] {
    let crop = try #require(image.cropping(to: rect))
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
    return stride(from: 0, to: pixels.count, by: 4).map { i in
        0.2126 * linear(pixels[i]) + 0.7152 * linear(pixels[i + 1]) + 0.0722 * linear(pixels[i + 2])
    }
}

@MainActor
@Suite struct ScreenCommentToolbarAppearanceTests {
    @Test(arguments: [ColorScheme.light, .dark])
    func pinPlacementTintsTheAppOnlyWhileArmed(scheme: ColorScheme) throws {
        let resting = try placementLuminance(isPlacing: false, scheme: scheme)
        let armed = try placementLuminance(isPlacing: true, scheme: scheme)

        #expect(abs(resting - 0.214) < 0.01)
        #expect(abs(armed - (scheme == .light ? 0.171 : 0.263)) < 0.02)
    }

    private func placementLuminance(isPlacing: Bool, scheme: ColorScheme) throws -> CGFloat {
        let configuration = ScreenQAConfiguration(
            appName: "Fixture", accountID: "fixture", isAvailable: true,
            isForeground: true, showsLauncher: false, screenName: "Log", send: { _, _, _, _, _, _ in })
        let overlay = ScreenCommentOverlay(
            configuration: configuration, session: makeSession(), frame: .zero,
            wraps: false, showsToolbar: false,
            showingExit: .constant(false), candidate: .constant(nil), showingReview: .constant(false),
            onSave: { _, _ in }, onEditorDismissed: {}, isPlacing: isPlacing,
            onKeepDrafts: {}, onDiscardDrafts: {}, onAdd: {}, onPlace: { _ in },
            onCancelPlacement: {}, onReview: {}, onSend: {}, onExit: {})
            .frame(width: 100, height: 100)
            .background(Color(white: 0.5))
            .environment(\.colorScheme, scheme)
        let image = try #require(ImageRenderer(content: overlay).cgImage)
        return try #require(renderedLuminance(in: CGRect(x: 50, y: 50, width: 1, height: 1), image: image).first)
    }

    @Test(arguments: [ColorScheme.light, .dark])
    func reviewAndExitKeepContrastWithALightHostAccent(scheme: ColorScheme) throws {
        var theme = ScreenQATheme.standard
        theme.primary = Color(white: 0.8)
        let toolbar = ScreenCommentToolbar(
            theme: theme, session: makeSession(), isPlacing: false,
            onAdd: {}, onCancelPlacement: {}, onReview: {}, onSend: {}, onExit: {}, wraps: false
        )
        .frame(width: 280, height: 46)
        .background(scheme == .light ? .white : .black)
        .environment(\.colorScheme, scheme)
        .tint(Color(white: 0.8))
        .environment(\.screenQAUsesNativeGlass, false)

        // Native Liquid Glass is composited in the host window. Check the rendered glyphs
        // separately so a light inherited tint cannot wash them out in the light appearance.
        let renderer = ImageRenderer(content: toolbar)
        renderer.scale = 2
        let image = try #require(renderer.uiImage)
        Attachment.record(try #require(image.pngData()), named: "ScreenCommentToolbar-\(scheme == .light ? "light" : "dark").png")

        let rendered = try #require(image.cgImage)
        let controls = [
            ("Review", CGRect(x: 45, y: 32, width: 85, height: 28)),
            ("Exit", CGRect(x: 376, y: 31, width: 58, height: 30)),
        ]
        for (label, region) in controls {
            let pixels = try renderedLuminance(in: region, image: rendered)
            let lightest = try #require(pixels.max())
            let darkest = try #require(pixels.min())
            #expect((lightest + 0.05) / (darkest + 0.05) >= 4.5, "\(label) is legible against its own surface")
        }
    }
}
