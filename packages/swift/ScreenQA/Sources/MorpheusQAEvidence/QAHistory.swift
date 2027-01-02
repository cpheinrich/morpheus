import Foundation
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

/// Each host samples only the authorized app surface. Frames never include desktop windows.
public nonisolated struct QAFrame: Codable, Sendable {
    public let capturedAt: String
    public let state: [String: String]
    public let jpegBase64: String?
    public let reason: String?
}

public nonisolated struct QASection: Codable, Sendable {
    public enum Status: String, Codable, Sendable {
        case captured, partial, unavailable, unsupported, disabled, notApplicable
    }
    public let status: Status
    public let data: [String: String]
    public let reason: String?

    public init(_ status: Status, data: [String: String] = [:], reason: String? = nil) {
        self.status = status
        self.data = data
        self.reason = reason
    }
}

public nonisolated struct QAPinEvidence: Codable, Sendable {
    public private(set) var schemaVersion = 1
    public let id: UUID
    public let capturedAt: String
    public let screen: String
    public let sections: [String: QASection]
    public let frames: [QAFrame]

    public func encoded() throws -> Data {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        return try encoder.encode(self)
    }
}

/// The five-slot buffer is intentionally memory-only. A pin freezes a copy for the host's
/// protected draft. No unpinned image survives process exit or a change of owner.
@MainActor public final class QAHistory {
    private var samples: [(Date, QAFrame)] = []
    private var events: [(Date, String)] = []
    private var generation = UUID()
    private var owner: String?
    private var recording = false

    public init() {}

    public func start(owner: String) {
        reset()
        if !owner.isEmpty { self.owner = owner }
    }

    public func reset() {
        generation = UUID()
        samples.removeAll()
        events.removeAll()
        owner = nil
        recording = false
    }

    public func event(_ name: String, at date: Date = Date()) {
        guard owner != nil else { return }
        events.append((date, String(name.prefix(256))))
        events = Array(events.suffix(30))
    }

    /// Dropping a busy tick is preferable to accumulating an unbounded queue of screenshots.
    public func sample(image: CGImage?, state: [String: String], at date: Date = Date()) async {
        guard owner != nil, !recording else { return }
        let token = generation
        recording = true
        let bytes = await Task.detached(priority: .utility) { image.flatMap(Self.jpeg) }.value
        guard token == generation else { return }
        recording = false
        guard !Task.isCancelled else { return }
        let frame = QAFrame(capturedAt: Self.stamp(date), state: state,
                            jpegBase64: bytes?.base64EncodedString(),
                            reason: bytes == nil ? "capture-unavailable" : nil)
        samples.append((date, frame))
        samples = Array(samples.suffix(5))
    }

    public func pin(owner: String, id: UUID, screen: String, at date: Date = Date(),
                    sections: [String: QASection]) -> QAPinEvidence {
        let sameOwner = self.owner == owner
        var result = sections
        let recent = sameOwner ? events.filter { (0...60).contains(date.timeIntervalSince($0.0)) } : []
        if result["timeline"] == nil {
            var timeline: [String: String] = [:]
            for (index, entry) in recent.enumerated() {
                timeline["event" + String(index)] = Self.stamp(entry.0) + " " + entry.1
            }
            result["timeline"] = QASection(sameOwner ? .captured : .unavailable, data: timeline)
        }
        for key in ["device", "configuration", "target", "state", "diagnostics", "screenshot"] where result[key] == nil {
            result[key] = QASection(.unavailable, reason: "collector-unavailable")
        }
        let frames = sameOwner ? samples.filter { (0...5).contains(date.timeIntervalSince($0.0)) }.map { $0.1 } : []
        return QAPinEvidence(id: id, capturedAt: Self.stamp(date), screen: screen, sections: result, frames: frames)
    }

    private static func stamp(_ date: Date) -> String {
        date.ISO8601Format(.iso8601.year().month().day().time(includingFractionalSeconds: true).timeZone(separator: .omitted))
    }

    nonisolated public static func jpeg(_ source: CGImage) -> Data? {
        let scale = min(1, 1024 / Double(max(source.width, source.height)))
        let width = max(1, Int(Double(source.width) * scale))
        let height = max(1, Int(Double(source.height) * scale))
        guard let canvas = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8,
            bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
        else { return nil }
        canvas.draw(source, in: CGRect(x: 0, y: 0, width: width, height: height))
        guard let image = canvas.makeImage() else { return nil }
        for quality in [0.6, 0.35, 0.15] {
            let data = NSMutableData()
            guard let writer = CGImageDestinationCreateWithData(data, UTType.jpeg.identifier as CFString, 1, nil)
            else { return nil }
            CGImageDestinationAddImage(writer, image, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
            if CGImageDestinationFinalize(writer), (1...75_000).contains(data.length) { return data as Data }
        }
        return nil
    }
}
