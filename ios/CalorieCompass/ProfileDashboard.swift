import Foundation
import SwiftUI

struct ProfileDashboardModel: Equatable {
    let displayName: String
    let statusPillText: String
    let statusPillTint: Color

    let calorieGoalText: String
    let proteinGoalText: String
    let carbsGoalText: String
    let fatGoalText: String

    let currentWeightText: String
    let weeklyTrendText: String
    let weightDeltaText: String

    let todayCaloriesText: String
    let todayMacrosText: String
    let adherenceText: String

    let streakText: String
    let mealsThisWeekText: String
    let momentumSummaryText: String

    let isGuest: Bool

    static func build(
        profile: ProfileData?,
        isGuest: Bool,
        analytics: AnalyticsResponse?,
        dashboard: DashboardResponse?,
        weightEntries: WeightEntriesResponse?
    ) -> ProfileDashboardModel {
        let name = profile?.name.nilIfBlank ?? (isGuest ? "Guest" : "Profile")
        let statusText = isGuest ? "Guest" : "Account"
        let statusTint = isGuest ? MacroMeshTheme.orange : MacroMeshTheme.blue

        let calorieGoal = profile?.dailyCalorieGoal.map { "\($0)" } ?? "—"
        let proteinGoal = profile?.proteinGoal.map { "\($0)g" } ?? "—"
        let carbsGoal = dashboard?.macroGoals?.carbs.map { "\(Int($0))g" } ?? "—"
        let fatGoal = dashboard?.macroGoals?.fat.map { "\(Int($0))g" } ?? "—"

        let latestWeight = weightEntries?.trend.latestWeightLbs ?? analytics?.weightTrend.latestWeightLbs ?? profile?.weightLbs
        let currentWeightText = latestWeight.map { String(format: "%.1f lbs", $0) } ?? "Add weight"

        // Profile should not show potentially misleading deltas (e.g., outlier weigh-ins).
        // Keep copy safe and let Progress handle deeper trend analysis.
        let weeklyTrendText = latestWeight == nil ? "Trend updates after a few consistent weigh-ins." : "Trend updates after a few consistent weigh-ins."
        let weightDeltaText = ""

        let todayCalories = Int(dashboard?.displayedCalories ?? 0)
        let goalCalories = max(Int(dashboard?.displayedGoalCalories ?? 0), 1)
        let todayCaloriesText = "\(todayCalories) / \(goalCalories)"

        let p = (dashboard?.displayedProtein ?? 0).displayWhole
        let c = Int(dashboard?.displayedCarbs ?? 0)
        let f = Int(dashboard?.displayedFat ?? 0)
        let todayMacrosText = "P \(p)g  •  C \(c)g  •  F \(f)g"

        let adherence = dashboard.map { response -> String in
            let caloriesRatio = min(max((response.displayedCalories) / max(response.displayedGoalCalories, 1), 0), 1.5)
            let score = Int(min(caloriesRatio, 1) * 100)
            return "\(score)%"
        } ?? "—"

        let streak = dashboard?.streaks?.currentStreakDays ?? 0
        let mealsThisWeek = dashboard?.streaks?.mealsLoggedThisWeek ?? 0
        let streakText = streak > 0 ? "\(streak) day streak" : "Start a streak"
        let mealsThisWeekText = "\(mealsThisWeek) meals this week"
        let momentumSummaryText = dashboard?.streaks?.summary?.nilIfBlank ?? (mealsThisWeek > 0 ? "Keep going — consistency compounds." : "Log a meal to kick off your week.")

        return ProfileDashboardModel(
            displayName: name,
            statusPillText: statusText,
            statusPillTint: statusTint,
            calorieGoalText: calorieGoal,
            proteinGoalText: proteinGoal,
            carbsGoalText: carbsGoal,
            fatGoalText: fatGoal,
            currentWeightText: currentWeightText,
            weeklyTrendText: weeklyTrendText,
            weightDeltaText: weightDeltaText,
            todayCaloriesText: todayCaloriesText,
            todayMacrosText: todayMacrosText,
            adherenceText: adherence,
            streakText: streakText,
            mealsThisWeekText: mealsThisWeekText,
            momentumSummaryText: momentumSummaryText,
            isGuest: isGuest
        )
    }
}

