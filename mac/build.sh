#!/bin/bash
# Builds VoiceNotes.app (Apple silicon + Intel) and VoiceNotes.dmg into mac/build/. Run on a Mac with Xcode
# command line tools: ./mac/build.sh [build-number]
set -euo pipefail
cd "$(dirname "$0")"
OUT=build
APP=$OUT/VoiceNotes.app
rm -rf "$OUT"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
SDK=$(xcrun --sdk macosx --show-sdk-path)

for arch in arm64 x86_64; do
  xcrun swiftc -O -swift-version 5 -sdk "$SDK" -target "$arch-apple-macos12.0" main.swift -o "$OUT/VoiceNotes-$arch"
done
lipo -create -output "$APP/Contents/MacOS/VoiceNotes" "$OUT/VoiceNotes-arm64" "$OUT/VoiceNotes-x86_64"

cp Info.plist "$APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleVersion ${1:-1}" "$APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString 1.0.${1:-1}" "$APP/Contents/Info.plist"

ICONSET=$OUT/AppIcon.iconset
mkdir -p "$ICONSET"
for s in 16 32 128 256 512; do
  sips -z $s $s AppIcon.png --out "$ICONSET/icon_${s}x${s}.png" >/dev/null
  sips -z $((s * 2)) $((s * 2)) AppIcon.png --out "$ICONSET/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/AppIcon.icns"

# Not notarized: an ad-hoc signature is enough for Apple silicon to run it (see README for first launch).
codesign --force --deep --sign - "$APP"
codesign --verify --verbose "$APP"
lipo -info "$APP/Contents/MacOS/VoiceNotes"

STAGE=$OUT/dmg
mkdir -p "$STAGE"
cp -R "$APP" "$STAGE/"
ln -s /Applications "$STAGE/Applications"
hdiutil create -volname VoiceNotes -srcfolder "$STAGE" -ov -format UDZO "$OUT/VoiceNotes.dmg"
