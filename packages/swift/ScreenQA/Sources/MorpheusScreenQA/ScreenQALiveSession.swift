import Combine
import SwiftUI
import UIKit

@MainActor
final class ScreenQALiveSession: ObservableObject {
    enum State: Equatable {
        case ready, connecting, live, reconnecting, stopping, error
    }

    struct CaptureContext: Equatable {
        let screenName: String
        let size: CGSize
        let policy: ScreenQALiveCapture

        var masks: [CGRect] {
            if case .mask(let regions) = policy { return regions }
            return []
        }
    }

    private struct Sample {
        let context: CaptureContext
        let event: ScreenQALiveEvent
        let image: CGImage
        var pin: ScreenQALivePin? = nil
    }

    private enum Authorization {
        case checking(Task<Void, Never>)
        case approved(eligible: () -> Bool, connect: () -> Void)
    }

    @Published private(set) var state = State.ready
    @Published private(set) var isMuted = false
    @Published private(set) var isChangingMute = false
    @Published private(set) var markers: [ScreenQALiveMarker] = []
    weak var window: UIWindow? {
        didSet {
            guard oldValue !== window else { return }
            sceneIsInactive = false
            if oldValue != nil { stop() }
        }
    }

    private let clock = ContinuousClock()
    private var sessionID: UUID?
    private var startedAt: ContinuousClock.Instant?
    private var sequence: UInt64 = 0
    private var transport: ScreenQALiveTransport?
    private var authorization: Authorization?
    private var startTask: Task<Void, Never>?
    private var connectionTask: Task<Void, Never>?
    private var captureTask: Task<Void, Never>?
    private var uploadTask: Task<Void, Never>?
    private var muteTask: Task<Void, Never>?
    private var hangUpTask: Task<Void, Never>?
    private var pending: Sample?
    private static let pinCapacity = 8
    private var pinQueue: [Sample] = []
    private var uploadingPinContext: CaptureContext?
    private var pinNumber = 0
    private var markerTask: Task<Void, Never>?
    private var accepted: ScreenQALiveImage.Comparison?
    private var lastUpload: ContinuousClock.Instant?
    private var connected = false
    private var uploadFailed = false
    private var sceneIsInactive = false
    private var eligible: (() -> Bool)?
    private var isActive: (() -> Bool)?
    private var context: (() -> CaptureContext?)?
    private var capture: ((CaptureContext) -> CGImage?)?
    private var pinPolicy: ((String, CGSize) -> ScreenQALiveCapture?)?

    func start(
        accountID: String, configuration: ScreenQALiveSessionConfiguration,
        eligible: @escaping () -> Bool, isActive: @escaping () -> Bool = { true },
        context: @escaping () -> CaptureContext?,
        pinPolicy: ((String, CGSize) -> ScreenQALiveCapture?)? = nil,
        capture: @escaping (CaptureContext) -> CGImage?
    ) {
        let canConnect = { [weak self] in self?.sceneIsInactive == false && eligible() && isActive() }
        guard state == .ready || state == .error, authorization == nil, canConnect() else { return }
        guard let canStart = configuration.canStart else {
            connect(accountID: accountID, configuration: configuration, eligible: eligible, isActive: isActive,
                    context: context, capture: capture, pinPolicy: pinPolicy)
            return
        }
        authorization = .checking(Task { [weak self] in
            guard !Task.isCancelled else { return }
            let approved = canConnect() ? await canStart() : false
            guard let self, !Task.isCancelled else { return }
            self.authorization = nil
            guard approved else { return }
            self.authorization = .approved(eligible: canConnect) { [weak self] in
                self?.connect(accountID: accountID, configuration: configuration, eligible: eligible, isActive: isActive,
                              context: context, capture: capture, pinPolicy: pinPolicy)
            }
            self.resumeAuthorizedStart()
        })
    }

    func sceneActivationChanged(_ state: UIScene.ActivationState) {
        switch state {
        case .foregroundActive:
            sceneIsInactive = false
            captureEligibilityChanged()
        case .foregroundInactive:
            // willDeactivate can arrive before UIKit or the host report the inactive state.
            sceneIsInactive = true
            if self.state == .error { stopTransport() }
            captureEligibilityChanged()
        default: stop()
        }
    }

