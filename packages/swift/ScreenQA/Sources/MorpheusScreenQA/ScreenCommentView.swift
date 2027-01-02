import ImageIO
import SwiftUI
import UIKit

public enum ScreenCommentCapture {
    /// The longest edge and size a saved screenshot may have.
    nonisolated public static let maximumPixelSize = 1600
    nonisolated public static let maximumBytes = 2_000_000

    nonisolated public enum Error: LocalizedError {
        case invalidImage
        public var errorDescription: String? { "That photo could not be attached. Please choose another image." }
    }

    @MainActor public static var appWindow: UIWindow? {
        appWindow(in: UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene })
    }

    @MainActor static func appWindow(in scene: UIWindowScene, includingInactive: Bool = false) -> UIWindow? {
        appWindow(in: [scene], includingInactive: includingInactive)
    }

    @MainActor private static func appWindow(in scenes: [UIWindowScene], includingInactive: Bool = false) -> UIWindow? {
        let windows = scenes
            .filter { $0.activationState == .foregroundActive
                || (includingInactive && $0.activationState == .foregroundInactive) }
            .flatMap(\.windows)
            .filter { !($0 is ScreenCommentOverlayWindow) && !$0.isHidden && $0.windowLevel == .normal }
        return windows.first(where: \.isKeyWindow) ?? windows.first
    }

    @MainActor static func liveScreen(in window: UIWindow, policy: ScreenQALiveCapture) -> CGImage? {
        renderLiveScreen(size: window.bounds.size, scale: window.screen.scale, policy: policy) { canvas in
            window.drawHierarchy(in: canvas, afterScreenUpdates: false)
        }
    }

    @MainActor static func liveMaskCovers(_ point: CGPoint, size: CGSize, scale: CGFloat, regions: [CGRect]) -> Bool {
        guard !regions.isEmpty else { return false }
        let canvas = CGRect(origin: .zero, size: size)
        guard validLiveMasks(regions, in: canvas) else { return true }
        let scale = liveScale(size: size, scale: scale)
        return regions.contains { pixelAlignedMask($0, scale: scale).contains(point) }
    }

    private static func validLiveMasks(_ regions: [CGRect], in canvas: CGRect) -> Bool {
        regions.allSatisfy { !$0.isNull && !$0.isInfinite && !$0.isEmpty && canvas.contains($0) }
    }

    private static func liveScale(size: CGSize, scale: CGFloat) -> CGFloat {
        min(scale, CGFloat(ScreenQALiveImage.maximumEdge) / max(size.width, size.height))
    }

    private static func pixelAlignedMask(_ region: CGRect, scale: CGFloat) -> CGRect {
        region.applying(CGAffineTransform(scaleX: scale, y: scale)).integral
            .applying(CGAffineTransform(scaleX: 1 / scale, y: 1 / scale))
    }

    @MainActor static func renderLiveScreen(
        size: CGSize, scale: CGFloat, policy: ScreenQALiveCapture, draw: (CGRect) -> Bool
    ) -> CGImage? {
        let longest = max(size.width, size.height)
        guard policy != .exclude, size.width >= 1, size.height >= 1, longest.isFinite else { return nil }
        let canvas = CGRect(origin: .zero, size: size)
        let masks: [CGRect]
        if case .mask(let regions) = policy {
            guard validLiveMasks(regions, in: canvas) else { return nil }
            masks = regions
        } else {
            masks = []
        }
        let format = UIGraphicsImageRendererFormat()
        format.opaque = true
        format.preferredRange = .standard
        format.scale = liveScale(size: size, scale: scale)
        var rendered = false
        let image = UIGraphicsImageRenderer(size: size, format: format).image { context in
            rendered = draw(canvas)
            context.cgContext.setFillColor(UIColor.black.cgColor)
            let scale = format.scale
            for region in masks {
                context.cgContext.fill(pixelAlignedMask(region, scale: scale))
            }
        }.cgImage
        guard rendered, let image, max(image.width, image.height) <= ScreenQALiveImage.maximumEdge else { return nil }
        return image
    }

    @MainActor public static func currentScreen() -> UIImage? {
        guard let window = appWindow else { return nil }
        return currentScreen(in: window)
    }

    @MainActor static func currentScreen(in window: UIWindow) -> UIImage? {
        guard !window.bounds.isEmpty else { return nil }
        let format = UIGraphicsImageRendererFormat()
        format.scale = window.screen.scale
        return UIGraphicsImageRenderer(size: window.bounds.size, format: format).image { _ in
            window.drawHierarchy(in: window.bounds, afterScreenUpdates: false)
        }
    }

    @MainActor public static func jpeg(from screenshot: UIImage) throws -> Data {
        guard let data = screenshot.jpegData(compressionQuality: 0.8) else {
            throw Error.invalidImage
        }
        return try boundedJPEG(from: data)
    }

    /// Re-encoding drops source metadata and bounds the upload, including large HEIC photos.
    nonisolated public static func boundedJPEG(from data: Data) throws -> Data {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
            let thumbnail = CGImageSourceCreateThumbnailAtIndex(
                source, 0,
                [
                    kCGImageSourceCreateThumbnailFromImageAlways: true,
                    kCGImageSourceCreateThumbnailWithTransform: true,
                    kCGImageSourceThumbnailMaxPixelSize: maximumPixelSize,
                ] as CFDictionary),
            let jpeg = UIImage(cgImage: thumbnail).jpegData(compressionQuality: 0.8),
            !jpeg.isEmpty, jpeg.count <= maximumBytes
        else { throw Error.invalidImage }
        return jpeg
    }

    /// The reduced screenshot an AI reviewer receives: at most 1024 pixels wide, JPEG quality 0.6.
    @MainActor public static func thumbnailJPEG(_ image: UIImage) -> Data? {
        let pixelWidth = CGFloat(image.cgImage?.width ?? Int(image.size.width * image.scale))
        guard pixelWidth > 0 else { return nil }
        let ratio = min(1, 1024 / pixelWidth)
        let size = CGSize(
            width: round(pixelWidth * ratio),
            height: round(CGFloat(image.cgImage?.height ?? Int(image.size.height * image.scale)) * ratio))
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let rendered = UIGraphicsImageRenderer(size: size, format: format).image { _ in
            image.draw(in: CGRect(origin: .zero, size: size))
        }
        return rendered.jpegData(compressionQuality: 0.6)
    }
}

