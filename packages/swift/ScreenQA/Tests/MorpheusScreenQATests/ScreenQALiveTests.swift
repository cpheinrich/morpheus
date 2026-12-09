import Foundation
import SwiftUI
import Testing
import UIKit

@testable import MorpheusScreenQA

@MainActor
@Suite struct ScreenQALiveTests {
    private enum FixtureError: Error { case offline }

    private final class PressAtCenter: UILongPressGestureRecognizer {
        override func location(in view: UIView?) -> CGPoint {
            CGPoint(x: 100, y: 100)
        }
    }

    private final class AccessibilityTestWindow: UIWindow {
        var hitElement: UIAccessibilityElement?

        override func accessibilityHitTest(_ point: CGPoint, event: UIEvent?) -> Any? {
            hitElement
        }
    }

    @Test func livePressTakesPrecedenceOnlyOverButtonActivationInItsWindow() {
        let window = AccessibilityTestWindow(frame: CGRect(x: 0, y: 0, width: 200, height: 200))
        let button = UIView(frame: window.bounds)
        window.addSubview(button)
        let element = UIAccessibilityElement(accessibilityContainer: button)
        element.accessibilityTraits = .button
        window.hitElement = element
        let tap = UITapGestureRecognizer()
        let pan = UIPanGestureRecognizer()
        let selection = UILongPressGestureRecognizer()
        button.addGestureRecognizer(tap)
        button.addGestureRecognizer(pan)
        button.addGestureRecognizer(selection)
        let windowTap = UITapGestureRecognizer()
        window.addGestureRecognizer(windowTap)
        let scroll = UIScrollView()
        window.addSubview(scroll)
        let scrollTap = UITapGestureRecognizer()
        scroll.addGestureRecognizer(scrollTap)

        let coordinator = ScreenCommentGesture.Coordinator()
        coordinator.attach(to: window)
        defer { coordinator.detach() }
        let press = PressAtCenter()
        #expect(coordinator.gestureRecognizer(press, shouldBeRequiredToFailBy: tap))
        #expect(!coordinator.gestureRecognizer(press, shouldBeRequiredToFailBy: pan))
        #expect(!coordinator.gestureRecognizer(press, shouldBeRequiredToFailBy: selection))
        #expect(!coordinator.gestureRecognizer(press, shouldBeRequiredToFailBy: scrollTap))
        #expect(!coordinator.gestureRecognizer(press, shouldBeRequiredToFailBy: windowTap))

        element.accessibilityTraits = .staticText
        #expect(!coordinator.gestureRecognizer(press, shouldBeRequiredToFailBy: tap))
    }

