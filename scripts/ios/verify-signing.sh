#!/usr/bin/env bash
set -euo pipefail

plist_python() {
  if python3 -c 'import plistlib' >/dev/null 2>&1; then
    python3 "$@"
  else
    python "$@"
  fi
}

plist_value() {
  local file=$1 key=$2
  if [[ -x /usr/libexec/PlistBuddy ]]; then
    if [[ "$key" == ExpirationDate ]]; then
      /usr/bin/plutil -extract ExpirationDate raw -expect date -o - "$file" 2>/dev/null
    else
      /usr/libexec/PlistBuddy -c "Print :$key" "$file" 2>/dev/null
    fi
  else
    plist_python - "$file" "$key" <<'PY'
import datetime
import plistlib
import sys

with open(sys.argv[1], "rb") as source:
    value = plistlib.load(source)
try:
    for part in sys.argv[2].split(":"):
        value = value[int(part)] if isinstance(value, list) else value[part]
except (IndexError, KeyError, TypeError, ValueError):
    sys.exit(1)
if isinstance(value, datetime.datetime):
    value = value.strftime("%Y-%m-%dT%H:%M:%SZ")
elif isinstance(value, bool):
    value = str(value).lower()
print(value)
PY
  fi
}

entitlement_keys() {
  local file=$1
  if [[ -x /usr/libexec/PlistBuddy ]]; then
    /usr/bin/plutil -convert xml1 -o - "$file" |
      /usr/bin/xmllint --xpath '/plist/dict/key' - |
      tr '<' '\n' |
      sed -nE 's/^key>(.+)$/\1/p'
  else
    plist_python - "$file" <<'PY'
import plistlib
import sys

with open(sys.argv[1], "rb") as source:
    for key in plistlib.load(source):
        print(key)
PY
  fi
}

print_signing_fix() {
  cat >&2 <<'TEXT'
1. In Apple Developer → Certificates, IDs & Profiles → Identifiers, open com.tycodes.macromate and enable Sign In with Apple. In Profiles, generate an App Store Connect profile for this app using an active Apple Distribution certificate.
2. In Codemagic → Team settings → Code signing identities, upload or fetch the new iOS provisioning profile and make the matching iOS certificate available. Remove the stale profile reference for this workflow if needed.
3. Start a new manual MacroMesh build in Codemagic.
TEXT
}

