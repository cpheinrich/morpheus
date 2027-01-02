import Combine
import SwiftUI
import Testing
import UIKit

@testable import MorpheusScreenQA

/// QA controls draw in their own windows: the host's content and its presentations keep their
/// frames and safe areas while QA becomes available, opens, arms placement, captures and closes.
/// Serialized: the scene-backed cases share the test host's scene and its overlay windows.
@MainActor
@Suite(.serialized)
struct ScreenQAHostLayoutTests {
    static var windowScene: UIWindowScene? {
        UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
    }

    @Test func historyCannotUseAnotherForegroundWindow() {
        let controller = ScreenQAController(session: makeSession())
        #expect(controller.mountedWindow == nil)
        let detached = UIWindow(frame: CGRect(x: 0, y: 0, width: 200, height: 300))
        controller.live.window = detached
        #expect(controller.mountedWindow == nil)
    }

    @Test func launcherFadeReleasesTouchesAndSurvivesImmediateReveal() async throws {
        let launcher = ScreenCommentOverlayWindow(frame: CGRect(x: 0, y: 0, width: 390, height: 844))
        launcher.rootViewController = UIViewController()
        defer { launcher.isHidden = true }
        launcher.showLauncher()
        launcher.hideLauncher(fading: true)
        #expect(!launcher.isHidden)
        #expect(launcher.alpha == 0)
        #expect(!launcher.isUserInteractionEnabled)
        #expect(launcher.accessibilityElementsHidden)
        launcher.showLauncher()
        try await Task.sleep(for: .milliseconds(300))
        #expect(!launcher.isHidden)
        #expect(launcher.alpha == 1)
        #expect(launcher.isUserInteractionEnabled)
        #expect(!launcher.accessibilityElementsHidden)
        launcher.hideLauncher(fading: true)
        #expect(!launcher.isHidden)
        launcher.hideLauncher(fading: true)
        #expect(!launcher.isHidden)
        // UIKit completion may wait behind other suites on the simulator main actor.
        let deadline = ContinuousClock.now + .seconds(3)
        while !launcher.isHidden, ContinuousClock.now < deadline {
            try await Task.sleep(for: .milliseconds(20))
        }
        #expect(launcher.isHidden)
        launcher.showLauncher()
        launcher.hideLauncher(fading: false)
        #expect(launcher.isHidden)
    }

    @Test func compactControlsTaperTheTouchRegionAtTheirPaintedTopEdge() {
        let bounds = CGRect(x: 0, y: 0, width: 430, height: 814)
        let insets = UIEdgeInsets(top: 60, left: 20, bottom: 34, right: 20)
        let layout = ScreenCommentControlLayout(in: bounds, safeArea: insets, showsLive: true)

        #expect(!layout.wraps)
        #expect(layout.launcher == CGRect(x: 133, y: 766, width: 164, height: 44))
        #expect(layout.toolbar == CGRect(x: 47, y: 764, width: 336, height: 46))
        #expect(layout.launcherTouches == CGRect(x: 133, y: 782, width: 164, height: 28))
        #expect(layout.toolbarTouches == CGRect(x: 47, y: 773.5, width: 336, height: 36.5))
        #expect(layout.launcherTouches.contains(CGPoint(x: 135, y: 783)))
        #expect(!layout.launcherTouches.contains(CGPoint(x: 215, y: 781)))
    }

    @Test func dockedKeyboardMovesBothStatesUpAndKeepsWrappedControlsTouchable() {
        let bounds = CGRect(x: 0, y: 0, width: 340, height: 814)
        let insets = UIEdgeInsets(top: 60, left: 20, bottom: 34, right: 20)
        let keyboard = CGRect(x: 0, y: 540, width: 340, height: 300)
        let layout = ScreenCommentControlLayout(
            in: bounds, safeArea: insets, keyboardFrame: keyboard, showsLive: true)

        #expect(layout.wraps)
        #expect(layout.toolbar == CGRect(x: 28, y: 382, width: 284, height: 94))
        #expect(layout.launcher == CGRect(x: 88, y: 432, width: 164, height: 44))
        #expect(layout.toolbarTouches == layout.toolbar)
        #expect(layout.launcherTouches == layout.launcher)
    }

