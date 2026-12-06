import CoreGraphics
import XCTest
@testable import CalorieCompass

/// Label text below is transcribed the way Vision returns it: one string per visual row, with the
/// daily-value column, footnotes and typical OCR slips (O for 0, l for 1, g read as 9) left in.
final class NutritionLabelParserTests: XCTestCase {

    // MARK: US 2020+ format

    private let cerealLabel = [
        "Nutrition Facts",
        "About 9 servings per container",
        "Serving size 1 1/2 cup (39g)",
        "Amount per serving",
        "Calories 140",
        "% Daily Value*",
        "Total Fat 2.5g 3%",
        "Saturated Fat 0.5g 3%",
        "Trans Fat 0g",
        "Cholesterol 0mg 0%",
        "Sodium 190mg 8%",
        "Total Carbohydrate 29g 11%",
        "Dietary Fiber 4g 14%",
        "Total Sugars 2g",
        "Includes 2g Added Sugars 4%",
        "Protein 5g",
        "Vitamin D 4mcg 20% Calcium 130mg 10%",
        "Iron 8.1mg 45% Potassium 250mg 6%",
        "*The % Daily Value (DV) tells you how much a nutrient in a serving of food contributes to a daily diet. 2,000 calories a day is used for general nutrition advice.",
    ]

    func testReadsEveryFieldOfAModernUSLabel() {
        let reading = NutritionLabelParser.parse(lines: cerealLabel)
        XCTAssertEqual(reading.servingSizeText, "1 1/2 cup (39 g)")
        XCTAssertEqual(reading.servingWeight, 39)
        XCTAssertFalse(reading.servingIsMilliliters)
        XCTAssertEqual(reading.servingsPerContainer, 9)
        XCTAssertEqual(reading.calories, 140)
        XCTAssertEqual(reading.totalFat, 2.5)
        XCTAssertEqual(reading.saturatedFat, 0.5)
        XCTAssertEqual(reading.transFat, 0)
        XCTAssertEqual(reading.cholesterolMg, 0)
        XCTAssertEqual(reading.sodiumMg, 190)
        XCTAssertEqual(reading.totalCarbs, 29)
        XCTAssertEqual(reading.fiber, 4)
        XCTAssertEqual(reading.totalSugars, 2)
        XCTAssertEqual(reading.addedSugars, 2)
        XCTAssertEqual(reading.protein, 5)
        XCTAssertTrue(reading.uncertainFields.isEmpty)
        XCTAssertTrue(reading.looksLikeNutritionPanel)
    }

    func testModernLabelPassesEveryCheck() throws {
        var form = NutritionLabelForm(reading: NutritionLabelParser.parse(lines: cerealLabel), name: "Cheerios")
        form.servingsEaten = "1"
        XCTAssertEqual(form.issues, [])
        XCTAssertNotNil(form.values)
    }

    func testGreekYogurtWithZeroFat() throws {
        let reading = NutritionLabelParser.parse(lines: [
            "Nutrition Facts",
            "1 serving per container",
            "Serving size 1 container (170g)",
            "Calories 90",
            "Total Fat 0g 0%",
            "Saturated Fat 0g 0%",
            "Trans Fat 0g",
            "Cholesterol 10mg 3%",
            "Sodium 65mg 3%",
            "Total Carbohydrate 5g 2%",
            "Dietary Fiber 0g 0%",
            "Total Sugars 5g",
            "Includes 0g Added Sugars 0%",
            "Protein 18g 36%",
        ])
        XCTAssertEqual(reading.servingWeight, 170)
        XCTAssertEqual(reading.servingsPerContainer, 1)
        XCTAssertEqual(reading.calories, 90)
        XCTAssertEqual(reading.totalFat, 0)
        XCTAssertEqual(reading.protein, 18)
        XCTAssertEqual(reading.addedSugars, 0)
        let form = NutritionLabelForm(reading: reading, name: "Greek yogurt")
        XCTAssertEqual(form.issues, [])
    }

