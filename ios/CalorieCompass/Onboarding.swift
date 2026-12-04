import SwiftUI

enum OnboardingState {
    static let version = 1
    static let completionKey = "macroMesh.onboarding.completedVersion"
    static let exampleKey = "macroMesh.onboarding.showExamples"
    static let sexKey = "macroMesh.onboarding.formulaSex"
    static let pendingKey = "macroMesh.onboarding.pendingTargets"

    static func shouldShow(completedVersion: Int, profile: ProfileData, arguments: [String]) -> Bool {
        completedVersion < version && needsTargets(profile: profile, arguments: arguments)
    }

    static func needsTargets(profile: ProfileData, arguments: [String]) -> Bool {
        !arguments.contains("--macromesh-ui-testing") && !arguments.contains("--macromesh-skip-onboarding")
            && !(profile.hasPersonalTargets ?? (profile.dailyCalorieGoal != nil))
    }

    static func reset(_ defaults: UserDefaults = .standard) {
        for key in [completionKey, exampleKey, sexKey, pendingKey] { defaults.removeObject(forKey: key) }
    }
}

struct PendingGoalSetup: Codable, Equatable {
    let owner: String
    let candidate: ProfileData
    let targets: GoalTargets
}

enum SetupUnits {
    static let kilogramsPerPound = 0.45359237
    static let centimetersPerInch = 2.54

    static func pounds(_ kilograms: Double) -> Double { kilograms / kilogramsPerPound }
    static func kilograms(_ pounds: Double) -> Double { pounds * kilogramsPerPound }
    static func centimeters(feet: Int, inches: Double) -> Double { (Double(feet) * 12 + inches) * centimetersPerInch }
    static func feetAndInches(_ centimeters: Double) -> (Int, Double) {
        let inches = centimeters / centimetersPerInch
        let feet = Int(inches / 12)
        return (feet, inches - Double(feet * 12))
    }
}

struct GoalSetupDraft {
    struct GoalChoice: Identifiable {
        let title: String
        let id: String
    }

    static let goals = [GoalChoice(title: "Lose", id: "LOSE_WEIGHT"), GoalChoice(title: "Maintain", id: "MAINTAIN"),
                        GoalChoice(title: "Build muscle", id: "GAIN_MUSCLE")]
    static let guidance = "Targets are estimates, not medical advice. Talk to a professional if you’re pregnant, have a medical condition, or have a history of disordered eating."
    let locale: Locale
    var metric: Bool { locale.measurementSystem == .metric }
    var name: String
    var age: String
    var sex: String
    var height: String
    var inches: String
    var weight: String
    var goalWeight = ""
    var goal: String
    var activity: String
    var pace = 1.0
    var highProtein = true

    init(profile: ProfileData?, locale: Locale = .current, sex: String = (OnboardingSimulation.defaults ?? .standard).string(forKey: OnboardingState.sexKey) ?? "NEUTRAL") {
        self.locale = locale
        self.sex = sex
        name = profile?.name ?? ""
        age = profile?.age.map(String.init) ?? ""
        let imperial = profile?.heightCm.map { SetupUnits.feetAndInches(Double($0)) }
        if locale.measurementSystem == .metric {
            height = profile?.heightCm.map(String.init) ?? ""
        } else {
            height = imperial.map { String($0.0) } ?? ""
        }
        inches = imperial.map { $0.1.formatted(.number.precision(.fractionLength(0...2)).locale(locale)) } ?? ""
        weight = profile?.weightLbs.map {
            (locale.measurementSystem == .metric ? SetupUnits.kilograms($0) : $0)
                .formatted(.number.precision(.fractionLength(0...2)).locale(locale))
        } ?? ""
        goal = profile?.goal ?? "MAINTAIN"
        activity = profile?.activityLevel ?? "MODERATE"
    }

