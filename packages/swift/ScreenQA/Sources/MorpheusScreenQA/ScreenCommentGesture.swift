import SwiftUI
import UIKit

/// Observes the app window and keeps QA controls above sheets. Only an editor inheriting text input borrows key status.
/// The controls draw in their own windows: the app window, its presentations and their safe areas
/// stay as the app laid them out.
struct ScreenCommentGesture: UIViewRepresentable {
    let configuration: ScreenQAConfiguration
    var live: ScreenQALiveSession? = nil
    var showsLive = false
    var onStartLive: () -> Void = {}
    let enabled: Bool
    let showsToolbar: Bool
    /// Keeps the overlay window, which hosts the editor, Review and exit prompt, while QA is active.
    let keepsOverlay: Bool
    let showsLauncher: Bool
    let launcherEnabled: Bool
    @Binding var showingExit: Bool
    @Binding var candidate: ScreenCommentCandidate?
    @Binding var showingReview: Bool
    let onSave: (ScreenCommentCandidate, String) throws -> Void
    var recoveredDraftID: String? = nil
    let onEditorDismissed: () -> Void
    let isPlacing: Bool
    @ObservedObject var session: ScreenCommentSession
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
        coordinator.updateWindows()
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
        weak var window: UIWindow?
        var toolbarWindow: ScreenCommentOverlayWindow?
        private var launcherWindow: ScreenCommentOverlayWindow?
        var configuration: ScreenCommentGesture?
        private var keyboardObservers: [NSObjectProtocol] = []
        private var keyboard: (frame: CGRect, screenBounds: CGRect)?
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
                        [weak self] notification in
                        MainActor.assumeIsolated {
                            self?.updateKeyboard(notification)
                        }
                    })
            }
            updateWindows()
        }

        private func updateKeyboard(_ notification: Notification) {
            guard let screen = window?.windowScene?.screen else { return }
            if let source = notification.object as? UIScreen, source !== screen { return }
            let frame = notification.name == UIResponder.keyboardWillHideNotification
                ? nil : notification.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect
            QADeviceDiagnostics.keyboardFrame = frame
            keyboard = frame.map { ($0, screen.coordinateSpace.bounds) }
            updateOverlay()
        }

        func detach() {
            if let window { window.removeGestureRecognizer(livePress) }
            if let live = configuration?.live, live.window === window { live.window = nil }
            restoreKeyboardWindow()
            toolbarWindow?.isHidden = true
            toolbarWindow = nil
            launcherWindow?.isHidden = true
            launcherWindow = nil
            keyboardObservers.forEach(NotificationCenter.default.removeObserver)
            keyboardObservers = []
            keyboard = nil
            QADeviceDiagnostics.keyboardFrame = nil
            window = nil
        }

        func updateWindows() {
            configuration?.live?.window = window
            updateLivePress()
            updateOverlay()
        }

        private func updateOverlay() {
            guard let configuration, let window, let scene = window.windowScene,
                configuration.showsLauncher || configuration.showsToolbar || configuration.keepsOverlay
            else {
                restoreKeyboardWindow()
                toolbarWindow?.isHidden = true
                let host = configuration?.configuration
                launcherWindow?.hideLauncher(
                    fading: host?.fadesLauncherOnHide == true && host?.showsLauncher == false
                        && host?.canComment == true && !UIAccessibility.isReduceMotionEnabled)
                return
            }
            let toolbar = makeToolbarWindow(in: scene)
            let layout = ScreenCommentControlLayout(
                in: toolbar.bounds, safeArea: window.safeAreaInsets,
                keyboardFrame: keyboardFrame(in: toolbar, on: scene.screen),
                showsLive: configuration.showsLive,
                alignsControlsToBottom: configuration.configuration.alignsControlsToBottom)
            let root = overlay(configuration: configuration, layout: layout)
            let showsModal =
                configuration.candidate != nil || configuration.showingReview || configuration.showingExit
            updateToolbarWindow(
                toolbar, root: root, touchFrame: layout.toolbarTouches,
                capturesAllTouches: root.isPlacing || showsModal)
            updateKeyboardWindow(toolbar, host: window, editing: configuration.candidate?.takesKeyboard == true)
            updateLauncher(
                frame: layout.launcher, touchFrame: layout.launcherTouches,
                scene: scene, configuration: configuration,
                visible: configuration.showsLauncher && !showsModal)
        }

        private weak var keyboardHost: UIWindow?

        private func updateKeyboardWindow(_ toolbar: UIWindow, host: UIWindow, editing: Bool) {
            guard editing else { restoreKeyboardWindow(); return }
            guard keyboardHost == nil, host.isKeyWindow else { return }
            keyboardHost = host
            toolbar.makeKey()
        }

        private func restoreKeyboardWindow() {
            let host = keyboardHost
            keyboardHost = nil
            guard let host, !host.isHidden, toolbarWindow?.isKeyWindow == true,
                host.windowScene === toolbarWindow?.windowScene else { return }
            host.makeKey()
        }

        private func keyboardFrame(in toolbar: UIWindow, on screen: UIScreen) -> CGRect? {
            let space = screen.coordinateSpace
            // A rotation can lay out the window before UIKit reports the keyboard's new frame.
            guard let keyboard, keyboard.screenBounds == space.bounds else { return nil }
            return toolbar.convert(keyboard.frame, from: space)
        }

        private func updateToolbarWindow(
            _ toolbar: ScreenCommentOverlayWindow, root: ScreenCommentOverlay, touchFrame: CGRect,
            capturesAllTouches: Bool
        ) {
            toolbar.controlsFrame = root.showsToolbar ? touchFrame : .null
            toolbar.capturesAllTouches = capturesAllTouches
            if let hosting = toolbar.rootViewController as? UIHostingController<ScreenCommentOverlay> {
                hosting.rootView = root
            } else {
                toolbar.rootViewController = UIHostingController(rootView: root)
                toolbar.rootViewController?.view.backgroundColor = .clear
            }
            toolbar.isHidden = false
        }

        private func makeToolbarWindow(in scene: UIWindowScene) -> ScreenCommentOverlayWindow {
            if let toolbarWindow { return toolbarWindow }
            let toolbar = ScreenCommentOverlayWindow(windowScene: scene)
            toolbar.windowLevel = .normal + 1
            toolbar.backgroundColor = .clear
            toolbar.geometryDidChange = { [weak self] in
                Task { @MainActor [weak self] in self?.updateOverlay() }
            }
            toolbarWindow = toolbar
            return toolbar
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
            frame: CGRect, touchFrame: CGRect, scene: UIWindowScene, configuration: ScreenCommentGesture,
            visible: Bool
        ) {
            guard visible else {
                launcherWindow?.hideLauncher(fading: false)
                return
            }
            let root = ScreenCommentLauncherOverlay(
                theme: configuration.configuration.theme,
                frame: frame,
                enabled: configuration.launcherEnabled,
                onToggle: configuration.onToggle)
            if launcherWindow == nil {
                let launcher = ScreenCommentOverlayWindow(windowScene: scene)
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
            launcherWindow?.controlsFrame = touchFrame
            launcherWindow?.showLauncher()
        }

        private func overlay(
            configuration: ScreenCommentGesture, layout: ScreenCommentControlLayout
        ) -> ScreenCommentOverlay {
            return ScreenCommentOverlay(
                configuration: configuration.configuration,
                live: configuration.showsLive ? configuration.live : nil,
                onStartLive: configuration.onStartLive,
                session: configuration.session,
                frame: layout.toolbar, wraps: layout.wraps,
                showsToolbar: configuration.showsToolbar,
                showingExit: configuration.$showingExit,
                candidate: configuration.$candidate, showingReview: configuration.$showingReview,
                onSave: configuration.onSave,
                recoveredDraftID: configuration.recoveredDraftID,
                onEditorDismissed: configuration.onEditorDismissed,
                isPlacing: configuration.enabled && configuration.isPlacing,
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
                let window, let toolbarWindow
            else { return }
            let point = toolbarWindow.convert(overlayPoint, to: window)
            guard window.bounds.contains(point) else { return }
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
            configuration.onPlace(point, window.hitTest(point, with: nil))
        }
    }
}

