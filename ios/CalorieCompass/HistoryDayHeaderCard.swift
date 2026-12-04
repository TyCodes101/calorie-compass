import SwiftUI

struct HistoryDayHeaderCard: View {
    let date: String
    let meals: [MealResponse]
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    private var totalCals: Int { meals.reduce(0) { $0 + Int($1.safeTotalCalories) } }
    private var hasAnyCalories: Bool { totalCals > 0 }

    var body: some View {
        let layout = dynamicTypeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
            : AnyLayout(HStackLayout(alignment: .firstTextBaseline))
        layout {
            VStack(alignment: .leading, spacing: 2) {
                Text(date)
                    .font(.headline.weight(.semibold))
                    .foregroundColor(MacroMeshTokens.textPrimary)
                Text("\(meals.count) meal\(meals.count == 1 ? "" : "s")")
                    .font(.caption)
                    .foregroundColor(MacroMeshTokens.textSecondary)
            }
            if !dynamicTypeSize.isAccessibilitySize { Spacer(minLength: 8) }
            if meals.isEmpty {
                EmptyView()
            } else if hasAnyCalories {
                Text("\(totalCals) cal")
                    .font(.subheadline.weight(.semibold))
                    .foregroundColor(MacroMeshTokens.textPrimary)
            } else {
                Badge("Needs review", color: MacroMeshTheme.orange)
                    .accessibilityLabel("Missing nutrition totals")
            }
        }
        .padding(.horizontal, 2)
        .padding(.top, 10)
        .padding(.bottom, 2)
        .accessibilityElement(children: .combine)
    }
}
