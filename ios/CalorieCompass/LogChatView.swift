//
//  LogChatView.swift
//  CalorieCompass
//
//  Native chat logger main view for Phase 2A
//
import AVFoundation
import PhotosUI
import StoreKit
import SwiftUI
import UIKit
import Vision

enum BarcodeCameraPermissionState: Equatable {
    case notDetermined
    case authorized
    case denied
    case restricted
    case unavailable

    static var current: BarcodeCameraPermissionState {
        from(status: AVCaptureDevice.authorizationStatus(for: .video), hasCamera: BarcodeCameraAvailability.hasVideoCamera)
    }

    static func from(status: AVAuthorizationStatus, hasCamera: Bool) -> BarcodeCameraPermissionState {
        guard hasCamera else { return .unavailable }
        switch status {
        case .notDetermined: return .notDetermined
        case .authorized: return .authorized
        case .denied: return .denied
        case .restricted: return .restricted
        @unknown default: return .restricted
        }
    }

    var allowsScanning: Bool { self == .authorized }

    var permissionCopy: String {
        switch self {
        case .notDetermined:
            return "MacroMesh uses the camera only to read barcodes. No photo is saved from barcode scanning."
        case .authorized:
            return "MacroMesh uses the camera only to read barcodes. Point at a UPC or EAN code to look it up for review before saving."
        case .denied:
            return "Camera access is off. Enter the barcode manually, create a custom food, or describe the item."
        case .restricted:
            return "Camera access is restricted on this device. Manual barcode entry is still available."
        case .unavailable:
            return "Camera scanning is not available on this device. Manual barcode entry is still available."
        }
    }
}

enum BarcodeCameraAvailability {
    static var hasVideoCamera: Bool {
        AVCaptureDevice.default(for: .video) != nil
    }
}

struct BarcodeLookupFallbackModel: Equatable {
    let barcode: String

    var normalizedBarcode: String {
        barcode.filter(\.isNumber)
    }

    var canLookup: Bool {
        (8...14).contains(normalizedBarcode.count)
    }

    var aiDescriptionPrompt: String {
        if normalizedBarcode.isEmpty {
            return "Describe the food or package so MacroMesh can estimate it for review."
        }
        return "Barcode \(normalizedBarcode): describe the food or package so MacroMesh can estimate it for review."
    }
}

struct NutritionLabelOCRResult: Equatable {
    let rawText: String
    let lines: [String]

    var hasUsableText: Bool { !lines.isEmpty }

    static func fromRecognizedText(_ recognizedText: [String]) -> NutritionLabelOCRResult {
        let lines = recognizedText
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression) }
            .filter { !$0.isEmpty }
        return NutritionLabelOCRResult(rawText: lines.joined(separator: "\n"), lines: lines)
    }
}

enum NutritionLabelManualEntryBuilder {
    static func build(
        foodName: String, calories: Double, protein: Double, carbs: Double, fat: Double,
        extractedText: String?, quantity: Double = 1, unit: String = "label",
        fiber: Double = 0, sugar: Double = 0, sodium: Double = 0
    ) -> MealRequestItem? {
        let cleanedName = foodName.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
        guard !cleanedName.isEmpty,
              quantity.isFinite, quantity > 0, !unit.isEmpty,
              [calories, protein, carbs, fat, fiber, sugar, sodium].allSatisfy({ $0.isFinite && $0 >= 0 }) else {
            return nil
        }

        let cleanedText = extractedText?.trimmingCharacters(in: .whitespacesAndNewlines)
        let note: String
        if let cleanedText, !cleanedText.isEmpty {
            note = "Values verified manually against the label photo."
        } else {
            note = "Nutrition label values entered manually."
        }

        return MealRequestItem(
            food_name: cleanedName,
            quantity: quantity,
            unit: unit,
            calories: calories,
            protein: protein,
            carbs: carbs,
            fat: fat,
            fiber: fiber,
            sugar: sugar,
            sodium: sodium,
            notes: note,
            source_type: "AI_ESTIMATE",
            source_name: "Nutrition label manual entry",
            confidence_label: "User-entered",
            is_trusted: false,
            catalog_food_id: nil
        )
    }
}

enum AIMealLoggingConsent: String {
    case undecided, granted, denied

    static let storageKey = "macroMesh.aiMealLoggingConsent"
    static let disclosure = "When you use AI meal logging, MacroMesh sends your meal descriptions and relevant meal history and preferences to OpenAI to identify foods and portions. You can log with search, barcode, nutrition labels or Quick Add instead."

    var canSend: Bool { self == .granted }
    var shouldAsk: Bool { self == .undecided }
}

enum LogActionSheet: Identifiable {
    case foodSearch
    case barcode(prefersCamera: Bool)
    case quickAdd(barcode: String?)
    case customFood(barcode: String?, name: String? = nil)
    case aiConsent
    case nutritionLabel(barcode: String? = nil)
    case restaurantMenu

    var id: String {
        switch self {
        case .foodSearch: return "food-search"
        case .barcode(let prefersCamera): return prefersCamera ? "barcode-camera" : "barcode-manual"
        case .quickAdd(let barcode): return "quick-add-\(barcode ?? "none")"
        case .customFood(let barcode, let name): return "custom-food-\(barcode ?? name ?? "none")"
        case .aiConsent: return "ai-consent"
        case .nutritionLabel(let barcode): return "nutrition-label-\(barcode ?? "none")"
        case .restaurantMenu: return "restaurant-menu"
        }
    }
}

enum LogToolLaunch: String, CaseIterable, Equatable {
    case foodSearch
    case barcodeManual
    case barcodeCamera
    case quickAdd
    case customFood
    case nutritionLabel

    var sheet: LogActionSheet {
        switch self {
        case .foodSearch: return .foodSearch
        case .barcodeManual: return .barcode(prefersCamera: false)
        case .barcodeCamera: return .barcode(prefersCamera: true)
        case .quickAdd: return .quickAdd(barcode: nil)
        case .customFood: return .customFood(barcode: nil)
        case .nutritionLabel: return .nutritionLabel()
        }
    }
}

enum LogToolCatalog {
    static let foodToolTitles = ["Food Search", "Enter Barcode", "Quick Add", "Custom Food"]
    static let cameraToolTitles = ["Scan Barcode", "Scan Label", "Scan Menu"]
    static var allTitles: [String] { foodToolTitles + cameraToolTitles }
}

private struct RecentSavedMealSnapshot {
    let id: String?
    let signature: String
    let savedAt: Date
    let items: [MealRequestItem]

    var canUndo: Bool {
        Date().timeIntervalSince(savedAt) <= 120
    }
}

struct LearnedMealSuggestion: Identifiable, Equatable {
    let id: String
    let item: MealRequestItem
    let title: String
    let detail: String
}

enum LearnedMealSuggestionBuilder {
    private struct Candidate {
        var item: MealRequestItem
        var score: Int
        var occurrences: Int
    }

    static func build(
        currentItems: [MealItem],
        favoriteMeals: [ReusableMealSummary],
        recentMeals: [ReusableMealSummary]
    ) -> LearnedMealSuggestion? {
        let currentNames = currentItems.map { normalize($0.name) }.filter { !$0.isEmpty }
        guard !currentNames.isEmpty else { return nil }

        var candidates: [String: Candidate] = [:]
        addCandidates(from: favoriteMeals, weight: 3, currentNames: currentNames, candidates: &candidates)
        addCandidates(from: recentMeals, weight: 1, currentNames: currentNames, candidates: &candidates)

        guard let best = candidates.values.sorted(by: {
            $0.score > $1.score || ($0.score == $1.score && $0.item.food_name < $1.item.food_name)
        }).first else { return nil }

        let key = "\(normalize(best.item.food_name)):\(best.item.quantity):\(best.item.unit.lowercased())"
        return LearnedMealSuggestion(
            id: key,
            item: best.item,
            title: "Often logged with \(best.item.food_name)",
            detail: best.occurrences > 1
                ? "You have paired these before. Add it to this review?"
                : "You logged these together before. Add it to this review?"
        )
    }

    private static func addCandidates(
        from meals: [ReusableMealSummary],
        weight: Int,
        currentNames: [String],
        candidates: inout [String: Candidate]
    ) {
        for meal in meals {
            guard let items = meal.items, items.contains(where: { item in
                currentNames.contains(where: { identitiesMatch($0, normalize(item.food_name)) })
            }) else { continue }

            for item in items {
                let identity = normalize(item.food_name)
                guard !identity.isEmpty,
                      !currentNames.contains(where: { identitiesMatch($0, identity) }),
                      item.is_trusted != false,
                      item.source_type != "AI_ESTIMATE" else { continue }

                var candidate = candidates[identity] ?? Candidate(item: item, score: 0, occurrences: 0)
                candidate.score += weight
                candidate.occurrences += 1
                candidates[identity] = candidate
            }
        }
    }