    func testProteinBarWithSugarAlcoholsAndHighFiberPassesEnergyCheck() {
        let reading = NutritionLabelParser.parse(lines: [
            "Nutrition Facts",
            "12 servings per container",
            "Serving size 1 Bar (60g)",
            "Calories 190",
            "Total Fat 8g 10%",
            "Saturated Fat 3g 15%",
            "Sodium 220mg 10%",
            "Total Carbohydrate 22g 8%",
            "Dietary Fiber 14g 50%",
            "Total Sugars 1g",
            "Includes 0g Added Sugars 0%",
            "Sugar Alcohol 5g",
            "Protein 21g 42%",
        ])
        XCTAssertEqual(reading.sugarAlcohols, 5)
        XCTAssertEqual(reading.totalSugars, 1)
        XCTAssertEqual(reading.fiber, 14)
        let form = NutritionLabelForm(reading: reading, name: "Protein bar")
        XCTAssertEqual(form.issues, [])
    }

    func testCanOfSodaInMillilitres() {
        let reading = NutritionLabelParser.parse(lines: [
            "Nutrition Facts",
            "Serving Size 1 can (355 mL)",
            "Amount Per Serving",
            "Calories 140",
            "Total Fat 0g 0%",
            "Sodium 45mg 2%",
            "Total Carbohydrate 39g 14%",
            "Total Sugars 39g",
            "Includes 39g Added Sugars 78%",
            "Protein 0g",
        ])
        XCTAssertEqual(reading.servingWeight, 355)
        XCTAssertTrue(reading.servingIsMilliliters)
        XCTAssertEqual(reading.calories, 140)
        XCTAssertEqual(reading.addedSugars, 39)
        XCTAssertEqual(NutritionLabelForm(reading: reading, name: "Cola").issues, [])
    }

    // MARK: Other layouts

    func testOldFormatIgnoresCaloriesFromFat() {
        let reading = NutritionLabelParser.parse(lines: [
            "Nutrition Facts",
            "Serving Size 1 oz (28g/About 15 chips)",
            "Servings Per Container About 8",
            "Amount Per Serving",
            "Calories 160 Calories from Fat 90",
            "Total Fat 10g 15%",
            "Saturated Fat 1.5g 8%",
            "Sodium 170mg 7%",
            "Total Carbohydrate 15g 5%",
            "Dietary Fiber 1g 4%",
            "Sugars less than 1g",
            "Protein 2g",
        ])
        XCTAssertEqual(reading.calories, 160)
        XCTAssertEqual(reading.servingWeight, 28)
        XCTAssertEqual(reading.servingsPerContainer, 8)
        XCTAssertEqual(reading.totalFat, 10)
        XCTAssertEqual(reading.totalSugars, 0.5)
        XCTAssertEqual(NutritionLabelForm(reading: reading, name: "Potato chips").issues, [])
    }

    func testCanadianBilingualLabel() {
        let reading = NutritionLabelParser.parse(lines: [
            "Nutrition Facts",
            "Valeur nutritive",
            "Per 1 cup (250 mL) / pour 1 tasse (250 mL)",
            "Calories 110 % Daily Value* % valeur quotidienne*",
            "Fat / Lipides 0 g 0 %",
            "Saturated / saturés 0 g + Trans / trans 0 g 0 %",
            "Carbohydrate / Glucides 26 g",
            "Fibre / Fibres 0 g 0 %",
            "Sugars / Sucres 22 g 22 %",
            "Protein / Protéines 2 g",
            "Cholesterol / Cholestérol 0 mg",
            "Sodium 15 mg 1 %",
            "Potassium 450 mg 10 %",
        ])
        XCTAssertEqual(reading.servingSizeText, "1 cup (250 ml)")
        XCTAssertEqual(reading.servingWeight, 250)
        XCTAssertTrue(reading.servingIsMilliliters)
        XCTAssertEqual(reading.calories, 110)
        XCTAssertEqual(reading.totalFat, 0)
        XCTAssertEqual(reading.saturatedFat, 0)
        XCTAssertEqual(reading.totalCarbs, 26)
        XCTAssertEqual(reading.fiber, 0)
        XCTAssertEqual(reading.totalSugars, 22)
        XCTAssertEqual(reading.protein, 2)
        XCTAssertEqual(reading.sodiumMg, 15)
        XCTAssertEqual(NutritionLabelForm(reading: reading, name: "Orange juice").issues, [])
    }

