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
            if let oldValue, oldValue !== window { cancelAuthorization() }
        }
    }

    private let clock = ContinuousClock()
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
    private var eligible: (() -> Bool)?
    private var context: (() -> CaptureContext?)?

    func start(
        accountID: String, configuration: ScreenQALiveSessionConfiguration,
        eligible: @escaping () -> Bool, context: @escaping () -> CaptureContext?,
        capture: @escaping (CaptureContext) -> CGImage?
    ) {
        guard state == .ready || state == .error, authorization == nil, eligible() else { return }
        guard let canStart = configuration.canStart else {
            connect(accountID: accountID, configuration: configuration, eligible: eligible, context: context,
                    capture: capture)
            return
        }
        authorization = .checking(Task { [weak self] in
            guard !Task.isCancelled else { return }
            let approved = eligible() ? await canStart() : false
            guard let self, !Task.isCancelled else { return }
            self.authorization = nil
            guard approved else { return }
            self.authorization = .approved(eligible: eligible) { [weak self] in
                self?.connect(accountID: accountID, configuration: configuration, eligible: eligible, context: context,
                              capture: capture)
            }
            self.resumeAuthorizedStart()
        })
    }

    func sceneActivationChanged(_ state: UIScene.ActivationState) {
        switch state {
        case .foregroundActive: resumeAuthorizedStart()
        // System permission alerts can make the scene inactive without backgrounding it.
        case .foregroundInactive: stopTransport()
        default: stop()
        }
    }

    private func resumeAuthorizedStart() {
        guard case let .approved(eligible, connect) = authorization, eligible() else { return }
        authorization = nil
        connect()
    }

    private func connect(
        accountID: String, configuration: ScreenQALiveSessionConfiguration,
        eligible: @escaping () -> Bool, context: @escaping () -> CaptureContext?,
        capture: @escaping (CaptureContext) -> CGImage?
    ) {
        self.eligible = eligible
        self.context = context
        startedAt = clock.now
        sequence = 0
        state = .connecting
        let request = ScreenQALiveStart(id: UUID(), accountID: accountID, event: event())
        startTask = Task {
            do {
                try Task.checkCancellation()
                guard eligible() else { throw CancellationError() }
                let connectedTransport = try await configuration.start(request)
                startTask = nil
                transport = connectedTransport
                guard state == .connecting, eligible() else {
                    finish(at: .ready)
                    return
                }
                connected = true
                state = .live
                observeConnection(connectedTransport.connection)
                captureTask = Task { await sampleFrames(capture) }
            } catch {
                startTask = nil
                finish(at: state == .stopping || !eligible() ? .ready : .error)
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
            if connected, let context = context?(), let image = capture(context) {
                pending = Sample(context: context, event: event(), image: image)
                uploadPending()
            } else {
                pending = nil
            }
            try? await clock.sleep(until: nextSample)
        }
    }

    private func uploadPending() {
        guard uploadTask == nil, let pending, let transport, connected,
            lastUpload.map({ clock.now >= $0.advanced(by: .seconds(1)) }) ?? true
        else { return }
        self.pending = nil
        let previous = accepted
        uploadTask = Task {
            await upload(pending, after: previous, using: transport)
            guard !Task.isCancelled else { return }
            uploadTask = nil
            uploadPending()
        }
    }

    private func upload(
        _ sample: Sample, after previous: ScreenQALiveImage.Comparison?, using transport: ScreenQALiveTransport
    ) async {
        guard let prepared = await ScreenQALiveImage.prepare(sample.image, after: previous), !Task.isCancelled,
            connected, eligible?() == true, context?() == sample.context
        else { return }
        lastUpload = clock.now
        let frame = ScreenQALiveFrame(
            event: sample.event, jpeg: prepared.jpeg, pixelWidth: sample.image.width, pixelHeight: sample.image.height)
        do {
            try await transport.send(frame)
            guard !Task.isCancelled else { return }
            accepted = prepared.comparison
            uploadFailed = false
        } catch {
            guard !Task.isCancelled else { return }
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
        pending = nil
        accepted = nil
        lastUpload = nil
        connected = false
        uploadFailed = false
        isMuted = false
        isChangingMute = false
        eligible = nil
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
