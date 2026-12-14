import CoreTransferable
import ImageIO
import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

struct ScreenQAPhotoAccess {
    let session: ScreenCommentSession
    let scope: ScreenQAPhotoScope
    let identifier: String
}

struct ScreenQAPhotoField<Controls: View>: View {
    @ObservedObject private var session: ScreenCommentSession
    let access: ScreenQAPhotoAccess
    let editable: Bool
    let pickerDisabled: Bool
    @Binding var importing: Bool
    @ViewBuilder var controls: () -> Controls
    @State private var selection: [PhotosPickerItem] = []
    @State private var error: String?

    init(
        access: ScreenQAPhotoAccess, editable: Bool, pickerDisabled: Bool, importing: Binding<Bool>,
        @ViewBuilder controls: @escaping () -> Controls
    ) {
        self.access = access
        session = access.session
        self.editable = editable
        self.pickerDisabled = pickerDisabled
        _importing = importing
        self.controls = controls
    }

    private var ids: [UUID] { session.photoIDs(in: access.scope) }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            if !ids.isEmpty { thumbnails }
            if let error { Text(error).font(.footnote).foregroundStyle(.red) }
            HStack(alignment: .bottom, spacing: 6) {
                if editable {
                    PhotosPicker(
                        selection: $selection, maxSelectionCount: max(1, ScreenQAAttachedPhotos.limitPerField - ids.count),
                        selectionBehavior: .ordered, matching: .images
                    ) {
                        Image(systemName: "photo.on.rectangle.angled")
                            .frame(width: 44, height: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.borderless)
                    .accessibilityLabel("Attach photos")
                    .accessibilityIdentifier(access.identifier)
                    .disabled(pickerDisabled || importing || ids.count >= ScreenQAAttachedPhotos.limitPerField)
                }
                if importing {
                    ProgressView().accessibilityLabel("Importing photos")
                }
                controls().frame(maxWidth: .infinity, alignment: .trailing)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .onChange(of: selection) { _, value in importing = !value.isEmpty }
        .task(id: selection) { await importPhotos(selection) }
        .onDisappear {
            selection = []
            importing = false
        }
    }

    private var thumbnails: some View {
        HStack(spacing: 8) {
            ForEach(Array(ids.enumerated()), id: \.element) { index, id in
                ZStack(alignment: .topTrailing) {
                    Group {
                        if let image = session.photoImage(id, in: access.scope) {
                            Image(uiImage: image).resizable().scaledToFill()
                        } else {
                            Image(systemName: "photo").foregroundStyle(.secondary)
                        }
                    }
                    .frame(width: 72, height: 62)
                    .clipShape(RoundedRectangle(cornerRadius: 8))
                    .accessibilityLabel("Attached photo \(index + 1)")
                    if editable {
                        Button {
                            do { try session.removePhoto(id, from: access.scope) } catch {
                                self.error = error.localizedDescription
                            }
                        } label: {
                            Image(systemName: "xmark.circle.fill")
                                .symbolRenderingMode(.palette)
                                .foregroundStyle(.white, .black)
                                .frame(width: 32, height: 32, alignment: .topTrailing)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.borderless)
                        .accessibilityLabel("Remove photo \(index + 1)")
                        .disabled(importing)
                    }
                }
            }
        }
    }

    private func importPhotos(_ items: [PhotosPickerItem]) async {
        guard !items.isEmpty else { return }
        error = nil
        defer { if !Task.isCancelled { selection = [] } }
        for item in items {
            do {
                guard let photo = try await item.loadTransferable(type: ScreenQAJPEG.self) else {
                    throw ScreenQAPhotoError.unreadable
                }
                try Task.checkCancellation()
                try session.addPhoto(photo.data, to: access.scope)
            } catch {
                if Task.isCancelled { return }
                self.error = error.localizedDescription
            }
        }
    }
}

private struct ScreenQAJPEG: Transferable {
    let data: Data

    static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(importedContentType: .image) { file in
            try ScreenQAJPEG(data: makeJPEG(at: file.file))
        }
    }

    private static func makeJPEG(at url: URL) throws -> Data {
        let options = [
            kCGImageSourceThumbnailMaxPixelSize: 1600,
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCache: false,
        ] as CFDictionary
        guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
            let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options)
        else { throw ScreenQAPhotoError.unreadable }
        // Encoding the rendered pixels separately omits camera and location metadata.
        for quality in [0.82, 0.65, 0.45] {
            let data = NSMutableData()
            guard let output = CGImageDestinationCreateWithData(data, UTType.jpeg.identifier as CFString, 1, nil)
            else { break }
            CGImageDestinationAddImage(
                output, image, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
            if CGImageDestinationFinalize(output), data.length <= ScreenQAAttachedPhotos.maximumJPEGBytes {
                return data as Data
            }
        }
        throw ScreenQAPhotoError.unreadable
    }
}