    private static func identitiesMatch(_ left: String, _ right: String) -> Bool {
        left == right || (left.count >= 5 && right.count >= 5 && (left.contains(right) || right.contains(left)))
    }

    private static func normalize(_ value: String) -> String {
        value
            .folding(options: [.diacriticInsensitive, .caseInsensitive], locale: .current)
            .lowercased()
            .replacingOccurrences(of: "[^a-z0-9]+", with: " ", options: .regularExpression)
            .replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }
}

struct LogChatView: View {
    @Environment(\.requestReview) private var requestReview
    @AppStorage(OnboardingState.exampleKey) private var showSetupExamples = false
    @State private var reviewSource = MealUsageSource.chat
    @State private var initialReviewItems: [MealRequestItem] = []
    @EnvironmentObject private var sessionStore: SessionStore
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var messages: [MealAssistantTranscriptMessage] = []
    @State private var inputText = ""
    @State private var isLoading = false
    @State private var activeMealAssistantRequestID: UUID?
    @State private var error: String?
    @State private var retryMessage: String?
    @State private var assistantState = MealAssistantState()
    @State private var selectedMealType = "snack"
    @State private var favoriteMeals: [ReusableMealSummary] = []
    @State private var recentMeals: [ReusableMealSummary] = []
    @State private var quickActionMessage: String?
    @State private var activeSheet: LogActionSheet?
    @AppStorage(AIMealLoggingConsent.storageKey) private var aiConsent = AIMealLoggingConsent.undecided
    @State private var dismissedSuggestionID: String?

    @State private var reviewItems: [MealItem] = []
    @State private var showReviewCard = false
    @State private var showSaveRecipe = false
    @State private var recipeServings = "1"
    @State private var isSavingRecipe = false
    @State private var recipeStatus: String?
    @State private var isSavingMeal = false
    @State private var isDeletingRecentSavedMeal = false
    @State private var recentSavedMeal: RecentSavedMealSnapshot?
    @State private var saveError: String? = nil
    @State private var saveAttempt: (signature: String, key: String)?
    @State private var composerHeight: CGFloat = 0
    @FocusState private var mealInputFocused: Bool
    private let stabilityReporter = ConsoleStabilityReporter()
    private let showingOnboarding: Bool
    private let bottomAnchorID = "meal-log-bottom-anchor"
    private let reviewCardAnchorID = "meal-review-card-anchor"
    private let composerContentGap: CGFloat = 20
    private var contentBottomPadding: CGFloat { max(32, composerHeight + composerContentGap) }

    init(
        previewMessages: [MealAssistantTranscriptMessage] = [],
        previewReviewItems: [MealItem] = [],
        previewMealType: String = "snack",
        showingOnboarding: Bool = false
    ) {
        _messages = State(initialValue: previewMessages)
        _reviewItems = State(initialValue: previewReviewItems)
        _showReviewCard = State(initialValue: !previewReviewItems.isEmpty)
        _selectedMealType = State(initialValue: previewMealType)
        self.showingOnboarding = showingOnboarding
    }

    var body: some View {
        NavigationView {
            MacroMeshScreen {
                ScrollViewReader { proxy in
                    ScrollView {
                        VStack(alignment: .leading, spacing: 14) {
                            OfflineStatusBanner()
                            MacroMeshGradientHeader(
                                eyebrow: "MacroMesh",
                                title: "Log a meal",
                                subtitle: "Describe the meal naturally. Review every item before anything is saved."
                            )
                            if messages.isEmpty && !showReviewCard {
                                if showSetupExamples && inputText.isEmpty && aiConsent != .denied {
                                    setupExamples
                                }
                                introCard
                            }
                            ForEach(Array(messages.enumerated()), id: \.offset) { _, msg in
                                ChatBubble(role: msg.role, text: msg.text)
                            }
                            if isLoading {
                                AssistantTypingCard()
                            }
                            if showReviewCard {
                                MealReviewCard(items: $reviewItems, showCard: $showReviewCard, isSavingExternally: isSavingMeal, onConfirm: saveMeal, onCancel: discardActiveMeal)
                                    .id(reviewCardAnchorID)
                                    .onChange(of: reviewItems) { _, nextItems in
                                        syncActiveMealItems(nextItems)
                                    }
                                Button("Save as my meal") {
                                    recipeServings = "1"
                                    showSaveRecipe = true
                                }
                                .buttonStyle(SecondaryCTAButtonStyle())
                                .disabled(isSavingRecipe || reviewItems.isEmpty)
                                if let recipeStatus {
                                    Text(recipeStatus)
                                        .font(.caption)
                                        .foregroundColor(MacroMeshTheme.muted)
                                }
                                if let saveError {
                                    InlineRecoveryCard(message: saveError) { saveMeal(items: reviewItems) }
                                }
                                if let suggestion = learnedSuggestion {
                                    LearnedMealSuggestionCard(
                                        suggestion: suggestion,
                                        onAdd: { addLearnedSuggestion(suggestion) },
                                        onDismiss: { dismissedSuggestionID = suggestion.id }
                                    )
                                }
                            }
                            if let meal = recentSavedMeal,
                               let mealID = meal.id, !mealID.hasPrefix("local-"),
                               meal.items.contains(where: { $0.used_ai_fallback == true || $0.match_type == "ai_estimate" }) {
                                Link("Report a problem with this estimate", destination: AppConfig.estimateReportURL(mealID: mealID))
                                    .font(.caption)
                            }
                            if let error, !showReviewCard || saveError == nil {
                                InlineRecoveryCard(message: error, retry: retryFailedMessage)
                            }
                            Color.clear
                                .frame(height: 1)
                                .id(bottomAnchorID)
                        }
                        .padding(.horizontal, 18)
                        .padding(.top, 12)
                        .padding(.bottom, contentBottomPadding)
                    }
                    .onChange(of: messages.count) { _, _ in scrollToLatest(proxy) }
                    .onChange(of: isLoading) { _, _ in scrollToLatest(proxy) }
                    .onChange(of: showReviewCard) { _, _ in scrollToLatest(proxy) }
                    .safeAreaInset(edge: .bottom) {
                        if aiConsent == .denied {
                            Button("Log without AI") { activeSheet = .foodSearch }
                                .buttonStyle(PrimaryCTAButtonStyle())
                                .padding()
                        } else {
                            composer
                        }
                    }
                }
            }
            .navigationTitle("Log")
            .navigationBarTitleDisplayMode(.inline)
            .scrollDismissesKeyboard(.interactively)
            .onAppear(perform: loadReusableMeals)
            .onChange(of: inputText) { _, value in if !value.isEmpty { showSetupExamples = false } }
            .onReceive(NotificationCenter.default.publisher(for: .macroMeshOpenLogTool)) { notification in
                guard let launch = notification.object as? LogToolLaunch else { return }
                activeSheet = launch.sheet
            }
            .onReceive(NotificationCenter.default.publisher(for: .macroMeshPrefillLogText)) { notification in
                guard let text = notification.object as? String else { return }
                inputText = text
                mealInputFocused = true
            }
            .alert("Save as my meal", isPresented: $showSaveRecipe) {
                TextField("Number of servings", text: $recipeServings)
                    .keyboardType(.numberPad)
                Button("Save per serving", action: saveRecipe)
                Button("Cancel", role: .cancel) {}
            } message: {
                Text("How many servings does the full meal make? One serving will be saved for next time.")
            }
            .sheet(item: $activeSheet) { sheet in
                switch sheet {
                case .foodSearch:
                    FoodSearchSheet { result in
                        reviewSearchResult(result, assistantText: "Found \(result.name). Review the serving before saving.")
                    } onQuickAdd: {
                        activeSheet = .quickAdd(barcode: nil)
                    } onCreateCustomFood: { name in
                        activeSheet = .customFood(barcode: nil, name: name)
                    } onScanLabel: {
                        activeSheet = .nutritionLabel()
                    } onScanBarcode: {
                        activeSheet = .barcode(prefersCamera: true)
                    } onDescribeWithAI: { text in
                        inputText = text
                        activeSheet = nil
                        mealInputFocused = true
                    }
                case .barcode(let prefersCamera):
                    BarcodeLookupSheet(prefersCamera: prefersCamera) { result in
                        reviewSearchResult(result, source: .barcode, assistantText: "Found \(result.name) from barcode lookup. Review before saving.")
                    } onCreateCustomFood: { barcode in
                        activeSheet = .customFood(barcode: barcode)
                    } onQuickAdd: { barcode in
                        activeSheet = .quickAdd(barcode: barcode)
                    } onScanLabel: { barcode in
                        activeSheet = .nutritionLabel(barcode: barcode)
                    } onDescribeWithAI: { barcode in
                        inputText = BarcodeLookupFallbackModel(barcode: barcode).aiDescriptionPrompt
                        mealInputFocused = true
                        activeSheet = nil
                    }
                case .quickAdd(let barcode):
                    QuickAddSheet(barcode: barcode) { item in
                        beginReview(
                            items: [item],
                            mealType: selectedMealType,
                            confidenceScore: 0.72,
                            rawText: "Manual Quick Add",
                            sourceReusableMealId: nil,
                            source: .quickAdd,
                            assistantText: "Manual Quick Add is ready. Review it before saving."
                        )
                    }
                case .customFood(let barcode, let name):
                    CustomFoodEditorSheet(initialBarcode: barcode, initialName: name) { result in
                        reviewSearchResult(result, source: .custom, assistantText: "Custom food saved. Review it before adding to your log.")
                        loadReusableMeals()
                    }
                case .aiConsent:
                    VStack(alignment: .leading, spacing: 16) {
                        Text("Allow AI meal logging?")
                            .font(.title2.bold())
                        Text(AIMealLoggingConsent.disclosure)
                        Link("Privacy policy", destination: AppConfig.privacyPolicyURL)
                        Button("Allow AI logging") {
                            aiConsent = .granted
                            Telemetry.shared.record(.consent, ["granted": .flag(true)])
                            activeSheet = nil
                        }
                        .buttonStyle(PrimaryCTAButtonStyle())
                        Button("Not now") {
                            aiConsent = .denied
                            Telemetry.shared.record(.consent, ["granted": .flag(false)])
                            activeSheet = nil
                        }
                        .buttonStyle(SecondaryCTAButtonStyle())
                    }
                    .padding(24)
                case .nutritionLabel(let barcode):
                    NutritionLabelSheet(barcode: barcode) { item in
                        beginReview(
                            items: [item],
                            mealType: selectedMealType,
                            confidenceScore: 0.72,
                            rawText: "Nutrition label manual entry",
                            sourceReusableMealId: nil,
                            source: .label,
                            assistantText: "Nutrition label values are ready. Review them before saving."
                        )
                    } onQuickAdd: {
                        activeSheet = .quickAdd(barcode: nil)
                    }
                case .restaurantMenu:
                    RestaurantMenuSheet { dish in
                        beginReview(
                            items: [dish.reviewItem],
                            mealType: selectedMealType,
                            confidenceScore: dish.isOfficial ? 0.9 : 0.55,
                            rawText: dish.name,
                            sourceReusableMealId: nil,
                            source: .restaurantMenu,
                            assistantText: dish.isOfficial
                                ? "\(dish.name) uses official nutrition. Review it before saving."
                                : "\(dish.name) is an estimate from the menu. Check the portion before saving."
                        )
                    }
                }
            }
        }
    }

