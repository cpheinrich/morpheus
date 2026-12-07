import CoreGraphics
import Foundation

/// A wall-clock instant (serialize in UTC), together with time and order within this session.
public nonisolated struct ScreenQALiveEvent: Sendable {
    public let capturedAt: Date
    public let elapsedMilliseconds: Int64
    public let sequence: UInt64
}

public nonisolated struct ScreenQALiveStart: Sendable {
    public let id: UUID
    public let accountID: String
    public let event: ScreenQALiveEvent
}

public nonisolated struct ScreenQALiveFrame: Sendable {
    public let event: ScreenQALiveEvent
    public let jpeg: Data
    public let pixelWidth: Int
    public let pixelHeight: Int
    public let pin: ScreenQALivePin?
}

/// A numbered annotation on this frame, in top-left-origin coordinates normalized to its JPEG.
public nonisolated struct ScreenQALivePin: Sendable, Equatable {
    public let number: Int
    public let pinX: Double
    public let pinY: Double
    /// The host's stable, non-personal screen name.
    public let screenID: String
    public let elementClass: String?

    static func bounded(_ value: String) -> String? {
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, !trimmed.unicodeScalars.contains(where: isUnsafe) else { return nil }
        var units = 0
        let prefix = trimmed.unicodeScalars.prefix { scalar in
            units += scalar.value > 0xffff ? 2 : 1
            return units <= 120
        }
        return String(prefix).trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func isUnsafe(_ scalar: Unicode.Scalar) -> Bool {
        switch scalar.properties.generalCategory {
        case .control, .format, .surrogate, .privateUse, .unassigned: true
        default: false
        }
    }
}

public nonisolated enum ScreenQALiveConnection: Sendable {
    case live, reconnecting, failed
}

public nonisolated enum ScreenQALiveCapture: Sendable, Equatable {
    case allow
    case exclude
    /// Opaque black masks in window points, with the origin at the top left of the window bounds.
    case mask([CGRect])
}

/// The operations for one connected session. The host owns audio, storage and reconnection.
public struct ScreenQALiveTransport {
    public var connection: AsyncStream<ScreenQALiveConnection>?
    public var send: @MainActor (ScreenQALiveFrame) async throws -> Void
    public var setMuted: @MainActor (Bool, ScreenQALiveEvent) async throws -> Void
    public var end: @MainActor (ScreenQALiveEvent) async -> Void

    public init(
        connection: AsyncStream<ScreenQALiveConnection>? = nil,
        send: @escaping @MainActor (ScreenQALiveFrame) async throws -> Void,
        setMuted: @escaping @MainActor (Bool, ScreenQALiveEvent) async throws -> Void,
        end: @escaping @MainActor (ScreenQALiveEvent) async -> Void
    ) {
        self.connection = connection
        self.send = send
        self.setMuted = setMuted
        self.end = end
    }
}

public struct ScreenQALiveSessionConfiguration {
    public var isAvailable: Bool
    /// Enables a deliberate long press to annotate a live frame. Supply non-personal route names.
    public var enablesPins: Bool
    public var capture: @MainActor (_ screenName: String, _ windowSize: CGSize) -> ScreenQALiveCapture
    public var start: @MainActor (ScreenQALiveStart) async throws -> ScreenQALiveTransport
    /// Prepares authorization after a Live button tap. Await any system permission prompt and
    /// return true when ready. The package waits for the original scene to become active again.
    public var canStart: (@MainActor () async -> Bool)? = nil

    public init(
        isAvailable: Bool = true,
        capture: @escaping @MainActor (String, CGSize) -> ScreenQALiveCapture = { _, _ in .allow },
        start: @escaping @MainActor (ScreenQALiveStart) async throws -> ScreenQALiveTransport
    ) {
        self.init(isAvailable: isAvailable, enablesPins: false, capture: capture, start: start)
    }

    public init(
        isAvailable: Bool = true,
        enablesPins: Bool,
        capture: @escaping @MainActor (String, CGSize) -> ScreenQALiveCapture = { _, _ in .allow },
        start: @escaping @MainActor (ScreenQALiveStart) async throws -> ScreenQALiveTransport
    ) {
        self.isAvailable = isAvailable
        self.enablesPins = enablesPins
        self.capture = capture
        self.start = start
    }
}
