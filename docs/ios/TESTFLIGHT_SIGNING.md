# MacroMesh TestFlight signing

Codemagic installs the App Store signing files with `ios_signing`. Then `xcode-project use-profiles` sets manual signing for the build and writes the internal-TestFlight export option. `build-ipa` archives and exports MacroMesh, and the final step uploads the IPA to App Store Connect for internal testing.

## Set up signing once

1. In Apple Developer → Certificates, IDs & Profiles → Identifiers, open `com.tycodes.macromate`, enable **Sign In with Apple**, and save.
2. In **Certificates**, make sure you have an active **Apple Distribution** certificate. In **Profiles**, generate an **App Store Connect** provisioning profile for this app and certificate after enabling Sign in with Apple.
3. In Codemagic → Team settings → Code signing identities, make the certificate available under **iOS certificates** and upload or fetch the new profile under **iOS provisioning profiles**. If Codemagic selects a stale profile, replace it with the regenerated one.

The app target is the only target archived. A warning that provisioning profiles were skipped for the unit or UI test bundles is expected.

## If a build stops

| Codemagic step | What it means | What to do |
| --- | --- | --- |
| Compile Release for device (unsigned) | Xcode failed to build the device version before signing. | Copy the first compiler or linker error from the step output. |
| Set up Xcode signing from Codemagic profiles | Codemagic could not apply the installed signing files. | Check that the App Store profile and matching Apple Distribution certificate are available in Team settings. |
| Verify provisioning profile matches app entitlements | Signing settings are incomplete, or the selected profile is missing, expired, or lacks a capability. | Follow the numbered steps in the build output. |
| Build signed IPA for App Store Connect | Xcode failed during archive or export. | Copy the `ARCHIVE/EXPORT FAILED` block. If it names a missing signing certificate, check for an active Apple Distribution identity matching the profile. |

For automatic signing-file creation, a future workflow can use `app-store-connect fetch-signing-files "$BUNDLE_ID" --type IOS_APP_STORE --create`. That requires adding a secure Codemagic variable named `CERTIFICATE_PRIVATE_KEY` containing the distribution certificate private key. [Codemagic signing setup](https://docs.codemagic.io/partials/alternative-code-signing-methods-ios/)

To run the draft branch, open Codemagic → MacroMesh → **Start new build** → select `codex/fix-testflight-archive` → select **MacroMesh iOS TestFlight Upload** → **Start new build**.
