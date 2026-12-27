#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "$(uname)" != Darwin ]]; then
  echo "iOS binaries require macOS and Xcode. Run node ios/prepare.mjs to verify the web bundle." >&2
  exit 1
fi

npm run build
node ios/prepare.mjs
out="$PWD/ios/out"
mkdir -p "$out"
derived="$(mktemp -d "${TMPDIR:-/tmp}/kubo-ios.XXXXXXXX")"
xcodebuild -version
for file in ios/Kubo/Info.plist ios/Kubo/PrivacyInfo.xcprivacy ios/Kubo.xcodeproj/project.pbxproj; do
  plutil -lint "$file"
done
common=(-project ios/Kubo.xcodeproj -scheme Kubo -configuration Release -derivedDataPath "$derived" -quiet COMPRESS_PNG_FILES=NO)
xcodebuild "${common[@]}" -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' build
xcodebuild "${common[@]}" -sdk iphoneos -destination 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build

sim="$derived/Build/Products/Release-iphonesimulator/Kubo.app"
phone="$derived/Build/Products/Release-iphoneos/Kubo.app"
for app in "$sim" "$phone"; do
  test -x "$app/Kubo"
  test -s "$app/Assets.car"
  test -s "$app/PrivacyInfo.xcprivacy"
  plutil -lint "$app/Info.plist"
  diff -qr ios/generated/Web "$app/Web"
done

# Preserve the app directory and executable bits across CI artifact downloads.
ditto -c -k --norsrc --keepParent "$sim" "$derived/Kubo-Simulator.zip"
mkdir "$derived/Payload"
ditto "$phone" "$derived/Payload/Kubo.app"
ditto -c -k --norsrc --keepParent "$derived/Payload" "$derived/Kubo-iOS-unsigned.ipa"
for artifact in Kubo-Simulator.zip Kubo-iOS-unsigned.ipa; do
  unzip -tq "$derived/$artifact"
  cp "$derived/$artifact" "$out/$artifact"
done
(cd "$out" && shasum -a 256 Kubo-Simulator.zip Kubo-iOS-unsigned.ipa | tee SHA256SUMS)
echo "Unsigned device build requires signing in Xcode before installation."