    @Test(arguments: [CGFloat(0), 19, 20, 33, 34])
    func hostsWithoutBottomNavigationUseTheBottomEdge(inset: CGFloat) {
        for width in [CGFloat(300), 375, 430] {
            let bounds = CGRect(x: 0, y: 0, width: width, height: 667)
            let safe = UIEdgeInsets(top: 20, left: 0, bottom: inset, right: 0)
            let layout = ScreenCommentControlLayout(
                in: bounds, safeArea: safe, showsLive: true, alignsControlsToBottom: true)
            #expect(layout.launcher.midX == bounds.midX)
            #expect(layout.launcher.maxY == bounds.maxY - 4)
            #expect(layout.toolbar.maxY == bounds.maxY - 4)
            if width == 300 {
                #expect(layout.wraps)
                #expect(layout.toolbarTouches == layout.toolbar)
            }
            #expect(layout.launcherTouches.contains(CGPoint(x: width / 2, y: layout.launcher.midY)))
            let keyboard = CGRect(x: 0, y: 400, width: width, height: 267)
            let typing = ScreenCommentControlLayout(
                in: bounds, safeArea: safe, keyboardFrame: keyboard, showsLive: true, alignsControlsToBottom: true)
            #expect(typing.toolbar.maxY == keyboard.minY - 64)
            #expect(typing.launcher.maxY == keyboard.minY - 64)
        }
    }

    @Test(arguments: [CGFloat(300), 375])
    func shortInsetActiveCapture(width: CGFloat) throws {
        let layout = ScreenCommentControlLayout(
            in: CGRect(x: 0, y: 0, width: width, height: 667),
            safeArea: .init(top: 20, left: 0, bottom: 19, right: 0),
            showsLive: true, alignsControlsToBottom: true)
        let toolbar = ScreenCommentToolbar(
            theme: .standard, session: makeSession(), isPlacing: false,
            onAdd: {}, onCancelPlacement: {}, onReview: {}, onSend: {}, onExit: {},
            live: ScreenQALiveSession(), wraps: layout.wraps)
            .frame(width: layout.toolbar.width, height: layout.toolbar.height)
            .position(x: layout.toolbar.midX, y: layout.toolbar.midY)
            .frame(width: width, height: 667)
            .environment(\.screenQAUsesNativeGlass, false)
            .environment(\.colorScheme, .light)
            .background(Color(white: 0.9))
        let image = try #require(ImageRenderer(content: toolbar).uiImage)
        Attachment.record(try #require(image.pngData()), named: "BottomActive\(Int(width)).png")
    }

    @Test func shortInsetLauncherCapture() throws {
        let bounds = CGRect(x: 0, y: 0, width: 375, height: 667)
        let layout = ScreenCommentControlLayout(
            in: bounds, safeArea: .init(top: 20, left: 0, bottom: 19, right: 0),
            showsLive: false, alignsControlsToBottom: true)
        let launcher = ScreenCommentLauncherOverlay(
            theme: .standard, frame: layout.launcher, enabled: true, onToggle: {})
            .frame(width: bounds.width, height: bounds.height)
            .environment(\.screenQAUsesNativeGlass, false)
            .environment(\.colorScheme, .light)
            .background(Color(white: 0.9))
        let image = try #require(ImageRenderer(content: launcher).uiImage)
        Attachment.record(try #require(image.pngData()), named: "BottomLauncher.png")
    }

    @Test func windowWithoutBottomInsetFloatsAboveNavigationWithFullTargets() {
        let layout = ScreenCommentControlLayout(
            in: CGRect(x: 0, y: 0, width: 320, height: 570), safeArea: .zero, showsLive: false)

        #expect(layout.toolbarTouches == CGRect(x: 20, y: 448, width: 280, height: 46))
        #expect(layout.launcherTouches == CGRect(x: 78, y: 450, width: 164, height: 44))
    }

    @Test func narrowWrappedToolbarClearsNavigationWhileLauncherStaysCentered() {
        let layout = ScreenCommentControlLayout(
            in: CGRect(x: 0, y: 0, width: 300, height: 814),
            safeArea: UIEdgeInsets(top: 60, left: 0, bottom: 34, right: 0), showsLive: true)

        #expect(layout.wraps)
        #expect(layout.toolbarTouches == CGRect(x: 8, y: 610, width: 284, height: 94))
        #expect(layout.launcher == CGRect(x: 68, y: 766, width: 164, height: 44))
    }

    @Test(arguments: [
        CGRect(x: 20, y: 780, width: 390, height: 300),  // Below the safe area.
        CGRect(x: 410, y: 540, width: 280, height: 300),  // Beside the window.
        CGRect(x: 100, y: 540, width: 280, height: 239),  // Floating.
        CGRect(x: 20, y: 60, width: 390, height: 720),  // No usable space above it.
    ])
    func bottomFallbackIgnoresKeyboardsThatDoNotOccludeTheBottom(keyboard: CGRect) {
        let bounds = CGRect(x: 0, y: 0, width: 430, height: 814)
        let insets = UIEdgeInsets(top: 60, left: 20, bottom: 34, right: 20)
        let layout = ScreenCommentControlLayout(
            in: bounds, safeArea: insets, keyboardFrame: keyboard, showsLive: false)

        #expect(layout.toolbar == CGRect(x: 75, y: 764, width: 280, height: 46))
        #expect(layout.launcher == CGRect(x: 133, y: 766, width: 164, height: 44))
    }

    @Test func onlyEligibleSignedInHostsRequestHidingTheHomeIndicator() async {
        let fixture = HostFixture()
        let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 390, height: 844))
        fixture.show(in: window)
        defer { window.isHidden = true }
        await fixture.settle(window)
        #expect(fixture.hosting.prefersHomeIndicatorAutoHidden)

        fixture.model.isAvailable = false
        await fixture.settle(window)
        #expect(!fixture.hosting.prefersHomeIndicatorAutoHidden)

        fixture.model.accountID = nil
        fixture.model.isAvailable = true
        await fixture.settle(window)
        #expect(!fixture.hosting.prefersHomeIndicatorAutoHidden)
        await fixture.unmount(window)
    }

