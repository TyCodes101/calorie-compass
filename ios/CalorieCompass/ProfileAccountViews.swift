import AuthenticationServices
import SwiftUI

struct AccountStatusSection: View {
    let response: SessionResponse?

    private var title: String {
        response?.account?.title ?? "Account tools are in progress"
    }

    private var description: String {
        response?.account?.description ?? "Sign in with Apple is optional. You can keep using MacroMesh as a guest at any time."
    }

    private var providers: [AuthProviderSnapshot] {
        response?.account?.providers ?? [
            AuthProviderSnapshot(
                id: "apple",
                label: "Continue with Apple",
                status: "planned",
                detail: "Sign in to access your profile and meals across devices and export your account data."
            )
        ]
    }

    var body: some View {
        ProfileSettingsGroup("Account status", footer: description) {
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(MacroMeshTokens.TypeStyle.body.weight(.semibold))
                    .foregroundStyle(MacroMeshTokens.textPrimary)
            }
            .padding(.horizontal, MacroMeshTokens.Space.md)
            .padding(.vertical, MacroMeshTokens.Space.sm)
            .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
            ForEach(providers) { provider in
                ProfileSettingsDivider()
                HStack(alignment: .firstTextBaseline, spacing: MacroMeshTokens.Space.sm) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(provider.displayLabel)
                            .font(MacroMeshTokens.TypeStyle.body)
                            .foregroundStyle(MacroMeshTokens.textPrimary)
                        if let detail = provider.detail {
                            Text(detail)
                                .font(MacroMeshTokens.TypeStyle.footnote)
                                .foregroundStyle(MacroMeshTokens.textSecondary)
                        }
                    }
                    Spacer(minLength: MacroMeshTokens.Space.xs)
                    Text(provider.isAvailable ? "Available" : "In progress")
                        .font(MacroMeshTokens.TypeStyle.footnote.weight(.semibold))
                        .foregroundStyle(provider.isAvailable ? MacroMeshTokens.verified : MacroMeshTokens.textSecondary)
                }
                .padding(.horizontal, MacroMeshTokens.Space.md)
                .padding(.vertical, MacroMeshTokens.Space.sm)
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Account status. Apple sign-in is optional and guest mode remains available.")
    }
}

struct AccountSignInEntryPoint: View {
    let authSession: AuthSession
    let onSessionChanged: () -> Void
    private let authService = AppleAuthService()
    @State private var interactionState: AuthInteractionState = .idle
    @State private var showDeleteAccountConfirmation = false
    @State private var exportRequestID: UUID?
    @State private var exportToShare: PreparedAccountExport?
    @Environment(\.colorScheme) private var colorScheme

