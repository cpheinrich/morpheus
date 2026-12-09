import SwiftUI
import UIKit

/// Observes the app window and keeps QA controls above sheets without taking key-window ownership.
/// The controls draw in their own windows: the app window, its presentations and their safe areas
/// stay as the app laid them out.
struct ScreenCommentGesture: UIViewRepresentable {
    let configuration: ScreenQAConfiguration
    var live: ScreenQALiveSession? = nil
    var showsLive = false
    var onStartLive: () -> Void = {}
    let enabled: Bool
    let showsHeader: Bool
    /// Keeps the overlay window, which hosts the editor, Review and exit prompt, while QA is active.
    let keepsOverlay: Bool
    let showsLauncher: Bool
    let launcherEnabled: Bool
    @Binding var showingExit: Bool
    @Binding var showingAccessExplanation: Bool
    @Binding var candidate: ScreenCommentCandidate?
    @Binding var showingReview: Bool
    let onSave: (ScreenCommentCandidate, String) throws -> Void
    let onEditorDismissed: () -> Void
    let isPlacing: Bool
    @ObservedObject var session: ScreenCommentSession
    let tab: String
    let onToggle: () -> Void
    let onKeepDrafts: () -> Void
    let onDiscardDrafts: () -> Void
    let onAdd: () -> Void
    let onPlace: (CGPoint, UIView?) -> Void
    let onCancelPlacement: () -> Void
    let onReview: () -> Void
    let onSend: () -> Void
    let onExit: () -> Void

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WindowProbeView {
        let view = WindowProbeView()
        view.isUserInteractionEnabled = false
        view.windowDidChange = { [weak coordinator = context.coordinator] window in
            coordinator?.attach(to: window)
        }
        return view
    }

    func updateUIView(_ view: WindowProbeView, context: Context) {
        let coordinator = context.coordinator
        coordinator.configuration = self
        coordinator.attach(to: view.window)
        coordinator.updateHeader()
    }

    static func dismantleUIView(_ view: WindowProbeView, coordinator: Coordinator) {
        view.windowDidChange = nil
        coordinator.detach()
    }

    final class WindowProbeView: UIView {
        var windowDidChange: ((UIWindow?) -> Void)?
        override func didMoveToWindow() {
            super.didMoveToWindow()
            windowDidChange?(window)
        }
    }

    @MainActor
    final class Coordinator: NSObject, UIGestureRecognizerDelegate {
        private static let upperPositions = NSMapTable<UIWindowScene, NSNumber>.weakToStrongObjects()
        weak var window: UIWindow?
        var headerWindow: ScreenCommentHeaderWindow?
        private var launcherWindow: ScreenCommentHeaderWindow?
        var configuration: ScreenCommentGesture?
        private var keyboardObservers: [NSObjectProtocol] = []
        private lazy var livePress: UILongPressGestureRecognizer = {
            let press = UILongPressGestureRecognizer(target: self, action: #selector(placeLivePin(_:)))
            press.minimumPressDuration = 0.55
            press.delaysTouchesEnded = false
            press.delegate = self
            return press
        }()

        func attach(to newWindow: UIWindow?) {
            // SwiftUI briefly removes the probe while replacing tab/navigation content.
            guard let newWindow, window !== newWindow else { return }
            detach()
            window = newWindow
            for name in [UIResponder.keyboardWillChangeFrameNotification, UIResponder.keyboardWillHideNotification] {
                keyboardObservers.append(
                    NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) {
                        notification in
                        let frame = notification.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect
                        MainActor.assumeIsolated {
                            QADeviceDiagnostics.keyboardFrame =
                                name == UIResponder.keyboardWillHideNotification ? nil : frame
                        }
                    })
            }
            updateHeader()
        }

        func detach() {
            if let window { window.removeGestureRecognizer(livePress) }
            if let live = configuration?.live, live.window === window { live.window = nil }
            headerWindow?.isHidden = true
            headerWindow = nil
            launcherWindow?.isHidden = true
            launcherWindow = nil
            keyboardObservers.forEach(NotificationCenter.default.removeObserver)
            keyboardObservers = []
            QADeviceDiagnostics.keyboardFrame = nil
            window = nil
        }

        func updateHeader() {
            configuration?.live?.window = window
            updateLivePress()
            updateOverlay()
        }