    func captureEligibilityChanged() {
        resumeAuthorizedStart()
        if hangUpTask != nil { checkHangUp(); return }
        guard let eligible else { return }
        guard eligible() else { stop(); return }
        guard !captureAllowed else { return }
        if state == .connecting { stopTransport() }
        else { pauseCapture() }
    }

    private var captureAllowed: Bool { !sceneIsInactive && isActive?() == true }

    private func resumeAuthorizedStart() {
        guard case let .approved(eligible, connect) = authorization, eligible() else { return }
        authorization = nil
        connect()
    }

    private func connect(
        accountID: String, configuration: ScreenQALiveSessionConfiguration,
        eligible: @escaping () -> Bool, isActive: @escaping () -> Bool, context: @escaping () -> CaptureContext?,
        capture: @escaping (CaptureContext) -> CGImage?,
        pinPolicy: ((String, CGSize) -> ScreenQALiveCapture?)?
    ) {
        self.eligible = eligible
        self.isActive = isActive
        self.context = context
        self.capture = capture
        self.pinPolicy = configuration.enablesPins ? pinPolicy : nil
        startedAt = clock.now
        sequence = 0
        pinNumber = 0
        state = .connecting
        let request = ScreenQALiveStart(id: UUID(), accountID: accountID, event: event())
        sessionID = request.id
        startTask = Task {
            do {
                try Task.checkCancellation()
                guard eligible(), captureAllowed else { throw CancellationError() }
                let connectedTransport = try await configuration.start(request)
                startTask = nil
                transport = connectedTransport
                guard state == .connecting, eligible(), captureAllowed else {
                    finish(at: .ready)
                    return
                }
                connected = true
                state = .live
                observeConnection(connectedTransport.connection)
                captureTask = Task { await sampleFrames() }
            } catch {
                startTask = nil
                finish(at: state == .stopping || !eligible() || !captureAllowed ? .ready : .error)
            }
        }
    }

    func hangUp() {
        guard hangUpTask == nil else { return }
        guard connected, hasPendingPins else { stop(); return }

        state = .stopping
        clearMarkers()
        pending = nil
        // Free the serial slot for pins as soon as the ordinary send observes cancellation.
        if uploadingPinContext == nil { uploadTask?.cancel() }
        let deadline = clock.now + .seconds(1)
        hangUpTask = Task {
            try? await clock.sleep(until: deadline)
            guard !Task.isCancelled else { return }
            finish(at: .ready)
        }
        uploadPending()
    }

    private var hasPendingPins: Bool { uploadingPinContext != nil || !pinQueue.isEmpty }

    private func checkHangUp() {
        guard connected, captureAllowed, eligible?() == true, context?() != nil,
            hasPendingPins, pinQueue.allSatisfy({ permitsPinUpload($0.context) }),
            uploadingPinContext.map(permitsPinUpload) ?? true
        else { stop(); return }
    }

    func stop() {
        cancelAuthorization()
        stopTransport()
    }

    func cancelAuthorization() {
        if case let .checking(task) = authorization { task.cancel() }
        authorization = nil
    }

    private func stopTransport() {
        switch state {
        case .ready: return
        case .stopping where hangUpTask == nil: return
        case .error: state = .ready
        default: finish(at: .ready)
        }
    }

    func toggleMute() {
        guard state == .live || state == .reconnecting, let transport, muteTask == nil else { return }
        guard eligible?() == true else { stop(); return }
        let muted = !isMuted
        let change = event()
        isChangingMute = true
        muteTask = Task {
            do {
                try await transport.setMuted(muted, change)
                guard !Task.isCancelled else { return }
                isMuted = muted
                isChangingMute = false
                muteTask = nil
            } catch {
                guard !Task.isCancelled else { return }
                finish(at: .error)
            }
        }
    }

    private func observeConnection(_ updates: AsyncStream<ScreenQALiveConnection>?) {
        guard let updates else { return }
        connectionTask = Task {
            for await update in updates {
                guard !Task.isCancelled else { return }
                switch update {
                case .failed: finish(at: .error); return
                case .reconnecting:
                    connected = false
                    pending = nil
                case .live:
                    connected = true
                    uploadFailed = false
                }
                updateConnectionState()
                uploadPending()
            }
        }
    }

    private func updateConnectionState() {
        guard state != .stopping else { return }
        state = connected && !uploadFailed ? .live : .reconnecting
    }