    var ageNumber: Int? { Int(age.trimmingCharacters(in: .whitespacesAndNewlines)) }
    var isUnderage: Bool { ageNumber.map { $0 >= 0 && $0 < 13 } ?? false }
    var isTeen: Bool { ageNumber.map { (13...17).contains($0) } ?? false }
    var goals: [GoalChoice] { isTeen ? Self.goals.filter { $0.id == "MAINTAIN" } : Self.goals }
    var effectiveGoal: String { isTeen ? "MAINTAIN" : goal }
    var weightUnit: String { metric ? "kg" : "lb" }

    private func number(_ text: String) -> Double? {
        let value = try? FloatingPointFormatStyle<Double>.number.locale(locale).parseStrategy
            .parse(text.trimmingCharacters(in: .whitespacesAndNewlines))
        return value.flatMap { $0.isFinite ? $0 : nil }
    }

    private func pounds(_ text: String) -> Double? {
        guard let value = number(text) else { return nil }
        let result = metric ? SetupUnits.pounds(value) : value
        return result > 0 && result <= 1_000 ? result : nil
    }

    var validAbout: Bool { details != nil }
    private var details: (age: Int, height: Int, weight: Double)? {
        guard let ageNumber, (13...100).contains(ageNumber), let current = pounds(weight) else { return nil }
        let cm: Double
        if metric {
            guard let value = number(height) else { return nil }
            cm = value
        } else {
            guard let feet = Int(height), (1...8).contains(feet),
                  let remainder = inches.isEmpty ? 0 : number(inches), (0..<12).contains(remainder) else { return nil }
            cm = SetupUnits.centimeters(feet: feet, inches: remainder)
        }
        guard (45...260).contains(cm) else { return nil }
        return (ageNumber, Int(cm.rounded()), current)
    }

    var result: GoalSetupResult? {
        guard let details else { return nil }
        let targetWeight = effectiveGoal == "MAINTAIN" ? nil : pounds(goalWeight)
        if effectiveGoal != "MAINTAIN", !goalWeight.isEmpty, targetWeight == nil { return nil }
        let targets = GoalSetupCalculator.calculate(weightLbs: details.weight, goalWeightLbs: targetWeight,
            goal: effectiveGoal, activityLevel: activity, ratePerWeekLbs: pace, proteinPreference: highProtein ? .high : .moderate,
            age: details.age, heightCm: Double(details.height), sex: sex)
        return GoalSetupResult(name: name, age: details.age, heightCm: details.height, sex: sex,
            weightLbs: details.weight, goalWeightLbs: targetWeight, goal: effectiveGoal, activityLevel: activity, targets: targets)
    }
}

enum GoalSetupField: Hashable { case name, age, height, inches, weight, goalWeight }

struct GoalAboutFields: View {
    @Binding var draft: GoalSetupDraft
    var keyboardField: FocusState<GoalSetupField?>.Binding

    var body: some View {
        Section {
            input("Age", text: $draft.age, field: .age, type: .numberPad)
            if draft.isUnderage {
                Text("MacroMesh is for ages 13 and up. You can close setup at any time.")
            } else {
                Picker("Sex for calorie estimate", selection: $draft.sex) {
                    Text("Prefer not to say").tag("NEUTRAL")
                    Text("Female").tag("FEMALE")
                    Text("Male").tag("MALE")
                }
                input(draft.metric ? "Height (cm)" : "Height (feet)", text: $draft.height, field: .height, type: draft.metric ? .decimalPad : .numberPad)
                if !draft.metric { input("Height (inches)", text: $draft.inches, field: .inches, type: .decimalPad) }
                input("Current weight (\(draft.weightUnit))", text: $draft.weight, field: .weight, type: .decimalPad)
                Picker("Activity", selection: $draft.activity) {
                    Text("Low · Mostly seated").tag("LOW")
                    Text("Moderate · Walks and some exercise").tag("MODERATE")
                    Text("High · Hard exercise most days").tag("HIGH")
                    Text("Very high · Athletic workload").tag("VERY_HIGH")
                }
            }
        } footer: {
            Text("Age, height, weight and activity help estimate your daily energy needs. Edit them anytime in Profile. Your answer for sex stays on this device.")
                .foregroundStyle(DesignTokens.readableSecondary)
        }
    }