        private func updateOverlay() {
            guard let configuration, let window, let scene = window.windowScene,
                configuration.showsLauncher || configuration.showsHeader || configuration.keepsOverlay
            else {
                headerWindow?.isHidden = true
                launcherWindow?.isHidden = true
                return
            }
            let header = makeHeader(in: scene)
            let safeBounds = header.bounds.inset(by: header.safeAreaInsets)
            let isUpper = Self.upperPositions.object(forKey: scene)?.boolValue ?? false
            let layout = ScreenCommentControlLayout(in: safeBounds, showsLive: configuration.showsLive, isUpper: isUpper)
            let onMove: () -> Void = { [weak self, weak scene] in
                guard let self, let scene, self.window?.windowScene === scene else { return }
                Self.upperPositions.setObject(NSNumber(value: !isUpper), forKey: scene)
                self.updateOverlay()
            }
            let root = overlay(configuration: configuration, layout: layout, isUpper: isUpper, onMove: onMove)
            let showsModal = configuration.candidate != nil || configuration.showingReview
                || configuration.showingExit || configuration.showingAccessExplanation
            updateHeaderWindow(header, root: root, capturesAllTouches: root.isPlacing || showsModal)
            updateLauncher(
                frame: header.convert(layout.launcher, to: launcherWindow ?? header),
                scene: scene, configuration: configuration, isUpper: isUpper, onMove: onMove,
                visible: configuration.showsLauncher && !showsModal)
        }

        private func updateHeaderWindow(
            _ header: ScreenCommentHeaderWindow, root: ScreenCommentOverlay, capturesAllTouches: Bool
        ) {
            header.controlsFrame = root.showsHeader ? root.frame : .null
            header.capturesAllTouches = capturesAllTouches
            if let hosting = header.rootViewController as? UIHostingController<ScreenCommentOverlay> {
                hosting.rootView = root
            } else {
                header.rootViewController = UIHostingController(rootView: root)
                header.rootViewController?.view.backgroundColor = .clear
            }
            header.isHidden = false
        }

        private func makeHeader(in scene: UIWindowScene) -> ScreenCommentHeaderWindow {
            if let headerWindow { return headerWindow }
            let header = ScreenCommentHeaderWindow(windowScene: scene)
            header.windowLevel = .normal + 1
            header.backgroundColor = .clear
            header.geometryDidChange = { [weak self] in
                Task { @MainActor [weak self] in self?.updateOverlay() }
            }
            headerWindow = header
            return header
        }

        private func updateLivePress() {
            guard let window else { return }
            if configuration?.configuration.liveSession?.enablesPins == true {
                if livePress.view == nil { window.addGestureRecognizer(livePress) }
            } else if livePress.view != nil {
                window.removeGestureRecognizer(livePress)
            } else {
                return
            }
            Task { [weak live = configuration?.live] in live?.refreshPinUploads() }
        }

        func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
            guard let live = configuration?.live, let window, let hitView = touch.view else { return false }
            return live.canPlacePin(at: touch.location(in: window), in: window, hitView: hitView)
        }

        func gestureRecognizer(
            _ gestureRecognizer: UIGestureRecognizer, shouldBeRequiredToFailBy other: UIGestureRecognizer
        ) -> Bool {
            guard let window, let view = other.view, view !== window, view.isDescendant(of: window),
                !(view is UIScrollView), !(other is UIPanGestureRecognizer), !(other is UILongPressGestureRecognizer)
            else { return false }

            // SwiftUI routes button presses through its hosting view. Let those recognizers
            // wait for the pin to fail, while leaving selectable text and scrolling alone.
            let point = gestureRecognizer.location(in: window)
            let screenPoint = window.convert(point, to: window.screen.coordinateSpace)
            let element = window.accessibilityHitTest(screenPoint, event: nil) as? NSObject
            return element?.accessibilityTraits.contains(.button) == true
        }

