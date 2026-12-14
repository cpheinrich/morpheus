import SwiftUI
import UIKit

@MainActor
struct ScreenQALiveMarker: Identifiable {
    let id: Int
    let point: CGPoint
    let context: ScreenQALiveSession.CaptureContext
    let expiresAt: ContinuousClock.Instant
    private weak var hitView: UIView?
    private let hitFrame: CGRect
    private let windowBounds: CGRect
    private let controllers: [ObjectIdentifier]

    var overlayPoint: CGPoint {
        CGPoint(x: point.x - windowBounds.minX, y: point.y - windowBounds.minY)
    }

    init(
        number: Int, point: CGPoint, context: ScreenQALiveSession.CaptureContext,
        hitView: UIView, window: UIWindow, expiresAt: ContinuousClock.Instant
    ) {
        id = number
        self.point = point
        self.context = context
        self.expiresAt = expiresAt
        self.hitView = hitView
        hitFrame = hitView.convert(hitView.bounds, to: window)
        windowBounds = window.bounds
        controllers = Self.visibleControllers(in: window)
    }

    func isOnOriginalScreen(in window: UIWindow) -> Bool {
        guard window.bounds == windowBounds, let hitView, window.hitTest(point, with: nil) === hitView,
            hitView.convert(hitView.bounds, to: window) == hitFrame
        else { return false }
        return controllers == Self.visibleControllers(in: window)
    }

    static func accepts(hitView: UIView, in window: UIWindow) -> Bool {
        guard hitView.window === window else { return false }
        var ancestor: UIView? = hitView
        while let view = ancestor, view !== window {
            // Preserve the system's text selection and editing gestures.
            if view is UITextField || view is UITextView { return false }
            ancestor = view.superview
        }
        return true
    }

    private static func visibleControllers(in window: UIWindow) -> [ObjectIdentifier] {
        var controller = window.rootViewController
        var result: [ObjectIdentifier] = []
        while let current = controller, result.count < 12 {
            result.append(ObjectIdentifier(current))
            controller = current.presentedViewController
                ?? (current as? UINavigationController)?.topViewController
                ?? (current as? UITabBarController)?.selectedViewController
        }
        return result
    }
}

struct ScreenQALiveMarkers: View {
    @ObservedObject var live: ScreenQALiveSession
    let theme: ScreenQATheme

    var body: some View {
        GeometryReader { overlay in
            ZStack {
                ForEach(live.markers) { marker in
                    let point = marker.overlayPoint
                    // The positioned badge fills the overlay's layout bounds.
                    let anchor = UnitPoint(x: point.x / max(1, overlay.size.width),
                                           y: point.y / max(1, overlay.size.height))
                    ScreenCommentPinBadge(theme: theme, number: marker.id)
                        .scaleEffect(0.7)
                        .accessibilityElement(children: .ignore)
                        .accessibilityLabel("Pin \(marker.id)")
                        .accessibilityIdentifier("screenQALivePin-\(marker.id)")
                        .position(x: point.x, y: point.y - 13)
                        .transition(.scale(scale: 0.01, anchor: anchor))
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .allowsHitTesting(false)
    }
}
