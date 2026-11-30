#!/usr/bin/env bash
# Build the Android app.   scripts/android.sh [assembleDebug|assembleRelease|bundleRelease|lintRelease]
set -euo pipefail
cd "$(dirname "$0")/.."
export JAVA_HOME="${ZUBAANI_JAVA_HOME:-$HOME/.jdks/temurin-21}" ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
npm run -s build
npx cap sync android
cd android && ./gradlew --no-daemon --console=plain "${@:-assembleDebug}"