    private var introCard: some View {
        AppCard(padding: 18) {
            VStack(alignment: .leading, spacing: 12) {
                Text("Conversational logging")
                    .font(.caption.weight(.bold))
                    .foregroundColor(MacroMeshTheme.primary)
                    .textCase(.uppercase)
                    .tracking(1.1)
                Text("What did you eat?")
                    .font(.title.weight(.bold))
                    .foregroundColor(MacroMeshTheme.text)
                Text(sessionStore.state.isPreparingSession ? "Setting up your guest session. You can type now and send in a moment." : "Describe a meal naturally. MacroMesh estimates nutrition, then asks you to review before anything is saved.")
                    .font(.subheadline)
                    .foregroundColor(MacroMeshTheme.muted)
                VStack(alignment: .leading, spacing: 8) {
                    Text("Try a natural phrase")
                        .font(.caption.weight(.semibold))
                        .foregroundColor(MacroMeshTheme.muted)
                    PromptChip(text: "Chipotle bowl with double chicken")
                    PromptChip(text: "Quest BBQ protein chips")
                    PromptChip(text: "Protein shake and banana")
                }
                logActionGrid
                quickRepeatSection
            }
        }
    }

    private var logActionGrid: some View {
        VStack(alignment: .leading, spacing: 8) {
            LogActionSectionHeader(title: "Food tools")
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                LogActionButton(title: LogToolCatalog.foodToolTitles[0], icon: "magnifyingglass") {
                    activeSheet = .foodSearch
                }
                LogActionButton(title: LogToolCatalog.foodToolTitles[1], icon: "barcode") {
                    activeSheet = .barcode(prefersCamera: false)
                }
                LogActionButton(title: LogToolCatalog.foodToolTitles[2], icon: "plus.circle.fill") {
                    activeSheet = .quickAdd(barcode: nil)
                }
                LogActionButton(title: LogToolCatalog.foodToolTitles[3], icon: "fork.knife.circle.fill") {
                    activeSheet = .customFood(barcode: nil)
                }
            }
            LogActionSectionHeader(title: "Camera tools")
                .padding(.top, 4)
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                LogActionButton(title: LogToolCatalog.cameraToolTitles[0], icon: "barcode.viewfinder") {
                    activeSheet = .barcode(prefersCamera: true)
                }
                LogActionButton(title: LogToolCatalog.cameraToolTitles[1], icon: "doc.text.viewfinder") {
                    activeSheet = .nutritionLabel()
                }
                LogActionButton(title: LogToolCatalog.cameraToolTitles[2], icon: "menucard") {
                    activeSheet = .restaurantMenu
                }
            }
        }
    }

    private var setupExamples: some View {
        AppCard {
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text("Try an example").font(.headline)
                    Spacer()
                    Button("Dismiss") { showSetupExamples = false }
                        .frame(minHeight: 44)
                }
                ForEach(["2 eggs and toast", "Chipotle chicken bowl", "Greek yogurt with berries"], id: \.self) { example in
                    Button(example) {
                        showSetupExamples = false
                        NotificationCenter.default.post(name: .macroMeshPrefillLogText, object: example)
                    }
                    .frame(minHeight: 44)
                }
            }
        }
    }

    private var composer: some View {
        VStack(spacing: 10) {
            mealTypeSelector
            NutritionDisclaimerView()
            HStack(spacing: 10) {
                TextField(sessionStore.state.isPreparingSession ? "Setting up guest session…" : "Describe your meal", text: $inputText)
                    .textFieldStyle(MacroMeshTextFieldStyle())
                    .disabled(isLoading || sessionStore.state.isActionBlocked)
                    .focused($mealInputFocused)
                    .submitLabel(.send)
                    .onSubmit { sendMessage() }
                    .accessibilityLabel("Meal description")
                Button { sendMessage() } label: {
                    if isLoading {
                        ProgressView().tint(.white)
                    } else {
                        Image(systemName: "arrow.up")
                            .font(.headline.weight(.bold))
                    }
                }
                .frame(width: 46, height: 46)
                .background((isLoading || sessionStore.state.isActionBlocked || inputText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty) ? MacroMeshTheme.primary.opacity(0.35) : MacroMeshTheme.primary)
                .foregroundColor(.white)
                .clipShape(Circle())
                .disabled(isLoading || sessionStore.state.isActionBlocked || inputText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                .accessibilityLabel("Send meal description")
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 12)
        .padding(.bottom, 12)
        .background(.regularMaterial)
        .background(
            GeometryReader { proxy in
                Color.clear
                    .preference(key: ComposerHeightPreferenceKey.self, value: proxy.size.height)
            }
        )
        .onPreferenceChange(ComposerHeightPreferenceKey.self) { height in
            composerHeight = height
        }
        .overlay(alignment: .top) {
            Rectangle()
                .fill(MacroMeshTheme.border)
                .frame(height: 1)
        }
        .shadow(color: MacroMeshTheme.shadow.opacity(0.9), radius: 18, x: 0, y: -8)
    }

    private var mealTypeSelector: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(["breakfast", "lunch", "dinner", "snack"], id: \.self) { mealType in
                    Button {
                        selectedMealType = mealType
                        assistantState = MealAssistantClientLogic.applyingMealType(mealType, to: assistantState)
                    } label: {
                        Text(mealType.capitalized)
                            .font(.subheadline.weight(.semibold))
                            .lineLimit(1)
                            .minimumScaleFactor(0.86)
                            .frame(minWidth: 76)
                            .padding(.vertical, 9)
                            .background(selectedMealType == mealType ? MacroMeshTheme.primary : MacroMeshTheme.card.opacity(0.82))
                            .foregroundColor(selectedMealType == mealType ? .white : MacroMeshTheme.primaryDark)
                            .clipShape(Capsule())
                            .overlay(
                                Capsule()
                                    .stroke(selectedMealType == mealType ? Color.clear : MacroMeshTheme.border, lineWidth: 1)
                            )
                    }
                    .accessibilityLabel("Set meal type to \(mealType)")
                }
            }
            .padding(.vertical, 2)
        }
    }

    private var quickRepeatSection: some View {
        let favorites = Array(favoriteMeals.prefix(4))
        let recents = Array(recentMeals.prefix(4))
        let frequent = Array(recentMeals.dropFirst(4).prefix(4))

        return VStack(alignment: .leading, spacing: 8) {
            if favorites.isEmpty && recents.isEmpty {
                Text("Recent, frequent, and favorite foods will appear here after you log a few meals.")
                    .font(.caption)
                    .foregroundColor(MacroMeshTheme.muted)
            } else {
                QuickMealRail(title: "Recently logged", emptyText: "No recent meals yet.", meals: recents, label: "Recent") { meal in
                    reviewReusableMeal(meal, label: "recent")
                }
                QuickMealRail(title: "Frequently logged", emptyText: "Frequent foods build as you log.", meals: frequent, label: "Frequent") { meal in
                    reviewReusableMeal(meal, label: "frequent")
                }
                QuickMealRail(title: "Favorites", emptyText: "Save favorites from meal review.", meals: favorites, label: "Favorite") { meal in
                    reviewReusableMeal(meal, label: "favorite")
                }
            }
            if let quickActionMessage {
                Text(quickActionMessage)
                    .font(.caption)
                    .foregroundColor(MacroMeshTheme.primaryDark)
            }
        }
    }

    private var learnedSuggestion: LearnedMealSuggestion? {
        let suggestion = LearnedMealSuggestionBuilder.build(
            currentItems: reviewItems,
            favoriteMeals: favoriteMeals,
            recentMeals: recentMeals
        )
        return suggestion?.id == dismissedSuggestionID ? nil : suggestion
    }

    private func addLearnedSuggestion(_ suggestion: LearnedMealSuggestion) {
        let normalizedName = suggestion.item.food_name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !reviewItems.contains(where: {
            $0.name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == normalizedName
        }) else {
            dismissedSuggestionID = suggestion.id
            return
        }

        quickActionMessage = "Refreshing \(suggestion.item.food_name)..."
        BackendService.revalidateFoods(
            origin: "suggestion",
            mealType: selectedMealType,
            items: [suggestion.item]
        ) { result in
            DispatchQueue.main.async {
                let refreshedItem: MealRequestItem
                switch result {
                case .success(let response):
                    refreshedItem = response.items.first ?? suggestion.item
                case .failure:
                    refreshedItem = suggestion.item
                }
                reviewItems.append(MealItem(from: refreshedItem))
                syncActiveMealItems(reviewItems)
                dismissedSuggestionID = suggestion.id
                quickActionMessage = "Added \(refreshedItem.food_name) to this review."
                UIAccessibility.post(notification: .announcement, argument: "Added \(refreshedItem.food_name) to meal review")
            }
        }
    }

    private func reviewSearchResult(_ result: FoodSearchResult, source: MealUsageSource = .search, assistantText: String) {
        beginReview(
            items: result.reviewItems,
            mealType: result.mealType,
            confidenceScore: result.confidenceScore,
            rawText: result.name,
            sourceReusableMealId: result.sourceReusableMealId,
            source: source,
            assistantText: assistantText
        )
    }

    private func beginReview(
        items: [MealRequestItem],
        mealType: String,
        confidenceScore: Double,
        rawText: String,
        sourceReusableMealId: String?,
        source: MealUsageSource,
        assistantText: String
    ) {
        let normalizedMealType = ["breakfast", "lunch", "dinner", "snack"].contains(mealType) ? mealType : selectedMealType
        selectedMealType = normalizedMealType
        assistantState = MealAssistantState()
        assistantState.mealType = normalizedMealType
        assistantState.confidenceScore = min(max(confidenceScore, 0), 1)
        assistantState.currentMealText = rawText
        assistantState.sourceReusableMealId = sourceReusableMealId
        reviewItems = items.map(MealItem.init(from:))
        dismissedSuggestionID = nil
        syncActiveMealItems(reviewItems)
        showReviewCard = !reviewItems.isEmpty
        saveError = nil
        error = nil
        quickActionMessage = "Ready for review."
        messages.append(MealAssistantTranscriptMessage(role: "assistant", text: assistantText))
        if !reviewItems.isEmpty {
            recordReview(source: source)
            UIAccessibility.post(notification: .announcement, argument: "Meal review ready with \(reviewItems.count) item\(reviewItems.count == 1 ? "" : "s")")
        }
        activeSheet = nil
    }

    private func recordReview(source: MealUsageSource) {
        reviewSource = source
        initialReviewItems = reviewItems.map { $0.asMealRequestItem() }
        Telemetry.shared.record(.review, source.properties(count: reviewItems.count))
    }

    private func saveRecipe() {
        guard let servings = Int(recipeServings), (1...100).contains(servings) else {
            recipeStatus = "Enter a number of servings from 1 to 100."
            return
        }
        guard !reviewItems.isEmpty else { return }
        let request = FavoriteMealRequest(
            reusable_meal_id: nil,
            meal_type: selectedMealType,
            confidence_score: assistantState.confidenceScore,
            raw_text: assistantState.currentMealText ?? reviewItems.map(\.name).joined(separator: ", "),
            items: reviewItems.map { $0.asMealRequestItem() },
            servings: servings
        )
        isSavingRecipe = true
        recipeStatus = nil
        BackendService.saveFavoriteMeal(request: request) { result in
            DispatchQueue.main.async {
                isSavingRecipe = false
                switch result {
                case .success:
                    recipeStatus = "Saved one serving in Favorites."
                    loadReusableMeals()
                case .failure:
                    recipeStatus = "Couldn’t save that meal. Try again."
                }
            }
        }
    }

    private func reviewReusableMeal(_ meal: ReusableMealSummary, label: String) {
        guard let items = meal.items, !items.isEmpty else {
            quickActionMessage = "That \(label) item is missing details. Open History to review it first."
            return
        }

        quickActionMessage = "Refreshing \(meal.title)..."
        BackendService.revalidateFoods(
            origin: label == "favorite" ? "favorite" : "history",
            mealType: meal.mealType,
            items: items
        ) { result in
            DispatchQueue.main.async {
                switch result {
                case .success(let response):
                    beginReview(
                        items: response.items,
                        mealType: response.mealType,
                        confidenceScore: response.confidenceScore,
                        rawText: meal.rawText ?? meal.title,
                        sourceReusableMealId: label == "favorite" ? meal.id : nil,
                        source: .repeatMeal,
                        assistantText: "Refreshed \(meal.title). Review it before saving."
                    )
                case .failure:
                    beginReview(
                        items: items,
                        mealType: meal.mealType,
                        confidenceScore: min(meal.confidenceScore ?? 0.82, 0.7),
                        rawText: meal.rawText ?? meal.title,
                        sourceReusableMealId: label == "favorite" ? meal.id : nil,
                        source: .repeatMeal,
                        assistantText: "I couldn't refresh the database match, so I kept your previously confirmed values for review."
                    )
                }
            }
        }
    }

    func sendMessage(retryText: String? = nil) {
        let isRetry = retryText != nil
        let trimmedInput = (retryText ?? inputText).trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedInput.isEmpty else { return }
        guard aiConsent.canSend else {
            mealInputFocused = false
            activeSheet = aiConsent.shouldAsk ? .aiConsent : .foodSearch
            return
        }
        guard !isLoading else {
            stabilityReporter.record(.duplicateSubmissionBlocked(screen: "Log"))
            return
        }
        guard !sessionStore.state.isActionBlocked else {
            error = sessionStore.state.isPreparingSession ? "MacroMesh is still setting up your guest session. Please try again in a moment." : "Your session needs attention before logging. Use the Today retry button, then send again."
            return
        }
        let userMessage = String(trimmedInput.prefix(1000))
        if trimmedInput.count > 1000 {
            messages.append(MealAssistantTranscriptMessage(role: "assistant", text: "I’ll use the first 1,000 characters. You can send the rest separately."))
        }
        if !isRetry {
            messages.append(MealAssistantTranscriptMessage(role: "user", text: userMessage))
        }
        inputText = ""
        mealInputFocused = false

        if !isRetry, handleLocalCommand(userMessage) {
            return
        }

        let activeItems = reviewItems.map { $0.asMealRequestItem() }
        let startsNewDraft = !activeItems.isEmpty &&
            MealAssistantClientLogic.shouldStartNewMealDraft(message: userMessage, activeItems: activeItems)

        isLoading = true
        error = nil
        retryMessage = nil

        let conversationHistory = messages
        let requestState = startsNewDraft
            ? MealAssistantClientLogic.applyingMealType(selectedMealType, to: MealAssistantState())
            : buildAssistantRequestState(for: userMessage)
        let req = MealAssistantRequest(
            message: userMessage,
            state: requestState,
            context: nil,
            conversationHistory: conversationHistory
        )
        let requestID = UUID()
        activeMealAssistantRequestID = requestID
        BackendService.sendMealAssistant(request: req, consent: aiConsent, requestID: requestID) { result in
            DispatchQueue.main.async {
                guard MealAssistantClientLogic.shouldApplyResponse(
                    requestID: requestID,
                    activeRequestID: activeMealAssistantRequestID
                ) else {
                    return
                }
                activeMealAssistantRequestID = nil
                isLoading = false
                switch result {
                case .success(let resp):
                    let activeItemsBeforeResponse = reviewItems.map { $0.asMealRequestItem() }
                    let authoritativeItems = MealAssistantClientLogic.authoritativeItems(
                        responseItems: resp.meal.items,
                        state: resp.next_state
                    )
                    if let warning = MealAssistantClientLogic.foodMatchWarning(for: userMessage, items: authoritativeItems) {
                        error = warning
                        retryMessage = userMessage
                        messages.append(MealAssistantTranscriptMessage(role: "assistant", text: warning))
                        return
                    }
                    let assistantReply = MealAssistantClientLogic.reconciledAssistantReply(
                        resp.assistant_reply,
                        responseItems: resp.meal.items,
                        authoritativeItems: authoritativeItems,
                        saved: resp.next_state.saved
                    )
                    messages.append(MealAssistantTranscriptMessage(role: "assistant", text: assistantReply))
                    if !startsNewDraft && MealAssistantClientLogic.shouldPreserveActiveMeal(currentItems: activeItemsBeforeResponse, responseItems: authoritativeItems, responseSaved: resp.next_state.saved, incomingUserMessage: userMessage) {
                        assistantState = resp.next_state
                        assistantState.currentMealItems = activeItemsBeforeResponse
                        selectedMealType = assistantState.mealType
                        showReviewCard = true
                        return
                    }
                    assistantState = resp.next_state
                    assistantState.currentMealItems = authoritativeItems
                    selectedMealType = assistantState.mealType
                    reviewItems = authoritativeItems.map(MealItem.init(from:))
                    if !reviewItems.isEmpty {
                        syncActiveMealItems(reviewItems)
                    }
                    showReviewCard = !reviewItems.isEmpty && resp.next_state.saved == false
                    if showReviewCard && (activeItemsBeforeResponse.isEmpty || startsNewDraft) { recordReview(source: .chat) }
                    if resp.next_state.saved {
                        reviewItems.removeAll()
                        NotificationCenter.default.post(name: .calorieCompassMealsDidChange, object: nil)
                    }
                case .failure(let err):
                    sessionStore.apply(err)
                    stabilityReporter.record(.networkFailure(screen: "Log", message: err.localizedDescription))
                    retryMessage = userMessage
                    if inputText.isEmpty { inputText = userMessage }
                    error = RetryCopy.nonDestructiveFailure(action: "send that meal description", error: err)
                }
            }
        }
    }

    private func retryFailedMessage() {
        guard let retryMessage else { return }
        sendMessage(retryText: retryMessage)
    }

    private func scrollToLatest(_ proxy: ScrollViewProxy) {
        DispatchQueue.main.async {
            let scroll = {
                if showReviewCard {
                    proxy.scrollTo(reviewCardAnchorID, anchor: .top)
                } else {
                    proxy.scrollTo(bottomAnchorID, anchor: .bottom)
                }
            }
            if reduceMotion {
                scroll()
            } else {
                withAnimation(.easeOut(duration: 0.2), scroll)
            }
        }
    }

    private func buildAssistantRequestState(for userMessage: String) -> MealAssistantState {
        let typedState = MealAssistantClientLogic.applyingMealType(selectedMealType, to: assistantState)
        return MealAssistantClientLogic.buildRequestState(
            assistantState: typedState,
            currentMealItems: reviewItems.map { $0.asMealRequestItem() },
            incomingUserMessage: userMessage,
            fallbackMealType: selectedMealType
        )
    }

    private func loadReusableMeals() {
        BackendService.fetchReusableMeals { result in
            DispatchQueue.main.async {
                if case .success(let response) = result {
                    favoriteMeals = response.favoriteMeals
                    recentMeals = response.recentMeals
                }
            }
        }
    }

    private func handleLocalCommand(_ userMessage: String) -> Bool {
        let activeItems = reviewItems.map { $0.asMealRequestItem() }
        if activeItems.isEmpty && MealAssistantClientLogic.isRecentSavedMealUndoCommand(userMessage) {
            deleteRecentSavedMeal()
            return true
        }

        guard let command = MealAssistantClientLogic.detectLocalCommand(userMessage, hasActiveMeal: !activeItems.isEmpty) else {
            return false
        }

        switch command {
        case .discard:
            discardActiveMeal()
            messages.append(MealAssistantTranscriptMessage(role: "assistant", text: "Discarded that meal. What would you like to log instead?"))
            return true
        case .save:
            saveMeal(items: reviewItems)
            return true
        case .removeItem(let target):
            let nextItems = MealAssistantClientLogic.removingItems(matching: target, from: activeItems)
            guard nextItems.count < activeItems.count else {
                return false
            }
            reviewItems = nextItems.map(MealItem.init(from:))
            syncActiveMealItems(reviewItems)
            showReviewCard = !reviewItems.isEmpty
            let reply = reviewItems.isEmpty
                ? "Removed \(target). There’s nothing left in this meal, so I cleared the draft."
                : "Removed \(target). Review what’s left, then save when it looks right."
            if reviewItems.isEmpty {
                resetAssistantDraft()
            }
            messages.append(MealAssistantTranscriptMessage(role: "assistant", text: reply))
            return true
        }
    }

    private func deleteRecentSavedMeal() {
        guard !isDeletingRecentSavedMeal else {
            stabilityReporter.record(.duplicateSubmissionBlocked(screen: "Log"))
            return
        }

        guard let snapshot = recentSavedMeal, snapshot.canUndo else {
            messages.append(MealAssistantTranscriptMessage(role: "assistant", text: "I don’t have a recent saved meal to remove here. Open History if you need to delete an older entry."))
            return
        }

        guard let mealID = snapshot.id, !mealID.hasPrefix("local-") else {
            recentSavedMeal = nil
            messages.append(MealAssistantTranscriptMessage(role: "assistant", text: "That local save can’t be removed from the server, but I won’t log it again."))
            return
        }

        isDeletingRecentSavedMeal = true
        saveError = nil
        BackendService.deleteMeal(id: mealID) { result in
            DispatchQueue.main.async {
                isDeletingRecentSavedMeal = false
                switch result {
                case .success:
                    recentSavedMeal = nil
                    MealReminderScheduler.shared.didDelete(id: mealID)
                    Telemetry.shared.record(.corrected, ["kind": .text("delete")])
                    MealRatingPrompt.recordCorrection()
                    assistantState = MealAssistantState()
                    reviewItems.removeAll()
                    showReviewCard = false
                    messages.append(MealAssistantTranscriptMessage(role: "assistant", text: "Deleted that saved meal. What would you like to log instead?"))
                    NotificationCenter.default.post(name: .calorieCompassMealsDidChange, object: nil)
                    loadReusableMeals()
                case .failure(let err):
                    sessionStore.apply(err)
                    stabilityReporter.record(.networkFailure(screen: "Log", message: err.localizedDescription))
                    messages.append(MealAssistantTranscriptMessage(role: "assistant", text: RetryCopy.nonDestructiveFailure(action: "delete that saved meal", error: err)))
                }
            }
        }
    }

    private func syncActiveMealItems(_ items: [MealItem]) {
        assistantState.currentMealItems = items.map { $0.asMealRequestItem() }
        assistantState.saved = false
        if !items.isEmpty {
            assistantState.activeMode = "logging_mode"
            assistantState.activeTopic = "meal"
        }
    }

    private func discardActiveMeal() {
        resetAssistantDraft()
        showReviewCard = false
        saveError = nil
        error = nil
    }

    private func resetAssistantDraft() {
        saveAttempt = nil
        activeMealAssistantRequestID = nil
        assistantState = MealAssistantState()
        reviewItems.removeAll()
        retryMessage = nil
    }

    func saveMeal(items: [MealItem]) {
        guard !isLoading else { return }
        let requestItems = items.map { $0.asMealRequestItem() }
        let saveSignature = MealAssistantClientLogic.saveSignature(for: requestItems)
        if let recentSavedMeal, recentSavedMeal.signature == saveSignature, Date().timeIntervalSince(recentSavedMeal.savedAt) <= 8 {
            stabilityReporter.record(.duplicateSubmissionBlocked(screen: "Meal review"))
            messages.append(MealAssistantTranscriptMessage(role: "assistant", text: "That meal was already saved. Send the next one when you’re ready."))
            return
        }

        guard MealAssistantClientLogic.canAttemptSave(items: requestItems, isSaving: isSavingMeal) else {
            if isSavingMeal {
                stabilityReporter.record(.duplicateSubmissionBlocked(screen: "Meal review"))
            }
            return
        }
        let recovering = saveError != nil || error != nil
        isSavingMeal = true
        saveError = nil
        error = nil
        let pending = MealAssistantClientLogic.pendingSaveMetadata(from: assistantState)
        let key = pending.key ?? (saveAttempt?.signature == saveSignature ? saveAttempt?.key : nil) ?? UUID().uuidString
        saveAttempt = (saveSignature, key)
        let req = PostMealRequest(
            meal_type: assistantState.mealType,
            confidence_score: assistantState.confidenceScore,
            raw_text: assistantState.currentMealText,
            source_reusable_meal_id: assistantState.sourceReusableMealId,
            pending_meal_id: pending.id,
            pending_meal_version: pending.version,
            idempotency_key: key,
            notes: nil,
            date: nil,
            items: requestItems
        )
        let source = reviewSource
        let edited = !initialReviewItems.isEmpty && initialReviewItems != requestItems
        BackendService.saveConfirmedMeal(request: req, onFailure: { category in
            DispatchQueue.main.async { Telemetry.shared.record(.saveFailed, ["category": .text(category)]) }
        }) { result in
            DispatchQueue.main.async {
                isSavingMeal = false
                switch result {
                case .success(let response):
                    saveAttempt = nil
                    showReviewCard = false
                    reviewItems.removeAll()
                    assistantState = MealAssistantClientLogic.buildRequestState(
                        assistantState: assistantState,
                        currentMealItems: requestItems,
                        incomingUserMessage: assistantState.currentMealText ?? ""
                    )
                    assistantState = MealAssistantClientLogic.markPendingMealSaved(state: assistantState, items: requestItems)
                    recentSavedMeal = RecentSavedMealSnapshot(
                        id: response.meal?.id ?? response.existingMealId,
                        signature: saveSignature,
                        savedAt: Date(),
                        items: requestItems
                    )
                    messages.append(MealAssistantTranscriptMessage(role: "assistant", text: "Saved. Ready for the next one?"))
                    UINotificationFeedbackGenerator().notificationOccurred(.success)
                    UIAccessibility.post(notification: .announcement, argument: "Meal saved")
                    if let id = response.meal?.id ?? response.existingMealId, response.localOnly != true {
                        MealReminderScheduler.shared.didSave(type: response.meal?.mealType ?? req.meal_type,
                            id: id, date: response.meal?.localMealDate ?? Date())
                    }
                    if response.localOnly != true && (response.meal != nil || response.existingMealId != nil) {
                        Telemetry.shared.savedMeal(source: source, count: requestItems.count, edited: edited)
                        if MealRatingPrompt.successfulSave(onboarding: showingOnboarding,
                            recovering: recovering || response.existingMealId != nil, corrected: edited) {
                            Telemetry.shared.record(.reviewPrompt)
                            requestReview()
                        }
                    }
                    NotificationCenter.default.post(name: .calorieCompassMealsDidChange, object: nil)
                    loadReusableMeals()
                case .failure(let err):
                    sessionStore.apply(err)
                    stabilityReporter.record(.networkFailure(screen: "Meal review", message: err.localizedDescription))
                    saveError = "Your meal is still in review. \(err.localizedDescription)"
                }
            }
        }
    }
}