    @Test func hostContentKeepsItsFrameAndSafeAreaAcrossQAStates() async throws {
        let fixture = HostFixture()
        let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 390, height: 844))
        fixture.show(in: window)
        defer { window.isHidden = true }
        await fixture.settle(window)
        let baseline = try #require(fixture.content.current)
        #expect(!baseline.frame.isEmpty)
        fixture.content.history = [baseline]

        for (name, step) in fixture.steps {
            step()
            await fixture.settle(window)
            #expect(fixture.content.history == [baseline], "\(name)")
        }
        #expect(fixture.legacy.seen == [0])
        await fixture.unmount(window)
    }

    @Test(
        .enabled("Needs the test host's window scene for the QA overlay windows") {
            await ScreenQAHostLayoutTests.windowScene != nil
        },
        arguments: [UIModalPresentationStyle.pageSheet, .overFullScreen])
    func presentedScreenKeepsItsSafeAreaWhileOverlayRoutesOnlyItsOwnTouches(
        style: UIModalPresentationStyle
    ) async throws {
        let scene = try #require(Self.windowScene)
        let priorKey = scene.windows.first(where: \.isKeyWindow)
        let fixture = HostFixture()
        let window = UIWindow(windowScene: scene)
        fixture.show(in: window)
        window.makeKey()
        defer {
            window.isHidden = true
            priorKey?.makeKey()
        }
        await fixture.settle(window)

        let presented = ProbeViewController()
        let original = UIEdgeInsets(top: 3, left: 0, bottom: 0, right: 0)
        presented.additionalSafeAreaInsets = original
        let navigation = UINavigationController(rootViewController: presented)
        navigation.modalPresentationStyle = style
        if style == .pageSheet { navigation.sheetPresentationController?.detents = [.medium(), .large()] }
        await withCheckedContinuation { continuation in
            fixture.hosting.present(navigation, animated: false) { continuation.resume() }
        }
        await fixture.settle(window)
        let content = try #require(fixture.content.current)
        let sheet = try #require(presented.probe.current)
        fixture.content.history = [content]
        presented.probe.history = [sheet]
        let wasKey = window.isKeyWindow

        let center = CGPoint(x: window.bounds.midX, y: window.bounds.midY)
        let route = HostTouchRoute(window: window, scene: scene)
        let launcher = try #require(route.overlay(for: ScreenCommentLauncherOverlay.self))
        let launcherCenter = window.convert(CGPoint(x: launcher.controlsFrame.midX, y: launcher.controlsFrame.midY), from: launcher)
        let save = route.center(of: presented.save)
        #expect(route.claims(launcherCenter))
        #expect(!route.claims(center))
        // The window probe checks QA pass-through. Native sheet controls also run through the
        // simulator UI acceptance, which delivers taps through UIKit's presentation machinery.
        try #require(!route.claims(save))

        for (name, step) in fixture.steps {
            step()
            await fixture.settle(window)
            #expect(fixture.content.history == [content], "\(name)")
            #expect(presented.probe.history == [sheet], "\(name)")
            #expect(presented.additionalSafeAreaInsets == original, "\(name)")
            // Only armed placement takes ordinary touches; elsewhere they reach the app.
            #expect(route.claims(center) == fixture.controller.placing, "\(name)")
            #expect(route.claims(save) == fixture.controller.placing, "\(name)")
            #expect(window.isKeyWindow == wasKey, "\(name)")
        }

        try #require(!route.claims(route.center(of: presented.done)))
        await withCheckedContinuation { continuation in
            navigation.dismiss(animated: false) { continuation.resume() }
        }
        await fixture.settle(window)
        #expect(fixture.hosting.presentedViewController == nil)
        await fixture.unmount(window)
        #expect(route.overlays.isEmpty)
        #expect(presented.additionalSafeAreaInsets == original)
    }

    @Test(.enabled("Needs the test host's window scene for keyboard routing") {
        await ScreenQAHostLayoutTests.windowScene != nil
    }, arguments: [true, false])
    func pinTakesTextInputOnlyFromFocusedHostField(typing: Bool) async throws {
        let scene = try #require(Self.windowScene)
        let priorKey = scene.windows.first(where: \.isKeyWindow)
        let fixture = HostFixture()
        let window = UIWindow(windowScene: scene)
        fixture.show(in: window)
        window.makeKey()
        defer {
            try? fixture.controller.session.discard()
            window.isHidden = true
            priorKey?.makeKey()
        }
        await fixture.settle(window)
        let field = UITextField(frame: CGRect(x: 20, y: 120, width: 240, height: 44))
        field.text = "sample"
        window.addSubview(field)
        if typing { try #require(field.becomeFirstResponder()) }
        fixture.controller.session.activate()
        fixture.controller.addPin(at: field.center, hitView: field)
        let route = HostTouchRoute(window: window, scene: scene)
        func commentField(in view: UIView) -> UITextView? {
            if let editor = view as? UITextView { return editor }
            for child in view.subviews {
                if let editor = commentField(in: child) { return editor }
            }
            return nil
        }
        var editor: UITextView?
        for _ in 0..<40 {
            await fixture.settle(window)
            if let overlay = route.overlay(for: ScreenCommentOverlay.self) {
                editor = commentField(in: overlay)
                if let editor, editor.isFirstResponder == typing,
                    let sheet = overlay.rootViewController?.presentedViewController,
                    sheet.view.window != nil, sheet.transitionCoordinator == nil { break }
            }
        }
        #expect(!field.isFirstResponder)
        let message = try #require(editor)
        await fixture.settle(window)
        #expect(message.isFirstResponder == typing)
        #expect(fixture.controller.candidate?.takesKeyboard == typing)
        #expect(message.window?.isKeyWindow == typing)
        #expect(window.isKeyWindow != typing)
        #expect(field.text == "sample")
        fixture.controller.candidate = nil
        for _ in 0..<20 {
            await fixture.settle(window)
            if window.isKeyWindow && message.window == nil { break }
        }
        #expect(window.isKeyWindow)
        #expect(!message.isFirstResponder)
        await fixture.unmount(window)
    }

    @Test(.enabled("Needs the test host's window scene for touch routing") {
        await ScreenQAHostLayoutTests.windowScene != nil
    })
    func bottomOverlayLeavesTabGeometryStableThroughActivationCaptureAndExit() async throws {
        let scene = try #require(Self.windowScene)
        let priorKey = scene.windows.first(where: \.isKeyWindow)
        let fixture = HostFixture()
        fixture.model.showsTabs = true
        let window = UIWindow(windowScene: scene)
        fixture.show(in: window)
        window.makeKey()
        defer {
            window.isHidden = true
            priorKey?.makeKey()
        }
        await fixture.settle(window)

        let route = HostTouchRoute(window: window, scene: scene)
        let tabs = try #require(fixture.tabs.current?.frame)
        let idle = try route.root(ScreenCommentLauncherOverlay.self)
        #expect(idle.frame.midX == window.bounds.inset(by: window.safeAreaInsets).midX)
        #expect(idle.frame.midY > tabs.maxY)
        #expect(idle.frame.size == CGSize(width: 164, height: 44))
        let launcherWindow = try #require(route.overlay(for: ScreenCommentLauncherOverlay.self))
        let launcherPoint = window.convert(
            CGPoint(x: idle.frame.midX, y: idle.frame.midY), from: launcherWindow)
        let tabPoint = CGPoint(x: tabs.midX, y: tabs.midY)
        #expect(route.claims(launcherPoint))
        #expect(!route.claims(tabPoint))

        idle.onToggle()
        await fixture.settle(window)
        let armed = try route.root(ScreenCommentOverlay.self)
        #expect(armed.isPlacing)
        #expect(route.overlay(for: ScreenCommentLauncherOverlay.self) == nil)
        #expect(fixture.tabs.current?.frame == tabs)
        #expect(armed.frame.height == 46)
        #expect(armed.frame.maxY == idle.frame.maxY)
        #expect(route.claims(tabPoint))

        armed.onCancelPlacement()
        await fixture.settle(window)
        #expect(!route.claims(tabPoint))

        fixture.controller.capturing = true
        await fixture.settle(window)
        #expect(!route.claims(launcherPoint))
        #expect(fixture.tabs.current?.frame == tabs)
        fixture.controller.capturing = false
        await fixture.settle(window)
        #expect(route.claims(launcherPoint))

        armed.onExit()
        await fixture.settle(window)
        #expect(!fixture.controller.session.isActive)
        #expect(try route.root(ScreenCommentLauncherOverlay.self).frame == idle.frame)
        #expect(fixture.tabs.current?.frame == tabs)

        fixture.model.isAvailable = false
        await fixture.settle(window)
        #expect(fixture.tabs.current?.frame == tabs)
        #expect(route.overlays.isEmpty)
        await fixture.unmount(window)
    }

}

