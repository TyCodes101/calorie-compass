# App Store submission checklist

1. Apple Developer → Certificates, Identifiers & Profiles → Keys. Create a Sign in with Apple key for the native app identifier. In Vercel → Project Settings → Environment Variables, configure APPLE_TEAM_ID, APPLE_SIGNIN_KEY_ID, APPLE_SIGNIN_CLIENT_ID (the native app identifier), and APPLE_SIGNIN_PRIVATE_KEY for Production.
2. Apply the reviewed migration through the production release process when authorized. Test Apple token revocation for new accounts and verify the path for existing accounts.
3. After PR #69 merges, update the generated NSPhotoLibraryUsageDescription to “MacroMesh uses selected photos to read nutrition labels on your device.”
4. App Store Connect → App Privacy. Declare Name (display name), Email Address (optional Apple relay or email), User ID (account and guest identifiers), Health (nutrition, height, weight and goals), Other User Content (meal descriptions and preferences), Other Data Types (age and activity settings), Product Interaction (logged actions), and Other Diagnostic Data (service errors). For each, select linked to the user, tracking off, and App Functionality. Verify retention and these answers against the production configuration before submission.
5. App Store Connect → App Information → Age Rating. Review answers for medical or treatment information, health and fitness, and publicly shared user content. Paste REVIEW_NOTES.md into App Review Information → Notes after device QA.
6. On a fresh iPhone install, decline AI consent and log through search, barcode, label, and Quick Add. Delete the guest data under Profile and check that a new guest has an empty history. Then enable AI logging, sign in with Apple, delete the account, and verify Apple token revocation.
7. Verify Today, Log, History, Progress, and Profile with intermittent networking and large accessibility text. Run Swift unit and UI tests before archiving.

The branch-specific Vercel opt-out prevents previews against the database shared with production.