    func testEuropeanPer100gLabelWithKilojoulesAndSalt() {
        let reading = NutritionLabelParser.parse(lines: [
            "Nutrition Information",
            "Typical values per 100g",
            "Energy 1046kJ / 250kcal",
            "Fat 12,5 g",
            "of which saturates 4,5 g",
            "Carbohydrate 30 g",
            "of which sugars 12 g",
            "Fibre 2,5 g",
            "Protein 5 g",
            "Salt 0,40 g",
        ])
        XCTAssertEqual(reading.calories, 250)
        XCTAssertEqual(reading.totalFat, 12.5)
        XCTAssertEqual(reading.saturatedFat, 4.5)
        XCTAssertEqual(reading.totalSugars, 12)
        XCTAssertEqual(reading.fiber, 2.5)
        XCTAssertEqual(reading.sodiumMg, 160)
        XCTAssertEqual(reading.servingSizeText, "100 g")
        XCTAssertEqual(reading.servingWeight, 100)
        XCTAssertEqual(NutritionLabelForm(reading: reading, name: "Biscuits").issues, [])
    }

    func testTwoColumnLabelUsesThePerServingColumn() {
        let reading = NutritionLabelParser.parse(lines: [
            "Nutrition Information",
            "Serving size 250 ml",
            "Per 100 ml Per serving (250 ml)",
            "Energy 185 kJ / 44 kcal 463 kJ / 110 kcal",
            "Fat 0 g 0 g",
            "of which saturates 0 g 0 g",
            "Carbohydrate 10 g 25 g",
            "of which sugars 10 g 25 g",
            "Protein 0.4 g 1 g",
            "Salt 0.02 g 0.05 g",
        ])
        XCTAssertEqual(reading.servingSizeText, "250 ml")
        XCTAssertEqual(reading.servingWeight, 250)
        XCTAssertEqual(reading.calories, 110)
        XCTAssertEqual(reading.totalCarbs, 25)
        XCTAssertEqual(reading.totalSugars, 25)
        XCTAssertEqual(reading.protein, 1)
        XCTAssertEqual(reading.sodiumMg, 20)
        XCTAssertEqual(NutritionLabelForm(reading: reading, name: "Juice").issues, [])
    }

    func testTwoColumnHeaderGivesTheServingWeight() {
        let reading = NutritionLabelParser.parse(lines: [
            "Typical values Per 100g Per 30g serving",
            "Energy 1590kJ / 378kcal 477kJ / 113kcal",
            "Fat 6.0g 1.8g",
            "Carbohydrate 66g 20g",
            "Fibre 8.0g 2.4g",
            "Protein 11g 3.3g",
        ])
        XCTAssertEqual(reading.servingWeight, 30)
        XCTAssertEqual(reading.calories, 113)
        XCTAssertEqual(reading.totalFat, 1.8)
        XCTAssertEqual(reading.protein, 3.3)
    }

    func testPer100OnlyNumbersAreNeverLoggedAsOnePrintedServing() {
        let reading = NutritionLabelParser.parse(lines: [
            "Serving size 250 ml",
            "Per 100 ml",
            "Energy 185 kJ / 44 kcal",
            "Fat 0 g",
            "Carbohydrate 10 g",
            "Protein 0.4 g",
        ])
        XCTAssertEqual(reading.calories, 44)
        XCTAssertEqual(reading.servingSizeText, "100 ml")
        XCTAssertEqual(reading.servingWeight, 100)
        XCTAssertTrue(reading.servingIsMilliliters)
    }

