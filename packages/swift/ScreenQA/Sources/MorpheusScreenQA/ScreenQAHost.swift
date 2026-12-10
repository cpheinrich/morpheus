import Combine
import SwiftUI
import UIKit

private struct ScreenQAActiveToolbarHeightKey: EnvironmentKey {
    static let defaultValue: CGFloat = 0
}

private struct ScreenQAInactiveLauncherTrailingInsetKey: EnvironmentKey {
    static let defaultValue: CGFloat = 0
}

extension EnvironmentValues {
    fileprivate var screenQAHasLauncherSlot: Bool {
        get { self[ScreenQALauncherSlotKey.self] }
        set { self[ScreenQALauncherSlotKey.self] = newValue }
    }

    /// Screen QA no longer sets this, so it stays 0: the toolbar draws in its own window above the app.
    @available(
        *, deprecated, message: "Screen QA no longer reserves layout. Remove the reserved row; this stays 0."
    )
    public var screenQAActiveToolbarHeight: CGFloat {
        get { self[ScreenQAActiveToolbarHeightKey.self] }
        set { self[ScreenQAActiveToolbarHeightKey.self] = newValue }
    }

    /// Screen QA no longer sets this, so it stays 0: the launcher draws in its own window above the app.
    @available(
        *, deprecated, message: "Screen QA no longer reserves layout. Remove the reserved inset; this stays 0."
    )
    public var screenQAInactiveLauncherTrailingInset: CGFloat {
        get { self[ScreenQAInactiveLauncherTrailingInsetKey.self] }
        set { self[ScreenQAInactiveLauncherTrailingInsetKey.self] = newValue }
    }
}

private struct ScreenQALauncherSlotKey: EnvironmentKey {
    static let defaultValue = false
}

private struct ScreenQABottomNavigationKey: PreferenceKey {
    static let defaultValue: ScreenQABottomNavigationFrames? = nil

    static func reduce(value: inout ScreenQABottomNavigationFrames?, nextValue: () -> ScreenQABottomNavigationFrames?) {
        if let next = nextValue() { value = next }
    }
}

struct ScreenQABottomNavigationFrames: Equatable {
    let row: CGRect
    let launcher: CGRect
}

extension View {
    /// Apply to the bottom tab row inside a `ScreenQAHost`, before any full-width background.
    /// Eligible accounts get a leading launcher slot while the tabs use the remaining width.
    public func screenQABottomNavigation() -> some View {
        modifier(ScreenQABottomNavigation())
    }

    /// Compatibility for apps that previously reserved a separate launcher row.
    @available(*, deprecated, message: "Apply screenQABottomNavigation() to the app's bottom tab row.")
    public func screenQAReserveLauncherRow(when needed: Bool = true, background: Color = .clear) -> some View {
        self
    }
}

private struct ScreenQABottomNavigation: ViewModifier {
    @Environment(\.layoutDirection) private var layoutDirection
    @Environment(\.screenQAHasLauncherSlot) private var hasLauncherSlot

    func body(content: Content) -> some View {
        if hasLauncherSlot {
            HStack(spacing: 6) {
                Color.clear
                    .frame(width: ScreenCommentLauncher.size, height: ScreenCommentLauncher.size)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
                content
                    .frame(maxWidth: .infinity)
            }
            .background {
                GeometryReader { proxy in
                    let row = proxy.frame(in: .global)
                    let size = ScreenCommentLauncher.size
                    let x = layoutDirection == .leftToRight ? row.minX : row.maxX - size
                    Color.clear.preference(
                        key: ScreenQABottomNavigationKey.self,
                        value: ScreenQABottomNavigationFrames(
                            row: row, launcher: CGRect(x: x, y: row.midY - size / 2, width: size, height: size)))
                }
                .allowsHitTesting(false)
            }
        } else {
            content
        }
    }
}

/// The host app's colours for the QA chrome, editor and Review.
public struct ScreenQATheme {
    public var primary: Color
    public var onPrimary: Color
    public var danger: Color
    public var background: Color
    public var surface: Color
    public var secondaryText: Color
    /// The app's appearance override, applied to the QA windows so they match it.
    public var colorScheme: ColorScheme?

    public init(
        primary: Color, onPrimary: Color, danger: Color, background: Color, surface: Color, secondaryText: Color,
        colorScheme: ColorScheme? = nil
    ) {
        self.primary = primary
        self.onPrimary = onPrimary
        self.danger = danger
        self.background = background
        self.surface = surface
        self.secondaryText = secondaryText
        self.colorScheme = colorScheme
    }