    private var accountContent: AccountManagementVisibility {
        AccountManagementContent.visibility(for: authSession)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: MacroMeshTokens.Space.xl) {
            ProfileSettingsGroup(authSession.isGuest ? "Guest mode" : "Account", footer: accountContent.message) {
                if authSession.isSignedIn {
                    ProfileSettingsRow(
                        title: "Migrate guest data",
                        systemImage: "arrow.triangle.2.circlepath",
                        tint: MacroMeshTokens.blue,
                        showsChevron: false,
                        hint: "Moves eligible guest meals, goals, and history into this signed-in account.",
                        action: migrateGuestData
                    )
                    .disabled(interactionState.isWorking)
                    ProfileSettingsDivider()
                } else {
                    SignInWithAppleButton(.continue) { request in
                        authService.configureAppleRequest(request)
                    } onCompletion: { result in
                        handleAppleAuthorization(result)
                    }
                    .signInWithAppleButtonStyle(colorScheme == .dark ? .white : .black)
                    .frame(height: 50)
                    .clipShape(RoundedRectangle(cornerRadius: MacroMeshTokens.radiusMedium, style: .continuous))
                    .disabled(interactionState.isWorking)
                    .accessibilityLabel("Continue with Apple")
                    .accessibilityHint("Starts Apple's secure sign-in sheet. Guest mode remains available if sign-in fails or is cancelled.")
                    .padding(MacroMeshTokens.Space.md)
                    ProfileSettingsDivider()
                }

                ProfileSettingsRow(
                    title: "Export account data",
                    systemImage: "square.and.arrow.up",
                    tint: MacroMeshTokens.accent,
                    showsChevron: false,
                    hint: "Creates a file with your MacroMesh data that you can save to Files.",
                    action: exportAccountData
                )
                .disabled(interactionState.isWorking)
                .background {
                    AccountExportSharePresenter(export: exportToShare) { error in
                        exportToShare = nil
                        interactionState = error.map(exportFailure) ?? .idle
                    }
                    .accessibilityHidden(true)
                }

                if authSession.isSignedIn {
                    ProfileSettingsDivider()
                    ProfileSettingsRow(
                        title: "Sign out",
                        systemImage: "rectangle.portrait.and.arrow.right",
                        tint: MacroMeshTokens.textSecondary,
                        role: .destructive,
                        showsChevron: false,
                        hint: "Revokes the backend-issued native session when possible and clears local secure storage.",
                        action: signOut
                    )
                    .disabled(interactionState.isWorking)
                }
            }

            statusLine

            ProfileSettingsGroup(
                footer: authSession.isGuest
                    ? AccountManagementContent.guestDeleteConfirmationMessage
                    : AccountManagementContent.deleteConfirmationMessage
            ) {
                ProfileSettingsRow(
                    title: authSession.isGuest ? "Delete my data" : "Delete account",
                    systemImage: "trash",
                    tint: MacroMeshTokens.destructive,
                    role: .destructive,
                    showsChevron: false,
                    action: { showDeleteAccountConfirmation = true }
                )
                .disabled(interactionState.isWorking)
            }
        }
        .onDisappear {
            guard exportRequestID != nil else { return }
            exportRequestID = nil
            interactionState = .idle
        }
        .alert(isPresented: $showDeleteAccountConfirmation) {
            Alert(
                title: Text(authSession.isGuest ? "Delete my data?" : AccountManagementContent.deleteConfirmationTitle),
                message: Text(authSession.isGuest ? AccountManagementContent.guestDeleteConfirmationMessage : AccountManagementContent.deleteConfirmationMessage),
                primaryButton: .destructive(Text(authSession.isGuest ? "Delete my data" : "Delete account")) {
                    deleteAccount()
                },
                secondaryButton: .cancel()
            )
        }
    }

    @ViewBuilder
    private var statusLine: some View {
        Group {
            switch interactionState {
            case .idle:
                EmptyView()
            case .signingIn:
                ProgressView("Signing in with Apple...")
            case .signingOut:
                ProgressView("Signing out...")
            case .migratingGuest:
                ProgressView("Migrating guest data...")
            case .exportingAccount:
                if exportToShare == nil {
                    ProgressView("Preparing your export…")
                }
            case .deletingAccount:
                ProgressView("Deleting account data...")
            case .success(let message):
                Label(message, systemImage: "checkmark.circle.fill")
                    .foregroundStyle(MacroMeshTokens.verified)
            case .error(let message):
                Label(message, systemImage: "exclamationmark.triangle.fill")
                    .foregroundStyle(MacroMeshTokens.destructive)
            }
        }
        .font(MacroMeshTokens.TypeStyle.footnote)
        .padding(.horizontal, MacroMeshTokens.Space.md)
    }

    private func handleAppleAuthorization(_ result: Result<ASAuthorization, Error>) {
        interactionState = .signingIn
        authService.handleAppleAuthorizationResult(result) { serviceResult in
            DispatchQueue.main.async {
                switch serviceResult {
                case .success(.signedIn):
                    Telemetry.shared.record(.appleSignIn)
                    interactionState = .success("Signed in. Refreshing account status...")
                    onSessionChanged()
                case .success(.unavailable(let message)):
                    interactionState = .error(message)
                case .success:
                    interactionState = .idle
                    onSessionChanged()
                case .failure(let error):
                    interactionState = .error(error.localizedDescription)
                }
            }
        }
    }

    private func signOut() {
        interactionState = .signingOut
        authService.signOut { result in
            DispatchQueue.main.async {
                switch result {
                case .success:
                    interactionState = .success("Signed out. Guest mode is available.")
                    onSessionChanged()
                case .failure(let error):
                    interactionState = .error(error.localizedDescription)
                }
            }
        }
    }

    private func migrateGuestData() {
        interactionState = .migratingGuest
        BackendService.migrateGuestData { result in
            DispatchQueue.main.async {
                switch result {
                case .success(let response):
                    interactionState = .success(response.successMessage)
                    onSessionChanged()
                case .failure(let error):
                    interactionState = .error(AccountManagementContent.failureMessage(action: "migrate guest data", error: error))
                }
            }
        }
    }

    private func exportAccountData() {
        let id = UUID()
        exportRequestID = id
        interactionState = .exportingAccount
        BackendService.downloadNativeAccountExport { result in
            let prepared: Result<PreparedAccountExport, Error> = result.flatMap { file in
                do {
                    return .success(try file.writeTemporaryCopy())
                } catch {
                    return .failure(BackendError.server("The export file couldn’t be prepared. Try again."))
                }
            }
            DispatchQueue.main.async {
                guard exportRequestID == id else {
                    if case .success(let file) = prepared { file.remove() }
                    return
                }
                exportRequestID = nil
                switch prepared {
                case .success(let file):
                    exportToShare = file
                case .failure(let error):
                    interactionState = exportFailure(error)
                }
            }
        }
    }

    private func exportFailure(_ error: Error) -> AuthInteractionState {
        .error(AccountManagementContent.failureMessage(action: "export account data", error: error))
    }

    private func deleteAccount() {
        interactionState = .deletingAccount
        let isGuest = authSession.isGuest
        let delete = isGuest ? BackendService.deleteGuestData : BackendService.deleteNativeAccount
        delete { result in
            DispatchQueue.main.async {
                switch result {
                case .success:
                    authService.clearLocalSessionAfterAccountDeletion()
                    MealReminderScheduler.shared.reset()
                    OnboardingState.reset()
                    MealRatingPrompt.reset()
                    Telemetry.shared.dataDeleted(isGuest: isGuest)
                    interactionState = .success(isGuest ? "Your guest data was deleted." : "Your account was deleted. Guest mode is available.")
                    onSessionChanged()
                case .failure(let error):
                    interactionState = .error(AccountManagementContent.failureMessage(action: "delete account data", error: error))
                }
            }
        }
    }
}