    private func dashboard(count: Int, width: CGFloat = 390) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Projects").font(.largeTitle.bold())
            Divider()
            Label("Upcoming tasks", systemImage: "calendar").font(.headline)
            HStack {
                Text("New requests")
                Spacer()
                Text("\(count)").monospacedDigit()
            }
            HStack {
                Text("Ready for review")
                Spacer()
                Text("12").monospacedDigit()
            }
            Spacer()
            Label("Overview", systemImage: "square.grid.2x2").font(.footnote)
        }
        .padding(24)
        .frame(width: width, height: 420, alignment: .topLeading)
        .foregroundStyle(Color.black)
        .background(.white)
    }

    private func canvas(_ count: Int) throws -> CGImage {
        let renderer = ImageRenderer(content: dashboard(count: count))
        renderer.scale = 2
        renderer.isOpaque = true
        return try #require(renderer.cgImage)
    }

    private func render(_ session: ScreenQALiveSession, name: String, width: CGFloat = 390) throws {
        let renderer = ImageRenderer(content: VStack(spacing: 0) {
            ScreenCommentToolbar(
                theme: .standard, session: makeSession(), isPlacing: false,
                onAdd: {}, onCancelPlacement: {}, onReview: {}, onSend: {}, onExit: {}, live: session,
                wraps: ScreenCommentToolbar.wraps(width: width, showsLive: true), isUpper: false, onMove: {})
            dashboard(count: 7, width: width)
        }.frame(width: width).environment(\.colorScheme, .light))
        renderer.scale = 2
        Attachment.record(try #require(renderer.uiImage?.pngData()), named: "LiveQA-\(name).png")
    }

    private func waitFor(_ predicate: () -> Bool, sourceLocation: SourceLocation = #_sourceLocation) async throws {
        let deadline = ContinuousClock.now + .seconds(8)
        while !predicate(), ContinuousClock.now < deadline {
            try await Task.sleep(for: .milliseconds(15))
        }
        try #require(predicate(), sourceLocation: sourceLocation)
    }

    private var context: ScreenQALiveSession.CaptureContext {
        .init(screenName: "Projects", size: CGSize(width: 390, height: 420), policy: .allow)
    }

    private final class AuthorizationFixture {
        let session = ScreenQALiveSession()
        var eligible = true
        var requests: [String] = []
        var started: [String] = []
        var finished: [String: Bool] = [:]
        private var approvals: [String: CheckedContinuation<Bool, Never>] = [:]

        func tap(_ account: String = "original") {
            var configuration = ScreenQALiveSessionConfiguration { request in
                self.requests.append(request.accountID)
                return ScreenQALiveTransport(send: { _ in }, setMuted: { _, _ in }, end: { _ in })
            }
            configuration.canStart = {
                let granted = await withCheckedContinuation { continuation in
                    self.approvals[account] = continuation
                    self.started.append(account)
                }
                self.finished[account] = Task.isCancelled
                return granted
            }
            session.start(accountID: account, configuration: configuration,
                          eligible: { self.eligible }, context: { nil }, capture: { _ in nil })
        }

        func answer(_ account: String, granted: Bool) {
            approvals.removeValue(forKey: account)?.resume(returning: granted)
        }

        func cleanUp() {
            session.stop()
            for approval in approvals.values { approval.resume(returning: false) }
            approvals.removeAll()
        }
    }

    @Test(arguments: [true, false])
    func oneLiveTapConnectsAfterApprovalAndSceneReactivation(approveWhileInactive: Bool) async throws {
        let fixture = AuthorizationFixture()
        defer { fixture.cleanUp() }
        fixture.eligible = false
        fixture.tap("ineligible")
        fixture.eligible = true
        fixture.tap()
        try await waitFor { fixture.started == ["original"] }
        #expect(fixture.session.state == .ready)
        fixture.tap("duplicate")
        fixture.eligible = false
        fixture.session.sceneActivationChanged(.foregroundInactive)
        if approveWhileInactive {
            fixture.answer("original", granted: true)
            try await waitFor { fixture.finished["original"] == false }
            // UIKit may announce activation before the host refreshes foreground eligibility.
            fixture.session.sceneActivationChanged(.foregroundActive)
            #expect(fixture.session.state == .ready)
            #expect(fixture.requests.isEmpty)
        }
        fixture.eligible = true
        fixture.session.sceneActivationChanged(.foregroundActive)
        if !approveWhileInactive {
            #expect(fixture.session.state == .ready)
            fixture.answer("original", granted: true)
        }
        fixture.session.sceneActivationChanged(.foregroundActive)
        try await waitFor { fixture.session.state == .live }
        #expect(fixture.started == ["original"])
        #expect(fixture.requests == ["original"])
    }

    @Test func denialLeavesTheNextAttemptToAnExplicitTap() async throws {
        let fixture = AuthorizationFixture()
        defer { fixture.cleanUp() }
        fixture.tap()
        try await waitFor { fixture.started == ["original"] }
        fixture.answer("original", granted: false)
        try await waitFor { fixture.finished["original"] == false }
        fixture.session.sceneActivationChanged(.foregroundActive)
        #expect(fixture.session.state == .ready)
        #expect(fixture.requests.isEmpty)

        fixture.tap("retry")
        try await waitFor { fixture.started == ["original", "retry"] }
        fixture.answer("retry", granted: true)
        try await waitFor { fixture.session.state == .live }
        #expect(fixture.requests == ["retry"])
    }

    @Test func backgroundCancelsAnApprovalAlreadyWaitingForAnActiveScene() async throws {
        let fixture = AuthorizationFixture()
        defer { fixture.cleanUp() }
        fixture.tap()
        try await waitFor { fixture.started == ["original"] }
        fixture.eligible = false
        fixture.session.sceneActivationChanged(.foregroundInactive)
        fixture.answer("original", granted: true)
        try await waitFor { fixture.finished["original"] == false }
        fixture.session.sceneActivationChanged(.background)
        fixture.eligible = true
        fixture.session.sceneActivationChanged(.foregroundActive)
        #expect(fixture.session.state == .ready)
        #expect(fixture.requests.isEmpty)
    }

    enum StartInvalidation: CaseIterable {
        case ownerOrModeExit, windowLoss, background
    }

    @Test(arguments: StartInvalidation.allCases)
    func aLateApprovalCannotStartOrReplaceTheNextAttempt(invalidation: StartInvalidation) async throws {
        let fixture = AuthorizationFixture()
        defer { fixture.cleanUp() }
        let window = UIWindow()
        fixture.session.window = window
        fixture.tap()
        try await waitFor { fixture.started == ["original"] }
        switch invalidation {
        case .ownerOrModeExit: fixture.session.stop()
        case .windowLoss: fixture.session.window = nil
        case .background: fixture.session.sceneActivationChanged(.background)
        }

        fixture.session.window = window
        fixture.session.sceneActivationChanged(.foregroundActive)
        fixture.tap("replacement")
        try await waitFor { fixture.started == ["original", "replacement"] }
        fixture.answer("original", granted: true)
        try await waitFor { fixture.finished["original"] != nil }
        #expect(fixture.finished["original"] == true)
        #expect(fixture.session.state == .ready)
        #expect(fixture.requests.isEmpty)

        fixture.tap("duplicate")
        fixture.answer("replacement", granted: true)
        try await waitFor { fixture.session.state == .live }
        #expect(fixture.started == ["original", "replacement"])
        #expect(fixture.requests == ["replacement"])
    }

    @Test func suppressesDuplicateButDetectsSmallTextChange() async throws {
        let original = try canvas(7)
        let repeated = try canvas(7)
        let changed = try canvas(8)
        let first = await ScreenQALiveImage.prepare(original, after: nil)
        let prior = try #require(first)
        #expect(await ScreenQALiveImage.prepare(repeated, after: prior.comparison) == nil)
        let updated = await ScreenQALiveImage.prepare(changed, after: prior.comparison)
        let jpeg = try #require(updated).jpeg
        let image = try #require(UIImage(data: jpeg)?.cgImage)
        #expect(CGSize(width: image.width, height: image.height) == CGSize(width: 780, height: 840))
        #expect(jpeg.count <= ScreenQALiveImage.maximumBytes)
    }

    @Test func captureMasksBeforeEncodingAndRejectsInvalidRegions() async throws {
        let fixture = UIImage(cgImage: try canvas(7))
        let size = CGSize(width: 390, height: 844)
        let fullWindow = CGRect(origin: .zero, size: size)
        var draws = 0
        func render(_ policy: ScreenQALiveCapture) -> CGImage? {
            ScreenCommentCapture.renderLiveScreen(size: size, scale: 3, policy: policy) { rect in
                draws += 1
                fixture.draw(in: rect)
                return true
            }
        }
        #expect(render(.exclude) == nil)
        #expect(render(.mask([fullWindow.insetBy(dx: -1, dy: -1)])) == nil)
        #expect(draws == 0)
        let masked = try #require(render(.mask([fullWindow])))
        let unmasked = try #require(render(.allow))
        #expect(max(masked.width, masked.height) == ScreenQALiveImage.maximumEdge)
        let prepared = try #require(await ScreenQALiveImage.prepare(masked, after: nil))
        #expect(prepared.jpeg.count <= ScreenQALiveImage.maximumBytes)
        let decoded = try #require(UIImage(data: prepared.jpeg)?.cgImage)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let black = UIGraphicsImageRenderer(size: CGSize(width: decoded.width, height: decoded.height),
                                            format: format).image { context in
            context.cgContext.setFillColor(UIColor.black.cgColor)
            context.cgContext.fill(CGRect(x: 0, y: 0, width: decoded.width, height: decoded.height))
        }
        let blackImage = try #require(black.cgImage)
        let expected = try #require(ScreenQALiveImage.Comparison(blackImage))
        let redacted = try #require(ScreenQALiveImage.Comparison(decoded))
        #expect(!redacted.differs(from: expected))
        #expect(try #require(ScreenQALiveImage.Comparison(unmasked)).differs(from: expected))
    }

    @Test func keepsLatestFrameAndAcceptedBaselineAcrossUploadFailure() async throws {
        let session = ScreenQALiveSession()
        var image = try canvas(7)
        let intermediate = try canvas(8)
        let latest = try canvas(9)
        let acceptedImage = image
        var attempts: [ScreenQALiveFrame] = []
        var sampleCount = 0
        var releaseUpload: CheckedContinuation<Void, Never>?
        var ended = false
        let configuration = ScreenQALiveSessionConfiguration { _ in
            ScreenQALiveTransport(send: { frame in
                attempts.append(frame)
                if attempts.count == 2 {
                    await withCheckedContinuation { releaseUpload = $0 }
                    throw FixtureError.offline
                }
            }, setMuted: { _, _ in }, end: { _ in ended = true })
        }
        session.start(accountID: "fixture", configuration: configuration,
                      eligible: { true }, context: { context }, capture: { _ in sampleCount += 1; return image })
        defer {
            releaseUpload?.resume()
            session.stop()
        }
        try await waitFor { attempts.count == 1 }
        #expect(attempts.first?.event.sequence == 2)
        image = intermediate
        try await waitFor { releaseUpload != nil }

        image = latest
        let previousSampleCount = sampleCount
        try await waitFor { sampleCount >= previousSampleCount + 2 }
        image = acceptedImage
        let changedSampleCount = sampleCount
        try await waitFor { sampleCount == changedSampleCount + 1 }
        releaseUpload?.resume()
        releaseUpload = nil
        try await waitFor { session.state == .reconnecting }
        try await waitFor { sampleCount >= changedSampleCount + 3 }
        #expect(attempts.count == 2, "a stale pending frame or a reset baseline would send a third frame")

        image = latest
        try await waitFor { attempts.count == 3 }
        let expected = try #require(await ScreenQALiveImage.prepare(latest, after: nil)).jpeg
        #expect(attempts.last?.jpeg == expected)
        #expect(attempts[2].event.sequence > attempts[1].event.sequence)
        #expect(attempts[1].event.elapsedMilliseconds >= attempts[0].event.elapsedMilliseconds + 990)
        #expect(session.state == .live)
        session.stop()
        try await waitFor { ended && session.state == .ready }
    }

    @Test func foregroundInterruptionDiscardsScreenFramesAndResumesOnTheSameTransport() async throws {
        let session = ScreenQALiveSession()
        let original = try canvas(7)
        let interrupted = try canvas(8)
        let queued = try canvas(9)
        var image: CGImage? = original
        var hostIsActive = true
        var ownershipChecks = 0
        var contextChecks = 0
        var samples = 0
        var starts: [UUID] = []
        var offers: [ScreenQALiveFrame] = []
        var accepted: [ScreenQALiveFrame] = []
        var ends: [ScreenQALiveEvent] = []
        var releaseUpload: CheckedContinuation<Void, Never>?
        var interruptedUploadCancelled: Bool?
        let configuration = ScreenQALiveSessionConfiguration { request in
            starts.append(request.id)
            return ScreenQALiveTransport(send: { frame in
                offers.append(frame)
                if offers.count == 2 {
                    await withCheckedContinuation { releaseUpload = $0 }
                    interruptedUploadCancelled = Task.isCancelled
                    try Task.checkCancellation()
                }
                accepted.append(frame)
            }, setMuted: { _, _ in }, end: { ends.append($0) })
        }
        defer { session.stop(); releaseUpload?.resume() }
        session.start(
            accountID: "fixture", configuration: configuration,
            eligible: { ownershipChecks += 1; return true }, isActive: { hostIsActive },
            context: { contextChecks += 1; return context }, capture: { _ in samples += 1; return image })
        try await waitFor { accepted.count == 1 }
        let firstFrame = try #require(accepted.first)
        image = interrupted
        try await waitFor { releaseUpload != nil }
        image = queued
        let beforeQueuedSample = samples
        try await waitFor { samples > beforeQueuedSample }

        session.sceneActivationChanged(.foregroundInactive)
        // An unchanged host renderer can still report active immediately after willDeactivate.
        session.captureEligibilityChanged()
        let samplesAtPause = samples
        let contextsAtPause = contextChecks
        let checksAtPause = ownershipChecks
        try await waitFor { ownershipChecks > checksAtPause }
        #expect(session.state == .live)
        #expect(samples == samplesAtPause)
        #expect(contextChecks == contextsAtPause)
        #expect(offers.count == 2)
        #expect(ends.isEmpty)

        // UIKit can also activate before the host catches up.
        hostIsActive = false
        session.sceneActivationChanged(.foregroundActive)
        let checksAtActivation = ownershipChecks
        try await waitFor { ownershipChecks > checksAtActivation }
        #expect(samples == samplesAtPause)
        #expect(contextChecks == contextsAtPause)
        #expect(offers.count == 2)

        image = nil
        hostIsActive = true
        session.captureEligibilityChanged()
        releaseUpload?.resume()
        releaseUpload = nil
        try await waitFor { interruptedUploadCancelled != nil && samples > samplesAtPause }
        #expect(interruptedUploadCancelled == true)
        #expect(accepted.map(\.event.sequence) == [firstFrame.event.sequence])
        #expect(offers.count == 2)
        #expect(session.state == .live)

        // The first fresh sample can be identical to the last accepted frame.
        image = original
        try await waitFor { accepted.count == 2 }
        let freshFrame = try #require(accepted.last)
        #expect(freshFrame.jpeg == firstFrame.jpeg)
        #expect(freshFrame.event.sequence > offers[1].event.sequence)
        let samplesAfterResume = samples
        try await waitFor { samples >= samplesAfterResume + 3 }
        #expect(offers.count == 3)
        #expect(starts.count == 1)
        #expect(ends.isEmpty)

        session.sceneActivationChanged(.foregroundInactive)
        session.sceneActivationChanged(.background)
        session.sceneActivationChanged(.unattached)
        try await waitFor { session.state == .ready }
        #expect(ends.count == 1)
        #expect(ends.first.map { $0.sequence > freshFrame.event.sequence } == true)
    }

    enum LiveInvalidation: CaseIterable {
        case owner, window, disconnect
    }

    @Test(arguments: LiveInvalidation.allCases)
    func reconnectingSessionStillEndsForInvalidationWhileInactive(_ invalidation: LiveInvalidation) async throws {
        let session = ScreenQALiveSession()
        let window = UIWindow()
        session.window = window
        let (connection, updates) = AsyncStream<ScreenQALiveConnection>.makeStream()
        var ownerIsEligible = true
        var ends = 0
        let configuration = ScreenQALiveSessionConfiguration { _ in
            ScreenQALiveTransport(connection: connection, send: { _ in }, setMuted: { _, _ in }, end: { _ in ends += 1 })
        }
        defer { session.stop(); updates.finish() }
        session.start(accountID: "fixture", configuration: configuration,
                      eligible: { ownerIsEligible }, context: { nil }, capture: { _ in nil })
        try await waitFor { session.state == .live }
        updates.yield(.reconnecting)
        try await waitFor { session.state == .reconnecting }
        session.sceneActivationChanged(.foregroundInactive)
        #expect(session.state == .reconnecting)

        switch invalidation {
        case .owner: ownerIsEligible = false
        case .window: session.window = nil
        case .disconnect: session.sceneActivationChanged(.unattached)
        }
        try await waitFor { session.state == .ready }
        session.sceneActivationChanged(.foregroundActive)
        #expect(session.state == .ready)
        #expect(ends == 1)
        #expect(session.window === (invalidation == .window ? nil : window))
    }

    @Test func connectionAndMuteFollowHostAndLosingEligibilityEndsOnce() async throws {
        let session = ScreenQALiveSession()
        let image = try canvas(7)
        let (connection, updates) = AsyncStream<ScreenQALiveConnection>.makeStream()
        var eligible = true
        var start: ScreenQALiveStart?
        var muted: [(Bool, ScreenQALiveEvent)] = []
        var end: [ScreenQALiveEvent] = []
        var frames: [ScreenQALiveFrame] = []
        let configuration = ScreenQALiveSessionConfiguration { request in
            start = request
            return ScreenQALiveTransport(
                connection: connection, send: { frames.append($0) },
                setMuted: { muted.append(($0, $1)) }, end: { end.append($0) })
        }
        defer { session.stop(); updates.finish() }
        try render(session, name: "ready")
        session.start(accountID: "fixture", configuration: configuration, eligible: { eligible }, context: { context }) {
            _ in image
        }
        #expect(session.state == .connecting)
        try render(session, name: "connecting")
        try await waitFor { session.state == .live && frames.count == 1 }
        try render(session, name: "live", width: 320)
        #expect(start?.accountID == "fixture")
        #expect(start?.event.sequence == 1)
        #expect(frames[0].event.sequence == 2)
        let started = try #require(start).event.capturedAt
        #expect(frames[0].event.capturedAt >= started)
        session.toggleMute()
        try await waitFor { session.isMuted }
        #expect(muted.map(\.0) == [true])
        updates.yield(.reconnecting)
        try await waitFor { session.state == .reconnecting }
        try render(session, name: "reconnecting", width: 320)
        updates.yield(.live)
        try await waitFor { session.state == .live }
        eligible = false
        try await waitFor { session.state == .ready }
        session.stop()
        #expect(end.count == 1)
        #expect(end[0].sequence > muted[0].1.sequence)
        #expect(frames.count == 1)
        #expect(!session.isMuted)
    }

    @Test func lateStartEndsOnCancellationAndFailedStartCanRetry() async throws {
        let session = ScreenQALiveSession()
        var resume: CheckedContinuation<Void, Never>?
        var starts = 0
        var ends = 0
        var captures = 0
        let configuration = ScreenQALiveSessionConfiguration { _ in
            starts += 1
            if starts == 1 { throw FixtureError.offline }
            await withCheckedContinuation { resume = $0 }
            return ScreenQALiveTransport(send: { _ in }, setMuted: { _, _ in }, end: { _ in ends += 1 })
        }
        defer { resume?.resume(); session.stop() }
        let capture: (ScreenQALiveSession.CaptureContext) -> CGImage? = { _ in captures += 1; return nil }
        session.start(accountID: "fixture", configuration: configuration,
                      eligible: { true }, context: { context }, capture: capture)
        try await waitFor { session.state == .error }
        try render(session, name: "error")
        session.start(accountID: "fixture", configuration: configuration,
                      eligible: { true }, context: { context }, capture: capture)
        try await waitFor { resume != nil }
        session.sceneActivationChanged(.foregroundInactive)
        #expect(session.state == .stopping)
        try render(session, name: "stopping")
        resume?.resume()
        resume = nil
        try await waitFor { session.state == .ready }
        #expect(starts == 2)
        #expect(ends == 1)
        #expect(captures == 0)
    }

    @Test func defaultConfigurationKeepsLiveQAOptIn() {
        let configuration = ScreenQAConfiguration(
            appName: "Fixture", accountID: "fixture", isAvailable: true, isForeground: true,
            showsLauncher: true, screenName: "Projects", accessExplanation: "Unavailable",
            send: { _, _, _, _, _, _ in })
        let controller = ScreenQAController(session: makeSession())
        controller.configuration = configuration
        controller.session.useAccount("fixture")
        controller.session.activate()
        controller.startLive()
        #expect(configuration.liveSession == nil)
        #expect(controller.session.isActive)
        #expect(controller.live.state == .ready)
        #expect(!ScreenQALiveSessionConfiguration { _ in throw FixtureError.offline }.enablesPins)
    }

    private final class PinFixture {
        let live = ScreenQALiveSession()
        let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 200, height: 400))
        let target = UIButton(frame: CGRect(x: 5, y: 90, width: 100, height: 140))
        let point = CGPoint(x: 50, y: 200)
        var route = "Projects"
        var excludedRoute: String?
        var policy = ScreenQALiveCapture.allow
        var paused = false
        var eligible = true
        var image: CGImage
        var offers: [ScreenQALiveFrame] = []
        var delivered: [ScreenQALiveFrame] = []
        var ends: [ScreenQALiveEvent] = []
        var pinsAtEnd: [[Int]] = []
        var cancelledSends: [UInt64] = []
        var captures = 0
        var request: ScreenQALiveStart?
        var holdNext = false
        private(set) var release: CheckedContinuation<Void, Never>?

        init(image: CGImage) {
            self.image = image
            window.rootViewController = UIViewController()
            window.rootViewController?.view.addSubview(target)
            target.accessibilityIdentifier = "fixture-private-identifier"
            window.isHidden = false
            window.layoutIfNeeded()
            live.window = window
        }

        func start() {
            let configuration = ScreenQALiveSessionConfiguration(enablesPins: true) { request in
                self.request = request
                return ScreenQALiveTransport(send: { frame in
                    self.offers.append(frame)
                    if self.holdNext {
                        self.holdNext = false
                        await withCheckedContinuation { self.release = $0 }
                        if Task.isCancelled { self.cancelledSends.append(frame.event.sequence) }
                        try Task.checkCancellation()
                    }
                    self.delivered.append(frame)
                }, setMuted: { _, _ in }, end: { event in
                    self.pinsAtEnd.append(self.delivered.compactMap(\.pin?.number))
                    self.ends.append(event)
                })
            }
            live.start(
                accountID: "fixture", configuration: configuration, eligible: { self.eligible },
                context: {
                    guard !self.paused, self.policy != .exclude, self.route != self.excludedRoute else { return nil }
                    return .init(screenName: self.route, size: self.window.bounds.size, policy: self.policy)
                },
                pinPolicy: { route, _ in
                    guard !self.paused else { return nil }
                    return route == self.excludedRoute ? .exclude : self.policy
                },
                capture: { _ in self.captures += 1; return self.image })
        }

        func place(at point: CGPoint? = nil) -> Bool {
            live.placePin(at: point ?? self.point, in: window, hitView: target)
        }

        func unblock() {
            let continuation = release
            release = nil
            continuation?.resume()
        }

        func cleanUp() {
            live.stop()
            unblock()
            window.isHidden = true
        }
    }

    @Test func pinnedImageDoesNotSuppressTheSameOrdinaryFrame() async throws {
        let fixture = PinFixture(image: try canvas(7))
        fixture.start()
        defer { fixture.cleanUp() }
        try await waitFor { fixture.delivered.count == 1 }
        fixture.image = try canvas(8)
        #expect(fixture.place())
        try await waitFor { fixture.delivered.count == 3 }
        #expect(fixture.delivered.map(\.pin?.number) == [nil, 1, nil])
        #expect(fixture.delivered[1].jpeg == fixture.delivered[2].jpeg)
        #expect(fixture.delivered[0].jpeg != fixture.delivered[2].jpeg)
    }

    @Test func pinsKeepTheirImagesAndOrderWhileTheTransportIsSlow() async throws {
        let original = try canvas(7)
        let fixture = PinFixture(image: original)
        fixture.holdNext = true
        fixture.start()
        defer { fixture.cleanUp() }
        try await waitFor { fixture.release != nil }
        #expect(fixture.offers.map(\.pin) == [nil])
        for _ in 1...8 { #expect(fixture.place()) }
        #expect(!fixture.place(), "a full priority queue must decline the press")
        #expect(fixture.live.markers.map(\.id) == Array(1...8))
        fixture.route = "Details"
        fixture.image = try canvas(8)
        fixture.live.refreshPinUploads()
        #expect(fixture.live.markers.isEmpty)
        fixture.unblock()
        try await waitFor { fixture.delivered.compactMap(\.pin).count == 8 }

        let pinned = fixture.delivered.filter { $0.pin != nil }
        #expect(pinned.compactMap(\.pin?.number) == Array(1...8))
        #expect(pinned.allSatisfy { $0.jpeg == fixture.delivered[0].jpeg })
        let start = try #require(fixture.request?.event)
        let sequences = pinned.map(\.event.sequence)
        let firstSequence = try #require(sequences.first)
        #expect(firstSequence > fixture.delivered[0].event.sequence)
        #expect(sequences == (0..<8).map { firstSequence + UInt64($0) })
        #expect(pinned.allSatisfy { $0.event.capturedAt >= start.capturedAt })
        #expect(pinned.map(\.event.elapsedMilliseconds) == pinned.map(\.event.elapsedMilliseconds).sorted())
        let pin = try #require(pinned.first?.pin)
        #expect(pin == ScreenQALivePin(number: 1, pinX: 0.25, pinY: 0.5, screenID: "Projects",
                                      elementClass: "UIButton"))
        #expect(fixture.place())
        try await waitFor { fixture.delivered.contains { $0.pin?.number == 9 } }
        #expect(fixture.delivered.first { $0.pin?.number == 9 }?.pin?.screenID == "Details")
    }

    enum PinPause: CaseIterable { case scene, manual, owner, policy }

    @Test func hangUpDeliversTheFrozenPinBeforeEnd() async throws {
        let fixture = PinFixture(image: try canvas(7))
        fixture.holdNext = true
        fixture.start()
        defer { fixture.cleanUp() }
        try await waitFor { fixture.release != nil }
        let ordinary = try #require(fixture.offers.first)
        try #require(fixture.place())
        fixture.image = try canvas(8)
        fixture.live.hangUp()
        #expect(fixture.live.state == .stopping)
        #expect(fixture.live.markers.isEmpty)
        #expect(!fixture.place())

        fixture.holdNext = true
        fixture.unblock()
        try await waitFor { fixture.release != nil || !fixture.ends.isEmpty }
        #expect(fixture.ends.isEmpty, "end must wait for the held pin send")
        #expect(fixture.cancelledSends == [ordinary.event.sequence])
        let pin = try #require(fixture.offers.first { $0.pin != nil })
        #expect(pin.pin?.number == 1)
        #expect(pin.jpeg == ordinary.jpeg)
        #expect(fixture.live.state == .stopping)
        fixture.unblock()

        try await waitFor { fixture.live.state == .ready }
        #expect(fixture.pinsAtEnd == [[1]])
        #expect(fixture.ends.map(\.sequence) == [pin.event.sequence + 1])
        #expect(fixture.offers.map(\.pin?.number) == [nil, 1])
    }

    @Test func hangUpKeepsAcceptedPinsWhenTheCurrentRouteIsExcluded() async throws {
        let fixture = PinFixture(image: try canvas(7))
        fixture.excludedRoute = "Excluded"
        fixture.holdNext = true
        fixture.start()
        defer { fixture.cleanUp() }
        try await waitFor { fixture.release != nil }
        try #require(fixture.place())
        fixture.route = "Excluded"
        fixture.live.refreshPinUploads()

        fixture.live.hangUp()
        fixture.unblock()
        try await waitFor { fixture.live.state == .ready }
        #expect(fixture.pinsAtEnd == [[1]])
        #expect(fixture.delivered.first?.pin?.screenID == "Projects")
    }

    @Test func hangUpEndsAtTheDeadlineWithAPinStillHeld() async throws {
        let fixture = PinFixture(image: try canvas(7))
        fixture.start()
        defer { fixture.cleanUp() }
        try await waitFor { fixture.delivered.count == 1 }
        fixture.holdNext = true
        try #require(fixture.place())
        try await waitFor { fixture.release != nil }
        let pin = try #require(fixture.offers.last)
        let captures = fixture.captures
        let started = ContinuousClock.now
        fixture.live.hangUp()
        try await waitFor { fixture.live.state == .ready }
        let elapsed = started.duration(to: .now)
        #expect(elapsed >= .seconds(1) && elapsed < .seconds(2))
        #expect(fixture.captures == captures)
        #expect(fixture.pinsAtEnd == [[]])
        fixture.unblock()
        try await waitFor { fixture.cancelledSends == [pin.event.sequence] }
        #expect(fixture.delivered.map(\.pin?.number) == [nil])
    }

    @Test(arguments: PinPause.allCases)
    func hangUpCancelsHeldAndQueuedPinsOnInterruption(pause: PinPause) async throws {
        let fixture = PinFixture(image: try canvas(7))
        fixture.start()
        defer { fixture.cleanUp() }
        try await waitFor { fixture.delivered.count == 1 }
        fixture.holdNext = true
        try #require(fixture.place())
        try await waitFor { fixture.release != nil }
        let held = try #require(fixture.offers.last)
        try #require(fixture.place())
        fixture.live.hangUp()
        await Task.yield()
        try #require(fixture.ends.isEmpty)

        switch pause {
        case .scene: fixture.live.sceneActivationChanged(.foregroundInactive)
        case .manual: fixture.paused = true
        case .owner: fixture.eligible = false; fixture.live.captureEligibilityChanged()
        case .policy: fixture.policy = .exclude
        }
        fixture.live.refreshPinUploads()
        fixture.unblock()
        try await waitFor { fixture.live.state == .ready && fixture.cancelledSends == [held.event.sequence] }
        #expect(fixture.pinsAtEnd == [[]])
        #expect(fixture.offers.map(\.pin?.number) == [nil, 1])
        #expect(fixture.delivered.map(\.pin?.number) == [nil])
    }

    @Test(arguments: PinPause.allCases)
    func pinWorkCancelsAtTheCaptureBoundary(pause: PinPause) async throws {
        let fixture = PinFixture(image: try canvas(7))
        fixture.start()
        defer { fixture.cleanUp() }
        try await waitFor { fixture.delivered.count == 1 }
        fixture.holdNext = true
        #expect(fixture.place())
        try await waitFor { fixture.release != nil }
        #expect(fixture.place())
        switch pause {
        case .scene: fixture.live.sceneActivationChanged(.foregroundInactive)
        case .manual: fixture.paused = true
        case .owner:
            fixture.eligible = false
            fixture.live.captureEligibilityChanged()
        case .policy: fixture.policy = .exclude
        }
        fixture.live.refreshPinUploads()
        #expect(fixture.live.markers.isEmpty)
        #expect(!fixture.place())
        fixture.unblock()
        if pause == .owner {
            try await waitFor { fixture.live.state == .ready }
            fixture.eligible = true
            fixture.start()
        } else {
            fixture.paused = false
            fixture.policy = .allow
            fixture.live.sceneActivationChanged(.foregroundActive)
        }
        try await waitFor { fixture.live.state == .live }
        #expect(fixture.place())
        let expectedNumber = pause == .owner ? 1 : 3
        try await waitFor { fixture.delivered.compactMap(\.pin?.number) == [expectedNumber] }
        #expect(fixture.offers.compactMap(\.pin?.number) == [1, expectedNumber])
    }

    @Test func maskedPressesAndTextEditingLeaveTheSequenceUnused() async throws {
        let fixture = PinFixture(image: try canvas(7))
        fixture.policy = .mask([CGRect(x: 40, y: 190, width: 20, height: 20)])
        fixture.start()
        defer { fixture.cleanUp() }
        try await waitFor { fixture.delivered.count == 1 }
        #expect(!fixture.place())
        let allowedPoint = CGPoint(x: 20, y: 160)
        let text = UITextField(frame: fixture.target.frame)
        fixture.window.rootViewController?.view.addSubview(text)
        #expect(!fixture.live.placePin(at: allowedPoint, in: fixture.window, hitView: text))
        text.removeFromSuperview()
        #expect(fixture.place(at: allowedPoint))
        try await waitFor { fixture.delivered.count == 2 }
        #expect(fixture.delivered.last?.pin
                == ScreenQALivePin(number: 1, pinX: 0.1, pinY: 0.4, screenID: "Projects", elementClass: nil))

        fixture.target.removeFromSuperview()
        fixture.live.refreshPinUploads()
        #expect(fixture.live.markers.isEmpty)
    }

    @Test func pinIdentifiersEnforceTheReceiverLimitInUTF16() {
        let nonBMP = "\u{1F4CC}"
        let sixtyPins = String(repeating: nonBMP, count: 60)
        #expect(ScreenQALivePin.bounded("  \(sixtyPins)\(nonBMP)  ") == sixtyPins)
        #expect(ScreenQALivePin.bounded("Projects\u{200D}Details") == nil)
        #expect(ScreenQALivePin.bounded("  ") == nil)
    }
}
