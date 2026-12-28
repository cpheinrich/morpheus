import XCTest

final class EligibilityTests: XCTestCase {
    @MainActor
    func testLauncherAccess() {
        let app = XCUIApplication()
        let library = app.staticTexts["Saved locally"]
        let launcher = app.buttons["screenCommentLauncher"]

        app.launch()
        XCTAssertTrue(library.waitForExistence(timeout: 12))
        XCTAssertFalse(launcher.waitForExistence(timeout: 2))
        capture("Default")

        app.terminate()
        app.launchArguments = ["--sample-qa"]
        app.launch()
        XCTAssertTrue(library.waitForExistence(timeout: 12))
        #if DEBUG && targetEnvironment(simulator)
        XCTAssertTrue(launcher.waitForExistence(timeout: 8))
        capture("Launcher")
        launcher.tap()
        let exit = app.buttons["Exit"]
        XCTAssertTrue(exit.waitForExistence(timeout: 6))
        capture("Commenting")
        exit.tap()
        XCTAssertTrue(launcher.waitForExistence(timeout: 6))
        XCTAssertTrue(library.exists)
        #else
        XCTAssertFalse(launcher.waitForExistence(timeout: 2))
        capture("Ineligible")
        #endif
    }

    @MainActor
    private func capture(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