    public static let standard = ScreenQATheme(
        primary: .accentColor, onPrimary: .white, danger: .red,
        background: Color(uiColor: .systemGroupedBackground),
        surface: Color(uiColor: .secondarySystemGroupedBackground), secondaryText: .secondary)
}

/// What the host's diagnostics adapter sees when a pin is placed, before the screenshot is taken.
public struct ScreenQAPinContext {
    public let id: UUID
    public let capturedAt: Date
    public let window: UIWindow
    public let metadata: ScreenCommentMetadata
    public let target: UIView?
    public let sessionID: String
    public let sessionStartedUptime: TimeInterval
}

/// An optional host action for a whole uploaded batch, offered in Review.
public struct ScreenQABatchHandoff {
    /// Whether the handoff can be offered to this account right now.
    public var isAvailable: Bool
    public var title: String
    public var detail: String
    public var optionTitle: String
    public var optionDetail: String
    public var accessibilityIdentifier: String
    public var optionAccessibilityIdentifier: String
    /// The alert after a send that also handed the batch off.
    public var completionMessage: String
    public var completionTitle: String
    /// The receipt and action when only the handoff needs to be retried.
    public var retryMessage: String
    public var retryTitle: String
    /// The largest JSON-encoded array of comment messages the handoff accepts.
    public var maximumMessageBytes: Int
    public var queue: ScreenCommentSession.HandoffQueue

    public init(
        isAvailable: Bool, title: String, detail: String, optionTitle: String, optionDetail: String,
        accessibilityIdentifier: String, optionAccessibilityIdentifier: String, completionMessage: String,
        maximumMessageBytes: Int, completionTitle: String = "Comments saved",
        retryMessage: String = "Comments saved. The next step still needs confirmation.",
        retryTitle: String = "Retry handoff", queue: @escaping ScreenCommentSession.HandoffQueue
    ) {
        self.isAvailable = isAvailable
        self.title = title
        self.detail = detail
        self.optionTitle = optionTitle
        self.optionDetail = optionDetail
        self.accessibilityIdentifier = accessibilityIdentifier
        self.optionAccessibilityIdentifier = optionAccessibilityIdentifier
        self.completionMessage = completionMessage
        self.completionTitle = completionTitle
        self.retryMessage = retryMessage
        self.retryTitle = retryTitle
        self.maximumMessageBytes = maximumMessageBytes
        self.queue = queue
    }
}

/// The host's typed adapters. Rebuilt on every render, so each value is the app's current state.
public struct ScreenQAConfiguration {
    /// A dictation accessory for the comment editor and review notes: the draft, a flag the
    /// accessory sets while it is busy, and a callback that ends editor focus when dictation starts.
    public typealias Dictation = (Binding<String>, Binding<Bool>, @escaping () -> Void) -> AnyView
    /// An opt-in editor accessory with a stable draft scope and protected artifact directory.
    /// When set, it replaces `dictation` in the pin editor; Review notes keep `dictation`.
    public typealias DraftAccessory = (ScreenQADraftAccessoryContext) -> AnyView

    /// The app's name in progress and error copy.
    public var appName: String
    public var theme: ScreenQATheme
    /// The signed-in account. Drafts belong to it and only it may send them.
    public var accountID: String?
    /// Whether this account may use QA mode at all, and send. Turning false closes QA mode.
    public var isAvailable: Bool
    /// Whether the app is in the foreground. Pins and automatic reviews need it.
    public var isForeground: Bool
    /// Whether to offer the launcher to an eligible account.
    public var showsLauncher: Bool
    /// The current screen or tab name that prefixes each pin's screen identity.
    public var screenName: String
    /// Kept for source compatibility with configurations that supplied access prompt text.
    public var accessExplanation: String
    /// The transport: stores one comment as a report, idempotently on its stable id.
    public var send: ScreenCommentSession.Sender
    /// Optional app diagnostics frozen at pin time.
    public var snapshot: ((ScreenQAPinContext) -> QASnapshot?)?
    /// Optional dictation in the editor.
    public var dictation: Dictation?
    /// Wraps the toolkit's sheets, for environment the host's own views need there.
    public var decorateSheet: (AnyView) -> AnyView
    /// Optional action for a whole uploaded batch.
    public var handoff: ScreenQABatchHandoff?
    /// Whether Review offers notes for a batch. Hide the field if the host does not store batch notes.
    public var showsBatchNotes: Bool
    /// Optional Live QA transport and capture policy for the active toolbar.
    public var liveSession: ScreenQALiveSessionConfiguration?
    /// Optional backend-aligned text limits; the default keeps the original limits.
    public var textLimits: ScreenQATextLimits
    /// Optional durable accessory for the pin editor. See `ScreenQADraftAccessoryContext`.
    public var draftAccessory: DraftAccessory?

