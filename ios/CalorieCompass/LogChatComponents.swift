import SwiftUI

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
                        .frame(width: 32, height: 32)
                }
                .accessibilityLabel("Dismiss suggestion")
            }
        }
    }
}

struct PromptChip: View {
    let text: String

    var body: some View {
        Text(text)
            .font(.caption.weight(.medium))
            .foregroundColor(MacroMeshTheme.primaryDark)
            .padding(.horizontal, 10)
            .padding(.vertical, 7)
            .background(MacroMeshTheme.cardSubtle)
            .clipShape(Capsule())
    }
}

struct LogActionButton: View {
    let title: String
    let icon: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Label(title, systemImage: icon)
                .font(.caption.weight(.semibold))
                .foregroundColor(MacroMeshTheme.primaryDark)
                .frame(maxWidth: .infinity, minHeight: 38)
                .background(MacroMeshTheme.cardSubtle)
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(title)
    }
}

struct LogActionSectionHeader: View {
    let title: String

    var body: some View {
        Text(title)
            .font(.caption.weight(.semibold))
            .foregroundColor(MacroMeshTheme.muted)
            .textCase(.uppercase)
            .tracking(0.8)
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

    var body: some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 4) {
                Text(label)
                    .font(.caption2.weight(.bold))
                    .foregroundColor(MacroMeshTheme.primary)
                    .textCase(.uppercase)
                Text(meal.title)
                    .font(.caption.weight(.semibold))
                    .foregroundColor(MacroMeshTheme.text)
                    .lineLimit(2)
                Text("\(meal.totalCalories.displayWhole) cal")
                    .font(.caption2)
                    .foregroundColor(MacroMeshTheme.muted)
            }
            .frame(width: 144, alignment: .leading)
            .padding(10)
            .background(MacroMeshTheme.cardSubtle)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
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
        HStack(alignment: .bottom, spacing: 10) {
            if isUser { Spacer(minLength: 44) }
            VStack(alignment: isUser ? .trailing : .leading, spacing: 6) {
                Text(isUser ? "You" : "MacroMesh")
                    .font(.caption2.weight(.bold))
                    .foregroundColor(MacroMeshTheme.muted)
                Text(text)
                    .font(.callout)
                    .foregroundColor(isUser ? .white : MacroMeshTheme.text)
                    .multilineTextAlignment(isUser ? .trailing : .leading)
                    .padding(.horizontal, 13)
                    .padding(.vertical, 9)
                    .background(isUser ? MacroMeshTheme.primary : MacroMeshTheme.card)
                    .overlay(
                        RoundedRectangle(cornerRadius: 20, style: .continuous)
                            .stroke(isUser ? Color.clear : MacroMeshTheme.border, lineWidth: 1)
                    )
                    .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
                    .shadow(color: MacroMeshTheme.shadow.opacity(isUser ? 0.12 : 0.08), radius: 8, x: 0, y: 5)
                    .frame(maxWidth: 300, alignment: isUser ? .trailing : .leading)
                    .accessibilityLabel((isUser ? "You: " : "MacroMesh: ") + text)
            }
            if !isUser { Spacer(minLength: 44) }
        }
        .animation(.easeInOut(duration: 0.18), value: text)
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