        func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
            guard let live = configuration?.live, let window else { return false }
            let point = gestureRecognizer.location(in: window)
            guard let hitView = window.hitTest(point, with: nil) else { return false }
            return live.canPlacePin(at: point, in: window, hitView: hitView)
        }

        @objc private func placeLivePin(_ press: UILongPressGestureRecognizer) {
            guard press.state == .began, let live = configuration?.live, let window else { return }
            let point = press.location(in: window)
            guard let hitView = window.hitTest(point, with: nil),
                live.placePin(at: point, in: window, hitView: hitView) else { return }
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
        }

        private func updateLauncher(
            frame: CGRect, scene: UIWindowScene, configuration: ScreenCommentGesture, isUpper: Bool,
            onMove: @escaping () -> Void, visible: Bool
        ) {
            let root = ScreenCommentLauncherOverlay(
                theme: configuration.configuration.theme,
                frame: frame,
                enabled: configuration.launcherEnabled, isUpper: isUpper,
                onToggle: configuration.onToggle, onMove: onMove)
            if launcherWindow == nil {
                let launcher = ScreenCommentHeaderWindow(windowScene: scene)
                // Keep the tile above app presentations that can be annotated.
                launcher.windowLevel = .normal + 2
                launcher.backgroundColor = .clear
                launcher.rootViewController = UIHostingController(rootView: root)
                launcher.rootViewController?.view.backgroundColor = .clear
                launcherWindow = launcher
            } else {
                (launcherWindow?.rootViewController as? UIHostingController<ScreenCommentLauncherOverlay>)?
                    .rootView = root
            }
            launcherWindow?.controlsFrame = visible ? frame : .null
            launcherWindow?.isHidden = !visible
        }

        private func overlay(
            configuration: ScreenCommentGesture, layout: ScreenCommentControlLayout, isUpper: Bool,
            onMove: @escaping () -> Void
        ) -> ScreenCommentOverlay {
            return ScreenCommentOverlay(
                configuration: configuration.configuration,
                live: configuration.showsLive ? configuration.live : nil,
                onStartLive: configuration.onStartLive,
                session: configuration.session, tab: configuration.tab,
                frame: layout.toolbar, wraps: layout.wraps, isUpper: isUpper, onMove: onMove,
                showsHeader: configuration.showsHeader,
                showingExit: configuration.$showingExit,
                showingAccessExplanation: configuration.$showingAccessExplanation,
                candidate: configuration.$candidate, showingReview: configuration.$showingReview,
                onSave: configuration.onSave,
                onEditorDismissed: configuration.onEditorDismissed,
                isPlacing: configuration.enabled && configuration.isPlacing,
                onToggle: configuration.onToggle,
                onKeepDrafts: configuration.onKeepDrafts,
                onDiscardDrafts: configuration.onDiscardDrafts,
                onAdd: configuration.onAdd,
                onPlace: { [weak self] point in self?.place(at: point) },
                onCancelPlacement: configuration.onCancelPlacement,
                onReview: configuration.onReview,
                onSend: configuration.onSend,
                onExit: configuration.onExit)
        }

        private func place(at overlayPoint: CGPoint) {
            guard let configuration, configuration.enabled, configuration.isPlacing,
                let window, let headerWindow
            else { return }
            let point = headerWindow.convert(overlayPoint, to: window)
            guard window.bounds.contains(point) else { return }
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
            configuration.onPlace(point, window.hitTest(point, with: nil))
        }
    }
}

struct ScreenCommentControlLayout {
    let toolbar: CGRect
    let launcher: CGRect
    let wraps: Bool

    init(in safeBounds: CGRect, showsLive: Bool, isUpper: Bool) {
        let trailing = safeBounds.maxX - 8
        let width = max(0, min(420, safeBounds.width - 16))
        wraps = ScreenCommentToolbar.wraps(width: width, showsLive: showsLive)
        let height = ScreenCommentToolbar.height(wraps: wraps)
        // Prefer the quarter points. Clamp in short windows to fit the safe bounds and keep
        // the two positions disjoint whenever the safe height fits two toolbars.
        let distance = min(max(safeBounds.height / 4, height / 2), max(0, (safeBounds.height - height) / 2))
        let centerY = safeBounds.midY + (isUpper ? -distance : distance)
        toolbar = CGRect(x: trailing - width, y: centerY - height / 2, width: width, height: height)
        let launcherWidth = ScreenCommentLauncherOverlay.width
        let launcherHeight = ScreenCommentLauncher.size
        launcher = CGRect(
            x: trailing - launcherWidth, y: centerY - launcherHeight / 2,
            width: launcherWidth, height: launcherHeight)
    }
}

final class ScreenCommentHeaderWindow: UIWindow {
    var controlsFrame = CGRect.null
    var capturesAllTouches = false
    var geometryDidChange: (() -> Void)?
    private var lastSafeBounds = CGRect.null

    override func layoutSubviews() {
        super.layoutSubviews()
        reportGeometryChange()
    }

    override func safeAreaInsetsDidChange() {
        super.safeAreaInsetsDidChange()
        reportGeometryChange()
    }

    private func reportGeometryChange() {
        let safeBounds = bounds.inset(by: safeAreaInsets)
        guard safeBounds != lastSafeBounds else { return }
        lastSafeBounds = safeBounds
        geometryDidChange?()
    }

    override func point(inside point: CGPoint, with event: UIEvent?) -> Bool {
        (capturesAllTouches || controlsFrame.contains(point))
            && super.point(inside: point, with: event)
    }
}