    public init(
        appName: String, theme: ScreenQATheme = .standard, accountID: String?, isAvailable: Bool,
        isForeground: Bool, showsLauncher: Bool, screenName: String, accessExplanation: String = "",
        send: @escaping ScreenCommentSession.Sender, snapshot: ((ScreenQAPinContext) -> QASnapshot?)? = nil,
        dictation: Dictation? = nil, decorateSheet: @escaping (AnyView) -> AnyView = { $0 },
        handoff: ScreenQABatchHandoff? = nil, showsBatchNotes: Bool = true,
        liveSession: ScreenQALiveSessionConfiguration? = nil,
        textLimits: ScreenQATextLimits = ScreenQATextLimits(), draftAccessory: DraftAccessory? = nil
    ) {
        self.textLimits = textLimits
        self.draftAccessory = draftAccessory
        self.appName = appName
        self.theme = theme
        self.accountID = accountID
        self.isAvailable = isAvailable
        self.isForeground = isForeground
        self.showsLauncher = showsLauncher
        self.screenName = screenName
        self.accessExplanation = accessExplanation
        self.send = send
        self.snapshot = snapshot
        self.dictation = dictation
        self.decorateSheet = decorateSheet
        self.handoff = handoff
        self.showsBatchNotes = showsBatchNotes
        self.liveSession = liveSession
    }

    /// Whether a pin can be placed right now.
    public var canComment: Bool { isAvailable && accountID != nil && isForeground }

    /// Whether Review offers the handoff for this batch now.
    func canHandOff(_ session: ScreenCommentSession) -> Bool {
        guard let handoff, handoff.isAvailable else { return false }
        return session.supportsHandoffBatch(maximumMessageBytes: handoff.maximumMessageBytes)
    }

    /// Sends the batch. A configured handoff's queue always goes with it, so a handoff chosen
    /// earlier for this draft completes even while a new one could not be offered.
    func submit(_ session: ScreenCommentSession, handoff choice: Bool? = nil) async {
        await session.submit(
            currentUserID: accountID, isAllowed: isAvailable, handoff: choice,
            maximumHandoffMessageBytes: handoff?.maximumMessageBytes ?? .max, queue: handoff?.queue, send: send)
    }
}

/// QA mode's interaction state: placement, the editor and Review sheets, exit and access prompts.
@MainActor
public final class ScreenQAController: ObservableObject {
    public let session: ScreenCommentSession
    let live = ScreenQALiveSession()
    @Published public var placing = false
    @Published var candidate: ScreenCommentCandidate?
    @Published var showingReview = false
    @Published var capturing = false
    @Published var error: String?
    @Published var showingHint = false
    @Published var showingExit = false
    /// The pending pin the open editor recovered from storage, for its notice.
    @Published var recoveredDraftID: String?
    /// The latest configuration the host rendered, read again after the capture delay.
    var configuration: ScreenQAConfiguration?
    var liveSceneIsActive = false

    public init(session: ScreenCommentSession) {
        self.session = session
        var titles = ScreenCommentTargetResolver.defaultOwnTitles
        if let reviewer = session.reviewer { titles.insert(reviewer.conversationTitle) }
        ScreenCommentTargetResolver.ownTitles = titles
    }

    private var canComment: Bool { configuration?.canComment ?? false }

