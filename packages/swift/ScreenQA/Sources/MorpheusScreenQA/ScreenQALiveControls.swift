import SwiftUI
import UIKit

struct ScreenQALiveControls: View {
    static let pillHeight: CGFloat = 34
    @ObservedObject var session: ScreenQALiveSession
    let onStart: () -> Void

    private var canStart: Bool { session.state == .ready || session.state == .error }
    private var canMute: Bool { session.state == .live || session.state == .reconnecting }

    var body: some View {
        Button(action: canStart ? onStart : session.hangUp) {
            VStack(spacing: 1) {
                Image(systemName: canStart ? "phone.fill" : "phone.down.fill")
                    .font(.system(size: 14, weight: .semibold))
                if let status {
                    Text(status).font(.system(size: 9, weight: .semibold))
                }
            }
            .frame(width: status == nil ? 44 : 71, height: 44)
            .foregroundStyle(Color(uiColor: ScreenCommentToolbar.pillForeground))
            .background { pill }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(session.state == .stopping)
        .accessibilityLabel(canStart ? (session.state == .error ? "Retry Live QA" : "Start Live QA") : "Stop Live QA")
        .accessibilityValue(status ?? "Ready")
        .accessibilityIdentifier(canStart ? "startLiveScreenQA" : "stopLiveScreenQA")
        if canMute {
            Button(action: session.toggleMute) {
                Image(systemName: session.isMuted ? "mic.slash.fill" : "mic.fill")
                    .font(.system(size: 16, weight: .semibold))
                    .frame(width: 44, height: 44)
                    .foregroundStyle(Color(uiColor: ScreenCommentToolbar.pillForeground))
                    .background { pill }
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(session.isChangingMute)
            .accessibilityLabel(session.isMuted ? "Unmute microphone" : "Mute microphone")
            .accessibilityValue(session.isMuted ? "Muted" : "Unmuted")
            .accessibilityIdentifier("muteLiveScreenQA")
        }
    }

    private var pill: some View {
        Capsule().fill(Color(uiColor: ScreenCommentToolbar.pillBackground)).padding(.vertical, (ScreenCommentLauncher.size - Self.pillHeight) / 2)
    }

    private var status: String? {
        switch session.state {
        case .ready: nil
        case .connecting: "Connecting"
        case .live: "Live"
        case .reconnecting: "Reconnecting"
        case .stopping: "Stopping"
        case .error: "Call failed"
        }
    }
}