extension EnvironmentValues {
    // Offscreen renders can use system material to measure glyph contrast without a compositor.
    @Entry var screenQAUsesNativeGlass = true
}

extension View {
    func screenQAGlass(interactive: Bool = false) -> some View {
        modifier(ScreenQAGlass(interactive: interactive))
    }
}

private struct ScreenQAGlass: ViewModifier {
    @Environment(\.screenQAUsesNativeGlass) private var usesNativeGlass
    let interactive: Bool

    func body(content: Content) -> some View {
        if #available(iOS 26.0, *), usesNativeGlass {
            content.glassEffect(.regular.interactive(interactive), in: Capsule())
        } else {
            content.background(.thinMaterial, in: Capsule())
        }
    }
}

struct ScreenCommentToolbar: View {
    private static let spacing: CGFloat = 4
    static let buttonDiameter: CGFloat = 22
    private static let labelColor = Color(uiColor: .label)
    let theme: ScreenQATheme
    @ObservedObject var session: ScreenCommentSession
    let isPlacing: Bool
    let onAdd: () -> Void
    let onCancelPlacement: () -> Void
    let onReview: () -> Void
    let onSend: () -> Void
    let onExit: () -> Void
    var live: ScreenQALiveSession? = nil
    var onStartLive: () -> Void = {}
    let wraps: Bool

    static func wraps(width: CGFloat, showsLive: Bool) -> Bool {
        // Leave room for a 71-point Live status button and a separate 44-point mute button.
        width < (showsLive ? 320 : 204)
    }

    static func height(wraps: Bool) -> CGFloat {
        wraps ? 2 * ScreenCommentLauncher.size + spacing + 2 : ScreenCommentLauncher.size + 2
    }

    private var reviewButton: some View {
        let title = Text("Review \(session.records.count)")
        let hasQuestion = session.hasUnansweredQuestion
        return Button(action: onReview) {
            Group {
                if session.transcribing && !session.batchBusy {
                    HStack(spacing: 3) {
                        activityIndicator
                        title.lineLimit(1).minimumScaleFactor(0.7)
                    }
                    .frame(maxWidth: .infinity).frame(height: Self.buttonDiameter)
                    .foregroundStyle(Self.labelColor)
                    .screenQAGlass(interactive: true)
                    .frame(height: ScreenCommentLauncher.size)
                    .contentShape(Rectangle())
                } else {
                    pill(title, symbol: "text.bubble", textInset: hasQuestion ? 12 : 6)
                }
            }
                .overlay(alignment: .topTrailing) {
                    if hasQuestion {
                        Circle().fill(Color.orange).frame(width: 7, height: 7)
                            .padding(8).allowsHitTesting(false)
                    }
                }
        }
        .accessibilityLabel(title)
        .accessibilityValue(session.transcribing ? Text("Transcribing comments") : hasQuestion ? Text("Unanswered question") : Text(""))
        .accessibilityIdentifier("reviewScreenComments")
    }

    private var activityIndicator: some View {
        Image(systemName: "circle.dotted")
            .font(.caption.weight(.bold))
            .foregroundStyle(Self.labelColor)
            .symbolEffect(.rotate, options: .repeating)
            .accessibilityHidden(true)
    }

    @ViewBuilder private var sessionButtons: some View {
        reviewButton
        Button(action: session.batchBusy || session.uploadError != nil ? onReview : onSend) {
            if session.batchBusy {
                let progress = Int(100 * session.uploadProgress / Double(max(1, session.records.count)))
                HStack(spacing: 4) {
                    activityIndicator
                    Text(session.transcribing ? "Queued" : session.remainingCount == 0 ? "Finishing" : "\(progress)%")
                        .monospacedDigit().lineLimit(1).minimumScaleFactor(0.7)
                }
                .frame(maxWidth: .infinity).frame(height: Self.buttonDiameter)
                .screenQAGlass(interactive: true)
            } else {
                pill(session.uploadError == nil ? Text("Send All") : Text("Retry"), symbol: "paperplane.fill",
                     foreground: session.records.isEmpty ? .secondary : Self.labelColor)
            }
        }
        .disabled(session.records.isEmpty)
        .accessibilityIdentifier("sendScreenCommentsFromHeader")
        Button(action: onExit) {
            Text("Exit")
                .foregroundStyle(Self.labelColor)
                .frame(width: 36, height: Self.buttonDiameter)
                .screenQAGlass(interactive: true)
                .frame(width: ScreenCommentLauncher.size, height: ScreenCommentLauncher.size)
                .contentShape(Rectangle())
        }
        .disabled(session.batchBusy)
        .accessibilityLabel("Exit")
        .accessibilityIdentifier("closeScreenComments")
    }

    private func pill(
        _ title: Text, symbol: String, textInset: CGFloat = 6,
        foreground: Color = Self.labelColor
    ) -> some View {
        ViewThatFits {
            title.fixedSize().padding(.horizontal, textInset)
            Image(systemName: symbol).font(.system(size: 16, weight: .semibold))
        }
        .frame(minWidth: ScreenCommentLauncher.size, maxWidth: .infinity)
        .frame(height: Self.buttonDiameter)
        .foregroundStyle(foreground)
        .screenQAGlass(interactive: true)
        .frame(height: ScreenCommentLauncher.size)
        .contentShape(Rectangle())
    }