    func startLive() {
        guard let configuration, let accountID = configuration.accountID,
            let liveConfiguration = configuration.liveSession, let window = live.window, let scene = window.windowScene
        else { return }
        placing = false
        showingHint = false
        live.start(
            accountID: accountID, configuration: liveConfiguration,
            eligible: { [weak self, weak window, weak scene] in
                self?.ownsLiveSession(for: accountID, in: window, scene: scene) == true
            },
            isActive: { [weak self, weak scene] in
                self?.liveSceneIsActive == true && self?.configuration?.isForeground == true
                    && scene?.activationState == .foregroundActive
            },
            context: { [weak self, weak window] in self?.liveCaptureContext(in: window) },
            pinPolicy: { [weak self] name, size in
                guard let self, !self.isLiveCapturePaused,
                    let live = self.configuration?.liveSession, live.enablesPins else { return nil }
                return live.capture(name, size)
            },
            capture: { [weak window] context in
                guard let window else { return nil }
                return ScreenCommentCapture.liveScreen(in: window, policy: context.policy)
            })
    }

    private func ownsLiveSession(for accountID: String, in window: UIWindow?, scene: UIWindowScene?) -> Bool {
        guard let window, let scene, window.windowScene === scene, live.window === window,
            session.isActive, let configuration, configuration.isAvailable,
            configuration.accountID == accountID, configuration.liveSession?.isAvailable == true
        else { return false }
        return ScreenCommentCapture.appWindow(in: scene, includingInactive: true) === window
    }

    private func liveCaptureContext(in window: UIWindow?) -> ScreenQALiveSession.CaptureContext? {
        guard let configuration, let live = configuration.liveSession, let window,
            !isLiveCapturePaused else { return nil }
        let size = window.bounds.size
        let policy = live.capture(configuration.screenName, size)
        guard policy != .exclude else { return nil }
        return .init(screenName: configuration.screenName, size: size, policy: policy)
    }

    private var isLiveCapturePaused: Bool {
        placing || capturing || candidate != nil || showingReview || showingExit
    }

    /// Ends QA mode and every sheet, prompt and pin it had open.
    func close() {
        live.stop()
        session.close()
        showingExit = false
        placing = false
        candidate = nil
        showingReview = false
    }

    func toggle() {
        if session.isActive {
            requestExit()
        } else if canComment {
            begin()
        }
    }

    private func begin() {
        guard canComment, !session.isActive else { return }
        session.useAccount(configuration?.accountID)
        session.activate()
        if resumePendingDraft() { return }
        placing = true
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
    }

    func beginPlacement() {
        guard canComment, session.isActive, !placing, !session.isUploading else { return }
        if resumePendingDraft() { return }
        placing = true
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
    }

    /// Reopens the unsaved pin with its original screenshot. One pending pin at a time.
    @discardableResult
    func resumePendingDraft() -> Bool {
        guard candidate == nil, let draft = session.pendingDraft, let image = session.pendingImage(),
            let id = UUID(uuidString: draft.id)
        else { return false }
        let target = session.liveTargets[draft.id] ?? ScreenCommentLiveTarget(
            view: nil, pointInView: .zero, screenID: draft.metadata.screenID,
            screenPoint: CGPoint(
                x: draft.metadata.pinX * draft.metadata.screenWidth, y: draft.metadata.pinY * draft.metadata.screenHeight))
        recoveredDraftID = draft.id
        candidate = ScreenCommentCandidate(
            id: id, image: image, jpeg: Data(), metadata: draft.metadata, liveTarget: target,
            capturedAt: draft.capturedAt)
        return true
    }

    /// Clears an editor dismissed with nothing worth keeping; any text or pending accessory
    /// work stays as a resumable draft.
    func editorDismissed() {
        recoveredDraftID = nil
        do { try session.dropPendingDraftIfUnchanged() } catch { self.error = error.localizedDescription }
    }

    func showHint() {
        withAnimation(.easeOut(duration: 0.2)) { showingHint = true }
        Task {
            try? await Task.sleep(for: .seconds(2.5))
            withAnimation(.easeOut(duration: 0.2)) { showingHint = false }
        }
    }

    func requestExit() {
        placing = false
        showingHint = false
        guard !session.isUploading else {
            error = ScreenCommentSessionError.uploadInProgress(appName: session.appName).localizedDescription
            return
        }
        live.cancelAuthorization()
        if session.records.contains(where: { !$0.uploaded }) || session.pendingDraft != nil {
            showingExit = true
        } else {
            live.stop()
            session.close()
        }
    }

