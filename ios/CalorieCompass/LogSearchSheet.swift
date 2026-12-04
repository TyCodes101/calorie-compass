import SwiftUI
import UIKit

struct FoodSearchSheet: View {
    let onSelect: (FoodSearchResult) -> Void
    let onQuickAdd: () -> Void
    let onCreateCustomFood: (String) -> Void
    let onScanLabel: () -> Void
    let onScanBarcode: () -> Void
    let onDescribeWithAI: (String) -> Void
    @AppStorage(AIMealLoggingConsent.storageKey) private var aiConsent = AIMealLoggingConsent.undecided
    @Environment(\.dismiss) private var dismiss
    @State private var query = ""
    @State private var results: [FoodSearchResult] = []
    @State private var isLoading = false
    @State private var message: String?
    @State private var errorMessage: String?
    @State private var clarificationQuestion: String?
    @State private var submittedQuery = ""
    @State private var inFlightQuery: String?
    @State private var lastFailedQuery: String?
    @State private var requestID = UUID()
    @State private var debounceWorkItem: DispatchWorkItem?
    @State private var searchTask: Task<Void, Never>?
    @FocusState private var searchFocused: Bool

    var body: some View {
        NavigationView {
            VStack(alignment: .leading, spacing: 14) {
                HStack(spacing: 10) {
                    TextField("Search foods", text: $query)
                        .textFieldStyle(MacroMeshTextFieldStyle())
                        .submitLabel(.search)
                        .onSubmit(search)
                        .onChange(of: query) { _, newValue in
                            scheduleSearch(for: newValue)
                        }
                        .focused($searchFocused)
                        .accessibilityLabel("Search foods")
                    Button(action: search) {
                        if isLoading {
                            ProgressView().tint(.white)
                        } else {
                            Image(systemName: "magnifyingglass")
                                .font(.headline.weight(.semibold))
                        }
                    }
                    .buttonStyle(PrimaryCTAButtonStyle())
                    .frame(width: 54)
                    .disabled(!canSearch)
                    .accessibilityLabel("Search")
                }
                if let message {
                    Text(message)
                        .font(.caption)
                        .foregroundColor(MacroMeshTheme.muted)
                }
                if let clarificationQuestion {
                    Label(clarificationQuestion, systemImage: "questionmark.circle")
                        .font(.caption.weight(.semibold))
                        .foregroundColor(MacroMeshTheme.primaryDark)
                        .padding(10)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(MacroMeshTheme.cardSubtle)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
                if let errorMessage {
                    VStack(alignment: .leading, spacing: 8) {
                        Text(errorMessage)
                            .font(.caption)
                            .foregroundColor(.red)
                        Button("Retry") {
                            retrySearch()
                        }
                        .buttonStyle(SecondaryCTAButtonStyle())
                    }
                }
                ScrollView {
                    LazyVStack(spacing: 10) {
                        if isLoading {
                            ProgressView("Searching foods")
                                .frame(maxWidth: .infinity, minHeight: 120)
                                .foregroundColor(MacroMeshTheme.muted)
                        } else if results.isEmpty && submittedQuery.isEmpty {
                            FoodSearchEmptyState(
                                title: "Search verified foods",
                                message: "Try a restaurant item, brand, common food, favorite, or recent meal."
                            )
                        } else if results.isEmpty && errorMessage == nil {
                            FoodSearchEmptyState(
                                title: "No matches found",
                                message: "Search again or add the food yourself."
                            )
                            Button("Create custom food") { onCreateCustomFood(submittedQuery) }
                                .buttonStyle(PrimaryCTAButtonStyle())
                            Button("Scan nutrition label", action: onScanLabel)
                                .buttonStyle(SecondaryCTAButtonStyle())
                            if BarcodeCameraPermissionState.current != .unavailable {
                                Button("Scan barcode", action: onScanBarcode)
                                    .buttonStyle(SecondaryCTAButtonStyle())
                            }
                            if aiConsent.canSend {
                                Button("Describe it to the assistant") { onDescribeWithAI(submittedQuery) }
                                    .buttonStyle(SecondaryCTAButtonStyle())
                            }
                            Button("Quick add", action: onQuickAdd)
                                .buttonStyle(SecondaryCTAButtonStyle())
                        }
                        ForEach(results) { result in
                            FoodSearchResultRow(result: result) {
                                onSelect(result)
                                dismiss()
                            }
                        }
                    }
                }
                .accessibilityIdentifier("Food search results")
                if results.isEmpty && !isLoading && (submittedQuery.isEmpty || errorMessage != nil) {
                    Button("Quick Add Calories/Macros") {
                        onQuickAdd()
                    }
                    .buttonStyle(SecondaryCTAButtonStyle())
                }
            }
            .padding(18)
            .navigationTitle("Food Search")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } }
            }
            .onAppear {
                searchFocused = true
            }
            .onDisappear {
                debounceWorkItem?.cancel()
                searchTask?.cancel()
            }
        }
    }

    private var canSearch: Bool {
        query.trimmingCharacters(in: .whitespacesAndNewlines).count >= 2
    }

    private func scheduleSearch(for rawQuery: String) {
        debounceWorkItem?.cancel()
        let trimmed = rawQuery.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.count >= 2 else {
            requestID = UUID()
            searchTask?.cancel()
            searchTask = nil
            inFlightQuery = nil
            submittedQuery = ""
            results = []
            message = nil
            clarificationQuestion = nil
            errorMessage = nil
            isLoading = false
            return
        }
        let workItem = DispatchWorkItem { search() }
        debounceWorkItem = workItem
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3, execute: workItem)
    }

    private func search() {
        let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.count >= 2 else { return }
        if trimmed == submittedQuery && !results.isEmpty { return }
        if trimmed == inFlightQuery { return }
        debounceWorkItem?.cancel()
        searchTask?.cancel()
        let currentRequestID = UUID()
        requestID = currentRequestID
        inFlightQuery = trimmed
        submittedQuery = trimmed
        isLoading = true
        errorMessage = nil
        clarificationQuestion = nil
        message = "Searching verified sources, custom foods, recents, and favorites..."
        searchTask = BackendService.searchFoods(query: trimmed) { result in
            DispatchQueue.main.async {
                guard requestID == currentRequestID else { return }
                isLoading = false
                inFlightQuery = nil
                searchTask = nil
                switch result {
                case .success(let response):
                    results = response.results
                    clarificationQuestion = response.clarificationQuestion
                    let quietlyCorrected = response.normalizedQuery.caseInsensitiveCompare(trimmed) != .orderedSame
                    message = response.results.isEmpty
                        ? nil
                        : quietlyCorrected
                            ? "Showing results for \(response.normalizedQuery)."
                            : "\(response.results.count) result\(response.results.count == 1 ? "" : "s") for \(response.normalizedQuery)."
                    lastFailedQuery = nil
                    let announcement = response.clarificationQuestion
                        ?? "Found \(response.results.count) food result\(response.results.count == 1 ? "" : "s")"
                    UIAccessibility.post(notification: .announcement, argument: announcement)
                case .failure(let error):
                    results = []
                    message = nil
                    lastFailedQuery = trimmed
                    errorMessage = RetryCopy.nonDestructiveFailure(action: "search foods", error: error)
                    UIAccessibility.post(notification: .announcement, argument: "Food search failed. Retry is available.")
                }
            }
        }
    }

    private func retrySearch() {
        guard let lastFailedQuery else { return }
        query = lastFailedQuery
        submittedQuery = ""
        search()
    }
}

