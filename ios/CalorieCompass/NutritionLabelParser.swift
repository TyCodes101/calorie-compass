// NutritionLabelParser.swift
// MacroMesh native iOS
//
// Turns on-device text recognition of a Nutrition Facts panel into numbers, checks that the
// numbers agree with each other, and builds a label-sourced log item. Pure Foundation so the
// parser can be unit tested from real label text without a camera.

import CoreGraphics
import Foundation

// MARK: - Text layout

/// One piece of recognized text with its Vision bounding box (normalized, origin bottom-left).
struct NutritionLabelTextFragment: Equatable {
    let text: String
    let box: CGRect
}

enum NutritionLabelTextLayout {
    /// Groups fragments into visual rows, top to bottom, left to right, so "Total Fat" and "8g"
    /// recognized as separate pieces end up on one line again.
    static func rows(from fragments: [NutritionLabelTextFragment]) -> [String] {
        struct Row { var midY: CGFloat; var height: CGFloat; var items: [NutritionLabelTextFragment] }
        let sorted = fragments
            .filter { !$0.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
            .sorted { $0.box.midY > $1.box.midY }
        var rows: [Row] = []
        for fragment in sorted {
            if let index = rows.firstIndex(where: { row in
                abs(row.midY - fragment.box.midY) <= min(row.height, fragment.box.height) * 0.5
            }) {
                rows[index].items.append(fragment)
            } else {
                rows.append(Row(midY: fragment.box.midY, height: max(fragment.box.height, 0.001), items: [fragment]))
            }
        }
        return rows.map { row in
            row.items.sorted { $0.box.minX < $1.box.minX }
                .map { $0.text.trimmingCharacters(in: .whitespacesAndNewlines) }
                .joined(separator: " ")
        }
    }
}

// MARK: - Reading

/// Numbers read from one label, per serving as printed. nil means the field was not found.
struct NutritionLabelReading: Equatable {
    var servingSizeText: String?
    /// Grams (or millilitres when `servingIsMilliliters`) in one serving, when the label prints it.
    var servingWeight: Double?
    var servingIsMilliliters = false
    var servingsPerContainer: Double?
    var calories: Double?
    var totalFat: Double?
    var saturatedFat: Double?
    var transFat: Double?
    var cholesterolMg: Double?
    var sodiumMg: Double?
    var totalCarbs: Double?
    var fiber: Double?
    var totalSugars: Double?
    var addedSugars: Double?
    var sugarAlcohols: Double?
    var protein: Double?
    /// Fields read from a number with no unit, or from a likely OCR confusion. The form highlights these.
    var uncertainFields: Set<NutritionLabelField> = []

    /// True when enough of a nutrition panel was found to be worth showing as a result.
    var looksLikeNutritionPanel: Bool {
        let found = [calories, totalFat, totalCarbs, protein].compactMap { $0 }.count
        return found >= 2
    }
}

enum NutritionLabelField: String, CaseIterable, Hashable {
    case name, servingSize, servingWeight, servingsEaten, calories, fat, saturatedFat, carbs, fiber, sugars, addedSugars, sugarAlcohols, protein, sodium

    var title: String {
        switch self {
        case .name: return "Food name"
        case .servingSize: return "Serving size"
        case .servingWeight: return "Grams per serving"
        case .servingsEaten: return "Servings eaten"
        case .calories: return "Calories"
        case .fat: return "Total fat"
        case .saturatedFat: return "Saturated fat"
        case .carbs: return "Total carbs"
        case .fiber: return "Fiber"
        case .sugars: return "Total sugars"
        case .addedSugars: return "Added sugars"
        case .sugarAlcohols: return "Sugar alcohols"
        case .protein: return "Protein"
        case .sodium: return "Sodium"
        }
    }
}

// MARK: - Parser

enum NutritionLabelParser {
    static func parse(fragments: [NutritionLabelTextFragment]) -> NutritionLabelReading {
        parse(lines: NutritionLabelTextLayout.rows(from: fragments))
    }