private struct HostTouchRoute {
    let window: UIWindow
    let scene: UIWindowScene

    var overlays: [ScreenCommentOverlayWindow] {
        scene.windows.compactMap { $0 as? ScreenCommentOverlayWindow }.filter { !$0.isHidden }
    }

    func overlay<Root: View>(for _: Root.Type) -> ScreenCommentOverlayWindow? {
        overlays.first { $0.rootViewController is UIHostingController<Root> }
    }

    func root<Root: View>(_ type: Root.Type) throws -> Root {
        try #require((overlay(for: type)?.rootViewController as? UIHostingController<Root>)?.rootView)
    }

    func claims(_ point: CGPoint) -> Bool {
        overlays.contains { $0.hitTest($0.convert(point, from: window), with: nil) != nil }
    }

    func center(of button: UIButton) -> CGPoint {
        button.convert(CGPoint(x: button.bounds.midX, y: button.bounds.midY), to: window)
    }
}

struct ProbedLayout: Equatable {
    var frame: CGRect
    var safeArea: UIEdgeInsets
}

/// Records every distinct window frame and safe area a view takes.
final class LayoutProbeView: UIView {
    var history: [ProbedLayout] = []

    var current: ProbedLayout? {
        window == nil ? nil : ProbedLayout(frame: convert(bounds, to: nil), safeArea: safeAreaInsets)
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        record()
    }