struct FoodSearchEmptyState: View {
    let title: String
    let message: String

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title)
                .font(.subheadline.weight(.semibold))
                .foregroundColor(MacroMeshTheme.text)
            Text(message)
                .font(.caption)
                .foregroundColor(MacroMeshTheme.muted)
        }
        .padding(14)
        .frame(maxWidth: .infinity, minHeight: 112, alignment: .leading)
        .background(MacroMeshTheme.cardSubtle)
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
    }
}

struct FoodSearchResultRow: View {
    let result: FoodSearchResult
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(alignment: .top, spacing: 12) {
                FoodAvatar(name: result.name)
                VStack(alignment: .leading, spacing: 4) {
                    Text(result.name)
                        .font(.subheadline.weight(.semibold))
                        .foregroundColor(MacroMeshTheme.text)
                        .lineLimit(2)
                    if let subtitle {
                        Text(subtitle)
                            .font(.caption)
                            .foregroundColor(MacroMeshTheme.muted)
                            .lineLimit(1)
                    }
                    Text("\(result.servingQuantity.cleanServingQuantity) \(result.servingUnit) | \(result.calories.displayWhole) cal")
                        .font(.caption)
                        .foregroundColor(MacroMeshTheme.muted)
                    HStack(spacing: 6) {
                        FoodTrustBadge(presentation: trustPresentation)
                    }
                    Text(trustPresentation.explanation)
                        .font(.caption2)
                        .foregroundColor(MacroMeshTheme.muted)
                        .fixedSize(horizontal: false, vertical: true)
                    Text("\(result.protein.displayWhole)g protein | \(result.carbs.displayWhole)g carbs | \(result.fat.displayWhole)g fat")
                        .font(.caption2)
                        .foregroundColor(MacroMeshTheme.muted)
                    if let reason = result.reason, !reason.isEmpty {
                        Text(reason)
                            .font(.caption2)
                            .foregroundColor(MacroMeshTheme.muted)
                            .lineLimit(2)
                    }
                }
                Spacer()
                Image(systemName: "chevron.right")
                    .foregroundColor(MacroMeshTheme.muted)
            }
            .padding(14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(result.estimated ? MacroMeshTheme.cardSubtle : MacroMeshTheme.card)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(MacroMeshTheme.border, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(accessibilityText)
    }

    private var subtitle: String? {
        result.restaurant ?? result.brand ?? result.sourceName
    }

    private var trustPresentation: FoodTrustPresentation {
        let item = result.items.first
        return FoodTrustPresentation.build(
            sourceType: result.sourceType ?? item?.source_type,
            sourceName: result.sourceName ?? item?.source_name,
            providerUsed: result.providerId ?? item?.provider_used,
            matchType: item?.match_type,
            usedAiFallback: item?.used_ai_fallback,
            isTrusted: item?.is_trusted,
            reviewStatus: item?.review_status,
            modifierResolution: item?.modifier_resolution,
            sourceLabel: result.sourceLabel
        )
    }

    private var accessibilityText: String {
        var parts = [
            "Review \(result.name)",
            "\(result.servingQuantity.cleanServingQuantity) \(result.servingUnit)",
            "\(result.calories.displayWhole) calories",
            trustPresentation.badge,
            trustPresentation.explanation
        ]
        if result.needsReview {
            parts.append("Needs review")
        }
        return parts.joined(separator: ", ")
    }
}

struct FoodSearchBadge: View {
    let text: String
    let emphasized: Bool

    var body: some View {
        Text(text)
            .font(.caption2.weight(.bold))
            .foregroundColor(emphasized ? MacroMeshTheme.primaryDark : MacroMeshTheme.muted)
            .padding(.horizontal, 8)
            .padding(.vertical, 4)
            .background(emphasized ? MacroMeshTheme.cardSubtle : MacroMeshTheme.card)
            .clipShape(Capsule())
            .overlay(Capsule().stroke(MacroMeshTheme.border, lineWidth: 1))
    }
}
