import XCTest

/// Captures App Store screenshots against a real local backend with an empty database.
/// Run by .github/workflows/app-store-screenshots.yml; skipped everywhere else.
final class AppStoreScreenshotUITests: XCTestCase {
    private var app: XCUIApplication!
    private var baseURL: String!
    private var outputDirectory: URL?

    override func setUpWithError() throws {
        continueAfterFailure = false
        executionTimeAllowance = 600
        let environment = ProcessInfo.processInfo.environment
        guard let configuredBaseURL = environment["MACROMESH_SCREENSHOT_BASE_URL"], !configuredBaseURL.isEmpty else {
            throw XCTSkip("Set MACROMESH_SCREENSHOT_BASE_URL to capture App Store screenshots.")
        }
        baseURL = configuredBaseURL
        if let directory = environment["MACROMESH_SCREENSHOT_DIR"], !directory.isEmpty {
            outputDirectory = URL(fileURLWithPath: directory, isDirectory: true)
            try FileManager.default.createDirectory(at: outputDirectory!, withIntermediateDirectories: true)
        }

        addUIInterruptionMonitor(withDescription: "System alerts") { alert in
            for label in ["Allow", "OK", "Don’t Allow", "Not Now"] where alert.buttons[label].exists {
                alert.buttons[label].tap()
                return true
            }
            return false
        }
        launchApp()
    }

    override func tearDownWithError() throws {
        if let app, app.state != .notRunning {
            app.terminate()
        }
        app = nil
    }

    func testCaptureAppStoreScreenshots() throws {
        try logFood(query: "banana", result: "Banana", mealType: "Breakfast")
        try logFood(query: "starbucks latte", result: "Starbucks Caffe Latte Grande", mealType: "Breakfast")
        try logFood(query: "chipotle chicken", result: "Chipotle chicken", mealType: "Lunch")
        try logFood(query: "greek yogurt", result: "Oikos Triple Zero Greek Yogurt", mealType: "Snack", screenshotBeforeSelecting: "02-food-search")
        try logFood(query: "big mac", result: "McDonald's Big Mac", mealType: "Dinner", screenshotOfReview: "03-review-meal")

        // Relaunch so every tab loads fresh totals from the backend.
        launchApp()
        app.tabBars.buttons["Today"].tap()
        // The notice reappears whenever the session state changes, so let the session settle first.
        sleep(4)
        let dismissNotice = app.buttons["Dismiss session status"].firstMatch
        // The banner can come back after a session refresh, so keep dismissing until it stays gone.
        for _ in 0..<6 {
            guard dismissNotice.waitForExistence(timeout: 3) else { break }
            if dismissNotice.isHittable { dismissNotice.tap() }
            sleep(2)
        }
        sleep(2)
        capture("01-today")

        app.tabBars.buttons["History"].tap()
        sleep(3)
        capture("04-history")

        app.tabBars.buttons["Profile"].tap()
        sleep(3)
        capture("05-profile")
    }

    private func launchApp() {
        if let app, app.state != .notRunning {
            app.terminate()
        }
        app = XCUIApplication()
        app.launchEnvironment["CALORIE_COMPASS_BASE_URL"] = baseURL
        app.launch()
        XCTAssertTrue(app.tabBars.buttons["Today"].waitForExistence(timeout: 15))
    }

    private func logFood(
        query: String,
        result: String,
        mealType: String,
        screenshotBeforeSelecting: String? = nil,
        screenshotOfReview: String? = nil
    ) throws {
        app.tabBars.buttons["Log"].tap()
        var foodSearch = app.buttons["Food Search"].firstMatch
        if !foodSearch.waitForExistence(timeout: 5) {
            launchApp()
            app.tabBars.buttons["Log"].tap()
            foodSearch = app.buttons["Food Search"].firstMatch
            XCTAssertTrue(foodSearch.waitForExistence(timeout: 8), "Food Search button missing on Log tab")
        }
        foodSearch.tap()

        let searchField = app.textFields["Search foods"]
        XCTAssertTrue(searchField.waitForExistence(timeout: 5))
        searchField.tap()
        searchField.typeText(query)

        let resultText = app.staticTexts[result].firstMatch
        if !resultText.waitForExistence(timeout: 15) {
            print("SCREENSHOT_HIERARCHY_\(query)\n\(app.debugDescription)")
            XCTFail("No search result named \(result) for \(query)")
            return
        }
        if let screenshotBeforeSelecting {
            dismissKeyboardIfShown()
            sleep(1)
            capture(screenshotBeforeSelecting)
        }
        resultText.tap()

        XCTAssertTrue(app.staticTexts["Review meal"].waitForExistence(timeout: 8))
        let mealTypeChip = app.buttons["Set meal type to \(mealType.lowercased())"].firstMatch
        if mealTypeChip.waitForExistence(timeout: 2) {
            mealTypeChip.tap()
        }
        if let screenshotOfReview {
            sleep(1)
            capture(screenshotOfReview)
        }

        let saveButton = app.buttons["Save meal"]
        XCTAssertTrue(saveButton.waitForExistence(timeout: 5))
        saveButton.tap()
        let saved = app.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] %@", "Saved. Ready for the next one?")).firstMatch
        XCTAssertTrue(saved.waitForExistence(timeout: 15), "Meal \(result) did not save")
    }

    private func dismissKeyboardIfShown() {
        guard app.keyboards.count > 0 else { return }
        let returnKey = app.keyboards.buttons["Return"].firstMatch
        if returnKey.exists {
            returnKey.tap()
        } else if app.keyboards.buttons["search"].exists {
            app.keyboards.buttons["search"].tap()
        }
    }

    private func capture(_ name: String) {
        let screenshot = XCUIScreen.main.screenshot()
        let attachment = XCTAttachment(screenshot: screenshot)
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
        if let outputDirectory {
            let file = outputDirectory.appendingPathComponent("\(name).png")
            XCTAssertNoThrow(try screenshot.pngRepresentation.write(to: file))
        }
    }
}