// Profile follows the iOS Settings pattern: one summary card, then grouped rows.
struct ProfileDashboardView: View {
    let model: ProfileDashboardModel
    let weightEntries: WeightEntriesResponse?
    @Binding var aiMealLogging: Bool

    let onUpdateGoals: () -> Void
    let onLogWeight: () -> Void
    let onWeeklyReport: () -> Void
    let onEditProfile: () -> Void
    let onCustomFoods: () -> Void
    let onReminders: () -> Void
    let onPrivacyAbout: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: MacroMeshTokens.Space.xl) {
            ProfileSummaryHeader(model: model, onUpdateGoals: onUpdateGoals)

            ProfileSettingsGroup("Body and progress") {
                ProfileSettingsRow(
                    title: "Log weight",
                    systemImage: "scalemass.fill",
                    tint: MacroMeshTokens.blue,
                    value: model.currentWeightText,
                    hint: "Adds a new weight entry.",
                    action: onLogWeight
                )
                ProfileSettingsDivider()
                ProfileSettingsRow(
                    title: "Weekly report",
                    systemImage: "chart.line.uptrend.xyaxis",
                    tint: MacroMeshTokens.purple,
                    hint: "Shows a summary of your last 7 days.",
                    action: onWeeklyReport
                )
                ProfileSettingsDivider()
                ProfileSettingsRow(
                    title: "Edit profile",
                    systemImage: "person.text.rectangle.fill",
                    tint: MacroMeshTokens.textSecondary,
                    hint: "Edit your name, age, height, weight and daily targets.",
                    action: onEditProfile
                )
            }

            ProfileSettingsGroup(
                "Logging",
                footer: "When AI meal logging is on, your meal descriptions go to OpenAI to identify foods and portions. Search, barcode, labels and Quick Add work without it."
            ) {
                ProfileSettingsToggleRow(
                    title: "AI meal logging",
                    systemImage: "sparkles",
                    tint: MacroMeshTokens.accent,
                    isOn: $aiMealLogging
                )
                ProfileSettingsDivider()
                ProfileSettingsRow(
                    title: "Custom foods",
                    systemImage: "square.and.pencil",
                    tint: MacroMeshTokens.orange,
                    hint: "Opens Log to create and reuse your staples.",
                    action: onCustomFoods
                )
                ProfileSettingsDivider()
                ProfileSettingsRow(
                    title: "Reminders",
                    systemImage: "bell.fill",
                    tint: Color(uiColor: .systemRed),
                    hint: "Turn meal reminders on or off.",
                    action: onReminders
                )
            }

            ProfileSettingsGroup("Privacy") {
                ProfileSettingsRow(
                    title: "Privacy & About",
                    systemImage: "hand.raised.fill",
                    tint: MacroMeshTokens.blue,
                    hint: "Data, usage stats, version and app basics.",
                    action: onPrivacyAbout
                )
            }
        }
    }
}

private struct ProfileSummaryHeader: View {
    let model: ProfileDashboardModel
    let onUpdateGoals: () -> Void
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @ScaledMetric(relativeTo: .title) private var avatarSize: CGFloat = 56

    private var initial: String {
        String(model.displayName.trimmingCharacters(in: .whitespaces).prefix(1)).uppercased()
    }

