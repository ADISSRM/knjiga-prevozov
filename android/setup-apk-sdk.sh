#!/usr/bin/env bash
# Enkratna priprava za gradnjo APK na strežniku ali računalniku z Linuxom (brez Gradle):
#   JDK 17 (Temurin) + Android cmdline-tools + platform-tools + platforms;android-33 + build-tools;33.0.2
# Zagon: bash android/setup-apk-sdk.sh
set -euo pipefail
TOOLS="$HOME/tools"
mkdir -p "$TOOLS"
if [ ! -x "$TOOLS/jdk/bin/java" ]; then
  echo "Nalagam JDK 17 …"
  curl -sSL -o /tmp/jdk17.tar.gz "https://api.adoptium.net/v3/binary/latest/17/ga/linux/x64/jdk/hotspot/normal/eclipse"
  mkdir -p "$TOOLS/jdk"
  tar xzf /tmp/jdk17.tar.gz -C "$TOOLS/jdk" --strip-components=1
fi
export JAVA_HOME="$TOOLS/jdk"
export PATH="$JAVA_HOME/bin:$PATH"
SDK="${ANDROID_SDK_ROOT:-$TOOLS/android-sdk}"
SM="$SDK/cmdline-tools/latest/bin/sdkmanager"
if [ ! -x "$SM" ]; then
  echo "Nalagam Android cmdline-tools …"
  mkdir -p "$SDK/cmdline-tools"
  curl -sSL -o /tmp/cmdtools.zip https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip
  unzip -q /tmp/cmdtools.zip -d "$SDK/cmdline-tools"
  mv "$SDK/cmdline-tools/cmdline-tools" "$SDK/cmdline-tools/latest"
fi
yes | "$SM" --sdk_root="$SDK" --licenses >/dev/null 2>&1 || true
"$SM" --sdk_root="$SDK" "platform-tools" "platforms;android-33" "build-tools;33.0.2"
echo "Pripravljeno. Zdaj: bash android/build-apk.sh"
