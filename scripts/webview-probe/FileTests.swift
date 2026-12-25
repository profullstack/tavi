import XCTest

// Drives the page in main.tavi: save a file with the system's own dialog, then pick it again and read its bytes.
final class ProbeTests: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "world.pit.tavi")
    func snap(_ name: String) {
        let shot = XCTAttachment(screenshot: app.windows.firstMatch.screenshot())
        shot.name = name; shot.lifetime = .keepAlways
        add(shot)
    }
    func press(_ name: String) {
        let web = app.webViews.firstMatch
        let item = web.buttons[name].exists ? web.buttons[name] : web.links[name]
        XCTAssertTrue(item.waitForExistence(timeout: 20), name)
        #if os(macOS)
        item.click()
        #else
        item.tap()
        #endif
    }
    func shows(_ text: String, _ seconds: TimeInterval = 30) -> Bool {
        app.webViews.firstMatch.staticTexts.containing(NSPredicate(format: "label CONTAINS %@ OR value CONTAINS %@", text, text)).firstMatch.waitForExistence(timeout: seconds)
    }
    #if os(iOS)
    func confirm(_ name: String) {
        snap("dialog " + name)
        for word in ["Save", "Move", "Replace"] {
            let button = app.buttons[word].firstMatch
            if button.waitForExistence(timeout: word == "Save" ? 20 : 2) { button.tap() }
        }
        sleep(3)
        snap("after " + name)
    }
    #endif
    #if os(macOS)
    // Panels start in NSNavLastRootDirectory, set for this app before the test.
    func panel(_ button: String) -> XCUIElement {
        for _ in 0..<40 {
            for at in [app.dialogs.firstMatch, app.sheets.firstMatch, app.windows.element(boundBy: 0), app.windows.element(boundBy: 1)] where at.exists && at.buttons[button].exists { return at }
            usleep(250_000)
        }
        print(app.debugDescription)
        XCTFail("no panel with " + button); return app.dialogs.firstMatch
    }
    func shot(_ name: String, _ of: XCUIElement) {
        let shot = XCTAttachment(screenshot: of.screenshot()); shot.name = name; shot.lifetime = .keepAlways; add(shot)
    }
    func saveMac(_ name: String?) {
        let at = panel("Save"); sleep(1)
        if let name { app.typeKey("a", modifierFlags: .command); app.typeText(name); sleep(1) }
        shot("save panel", at)
        at.buttons["Save"].click(); sleep(2)
        if app.buttons["Replace"].firstMatch.exists { app.buttons["Replace"].firstMatch.click(); sleep(1) }
        snap("after save")
    }
    func go(_ name: String) {
        let at = panel("Open"); sleep(1); shot("open panel", at)
        let file = at.descendants(matching: .any).matching(NSPredicate(format: "value == %@ OR label == %@ OR title == %@", name, name, name)).firstMatch
        XCTAssertTrue(file.waitForExistence(timeout: 5), "the file is listed"); file.click(); sleep(1)
        at.buttons["Open"].click(); sleep(2)
    }
    #endif
    func testFiles() throws {
        app.launch()
        XCTAssertTrue(app.webViews.firstMatch.waitForExistence(timeout: 30))
        XCTAssertTrue(shows("no-cors"), "the start checks ran")
        snap("start")
        #if os(iOS)
        press("Evil name"); confirm("evil")
        press("Save 50 MB"); sleep(6); confirm("big")
        press("Pick"); sleep(3)
        let cell = app.cells.containing(NSPredicate(format: "label CONTAINS 'evil name'")).firstMatch
        let named = cell.exists ? cell : app.cells.matching(NSPredicate(format: "label CONTAINS 'evil name'")).firstMatch
        XCTAssertTrue(named.waitForExistence(timeout: 10)); named.tap()
        for word in ["Open", "Done"] where app.buttons[word].firstMatch.waitForExistence(timeout: 3) { app.buttons[word].firstMatch.tap(); break }
        XCTAssertTrue(shows("evil name.pdf 4 b5c1"), "the page read the four bytes"); snap("picked")
        press("Save copy"); sleep(3); confirm("copy")
        press("Save report"); sleep(3); confirm("report")
        press("Reload"); XCTAssertTrue(shows("\"runs\": 2") || shows("\"runs\": 3", 5)); snap("reloaded")
        let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
        for name in ["Blank link", "Window open", "Plain link"] {
            safari.terminate(); app.activate(); sleep(1)
            press(name)
            XCTAssertTrue(safari.wait(for: .runningForeground, timeout: 20), name); sleep(3)
            let shot = XCTAttachment(screenshot: safari.screenshot()); shot.name = "safari " + name; shot.lifetime = .keepAlways; add(shot)
        }
        #else
        press("Evil name"); saveMac("evil copy.pdf")
        press("Save 50 MB"); sleep(6); saveMac(nil)
        press("Pick"); go("evil copy.pdf")
        XCTAssertTrue(shows("evil copy.pdf 4 b5c1"), "the page read the four bytes"); snap("picked")
        press("Save copy"); saveMac(nil)
        press("Save copy"); saveMac(nil)   // the second one replaces the first
        press("Save report"); saveMac(nil)
        press("Reload"); sleep(5); snap("reloaded")
        #endif
    }
}