    var body: some View {
        MMCard(padding: MacroMeshTokens.Space.lg) {
            VStack(alignment: .leading, spacing: MacroMeshTokens.Space.lg) {
                HStack(spacing: MacroMeshTokens.Space.sm) {
                    Text(initial.isEmpty ? "G" : initial)
                        .font(.system(.title2, design: .rounded, weight: .bold))
                        .foregroundStyle(MacroMeshTokens.onAccent)
                        .frame(width: avatarSize, height: avatarSize)
                        .background(MacroMeshTokens.accent, in: Circle())
                        .accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(model.displayName)
                            .font(MacroMeshTokens.TypeStyle.title)
                            .foregroundStyle(MacroMeshTokens.textPrimary)
                            .lineLimit(dynamicTypeSize.isAccessibilitySize ? 3 : 1)
                        Text(model.isGuest ? "Guest on this iPhone" : "Signed in with Apple")
                            .font(MacroMeshTokens.TypeStyle.callout)
                            .foregroundStyle(MacroMeshTokens.textSecondary)
                    }
                    Spacer(minLength: 0)
                }
                .accessibilityElement(children: .combine)
                .accessibilityLabel(model.isGuest ? "\(model.displayName), guest profile" : "\(model.displayName), account profile")

                Divider().overlay(MacroMeshTokens.separator)

                VStack(alignment: .leading, spacing: MacroMeshTokens.Space.sm) {
                    HStack(alignment: .firstTextBaseline) {
                        Text("Daily targets")
                            .font(MacroMeshTokens.TypeStyle.headline)
                            .foregroundStyle(MacroMeshTokens.textSecondary)
                            .accessibilityAddTraits(.isHeader)
                        Spacer(minLength: MacroMeshTokens.Space.xs)
                        if !dynamicTypeSize.isAccessibilitySize { updateGoalsButton }
                    }
                    HStack(alignment: .firstTextBaseline, spacing: MacroMeshTokens.Space.xxs) {
                        Text(model.calorieGoalText)
                            .font(MacroMeshTokens.TypeStyle.display)
                            .foregroundStyle(MacroMeshTokens.textPrimary)
                            .minimumScaleFactor(0.6)
                            .lineLimit(1)
                        Text("kcal a day")
                            .font(MacroMeshTokens.TypeStyle.callout)
                            .foregroundStyle(MacroMeshTokens.textSecondary)
                    }
                    .accessibilityElement(children: .combine)
                    .accessibilityLabel("Daily calorie target")
                    .accessibilityValue(model.calorieGoalText == "—" ? "Not set" : "\(model.calorieGoalText) calories")

                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: MacroMeshTokens.Space.sm) { macroTargets }
                        VStack(alignment: .leading, spacing: MacroMeshTokens.Space.sm) { macroTargets }
                    }
                    if dynamicTypeSize.isAccessibilitySize { updateGoalsButton }
                }
            }
        }
    }

    @ViewBuilder
    private var macroTargets: some View {
        ProfileMacroTarget(title: "Protein", value: model.proteinGoalText, tint: MacroMeshTokens.protein)
        ProfileMacroTarget(title: "Carbs", value: model.carbsGoalText, tint: MacroMeshTokens.carbs)
        ProfileMacroTarget(title: "Fat", value: model.fatGoalText, tint: MacroMeshTokens.fat)
    }

    private var updateGoalsButton: some View {
        Button(action: onUpdateGoals) {
            Text("Update goals")
                .font(MacroMeshTokens.TypeStyle.callout.weight(.semibold))
                .foregroundStyle(MacroMeshTokens.accent)
                .frame(minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityHint("Adjust your calorie and protein targets.")
    }
}

private struct ProfileMacroTarget: View {
    let title: String
    let value: String
    let tint: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 6) {
                Circle().fill(tint).frame(width: 8, height: 8)
                Text(title)
                    .font(MacroMeshTokens.TypeStyle.footnote.weight(.semibold))
                    .foregroundStyle(MacroMeshTokens.textSecondary)
            }
            Text(value)
                .font(MacroMeshTokens.TypeStyle.numeric)
                .foregroundStyle(MacroMeshTokens.textPrimary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(MacroMeshTokens.Space.sm)
        .background(MacroMeshTokens.surfaceRaised, in: RoundedRectangle(cornerRadius: MacroMeshTokens.radiusMedium, style: .continuous))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(title) target")
        .accessibilityValue(value == "—" ? "Not set" : value.replacingOccurrences(of: "g", with: " grams"))
    }
}

// MARK: - Settings-style building blocks

struct ProfileSettingsGroup<Content: View>: View {
    let title: String?
    let footer: String?
    let content: Content

    init(_ title: String? = nil, footer: String? = nil, @ViewBuilder content: () -> Content) {
        self.title = title
        self.footer = footer
        self.content = content()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: MacroMeshTokens.Space.xs) {
            if let title {
                Text(title)
                    .font(MacroMeshTokens.TypeStyle.footnote.weight(.semibold))
                    .foregroundStyle(MacroMeshTokens.textSecondary)
                    .textCase(.uppercase)
                    .padding(.horizontal, MacroMeshTokens.Space.md)
                    .accessibilityLabel(title)
                    .accessibilityAddTraits(.isHeader)
            }
            VStack(spacing: 0) { content }
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(MacroMeshTokens.surface, in: RoundedRectangle(cornerRadius: MacroMeshTokens.radiusLarge, style: .continuous))
                .clipShape(RoundedRectangle(cornerRadius: MacroMeshTokens.radiusLarge, style: .continuous))
            if let footer {
                Text(footer)
                    .font(MacroMeshTokens.TypeStyle.footnote)
                    .foregroundStyle(MacroMeshTokens.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, MacroMeshTokens.Space.md)
            }
        }
    }
}

