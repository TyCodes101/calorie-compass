#!/usr/bin/env bash
set -euo pipefail

script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=scripts/ios/verify-signing.sh
source "$script_dir/verify-signing.sh"
entitlements="$script_dir/../../ios/CalorieCompass/MacroMesh.entitlements"

check() {
  local fixture=$1 expected_status=$2 expected_message=$3 output status=0
  output=$(verify_profile "$script_dir/fixtures/$fixture.plist" "$entitlements" \
    com.tycodes.macromate ABCDE12345 2>&1) || status=$?
  if [[ "$status" != "$expected_status" || "$output" != *"$expected_message"* ]]; then
    printf 'FAIL %s (exit %s):\n%s\n' "$fixture" "$status" "$output" >&2
    return 1
  fi
  printf 'PASS %s\n' "$fixture"
}

check good 0 'Present: com.apple.developer.applesignin'
check missing-applesignin 1 'Missing: com.apple.developer.applesignin'
check missing-healthkit 1 'Missing: com.apple.developer.healthkit'
check wrong-bundle 1 'different app or Apple team'
check expired 1 'has expired'
