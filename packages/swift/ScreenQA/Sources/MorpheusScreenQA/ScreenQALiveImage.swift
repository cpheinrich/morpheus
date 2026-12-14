import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

nonisolated struct ScreenQALiveImage: Sendable {
    static let maximumEdge = 1024
    static let maximumBytes = 350_000
    let image: CGImage
    let comparison: Comparison

    init?(_ source: CGImage) {
        guard let comparison = Comparison(source) else { return nil }
        self.image = source
        self.comparison = comparison
    }

    @concurrent static func prepare(_ image: CGImage, after previous: Comparison?) async -> (
        jpeg: Data, comparison: Comparison
    )? {
        guard !Task.isCancelled, let image = Self(image),
            previous.map({ image.comparison.differs(from: $0) }) ?? true,
            !Task.isCancelled, let jpeg = image.jpeg()
        else { return nil }
        return (jpeg, image.comparison)
    }

    func jpeg() -> Data? {
        for quality in [0.72, 0.5, 0.3, 0.15, 0.05] {
            let data = NSMutableData()
            guard let destination = CGImageDestinationCreateWithData(data, UTType.jpeg.identifier as CFString, 1, nil)
            else { return nil }
            CGImageDestinationAddImage(
                destination, image, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
            if CGImageDestinationFinalize(destination), (1...Self.maximumBytes).contains(data.length) {
                return data as Data
            }
        }
        return nil
    }

    nonisolated struct Comparison: Sendable {
        let width: Int
        let height: Int
        private let pixels: [UInt8]

        init?(_ image: CGImage) {
            let scale = min(1, 512 / Double(max(image.width, image.height)))
            let width = max(1, Int((Double(image.width) * scale).rounded(.down)))
            let height = max(1, Int((Double(image.height) * scale).rounded(.down)))
            var pixels = [UInt8](repeating: 0, count: width * height * 4)
            let drewImage = pixels.withUnsafeMutableBytes { bytes in
                guard let context = CGContext(
                    data: bytes.baseAddress, width: width, height: height, bitsPerComponent: 8,
                    bytesPerRow: width * 4, space: CGColorSpaceCreateDeviceRGB(),
                    bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
                else { return false }
                context.interpolationQuality = .medium
                context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
                return true
            }
            guard drewImage else { return nil }
            self.width = width
            self.height = height
            self.pixels = pixels
        }

        func differs(from prior: Comparison) -> Bool {
            guard width == prior.width, height == prior.height else { return true }
            guard pixels != prior.pixels else { return false }
            // A few distinct pixels within one 16px tile can be an updated label or counter.
            // A channel delta threshold avoids sending insignificant rendering noise.
            let columns = (width + 15) / 16
            var changed = [UInt8](repeating: 0, count: columns * ((height + 15) / 16))
            for y in 0..<height {
                for x in 0..<width {
                    let pixel = (y * width + x) * 4
                    guard materiallyDiffers(at: pixel, from: prior) else { continue }
                    let tile = (y / 16) * columns + x / 16
                    changed[tile] += 1
                    if changed[tile] == 4 { return true }
                }
            }
            return false
        }

        private func materiallyDiffers(at i: Int, from prior: Comparison) -> Bool {
            abs(Int(pixels[i]) - Int(prior.pixels[i])) >= 24
                || abs(Int(pixels[i + 1]) - Int(prior.pixels[i + 1])) >= 24
                || abs(Int(pixels[i + 2]) - Int(prior.pixels[i + 2])) >= 24
        }
    }
}
