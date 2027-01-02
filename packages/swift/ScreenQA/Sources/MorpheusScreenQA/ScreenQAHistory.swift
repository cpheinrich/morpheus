import Foundation
import MorpheusQAEvidence
import UIKit

/// Hosts use the same account-bound transport as the original pin. Publish only after all uploads.
public struct ScreenQASubmission {
    public let ownerID: String
    public let sessionID: String
    public let reference: String
    public let commentIDs: [String]
    public let evidence: [String: Data]
}

extension ScreenQAController {
    var mountedWindow: UIWindow? {
        guard let window = live.window, let scene = window.windowScene,
              ScreenCommentCapture.appWindow(in: scene) === window else { return nil }
        return window
    }

    private var authorizedWindow: UIWindow? {
        guard !capturing, !showingReview, candidate == nil, !session.batchBusy, liveSceneIsActive else { return nil }
        return mountedWindow
    }

    func recordHistory(owner: String?) async {
        guard let owner else { history.reset(); return }
        history.start(owner: owner)
        var previous: String?
        while !Task.isCancelled, let config = configuration, config.accountID == owner,
              config.canComment, session.isActive, config.finalize != nil {
            let tick = ContinuousClock.now
            if let window = authorizedWindow {
                let screen = config.screenName
                if previous != screen { history.event("screen " + screen); previous = screen }
                let policy = config.liveSession?.capture(screen, window.bounds.size) ?? .allow
                if policy == .exclude {
                    history.start(owner: owner)
                } else {
                    var state = config.historyState?() ?? [:]
                    state["screen"] = screen
                    await history.sample(image: ScreenCommentCapture.liveScreen(in: window, policy: policy), state: state)
                }
            }
            do { try await Task.sleep(until: tick + .seconds(1), clock: .continuous) } catch { return }
        }
    }

    func pinContext(_ pin: ScreenQAPinContext, config: ScreenQAConfiguration) -> Data? {
        guard config.finalize != nil, let uid = config.accountID else { return nil }
        let meta = pin.metadata
        let target = pin.target
        let sections: [String: QASection] = [
            "device": QASection(.captured, data: ["os": meta.osVersion, "model": meta.deviceModel,
                "locale": meta.locale, "timezone": TimeZone.current.identifier,
                "width": String(meta.screenWidth), "height": String(meta.screenHeight),
                "scale": String(Double(pin.window.screen.scale)), "textSize": pin.window.traitCollection.preferredContentSizeCategory.rawValue]),
            "configuration": QASection(.captured, data: ["build": meta.buildNumber,
                "version": Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "unknown",
                "theme": pin.window.traitCollection.userInterfaceStyle == .dark ? "dark" : "light"]),
            "target": QASection(target == nil ? .partial : .captured, data: [
                "class": meta.elementClass, "id": meta.elementID ?? "", "anchor": meta.anchorKind,
                "frame": target.map { NSCoder.string(for: $0.convert($0.bounds, to: pin.window)) } ?? "",
                "parent": target?.superview.map { String(describing: type(of: $0)) } ?? "",
                "pinX": String(meta.pinX), "pinY": String(meta.pinY)]),
            "state": QASection(.partial, data: config.historyState?() ?? ["screen": config.screenName]),
            "screenshot": QASection(.captured, data: ["reportID": pin.id.uuidString])
        ]
        return try? history.pin(owner: uid, id: pin.id, screen: config.screenName, at: pin.capturedAt,
                                sections: sections).encoded()
    }
}

extension ScreenCommentSession {
    func contextURL(_ id: String, uid: String) -> URL {
        folderURL(for: uid).appending(path: id + ".context.json")
    }

    func submission(uid: String) throws -> ScreenQASubmission {
        guard let reference = batchReference else { throw ScreenCommentSessionError.draftUnavailable }
        var evidence: [String: Data] = [:]
        for record in records {
            let file = contextURL(record.id, uid: uid)
            if FileManager.default.fileExists(atPath: file.path) { evidence[record.id] = try Data(contentsOf: file) }
        }
        return ScreenQASubmission(ownerID: uid, sessionID: sessionID, reference: reference,
                                  commentIDs: records.map(\.id), evidence: evidence)
    }
}
