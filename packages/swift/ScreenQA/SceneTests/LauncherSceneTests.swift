import XCTest

final class LauncherSceneTests: XCTestCase {
    override func setUp() {
        super.setUp()
        continueAfterFailure = false
    }

    func testDefaultLauncherAndToolbarSwap() {
        checkActivation(arguments: [], onLeft: false, name: "default")
    }

    func testLeadingLauncherAndToolbarSwap() {
        checkActivation(arguments: ["--leading"], onLeft: true, name: "leading-ltr")
    }

    func testLeadingLauncherMirrorsInRightToLeft() {
        checkActivation(arguments: ["--leading", "--rtl"], onLeft: false, name: "leading-rtl")
    }

    func testDeniedLauncherShowsExplanationAndStaysIdle() {
        let app = launch(arguments: ["--leading", "--denied"])
        let target = checkIdle(app, onLeft: true)
        tap(app, target)
        let alert = app.alerts["Screen comments"]
        XCTAssertTrue(alert.waitForExistence(timeout: 5))
        XCTAssertTrue(alert.staticTexts["Fixture account needs QA access"].exists)
        screenshot("denied")
        alert.buttons["OK"].tap()
        _ = checkIdle(app, onLeft: true)
    }

    func testHidingLauncherRemovesHitTargetAndReservation() {
        let app = launch(arguments: [])
        _ = checkIdle(app, onLeft: false)
        let launcher = app.buttons["screenCommentLauncher"]
        let oldTarget = launcher.frame
        let hostAction = app.buttons["hostAction"]
        let reservedX = hostAction.frame.midX
        app.buttons["Hide launcher"].tap()
        XCTAssertTrue(app.buttons["Show launcher"].waitForExistence(timeout: 5))
        XCTAssertTrue(launcher.waitForNonExistence(timeout: 5))
        XCTAssertEqual(hostAction.frame.midX - reservedX, 79, accuracy: 1)
        let sharedArea = hostAction.frame.intersection(oldTarget)
        XCTAssertFalse(sharedArea.isEmpty)
        tap(app, CGPoint(x: sharedArea.midX, y: sharedArea.midY))
        XCTAssertTrue(app.staticTexts["Host taps: 1"].exists)
        XCTAssertFalse(app.buttons["reviewScreenComments"].exists)
        screenshot("hidden")
        app.buttons["Show launcher"].tap()
        _ = checkIdle(app, onLeft: false)
    }

    private func launch(arguments: [String]) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = arguments
        app.launch()
        return app
    }

    private func checkIdle(_ app: XCUIApplication, onLeft: Bool) -> CGPoint {
        let launcher = app.buttons["screenCommentLauncher"]
        XCTAssertTrue(launcher.waitForExistence(timeout: 5))
        XCTAssertTrue(launcher.isHittable)
        let frame = launcher.frame
        // Portrait iPhone has zero hardware side insets. The fixture adds 12 left and 30 right.
        let x = onLeft ? app.frame.minX + 47 : app.frame.maxX - 109
        XCTAssertEqual(frame.minX, x, accuracy: 1)
        XCTAssertEqual(frame.width, 44, accuracy: 1)
        XCTAssertEqual(frame.height, 44, accuracy: 1)
        XCTAssertEqual(frame.midY, app.buttons["hostAction"].frame.midY, accuracy: 1)
        XCTAssertFalse(app.buttons["reviewScreenComments"].exists)
        return CGPoint(x: x + 22, y: frame.midY)
    }

    private func checkActivation(arguments: [String], onLeft: Bool, name: String) {
        let app = launch(arguments: arguments)
        let target = checkIdle(app, onLeft: onLeft)
        let hostAction = app.buttons["hostAction"]
        XCTAssertTrue(hostAction.isHittable)
        XCTAssertFalse(hostAction.frame.intersects(app.buttons["screenCommentLauncher"].frame))
        hostAction.tap()
        XCTAssertTrue(app.staticTexts["Host taps: 1"].exists)
        screenshot(name)

        let otherX = onLeft ? app.frame.maxX - 87 : app.frame.minX + 69
        tap(app, CGPoint(x: otherX, y: target.y))
        XCTAssertTrue(app.buttons["screenCommentLauncher"].exists)
        XCTAssertFalse(app.buttons["reviewScreenComments"].exists)
        tap(app, target)
        let review = app.buttons["reviewScreenComments"]
        XCTAssertTrue(review.waitForExistence(timeout: 5))
        XCTAssertEqual(review.label, "Review 0")
        XCTAssertTrue(app.buttons["cancelScreenCommentPlacement"].isHittable)
        XCTAssertTrue(app.buttons["screenCommentLauncher"].waitForNonExistence(timeout: 5))
        if name == "leading-ltr" { screenshot("active-toolbar") }
    }

    private func tap(_ app: XCUIApplication, _ point: CGPoint) {
        app.coordinate(withNormalizedOffset: .zero)
            .withOffset(CGVector(dx: point.x - app.frame.minX, dy: point.y - app.frame.minY)).tap()
    }

    private func screenshot(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
