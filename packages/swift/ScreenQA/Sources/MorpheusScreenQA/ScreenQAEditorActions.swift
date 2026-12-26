import SwiftUI

/// Keep host-provided controls independent. Only a missing action opens setup help.
struct ScreenQAEditorActions: View {
    let photos: ScreenQAPhotoAccess?
    let editable: Bool
    @Binding var importing: Bool
    let dictation: ScreenQAConfiguration.Dictation?
    @Binding var text: String
    @Binding var busy: Bool
    let endEditing: () -> Void

    var body: some View {
        if let photos {
            ScreenQAPhotoField(
                access: photos, editable: editable, pickerDisabled: busy, importing: $importing
            ) { microphone }
            .id(photos.scope)
        } else if editable {
            HStack(alignment: .bottom, spacing: 6) {
                ScreenQASetupButton(action: .photos).disabled(busy)
                microphone.frame(maxWidth: .infinity, alignment: .trailing)
            }
        }
    }

    @ViewBuilder private var microphone: some View {
        if editable {
            if let dictation {
                dictation($text, $busy, endEditing)
            } else {
                ScreenQASetupButton(action: .dictation)
            }
        }
    }
}

struct ScreenQASetupButton: View {
    enum Action {
        case photos, dictation

        var message: String {
            switch self {
            case .dictation:
                "To enable dictation, configure an OpenAI API key on your server and connect the app’s dictation accessory to it."
            case .photos:
                "To attach photos, configure sendWithPhotos in ScreenQAConfiguration. If your server uses OpenAI to analyze photos, add an OpenAI API key there."
            }
        }
    }

    let action: Action
    @State private var showingSetup = false

    var body: some View {
        Button { showingSetup = true } label: {
            Image(systemName: action == .photos ? "photo.on.rectangle.angled" : "mic.fill")
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.borderless)
        .accessibilityLabel(action == .photos ? "Attach photos" : "Dictate")
        .alert(action == .photos ? "Set up photo attachments" : "Set up dictation", isPresented: $showingSetup) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(action.message)
        }
    }
}
