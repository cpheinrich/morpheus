import SwiftUI

/// The themed notes field used by Screen Comments and other QA review screens.
public struct ScreenQAReviewNotes: View {
    private let title: String
    private let prompt: String
    private let accessibilityIdentifier: String
    private let theme: ScreenQATheme
    @Binding private var draft: String
    private let isEditable: Bool
    private let dictation: ScreenQAConfiguration.Dictation?
    @Binding private var isDictating: Bool
    @FocusState private var isFocused: Bool
    private var photos: (ScreenQAPhotoAccess, Binding<Bool>)?

    /// The dictation accessory sets `isDictating` so the host can defer submission.
    public init(
        title: String, prompt: String, accessibilityIdentifier: String, theme: ScreenQATheme,
        draft: Binding<String>, isEditable: Bool, dictation: ScreenQAConfiguration.Dictation?,
        isDictating: Binding<Bool>
    ) {
        self.title = title
        self.prompt = prompt
        self.accessibilityIdentifier = accessibilityIdentifier
        self.theme = theme
        self._draft = draft
        self.isEditable = isEditable
        self.dictation = dictation
        self._isDictating = isDictating
    }

    func withPhotos(_ access: ScreenQAPhotoAccess?, importing: Binding<Bool>) -> Self {
        var copy = self
        copy.photos = access.map { ($0, importing) }
        return copy
    }

    @ViewBuilder private var dictationControl: some View {
        if isEditable, let dictation {
            dictation($draft, $isDictating) { isFocused = false }
        }
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(LocalizedStringKey(title)).font(.headline)
            VStack(alignment: .leading, spacing: 6) {
                TextField(LocalizedStringKey(prompt), text: $draft, axis: .vertical)
                    .lineLimit(1...5)
                    .focused($isFocused)
                    .accessibilityLabel(Text(LocalizedStringKey(title)))
                    .accessibilityIdentifier(accessibilityIdentifier)
                if let (access, importing) = photos {
                    ScreenQAPhotoField(
                        access: access, editable: isEditable, pickerDisabled: isDictating, importing: importing
                    ) { dictationControl }
                    .id(access.scope)
                } else {
                    dictationControl
                }
            }
            .padding(10)
            .background(theme.surface, in: RoundedRectangle(cornerRadius: 10))
        }
        .disabled(!isEditable)
    }
}