private struct LearnedMealSuggestionCard: View {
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

struct BarcodeLookupSheet: View {
    let prefersCamera: Bool
    let onFound: (FoodSearchResult) -> Void
    let onCreateCustomFood: (String) -> Void
    let onQuickAdd: (String) -> Void
    let onScanLabel: (String?) -> Void
    let onDescribeWithAI: (String) -> Void
    @AppStorage(AIMealLoggingConsent.storageKey) private var aiConsent = AIMealLoggingConsent.undecided
    @Environment(\.dismiss) private var dismiss
    @State private var barcode = ""
    @State private var isLoading = false
    @State private var permissionState = BarcodeCameraPermissionState.current
    @State private var isScannerVisible = false
    @State private var message = "Scan a package barcode or enter UPC/EAN digits manually."

    var body: some View {
        NavigationView {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    scannerPermissionCard
                    Text(message)
                        .font(.caption)
                        .foregroundColor(MacroMeshTheme.muted)
                    TextField("Barcode digits", text: $barcode)
                        .keyboardType(.numberPad)
                        .textFieldStyle(MacroMeshTextFieldStyle())
                        .accessibilityLabel("Barcode digits")
                    Button(action: lookup) {
                        if isLoading { ProgressView().tint(.white) } else { Label("Look Up Barcode", systemImage: "barcode") }
                    }
                    .buttonStyle(PrimaryCTAButtonStyle())
                    .disabled(isLoading || !fallbackModel.canLookup)
                    VStack(spacing: 10) {
                        HStack(spacing: 10) {
                            Button("Create Custom") {
                                onCreateCustomFood(fallbackModel.normalizedBarcode)
                            }
                            .buttonStyle(SecondaryCTAButtonStyle())
                            Button("Quick Add") {
                                onQuickAdd(fallbackModel.normalizedBarcode)
                            }
                            .buttonStyle(SecondaryCTAButtonStyle())
                        }
                        Button("Scan nutrition label") {
                            onScanLabel(fallbackModel.canLookup ? fallbackModel.normalizedBarcode : nil)
                        }
                        .buttonStyle(SecondaryCTAButtonStyle())
                        if aiConsent.canSend {
                            Button("Describe with AI") {
                                onDescribeWithAI(fallbackModel.normalizedBarcode)
                            }
                            .buttonStyle(SecondaryCTAButtonStyle())
                            .accessibilityLabel("Describe barcode item with AI")
                        }
                    }
                }
                .padding(18)
            }
            .navigationTitle(prefersCamera ? "Scan Barcode" : "Enter Barcode")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } }
            }
            .onAppear {
                permissionState = .current
                if prefersCamera && permissionState == .authorized {
                    isScannerVisible = true
                }
            }
        }
    }

    private var fallbackModel: BarcodeLookupFallbackModel {
        BarcodeLookupFallbackModel(barcode: barcode)
    }

    @ViewBuilder
    private var scannerPermissionCard: some View {
        AppCard(padding: 14) {
            VStack(alignment: .leading, spacing: 10) {
                HStack(spacing: 10) {
                    Image(systemName: permissionState.allowsScanning ? "barcode.viewfinder" : "camera.fill")
                        .font(.headline)
                        .foregroundColor(MacroMeshTheme.primary)
                        .frame(width: 34, height: 34)
                        .background(MacroMeshTheme.cardSubtle)
                        .clipShape(Circle())
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Camera barcode scanner")
                            .font(.subheadline.weight(.bold))
                            .foregroundColor(MacroMeshTheme.text)
                        Text(permissionState.permissionCopy)
                            .font(.caption)
                            .foregroundColor(MacroMeshTheme.muted)
                    }
                }
                if permissionState.allowsScanning && isScannerVisible {
                    BarcodeScannerPreview { scannedCode in
                        barcode = scannedCode.filter(\.isNumber)
                        isScannerVisible = false
                        lookup()
                    }
                    .frame(height: 220)
                    .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                    .accessibilityLabel("Live barcode scanner")
                }
                Button(permissionState.allowsScanning ? (isScannerVisible ? "Hide Camera" : "Open Camera") : "Enable Camera Scanner") {
                    handleCameraButton()
                }
                .buttonStyle(SecondaryCTAButtonStyle())
                .disabled(permissionState == .denied || permissionState == .restricted || permissionState == .unavailable)
            }
        }
    }

    private func handleCameraButton() {
        permissionState = .current
        switch permissionState {
        case .authorized:
            isScannerVisible.toggle()
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .video) { granted in
                DispatchQueue.main.async {
                    permissionState = granted ? .authorized : .denied
                    isScannerVisible = granted
                }
            }
        case .denied, .restricted, .unavailable:
            isScannerVisible = false
        }
    }

    private func lookup() {
        let digits = fallbackModel.normalizedBarcode
        guard fallbackModel.canLookup else { return }
        isLoading = true
        BackendService.lookupBarcode(digits) { result in
            DispatchQueue.main.async {
                isLoading = false
                switch result {
                case .success(let response):
                    if let found = response.result {
                        onFound(found)
                        dismiss()
                    } else {
                        message = "We don’t have this barcode yet."
                    }
                case .failure(let error):
                    message = RetryCopy.nonDestructiveFailure(action: "look up that barcode", error: error)
                }
            }
        }
    }
}

