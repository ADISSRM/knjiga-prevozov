#!/usr/bin/env bash
# Sestavi podpisano APK »Knjiga prevozov« z Gradle (Android + Firebase Messaging).
# Zahteva JDK 17 in Android SDK (platforms;android-33 + build-tools;33.0.2).
# Zagon: bash android/build-apk.sh  (iz kateregakoli mape)
set -euo pipefail
cd "$(dirname "$0")"

JAVA_HOME="${JAVA_HOME:-$HOME/tools/jdk}"
export JAVA_HOME
PATH="$JAVA_HOME/bin:$PATH"
export PATH

SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-$HOME/tools/android-sdk}}"
export ANDROID_HOME="$SDK"
export ANDROID_SDK_ROOT="$SDK"

GRADLE="${GRADLE_HOME:-$HOME/tools/gradle-8.10.2}/bin/gradle"
[ -x "$GRADLE" ] || GRADLE="$(command -v gradle || true)"
[ -x "$GRADLE" ] || { echo "Manjka gradle (nastavi GRADLE_HOME ali PATH)." >&2; exit 1; }

[ -d assets/www ] || { echo "Manjka android/assets/www (zaženi: bash build-site.sh && cp -r dist-site android/assets/www)" >&2; exit 1; }

echo "[1/4] Gradle assembleRelease"
"$GRADLE" assembleRelease

APK_UNSIGNED="app/build/outputs/apk/release/app-release-unsigned.apk"
[ -f "$APK_UNSIGNED" ] || APK_UNSIGNED="app/build/outputs/apk/release/app-release.apk"
[ -f "$APK_UNSIGNED" ] || { echo "Gradle ni ustvaril APK." >&2; exit 1; }

BT="$SDK/build-tools/33.0.2"
ZIPALIGN="$BT/zipalign"; APKSIGNER="$BT/apksigner"
echo "[2/4] zipalign"
"$ZIPALIGN" -f 4 "$APK_UNSIGNED" build/aligned.apk

echo "[3/4] podpis"
KEY="$PWD/release.keystore"
if [ ! -f "$KEY" ]; then
  keytool -genkeypair -keystore "$KEY" -storetype PKCS12 -alias knjiga \
    -keyalg RSA -keysize 2048 -validity 10950 \
    -storepass knjigaprevozov -keypass knjigaprevozov \
    -dname "CN=Knjiga prevozov, O=Reševalna postaja Brežice, C=SI"
fi
"$APKSIGNER" sign --ks "$KEY" --ks-pass pass:knjigaprevozov --key-pass pass:knjigaprevozov \
  --ks-key-alias knjiga --out build/knjiga-prevozov.apk build/aligned.apk

echo "[4/4] preverjanje"
"$APKSIGNER" verify build/knjiga-prevozov.apk
cp build/knjiga-prevozov.apk ../knjiga-prevozov.apk
ls -lh ../knjiga-prevozov.apk
"$BT/aapt2" dump badging ../knjiga-prevozov.apk 2>/dev/null | head -4 || true