    private func sampleFrames() async {
        while !Task.isCancelled {
            let nextSample = clock.now.advanced(by: .milliseconds(500))
            guard eligible?() == true else { stop(); return }
            refreshPinUploads()
            guard !Task.isCancelled else { return }
            if !captureAllowed {
                pauseCapture()
            } else if state != .stopping, connected, let context = context?(), captureAllowed,
                let image = capture?(context), captureAllowed {
                pending = Sample(context: context, event: event(), image: image)
                uploadPending()
            } else {
                pending = nil
            }
            try? await clock.sleep(until: nextSample)
        }
    }

    private func pauseCapture() {
        pending = nil
        accepted = nil
        clearPins()
        // Keep the upload slot occupied until a cancelled host send returns.
        uploadTask?.cancel()
    }

    private func uploadPending() {
        if hangUpTask != nil { checkHangUp() }
        guard uploadTask == nil, let transport, let sessionID, connected, captureAllowed,
            let sample = nextUpload() else { return }
        let previous = accepted
        uploadTask = Task {
            await upload(sample, after: previous, using: transport)
            guard self.sessionID == sessionID else { return }
            uploadingPinContext = nil
            uploadTask = nil
            uploadPending()
        }
    }

    private func nextUpload() -> Sample? {
        if !pinQueue.isEmpty {
            let pin = pinQueue.removeFirst()
            uploadingPinContext = pin.context
            return pin
        }
        guard lastUpload.map({ clock.now >= $0.advanced(by: .seconds(1)) }) ?? true else { return nil }
        let sample = pending
        pending = nil
        return sample
    }

    private func upload(
        _ sample: Sample, after previous: ScreenQALiveImage.Comparison?, using transport: ScreenQALiveTransport
    ) async {
        let annotated = sample.pin != nil
        let prepared = await ScreenQALiveImage.prepare(sample.image, after: annotated ? nil : previous)
        guard !Task.isCancelled else { return }
        if hangUpTask != nil { checkHangUp() }
        guard let prepared, eligible?() == true, captureAllowed,
            annotated ? permitsPinUpload(sample.context) : context?() == sample.context,
            !Task.isCancelled
        else { return }
        if !connected {
            // A reconnect before the host saw the frame can defer the same frozen sample.
            if annotated { pinQueue.insert(sample, at: 0) }
            return
        }
        if !annotated { lastUpload = clock.now }
        let frame = ScreenQALiveFrame(
            event: sample.event, jpeg: prepared.jpeg, pixelWidth: sample.image.width,
            pixelHeight: sample.image.height, pin: sample.pin)
        await send(frame, comparison: prepared.comparison, using: transport)
    }

    private func send(
        _ frame: ScreenQALiveFrame, comparison: ScreenQALiveImage.Comparison, using transport: ScreenQALiveTransport
    ) async {
        do {
            try await transport.send(frame)
            guard !Task.isCancelled, captureAllowed else { return }
            // A historical pin must not suppress an ordinary frame with the same pixels.
            if frame.pin == nil { accepted = comparison }
            uploadFailed = false
        } catch {
            guard !Task.isCancelled, captureAllowed else { return }
            if hangUpTask != nil { stop(); return }
            uploadFailed = true
        }
        updateConnectionState()
    }

    func canPlacePin(at point: CGPoint, in window: UIWindow, hitView: UIView) -> Bool {
        guard let context = pinContext(at: point, in: window, hitView: hitView) else { return false }
        return ScreenQALivePin.bounded(context.screenName) != nil
    }

    private func pinContext(at point: CGPoint, in window: UIWindow, hitView: UIView) -> CaptureContext? {
        guard state == .live, captureAllowed, eligible?() == true, self.window === window,
            ScreenQALiveMarker.accepts(hitView: hitView, in: window), window.bounds.contains(point),
            pinNumber < 9_999, pinQueue.count + (uploadingPinContext == nil ? 0 : 1) < Self.pinCapacity,
            let context = context?(), permitsPinUpload(context)
        else { return nil }
        let local = CGPoint(x: point.x - window.bounds.minX, y: point.y - window.bounds.minY)
        guard !ScreenCommentCapture.liveMaskCovers(local, size: context.size,
                                                    scale: window.screen.scale, regions: context.masks)
        else { return nil }
        return context
    }