    @ViewBuilder private var placementButtons: some View {
        if let live {
            ScreenQALiveControls(session: live, onStart: onStartLive)
        }
        Button(action: isPlacing ? onCancelPlacement : onAdd) {
            Image(systemName: isPlacing ? "xmark" : "plus")
                .font(.system(size: 14, weight: .heavy))
                .foregroundStyle(isPlacing ? theme.danger : Self.labelColor)
                .frame(width: Self.buttonDiameter, height: Self.buttonDiameter)
                .screenQAGlass(interactive: true)
                .frame(width: ScreenCommentLauncher.size, height: ScreenCommentLauncher.size)
                .contentShape(Rectangle())
        }
        .disabled(session.batchBusy || session.handoffOption != nil)
        .opacity(session.batchBusy || session.handoffOption != nil ? 0.6 : 1)
        .accessibilityLabel(isPlacing ? "Cancel comment placement" : "Add comment")
        .accessibilityIdentifier(isPlacing ? "cancelScreenCommentPlacement" : "addScreenComment")
    }

    var body: some View {
        Group {
            if #available(iOS 26.0, *) {
                GlassEffectContainer(spacing: 0) { buttons }
            } else {
                buttons
            }
        }
        .buttonStyle(.plain)
        .font(.caption.weight(.semibold))
        .lineLimit(1)
        .minimumScaleFactor(0.65)
        .padding(.horizontal, Self.spacing + 2)
        .padding(.vertical, 1)
        .frame(maxWidth: .infinity)
        .frame(height: Self.height(wraps: wraps))
    }

    private var buttons: some View {
        Group {
            if wraps {
                VStack(alignment: .trailing, spacing: Self.spacing) {
                    HStack(spacing: Self.spacing) { sessionButtons }
                    HStack(spacing: Self.spacing) { placementButtons }
                }
            } else {
                HStack(spacing: Self.spacing) {
                    sessionButtons
                    placementButtons
                }
            }
        }
    }
}

struct ScreenCommentLauncher: View {
    static let size: CGFloat = 44
    static let width: CGFloat = 164
    static let visualHeight: CGFloat = 12
    let onToggle: () -> Void

    var body: some View {
        Button(action: onToggle) {
            Capsule()
                .fill(Color(uiColor: .label).opacity(0.64))
                .frame(width: 80, height: 2)
                .frame(width: Self.width, height: Self.visualHeight)
                .screenQAGlass(interactive: true)
                .frame(height: Self.size)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Start QA mode")
        .accessibilityIdentifier("screenCommentLauncher")
    }
}

struct ScreenCommentLauncherOverlay: View {
    let theme: ScreenQATheme
    let frame: CGRect
    let enabled: Bool
    let onToggle: () -> Void

    var body: some View {
        ScreenCommentLauncher(onToggle: onToggle)
            .disabled(!enabled)
            .opacity(enabled ? 1 : 0.6)
            .position(x: frame.midX, y: frame.midY)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .ignoresSafeArea()
            .preferredColorScheme(theme.colorScheme)
    }
}

struct ScreenCommentOverlay: View {
    let configuration: ScreenQAConfiguration
    var live: ScreenQALiveSession? = nil
    var onStartLive: () -> Void = {}
    @ObservedObject var session: ScreenCommentSession
    let frame: CGRect
    let wraps: Bool
    let showsToolbar: Bool
    @Binding var showingExit: Bool
    @Binding var candidate: ScreenCommentCandidate?
    @Binding var showingReview: Bool
    let onSave: (ScreenCommentCandidate, String) throws -> Void
    var recoveredDraftID: String? = nil
    let onEditorDismissed: () -> Void
    let isPlacing: Bool
    let onKeepDrafts: () -> Void
    let onDiscardDrafts: () -> Void
    let onAdd: () -> Void
    let onPlace: (CGPoint) -> Void
    let onCancelPlacement: () -> Void
    let onReview: () -> Void
    let onSend: () -> Void
    let onExit: () -> Void

