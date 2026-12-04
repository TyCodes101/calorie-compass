import XCTest

final class FoodIntelligenceUITests: XCTestCase {
    private var app: XCUIApplication!

    override func setUpWithError() throws {
        continueAfterFailure = false
        executionTimeAllowance = 240
        app = XCUIApplication()
        app.launchArguments.append("--macromesh-ui-testing")
        app.launchEnvironment["CALORIE_COMPASS_BASE_URL"] = ProcessInfo.processInfo.environment["MACROMESH_UI_TEST_BASE_URL"]
            ?? "http://127.0.0.1:8765"
        app.launch()
    }

    override func tearDownWithError() throws {
        if app.state != .notRunning {
            app.terminate()
        }
        app = nil
    }

    func testLiveSearchReviewSaveAndHistoryUseOneNormalizedFood() throws {
        app.tabBars.buttons["Log"].tap()
        let foodSearch = app.buttons["Food Search"]
        XCTAssertTrue(foodSearch.waitForExistence(timeout: 5))
        foodSearch.tap()

        let searchField = app.textFields["Search foods"]
        XCTAssertTrue(searchField.waitForExistence(timeout: 3))
        searchField.tap()
        searchField.typeText("kit")

        XCTAssertTrue(app.staticTexts["KitKat Milk Chocolate"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["KitKat King Size"].exists)
        XCTAssertTrue(app.staticTexts["KitKat Mini"].exists)
        let resultsList = app.scrollViews["Food search results"]
        XCTAssertTrue(resultsList.waitForExistence(timeout: 3))
        let whiteCreme = app.staticTexts["KitKat White Creme"]
        for _ in 0..<3 where !whiteCreme.exists {
            resultsList.swipeUp()
        }
        XCTAssertTrue(whiteCreme.waitForExistence(timeout: 3))

        let milkChocolate = app.staticTexts["KitKat Milk Chocolate"]
        for _ in 0..<3 where !milkChocolate.isHittable {
            resultsList.swipeDown()
        }
        XCTAssertTrue(milkChocolate.isHittable)
        milkChocolate.tap()
        XCTAssertTrue(app.staticTexts["Review meal"].waitForExistence(timeout: 3))
        XCTAssertTrue(app.staticTexts["KitKat Milk Chocolate"].exists)

        let saveButton = app.buttons["Save meal"]
        XCTAssertTrue(saveButton.waitForExistence(timeout: 3))
        saveButton.tap()
        let saveError = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "Your meal is still in review.")).firstMatch
        XCTAssertTrue(saveError.waitForExistence(timeout: 30))
        XCTAssertTrue(app.staticTexts["Review meal"].exists)
        let retry = app.buttons["Retry"].firstMatch
        XCTAssertTrue(retry.waitForExistence(timeout: 3))
        retry.tap()
        XCTAssertTrue(app.staticTexts["MacroMesh: Saved. Ready for the next one?"].waitForExistence(timeout: 5))

        app.tabBars.buttons["History"].tap()
        let historyList = app.scrollViews["Meal history"]
        XCTAssertTrue(historyList.waitForExistence(timeout: 5))
        let savedHistoryMeal = app.descendants(matching: .any)
            .matching(NSPredicate(
                format: "label CONTAINS[c] %@ AND label CONTAINS[c] %@",
                "KitKat Milk Chocolate",
                "210 calories"
            ))
            .firstMatch
        for _ in 0..<4 where !savedHistoryMeal.exists {
            historyList.swipeUp()
        }
        let foundSavedHistoryMeal = savedHistoryMeal.waitForExistence(timeout: 10)
        if !foundSavedHistoryMeal {
            print("HISTORY_ACCESSIBILITY_HIERARCHY\n\(app.debugDescription)")
        }
        XCTAssertTrue(foundSavedHistoryMeal)
    }
}

final class OnboardingUITests: XCTestCase {
    @MainActor
    func testSetupThenFirstMealUpdatesToday() {
        let app = freshApp()
        XCTAssertTrue(app.buttons["Get started"].waitForExistence(timeout: 10))
        attach(app, "Welcome")
        app.buttons["Get started"].tap()
        attach(app, "About you")
        enter("35", in: "setup-age", app: app)
        enter("5", in: "setup-height", app: app)
        enter("7", in: "setup-inches", app: app)
        enter("150", in: "setup-weight", app: app)
        app.buttons["Continue"].tap()
        XCTAssertTrue(app.staticTexts["2309 cal"].waitForExistence(timeout: 5))
        attach(app, "Goal")
        app.buttons["Continue"].tap()
        XCTAssertTrue(app.switches["reminder-lunch"].waitForExistence(timeout: 5))
        attach(app, "Reminders in setup")
        app.buttons["Not now"].tap()
        XCTAssertTrue(app.buttons["2 eggs and toast"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.tabBars.buttons["Log"].isSelected)

        let quickAdd = app.buttons["Quick Add"]
        for _ in 0..<5 where !quickAdd.isHittable { app.swipeUp() }
        quickAdd.tap()
        let calories = app.textFields["Calories required"]
        XCTAssertTrue(calories.waitForExistence(timeout: 5))
        calories.tap()
        calories.typeText("250")
        app.buttons["Review"].tap()
        let save = app.buttons["Save meal"]
        for _ in 0..<5 where !save.isHittable { app.swipeUp() }
        XCTAssertTrue(save.exists)
        save.tap()
        XCTAssertTrue(app.staticTexts["MacroMesh: Saved. Ready for the next one?"].waitForExistence(timeout: 10))
        app.tabBars.buttons["Today"].tap()
        let target = app.descendants(matching: .any).matching(NSPredicate(format: "value CONTAINS %@", "250 of 2309 calories")).firstMatch
        XCTAssertTrue(target.waitForExistence(timeout: 10))
        let streak = app.staticTexts["1d"]
        for _ in 0..<8 where !streak.isHittable { app.swipeUp() }
        XCTAssertTrue(streak.exists)
    }

    @MainActor
    func testSkipOffersSetupOnToday() {
        let app = freshApp()
        XCTAssertTrue(app.buttons["Set up later"].waitForExistence(timeout: 10))
        app.buttons["Set up later"].tap()
        let setup = app.buttons["Start setup"]
        for _ in 0..<5 where !setup.isHittable { app.swipeUp() }
        XCTAssertTrue(setup.waitForExistence(timeout: 5))
        setup.tap()
        XCTAssertTrue(app.buttons["Get started"].waitForExistence(timeout: 5))
    }

    @MainActor
    private func freshApp() -> XCUIApplication {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["--macromesh-onboarding-testing", "-AppleLocale", "en_US"]
        app.launchEnvironment["CALORIE_COMPASS_BASE_URL"] = "http://127.0.0.1:8766/\(UUID().uuidString)"
        app.launch()
        return app
    }

    @MainActor
    private func enter(_ value: String, in field: String, app: XCUIApplication) {
        let textField = app.textFields[field]
        for _ in 0..<5 where !textField.isHittable { app.swipeUp() }
        XCTAssertTrue(textField.exists)
        textField.tap()
        textField.typeText(value)
        app.buttons["setup-dismiss-keyboard"].tap()
    }

    @MainActor
    private func attach(_ app: XCUIApplication, _ name: String) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