    @discardableResult
    func placePin(at point: CGPoint, in window: UIWindow, hitView: UIView) -> Bool {
        guard let context = pinContext(at: point, in: window, hitView: hitView),
            let screenID = ScreenQALivePin.bounded(context.screenName)
        else { return false }
        let timestamp = event()
        let number = pinNumber + 1
        let marker = ScreenQALiveMarker(
            number: number, point: point, context: context, hitView: hitView, window: window,
            expiresAt: clock.now + .seconds(20))
        let elementClass = ScreenCommentTargetResolver.livePinElementClass(
            in: window, hitView: hitView, masks: context.masks).flatMap(ScreenQALivePin.bounded)
        let origin = window.bounds.origin
        guard let image = capture?(context), captureAllowed, eligible?() == true, permitsPinUpload(context)
        else { return false }
        let pin = ScreenQALivePin(
            number: number, pinX: (point.x - origin.x) / context.size.width,
            pinY: (point.y - origin.y) / context.size.height, screenID: screenID,
            elementClass: elementClass)
        pinNumber = number
        pending = nil
        pinQueue.append(Sample(context: context, event: timestamp, image: image, pin: pin))
        if marker.isOnOriginalScreen(in: window), self.context?() == context { show(marker) }
        uploadPending()
        return true
    }

    private func permitsPinUpload(_ context: CaptureContext) -> Bool {
        pinPolicy?(context.screenName, context.size) == context.policy
    }

    func refreshPinUploads() {
        if hangUpTask != nil { checkHangUp(); return }
        guard pinPolicy != nil else { return }
        pinQueue.removeAll { !permitsPinUpload($0.context) }
        if let uploadingPinContext, !permitsPinUpload(uploadingPinContext) { uploadTask?.cancel() }
        refreshMarkers()
    }

    private func show(_ marker: ScreenQALiveMarker) {
        withAnimation(markerAnimation) { markers.append(marker) }
        guard markerTask == nil else { return }
        markerTask = Task {
            while !Task.isCancelled {
                try? await clock.sleep(for: .milliseconds(33))
                guard !Task.isCancelled else { return }
                refreshMarkers()
            }
        }
    }

    private var markerAnimation: Animation? {
        UIAccessibility.isReduceMotionEnabled ? nil : .easeOut(duration: 0.16)
    }

    private func refreshMarkers() {
        guard !markers.isEmpty, let window else { return }
        var visible: [ScreenQALiveMarker] = []
        if captureAllowed, eligible?() == true, let context = context?(), permitsPinUpload(context) {
            visible = markers.filter { $0.context == context && $0.isOnOriginalScreen(in: window) }
        }
        if visible.count != markers.count { markers = visible }
        let now = clock.now
        if markers.contains(where: { $0.expiresAt <= now }) {
            withAnimation(markerAnimation) { markers.removeAll { $0.expiresAt <= now } }
        }
        if markers.isEmpty { stopMarkerTask() }
    }

    private func stopMarkerTask() {
        markerTask?.cancel()
        markerTask = nil
    }

    private func clearPins() {
        pinQueue.removeAll()
        clearMarkers()
    }

    private func clearMarkers() {
        if !markers.isEmpty { markers.removeAll() }
        stopMarkerTask()
    }

    private func finish(at nextState: State) {
        state = .stopping
        if let startTask {
            startTask.cancel()
            return
        }
        connectionTask?.cancel()
        captureTask?.cancel()
        uploadTask?.cancel()
        muteTask?.cancel()
        hangUpTask?.cancel()
        connectionTask = nil
        captureTask = nil
        uploadTask = nil
        muteTask = nil
        hangUpTask = nil
        sessionID = nil
        clearPins()
        uploadingPinContext = nil
        pending = nil
        accepted = nil
        lastUpload = nil
        connected = false
        uploadFailed = false
        isMuted = false
        isChangingMute = false
        eligible = nil
        isActive = nil
        context = nil
        capture = nil
        pinPolicy = nil
        guard let transport else { state = nextState; return }
        self.transport = nil
        let stopped = event()
        Task {
            await transport.end(stopped)
            state = nextState
        }
    }

    private func event() -> ScreenQALiveEvent {
        sequence += 1
        let duration = startedAt?.duration(to: clock.now).components
        let ms = (duration?.seconds ?? 0) * 1_000 + (duration?.attoseconds ?? 0) / 1_000_000_000_000_000
        return ScreenQALiveEvent(capturedAt: Date(), elapsedMilliseconds: ms, sequence: sequence)
    }
}
