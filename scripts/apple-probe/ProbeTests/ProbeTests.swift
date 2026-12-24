import XCTest

// Drives the Tavi task list the way a person would: type, tap Add, tap a task.
final class ProbeTests: XCTestCase {
    func testTaskList() throws {
        let app = XCUIApplication(bundleIdentifier: "world.pit.tavi")
        app.launch()
        let web = app.webViews.firstMatch
        XCTAssertTrue(web.waitForExistence(timeout: 30), "the web view appears")
        XCTAssertTrue(web.staticTexts["1 left"].waitForExistence(timeout: 30), "the page drew with one task")
        let field = web.textFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 10), "the text field is there")
        field.tap()
        field.typeText("Buy milk")
        web.buttons["Add"].tap()
        XCTAssertTrue(web.staticTexts["Buy milk"].waitForExistence(timeout: 10), "Add puts the new task on the list")
        XCTAssertTrue(web.staticTexts["2 left"].waitForExistence(timeout: 10), "the count goes up")
        web.staticTexts["Water the plants"].tap()
        XCTAssertTrue(web.staticTexts["1 left"].waitForExistence(timeout: 10), "a tap marks a task done")
        XCTAssertTrue(web.staticTexts["Done: Water the plants"].exists || web.staticTexts["Done: "].exists, "the task reads as done")
        // Only the app's own window: on a Mac, app.screenshot() is the whole screen, with whatever else is open on it.
        let shot = XCTAttachment(screenshot: app.windows.firstMatch.screenshot())
        shot.lifetime = .keepAlways
        add(shot)
    }
}
