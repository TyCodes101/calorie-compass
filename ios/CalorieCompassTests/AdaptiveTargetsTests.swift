import XCTest
@testable import CalorieCompass

final class AdaptiveTargetsTests: XCTestCase {
    private var newYork: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "America/New_York")!
        return calendar
    }

    func testWeighInFilesUnderTheLocalDayNotUTC() {
        // 9:30 PM in New York on Dec 3 is already Dec 4 in UTC.
        let evening = ISO8601DateFormatter().date(from: "2026-12-04T02:30:00Z")!
        let sample = HealthWeightMapper.makeSample(id: "AAAAAAAA-1", date: evening, pounds: 181.26, bodyFatPercent: 22.04, calendar: newYork)
        XCTAssertEqual(sample.day, "2026-12-03")
        XCTAssertEqual(sample.weightLbs, 181.3)
        XCTAssertEqual(sample.bodyFatPercent, 22.0)
    }

    func testFirstImportIsSplitIntoServerSizedPages() {
        let samples = (0..<905).map {
            HealthWeightSample(externalId: "id-\($0)", day: "2026-12-01", weightLbs: 180, bodyFatPercent: nil, measuredAt: "2026-12-01T07:00:00-05:00")
        }
        let pages = HealthWeightMapper.pages(samples: samples, deleted: ["gone-1"], size: 400)
        XCTAssertEqual(pages.map(\.samples.count), [400, 400, 105])
        XCTAssertEqual(pages[0].deletedExternalIds, ["gone-1"])
        XCTAssertTrue(pages[1].deletedExternalIds.isEmpty)
    }

    func testDeletionOnlySyncStillSendsOnePage() {
        let pages = HealthWeightMapper.pages(samples: [], deleted: ["gone-1"], size: 400)
        XCTAssertEqual(pages.count, 1)
        XCTAssertEqual(pages[0].deletedExternalIds, ["gone-1"])
    }

    func testSettingsPatchSendsNullToClearAndOmitsUntouchedKeys() throws {
        let clear = AdaptiveSettingsPatch(goalWeightLbs: .some(nil))
        let json = String(data: try JSONEncoder().encode(clear), encoding: .utf8)
        XCTAssertEqual(json, "{\"goalWeightLbs\":null}")
        let enable = String(data: try JSONEncoder().encode(AdaptiveSettingsPatch(enabled: true)), encoding: .utf8)
        XCTAssertEqual(enable, "{\"enabled\":true}")
    }

    func testDecodesServerStateWithThreeNumbers() throws {
        let json = """
        {"settings":{"enabled":true,"goal":"LOSE_WEIGHT","goalWeightLbs":175,"weeklyRateLbs":1,"dailyCalorieGoal":2070,"proteinGoal":160},
         "preview":{"mode":"adaptive","confidence":"high","trendWeightLbs":200.1,"weeklyTrendChangeLbs":-1,"estimatedMaintenance":2570,
           "formulaMaintenance":2860,"measuredMaintenance":2500,
           "options":{"maintain":{"calories":2570,"ratePerWeekLbs":0},"lose":{"calories":2070,"ratePerWeekLbs":1},"gain":{"calories":2820,"ratePerWeekLbs":0.5}},
           "goalCalories":2070,"recommendedCalories":2070,"change":0,"macros":{"protein":160,"carbs":220,"fat":58},"goalReached":false,
           "limits":{"weeklyCapApplied":false,"floorApplied":false,"minorAdjustmentSkipped":false,"teenNoDeficit":false},
           "data":{"weighIns":21,"loggedDays":20,"windowDays":21,"spanDays":20},"needs":[],"summary":"Steady."},
         "lastCheckIn":null,"checkInDue":false,"nextCheckInDay":"2026-12-11","history":[],"recentIntake":[{"day":"2026-12-03","calories":1980}]}
        """
        let state = try JSONDecoder().decode(AdaptiveStateResponse.self, from: Data(json.utf8))
        XCTAssertTrue(state.preview.isMeasured)
        XCTAssertEqual(state.preview.options.maintain.calories, 2570)
        XCTAssertLessThan(state.preview.options.lose.calories, state.preview.options.maintain.calories)
        XCTAssertGreaterThan(state.preview.options.gain.calories, state.preview.options.maintain.calories)
        XCTAssertEqual(AdaptiveTargetsCopy.activeOption(goal: "LOSE_WEIGHT", goalReached: true), "MAINTAIN")
    }

    func testCheckInOnlyCountsAsAChangeWhenApplied() throws {
        let disabled = try JSONDecoder().decode(AdaptiveCheckInResponse.self, from: Data(#"{"status":"disabled"}"#.utf8))
        XCTAssertFalse(disabled.changedTargets)
    }
}