struct SessionAndPrivacyNote: View {
    var body: some View {
        Text("Your nutrition data belongs to you. MacroMesh supports Sign in with Apple, export, and account deletion — and nothing is saved until you review it.")
            .font(MacroMeshTokens.TypeStyle.footnote)
            .foregroundStyle(MacroMeshTokens.textSecondary)
            .padding(.horizontal, MacroMeshTokens.Space.md)
            .accessibilityLabel("Your nutrition data belongs to you. MacroMesh supports Apple sign in, export, and account deletion.")
    }
}

private enum AuthInteractionState: Equatable {
    case idle
    case signingIn
    case signingOut
    case migratingGuest
    case exportingAccount
    case deletingAccount
    case success(String)
    case error(String)

    var isWorking: Bool {
        switch self {
        case .signingIn, .signingOut, .migratingGuest, .exportingAccount, .deletingAccount:
            return true
        case .idle, .success, .error:
            return false
        }
    }
}

struct AccountManagementVisibility: Equatable {
    let canUseAccountActions: Bool
    let message: String
}

enum AccountManagementContent {
    static let deleteConfirmationTitle = "Delete account?"
    static let deleteConfirmationMessage = "This permanently deletes your MacroMesh account, profile, meal history, saved foods and weight entries."
    static let guestDeleteConfirmationMessage = "This permanently deletes the profile, meal history, saved foods and weight entries tied to this guest session."

    static func visibility(for session: AuthSession) -> AccountManagementVisibility {
        if session.isSignedIn {
            return AccountManagementVisibility(
                canUseAccountActions: true,
                message: "You’re signed in. You can migrate guest data, export your account, delete account data, or sign out."
            )
        }

        return AccountManagementVisibility(
            canUseAccountActions: false,
            message: "You can log meals and delete your data as a guest. Sign in with Apple if you want an account."
        )
    }

    static func failureMessage(action: String, error: Error) -> String {
        "Could not \(action). \(error.localizedDescription) Nothing else was changed."
    }
}
