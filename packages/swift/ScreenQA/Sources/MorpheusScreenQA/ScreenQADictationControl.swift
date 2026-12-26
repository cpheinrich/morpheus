import SwiftUI

/// Standard controls for host recorders. Supply elapsed seconds from the audio clock when available.
public struct ScreenQADictationControl: View {
    public enum Phase: Equatable {
        case idle, opening, recording, transcribing
    }

    let phase: Phase
    let elapsed: Int?
    let start: () -> Void
    let stop: () -> Void
    @State private var began = Date()
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    public init(phase: Phase, elapsed: Int? = nil, start: @escaping () -> Void, stop: @escaping () -> Void) {
        self.phase = phase
        self.elapsed = elapsed
        self.start = start
        self.stop = stop
    }

    public var body: some View {
        HStack(spacing: 6) {
            switch phase {
            case .idle:
                Button(action: start) { icon("mic") }
                    .accessibilityLabel("Start dictation")
                    .accessibilityIdentifier("startDictation")
            case .opening, .transcribing:
                ProgressView().controlSize(.small)
                Text(phase == .opening ? "Opening microphone…" : "Transcribing…")
                    .font(.subheadline).accessibilityIdentifier("dictationProgress")
            case .recording:
                waveform
                TimelineView(.periodic(from: began, by: 1)) { tick in
                    let seconds = max(0, elapsed ?? Int(tick.date.timeIntervalSince(began)))
                    let clock = String(format: "%d:%02d", seconds / 60, seconds % 60)
                    Text(clock).monospacedDigit().foregroundStyle(.red)
                        .accessibilityLabel("Recording time, \(clock)")
                        .accessibilityIdentifier("pinnedDictationElapsed")
                }
                Button(action: stop) {
                    icon("stop.fill").foregroundStyle(.red)
                        .background(Circle().fill(.red.opacity(0.09)).frame(width: 32, height: 32))
                }
                .accessibilityLabel("Stop recording")
                .accessibilityIdentifier("stopDictation")
            }
        }
        .buttonStyle(.plain)
        .onChange(of: phase) { if phase == .recording { began = Date() } }
    }

    private func icon(_ name: String) -> some View {
        Image(systemName: name).font(.body.weight(.semibold))
            .frame(width: 44, height: 44).contentShape(Rectangle())
    }

    private var waveform: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 24, paused: reduceMotion)) { tick in
            let time = tick.date.timeIntervalSinceReferenceDate
            HStack(spacing: 2) {
                ForEach(0..<5) { bar in
                    Capsule().frame(width: 2, height: height(bar, time))
                }
            }
            .frame(width: 19, height: 18).foregroundStyle(.red)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Recording waveform")
            .accessibilityValue(String(Int(height(2, time) * 10)))
            .accessibilityIdentifier("dictationWaveform")
        }
    }

    private func height(_ bar: Int, _ time: Double) -> CGFloat {
        if reduceMotion { return [6, 10, 15, 10, 6][bar] }
        let index = Double(bar)
        let wave = 0.5 + 0.5 * sin(time * 2.8 - index * 0.95)
        let envelope = 0.75 + 0.25 * sin(time * 1.2 + index * 0.6)
        return 4 + (13 - 2 * abs(index - 2)) * wave * envelope
    }
}
