#!/usr/bin/env bash
# Build the Android APK on this machine, signed with Meridian's release key,
# and optionally publish it as the web app's download.
#
#   scripts/build-apk.sh             build  -> frontend/dist/meridian.apk
#   scripts/build-apk.sh --publish   build, then upload to the server
#
# Needs: Node, JDK 17+ and the Android SDK (ANDROID_HOME). Gradle downloads
# itself through the wrapper; nothing else to install.
#
# Signing. The key is NOT in git. Point MERIDIAN_KEYSTORE_ENV at a file with:
#   MERIDIAN_KEYSTORE=meridian-release.jks        (relative to that file, or absolute)
#   MERIDIAN_KEY_ALIAS=meridian
#   MERIDIAN_KEYSTORE_PASSWORD=...
# Default: ../.appquest/android-release/keystore.env. Every build must use the
# same key, or Android refuses to install it over the previous one.
#
# The API address comes from frontend/.env (EXPO_PUBLIC_API_BASE_URL), and push
# needs frontend/google-services.json: both are read at build time.
#
# --publish copies the APK to /opt/meridian/downloads/meridian.apk on the
# Contabo server, which Caddy serves at
#   https://meridian-backend.duckdns.org/download/meridian.apk
# (src/platform/links.ts). Set MERIDIAN_SSH to change the ssh target.
set -euo pipefail

cd "$(dirname "$0")/.."
FRONTEND="$PWD"
KEYENV="${MERIDIAN_KEYSTORE_ENV:-$FRONTEND/../.appquest/android-release/keystore.env}"
SSH_TARGET="${MERIDIAN_SSH:-root@169.58.64.97}"
SSH_KEY="${MERIDIAN_SSH_KEY:-$HOME/.ssh/id_ed25519_contabo}"

[ -f "$KEYENV" ] || { echo "No signing key config at $KEYENV (see the top of this script)." >&2; exit 1; }
# shellcheck disable=SC1090
set -a; . "$KEYENV"; set +a
case "$MERIDIAN_KEYSTORE" in /*|?:*) KS="$MERIDIAN_KEYSTORE" ;; *) KS="$(dirname "$KEYENV")/$MERIDIAN_KEYSTORE" ;; esac

: "${ANDROID_HOME:?Set ANDROID_HOME to the Android SDK}"
BT="$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)"
APKSIGNER="$BT/apksigner"; [ -f "$APKSIGNER.bat" ] && APKSIGNER="$APKSIGNER.bat"

echo "== prebuild (regenerates android/ from app.json: icons, splash, plugins)"
CI=1 npx expo prebuild -p android --clean --no-install

echo "== gradle assembleRelease (real phones only: arm64 and armv7, no emulator x86 builds)"
(cd android && ./gradlew assembleRelease --console=plain -PreactNativeArchitectures=arm64-v8a,armeabi-v7a)

echo "== sign with the release key"
mkdir -p dist
"$APKSIGNER" sign --ks "$KS" --ks-key-alias "$MERIDIAN_KEY_ALIAS" \
  --ks-pass "pass:$MERIDIAN_KEYSTORE_PASSWORD" --key-pass "pass:$MERIDIAN_KEYSTORE_PASSWORD" \
  --out dist/meridian.apk android/app/build/outputs/apk/release/app-release.apk
"$APKSIGNER" verify --print-certs dist/meridian.apk | grep -m1 "SHA-256"
ls -l dist/meridian.apk

if [ "${1:-}" = "--publish" ]; then
  echo "== publish to $SSH_TARGET"
  scp -i "$SSH_KEY" dist/meridian.apk "$SSH_TARGET:/opt/meridian/downloads/meridian.apk.new"
  ssh -i "$SSH_KEY" "$SSH_TARGET" 'cd /opt/meridian/downloads && chmod 644 meridian.apk.new && mv -f meridian.apk.new meridian.apk && ls -l meridian.apk'
  curl -sI https://meridian-backend.duckdns.org/download/meridian.apk | grep -iE "^HTTP|content-type|content-length"
fi