    private func input(_ label: String, text: Binding<String>, field: GoalSetupField, type: UIKeyboardType) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label).font(.footnote).foregroundStyle(DesignTokens.readableSecondary).accessibilityHidden(true)
            TextField(label, text: text, prompt: Text("Enter \(label.lowercased())"))
                .accessibilityIdentifier("setup-\(field)")
                .keyboardType(type)
                .focused(keyboardField, equals: field)
        }
    }
}

struct GoalTargetFields: View {
    @Binding var draft: GoalSetupDraft
    var keyboardField: FocusState<GoalSetupField?>.Binding

    var body: some View {
        if !draft.isUnderage {
            Section {
                Picker("Goal", selection: $draft.goal) {
                    ForEach(draft.goals) { choice in Text(choice.title).tag(choice.id) }
                }
                .onChange(of: draft.isTeen, initial: true) { _, isTeen in if isTeen { draft.goal = "MAINTAIN" } }
                if draft.effectiveGoal != "MAINTAIN" {
                    if !draft.isTeen {
                        TextField("Goal weight (\(draft.weightUnit), optional)", text: $draft.goalWeight)
                            .keyboardType(.decimalPad)
                            .focused(keyboardField, equals: .goalWeight)
                    }
                    Picker("Weekly pace", selection: $draft.pace) {
                        ForEach([0.5, 1.0, 1.5], id: \.self) { pounds in
                            let value = draft.metric ? SetupUnits.kilograms(pounds) : pounds
                            Text("\(value.formatted(.number.precision(.fractionLength(0...2)))) \(draft.weightUnit) per week").tag(pounds)
                        }
                    }
                }
            } footer: {
                if draft.isTeen { Text("For ages 13–17, MacroMesh offers maintenance targets. A health professional can help you choose targets for your needs.") }
            }
            if let targets = draft.result?.targets {
                Section("Daily targets") {
                    VStack(alignment: .leading, spacing: MacroMeshTokens.Space.xxs) {
                        Text("Calories")
                            .font(MacroMeshTokens.TypeStyle.footnote.weight(.semibold))
                            .foregroundStyle(MacroMeshTokens.textSecondary)
                        HStack(alignment: .firstTextBaseline, spacing: MacroMeshTokens.Space.xxs) {
                            Text(targets.dailyCalorieGoal.formatted())
                                .font(MacroMeshTokens.TypeStyle.display)
                                .foregroundStyle(MacroMeshTokens.textPrimary)
                                .minimumScaleFactor(0.6)
                                .lineLimit(1)
                            Text("cal a day")
                                .font(MacroMeshTokens.TypeStyle.callout)
                                .foregroundStyle(MacroMeshTokens.textSecondary)
                        }
                    }
                    .padding(.vertical, MacroMeshTokens.Space.xxs)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel("Calories")
                    .accessibilityValue("\(targets.dailyCalorieGoal) cal")
                    .accessibilityIdentifier("setup-calorie-target")
                    SetupMacroTargetRow(title: "Protein", grams: targets.proteinGoal, tint: MacroMeshTokens.protein)
                    SetupMacroTargetRow(title: "Carbs", grams: targets.carbsGoal, tint: MacroMeshTokens.carbs)
                    SetupMacroTargetRow(title: "Fat", grams: targets.fatGoal, tint: MacroMeshTokens.fat)
                    if targets.dailyCalorieGoal == 1_200 {
                        Text("MacroMesh uses a minimum calorie target of 1,200 per day.")
                            .foregroundStyle(.secondary)
                    }
                }
            }
            Section { Text(GoalSetupDraft.guidance).font(.footnote).foregroundStyle(.secondary) }
        }
    }
}

private struct SetupMacroTargetRow: View {
    let title: String
    let grams: Int
    let tint: Color