    func testCaloriesPrintedOnTheRowBelowTheWord() {
        let reading = NutritionLabelParser.parse(lines: [
            "Serving size 2/3 cup (55g)",
            "Amount per serving Calories",
            "230",
            "Total Fat 8g 10%",
            "Total Carbohydrate 37g 13%",
            "Protein 3g",
        ])
        XCTAssertEqual(reading.calories, 230)
        XCTAssertEqual(reading.servingSizeText, "2/3 cup (55 g)")
    }

    func testDualColumnLabelUsesThePerServingColumn() {
        let reading = NutritionLabelParser.parse(lines: [
            "Serving size 1 cup (240mL)",
            "Per serving Per container",
            "Calories 220 440",
            "Total Fat 5g 6% 10g 13%",
            "Total Carbohydrate 30g 11% 60g 22%",
            "Protein 14g 28g",
        ])
        XCTAssertEqual(reading.calories, 220)
        XCTAssertEqual(reading.totalFat, 5)
        XCTAssertEqual(reading.totalCarbs, 30)
        XCTAssertEqual(reading.protein, 14)
    }

    func testFootnoteNeverBecomesTheCalorieCount() {
        let reading = NutritionLabelParser.parse(lines: [
            "2,000 calories a day is used for general nutrition advice.",
            "Total Fat 8g",
            "Protein 3g",
        ])
        XCTAssertNil(reading.calories)
    }

    // MARK: OCR slips

    func testRepairsCommonOCRConfusions() {
        let reading = NutritionLabelParser.parse(lines: [
            "Calories 120",
            "Total Fat 4.5g",
            "Trans Fat Og",
            "Dietary Fiber lg 4%",
            "Total Carbohydrate 17g",
            "Protein 1Og",
        ])
        XCTAssertEqual(reading.transFat, 0)
        XCTAssertEqual(reading.fiber, 1)
        XCTAssertEqual(reading.protein, 10)
    }

    func testUnitlessNumberIsFlaggedAndCaughtByEnergyCheck() throws {
        // "3g" read as "39": the number has no unit and the macros no longer match the calories.
        let lines = [
            "Calories 230",
            "Total Fat 8g 10%",
            "Total Carbohydrate 37g 13%",
            "Protein 39",
        ]
        let reading = NutritionLabelParser.parse(lines: ["Serving size 1 package"] + lines)
        XCTAssertEqual(reading.protein, 39)
        XCTAssertTrue(reading.uncertainFields.contains(.protein))
        let issues = NutritionLabelForm(reading: reading, name: "Crackers").issues
        XCTAssertTrue(issues.contains { $0.severity == .confirm && $0.field == .calories }, "\(issues)")

        // With the serving weight printed, the macros can't fit in 55 g at all: a hard stop.
        let weighed = NutritionLabelParser.parse(lines: ["Serving size 2/3 cup (55g)"] + lines)
        XCTAssertTrue(NutritionLabelForm(reading: weighed, name: "Crackers").issues.contains { $0.severity == .blocking })
    }

    func testMisreadCaloriesAreCaught() {
        var form = NutritionLabelForm(reading: NutritionLabelParser.parse(lines: cerealLabel), name: "Cheerios")
        form.calories = "740"
        XCTAssertTrue(form.issues.contains { $0.severity == .confirm })
    }

    func testDroppedDecimalPointIsCaught() {
        var form = NutritionLabelForm(reading: NutritionLabelParser.parse(lines: cerealLabel), name: "Cheerios")
        form.fat = "25"
        XCTAssertFalse(form.issues.isEmpty)
    }

    func testNonLabelTextIsNotAPanel() {
        let reading = NutritionLabelParser.parse(lines: [
            "Best before 12 2027",
            "Ingredients: whole grain oats, sugar, salt",
            "Made in USA",
        ])
        XCTAssertFalse(reading.looksLikeNutritionPanel)
    }

    // MARK: Layout