    override func safeAreaInsetsDidChange() {
        super.safeAreaInsetsDidChange()
        record()
    }

    private func record() {
        guard let current, history.last != current else { return }
        history.append(current)
    }
}

final class ProbeViewController: UIViewController {
    let probe = LayoutProbeView()
    let save = UIButton(type: .system)
    let done = UIButton(type: .system)

    override func loadView() {
        probe.backgroundColor = .white
        view = probe
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        save.setTitle("Save", for: .normal)
        save.accessibilityIdentifier = "fixtureSheetSave"
        navigationItem.rightBarButtonItem = UIBarButtonItem(customView: save)
        done.setTitle("Done", for: .normal)
        done.accessibilityIdentifier = "fixtureSheetDone"
        navigationItem.leftBarButtonItem = UIBarButtonItem(customView: done)
    }
}

private struct LayoutProbe: UIViewRepresentable {
    let view: LayoutProbeView
    func makeUIView(context: Context) -> LayoutProbeView { view }
    func updateUIView(_ view: LayoutProbeView, context: Context) {}
}

final class LegacyLayoutValues {
    var seen: Set<CGFloat> = []
}

/// Consumers still compile against these until they adopt the release that leaves layout alone.
@available(*, deprecated, message: "Reads the compatibility values that now stay 0.")
private struct LegacyLayoutReader: View {
    @Environment(\.screenQAActiveToolbarHeight) private var toolbarHeight
    @Environment(\.screenQAInactiveLauncherTrailingInset) private var launcherInset
    let values: LegacyLayoutValues

