import PhotosUI
import SwiftUI
import UIKit
import Vision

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