    static func parse(lines rawLines: [String]) -> NutritionLabelReading {
        let lines = rawLines
            .map(normalize)
            .filter { !$0.isEmpty }
        var reading = NutritionLabelReading()
        var salt: Double?
        let basis = columnBasis(lines)
        let column = basis.column

        for (index, line) in lines.enumerated() {
            let next = index + 1 < lines.count ? lines[index + 1] : nil

            if reading.servingSizeText == nil, index != basis.headerIndex, let serving = servingText(line: line, next: next) {
                reading.servingSizeText = serving
                if let weight = servingWeight(in: serving) {
                    reading.servingWeight = weight.value
                    reading.servingIsMilliliters = weight.isMilliliters
                }
            }
            if reading.servingsPerContainer == nil, let servings = servingsPerContainer(line: line) {
                reading.servingsPerContainer = servings
            }
            if reading.calories == nil, let calories = calories(line: line, next: next, column: column) {
                reading.calories = calories.value
                if calories.uncertain { reading.uncertainFields.insert(.calories) }
            }
            if reading.addedSugars == nil, let added = addedSugars(line: line, column: column) {
                reading.addedSugars = added.value
                if added.uncertain { reading.uncertainFields.insert(.addedSugars) }
                continue
            }
            guard let field = gramField(for: line) else { continue }
            switch field {
            case .salt:
                if salt == nil { salt = value(after: field.keywordRange(in: line), in: line, unit: .grams, column: column)?.value }
                continue
            default:
                break
            }
            guard let found = value(after: field.keywordRange(in: line), in: line, unit: field.unit, column: column) else { continue }
            if found.uncertain, let target = field.formField { reading.uncertainFields.insert(target) }
            switch field {
            case .totalFat: if reading.totalFat == nil { reading.totalFat = found.value }
            case .saturatedFat: if reading.saturatedFat == nil { reading.saturatedFat = found.value }
            case .transFat: if reading.transFat == nil { reading.transFat = found.value }
            case .cholesterol: if reading.cholesterolMg == nil { reading.cholesterolMg = found.value }
            case .sodium: if reading.sodiumMg == nil { reading.sodiumMg = found.value }
            case .totalCarbs: if reading.totalCarbs == nil { reading.totalCarbs = found.value }
            case .fiber: if reading.fiber == nil { reading.fiber = found.value }
            case .sugarAlcohols: if reading.sugarAlcohols == nil { reading.sugarAlcohols = found.value }
            case .totalSugars: if reading.totalSugars == nil { reading.totalSugars = found.value }
            case .protein: if reading.protein == nil { reading.protein = found.value }
            case .salt: break
            }
        }

        if reading.sodiumMg == nil, let salt {
            // EU labels print salt; sodium is 40% of salt by weight.
            reading.sodiumMg = (salt * 400).rounded()
        }
        if let per100 = basis.per100Unit, basis.column == 0 {
            // Numbers are per 100 g/ml with no per-serving column: log them per 100, never as one
            // printed serving, so the person scales by what they actually ate.
            reading.servingSizeText = "100 \(per100)"
            reading.servingWeight = 100
            reading.servingIsMilliliters = per100 == "ml"
        } else if basis.column == 1, let header = basis.headerIndex {
            if reading.servingSizeText == nil, let weight = basis.servingWeight {
                reading.servingSizeText = "1 serving (\(NutritionLabelValidator.format(weight.value)) \(weight.isMilliliters ? "ml" : "g"))"
            }
            if reading.servingWeight == nil, let weight = basis.servingWeight ?? servingWeight(in: lines[header]) {
                reading.servingWeight = weight.value
                reading.servingIsMilliliters = weight.isMilliliters
            }
        }
        return reading
    }

    /// Which number in each nutrient row is per serving. EU and UK labels print "per 100 g" and
    /// "per serving" columns; US dual labels print "per serving" then "per container".
    struct ColumnBasis {
        var column = 0
        var headerIndex: Int?
        /// Set when the numbers are per 100 g ("g") or per 100 ml ("ml").
        var per100Unit: String?
        var servingWeight: (value: Double, isMilliliters: Bool)?
    }

    static func columnBasis(_ lines: [String]) -> ColumnBasis {
        var basis = ColumnBasis()
        let per100Pattern = #"(?:per|/)\s*100\s?(g|ml)\b"#
        let servingPattern = #"\b(?:per serving|serving|per portion|portion|per pack|per bar|per container)\b"#
        for (index, line) in lines.enumerated() {
            guard let per100 = line.range(of: per100Pattern, options: .regularExpression) else { continue }
            let unit = line[per100].hasSuffix("ml") ? "ml" : "g"
            let after = line[per100.upperBound...]
            if let serving = after.range(of: servingPattern, options: .regularExpression) {
                basis.column = 1
                basis.headerIndex = index
                basis.per100Unit = unit
                basis.servingWeight = servingWeight(in: String(after))
                return basis
            }
            let before = line[..<per100.lowerBound]
            if before.range(of: servingPattern, options: .regularExpression) != nil {
                // "Per serving | per 100 g": serving column first.
                basis.headerIndex = index
                return basis
            }
            basis.headerIndex = index
            basis.per100Unit = unit
        }
        return basis
    }

    // MARK: Line cleanup