    var body: some View {
        let _ = values.seen.formUnion([toolbarHeight, launcherInset])
        Color.clear.screenQAReserveLauncherRow()
    }
}

@MainActor
private final class HostFixture {
    final class Model: ObservableObject {
        @Published var showsLauncher = true
        @Published var showsTabs = false
        @Published var accountID: String? = "fixture"
        @Published var isAvailable = true
        @Published var mounted = true
    }

    struct Root: View {
        @ObservedObject var model: Model
        let controller: ScreenQAController
        let content: LayoutProbeView
        let tabs: LayoutProbeView
        let legacy: LegacyLayoutValues

        var body: some View {
            if model.mounted {
                ScreenQAHost(
                    controller: controller,
                    configuration: ScreenQAConfiguration(
                        appName: "Fixture", accountID: model.accountID, isAvailable: model.isAvailable, isForeground: true,
                        showsLauncher: model.showsLauncher, screenName: "Projects",
                        accessExplanation: "Unavailable", send: { _, _, _, _, _, _ in })
                ) {
                    LayoutProbe(view: content)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                        .background { LegacyLayoutReader(values: legacy) }
                        .safeAreaInset(edge: .bottom, spacing: 0) {
                            if model.showsTabs {
                                LayoutProbe(view: tabs)
                                    .frame(height: 58)
                                    .screenQABottomNavigation()
                                    .padding(.horizontal, 18)
                            }
                        }
                }
            }
        }
    }

    let model = Model()
    let controller = ScreenQAController(session: makeSession(appName: "Fixture"))
    let content = LayoutProbeView()
    let tabs = LayoutProbeView()
    let legacy = LegacyLayoutValues()
    lazy var hosting = UIHostingController(
        rootView: Root(model: model, controller: controller, content: content, tabs: tabs, legacy: legacy))

    /// Launcher idle, then each QA transition the host used to answer by moving its content.
    var steps: [(String, () -> Void)] {
        let session = controller.session
        return [
            ("comment active", { session.useAccount("fixture"); session.activate() }),
            ("placement armed", { self.controller.placing = true }),
            ("capture hides chrome", { self.controller.placing = false; self.controller.capturing = true }),
            ("capture restores chrome", { self.controller.capturing = false }),
            ("exit", { session.close() }),
            ("launcher hidden", { self.model.showsLauncher = false }),
            ("launcher shown", { self.model.showsLauncher = true }),
        ]
    }

    func show(in window: UIWindow) {
        window.rootViewController = hosting
        window.isHidden = false
    }

    func settle(_ window: UIWindow) async {
        for _ in 0..<5 {
            try? await Task.sleep(for: .milliseconds(20))
            window.layoutIfNeeded()
        }
    }

    /// Removes the host so its scene teardown hides the QA windows.
    func unmount(_ window: UIWindow) async {
        model.mounted = false
        await settle(window)
    }
}