verify_profile() {
  local profile=$1 entitlements=$2 bundle=$3 team=$4
  local app_id name uuid profile_team expires keys key now invalid=0
  app_id=$(plist_value "$profile" Entitlements:application-identifier) || app_id=
  profile_team=$(plist_value "$profile" TeamIdentifier:0) || profile_team=
  if [[ "$app_id" != *."$bundle" || "$profile_team" != "$team" ]]; then
    echo "The selected provisioning profile belongs to a different app or Apple team." >&2
    return 1
  fi
  if plist_value "$profile" ProvisionedDevices >/dev/null ||
      [[ "$(plist_value "$profile" ProvisionsAllDevices || :)" == true ]]; then
    echo "The selected provisioning profile is for device or enterprise distribution. An App Store profile is required." >&2
    return 1
  fi

  name=$(plist_value "$profile" Name) || name='(unknown)'
  uuid=$(plist_value "$profile" UUID) || uuid='(unknown)'
  expires=$(plist_value "$profile" ExpirationDate) || expires=
  printf 'App Store profile: %s | UUID: %s | team: %s | expires: %s\n' \
    "$name" "$uuid" "$profile_team" "$expires"
  now=$(date -u '+%Y-%m-%dT%H:%M:%SZ')
  if [[ ! "$expires" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$ ]]; then
    echo "The selected provisioning profile has no readable expiration date." >&2
    return 1
  fi
  if [[ "$expires" < "$now" || "$expires" == "$now" ]]; then
    echo "The selected App Store provisioning profile has expired." >&2
    return 1
  fi

  if ! keys=$(entitlement_keys "$entitlements") || [[ -z "$keys" ]]; then
    echo "Could not read the app's signing entitlements." >&2
    return 1
  fi
  while IFS= read -r key; do
    [[ -n "$key" ]] || continue
    if plist_value "$profile" "Entitlements:$key" >/dev/null; then
      printf '  Present: %s\n' "$key"
    else
      printf '  Missing: %s\n' "$key" >&2
      if [[ "$key" == com.apple.developer.applesignin ]]; then
        echo "The selected App Store provisioning profile does not include Sign in with Apple." >&2
      fi
      invalid=1
    fi
  done <<< "$keys"
  return "$invalid"
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  main() {
    local project=$1 scheme=$2 bundle=$3 settings app_settings
    local style team specifier resolved_uuid entitlements chosen_uuid='' profile candidate_uuid candidate_name
    local temporary_directory
    if ! settings=$(xcodebuild -project "$project" -scheme "$scheme" -configuration Release \
        -sdk iphoneos -destination 'generic/platform=iOS' -showBuildSettings 2>/dev/null); then
      echo "Xcode could not resolve Release settings for the app. Check the project and shared scheme in Codemagic." >&2
      return 1
    fi
    app_settings=$(awk '
      /^Build settings for action / { active = / target CalorieCompass:$/ }
      active && /^[[:space:]]*(CODE_SIGN_STYLE|CODE_SIGN_IDENTITY|DEVELOPMENT_TEAM|PROVISIONING_PROFILE_SPECIFIER|PROVISIONING_PROFILE|PRODUCT_BUNDLE_IDENTIFIER|CODE_SIGN_ENTITLEMENTS|PRODUCT_NAME|SWIFT_VERSION|OTHER_LDFLAGS) =/ { print }
    ' <<< "$settings")
    printf '%s\n' "$app_settings"
    style=$(setting_value CODE_SIGN_STYLE "$app_settings")
    team=$(setting_value DEVELOPMENT_TEAM "$app_settings")
    specifier=$(setting_value PROVISIONING_PROFILE_SPECIFIER "$app_settings")
    resolved_uuid=$(setting_value PROVISIONING_PROFILE "$app_settings")
    entitlements=$(setting_value CODE_SIGN_ENTITLEMENTS "$app_settings")
    if [[ "$style" != Manual || -z "$team" || -z "$specifier" ||
        "$(setting_value PRODUCT_BUNDLE_IDENTIFIER "$app_settings")" != "$bundle" ]]; then
      echo "Codemagic did not apply manual App Store signing to the MacroMesh Release target." >&2
      print_signing_fix
      return 1
    fi
    if [[ -z "$entitlements" || ! -r "$(dirname "$project")/$entitlements" ]]; then
      echo "Xcode's Release settings do not point to a readable app entitlements file." >&2
      return 1
    fi

    umask 077
    temporary_directory=$(mktemp -d)
    # Capture the private directory path while this function is in scope.
    # shellcheck disable=SC2064
    trap "rm -f -- $(printf '%q' "$temporary_directory")/{candidate,selected}.plist; rmdir -- $(printf '%q' "$temporary_directory")" EXIT
    shopt -s nullglob
    for profile in "$HOME/Library/MobileDevice/Provisioning Profiles/"*.{mobileprovision,provisionprofile} \
        "$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles/"*.{mobileprovision,provisionprofile}; do
      if ! security cms -D -i "$profile" > "$temporary_directory/candidate.plist" 2>/dev/null; then
        continue
      fi
      candidate_uuid=$(plist_value "$temporary_directory/candidate.plist" UUID) || continue
      candidate_name=$(plist_value "$temporary_directory/candidate.plist" Name) || continue
      if [[ -n "$resolved_uuid" ]]; then
        [[ "$candidate_uuid" == "$resolved_uuid" ]] || continue
      else
        [[ "$candidate_name" == "$specifier" || "$candidate_uuid" == "$specifier" ]] || continue
      fi
      if [[ -n "$chosen_uuid" && "$chosen_uuid" != "$candidate_uuid" ]]; then
        echo "Multiple installed provisioning profiles have the selected name. Keep one current profile for this app in Codemagic." >&2
        print_signing_fix
        return 1
      fi
      chosen_uuid=$candidate_uuid
      cp "$temporary_directory/candidate.plist" "$temporary_directory/selected.plist"
    done
    if [[ -z "$chosen_uuid" ]]; then
      echo "The App Store provisioning profile selected by Xcode was not found in either provisioning profile directory." >&2
      print_signing_fix
      return 1
    fi
    if ! verify_profile "$temporary_directory/selected.plist" "$(dirname "$project")/$entitlements" "$bundle" "$team"; then
      print_signing_fix
      return 1
    fi
  }

  setting_value() {
    awk -v field="$1" '$1 == field { sub(/^[^=]*= ?/, ""); print; exit }' <<< "$2"
  }

  main "$@"
fi