struct BarcodeScannerPreview: UIViewControllerRepresentable {
    let onCode: (String) -> Void

    func makeUIViewController(context: Context) -> BarcodeScannerViewController {
        BarcodeScannerViewController(onCode: onCode)
    }

    func updateUIViewController(_ uiViewController: BarcodeScannerViewController, context: Context) {}
}

final class BarcodeScannerViewController: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    private let session = AVCaptureSession()
    private let onCode: (String) -> Void
    private var previewLayer: AVCaptureVideoPreviewLayer?
    private var didScan = false

    init(onCode: @escaping (String) -> Void) {
        self.onCode = onCode
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) {
        return nil
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor.black
        configureSession()
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        previewLayer?.frame = view.bounds
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        if session.isRunning {
            session.stopRunning()
        }
    }

    private func configureSession() {
        guard let device = AVCaptureDevice.default(for: .video),
              let input = try? AVCaptureDeviceInput(device: device),
              session.canAddInput(input) else {
            addStatusLabel("Camera unavailable")
            return
        }

        let output = AVCaptureMetadataOutput()
        guard session.canAddOutput(output) else {
            addStatusLabel("Barcode scanner unavailable")
            return
        }

        session.beginConfiguration()
        session.addInput(input)
        session.addOutput(output)
        let supportedTypes: [AVMetadataObject.ObjectType] = [.ean8, .ean13, .upce, .code39, .code93, .code128, .pdf417, .qr]
        output.metadataObjectTypes = supportedTypes.filter { output.availableMetadataObjectTypes.contains($0) }
        output.setMetadataObjectsDelegate(self, queue: DispatchQueue(label: "macromesh.barcode-scanner"))
        session.commitConfiguration()

        let previewLayer = AVCaptureVideoPreviewLayer(session: session)
        previewLayer.videoGravity = .resizeAspectFill
        previewLayer.frame = view.bounds
        view.layer.insertSublayer(previewLayer, at: 0)
        self.previewLayer = previewLayer

        DispatchQueue.global(qos: .userInitiated).async {
            self.session.startRunning()
        }
    }

    private func addStatusLabel(_ text: String) {
        let label = UILabel()
        label.text = text
        label.textColor = .white
        label.font = .preferredFont(forTextStyle: .headline)
        label.textAlignment = .center
        label.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(label)
        NSLayoutConstraint.activate([
            label.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            label.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            label.leadingAnchor.constraint(greaterThanOrEqualTo: view.leadingAnchor, constant: 16),
            label.trailingAnchor.constraint(lessThanOrEqualTo: view.trailingAnchor, constant: -16)
        ])
    }

    func metadataOutput(_ output: AVCaptureMetadataOutput, didOutput metadataObjects: [AVMetadataObject], from connection: AVCaptureConnection) {
        guard !didScan,
              let object = metadataObjects.compactMap({ $0 as? AVMetadataMachineReadableCodeObject }).first,
              let value = object.stringValue,
              !value.isEmpty else {
            return
        }
        didScan = true
        DispatchQueue.main.async {
            self.onCode(value)
        }
    }
}

