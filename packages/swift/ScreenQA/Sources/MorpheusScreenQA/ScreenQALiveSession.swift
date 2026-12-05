import Combine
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
    }

    private struct Sample {
        let context: CaptureContext
        let event: ScreenQALiveEvent
        let image: CGImage
    }

    private enum Authorization {
        case checking(Task<Void, Never>)
        case approved(eligible: () -> Bool, connect: () -> Void)
    }

    @Published private(set) var state = State.ready
    @Published private(set) var isMuted = false
    @Published private(set) var isChangingMute = false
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
    private var pending: Sample?
    private var accepted: ScreenQALiveImage.Comparison?
    private var lastUpload: ContinuousClock.Instant?
    private var connected = false
    private var uploadFailed = false
    private var sceneIsInactive = false
    private var eligible: (() -> Bool)?
    private var isActive: (() -> Bool)?
    private var context: (() -> CaptureContext?)?

    func start(
        accountID: String, configuration: ScreenQALiveSessionConfiguration,
        eligible: @escaping () -> Bool, isActive: @escaping () -> Bool = { true },
        context: @escaping () -> CaptureContext?,
        capture: @escaping (CaptureContext) -> CGImage?
    ) {
        let canConnect = { [weak self] in self?.sceneIsInactive == false && eligible() && isActive() }
        guard state == .ready || state == .error, authorization == nil, canConnect() else { return }
        guard let canStart = configuration.canStart else {
            connect(accountID: accountID, configuration: configuration, eligible: eligible, isActive: isActive,
                    context: context, capture: capture)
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
                              context: context, capture: capture)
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
        capture: @escaping (CaptureContext) -> CGImage?
    ) {
        self.eligible = eligible
        self.isActive = isActive
        self.context = context
        startedAt = clock.now
        sequence = 0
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
                captureTask = Task { await sampleFrames(capture) }
            } catch {
                startTask = nil
                finish(at: state == .stopping || !eligible() || !captureAllowed ? .ready : .error)
            }
        }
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
        case .ready, .stopping: return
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
            }
        }
    }

    private func updateConnectionState() {
        state = connected && !uploadFailed ? .live : .reconnecting
    }

    private func sampleFrames(_ capture: (CaptureContext) -> CGImage?) async {
        while !Task.isCancelled {
            let nextSample = clock.now.advanced(by: .milliseconds(500))
            guard eligible?() == true else { stop(); return }
            if !captureAllowed {
                pauseCapture()
            } else if connected, let context = context?(), captureAllowed,
                let image = capture(context), captureAllowed {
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
        // Keep the upload slot occupied until a cancelled host send returns.
        uploadTask?.cancel()
    }

    private func uploadPending() {
        guard uploadTask == nil, let pending, let transport, let sessionID, connected, captureAllowed,
            lastUpload.map({ clock.now >= $0.advanced(by: .seconds(1)) }) ?? true
        else { return }
        self.pending = nil
        let previous = accepted
        uploadTask = Task {
            await upload(pending, after: previous, using: transport)
            guard self.sessionID == sessionID else { return }
            uploadTask = nil
            uploadPending()
        }
    }

    private func upload(
        _ sample: Sample, after previous: ScreenQALiveImage.Comparison?, using transport: ScreenQALiveTransport
    ) async {
        guard let prepared = await ScreenQALiveImage.prepare(sample.image, after: previous), !Task.isCancelled,
            connected, eligible?() == true, captureAllowed, context?() == sample.context, !Task.isCancelled
        else { return }
        lastUpload = clock.now
        let frame = ScreenQALiveFrame(
            event: sample.event, jpeg: prepared.jpeg, pixelWidth: sample.image.width, pixelHeight: sample.image.height)
        do {
            try await transport.send(frame)
            guard !Task.isCancelled, captureAllowed else { return }
            accepted = prepared.comparison
            uploadFailed = false
        } catch {
            guard !Task.isCancelled, captureAllowed else { return }
            uploadFailed = true
        }
        updateConnectionState()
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
        connectionTask = nil
        captureTask = nil
        uploadTask = nil
        muteTask = nil
        sessionID = nil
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
