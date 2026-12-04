#!/usr/bin/env bash
set -euo pipefail
root="$1"
here="$(cd "$(dirname "$0")" && pwd)"
cd "$root"
test "$(uname -s)" = Darwin
test "$(uname -m)" = arm64
python3 "$here/apply-native.py" "$root"
git config user.name 'WildCrew native build'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
git add apps/macos/Sources/OpenClaw/AppProfile.swift apps/macos/Sources/OpenClaw/AboutSettings.swift apps/macos/Sources/OpenClaw/Resources/Info.plist ui/index.html ui/src/styles/base.css
git commit -m 'WildCrew native desktop identity'
export BUILD_CONFIG=debug BUILD_ARCHS=arm64 ALLOW_ADHOC_SIGNING=1 SIGN_IDENTITY=- OPENCLAW_SKIP_MLX_TTS=1
export BUNDLE_ID=com.wildcrew.desktop.debug
export OPENCLAW_PACKAGE_APP_ROOT="$root/dist/WildCrew.app"
bash scripts/package-mac-app.sh
app="$root/dist/WildCrew.app"
plist="$app/Contents/Info.plist"
test "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$plist")" = com.wildcrew.desktop.debug
test "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleName' "$plist")" = WildCrew
test "$(/usr/libexec/PlistBuddy -c 'Print :LSEnvironment:OPENCLAW_PROFILE' "$plist")" = wildcrew
test -x "$app/Contents/MacOS/OpenClaw"
test "$(lipo -archs "$app/Contents/MacOS/OpenClaw")" = arm64
test -x "$app/Contents/MacOS/openclaw-mac"
test -x "$app/Contents/Resources/runtime/bin/bun"
test "$(/usr/libexec/PlistBuddy -c 'Print :SUEnableAutomaticChecks' "$plist")" = false
test -z "$(/usr/libexec/PlistBuddy -c 'Print :SUFeedURL' "$plist")"
codesign --verify --deep --strict "$app"
mkdir -p "$here/output"
stage="$(mktemp -d)"
mount=""
cleanup() {
  if [[ -n "$mount" ]]; then
    if /sbin/mount | grep -Fq " on $mount ("; then
      hdiutil detach "$mount" || hdiutil detach -force "$mount" || true
    fi
    rmdir "$mount" || true
  fi
  rm -rf "$stage"
}
trap cleanup EXIT
ditto "$app" "$stage/WildCrew.app"
cp LICENSE "$stage/UPSTREAM-LICENSE.txt"
ln -s /Applications "$stage/Applications"
dmg="$here/output/WildCrew-Desktop-0.5.0-arm64.dmg"
rm -f "$dmg" "$here/output/SHA256SUMS"
hdiutil create -volname WildCrew -srcfolder "$stage" -format UDZO "$dmg"
hdiutil verify "$dmg"
mount="$(mktemp -d)"
hdiutil attach -readonly -nobrowse -mountpoint "$mount" "$dmg" >/dev/null
codesign --verify --deep --strict "$mount/WildCrew.app"
test "$(readlink "$mount/Applications")" = /Applications
test "$(lipo -archs "$mount/WildCrew.app/Contents/MacOS/OpenClaw")" = arm64
hdiutil detach "$mount"
rmdir "$mount"
mount=""
(cd "$here/output" && shasum -a 256 WildCrew-Desktop-0.5.0-arm64.dmg > SHA256SUMS && shasum -a 256 -c SHA256SUMS)