struct QuickAddSheet: View {
    let barcode: String?
    let onCreate: (MealRequestItem) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var calories = ""
    @State private var protein = ""
    @State private var carbs = ""
    @State private var fat = ""
    @State private var error: String?

    var body: some View {
        NavigationView {
            Form {
                Section("Calories and macros") {
                    TextField("Calories required", text: $calories)
                        .keyboardType(.decimalPad)
                    TextField("Protein optional", text: $protein)
                        .keyboardType(.decimalPad)
                    TextField("Carbs optional", text: $carbs)
                        .keyboardType(.decimalPad)
                    TextField("Fat optional", text: $fat)
                        .keyboardType(.decimalPad)
                }
                if let barcode, !barcode.isEmpty {
                    Section("Barcode") {
                        Text(barcode)
                            .font(.caption)
                            .foregroundColor(MacroMeshTheme.muted)
                    }
                }
                if let error {
                    Text(error)
                        .font(.caption)
                        .foregroundColor(.red)
                }
            }
            .navigationTitle("Quick Add")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Review") {
                        guard let item = buildItem() else {
                            error = "Enter non-negative numbers and at least calories."
                            return
                        }
                        onCreate(item)
                        dismiss()
                    }
                }
            }
        }
    }

    private func buildItem() -> MealRequestItem? {
        guard let caloriesValue = Double(calories.trimmingCharacters(in: .whitespacesAndNewlines)) else {
            return nil
        }
        return ManualQuickAddBuilder.build(
            calories: caloriesValue,
            protein: Double(protein.trimmingCharacters(in: .whitespacesAndNewlines)) ?? 0,
            carbs: Double(carbs.trimmingCharacters(in: .whitespacesAndNewlines)) ?? 0,
            fat: Double(fat.trimmingCharacters(in: .whitespacesAndNewlines)) ?? 0,
            barcode: barcode
        )
    }
}