    /// Lowercases, folds accents, and repairs the OCR confusions that matter for numbers:
    /// "Og" -> "0g", "lg"/"Ig" -> "1g", "O.5g" -> "0.5g", "5 9" stays as is (caught by the energy check).
    static func normalize(_ raw: String) -> String {
        var line = raw
            .folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "en_US_POSIX"))
            .lowercased()
            .replacingOccurrences(of: "\u{00A0}", with: " ")
            .replacingOccurrences(of: "|", with: " ")
        line = replace(#"(?<![a-z])o(?=\s?(?:g|mg|mcg)\b)"#, in: line, with: "0")
        line = replace(#"(?<![a-z])o(?=[.,]\d)"#, in: line, with: "0")
        line = replace(#"(?<![a-z0-9])[li](?=\s?(?:g|mg|mcg)\b)"#, in: line, with: "1")
        line = replace(#"(?<=\d)o(?=\s?(?:g|mg)\b)"#, in: line, with: "0")
        line = replace(#"\s+"#, in: line, with: " ")
        return line.trimmingCharacters(in: .whitespaces)
    }

    // MARK: Serving size

    private static func servingText(line: String, next: String?) -> String? {
        let patterns = [#"serving size\s*:?\s*"#, #"serv\.? size\s*:?\s*"#, #"^per\s+(?=[\d½¼¾])"#, #"^amount per\s+(?=[\d½¼¾])"#, #"^portion\s*:?\s*"#]
        for pattern in patterns {
            guard let range = line.range(of: pattern, options: .regularExpression) else { continue }
            var rest = String(line[range.upperBound...])
                .replacingOccurrences(of: #"\s*/\s*(?:pour|portion)\b.*$"#, with: "", options: .regularExpression)
                .trimmingCharacters(in: .whitespaces)
            if rest.isEmpty || !rest.contains(where: \.isNumber) {
                guard let next, next.contains(where: \.isNumber), !next.contains("calorie"), !next.contains("serving") else { continue }
                rest = next
            }
            let cleaned = rest
                .replacingOccurrences(of: #"(\d)\s*(g|ml)\b"#, with: "$1 $2", options: .regularExpression)
                .trimmingCharacters(in: CharacterSet(charactersIn: " :"))
            return cleaned.isEmpty ? nil : cleaned
        }
        return nil
    }

    static func servingWeight(in serving: String) -> (value: Double, isMilliliters: Bool)? {
        let lower = serving.lowercased()
        if let match = groups(#"\((?:about\s+)?(\d+(?:[.,]\d+)?)\s*(g|gr|grams?|ml|mL)\)"#, in: lower),
           let number = match[0].flatMap(number(from:)) {
            return (number, match[1]?.hasPrefix("m") == true)
        }
        if let match = groups(#"(\d+(?:[.,]\d+)?)\s*(g|grams?|ml)\b"#, in: lower),
           let number = match[0].flatMap(number(from:)) {
            return (number, match[1]?.hasPrefix("m") == true)
        }
        return nil
    }

    private static func servingsPerContainer(line: String) -> Double? {
        if let match = groups(#"(?:about\s+|approx\.?\s+)?(\d+(?:[.,]\d+)?)\s+servings?\s+per\s+(?:container|package|pack|bag|box)"#, in: line) {
            return match[0].flatMap(number(from:))
        }
        if let match = groups(#"servings?\s+per\s+(?:container|package)\s*:?\s*(?:about\s+)?(\d+(?:[.,]\d+)?)"#, in: line) {
            return match[0].flatMap(number(from:))
        }
        return nil
    }

    // MARK: Calories

    private static func calories(line rawLine: String, next: String?, column: Int = 0) -> NumberRead? {
        // Old-format labels print "Calories 110 Calories from Fat 15" on one row: drop the second part.
        let line = rawLine.replacingOccurrences(of: #"(?:calories|cal\.?) from fat\s*\d*"#, with: "", options: .regularExpression)
            .trimmingCharacters(in: .whitespaces)
        // Footnote lines mention calories but are not the calorie count.
        let excluded = ["a day", "2,000", "2000 calorie", "2,500", "diet", "calories per gram"]
        if excluded.contains(where: { line.contains($0) }) { return nil }

        // EU / Canadian energy rows: "energy 1046 kj / 250 kcal".
        if line.contains("kcal") {
            let values = allGroups(#"(\d+(?:[.,]\d+)?)\s*kcal"#, in: line).compactMap { $0.flatMap(number(from:)) }
            if values.count > column { return NumberRead(value: values[column], uncertain: false) }
            return nil
        }
        guard let range = line.range(of: #"\bcalories\b|\bcalorie\b|\bcal\.?(?=\s|\d|$)"#, options: .regularExpression) else { return nil }
        let after = String(line[range.upperBound...])
        if column > 0 {
            let values = allGroups(#"(\d{1,4}(?:,\d{3})?)(?![\d,.])(?!\s*(?:g|mg|kj)\b)"#, in: after).compactMap { $0.flatMap(number(from:)) }
            return values.count > column ? NumberRead(value: values[column], uncertain: false) : nil
        }
        // Calories have no daily value, so a "%" after the number is the column header, not a percent.
        if let match = groups(#"^\s*:?\s*(\d{1,4}(?:,\d{3})?)(?![\d,])(?!\s*(?:g|mg)\b)"#, in: after),
           let value = match[0].flatMap(number(from:)) {
            return NumberRead(value: value, uncertain: false)
        }
        // "Amount per serving / Calories" on one row and the big number on the next.
        let before = String(line[..<range.lowerBound])
        if after.trimmingCharacters(in: .whitespaces).isEmpty || before.contains("amount per") {
            if let next, let match = groups(#"^(\d{1,4})$"#, in: next.trimmingCharacters(in: .whitespaces)),
               let value = match[0].flatMap(number(from:)) {
                return NumberRead(value: value, uncertain: false)
            }
        }
        // Big calorie numbers are sometimes read before the word on the same row.
        if let match = groups(#"^(\d{1,4})\s+calories$"#, in: line), let value = match[0].flatMap(number(from:)) {
            return NumberRead(value: value, uncertain: false)
        }
        return nil
    }

    private static func addedSugars(line: String, column: Int = 0) -> NumberRead? {
        guard line.contains("added sugar") else { return nil }
        if let match = groups(#"(?:incl\.?|includes)\s*(<\s*|less than\s*)?(\d+(?:[.,]\d+)?)\s*(g)?\s*(?:of\s+)?added"#, in: line),
           var amount = match[1].flatMap(number(from:)) {
            if match[0] != nil { amount = min(amount, 1) / 2 }
            return NumberRead(value: amount, uncertain: match[2] == nil)
        }
        if let range = line.range(of: "added sugars?", options: .regularExpression) {
            return value(after: range, in: line, unit: .grams, column: column)
        }
        return nil
    }

    // MARK: Gram fields

    private enum Unit { case grams, milligrams }

    private enum GramField {
        case totalFat, saturatedFat, transFat, cholesterol, sodium, salt, totalCarbs, fiber, sugarAlcohols, totalSugars, protein

        var unit: Unit {
            switch self {
            case .cholesterol, .sodium: return .milligrams
            default: return .grams
            }
        }

        var formField: NutritionLabelField? {
            switch self {
            case .totalFat: return .fat
            case .saturatedFat: return .saturatedFat
            case .totalCarbs: return .carbs
            case .fiber: return .fiber
            case .sugarAlcohols: return .sugarAlcohols
            case .totalSugars: return .sugars
            case .protein: return .protein
            case .sodium: return .sodium
            case .transFat, .cholesterol, .salt: return nil
            }
        }

        var pattern: String {
            switch self {
            case .saturatedFat: return #"saturated(?: fat)?|sat\.? fat|saturates|satures|of which saturates"#
            case .transFat: return #"\btrans(?: fat)?\b"#
            case .totalFat: return #"total fat|\bfat\b|lipides|matieres grasses|\bfett\b"#
            case .cholesterol: return #"cholest[eé]rol|cholest\."#
            case .sodium: return #"\bsodium\b"#
            case .salt: return #"\bsalt\b|\bsel\b"#
            case .sugarAlcohols: return #"sugar alcohols?|polyols"#
            case .totalCarbs: return #"total carbohydrates?|total carb\.?s?|\bcarbohydrates?\b|\bcarbs?\b|glucides"#
            case .fiber: return #"dietary fib(?:er|re)|\bfib(?:er|re)s?\b"#
            case .totalSugars: return #"total sugars?|\bsugars?\b|sucres|of which sugars"#
            case .protein: return #"\bproteins?\b|proteines"#
            }
        }

        func keywordRange(in line: String) -> Range<String.Index>? {
            line.range(of: pattern, options: .regularExpression)
        }
    }

    /// Picks the field a row describes. Order matters: "Saturated Fat" before "Fat", "Sugar Alcohols"
    /// before "Sugars", "Dietary Fiber" before "Total Carbohydrate" when both share a row.
    private static func gramField(for line: String) -> GramField? {
        if line.contains("calories from fat") || line.contains("fat free") { return nil }
        let order: [GramField] = [.saturatedFat, .transFat, .sugarAlcohols, .cholesterol, .sodium, .salt, .fiber, .protein, .totalCarbs, .totalSugars, .totalFat]
        // When several keywords share one OCR row (two-column labels), use the one that starts first.
        let candidates = order.compactMap { field -> (GramField, String.Index)? in
            guard let range = field.keywordRange(in: line) else { return nil }
            return (field, range.lowerBound)
        }
        guard let first = candidates.min(by: { left, right in
            if left.1 == right.1 { return order.firstIndex(of: left.0)! < order.firstIndex(of: right.0)! }
            return left.1 < right.1
        }) else { return nil }
        return first.0
    }

    private struct NumberRead { let value: Double; let uncertain: Bool }

    private static func value(after range: Range<String.Index>?, in line: String, unit: Unit, column: Int = 0) -> NumberRead? {
        guard let range else { return nil }
        var seen = 0
        let after = String(line[range.upperBound...])
        // Stop at the next nutrient keyword so a shared row does not borrow its neighbour's number.
        let stopPattern = #"\b(?:total|saturated|trans|cholesterol|sodium|dietary|fiber|fibre|sugars?|protein|carbohydrate|includes|vitamin|calcium|iron|potassium)\b"#
        let segment: String
        if let stop = after.range(of: stopPattern, options: .regularExpression), after[..<stop.lowerBound].contains(where: \.isNumber) {
            segment = String(after[..<stop.lowerBound])
        } else {
            segment = after
        }
        let pattern = #"(<\s*|less than\s*)?(\d+(?:[.,]\d+)?)\s*(mg|mcg|µg|g)?(?!\s*%)(?![\d.,])"#
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return nil }
        let ns = segment as NSString
        for match in regex.matches(in: segment, range: NSRange(location: 0, length: ns.length)) {
            func group(_ i: Int) -> String? {
                let r = match.range(at: i)
                return r.location == NSNotFound ? nil : ns.substring(with: r)
            }
            guard let numberText = group(2), var number = number(from: numberText) else { continue }
            // A number directly followed by % is a daily value, never the amount.
            let end = match.range.location + match.range.length
            if end < ns.length, ns.substring(from: end).trimmingCharacters(in: .whitespaces).hasPrefix("%") { continue }
            let unitText = group(3)
            if group(1) != nil {
                // "<1g" / "less than 1 g": the true amount is between 0 and 1.
                number = number / 2
            }
            if unitText == "mcg" || unitText == "µg" { continue }
            // Two-column labels: skip to the column that matches the serving basis.
            guard seen == column else { seen += 1; continue }
            switch unitText {
            case "mg":
                return NumberRead(value: unit == .milligrams ? number : number / 1000, uncertain: false)
            case "g":
                return NumberRead(value: unit == .grams ? number : number * 1000, uncertain: false)
            default:
                return NumberRead(value: number, uncertain: true)
            }
        }
        return nil
    }

    // MARK: Helpers

    static func number(from text: String) -> Double? {
        var cleaned = text.trimmingCharacters(in: .whitespaces)
        if cleaned.range(of: #"^\d{1,3},\d{3}$"#, options: .regularExpression) != nil {
            cleaned = cleaned.replacingOccurrences(of: ",", with: "")
        } else {
            cleaned = cleaned.replacingOccurrences(of: ",", with: ".")
        }
        guard let value = Double(cleaned), value.isFinite, value >= 0 else { return nil }
        return value
    }

    private static func replace(_ pattern: String, in text: String, with template: String) -> String {
        text.replacingOccurrences(of: pattern, with: template, options: .regularExpression)
    }

    /// First capture group of every match, in order.
    private static func allGroups(_ pattern: String, in text: String) -> [String?] {
        guard let regex = try? NSRegularExpression(pattern: pattern, options: [.caseInsensitive]) else { return [] }
        let ns = text as NSString
        return regex.matches(in: text, range: NSRange(location: 0, length: ns.length)).map { match in
            let range = match.range(at: 1)
            return range.location == NSNotFound ? nil : ns.substring(with: range)
        }
    }

    private static func groups(_ pattern: String, in text: String) -> [String?]? {
        guard let regex = try? NSRegularExpression(pattern: pattern, options: [.caseInsensitive]) else { return nil }
        let ns = text as NSString
        guard let match = regex.firstMatch(in: text, range: NSRange(location: 0, length: ns.length)) else { return nil }
        return (1..<match.numberOfRanges).map { index in
            let range = match.range(at: index)
            return range.location == NSNotFound ? nil : ns.substring(with: range)
        }
    }
}

// MARK: - Validation

/// Per-serving values the user confirmed (or the parser read), as numbers.
struct NutritionLabelValues: Equatable {
    var name: String
    var servingSizeText: String
    var servingWeight: Double?
    var servingIsMilliliters = false
    var servingsEaten: Double
    var calories: Double
    var fat: Double
    var saturatedFat: Double?
    var carbs: Double
    var fiber: Double
    var sugars: Double
    var addedSugars: Double?
    var sugarAlcohols: Double
    var protein: Double
    var sodiumMg: Double
}

struct NutritionLabelIssue: Equatable, Identifiable {
    enum Severity: Equatable { case blocking, confirm }
    let field: NutritionLabelField?
    let message: String
    let severity: Severity
    var id: String { (field?.rawValue ?? "panel") + message }
}

enum NutritionLabelValidator {
    /// Checks a label the way a careful person would: required fields, plausible ranges, parts that
    /// cannot exceed their whole, and calories that agree with 4/4/9 within label rounding rules.
    static func issues(for values: NutritionLabelValues) -> [NutritionLabelIssue] {
        var issues: [NutritionLabelIssue] = []
        func block(_ field: NutritionLabelField?, _ message: String) {
            issues.append(NutritionLabelIssue(field: field, message: message, severity: .blocking))
        }

        if values.name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            block(.name, "Add a name so you can find this food later.")
        }
        if values.servingSizeText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            block(.servingSize, "Add the serving size printed on the label.")
        }
        if !(values.servingsEaten > 0 && values.servingsEaten <= 50) {
            block(.servingsEaten, "Servings eaten should be between 0.1 and 50.")
        }
        if let weight = values.servingWeight, !(weight > 0 && weight <= 2000) {
            block(.servingWeight, "Grams per serving looks off. Check the number in brackets next to the serving size.")
        }
        if !(0...3000).contains(values.calories) {
            block(.calories, "Calories per serving should be between 0 and 3,000.")
        }
        let grams: [(NutritionLabelField, Double)] = [(.fat, values.fat), (.carbs, values.carbs), (.protein, values.protein), (.fiber, values.fiber), (.sugars, values.sugars), (.sugarAlcohols, values.sugarAlcohols)]
        for (field, value) in grams where !(0...300).contains(value) {
            block(field, "\(field.title) should be between 0 and 300 g per serving.")
        }
        if !(0...10000).contains(values.sodiumMg) {
            block(.sodium, "Sodium should be between 0 and 10,000 mg. Check mg versus g.")
        }
        // Parts can never exceed their whole (allow 0.5 g of label rounding).
        if values.fiber > values.carbs + 0.5 {
            block(.fiber, "Fiber can't be more than total carbs.")
        }
        if values.sugars > values.carbs + 0.5 {
            block(.sugars, "Sugars can't be more than total carbs.")
        }
        if values.sugarAlcohols > values.carbs + 0.5 {
            block(.sugarAlcohols, "Sugar alcohols can't be more than total carbs.")
        }
        if let added = values.addedSugars, added > values.sugars + 0.5 {
            block(.addedSugars, "Added sugars can't be more than total sugars.")
        }
        if let saturated = values.saturatedFat, saturated > values.fat + 0.5 {
            block(.saturatedFat, "Saturated fat can't be more than total fat.")
        }
        if let weight = values.servingWeight, weight > 0 {
            let mass = values.fat + values.carbs + values.protein + values.sodiumMg / 1000
            let limit = values.servingIsMilliliters ? weight * 1.4 + 1 : weight * 1.02 + 1.5
            if mass > limit {
                block(nil, "Fat, carbs and protein add up to more than the \(format(weight)) \(values.servingIsMilliliters ? "mL" : "g") serving. One of them is probably misread.")
            }
        }

        if issues.isEmpty, let mismatch = energyMismatch(values) {
            issues.append(NutritionLabelIssue(field: .calories, message: mismatch, severity: .confirm))
        }
        return issues
    }

    /// The range of calories the macros allow, given label rounding (each gram value can be off by
    /// 0.5 g), fiber counted at 0 to 4 kcal/g, sugar alcohols at 0 to 4 kcal/g, and the calorie line's
    /// own rounding to the nearest 5 or 10.
    static func energyRange(_ values: NutritionLabelValues) -> ClosedRange<Double> {
        let r = 0.5
        let protein = values.protein, fat = values.fat, carbs = values.carbs
        let unavailable = values.fiber + values.sugarAlcohols
        let low = 4 * max(0, protein - r) + 4 * max(0, carbs - r - unavailable) + 9 * max(0, fat - r)
        let high = 4 * (protein + r) + 4 * (carbs + r) + 9 * (fat + r)
        return low...max(low, high)
    }

    static func energyMismatch(_ values: NutritionLabelValues) -> String? {
        let range = energyRange(values)
        let labelRounding: Double = values.calories <= 50 ? 5 : 10
        // Manufacturers may use specific Atwater factors and lab measurement, so allow 12% either side.
        let lower = range.lowerBound * 0.88 - labelRounding
        let upper = range.upperBound * 1.12 + labelRounding
        guard values.calories < lower || values.calories > upper else { return nil }
        let expected = (range.lowerBound + range.upperBound) / 2
        return "The label says \(format(values.calories)) calories, but fat, carbs and protein add up to about \(format((expected / 5).rounded() * 5)). Check those four numbers against the package."
    }

    static func format(_ value: Double) -> String {
        if value.rounded() == value { return String(Int(value)) }
        return String(format: "%.1f", value)
    }
}

// MARK: - Form

/// The editable text fields on the confirm screen. Starts from a reading, never invents a value.
struct NutritionLabelForm: Equatable {
    var name = ""
    var servingSize = ""
    var servingWeight = ""
    var servingIsMilliliters = false
    var servingsEaten = "1"
    var calories = ""
    var fat = ""
    var saturatedFat = ""
    var carbs = ""
    var fiber = ""
    var sugars = ""
    var addedSugars = ""
    var sugarAlcohols = ""
    var protein = ""
    var sodium = ""

    init() {}

    init(reading: NutritionLabelReading, name: String = "") {
        self.name = name
        servingSize = reading.servingSizeText ?? ""
        servingWeight = reading.servingWeight.map(NutritionLabelValidator.format) ?? ""
        servingIsMilliliters = reading.servingIsMilliliters
        calories = reading.calories.map(NutritionLabelValidator.format) ?? ""
        fat = reading.totalFat.map(NutritionLabelValidator.format) ?? ""
        saturatedFat = reading.saturatedFat.map(NutritionLabelValidator.format) ?? ""
        carbs = reading.totalCarbs.map(NutritionLabelValidator.format) ?? ""
        fiber = reading.fiber.map(NutritionLabelValidator.format) ?? ""
        sugars = reading.totalSugars.map(NutritionLabelValidator.format) ?? ""
        addedSugars = reading.addedSugars.map(NutritionLabelValidator.format) ?? ""
        sugarAlcohols = reading.sugarAlcohols.map(NutritionLabelValidator.format) ?? ""
        protein = reading.protein.map(NutritionLabelValidator.format) ?? ""
        sodium = reading.sodiumMg.map(NutritionLabelValidator.format) ?? ""
    }

    /// Fields that must be filled before the label can be checked. Optional extras may stay blank (0).
    var missingFields: [NutritionLabelField] {
        var missing: [NutritionLabelField] = []
        if Self.parse(calories) == nil { missing.append(.calories) }
        if Self.parse(fat) == nil { missing.append(.fat) }
        if Self.parse(carbs) == nil { missing.append(.carbs) }
        if Self.parse(protein) == nil { missing.append(.protein) }
        if Self.parse(servingsEaten) == nil { missing.append(.servingsEaten) }
        return missing
    }

    /// Fields with text that is not a number.
    var unreadableFields: [NutritionLabelField] {
        let fields: [(NutritionLabelField, String)] = [
            (.servingWeight, servingWeight), (.servingsEaten, servingsEaten), (.calories, calories), (.fat, fat),
            (.saturatedFat, saturatedFat), (.carbs, carbs), (.fiber, fiber), (.sugars, sugars),
            (.addedSugars, addedSugars), (.sugarAlcohols, sugarAlcohols), (.protein, protein), (.sodium, sodium),
        ]
        return fields.compactMap { field, text in
            let trimmed = text.trimmingCharacters(in: .whitespaces)
            return !trimmed.isEmpty && Self.parse(trimmed) == nil ? field : nil
        }
    }

    var values: NutritionLabelValues? {
        guard missingFields.isEmpty, unreadableFields.isEmpty,
              let calories = Self.parse(calories), let fat = Self.parse(fat),
              let carbs = Self.parse(carbs), let protein = Self.parse(protein),
              let servingsEaten = Self.parse(servingsEaten) else { return nil }
        return NutritionLabelValues(
            name: name.trimmingCharacters(in: .whitespacesAndNewlines),
            servingSizeText: servingSize.trimmingCharacters(in: .whitespacesAndNewlines),
            servingWeight: Self.parse(servingWeight),
            servingIsMilliliters: servingIsMilliliters,
            servingsEaten: servingsEaten,
            calories: calories,
            fat: fat,
            saturatedFat: Self.parse(saturatedFat),
            carbs: carbs,
            fiber: Self.parse(fiber) ?? 0,
            sugars: Self.parse(sugars) ?? 0,
            addedSugars: Self.parse(addedSugars),
            sugarAlcohols: Self.parse(sugarAlcohols) ?? 0,
            protein: protein,
            sodiumMg: Self.parse(sodium) ?? 0
        )
    }

    /// Everything the confirm screen needs to show: blocking problems first, then a confirm-only warning.
    var issues: [NutritionLabelIssue] {
        var issues = unreadableFields.map { NutritionLabelIssue(field: $0, message: "\($0.title) needs a number.", severity: .blocking) }
        issues += missingFields.map { field in
            let message = field == .servingsEaten
                ? "Add how many servings you had."
                : "Add \(field.title.lowercased()) from the label (0 if it says 0 g)."
            return NutritionLabelIssue(field: field, message: message, severity: .blocking)
        }
        if let values { issues += NutritionLabelValidator.issues(for: values) }
        return issues
    }

    static func parse(_ text: String) -> Double? {
        let trimmed = text.trimmingCharacters(in: .whitespaces)
        guard !trimmed.isEmpty else { return nil }
        let cleaned = trimmed
            .replacingOccurrences(of: #"\s*(g|mg|kcal|cal)$"#, with: "", options: [.regularExpression, .caseInsensitive])
        if cleaned.contains("/") {
            let parts = cleaned.split(separator: "/").map { String($0).trimmingCharacters(in: .whitespaces) }
            if parts.count == 2, let top = Double(parts[0]), let bottom = Double(parts[1]), bottom > 0 { return top / bottom }
            return nil
        }
        return NutritionLabelParser.number(from: cleaned)
    }
}

// MARK: - Log item

enum NutritionLabelLogBuilder {
    static let sourceName = "User-provided nutrition label"

    /// A label-sourced item: package numbers outrank AI estimates and database guesses.
    /// Per-serving values ride along in `nutrition_basis` so the review card can rescale to grams.
    static func item(from values: NutritionLabelValues, barcode: String?, userConfirmedMismatch: Bool) -> MealRequestItem {
        let servings = values.servingsEaten
        func scaled(_ value: Double) -> Double { (value * servings * 100).rounded() / 100 }
        let base = MealNutritionValues(
            calories: values.calories, protein: values.protein, carbs: values.carbs, fat: values.fat,
            fiber: values.fiber, sugar: values.sugars, sodium: values.sodiumMg
        )
        let weightNote = values.servingWeight.map { " (\(NutritionLabelValidator.format($0)) \(values.servingIsMilliliters ? "mL" : "g"))" } ?? ""
        var note = "From the package label: 1 serving = \(values.servingSizeText)"
        if !values.servingSizeText.lowercased().contains("g)") && !values.servingSizeText.lowercased().contains("ml)") { note += weightNote }
        note += ". Read on your iPhone; you confirmed the numbers."
        if values.sugarAlcohols > 0 { note += " Includes \(NutritionLabelValidator.format(values.sugarAlcohols)) g sugar alcohols per serving." }
        if userConfirmedMismatch { note += " Calories don't match the macros on this label; you confirmed they match the package." }
        if let barcode, !barcode.isEmpty { note += " Barcode \(barcode)." }

        return MealRequestItem(
            food_name: values.name.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression),
            quantity: servings,
            unit: "serving",
            calories: scaled(values.calories),
            protein: scaled(values.protein),
            carbs: scaled(values.carbs),
            fat: scaled(values.fat),
            fiber: scaled(values.fiber),
            sugar: scaled(values.sugars),
            sodium: scaled(values.sodiumMg),
            notes: note,
            source_type: "GENERIC_REFERENCE",
            source_name: sourceName,
            confidence_label: "Verified",
            is_trusted: true,
            catalog_food_id: nil,
            match_type: "verified_database",
            matched_query: values.name,
            original_user_text: nil,
            provider_used: "nutrition-label",
            used_ai_fallback: false,
            normalizedGrams: values.servingIsMilliliters ? nil : values.servingWeight.map { ($0 * servings * 100).rounded() / 100 },
            nutrition_basis: MealNutritionBasis(
                type: "per_serving",
                provider_quantity: 1,
                provider_unit: "serving",
                provider_weight_grams: values.servingIsMilliliters ? nil : values.servingWeight,
                scale_factor: servings,
                base_nutrition: base
            )
        )
    }

    /// Custom food saved for next time: one serving, tied to the barcode when there is one.
    static func customFood(from values: NutritionLabelValues, barcode: String?) -> CustomFoodRequest {
        let usesGrams = !values.servingIsMilliliters && (values.servingWeight ?? 0) > 0
        return CustomFoodRequest(
            name: values.name.trimmingCharacters(in: .whitespacesAndNewlines),
            brand: nil,
            barcode: barcode?.isEmpty == false ? barcode : nil,
            servingQuantity: usesGrams ? values.servingWeight! : 1,
            servingUnit: usesGrams ? "g" : "serving",
            calories: values.calories,
            protein: values.protein,
            carbs: values.carbs,
            fat: values.fat,
            fiber: values.fiber,
            sugar: values.sugars,
            sodium: values.sodiumMg
        )
    }
}
