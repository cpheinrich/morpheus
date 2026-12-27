import MorpheusScreenQA
import SwiftUI

@main
struct SampleApp: App {
    @Environment(\.scenePhase) private var phase
    @StateObject private var qa = ScreenQAController(session: ScreenCommentSession(appName: "Sample"))

    // This fixture never grants access to a real service.
    private var accountID: String? {
        #if DEBUG && targetEnvironment(simulator)
        if CommandLine.arguments.contains("--sample-qa") { return "sample-tester" }
        #endif
        return nil
    }

    var body: some Scene {
        WindowGroup {
            let configuration = ScreenQAConfiguration(
                appName: "Sample",
                accountID: accountID,
                isAvailable: accountID != nil,
                isForeground: phase == .active,
                showsLauncher: accountID != nil,
                screenName: "Library",
                send: { _, _, _, _, _, _ in throw URLError(.notConnectedToInternet) }
            )
            ScreenQAHost(controller: qa, configuration: configuration) {
                NavigationStack {
                    List {
                        Section {
                            Label("Saved locally", systemImage: "bookmark")
                        } footer: {
                            Text("This example works offline. QA comments stay on this device.")
                        }
                    }
                    .navigationTitle("Library")
                }
            }
        }
    }
}