    /// Resolves the pin's target, freezes diagnostics at pin time, then (with the chrome hidden)
    /// captures the screen and opens the editor.
    public func addPin(at point: CGPoint, hitView: UIView?) {
        guard let configuration, configuration.canComment, session.isActive,
            let window = ScreenCommentCapture.appWindow
        else { return }
        let (metadata, liveTarget) = ScreenCommentTargetResolver.capture(
            in: window, point: point, hitView: hitView, tab: configuration.screenName)
        let captureID = UUID()
        let capturedAt = Date()
        let captureUserID = configuration.accountID
        let snapshot = configuration.snapshot?(
            ScreenQAPinContext(
                id: captureID, capturedAt: capturedAt, window: window, metadata: metadata, target: hitView,
                sessionID: session.sessionID, sessionStartedUptime: session.startedUptime))
        capturing = true
        Task {
            try? await Task.sleep(for: .milliseconds(80))
            defer { capturing = false }
            guard canComment, self.configuration?.accountID == captureUserID,
                let image = ScreenCommentCapture.currentScreen()
            else {
                error = "Could not capture this screen. Please try again."
                return
            }
            do {
                let captured = ScreenCommentCandidate(
                    id: captureID, image: image,
                    jpeg: try ScreenCommentCapture.jpeg(from: image),
                    metadata: metadata,
                    liveTarget: liveTarget, capturedAt: capturedAt,
                    snapshot: snapshot?.recordingScreenshot(at: Date())
                )
                // Durable before the editor opens: screenshot, pin metadata and (empty) text.
                try session.stage(captured)
                candidate = captured
            } catch { self.error = error.localizedDescription }
        }
    }
}

/// Hosts QA mode around the app's content: the launcher and toolbar windows above every sheet, the
/// editor and Review, and the account and availability lifecycle. The app's content and its
/// presentations keep their own layout and safe areas while QA opens, closes or captures.
public struct ScreenQAHost<Content: View>: View {
    @Environment(\.scenePhase) private var scenePhase
    @State private var bottomNavigation: ScreenQABottomNavigationFrames?
    @ObservedObject private var controller: ScreenQAController
    @ObservedObject private var session: ScreenCommentSession
    private let configuration: ScreenQAConfiguration
    private let content: Content

    public init(
        controller: ScreenQAController, configuration: ScreenQAConfiguration, @ViewBuilder content: () -> Content
    ) {
        self.controller = controller
        session = controller.session
        self.configuration = configuration
        self.content = content()
    }

    private var isCommenting: Bool { session.isActive && configuration.canComment }
    private var offersLauncher: Bool {
        configuration.showsLauncher && configuration.isAvailable && configuration.accountID != nil
    }
    private var liveOwner: String? {
        guard configuration.isAvailable, configuration.liveSession?.isAvailable == true
        else { return nil }
        return configuration.accountID
    }

    private var showsLive: Bool {
        session.isActive && configuration.isForeground && scenePhase == .active && liveOwner != nil
    }

    public var body: some View {
        controller.configuration = configuration
        session.textLimits = configuration.textLimits
        controller.liveSceneIsActive = scenePhase == .active
        return content
        .environment(\.screenQAHasLauncherSlot, offersLauncher)
        .onPreferenceChange(ScreenQABottomNavigationKey.self) { bottomNavigation = $0 }
        .background(gesture)
        .onAppear {
            session.useAccount(configuration.accountID)
            session.resumeAutomaticReviews(isAllowed: configuration.canComment)
        }
        .task(id: configuration.canComment) { session.resumeAutomaticReviews(isAllowed: configuration.canComment) }
        .onChange(of: configuration.canComment) { _, enabled in
            if enabled {
                session.resumeAutomaticReviews(isAllowed: true)
            } else {
                session.suspendAutomaticReviews()
            }
        }
        .onChange(of: configuration.accountID) { _, uid in
            // The previous account's editor closes; its draft stays in that account's storage.
            controller.candidate = nil
            session.useAccount(uid)
            session.resumeAutomaticReviews(isAllowed: configuration.canComment)
        }
        .onChange(of: configuration.isAvailable) { _, available in
            if !available { controller.close() }
        }
        .onChange(of: liveOwner) { old, _ in
            if old != nil { controller.live.stop() }
        }
        .onReceive(session.$isActive) { active in
            if !active { controller.live.stop() }
        }
        .onChange(of: showsLive) {
            controller.live.captureEligibilityChanged()
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .background { controller.live.stop() }
        }
        .onReceive(NotificationCenter.default.publisher(for: UIScene.willDeactivateNotification)) { event in
            handleLiveScene(event, as: .foregroundInactive)
        }
        .onReceive(NotificationCenter.default.publisher(for: UIScene.didActivateNotification)) { event in
            handleLiveScene(event, as: .foregroundActive)
        }
        .onReceive(NotificationCenter.default.publisher(for: UIScene.didEnterBackgroundNotification)) { event in
            handleLiveScene(event, as: .background)
        }
        .onReceive(NotificationCenter.default.publisher(for: UIScene.didDisconnectNotification)) { event in
            handleLiveScene(event, as: .unattached)
        }
        .onDisappear { controller.live.stop() }
        .alert(
            "Screen comments",
            isPresented: Binding(
                get: { controller.error != nil },
                set: { if !$0 { controller.error = nil } }
            )
        ) {
            Button("OK") { controller.error = nil }
        } message: {
            Text(controller.error ?? "Please try again.")
        }
        .alert(completionTitle, isPresented: $session.didComplete) {
            if let reference = session.completedBatchReference {
                Button("Copy Batch ID") {
                    guard session.completedBatchReference == reference else { return }
                    UIPasteboard.general.string = reference
                }
            }
            Button("Done") {}
        } message: {
            Text(completionMessage)
        }
    }