    func testGroupsSplitFragmentsIntoRows() {
        let fragments = [
            NutritionLabelTextFragment(text: "Protein", box: CGRect(x: 0.05, y: 0.285, width: 0.2, height: 0.03)),
            NutritionLabelTextFragment(text: "10%", box: CGRect(x: 0.80, y: 0.583, width: 0.1, height: 0.03)),
            NutritionLabelTextFragment(text: "Calories", box: CGRect(x: 0.05, y: 0.735, width: 0.3, height: 0.03)),
            NutritionLabelTextFragment(text: "8g", box: CGRect(x: 0.40, y: 0.59, width: 0.08, height: 0.03)),
            NutritionLabelTextFragment(text: "Total Fat", box: CGRect(x: 0.05, y: 0.585, width: 0.25, height: 0.03)),
            NutritionLabelTextFragment(text: "190", box: CGRect(x: 0.70, y: 0.718, width: 0.2, height: 0.06)),
            NutritionLabelTextFragment(text: "21g", box: CGRect(x: 0.35, y: 0.287, width: 0.08, height: 0.03)),
        ]
        XCTAssertEqual(NutritionLabelTextLayout.rows(from: fragments), ["Calories 190", "Total Fat 8g 10%", "Protein 21g"])
        let reading = NutritionLabelParser.parse(fragments: fragments)
        XCTAssertEqual(reading.calories, 190)
        XCTAssertEqual(reading.totalFat, 8)
        XCTAssertEqual(reading.protein, 21)
    }

    // MARK: Validation

    private func values(
        name: String = "Test food", serving: String = "1 bar (40g)", weight: Double? = 40, servings: Double = 1,
        calories: Double = 200, fat: Double = 9, carbs: Double = 24, fiber: Double = 3, sugars: Double = 10,
        sugarAlcohols: Double = 0, protein: Double = 6, sodium: Double = 120
    ) -> NutritionLabelValues {
        NutritionLabelValues(
            name: name, servingSizeText: serving, servingWeight: weight, servingsEaten: servings,
            calories: calories, fat: fat, saturatedFat: nil, carbs: carbs, fiber: fiber, sugars: sugars,
            addedSugars: nil, sugarAlcohols: sugarAlcohols, protein: protein, sodiumMg: sodium
        )
    }

    func testConsistentValuesHaveNoIssues() {
        XCTAssertEqual(NutritionLabelValidator.issues(for: values()), [])
    }

    func testMissingServingSizeAndNameBlock() {
        let issues = NutritionLabelValidator.issues(for: values(name: " ", serving: ""))
        XCTAssertTrue(issues.contains { $0.field == .name && $0.severity == .blocking })
        XCTAssertTrue(issues.contains { $0.field == .servingSize && $0.severity == .blocking })
    }

    func testPartsCannotExceedTheWhole() {
        XCTAssertTrue(NutritionLabelValidator.issues(for: values(fiber: 30)).contains { $0.field == .fiber })
        XCTAssertTrue(NutritionLabelValidator.issues(for: values(sugars: 40)).contains { $0.field == .sugars })
    }

    func testMacrosCannotOutweighTheServing() {
        let issues = NutritionLabelValidator.issues(for: values(weight: 20))
        XCTAssertTrue(issues.contains { $0.field == nil && $0.severity == .blocking })
    }

    func testImplausibleRangesBlock() {
        XCTAssertTrue(NutritionLabelValidator.issues(for: values(calories: 9000)).contains { $0.field == .calories && $0.severity == .blocking })
        XCTAssertTrue(NutritionLabelValidator.issues(for: values(sodium: 190000)).contains { $0.field == .sodium })
        XCTAssertTrue(NutritionLabelValidator.issues(for: values(servings: 0)).contains { $0.field == .servingsEaten })
    }

    func testEnergyMismatchAsksForConfirmationNotABlock() {
        let issues = NutritionLabelValidator.issues(for: values(calories: 400))
        XCTAssertEqual(issues.count, 1)
        XCTAssertEqual(issues.first?.severity, .confirm)
    }

