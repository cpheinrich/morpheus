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

    @Test func bothControlPositionsFitAboveAPartiallyOverlappingDockedKeyboard() {
        let safeBounds = CGRect(x: 20, y: 60, width: 390, height: 720)
        let keyboard = CGRect(x: 200, y: 540, width: 280, height: 300)
        let upper = ScreenCommentControlLayout(
            in: safeBounds, keyboardFrame: keyboard, showsLive: true, isUpper: true)
        let lower = ScreenCommentControlLayout(
            in: safeBounds, keyboardFrame: keyboard, showsLive: true, isUpper: false)

        #expect(upper.toolbar == CGRect(x: 28, y: 130, width: 374, height: 100))
        #expect(lower.toolbar == CGRect(x: 28, y: 370, width: 374, height: 100))
        #expect(upper.launcher == CGRect(x: 310, y: 158, width: 92, height: 44))
        #expect(lower.launcher == CGRect(x: 310, y: 398, width: 92, height: 44))
        #expect(upper.wraps && lower.wraps)
    }

    @Test(arguments: [
        CGRect(x: 20, y: 780, width: 390, height: 300), // Below the safe area.
        CGRect(x: 410, y: 540, width: 280, height: 300), // Beside the window.
        CGRect(x: 100, y: 540, width: 280, height: 239), // Floating.
        CGRect(x: 20, y: 60, width: 390, height: 720), // No usable space above it.
    ])
    func framesStayAtTheirUsualPositionWithoutUsableDockedOcclusion(keyboard: CGRect) {
        let safeBounds = CGRect(x: 20, y: 60, width: 390, height: 720)
        let lower = ScreenCommentControlLayout(
            in: safeBounds, keyboardFrame: keyboard, showsLive: false, isUpper: false)

        #expect(lower.toolbar == CGRect(x: 28, y: 574, width: 374, height: 52))
        #expect(lower.launcher == CGRect(x: 310, y: 578, width: 92, height: 44))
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

    @Test(.enabled("Needs the test host's window scene for touch routing") {
        await ScreenQAHostLayoutTests.windowScene != nil
    })
    func movingControlsUncoversAHostButtonAndKeepsPlacementArmed() async throws {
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
        let screen = ProbeViewController()
        let navigation = UINavigationController(rootViewController: screen)
        navigation.modalPresentationStyle = .overFullScreen
        fixture.hosting.present(navigation, animated: false)
        await fixture.settle(window)
        let route = HostTouchRoute(window: window, scene: scene)
        let lowerLauncher = try route.root(ScreenCommentLauncherOverlay.self)
        #expect(!lowerLauncher.isUpper)
        let sheetBaseline = try #require(screen.probe.current)
        let hostBaseline = try #require(fixture.content.current)
        screen.probe.history = [sheetBaseline]
        fixture.content.history = [hostBaseline]
        let launcherWindow = try #require(route.overlay(for: ScreenCommentLauncherOverlay.self))
        let covered = window.convert(CGPoint(x: lowerLauncher.frame.midX, y: lowerLauncher.frame.midY), from: launcherWindow)
        screen.addCoveredButton(at: screen.probe.convert(covered, from: window))

        #expect(route.claims(covered))
        lowerLauncher.onMove()
        await fixture.settle(window)
        let upperLauncher = try route.root(ScreenCommentLauncherOverlay.self)
        #expect(upperLauncher.isUpper)
        #expect(route.claims(window.convert(
            CGPoint(x: upperLauncher.frame.midX, y: upperLauncher.frame.midY), from: launcherWindow)))
        #expect(screen.coveredTaps == 0)
        try route.tap(screen.covered, at: covered)
        #expect(screen.coveredTaps == 1)

        upperLauncher.onToggle()
        await fixture.settle(window)
        let armed = try route.root(ScreenCommentOverlay.self)
        #expect(armed.isUpper && armed.isPlacing)
        let save = route.center(of: screen.save)
        armed.onMove()
        await fixture.settle(window)
        let movedWhileArmed = try route.root(ScreenCommentOverlay.self)
        #expect(!movedWhileArmed.isUpper && movedWhileArmed.isPlacing)
        #expect(route.claims(save))

        movedWhileArmed.onCancelPlacement()
        await fixture.settle(window)
        #expect(route.claims(covered))
        #expect(!route.claims(save))
        let lowerToolbar = try route.root(ScreenCommentOverlay.self)
        lowerToolbar.onMove()
        await fixture.settle(window)
        let upperToolbar = try route.root(ScreenCommentOverlay.self)
        #expect(upperToolbar.isUpper && !upperToolbar.isPlacing)
        let header = try #require(route.overlay(for: ScreenCommentOverlay.self))
        #expect(route.claims(window.convert(
            CGPoint(x: upperToolbar.frame.midX, y: upperToolbar.frame.midY), from: header)))
        #expect(screen.coveredTaps == 1)
        try route.tap(screen.covered, at: covered)
        #expect(screen.coveredTaps == 2)
        #expect(fixture.controller.session.records.isEmpty)
        #expect(fixture.content.history == [hostBaseline])
        #expect(screen.probe.history == [sheetBaseline])
        #expect(window.isKeyWindow)

        upperToolbar.onExit()
        await fixture.settle(window)
        let restoredLauncher = try route.root(ScreenCommentLauncherOverlay.self)
        #expect(restoredLauncher.isUpper)
        restoredLauncher.onMove()
        await fixture.unmount(window)
    }
}