    var body: some View {
        LabeledContent {
            Text("\(grams) g")
                .font(MacroMeshTokens.TypeStyle.body.monospacedDigit().weight(.semibold))
                .foregroundStyle(MacroMeshTokens.textPrimary)
        } label: {
            HStack(spacing: MacroMeshTokens.Space.xs) {
                Circle().fill(tint).frame(width: 10, height: 10).accessibilityHidden(true)
                Text(title)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(title)
        .accessibilityValue("\(grams) grams")
    }
}

private struct SetupFeatureRow: View {
    let systemImage: String
    let title: String
    let detail: String

    var body: some View {
        HStack(alignment: .top, spacing: MacroMeshTokens.Space.sm) {
            ProfileSettingsIcon(systemImage: systemImage, tint: MacroMeshTokens.accent)
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(MacroMeshTokens.TypeStyle.headline)
                    .foregroundStyle(MacroMeshTokens.textPrimary)
                Text(detail)
                    .font(MacroMeshTokens.TypeStyle.callout)
                    .foregroundStyle(MacroMeshTokens.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .accessibilityElement(children: .combine)
    }
}

private struct SetupProgressHeader: View {
    let step: OnboardingStep

    private var index: Int {
        switch step {
        case .welcome: 0
        case .about: 1
        case .goal: 2
        case .reminders: 3
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: MacroMeshTokens.Space.xs) {
            Text("Step \(index) of 3")
                .font(MacroMeshTokens.TypeStyle.footnote.weight(.semibold))
                .foregroundStyle(MacroMeshTokens.textSecondary)
            HStack(spacing: MacroMeshTokens.Space.xxs) {
                ForEach(1...3, id: \.self) { position in
                    Capsule()
                        .fill(position <= index ? MacroMeshTokens.accent : MacroMeshTokens.separator)
                        .frame(height: 4)
                }
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Step \(index) of 3")
    }
}

enum OnboardingStep: String {
    case welcome, about, goal, reminders
    var title: String {
        switch self {
        case .welcome: "Welcome to MacroMesh"
        case .about: "About you"
        case .goal: "Your goal"
        case .reminders: "Reminders"
        }
    }
}

struct FirstRunSetup: View {
    let save: (GoalSetupResult, @escaping (Result<ProfileData, Error>) -> Void) -> Void
    let onComplete: (GoalSetupResult, Bool) -> Void
    let onSkip: (OnboardingStep) -> Void
    @State private var step = OnboardingStep.welcome
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @State private var draft: GoalSetupDraft
    @State private var saving = false
    @State private var saveError: String?
    @FocusState private var keyboardField: GoalSetupField?

    init(profile: ProfileData, save: @escaping (GoalSetupResult, @escaping (Result<ProfileData, Error>) -> Void) -> Void,
         onComplete: @escaping (GoalSetupResult, Bool) -> Void, onSkip: @escaping (OnboardingStep) -> Void) {
        self.save = save
        self.onComplete = onComplete
        self.onSkip = onSkip
        _draft = State(initialValue: GoalSetupDraft(profile: profile))
    }

    var body: some View {
        NavigationStack {
            Form {
                // At accessibility sizes the progress bar would push the fields under the pinned Continue bar,
                // so the navigation title carries the step there instead.
                if step != .welcome && !dynamicTypeSize.isAccessibilitySize {
                    Section {
                        SetupProgressHeader(step: step)
                    }
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets(top: 0, leading: MacroMeshTokens.Space.xxs, bottom: 0, trailing: MacroMeshTokens.Space.xxs))
                }
                switch step {
                case .welcome:
                    Section {
                        VStack(alignment: .leading, spacing: MacroMeshTokens.Space.lg) {
                            MacroMeshBrandMark(size: 64)
                            Text("Log meals in seconds, with numbers you can trust.")
                                .font(.system(.title2, design: .rounded, weight: .bold))
                                .foregroundStyle(MacroMeshTokens.textPrimary)
                                .fixedSize(horizontal: false, vertical: true)
                            SetupFeatureRow(systemImage: "text.bubble.fill", title: "Describe it", detail: "Type what you ate in plain words.")
                            SetupFeatureRow(systemImage: "barcode.viewfinder", title: "Search or scan", detail: "Find verified foods, scan a barcode or a nutrition label.")
                            SetupFeatureRow(systemImage: "checkmark.seal.fill", title: "Review first", detail: "Nothing is saved until you check it.")
                        }
                        .padding(.vertical, MacroMeshTokens.Space.xs)
                    } footer: {
                        Text("Estimates are for general information, not medical advice.")
                            .foregroundStyle(DesignTokens.readableSecondary)
                    }
                case .about: GoalAboutFields(draft: $draft, keyboardField: $keyboardField)
                case .goal: GoalTargetFields(draft: $draft, keyboardField: $keyboardField)
                case .reminders:
                    Section { Text("Want a nudge at mealtimes?") }
                    ReminderControls(slots: ReminderSlot.meals)
                    if let saveError { Section { Text(saveError).foregroundStyle(.secondary) } }
                }
            }
            .id(step)
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle(step.title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if step != .welcome {
                    ToolbarItem(placement: .topBarLeading) { Button("Back", action: goBack).disabled(saving) }
                }
                if keyboardField != nil {
                    ToolbarItem(placement: .topBarTrailing) { Button("Set up later") { onSkip(step) } }
                }
                ToolbarItemGroup(placement: .keyboard) {
                    Spacer()
                    Button("Done") { keyboardField = nil }
                        .accessibilityIdentifier("setup-dismiss-keyboard")
                }
            }
            .safeAreaInset(edge: .bottom) {
                if keyboardField == nil {
                    VStack(spacing: 4) {
                        if saving { ProgressView("Saving your targets…") }
                        if !draft.isUnderage {
                            Button(action: advance) {
                                Text(primaryTitle)
                                    .font(.headline)
                                    .foregroundStyle(MacroMeshTokens.onAccent)
                                    .frame(maxWidth: .infinity, minHeight: 50)
                                    .background(MacroMeshTokens.accent, in: .rect(cornerRadius: MacroMeshTokens.radiusMedium))
                            }
                            .buttonStyle(.plain)
                            .disabled(primaryUnavailable)
                            .opacity(primaryUnavailable ? 0.55 : 1)
                        }
                        if step == .reminders {
                            Button(saveError == nil ? "Not now" : "Continue with targets on this iPhone") {
                                if saveError == nil { finish() }
                                else if let result = draft.result { onComplete(result, false) }
                            }
                            .frame(minHeight: 44)
                            .disabled(saving)
                        }
                        Button("Set up later") { onSkip(step) }
                            .frame(minHeight: 44)
                            .disabled(saving)
                    }
                    .padding(.horizontal, 20)
                    .padding(.vertical, 8)
                    .frame(maxWidth: .infinity)
                    .background(.regularMaterial)
                }
            }
        }
        .tint(MacroMeshTheme.primaryDark)
        .interactiveDismissDisabled()
        .onAppear { Telemetry.shared.record(.setupStarted) }
    }

    private var primaryTitle: String {
        switch step {
        case .welcome: "Get started"
        case .about, .goal: "Continue"
        case .reminders: saveError == nil ? "Start logging" : "Retry save"
        }
    }

    private var primaryUnavailable: Bool {
        saving || (step == .about && !draft.validAbout) || (step == .goal && draft.result == nil)
    }

    private func advance() {
        keyboardField = nil
        if step != .reminders { Telemetry.shared.record(.setupStep, ["step": .text(step.rawValue)]) }
        switch step {
        case .welcome: step = .about
        case .about: step = .goal
        case .goal: step = .reminders
        case .reminders: finish()
        }
    }

    private func goBack() {
        keyboardField = nil
        saveError = nil
        switch step {
        case .welcome: break
        case .about: step = .welcome
        case .goal: step = .about
        case .reminders: step = .goal
        }
    }

    private func finish() {
        guard let result = draft.result else { return }
        saving = true
        saveError = nil
        save(result) { response in
            saving = false
            switch response {
            case .success: onComplete(result, true)
            case .failure(let error):
                saveError = RetryCopy.nonDestructiveFailure(action: "save your goals", error: error)
            }
        }
    }
}
