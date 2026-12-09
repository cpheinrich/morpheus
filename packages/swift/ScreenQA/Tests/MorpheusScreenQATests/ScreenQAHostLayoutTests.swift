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
        let fixture = HostFixture()
        let window = UIWindow(windowScene: scene)
        fixture.show(in: window)
        defer { window.isHidden = true }
        await fixture.settle(window)

        let presented = ProbeViewController()
        let original = UIEdgeInsets(top: 3, left: 0, bottom: 0, right: 0)
        presented.additionalSafeAreaInsets = original
        presented.modalPresentationStyle = style
        fixture.hosting.present(presented, animated: false)
        await fixture.settle(window)
        let content = try #require(fixture.content.current)
        let sheet = try #require(presented.probe.current)
        fixture.content.history = [content]
        presented.probe.history = [sheet]

        let center = CGPoint(x: window.bounds.midX, y: window.bounds.midY)
        let launcher = ScreenCommentLauncher.frame(in: window.bounds, safeArea: window.safeAreaInsets)
        func overlays() -> [ScreenCommentHeaderWindow] {
            scene.windows.compactMap { $0 as? ScreenCommentHeaderWindow }.filter { !$0.isHidden }
        }
        func claims(_ point: CGPoint) -> Bool {
            overlays().contains { $0.point(inside: $0.convert(point, from: window), with: nil) }
        }
        #expect(claims(CGPoint(x: launcher.midX, y: launcher.midY)))
        #expect(!claims(center))

        for (name, step) in fixture.steps {
            step()
            await fixture.settle(window)
            #expect(fixture.content.history == [content], "\(name)")
            #expect(presented.probe.history == [sheet], "\(name)")
            #expect(presented.additionalSafeAreaInsets == original, "\(name)")
            // Only armed placement takes ordinary touches; elsewhere they reach the app.
            #expect(claims(center) == fixture.controller.placing, "\(name)")
        }

        presented.dismiss(animated: false)
        await fixture.unmount(window)
        #expect(overlays().isEmpty)
        #expect(presented.additionalSafeAreaInsets == original)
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

    override func loadView() {
        probe.backgroundColor = .white
        view = probe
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
