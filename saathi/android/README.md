# Saathi for Android

The Saathi app is the web app wrapped with Capacitor (app id `io.github.whysush.zubaani.saathi`, Android 7 or newer).

Speech is turned into text on the phone by two offline models that ship inside the APK and run on ONNX Runtime:

- Hindi: AI4Bharat IndicConformer (int8, about 138 MB)
- English: NVIDIA NeMo Conformer CTC (int8, about 68 MB)

No internet connection and no API keys are needed.

## Build

```sh
scripts/android.sh assembleRelease   # downloads and checks the models if missing, then builds
```

The models are fetched by `scripts/get-models.sh` into `apk-models/`, which is not committed.