    private func handleLiveScene(_ event: Notification, as state: UIScene.ActivationState) {
        guard let scene = event.object as? UIScene, controller.live.window?.windowScene === scene else { return }
        controller.live.sceneActivationChanged(state)
    }

    private var completionTitle: String {
        session.didQueueHandoff ? configuration.handoff?.completionTitle ?? "Comments saved" : "Comments saved"
    }

    private var completionMessage: String {
        let uploaded = "All screen comments and screenshots were uploaded."
        let message = session.didQueueHandoff ? configuration.handoff?.completionMessage ?? uploaded : uploaded
        guard let reference = session.completedBatchReference else { return message }
        return "\(message)\n\nBatch ID: \(reference)"
    }

    private var gesture: some View {
        let canComment = configuration.canComment
        let editing = controller.candidate != nil || controller.showingReview
        return ScreenCommentGesture(
            configuration: configuration,
            live: controller.live,
            showsLive: showsLive,
            onStartLive: controller.startLive,
            enabled: canComment && !editing && !controller.showingExit,
            showsToolbar: canComment && session.isActive && !controller.capturing && !editing
                && !controller.showingExit,
            // Keeps the editor, Review and exit prompt's window while capture hides the chrome.
            keepsOverlay: isCommenting,
            showsLauncher: offersLauncher && !controller.capturing,
            launcherEnabled: canComment && !session.isUploading,
            bottomNavigation: bottomNavigation,
            showsHint: controller.showingHint,
            showingExit: $controller.showingExit,
            candidate: $controller.candidate,
            showingReview: $controller.showingReview,
            onSave: { [session] candidate, message in
                if session.pendingDraft?.id == candidate.id.uuidString {
                    try session.savePendingDraft(message: message, reviewAllowed: canComment)
                } else {
                    try session.add(candidate, message: message)
                }
                session.resumeAutomaticReviews(isAllowed: canComment)
            },
            recoveredDraftID: controller.recoveredDraftID,
            onEditorDismissed: { [controller, session] in
                controller.editorDismissed()
                if session.isActive { controller.showHint() }
            },
            isPlacing: controller.placing,
            session: session,
            onToggle: controller.toggle,
            onKeepDrafts: { [controller, session] in
                controller.live.stop()
                session.close()
            },
            onDiscardDrafts: { [controller, session] in
                do {
                    try session.discard()
                    controller.live.stop()
                } catch { controller.error = error.localizedDescription }
            },
            onAdd: controller.beginPlacement,
            onPlace: { [controller] point, hitView in
                controller.placing = false
                controller.addPin(at: point, hitView: hitView)
            },
            onCancelPlacement: { [controller] in
                controller.placing = false
                UIImpactFeedbackGenerator(style: .light).impactOccurred()
            },
            onReview: { [controller] in
                controller.placing = false
                controller.showingReview = true
            },
            onSend: { [controller, session, configuration] in
                controller.placing = false
                controller.showingReview = true
                // With a handoff on offer, or one chosen, the person decides in Review first.
                if !configuration.canHandOff(session) && session.handoffOption == nil {
                    Task { await configuration.submit(session) }
                }
            },
            onExit: controller.requestExit
        )
        .frame(width: 0, height: 0)
    }
}
