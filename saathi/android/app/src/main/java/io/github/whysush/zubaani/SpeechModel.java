package io.github.whysush.zubaani;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtSession;
import android.content.Context;
import android.content.res.AssetFileDescriptor;
import java.io.FileInputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.nio.LongBuffer;
import java.nio.MappedByteBuffer;
import java.nio.channels.FileChannel;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * The built-in speech models (AI4Bharat IndicConformer for Hindi, NVIDIA Conformer for English),
 * run with ONNX Runtime on several cores. The models are read straight from the app package
 * (stored uncompressed), so they are never copied. The sound → numbers step and the numbers →
 * text step stay in the web app, the same code as in the browser.
 */
final class SpeechModel {
    private static final Map<String, OrtSession> sessions = new ConcurrentHashMap<>();

    static OrtSession session(Context ctx, String lang) throws Exception {
        OrtSession s = sessions.get(lang);
        if (s != null) return s;
        synchronized (SpeechModel.class) {
            s = sessions.get(lang);
            if (s != null) return s;
            MappedByteBuffer model;
            try (AssetFileDescriptor fd = ctx.getAssets().openFd("public/models/asr-" + lang + ".int8.onnx");
                 FileInputStream in = fd.createInputStream()) {
                model = in.getChannel().map(FileChannel.MapMode.READ_ONLY, fd.getStartOffset(), fd.getDeclaredLength());
            }
            OrtSession.SessionOptions o = new OrtSession.SessionOptions();
            o.setIntraOpNumThreads(Math.max(1, Math.min(4, Runtime.getRuntime().availableProcessors() - 1)));
            o.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT);
            s = OrtEnvironment.getEnvironment().createSession(model, o);
            sessions.put(lang, s);
            return s;
        }
    }

    /** features: 80 × frames log-mel, row by row. Returns the scores, time × vocabulary, and their shape. */
    static Result run(Context ctx, String lang, float[] features, int frames, int valid) throws Exception {
        OrtSession s = session(ctx, lang);
        OrtEnvironment env = OrtEnvironment.getEnvironment();
        Map<String, OnnxTensor> in = new HashMap<>();
        try (OnnxTensor audio = OnnxTensor.createTensor(env, FloatBuffer.wrap(features), new long[] {1, 80, frames});
             OnnxTensor length = OnnxTensor.createTensor(env, LongBuffer.wrap(new long[] {valid}), new long[] {1})) {
            in.put("audio_signal", audio);
            in.put("length", length);
            try (OrtSession.Result out = s.run(in, Collections.singleton(s.getOutputNames().iterator().next()))) {
                OnnxTensor scores = (OnnxTensor) out.get(0);
                long[] shape = scores.getInfo().getShape();
                FloatBuffer fb = scores.getFloatBuffer();
                ByteBuffer bytes = ByteBuffer.allocate(fb.remaining() * 4).order(ByteOrder.LITTLE_ENDIAN);
                bytes.asFloatBuffer().put(fb);
                return new Result(bytes.array(), (int) shape[1], (int) shape[2]);
            }
        }
    }

    static final class Result {
        final byte[] scores; final int time; final int size;
        Result(byte[] scores, int time, int size) { this.scores = scores; this.time = time; this.size = size; }
    }
}