    var body: some View {
        ZStack(alignment: .top) {
            if let live, configuration.liveSession?.enablesPins == true {
                ScreenQALiveMarkers(live: live, theme: configuration.theme)
                    .ignoresSafeArea()
            }
            if isPlacing {
                Color(uiColor: .label).opacity(0.10)
                    .contentShape(Rectangle())
                    .accessibilityIdentifier("screenCommentPlacementSurface")
                    .gesture(SpatialTapGesture().onEnded { value in onPlace(value.location) })
            }
            if showsToolbar {
                ScreenCommentToolbar(
                    theme: configuration.theme, session: session, isPlacing: isPlacing,
                    onAdd: onAdd, onCancelPlacement: onCancelPlacement,
                    onReview: onReview, onSend: onSend, onExit: onExit, live: live, onStartLive: onStartLive,
                    wraps: wraps
                )
                .frame(width: frame.width, height: frame.height)
                .position(x: frame.midX, y: frame.midY)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .ignoresSafeArea(.container)
        .preferredColorScheme(configuration.theme.colorScheme)
        .sheet(item: $candidate, onDismiss: onEditorDismissed) { candidate in
            configuration.decorateSheet(
                AnyView(
                    pinEditor(for: candidate)))
        }
        .sheet(isPresented: $showingReview) {
            configuration.decorateSheet(
                AnyView(ScreenCommentReview(configuration: configuration, session: session)))
        }
        .alert("Leave QA mode?", isPresented: $showingExit) {
            Button("Keep drafts and exit", action: onKeepDrafts)
            Button("Discard drafts", role: .destructive, action: onDiscardDrafts)
            Button("Continue commenting", role: .cancel) {}
        } message: {
            Text("Your unsent comments and screenshots are saved on this device.")
        }
    }
}

extension ScreenCommentOverlay {
    /// The pin editor. A staged pin binds its text to the durable pending draft, so every edit is
    /// on disk before Save; Discard removes it. An unstaged candidate keeps the original flow.
    @ViewBuilder
    func pinEditor(for candidate: ScreenCommentCandidate) -> some View {
        let draft = session.pendingDraft?.id == candidate.id.uuidString ? session.pendingDraft : nil
        let savedIndex = draft?.editsSavedComment == true ? session.records.firstIndex { $0.id == draft?.id } : nil
        ScreenCommentEditor(
            theme: configuration.theme,
            dictation: session.editorDictation(configuration, durable: draft != nil),
            image: draft == nil ? candidate.image : session.pendingImage() ?? candidate.image,
            metadata: candidate.metadata, number: (savedIndex ?? session.records.count) + 1,
            limits: configuration.textLimits,
            draft: draft == nil ? nil : session.pendingTextBinding,
            photos: draft == nil ? nil : session.commentPhotoAccess(configuration),
            takesKeyboard: candidate.takesKeyboard,
            recovered: draft != nil && recoveredDraftID == candidate.id.uuidString,
            editsSavedComment: savedIndex != nil,
            onDiscard: draft == nil ? nil : { try session.discardPendingDraft() },
            recordingSession: draft == nil ? nil : session
        ) { message in
            try onSave(candidate, message)
        }
    }
}

struct ScreenCommentPinBadge: View {
    var theme = ScreenQATheme.standard
    let number: Int

    var body: some View {
        VStack(spacing: -2) {
            Text("\(number)")
                .font(.system(size: 14, weight: .bold))
                .lineLimit(1)
                .minimumScaleFactor(0.6)
                .foregroundStyle(.white)
                .frame(width: 30, height: 30)
                .background(theme.danger, in: Circle())
                .overlay(Circle().stroke(.white, lineWidth: 2))
            Image(systemName: "triangle.fill")
                .font(.system(size: 9))
                .rotationEffect(.degrees(180))
                .foregroundStyle(theme.danger)
        }
        .shadow(color: .black.opacity(0.3), radius: 3, y: 2)
    }
}

/// The frozen screenshot with its numbered pin. Public so a host's reviewer conversation can show it.
public struct ScreenCommentSnapshot: View {
    let image: UIImage
    let x: Double
    let y: Double
    var number = 1
    var theme = ScreenQATheme.standard
    /// Rounds the displayed image itself; the pin overlay is never clipped.
    var cornerRadius: CGFloat = 0

    public init(
        image: UIImage, x: Double, y: Double, number: Int = 1, theme: ScreenQATheme = .standard,
        cornerRadius: CGFloat = 0
    ) {
        self.image = image
        self.x = x
        self.y = y
        self.number = number
        self.theme = theme
        self.cornerRadius = cornerRadius
    }

    public var body: some View {
        GeometryReader { geometry in
            let scale = min(
                geometry.size.width / max(1, image.size.width),
                geometry.size.height / max(1, image.size.height))
            let width = image.size.width * scale
            let height = image.size.height * scale
            Image(uiImage: image)
                .resizable()
                .frame(width: width, height: height)
                .clipShape(RoundedRectangle(cornerRadius: cornerRadius))
                .overlay {
                    ScreenCommentPinBadge(theme: theme, number: number)
                        .scaleEffect(0.7)
                        .position(x: width * x, y: height * y)
                        .offset(y: -13)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .accessibilityLabel("Screenshot with comment location marked")
        .accessibilityValue("Pin \(number)")
        .accessibilityIdentifier("screenCommentSnapshot")
    }
}

struct ScreenCommentEditor: View {
    @Environment(\.dismiss) private var dismiss
    let theme: ScreenQATheme
    let dictation: ScreenQAConfiguration.Dictation?
    let image: UIImage?
    let metadata: ScreenCommentMetadata
    let number: Int
    let title: String
    let onSave: (String) throws -> Void
    let limits: ScreenQATextLimits
    /// The durable pending text, when this editor edits a staged pin.
    let draft: Binding<String>?
    let photos: ScreenQAPhotoAccess?
    let takesKeyboard: Bool
    let recovered: Bool
    let editsSavedComment: Bool
    let onDiscard: (() throws -> Void)?
    @State private var localMessage: String
    @State private var errorMessage: String?
    let metadataID: String
    let recordingSession: ScreenCommentSession?
    @StateObject private var bridge = ScreenQADictationBridge()
    @State private var dictationBusy = false
    @State private var importingPhotos = false
    @State private var confirmingDiscard = false
    @FocusState private var messageFocused: Bool

    private func revealMessage(in scroll: ScrollViewProxy) {
        if messageFocused { scroll.scrollTo("commentEditor", anchor: .bottom) }
    }

    private var message: String { draft?.wrappedValue ?? localMessage }
    private var messageBinding: Binding<String> { draft ?? $localMessage }

    init(
        theme: ScreenQATheme, dictation: ScreenQAConfiguration.Dictation?,
        image: UIImage?, metadata: ScreenCommentMetadata, number: Int,
        savedMessage: String? = nil, limits: ScreenQATextLimits = ScreenQATextLimits(),
        draft: Binding<String>? = nil, photos: ScreenQAPhotoAccess? = nil,
        takesKeyboard: Bool = false, recovered: Bool = false, editsSavedComment: Bool = false,
        onDiscard: (() throws -> Void)? = nil, recordingSession: ScreenCommentSession? = nil,
        onSave: @escaping (String) throws -> Void
    ) {
        self.limits = limits
        self.draft = draft
        self.photos = photos
        self.takesKeyboard = takesKeyboard
        self.recovered = recovered
        self.editsSavedComment = editsSavedComment
        self.onDiscard = onDiscard
        self.metadataID = recordingSession?.pendingDraft?.id ?? ""
        self.recordingSession = recordingSession
        self.theme = theme
        self.dictation = dictation
        self.image = image
        self.metadata = metadata
        self.number = number
        title = savedMessage != nil || editsSavedComment
            ? (recovered ? "Unsaved edit" : "Edit comment") : (recovered ? "Unsaved comment" : "Add comment")
        self.onSave = onSave
        _localMessage = State(initialValue: savedMessage ?? "")
    }

    var body: some View {
        NavigationStack {
            ScrollViewReader { scroll in
                Form {
                    recoveredNotice
                    if let image {
                        Section {
                            ScreenCommentSnapshot(
                                image: image, x: metadata.pinX, y: metadata.pinY,
                                number: number, theme: theme, cornerRadius: 12
                            )
                            .frame(height: 344)
                            .listRowBackground(Color.clear)
                            .listRowInsets(EdgeInsets())
                        }
                    }
                    Section("Comment") {
                        VStack(spacing: 4) {
                            ZStack(alignment: .topLeading) {
                                if message.isEmpty {
                                    Text(
                                        "Add the details that matter: what happened, what you expected, and how to reproduce it. Clear comments help avoid misinterpretation."
                                    )
                                    .foregroundStyle(.secondary)
                                    .padding(.leading, 5)
                                    .padding(.top, 8)
                                    .allowsHitTesting(false)
                                }
                                TextEditor(text: messageBinding)
                                    .scrollContentBackground(.hidden)
                                    .frame(height: 140)
                                    .focused($messageFocused)
                                    .accessibilityIdentifier("screenCommentMessage")
                            }
                            ScreenQAEditorActions(
                                photos: photos, editable: true, importing: $importingPhotos,
                                dictation: dictation, text: messageBinding, busy: $dictationBusy
                            ) { messageFocused = false }
                            .environment(\.screenQADictationBridge, recordingSession == nil ? nil : bridge)
                        }
                    }
                    .id("commentEditor")
                    if let errorMessage {
                        Label(errorMessage, systemImage: "exclamationmark.triangle")
                            .foregroundStyle(theme.danger)
                            .accessibilityIdentifier("screenCommentEditorError")
                    }
                    discardSection
                }
                .scrollDismissesKeyboard(.never)
                .onAppear {
                    guard takesKeyboard else { return }
                    scroll.scrollTo("commentEditor", anchor: .bottom)
                    messageFocused = true
                }
                .onChange(of: messageFocused) { _, _ in revealMessage(in: scroll) }
                .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardDidShowNotification)) { _ in
                    revealMessage(in: scroll)
                }
                .onChange(of: message) { _, _ in
                    revealMessage(in: scroll)
                }
            }
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                // An explicit primary-label title stays readable in both appearances, including
                // over a light sheet in a dark-trait host where the system bar title was white.
                ToolbarItem(placement: .principal) {
                    Text(title).font(.headline).foregroundStyle(Color(uiColor: .label))
                        .accessibilityAddTraits(.isHeader)
                }
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        do {
                            let value = message.trimmingCharacters(in: .whitespacesAndNewlines)
                            if let finish = bridge.finish, let recordingSession {
                                try recordingSession.queueRecording(id: metadataID, message: value, operationID: bridge.operationID, finish: finish)
                            } else {
                                try onSave(value)
                            }
                            dismiss()
                        } catch { errorMessage = error.localizedDescription }
                    }
                    .disabled(
                        importingPhotos || (bridge.finish == nil && (dictationBusy || message.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty))
                            || !limits.allowsSaveAttempt(message)
                    )
                    .accessibilityIdentifier("saveScreenComment")
                }
            }
        }
    }
}

