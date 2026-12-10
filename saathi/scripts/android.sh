#!/usr/bin/env bash
# Build the Saathi Android app, with the Hindi and English speech models inside it.
#   saathi/scripts/android.sh [assembleDebug|assembleRelease|bundleRelease]
# The models (saathi/apk-models/asr-hi.int8.onnx, asr-en.int8.onnx) are not in the repository:
# download them once with saathi/scripts/get-models.sh.
set -euo pipefail
cd "$(dirname "$0")/.."
export JAVA_HOME="${ZUBAANI_JAVA_HOME:-$HOME/.jdks/temurin-21}" ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
[ -f apk-models/asr-hi.int8.onnx ] && [ -f apk-models/asr-en.int8.onnx ] || scripts/get-models.sh
(cd .. && VITE_BUNDLED_MODELS=1 VITE_DELIVERED=1 OUT_DIR=dist-apk npx vite build --config saathi/vite.config.ts)
mkdir -p dist-apk/models && cp apk-models/asr-hi.int8.onnx apk-models/asr-en.int8.onnx dist-apk/models/
npx cap sync android
cd android && ./gradlew --no-daemon --console=plain "${@:-assembleDebug}"
