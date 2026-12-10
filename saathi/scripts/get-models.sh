#!/usr/bin/env bash
# Download the speech models that go inside the Android app, and check them.
set -euo pipefail
cd "$(dirname "$0")/.." && mkdir -p apk-models && cd apk-models
HF=https://huggingface.co
curl -fL -o asr-hi.int8.onnx "$HF/OpenVoiceOS/ai4bharat-indicconformer-hi-onnx/resolve/8960b8611af5b8c375d442d52907360176410c8b/model.int8.onnx"
curl -fL -o asr-en.int8.onnx "$HF/csukuangfj/sherpa-onnx-nemo-ctc-en-conformer-medium/resolve/1ff1f9cf6cc2ec9f7b57c21d8e3d6262be2942ab/model.int8.onnx"
sha256sum -c <<SUMS
c2044177b6d44494fe40be755466845a4c7bd1b5a5d1f6a15b33b2b4ba6011cd  asr-hi.int8.onnx
c6a9ebcdd25bd7a4609ab64e694ce91b7e2503f4a8c77df6daca405b2734df6a  asr-en.int8.onnx
SUMS