extension ScreenCommentEditor {

    @ViewBuilder
    private var recoveredNotice: some View {
        if recovered {
            Section {
                Label(
                    "Recovered unsaved \(editsSavedComment ? "edit" : "comment"). It is kept on this device until you Save or Discard it.",
                    systemImage: "clock.arrow.circlepath"
                )
                .font(.footnote.weight(.semibold))
                .accessibilityIdentifier("screenCommentRecoveredNotice")
            }
        }
    }

    /// Explicit Discard for a durable draft, confirmed first.
    @ViewBuilder
    private var discardSection: some View {
        if onDiscard != nil {
            Section {
                Button(editsSavedComment ? "Discard changes" : "Discard comment", role: .destructive) {
                    confirmingDiscard = true
                }
                .accessibilityIdentifier("discardScreenComment")
            }
            .alert(editsSavedComment ? "Discard these changes?" : "Discard this comment?", isPresented: $confirmingDiscard) {
                Button("Discard", role: .destructive) {
                    do {
                        try onDiscard?()
                        dismiss()
                    } catch { errorMessage = error.localizedDescription }
                }
                Button("Keep editing", role: .cancel) {}
            } message: {
                Text(
                    editsSavedComment
                        ? "The saved comment keeps its previous text."
                        : "Its screenshot and text are removed from this device.")
            }
        }
    }
}

struct ScreenCommentReview: View {
    @Environment(\.dismiss) private var dismiss
    let configuration: ScreenQAConfiguration
    @ObservedObject var session: ScreenCommentSession
    @State private var discardConfirmation = false
    @State private var editingRecord: ScreenCommentRecord?
    @State private var path = NavigationPath()
    /// The host's optional batch handoff, as chosen for this send.
    @State private var handOff = false
    @State private var handoffOption = false
    @State private var notesDictationBusy = false
    @State private var importingBatchPhotos = false

    private var theme: ScreenQATheme { configuration.theme }
    private var canHandOff: Bool { configuration.canHandOff(session) }

    /// Review's own Send All, with the handoff choice when one is offered.
    private func send() {
        guard !notesDictationBusy, !importingBatchPhotos else { return }
        let choice = canHandOff && handOff ? handoffOption : nil
        dismiss()
        Task { await configuration.submit(session, handoff: choice) }
    }