struct ScreenCommentControlLayout {
    let toolbar: CGRect
    let launcher: CGRect
    let toolbarTouches: CGRect
    let launcherTouches: CGRect
    let wraps: Bool

    init(
        in bounds: CGRect, safeArea: UIEdgeInsets, keyboardFrame: CGRect? = nil, showsLive: Bool,
        alignsControlsToBottom: Bool = false
    ) {
        let safeBounds = bounds.inset(by: safeArea)
        let keyboardTop = Self.dockedKeyboardTop(in: safeBounds, keyboardFrame: keyboardFrame)
        let width = max(0, min(showsLive ? 336 : 280, safeBounds.width - 16))
        wraps = ScreenCommentToolbar.wraps(width: width, showsLive: showsLive)
        let height = ScreenCommentToolbar.height(wraps: wraps)
        let size = ScreenCommentLauncher.size
        let hasBottomInset = safeArea.bottom >= 34
        // Keep the keyboard accessory row and, on very short insets, the host's tab row usable.
        // These positions affect only the overlay windows.
        let keyboardBottom = keyboardTop.map { $0 - 64 }
        let aboveNavigation = safeBounds.maxY - 76
        let launcherInInset = (alignsControlsToBottom || hasBottomInset) && keyboardTop == nil
        let toolbarInInset = launcherInInset && (alignsControlsToBottom || !wraps)
        let launcherBottom = keyboardBottom ?? (launcherInInset ? bounds.maxY - 4 : aboveNavigation)
        let toolbarBottom = keyboardBottom ?? (toolbarInInset ? bounds.maxY - 4 : aboveNavigation)

        let launcherWidth = ScreenCommentLauncher.width
        launcher = CGRect(
            x: safeBounds.midX - launcherWidth / 2, y: max(safeBounds.minY, launcherBottom - size),
            width: launcherWidth, height: size)
        toolbar = CGRect(
            x: safeBounds.midX - width / 2, y: max(safeBounds.minY, toolbarBottom - height), width: width, height: height)

        // Trim only the transparent upper margin over nearby app controls. The painted portions
        // of the launcher and toolbar buttons are always tappable.
        let launcherMargin = (size - ScreenCommentLauncher.visualHeight) / 2
        let buttonHeight = showsLive ? ScreenQALiveControls.pillHeight : ScreenCommentToolbar.buttonDiameter
        let toolbarMargin = (height - buttonHeight) / 2
        launcherTouches = launcherInInset ? Self.trimmingTop(launcher, by: launcherMargin) : launcher
        toolbarTouches = toolbarInInset && !wraps ? Self.trimmingTop(toolbar, by: toolbarMargin) : toolbar
    }

