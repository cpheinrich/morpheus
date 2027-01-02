import CoreGraphics
import Foundation
import ImageIO
import Testing
import MorpheusQAEvidence

@MainActor struct QAHistoryTests {
    @Test func expiresFramesAndBindsToOwner() async throws {
        let history = QAHistory()
        let start = Date(timeIntervalSince1970: 1_800_000_000)
        history.start(owner: "one")
        history.event("open", at: start)
        for tick in 0...6 {
            await history.sample(image: nil, state: ["tick": String(tick)], at: start.addingTimeInterval(Double(tick)))
        }
        func pin(_ owner: String, _ seconds: Double) -> QAPinEvidence {
            history.pin(owner: owner, id: UUID(), screen: "home", at: start.addingTimeInterval(seconds), sections: [:])
        }
        let frozen = pin("one", 7)
        #expect(frozen.frames.map { $0.state["tick"] } == ["2", "3", "4", "5", "6"])
        #expect(frozen.frames.first?.reason == "capture-unavailable")
        #expect(frozen.sections["timeline"]?.data["event0"]?.hasSuffix(" open") == true)
        #expect(pin("one", 11).frames.count == 1)
        #expect(pin("two", 7).frames.isEmpty)
        #expect(pin("two", 7).sections["timeline"]?.data.isEmpty == true)
        history.reset()
        #expect(pin("one", 7).frames.isEmpty)
        let value = try JSONDecoder().decode(QAPinEvidence.self, from: frozen.encoded())
        #expect(value.schemaVersion == 1)
        #expect(value.frames.count == 5)
        #expect(value.capturedAt == "2027-01-15T08:00:07.000Z")
    }

    @Test func compressesAndDownsizes() throws {
        let context = try #require(CGContext(data: nil, width: 1200, height: 900, bitsPerComponent: 8, bytesPerRow: 0,
            space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue))
        let image = try #require(context.makeImage())
        let bytes = try #require(QAHistory.jpeg(image))
        let source = try #require(CGImageSourceCreateWithData(bytes as CFData, nil))
        let frame = try #require(CGImageSourceCreateImageAtIndex(source, 0, nil))
        #expect(frame.width == 1024)
        #expect(frame.height == 768)
        #expect(bytes.count <= 75_000)
    }
}