struct CustomFoodEditorSheet: View {
    let initialBarcode: String?
    let initialName: String?
    let onCreate: (FoodSearchResult) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var brand = ""
    @State private var barcode = ""
    @State private var servingQuantity = "1"
    @State private var servingUnit = "serving"
    @State private var calories = ""
    @State private var protein = ""
    @State private var carbs = ""
    @State private var fat = ""
    @State private var error: String?

    var body: some View {
        NavigationView {
            Form {
                Section("Food") {
                    TextField("Name", text: $name)
                    TextField("Brand optional", text: $brand)
                    TextField("Barcode optional", text: $barcode)
                        .keyboardType(.numberPad)
                    TextField("Serving quantity", text: $servingQuantity)
                        .keyboardType(.decimalPad)
                    TextField("Serving unit", text: $servingUnit)
                }
                Section("Macros") {
                    TextField("Calories", text: $calories)
                        .keyboardType(.decimalPad)
                    TextField("Protein", text: $protein)
                        .keyboardType(.decimalPad)
                    TextField("Carbs", text: $carbs)
                        .keyboardType(.decimalPad)
                    TextField("Fat", text: $fat)
                        .keyboardType(.decimalPad)
                }
                if let error {
                    Text(error)
                        .font(.caption)
                        .foregroundColor(.red)
                }
            }
            .navigationTitle("Custom Food")
            .onAppear {
                if barcode.isEmpty {
                    barcode = initialBarcode ?? ""
                    name = initialName ?? ""
                }
            }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        save()
                    }
                }
            }
        }
    }

    private func save() {
        let cleanedName = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleanedName.isEmpty,
              let servingQuantityValue = Double(servingQuantity),
              let caloriesValue = Double(calories),
              let proteinValue = Double(protein),
              let carbsValue = Double(carbs),
              let fatValue = Double(fat),
              servingQuantityValue > 0,
              caloriesValue >= 0,
              proteinValue >= 0,
              carbsValue >= 0,
              fatValue >= 0 else {
            error = "Enter a name, serving, and non-negative macro values."
            return
        }

        let cleanedBrand = brand.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanedBarcode = barcode.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanedServingUnit = ServingUnitFormatter.clean(servingUnit)

        let request = CustomFoodRequest(
            name: cleanedName,
            brand: cleanedBrand.isEmpty ? nil : cleanedBrand,
            barcode: cleanedBarcode.isEmpty ? nil : cleanedBarcode,
            servingQuantity: servingQuantityValue,
            servingUnit: cleanedServingUnit,
            calories: caloriesValue,
            protein: proteinValue,
            carbs: carbsValue,
            fat: fatValue,
            fiber: 0,
            sugar: 0,
            sodium: 0
        )
        BackendService.createCustomFood(request: request) { result in
            DispatchQueue.main.async {
                switch result {
                case .success(let customFood):
                    onCreate(customFood)
                    dismiss()
                case .failure(let failure):
                    error = RetryCopy.nonDestructiveFailure(action: "save that custom food", error: failure)
                }
            }
        }
    }
}

struct NutritionLabelSheet: View {
    let barcode: String?
    let onReview: (MealRequestItem) -> Void
    let onQuickAdd: () -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var selectedItem: PhotosPickerItem?
    @State private var previewImage: UIImage?
    @State private var ocrResult: NutritionLabelOCRResult?
    @State private var foodName = ""
    @State private var servingQuantity = "1"
    @State private var servingUnit = "serving"
    @State private var fiber = ""
    @State private var sugar = ""
    @State private var sodium = ""
    @State private var saveForNextTime = false
    @State private var isSaving = false
    @State private var calories = ""
    @State private var protein = ""
    @State private var carbs = ""
    @State private var fat = ""
    @State private var message = "Choose a nutrition label photo. MacroMesh extracts text only; you verify and enter the nutrition values."
    @State private var isProcessing = false

