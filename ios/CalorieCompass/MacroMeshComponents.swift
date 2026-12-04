import SwiftUI

// Existing components keep the foundation render stable while screens migrate.
struct MMCard<Content: View>: View {
    private let padding: CGFloat
    private let content: Content

    init(padding: CGFloat = MacroMeshTokens.Space.md, @ViewBuilder content: () -> Content) {
        self.padding = padding
        self.content = content()
    }

    var body: some View {
        content
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(MacroMeshTokens.surface, in: RoundedRectangle(cornerRadius: MacroMeshTokens.radiusLarge))
    }
}
typealias MMSectionHeader = SectionHeader
typealias MMPrimaryButton = PrimaryCTAButtonStyle
typealias MMSecondaryButton = SecondaryCTAButtonStyle
struct MMMacroBar: View {
    let title: String
    let value: Double
    let goal: Double
    let unit: String
    let tint: Color

    private var progress: Double { goal > 0 ? min(max(value / goal, 0), 1) : 0 }
    private var amount: String { "\(value.displayWhole) / \(goal.displayWhole) \(unit)" }

    var body: some View {
        VStack(alignment: .leading, spacing: MacroMeshTokens.Space.xs) {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) {
                    name.fixedSize(horizontal: true, vertical: false)
                    Spacer(minLength: 0)
                    amountLabel.fixedSize(horizontal: true, vertical: false)
                }
                VStack(alignment: .leading, spacing: MacroMeshTokens.Space.xxs) {
                    name
                    amountLabel
                }
            }
            ProgressView(value: progress).tint(tint)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(title)
        .accessibilityValue(amount)
    }

    private var name: some View {
        Text(title)
            .font(MacroMeshTokens.TypeStyle.callout.weight(.semibold))
            .foregroundStyle(MacroMeshTokens.textPrimary)
    }

    private var amountLabel: some View {
        Text(amount)
            .font(MacroMeshTokens.TypeStyle.footnote.monospacedDigit())
            .foregroundStyle(MacroMeshTokens.textSecondary)
    }
}

typealias MMStatTile = MetricTile
typealias MMTrustBadge = FoodTrustBadge
typealias MMEmptyState = EmptyStateCard
typealias MMSkeleton = MacroMeshLoadingState
typealias MMInlineError = InlineRecoveryCard
