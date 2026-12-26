import Foundation

/// Short spoken references to a project's full Screen QA session UUIDs.
@MainActor
public struct ScreenQABatchReferences {
    /// Atomically bind the candidate to (account, session) across the project. Return that
    /// binding, including a prior binding on retry, or nil only for a collision. Throw on
    /// storage or authentication failure. The host must authorize the account itself.
    public typealias Reserve = @MainActor (
        _ accountID: String, _ sessionID: String, _ candidate: String
    ) async throws -> String?

    private let projectPrefix: String
    private let reserve: Reserve
    private static let letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    private static let alphabet = Array(letters + "0123456789")

    /// Use the roadmap prefix in morpheus.json.
    public init(projectPrefix: String, reserve: @escaping Reserve) {
        self.projectPrefix = projectPrefix
        self.reserve = reserve
    }

    func reference(accountID: String, sessionID: String, isCurrent: () -> Bool) async throws -> String {
        // Swift canonical equivalence treats the Kelvin sign as K. Registry keys are ASCII bytes.
        guard (2...4).contains(projectPrefix.count),
              projectPrefix.allSatisfy({ $0.isASCII && Self.letters.contains($0) }) else {
            throw ReservationError.invalid
        }
        let stem = projectPrefix + "-QA-"
        for _ in 0..<8 {
            guard isCurrent() else { throw CancellationError() }
            let candidate = stem + String((0..<3).map { _ in Self.alphabet.randomElement()! })
            guard let saved = try await reserve(accountID, sessionID, candidate) else { continue }
            guard saved.allSatisfy(\.isASCII), saved.hasPrefix(stem), saved.count == stem.count + 3,
                  saved.suffix(3).allSatisfy(Self.alphabet.contains) else {
                throw ReservationError.invalid
            }
            return saved
        }
        throw ReservationError.exhausted
    }

    nonisolated enum ReservationError: LocalizedError {
        case invalid, exhausted

        var errorDescription: String? {
            switch self {
            case .invalid: "Invalid QA batch ID or project prefix. Check the app’s QA configuration."
            case .exhausted: "Couldn’t reserve a unique QA batch ID. Try sending again."
            }
        }
    }
}