    var body: some View {
        NavigationView {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    Text("Nutrition label scan")
                        .font(.title3.weight(.bold))
                        .foregroundColor(MacroMeshTheme.text)
                    Text(message)
                        .font(.subheadline)
                        .foregroundColor(MacroMeshTheme.muted)
                    PhotosPicker(selection: $selectedItem, matching: .images, photoLibrary: .shared()) {
                        Label("Choose Label Photo", systemImage: "doc.text.viewfinder")
                    }
                    .buttonStyle(PrimaryCTAButtonStyle())
                    .accessibilityLabel("Choose nutrition label photo")
                    if isProcessing {
                        AssistantTypingCard()
                    }
                    if let previewImage {
                        Image(uiImage: previewImage)
                            .resizable()
                            .scaledToFill()
                            .frame(maxWidth: .infinity)
                            .frame(height: 160)
                            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                            .accessibilityLabel("Selected nutrition label photo preview")
                    }
                    if let ocrResult, ocrResult.hasUsableText {
                        AppCard(padding: 14) {
                            VStack(alignment: .leading, spacing: 8) {
                                Text("Extracted text")
                                    .font(.subheadline.weight(.bold))
                                    .foregroundColor(MacroMeshTheme.text)
                                Text(ocrResult.rawText)
                                    .font(.caption)
                                    .foregroundColor(MacroMeshTheme.muted)
                                    .textSelection(.enabled)
                            }
                        }
                    }
                    manualEntryFields
                    Toggle("Save for next time", isOn: $saveForNextTime)
                    HStack(spacing: 10) {
                        Button("Manual Quick Add") {
                            onQuickAdd()
                        }
                        .buttonStyle(SecondaryCTAButtonStyle())
                        Button(isSaving ? "Saving…" : "Review") {
                            reviewManualValues()
                        }
                        .buttonStyle(PrimaryCTAButtonStyle())
                        .disabled(isSaving)
                    }
                    Spacer(minLength: 20)
                }
                .padding(18)
            }
            .onChange(of: selectedItem) { _, item in
                loadLabelPhoto(item)
            }
            .navigationTitle("Scan Label")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } }
            }
        }
    }

    private var manualEntryFields: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Enter verified values")
                .font(.caption.weight(.semibold))
                .foregroundColor(MacroMeshTheme.muted)
            TextField("Food name", text: $foodName)
                .textFieldStyle(MacroMeshTextFieldStyle())
                .accessibilityLabel("Food name from nutrition label")
            HStack {
                TextField("Serving amount", text: $servingQuantity)
                    .keyboardType(.decimalPad)
                    .textFieldStyle(MacroMeshTextFieldStyle())
                TextField("Serving unit", text: $servingUnit)
                    .textFieldStyle(MacroMeshTextFieldStyle())
            }
            TextField("Calories", text: $calories)
                .keyboardType(.decimalPad)
                .textFieldStyle(MacroMeshTextFieldStyle())
                .accessibilityLabel("Calories from nutrition label")
            HStack(spacing: 8) {
                TextField("Protein", text: $protein)
                    .keyboardType(.decimalPad)
                    .textFieldStyle(MacroMeshTextFieldStyle())
                    .accessibilityLabel("Protein from nutrition label")
                TextField("Carbs", text: $carbs)
                    .keyboardType(.decimalPad)
                    .textFieldStyle(MacroMeshTextFieldStyle())
                    .accessibilityLabel("Carbs from nutrition label")
                TextField("Fat", text: $fat)
                    .keyboardType(.decimalPad)
                    .textFieldStyle(MacroMeshTextFieldStyle())
                    .accessibilityLabel("Fat from nutrition label")
            }
            HStack {
                TextField("Fiber (g)", text: $fiber).keyboardType(.decimalPad)
                TextField("Sugar (g)", text: $sugar).keyboardType(.decimalPad)
                TextField("Sodium (mg)", text: $sodium).keyboardType(.decimalPad)
            }
            .textFieldStyle(MacroMeshTextFieldStyle())
        }
    }

    private func loadLabelPhoto(_ item: PhotosPickerItem?) {
        guard let item else { return }
        isProcessing = true
        message = "Reading label text. Values will stay manual until you confirm them."
        Task {
            do {
                guard let data = try await item.loadTransferable(type: Data.self),
                      let image = UIImage(data: data) else {
                    isProcessing = false
                    message = "That image could not be loaded. Enter the label values manually."
                    return
                }
                previewImage = image
                recognizeText(in: image)
            } catch {
                isProcessing = false
                message = "That image could not be loaded. Enter the label values manually."
            }
        }
    }

    private func recognizeText(in image: UIImage) {
        guard let cgImage = image.cgImage else {
            isProcessing = false
            message = "That image could not be read. Enter the label values manually."
            return
        }

        let request = VNRecognizeTextRequest { request, error in
            let strings = (request.results as? [VNRecognizedTextObservation])?
                .compactMap { $0.topCandidates(1).first?.string } ?? []
            DispatchQueue.main.async {
                isProcessing = false
                ocrResult = NutritionLabelOCRResult.fromRecognizedText(strings)
                message = ocrResult?.hasUsableText == true
                    ? "Text extracted. Verify the label and enter calories/macros manually before review."
                    : "No reliable text was found. Enter the label values manually."
                if let firstFoodLine = ocrResult?.lines.first, foodName.isEmpty, !firstFoodLine.lowercased().contains("nutrition") {
                    foodName = firstFoodLine
                }
                if error != nil && ocrResult?.hasUsableText != true {
                    message = "OCR could not read this label. Enter the label values manually."
                }
            }
        }
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = true

        DispatchQueue.global(qos: .userInitiated).async {
            do {
                try VNImageRequestHandler(cgImage: cgImage, options: [:]).perform([request])
            } catch {
                DispatchQueue.main.async {
                    isProcessing = false
                    message = "OCR could not read this label. Enter the label values manually."
                }
            }
        }
    }

    private func reviewManualValues() {
        func number(_ text: String, defaultValue: Double? = nil) -> Double? {
            let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
            return trimmed.isEmpty ? defaultValue : Double(trimmed)
        }

        guard let calories = number(calories),
              let quantity = number(servingQuantity),
              let protein = number(protein, defaultValue: 0),
              let carbs = number(carbs, defaultValue: 0),
              let fat = number(fat, defaultValue: 0),
              let fiber = number(fiber, defaultValue: 0),
              let sugar = number(sugar, defaultValue: 0),
              let sodium = number(sodium, defaultValue: 0),
              let item = NutritionLabelManualEntryBuilder.build(
                foodName: foodName, calories: calories, protein: protein, carbs: carbs, fat: fat,
                extractedText: ocrResult?.rawText, quantity: quantity,
                unit: servingUnit.trimmingCharacters(in: .whitespacesAndNewlines),
                fiber: fiber, sugar: sugar, sodium: sodium
              ) else {
            message = "Enter a food name, serving size, and valid nutrition values."
            return
        }

        guard saveForNextTime else {
            onReview(item)
            dismiss()
            return
        }

        isSaving = true
        let request = CustomFoodRequest(
            name: item.food_name, brand: nil, barcode: barcode,
            servingQuantity: item.quantity, servingUnit: item.unit, calories: item.calories,
            protein: item.protein, carbs: item.carbs, fat: item.fat,
            fiber: item.fiber, sugar: item.sugar, sodium: item.sodium
        )
        BackendService.createCustomFood(request: request) { result in
            DispatchQueue.main.async {
                isSaving = false
                switch result {
                case .success:
                    onReview(item)
                    dismiss()
                case .failure:
                    message = "Couldn’t save the custom food. Try again or turn off Save for next time and log it now."
                }
            }
        }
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

extension Double {
    var cleanServingQuantity: String {
        self == floor(self) ? String(Int(self)) : String(format: "%.1f", self)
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

private struct ComposerHeightPreferenceKey: PreferenceKey {
    static var defaultValue: CGFloat = 0

    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) {
        value = nextValue()
    }
}

private enum LogChatPreviewFixtures {
    static let longRestaurantItem = MealItem(from: MealRequestItem(
        food_name: "SUBWAY Meatball Marinara 6-Inch on white bread with lettuce and tomato",
        quantity: 100,
        unit: "g",
        calories: 220,
        protein: 10,
        carbs: 27,
        fat: 10,
        fiber: 3,
        sugar: 4,
        sodium: 565,
        notes: "Scaled from the restaurant serving.",
        source_type: "OFFICIAL_RESTAURANT",
        source_name: "Subway official nutrition",
        confidence_label: "Verified",
        is_trusted: true,
        catalog_food_id: "subway_meatball_marinara_6in"
    ))

    static let chatMessages = [
        MealAssistantTranscriptMessage(role: "user", text: "A subway meatball sandwich"),
        MealAssistantTranscriptMessage(role: "assistant", text: "I found Subway Meatball Marinara 6-Inch, about 460 calories. Restaurant verified.")
    ]
}

#Preview("Empty Log") {
    LogChatView()
        .environmentObject(SessionStore())
}

#Preview("Review Card") {
    LogChatView(
        previewMessages: LogChatPreviewFixtures.chatMessages,
        previewReviewItems: [LogChatPreviewFixtures.longRestaurantItem],
        previewMealType: "lunch"
    )
    .environmentObject(SessionStore())
}

#Preview("Small Review") {
    LogChatView(
        previewMessages: LogChatPreviewFixtures.chatMessages,
        previewReviewItems: [LogChatPreviewFixtures.longRestaurantItem],
        previewMealType: "lunch"
    )
    .environmentObject(SessionStore())
    .previewDevice("iPhone SE (3rd generation)")
}
