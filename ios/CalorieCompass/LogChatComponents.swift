import SwiftUI

extension View {
    func logToolSheetChrome(_ title: String) -> some View {
        navigationTitle(title)
            .toolbarTitleDisplayMode(.inline)
            .tint(MacroMeshTokens.accent)
            .background { MacroMeshTokens.groupedBackground.ignoresSafeArea() }
    }
}

extension TextField where Label == Text {
    init(logTitle title: LocalizedStringKey, text: Binding<String>) {
        self.init(title, text: text, prompt: Text(title).foregroundColor(MacroMeshTokens.textSecondary))
    }
}

struct LogToolTextFieldStyle: TextFieldStyle {
    func _body(configuration: TextField<Self._Label>) -> some View {
        configuration
            .font(.body)
            .padding(.horizontal, MacroMeshTokens.Space.sm)
            .frame(minHeight: 44)
            .background(MacroMeshTokens.surface, in: RoundedRectangle(cornerRadius: MacroMeshTokens.radiusMedium))
    }
}

struct LogToolButtonStyle: ButtonStyle {
    let prominent: Bool
    @Environment(\.isEnabled) private var isEnabled

    static let primary = Self(prominent: true)
    static let secondary = Self(prominent: false)

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(prominent ? MacroMeshTokens.onAccent : MacroMeshTokens.accent)
            .multilineTextAlignment(.center)
            .padding(.horizontal, MacroMeshTokens.Space.xs)
            .padding(.vertical, MacroMeshTokens.Space.xs)
            .frame(maxWidth: .infinity, minHeight: 44)
            .background(
                (prominent ? MacroMeshTokens.accent : MacroMeshTokens.surface)
                    .opacity(configuration.isPressed ? 0.7 : 1),
                in: RoundedRectangle(cornerRadius: MacroMeshTokens.radiusMedium)
            )
            .opacity(isEnabled ? 1 : 0.5)
    }
}

struct LearnedMealSuggestionCard: View {
    let suggestion: LearnedMealSuggestion
    let onAdd: () -> Void
    let onDismiss: () -> Void

    var body: some View {
        AppCard(padding: 12) {
            HStack(alignment: .top, spacing: 10) {
                Image(systemName: "sparkles")
                    .font(.subheadline.weight(.semibold))
                    .foregroundColor(MacroMeshTheme.primary)
                    .frame(width: 32, height: 32)
                    .background(MacroMeshTheme.cardSubtle)
                    .clipShape(Circle())

                VStack(alignment: .leading, spacing: 4) {
                    Text(suggestion.title)
                        .font(.subheadline.weight(.semibold))
                        .foregroundColor(MacroMeshTheme.text)
                    Text(suggestion.detail)
                        .font(.caption)
                        .foregroundColor(MacroMeshTheme.muted)
                        .fixedSize(horizontal: false, vertical: true)
                    Button(action: onAdd) {
                        Label("Add to review", systemImage: "plus")
                    }
                    .buttonStyle(HistoryActionButtonStyle())
                    .accessibilityHint("Adds this previously confirmed food to the pending meal. Nothing is saved yet.")
                }

                Spacer(minLength: 0)

                Button(action: onDismiss) {
                    Image(systemName: "xmark")
                        .font(.caption.weight(.bold))
                        .foregroundColor(MacroMeshTheme.muted)
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                }
                .accessibilityLabel("Dismiss suggestion")
            }
        }
    }
}

struct LogActionGlyph: View {
    let icon: String

    var body: some View {
        Image(systemName: icon)
            .font(.system(size: 18, weight: .semibold))
            .foregroundStyle(MacroMeshTokens.accent)
            .frame(width: 44, height: 44)
            .contentShape(Rectangle())
    }
}

struct LogActionButton: View {
    let title: String
    let icon: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            LogActionGlyph(icon: icon)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(title)
    }
}

struct QuickMealRail: View {
    let title: String
    let emptyText: String
    let meals: [ReusableMealSummary]
    let label: String
    let onSelect: (ReusableMealSummary) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title)
                .font(.caption.weight(.semibold))
                .foregroundColor(MacroMeshTheme.muted)
            if meals.isEmpty {
                Text(emptyText)
                    .font(.caption2)
                    .foregroundColor(MacroMeshTheme.muted)
            } else {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 10) {
                        ForEach(meals) { meal in
                            QuickRepeatMealButton(meal: meal, label: label) {
                                onSelect(meal)
                            }
                        }
                    }
                    .padding(.vertical, 2)
                }
            }
        }
    }
}

struct QuickRepeatMealButton: View {
    let meal: ReusableMealSummary
    let label: String
    let action: () -> Void
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @ScaledMetric(relativeTo: .body) private var cardWidth: CGFloat = 144

    var body: some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 4) {
                Text(label)
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(MacroMeshTokens.accent)
                    .textCase(.uppercase)
                Text(meal.title)
                    .font(.caption.weight(.semibold))
                    .foregroundColor(MacroMeshTheme.text)
                    .lineLimit(dynamicTypeSize.isAccessibilitySize ? nil : 2)
                Text("\(meal.totalCalories.displayWhole) cal")
                    .font(.caption2)
                    .foregroundColor(MacroMeshTheme.muted)
            }
            .frame(width: min(cardWidth, 320), alignment: .leading)
            .padding(10)
            .background(MacroMeshTokens.surface)
            .clipShape(RoundedRectangle(cornerRadius: MacroMeshTokens.radiusMedium, style: .continuous))
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Review \(meal.title)")
    }
}

struct ChatBubble: View {
    let role: String
    let text: String

    var isUser: Bool { role == "user" }

    var body: some View {
        HStack(spacing: 0) {
            if isUser { Spacer(minLength: 24) }
            Text(text)
                .font(MacroMeshTokens.TypeStyle.callout)
                .foregroundStyle(MacroMeshTokens.textPrimary)
                .multilineTextAlignment(.leading)
                .padding(.horizontal, MacroMeshTokens.Space.sm)
                .padding(.vertical, MacroMeshTokens.Space.xs)
                .background(
                    isUser ? MacroMeshTokens.accent.opacity(0.12) : MacroMeshTokens.surface,
                    in: RoundedRectangle(cornerRadius: MacroMeshTokens.radiusMedium)
                )
                .accessibilityLabel((isUser ? "You: " : "MacroMesh: ") + text)
            if !isUser { Spacer(minLength: 24) }
        }
    }
}

struct AssistantTypingCard: View {
    var body: some View {
        HStack(spacing: 10) {
            ProgressView()
                .tint(MacroMeshTheme.primary)
            VStack(alignment: .leading, spacing: 2) {
                Text("Checking nutrition")
                    .font(.subheadline.weight(.semibold))
                    .foregroundColor(MacroMeshTheme.text)
                Text("Matching food, serving, and confidence…")
                    .font(.caption)
                    .foregroundColor(MacroMeshTheme.muted)
            }
            Spacer()
        }
        .padding(14)
        .background(MacroMeshTheme.card)
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        .shadow(color: MacroMeshTheme.shadow, radius: 10, x: 0, y: 6)
        .transition(.opacity.combined(with: .move(edge: .bottom)))
    }
}

struct NutritionDisclaimerView: View {
    var body: some View {
        Text("Nutrition estimates are approximate and not medical advice. Review before saving.")
            .font(.caption2)
            .foregroundColor(MacroMeshTheme.muted)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityLabel("Nutrition estimates are approximate and not medical advice. Review before saving.")
    }
}
