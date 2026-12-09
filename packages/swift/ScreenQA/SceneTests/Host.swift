import MorpheusScreenQA
import SwiftUI
import UIKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(
        _ application: UIApplication, configurationForConnecting session: UISceneSession,
        options: UIScene.ConnectionOptions
    ) -> UISceneConfiguration {
        let configuration = UISceneConfiguration(name: nil, sessionRole: session.role)
        configuration.delegateClass = SceneDelegate.self
        return configuration
    }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = AsymmetricSafeAreaWindow(windowScene: scene)
        window.rootViewController = UIHostingController(rootView: ProbeView())
        self.window = window
        window.makeKeyAndVisible()
    }
}

private final class AsymmetricSafeAreaWindow: UIWindow {
    // Add unequal physical insets on a real scene so a symmetric calculation cannot pass.
    override var safeAreaInsets: UIEdgeInsets {
        var insets = super.safeAreaInsets
        insets.left += 12
        insets.right += 30
        return insets
    }
}

private struct ProbeView: View {
    @StateObject private var controller = ScreenQAController(
        session: ScreenCommentSession(folderName: "LauncherSceneProbe"))
    @State private var showsLauncher = true
    private let arguments = ProcessInfo.processInfo.arguments

    var body: some View {
        var configuration = ScreenQAConfiguration(
            appName: "Screen QA Probe", accountID: "fixture", isAvailable: !arguments.contains("--denied"),
            isForeground: true, showsLauncher: showsLauncher, screenName: "Fixture",
            accessExplanation: "Fixture account needs QA access", send: { _, _, _, _, _, _ in })
        configuration.theme.primary = .black
        configuration.theme.colorScheme = .light
        if arguments.contains("--leading") { configuration.inactiveLauncherEdge = .leading }
        return ScreenQAHost(controller: controller, configuration: configuration) {
            ProbeControls(showsLauncher: $showsLauncher)
        }
        .environment(\.layoutDirection, arguments.contains("--rtl") ? .rightToLeft : .leftToRight)
        .preferredColorScheme(.light)
    }
}

private struct ProbeControls: View {
    @Environment(\.screenQAInactiveLauncherLeadingInset) private var leading
    @Environment(\.screenQAInactiveLauncherTrailingInset) private var trailing
    @Binding var showsLauncher: Bool
    @State private var taps = 0

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Spacer()
                Button {
                    taps += 1
                } label: {
                    Image(systemName: "line.3.horizontal.decrease.circle")
                        .font(.title2)
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Host action")
                .accessibilityIdentifier("hostAction")
            }
            .padding(.leading, leading + 8)
            .padding(.trailing, trailing + 35)
            Spacer()
            Text("Host taps: \(taps)")
            Button(showsLauncher ? "Hide launcher" : "Show launcher") { showsLauncher.toggle() }
            Spacer()
        }
        .background(.white)
    }
}