    private static func trimmingTop(_ frame: CGRect, by margin: CGFloat) -> CGRect {
        CGRect(x: frame.minX, y: frame.minY + margin, width: frame.width, height: frame.height - margin)
    }

    private static func dockedKeyboardTop(in safeBounds: CGRect, keyboardFrame: CGRect?) -> CGFloat? {
        guard let keyboardFrame, keyboardFrame.maxY >= safeBounds.maxY else { return nil }
        let overlap = safeBounds.intersection(keyboardFrame)
        guard !overlap.isEmpty, overlap.minY > safeBounds.minY else { return nil }
        return overlap.minY
    }
}

final class ScreenCommentOverlayWindow: UIWindow {
    func hideLauncher(fading: Bool) {
        guard !isHidden else { return }
        guard fading else {
            isHidden = true
            return
        }
        // Repeated layout passes must not restart the fade or intercept a second tap.
        guard alpha != 0 else { return }
        isUserInteractionEnabled = false
        accessibilityElementsHidden = true
        UIView.animate(withDuration: 0.2, delay: 0, options: .curveEaseOut) {
            self.alpha = 0
        } completion: { finished in
            if finished && self.alpha == 0 { self.isHidden = true }
        }
    }

    func showLauncher() {
        alpha = 1
        isUserInteractionEnabled = true
        accessibilityElementsHidden = false
        isHidden = false
    }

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