private struct HostTouchRoute {
    let window: UIWindow
    let scene: UIWindowScene

    var overlays: [ScreenCommentHeaderWindow] {
        scene.windows.compactMap { $0 as? ScreenCommentHeaderWindow }.filter { !$0.isHidden }
    }

    func overlay<Root: View>(for _: Root.Type) -> ScreenCommentHeaderWindow? {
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

    /// Probe the overlay and host windows at the same point before exercising the native action.
    func tap(_ button: UIButton, at point: CGPoint) throws {
        try #require(!claims(point))
        let hit = try #require(window.hitTest(point, with: nil))
        try #require(hit === button || hit.isDescendant(of: button))
        button.sendActions(for: .touchUpInside)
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
    let covered = UIButton(type: .system)
    private(set) var coveredTaps = 0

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

    func addCoveredButton(at center: CGPoint) {
        covered.frame = CGRect(x: center.x - 22, y: center.y - 22, width: 44, height: 44)
        covered.setTitle("Cell", for: .normal)
        covered.accessibilityIdentifier = "fixtureCoveredCell"
        covered.addAction(UIAction { [weak self] _ in self?.coveredTaps += 1 }, for: .touchUpInside)
        probe.addSubview(covered)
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
        @Published var mounted = true
    }

    struct Root: View {
        @ObservedObject var model: Model
        let controller: ScreenQAController
        let content: LayoutProbeView
        let legacy: LegacyLayoutValues

        var body: some View {
            if model.mounted {
                ScreenQAHost(
                    controller: controller,
                    configuration: ScreenQAConfiguration(
                        appName: "Fixture", accountID: "fixture", isAvailable: true, isForeground: true,
                        showsLauncher: model.showsLauncher, screenName: "Projects",
                        accessExplanation: "Unavailable", send: { _, _, _, _, _, _ in })
                ) {
                    LayoutProbe(view: content)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                        .background { LegacyLayoutReader(values: legacy) }
                }
            }
        }
    }

    let model = Model()
    let controller = ScreenQAController(session: makeSession(appName: "Fixture"))
    let content = LayoutProbeView()
    let legacy = LegacyLayoutValues()
    lazy var hosting = UIHostingController(
        rootView: Root(model: model, controller: controller, content: content, legacy: legacy))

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