    var sendTitle: String {
        if session.isHandoffPending { return configuration.handoff?.retryTitle ?? "Retry handoff" }
        if session.isSendingInBackground { return "Check progress" }
        let count = session.remainingCount
        if count == 0 { return "Finish sending" }
        let action = session.savedCount > 0 || session.failedRecordID != nil ? "Retry" : "Send All"
        return "\(action) · \(count) comment\(count == 1 ? "" : "s")"
    }

    var uploadProgressTitle: String {
        if session.isHandoffPending { return "Comments saved. Confirming handoff…" }
        if session.remainingCount == 0 { return "Finishing…" }
        return "Uploading \(Int(100 * session.uploadProgress / Double(max(1, session.records.count))))%"
    }

    var countTitle: String {
        "\(session.savedCount) saved · \(session.remainingCount) remaining"
    }

    var failureTitle: String? {
        guard let id = session.failedRecordID,
            let index = session.records.firstIndex(where: { $0.id == id }) else { return nil }
        return "Comment \(index + 1) failed"
    }

    @ViewBuilder
    private var uploadError: some View {
        if !session.isHandoffPending, let error = session.uploadError {
            ViewThatFits(in: .vertical) {
                errorDetails(error).fixedSize(horizontal: false, vertical: true)
                ScrollView { errorDetails(error) }
            }
            .frame(maxHeight: 110)
            .fixedSize(horizontal: false, vertical: true)
        }
    }

    private func errorDetails(_ error: String) -> some View {
        VStack(spacing: 3) {
            if let failureTitle { Text(failureTitle).bold() }
            Label(error, systemImage: "exclamationmark.triangle").foregroundStyle(theme.danger)
            Text("Your draft remains on this device.").font(.caption)
        }
        .font(.footnote)
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("screenCommentUploadError")
    }

    private var handoffReceipt: some View {
        Label(
            configuration.handoff?.retryMessage ?? "Comments saved. The next step still needs confirmation.",
            systemImage: "exclamationmark.triangle"
        )
        .font(.footnote)
        .foregroundStyle(theme.danger)
    }

    /// Return to Review for the batch's progress or to let the person choose a handoff.
    private func sendFromConversation() {
        guard canHandOff || !notesDictationBusy else { return }
        path = NavigationPath()
        if !canHandOff { send() }
    }

