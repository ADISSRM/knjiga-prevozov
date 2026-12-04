#!/usr/bin/env bash
# Sestavi podpisano APK »Knjiga prevozov« brez Gradle (aapt2 + javac + d8 + zipalign + apksigner).
# Zahteva JDK 17 in Android SDK (cmdline-tools + platforms;android-33 + build-tools;33.0.2).
# Zagon: bash android/build-apk.sh  (iz kateregakoli mape)
set -euo pipefail
cd "$(dirname "$0")"

JAVA_HOME="${JAVA_HOME:-$HOME/tools/jdk}"
export JAVA_HOME
PATH="$JAVA_HOME/bin:$PATH"
export PATH

SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-$HOME/tools/android-sdk}}"
BT="$SDK/build-tools/33.0.2"
AJAR="$SDK/platforms/android-33/android.jar"
AAPT2="$BT/aapt2"; D8="$BT/d8"; ZIPALIGN="$BT/zipalign"; APKSIGNER="$BT/apksigner"
for f in "$AAPT2" "$D8" "$ZIPALIGN" "$APKSIGNER" "$AJAR"; do
  [ -x "$f" ] || [ -f "$f" ] || { echo "Manjka: $f (zaženi setup-apk-sdk.sh)" >&2; exit 1; }
done
[ -d assets/www ] || { echo "Manjka android/assets/www (zaženi: bash build-site.sh && cp -r dist-site android/assets/www)" >&2; exit 1; }

WORK="$PWD/build"
rm -rf "$WORK"
mkdir -p "$WORK/gen" "$WORK/classes" "$WORK/dex" "$WORK/assetroot"

echo "[1/6] aapt2 compile + link"
"$AAPT2" compile --dir res -o "$WORK/res.zip"
"$AAPT2" link -o "$WORK/base.apk" -I "$AJAR" \
  --manifest AndroidManifest.xml --java "$WORK/gen" \
  --min-sdk-version 23 --target-sdk-version 33 --version-code 20000 --version-name 2.0 \
  "$WORK/res.zip"

echo "[2/6] vdelava spletnih datotek (assets/www)"
cp -r assets "$WORK/assetroot/assets"
(cd "$WORK/assetroot" && zip -qr "$WORK/base.apk" assets)

echo "[3/6] javac"
find "$WORK/gen" -name '*.java' > "$WORK/srcs.txt"
echo "src/si/rpb/knjigaprevozov/MainActivity.java" >> "$WORK/srcs.txt"
javac -encoding UTF-8 -nowarn -source 8 -target 8 -bootclasspath "$AJAR" \
  -d "$WORK/classes" @"$WORK/srcs.txt"

echo "[4/6] d8 (dex)"
find "$WORK/classes" -name '*.class' > "$WORK/classes.txt"
"$D8" --release --min-api 23 --lib "$AJAR" --output "$WORK/dex" @"$WORK/classes.txt"
(cd "$WORK/dex" && zip -q "$WORK/base.apk" classes.dex)

echo "[5/6] zipalign + podpis"
"$ZIPALIGN" -f 4 "$WORK/base.apk" "$WORK/aligned.apk"
KEY="$PWD/release.keystore"
if [ ! -f "$KEY" ]; then
  keytool -genkeypair -keystore "$KEY" -storetype PKCS12 -alias knjiga \
    -keyalg RSA -keysize 2048 -validity 10950 \
    -storepass knjigaprevozov -keypass knjigaprevozov \
    -dname "CN=Knjiga prevozov, O=Reševalna postaja Brežice, C=SI"
fi
"$APKSIGNER" sign --ks "$KEY" --ks-pass pass:knjigaprevozov --key-pass pass:knjigaprevozov \
  --ks-key-alias knjiga --out "$WORK/knjiga-prevozov.apk" "$WORK/aligned.apk"

echo "[6/6] preverjanje"
"$APKSIGNER" verify "$WORK/knjiga-prevozov.apk"
cp "$WORK/knjiga-prevozov.apk" ../knjiga-prevozov.apk
ls -lh ../knjiga-prevozov.apk
"$AAPT2" dump badging "$WORK/knjiga-prevozov.apk" | head -4