struct ProfileSettingsDivider: View {
    @ScaledMetric(relativeTo: .body) private var inset: CGFloat = 58

    var body: some View {
        Divider()
            .overlay(MacroMeshTokens.separator)
            .padding(.leading, inset)
    }
}

struct ProfileSettingsIcon: View {
    let systemImage: String
    let tint: Color
    @ScaledMetric(relativeTo: .body) private var size: CGFloat = 30

    var body: some View {
        Image(systemName: systemImage)
            .font(.system(size: size * 0.5, weight: .semibold))
            .foregroundStyle(.white)
            .frame(width: size, height: size)
            .background(tint, in: RoundedRectangle(cornerRadius: size * 0.24, style: .continuous))
            .accessibilityHidden(true)
    }
}

struct ProfileSettingsRow: View {
    let title: String
    let systemImage: String
    let tint: Color
    var value: String? = nil
    var role: ButtonRole? = nil
    var showsChevron = true
    var hint: String? = nil
    let action: () -> Void
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @Environment(\.isEnabled) private var isEnabled

    private var titleColor: Color {
        role == .destructive ? MacroMeshTokens.destructive : MacroMeshTokens.textPrimary
    }

    var body: some View {
        Button(role: role, action: action) {
            HStack(spacing: MacroMeshTokens.Space.sm) {
                ProfileSettingsIcon(systemImage: systemImage, tint: role == .destructive ? MacroMeshTokens.destructive : tint)
                if dynamicTypeSize.isAccessibilitySize {
                    VStack(alignment: .leading, spacing: 2) {
                        titleText
                        if let value { valueText(value) }
                    }
                } else {
                    titleText
                    Spacer(minLength: MacroMeshTokens.Space.xs)
                    if let value { valueText(value) }
                }
                if dynamicTypeSize.isAccessibilitySize { Spacer(minLength: 0) }
                if showsChevron {
                    Image(systemName: "chevron.right")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(MacroMeshTokens.textTertiary)
                        .accessibilityHidden(true)
                }
            }
            .padding(.horizontal, MacroMeshTokens.Space.md)
            .padding(.vertical, MacroMeshTokens.Space.sm)
            .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
            .contentShape(Rectangle())
            .opacity(isEnabled ? 1 : 0.45)
        }
        .buttonStyle(ProfileSettingsRowStyle())
        .accessibilityLabel(title)
        .accessibilityValue(value ?? "")
        .accessibilityHint(hint ?? "")
    }

    private var titleText: some View {
        Text(title)
            .font(MacroMeshTokens.TypeStyle.body)
            .foregroundStyle(titleColor)
            .multilineTextAlignment(.leading)
    }

    private func valueText(_ value: String) -> some View {
        Text(value)
            .font(MacroMeshTokens.TypeStyle.body.monospacedDigit())
            .foregroundStyle(MacroMeshTokens.textSecondary)
            .multilineTextAlignment(.leading)
    }
}

struct ProfileSettingsToggleRow: View {
    let title: String
    let systemImage: String
    let tint: Color
    @Binding var isOn: Bool

    var body: some View {
        HStack(spacing: MacroMeshTokens.Space.sm) {
            ProfileSettingsIcon(systemImage: systemImage, tint: tint)
            Toggle(title, isOn: $isOn)
                .font(MacroMeshTokens.TypeStyle.body)
                .foregroundStyle(MacroMeshTokens.textPrimary)
                .tint(MacroMeshTokens.primary)
        }
        .padding(.horizontal, MacroMeshTokens.Space.md)
        .padding(.vertical, MacroMeshTokens.Space.xs)
        .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
    }
}

private struct ProfileSettingsRowStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .background(configuration.isPressed ? MacroMeshTokens.separator.opacity(0.35) : Color.clear)
    }
}

struct SnapshotMetric: View {
    let title: String
    let value: String

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(title)
                .font(.caption)
                .foregroundColor(MacroMeshTheme.muted)
            Text(value)
                .font(.subheadline.weight(.semibold))
                .foregroundColor(MacroMeshTheme.text)
                .lineLimit(1)
                .minimumScaleFactor(0.75)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}