    var body: some View {
        NavigationStack(path: $path) {
            ScrollView {
                VStack(alignment: .leading, spacing: 15) {
                    pendingDraftNotice
                    batchNotes
                    if session.records.isEmpty {
                        ContentUnavailableView(
                            "No screen comments yet", systemImage: "text.bubble",
                            description: Text("Tap + in the QA toolbar, then tap a spot to add a comment.")
                        )
                    }
                    if !session.records.isEmpty { summary }
                    if configuration.showsHandoff(session), let handoff = configuration.handoff { handoffOptions(handoff) }
                    ForEach(Array(session.records.enumerated()), id: \.element.id) { index, record in
                        card(for: record, number: index + 1)
                    }
                    Button("Discard session", role: .destructive) { discardConfirmation = true }
                        .disabled(session.batchBusy)
                        .padding(.top, 9)
                }
                .padding(18)
            }
            .background(theme.background)
            .navigationTitle("Screen comments")
            .navigationBarTitleDisplayMode(.inline)
            .safeAreaInset(edge: .bottom) {
                sendFooter
            }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Done") { dismiss() }
                }
            }
            .navigationDestination(for: String.self) { recordID in
                if let reviewer = session.reviewer {
                    reviewer.conversation(session: session, recordID: recordID, onSend: sendFromConversation)
                }
            }
            .sheet(item: $editingRecord, onDismiss: dropUnchangedEdit) { record in
                if let index = session.records.firstIndex(where: { $0.id == record.id }) {
                    // The edit is durable while it is the pending draft; otherwise it stays local.
                    let isDurable = session.pendingDraft?.id == record.id
                    configuration.decorateSheet(
                        AnyView(
                            ScreenCommentEditor(
                                theme: theme,
                                dictation: session.editorDictation(configuration, durable: isDurable),
                                image: session.image(for: record),
                                metadata: record.metadata, number: index + 1, savedMessage: record.message,
                                limits: configuration.textLimits,
                                draft: isDurable ? session.pendingTextBinding : nil,
                                photos: isDurable ? session.commentPhotoAccess(configuration) : nil,
                                editsSavedComment: session.isPendingEdit(of: record.id),
                                onDiscard: isDurable ? { try session.discardPendingDraft() } : nil,
                                recordingSession: isDurable ? session : nil
                            ) { message in
                                if session.pendingDraft?.id == record.id {
                                    try session.savePendingDraft(message: message, reviewAllowed: configuration.canComment)
                                } else {
                                    try session.updateMessage(
                                        for: record.id, message: message, reviewAllowed: configuration.canComment)
                                }
                            }))
                }
            }
            .alert("Discard comments?", isPresented: $discardConfirmation) {
                Button("Discard", role: .destructive) {
                    do {
                        try session.discard()
                        dismiss()
                    } catch { session.uploadError = error.localizedDescription }
                }
                Button("Keep", role: .cancel) {}
            } message: {
                Text("The comments and screenshots saved on this device will be deleted.")
            }
            .onChange(of: session.didComplete) { _, complete in
                if complete { dismiss() }
            }

        }
    }

    private var showsCounts: Bool {
        !session.records.isEmpty && !session.isHandoffPending
            && (session.isUploading || session.savedCount > 0 || session.failedRecordID != nil)
    }

    private var sendFooter: some View {
        VStack(spacing: 7) {
            if let reference = session.batchReference {
                Text("Batch ID: \(reference)")
                    .font(.caption.monospaced())
                    .foregroundStyle(theme.secondaryText)
                    .accessibilityIdentifier("screenCommentBatchReference")
            }
            if showsCounts {
                Text(countTitle).font(.caption.weight(.semibold))
            }
            if session.batchBusy && session.transcribing {
                ProgressView("Waiting for transcription…")
            } else if session.batchBusy {
                if session.remainingCount == 0 {
                    ProgressView()
                } else {
                    ProgressView(value: session.uploadProgress, total: Double(session.records.count))
                }
                Text(uploadProgressTitle)
                    .font(.caption.weight(.semibold))
                Text("You can close Review. If interrupted, return here to check progress.")
                    .font(.caption)
            } else {
                uploadError
            }
            if session.isSendingInBackground { uploadError }
            if !session.isUploading && !session.records.isEmpty {
                if session.isHandoffPending { handoffReceipt }
                Button(sendTitle, action: send)
                    .buttonStyle(.borderedProminent)
                    .tint(theme.primary)
                    .foregroundStyle(theme.onPrimary)
                    .disabled(notesDictationBusy || importingBatchPhotos)
                    .accessibilityIdentifier("sendScreenComments")
                if let reviewer = session.reviewer, !session.isHandoffPending, session.uploadError == nil {
                    Text("You can send without answering \(reviewer.name)’s questions.")
                        .font(.caption)
                        .foregroundStyle(theme.secondaryText)
                }
            }
        }
        .padding(.horizontal, 18)
        .padding(.top, 10)
        .padding(.bottom, 5)
        .frame(maxWidth: .infinity)
        .background(theme.background)
    }

    /// Opens a saved comment's edit as the durable pending draft. Another pending draft is resumed
    /// first rather than starting a second, less durable one.
    private func openEdit(of record: ScreenCommentRecord) {
        if let pending = session.pendingDraft, pending.id != record.id {
            session.uploadError = pending.editsSavedComment == true
                ? "Finish the unsaved edit first. Tap Resume unsaved edit to Save or Discard it."
                : "Finish the unsaved comment first. Tap Done, then the pin button to Save or Discard it."
            return
        }
        do {
            try session.stageEdit(of: record.id)
            editingRecord = record
        } catch { session.uploadError = error.localizedDescription }
    }

    /// The resume path for the account's one pending draft.
    @ViewBuilder
    private var pendingDraftNotice: some View {
        if let pending = session.pendingDraft {
            if pending.editsSavedComment == true, let index = session.records.firstIndex(where: { $0.id == pending.id }) {
                Button {
                    editingRecord = session.records[index]
                } label: {
                    Label("Resume unsaved edit to comment \(index + 1)", systemImage: "clock.arrow.circlepath")
                        .font(.subheadline.weight(.semibold))
                }
                .accessibilityIdentifier("resumeScreenCommentDraft")
            } else if pending.editsSavedComment != true {
                Label(
                    "An unsaved comment is kept on this device. Tap Done, then the pin button to Save or Discard it.",
                    systemImage: "clock.arrow.circlepath"
                )
                .font(.footnote.weight(.semibold))
                .accessibilityIdentifier("screenCommentPendingDraftNotice")
            }
        }
    }

    private func dropUnchangedEdit() {
        guard session.pendingDraft?.editsSavedComment == true else { return }
        do { try session.dropPendingDraftIfUnchanged() } catch { session.uploadError = error.localizedDescription }
    }

    @ViewBuilder
    private var batchNotes: some View {
        if configuration.showsBatchNotes {
            ScreenQAReviewNotes(
                title: "Notes", prompt: "Guidance for this batch…",
                accessibilityIdentifier: "screenCommentBatchNotes", theme: theme,
                draft: Binding(get: { session.notes }, set: session.updateNotes),
                isEditable: session.canEditNotes, dictation: configuration.dictation,
                isDictating: $notesDictationBusy)
            .withPhotos(
                configuration.sendWithPhotos != nil ? session.batchPhotoScope.map {
                    ScreenQAPhotoAccess(session: session, scope: $0, identifier: "addScreenQABatchPhotos")
                } : nil, importing: $importingBatchPhotos)
        }
    }

    /// The host's batch handoff: a toggle, and its one option once chosen. A handoff already
    /// chosen for this draft stays shown and locked until the batch is handed off.
    private func handoffOptions(_ handoff: ScreenQABatchHandoff) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Toggle(isOn: $handOff) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(handoff.title)
                    if !handoff.detail.isEmpty {
                        Text(handoff.detail).font(.caption).foregroundStyle(theme.secondaryText)
                    }
                }
            }
            .accessibilityIdentifier(handoff.accessibilityIdentifier)
            if handOff || session.handoffOption != nil {
                Toggle(isOn: $handoffOption) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(handoff.optionTitle)
                        Text(handoff.optionDetail).font(.caption).foregroundStyle(theme.secondaryText)
                    }
                }
                .accessibilityIdentifier(handoff.optionAccessibilityIdentifier)
            }
        }
        .disabled(!handoff.allowsNewHandoffs || session.batchBusy || session.handoffOption != nil)
        .onAppear {
            if let saved = session.handoffOption {
                handOff = true
                handoffOption = saved
            }
        }
        .onChange(of: handOff) { _, enabled in
            if !enabled { handoffOption = false }
        }
    }

    /// The feedback count and, before upload, how the review checks work.
    @ViewBuilder private var summary: some View {
        let count = "\(session.records.count) comment\(session.records.count == 1 ? "" : "s")"
        Text(session.savedCount > 0 ? countTitle : "\(count) to send")
            .font(.caption.weight(.bold))
            .foregroundStyle(theme.secondaryText)
        if let reviewer = session.reviewer, !session.isHandoffPending {
            Text(
                "\(reviewer.name) checks each saved comment automatically. Questions can improve the handoff, but you can send at any time."
            )
            .font(.subheadline)
            .foregroundStyle(theme.secondaryText)
        }
    }

    private func card(for record: ScreenCommentRecord, number: Int) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 10) {
                Text("\(number)")
                    .font(.caption.weight(.bold))
                    .foregroundStyle(.white)
                    .frame(width: 28, height: 28)
                    .background(theme.danger, in: Circle())
                VStack(alignment: .leading, spacing: 2) {
                    Text("\(record.kindRaw) · \(record.metadata.screenID)")
                        .font(.subheadline.weight(.semibold))
                    Text("Screenshot and pinned location attached")
                        .font(.caption)
                        .foregroundStyle(theme.secondaryText)
                }
                Spacer(minLength: 4)
                if !record.uploaded && !session.isUploading && session.handoffOption == nil
                    && session.sendingRecordID != record.id
                {
                    Button("Remove", role: .destructive) {
                        do { try session.remove(record) } catch {
                            session.uploadError = error.localizedDescription
                        }
                    }
                    .font(.caption.weight(.semibold))
                    .accessibilityIdentifier("removeScreenComment")
                }
            }
            if session.transcriptions[record.id] != nil {
                ProgressView("Transcribing…")
            } else if record.queuedDraft != nil {
                Text("Transcription unfinished").foregroundStyle(theme.danger)
                if session.retryClips[record.id] != nil && session.pendingDraft?.id != record.id {
                    Button("Retry transcription") { session.retryTranscription(record.id) }
                        .disabled(session.batchBusy)
                }
            }
            if session.canEdit(record) {
                Button {
                    openEdit(of: record)
                } label: {
                    HStack(spacing: 12) {
                        commentPreview(for: record, number: number)
                        Image(systemName: "pencil")
                            .foregroundStyle(theme.primary)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Edit comment \(number)")
                .accessibilityValue(record.message)
                .accessibilityIdentifier("editScreenComment")
            } else {
                commentPreview(for: record, number: number)
                    .textSelection(.enabled)
            }
            if let snapshot = record.snapshot {
                DisclosureGroup {
                    Text("Captured at \(snapshot.summary.capturedAt)")
                        .font(.caption).foregroundStyle(theme.secondaryText)
                    ShareLink(item: snapshot.text ?? "", subject: Text("\(session.appName) QA snapshot")) {
                        Label("Share diagnostic JSON", systemImage: "square.and.arrow.up")
                    }
                    Text(snapshot.text ?? "Snapshot unavailable")
                        .font(.system(size: 10, design: .monospaced))
                        .textSelection(.enabled)
                        .lineLimit(16)
                        .accessibilityIdentifier("screenCommentDiagnosticJSON")
                } label: {
                    Text(
                        "Diagnostics v\(snapshot.summary.schemaVersion) · \(snapshot.summary.sectionIDs.count) sections"
                    )
                }
                .font(.caption)
            }
            qaStatus(for: record)
        }
        .padding(15)
        .background(theme.surface, in: RoundedRectangle(cornerRadius: 20))
    }

    private func commentPreview(for record: ScreenCommentRecord, number: Int) -> some View {
        HStack(alignment: .center, spacing: 12) {
            if let image = session.image(for: record) {
                ScreenCommentSnapshot(
                    image: image, x: record.metadata.pinX, y: record.metadata.pinY,
                    number: number, theme: theme
                )
                .frame(width: 58, height: 78)
                .background(theme.background, in: RoundedRectangle(cornerRadius: 9))
            }
            Text(record.message)
                .font(.subheadline)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    @ViewBuilder
    private func qaStatus(for record: ScreenCommentRecord) -> some View {
        if record.uploaded {
            Label("Uploaded", systemImage: "checkmark.circle.fill")
                .foregroundStyle(theme.secondaryText)
        } else if session.sendingRecordID == record.id {
            HStack(spacing: 8) {
                ProgressView()
                Text(session.isUploading ? "Sending…" : "Still sending in the background")
            }
            .font(.caption.weight(.semibold))
            .foregroundStyle(theme.secondaryText)
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("screenCommentSending-\(record.id)")
        } else if let reviewer = session.reviewer {
            reviewStatus(for: record, reviewer: reviewer)
        }
    }

    /// The AI review's state for one comment; shown only when the host opted in to a reviewer.
    @ViewBuilder
    private func reviewStatus(for record: ScreenCommentRecord, reviewer: any ScreenCommentReviewer) -> some View {
        let qa = session.qa(for: record.id)
        switch qa.status {
        case .pending, .checking:
            HStack(spacing: 8) {
                ProgressView()
                Text("\(reviewer.name) is checking this comment…")
            }
            .font(.caption.weight(.semibold))
            .foregroundStyle(theme.secondaryText)
            .padding(9)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(theme.background, in: RoundedRectangle(cornerRadius: 12))
        case .ready:
            Label("Ready for handoff", systemImage: "checkmark.circle.fill")
                .font(.caption.weight(.semibold))
                .foregroundStyle(.green)
                .padding(9)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.green.opacity(0.09), in: RoundedRectangle(cornerRadius: 12))
        case .question:
            NavigationLink(value: record.id) {
                HStack(alignment: .top, spacing: 8) {
                    Image(systemName: "questionmark.circle")
                    Text("One detail would help: \(qa.question ?? "Open \(reviewer.name)’s question")")
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.right")
                }
                .font(.caption.weight(.semibold))
                .foregroundStyle(.orange)
                .padding(9)
                .background(Color.orange.opacity(0.1), in: RoundedRectangle(cornerRadius: 12))
            }
            .buttonStyle(.plain)
            .accessibilityIdentifier("screenCommentQAQuestion")
        case .unavailable:
            Button {
                session.retryReview(for: record.id)
            } label: {
                Label("\(reviewer.name) couldn’t check · Retry", systemImage: "arrow.clockwise")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(theme.secondaryText)
            }
            .accessibilityIdentifier("retryScreenCommentQA")
        }
    }
}