    func testFormRequiresTheFourCoreNumbers() {
        var form = NutritionLabelForm()
        form.name = "Bar"
        form.servingSize = "1 bar"
        XCTAssertNil(form.values)
        XCTAssertEqual(Set(form.missingFields), [.calories, .fat, .carbs, .protein])
        form.calories = "abc"
        XCTAssertTrue(form.unreadableFields.contains(.calories))
    }

    func testEmptyServingsEatenIsReported() {
        var form = NutritionLabelForm(reading: NutritionLabelParser.parse(lines: cerealLabel), name: "Cheerios")
        form.servingsEaten = ""
        XCTAssertNil(form.values)
        XCTAssertTrue(form.issues.contains { $0.field == .servingsEaten && $0.severity == .blocking })
    }

    func testMisreadAddedSugarsBlockOnTheirOwnField() {
        var lines = cerealLabel
        lines[lines.firstIndex(of: "Includes 2g Added Sugars 4%")!] = "Includes 29 Added Sugars 4%"
        let form = NutritionLabelForm(reading: NutritionLabelParser.parse(lines: lines), name: "Cheerios")
        XCTAssertEqual(form.addedSugars, "29")
        XCTAssertTrue(form.issues.contains { $0.field == .addedSugars && $0.severity == .blocking })
    }

    func testFormAcceptsFractionsAndUnits() {
        XCTAssertEqual(NutritionLabelForm.parse("1/2"), 0.5)
        XCTAssertEqual(NutritionLabelForm.parse("8 g"), 8)
        XCTAssertEqual(NutritionLabelForm.parse("2,5"), 2.5)
        XCTAssertNil(NutritionLabelForm.parse(""))
    }

    // MARK: Log item

    func testBuildsALabelSourcedItemThatOutranksEstimates() throws {
        let item = NutritionLabelLogBuilder.item(from: values(servings: 1.5), barcode: "012345678905", userConfirmedMismatch: false)
        XCTAssertEqual(item.source_type, "GENERIC_REFERENCE")
        XCTAssertEqual(item.source_name, "User-provided nutrition label")
        XCTAssertEqual(item.is_trusted, true)
        XCTAssertEqual(item.confidence_label, "Verified")
        XCTAssertEqual(item.provider_used, "nutrition-label")
        XCTAssertEqual(item.used_ai_fallback, false)
        XCTAssertEqual(item.quantity, 1.5)
        XCTAssertEqual(item.unit, "serving")
        XCTAssertEqual(item.calories, 300)
        XCTAssertEqual(item.protein, 9)
        XCTAssertEqual(item.normalizedGrams, 60)
        let basis = try XCTUnwrap(item.nutrition_basis)
        XCTAssertEqual(basis.type, "per_serving")
        XCTAssertEqual(basis.provider_weight_grams, 40)
        XCTAssertEqual(basis.scale_factor, 1.5)
        XCTAssertEqual(basis.base_nutrition.calories, 200)
        XCTAssertTrue(item.notes?.contains("1 serving = 1 bar (40g)") == true)
        XCTAssertTrue(item.notes?.contains("012345678905") == true)
        XCTAssertEqual(FoodReportFields.rung(item), "barcode")
        XCTAssertEqual(FoodReportFields.label(item), "verified")
    }

    func testReviewCardCanRescaleALabelItemToGrams() throws {
        var meal = MealItem(from: NutritionLabelLogBuilder.item(from: values(), barcode: nil, userConfirmedMismatch: false))
        meal.applyServing(quantity: 20, unit: "g")
        XCTAssertEqual(meal.calories, 100)
        XCTAssertEqual(meal.unit, "g")
    }

    func testSavedCustomFoodIsOneServingTiedToTheBarcode() {
        let food = NutritionLabelLogBuilder.customFood(from: values(servings: 2), barcode: "012345678905")
        XCTAssertEqual(food.barcode, "012345678905")
        XCTAssertEqual(food.servingQuantity, 40)
        XCTAssertEqual(food.servingUnit, "g")
        XCTAssertEqual(food.calories, 200)
    }
}
