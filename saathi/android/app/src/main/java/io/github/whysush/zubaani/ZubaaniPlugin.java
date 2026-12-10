package io.github.whysush.zubaani;

import android.Manifest;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** Everything the web app needs from the phone. The JavaScript side is src/voice/native.ts. */
@CapacitorPlugin(name = "Zubaani", permissions = {
    @Permission(alias = "mic", strings = { Manifest.permission.RECORD_AUDIO }),
    @Permission(alias = "notify", strings = { Manifest.permission.POST_NOTIFICATIONS })
})
public class ZubaaniPlugin extends Plugin {
    // ---- the built-in speech models, run natively (see SpeechModel)
    private final java.util.concurrent.ExecutorService ears = java.util.concurrent.Executors.newSingleThreadExecutor();

    @PluginMethod
    public void asrLoad(PluginCall call) {
        JSArray langs = call.getArray("langs");
        ears.execute(() -> {
            try {
                for (int i = 0; i < langs.length(); i++) SpeechModel.session(getContext(), langs.getString(i));
                call.resolve();
            } catch (Exception e) { call.reject(String.valueOf(e.getMessage())); }
        });
    }

    @PluginMethod
    public void asrRun(PluginCall call) {
        String lang = call.getString("lang");
        String features = call.getString("features");
        int frames = call.getInt("frames", 0), valid = call.getInt("valid", 0);
        ears.execute(() -> {
            try {
                java.nio.FloatBuffer fb = java.nio.ByteBuffer.wrap(android.util.Base64.decode(features, android.util.Base64.NO_WRAP)).order(java.nio.ByteOrder.LITTLE_ENDIAN).asFloatBuffer();
                float[] f = new float[fb.remaining()];
                fb.get(f);
                SpeechModel.Result r = SpeechModel.run(getContext(), lang, f, frames, valid);
                JSObject out = new JSObject();
                out.put("scores", android.util.Base64.encodeToString(r.scores, android.util.Base64.NO_WRAP));
                out.put("time", r.time);
                out.put("size", r.size);
                call.resolve(out);
            } catch (Exception e) { call.reject(String.valueOf(e.getMessage())); }
        });
    }

    private final Handler main = new Handler(Looper.getMainLooper());

    // ---------------- which screen ----------------
    @PluginMethod
    public void surface(PluginCall call) {
        String s = getActivity() instanceof MainActivity ? "app" : getActivity() instanceof BubbleActivity ? "bubble" : "lock";
        call.resolve(new JSObject().put("surface", s));
    }

    @PluginMethod
    public void closeSurface(PluginCall call) {
        call.resolve();
        if (!(getActivity() instanceof MainActivity)) main.post(() -> getActivity().finish());
    }

    @Override
    public void load() {
        // a bubble that Android could not start in the background starts when the app is opened
        if (getActivity() instanceof MainActivity && Prefs.get(getContext()).getBoolean(Prefs.BUBBLE, false)) BubbleService.start(getContext());
    }

    // ---------------- speech to text ----------------
    private SpeechRecognizer recognizer;
    private int session; // results of an older session are ignored

    @PluginMethod
    public void listen(PluginCall call) {
        if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
            call.resolve(new JSObject().put("started", false).put("reason", "unsupported"));
        } else if (getPermissionState("mic") != PermissionState.GRANTED) {
            requestPermissionForAlias("mic", call, "micAnswered");
        } else {
            main.post(() -> startListening(call));
        }
    }

    /** The button is no longer held after the permission question, so listening starts on the next press. */
    @PermissionCallback
    private void micAnswered(PluginCall call) {
        boolean ok = getPermissionState("mic") == PermissionState.GRANTED;
        call.resolve(new JSObject().put("started", false).put("reason", ok ? "permission" : "unsupported"));
    }

    private void startListening(PluginCall call) {
        destroyRecognizer();
        final int mine = ++session;
        String lang = call.getString("lang", "hi-IN");
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, lang)
            .putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getContext().getPackageName())
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
        try {
            recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
            recognizer.setRecognitionListener(new RecognitionListener() {
                private void finish(ArrayList<String> texts, String error) {
                    if (mine != session) return;
                    session++;
                    JSArray list = new JSArray();
                    if (texts != null) for (String t : texts) list.put(t);
                    JSObject r = new JSObject().put("alternatives", list);
                    if (error != null) r.put("error", error);
                    notifyListeners("result", r);
                    main.post(() -> { if (session == mine + 1) destroyRecognizer(); });
                }

                @Override
                public void onResults(Bundle b) {
                    ArrayList<String> t = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    finish(t, t == null || t.isEmpty() ? "empty" : null);
                }

                @Override
                public void onError(int code) { finish(null, errorName(code)); }

                @Override
                public void onPartialResults(Bundle b) {
                    ArrayList<String> t = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    if (mine == session && t != null && !t.isEmpty()) notifyListeners("partial", new JSObject().put("text", t.get(0)));
                }

                @Override
                public void onRmsChanged(float db) {
                    if (mine == session) notifyListeners("level", new JSObject().put("value", Math.max(0, Math.min(1, (db + 2) / 12.0))));
                }

                @Override public void onReadyForSpeech(Bundle b) {}
                @Override public void onBeginningOfSpeech() {}
                @Override public void onBufferReceived(byte[] b) {}
                @Override public void onEndOfSpeech() {}
                @Override public void onEvent(int type, Bundle b) {}
            });
            recognizer.startListening(i);
            call.resolve(new JSObject().put("started", true));
        } catch (RuntimeException e) {
            destroyRecognizer();
            call.resolve(new JSObject().put("started", false).put("reason", "unsupported"));
        }
    }

    private static String errorName(int code) {
        switch (code) {
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
            case SpeechRecognizer.ERROR_SERVER:
            case 11: // ERROR_SERVER_DISCONNECTED (API 31)
                return "network";
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
            case 12: // ERROR_LANGUAGE_NOT_SUPPORTED (API 31)
            case 13: // ERROR_LANGUAGE_UNAVAILABLE (API 31)
                return "unsupported";
            default:
                return "empty";
        }
    }

    private void destroyRecognizer() {
        if (recognizer != null) recognizer.destroy();
        recognizer = null;
    }

    @PluginMethod
    public void stopListening(PluginCall call) {
        main.post(() -> { if (recognizer != null) recognizer.stopListening(); call.resolve(); });
    }

    @PluginMethod
    public void cancelListening(PluginCall call) {
        main.post(() -> { session++; destroyRecognizer(); call.resolve(); });
    }

    // ---------------- text to speech ----------------
    private TextToSpeech tts;
    private boolean ttsReady;
    private Runnable whenReady;
    private int utterance;
    private final Map<String, PluginCall> speaking = new ConcurrentHashMap<>();

    @PluginMethod
    public void speak(PluginCall call) {
        main.post(() -> {
            finishSpeaking(false);
            if (ttsReady) { say(call); return; }
            final String key = "wait" + (++utterance);
            speaking.put(key, call);
            whenReady = () -> { if (speaking.remove(key) != null) say(call); };
            if (tts != null) return; // still starting
            tts = new TextToSpeech(getContext(), status -> main.post(() -> {
                ttsReady = status == TextToSpeech.SUCCESS;
                if (!ttsReady) { finishSpeaking(false); if (tts != null) tts.shutdown(); tts = null; return; }
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override public void onStart(String id) {}
                    @Override public void onDone(String id) { done(id, true); }
                    @Override @Deprecated public void onError(String id) { done(id, false); }
                    @Override public void onError(String id, int code) { done(id, false); }
                    @Override public void onStop(String id, boolean interrupted) { done(id, false); }
                });
                if (whenReady != null) whenReady.run();
            }));
        });
    }

    private void say(PluginCall call) {
        if (tts == null) { call.resolve(new JSObject().put("spoken", false)); return; }
        Locale want = Locale.forLanguageTag(call.getString("lang", "hi-IN"));
        int ok = tts.setLanguage(want);
        // a Hindi voice can read Marathi; for other languages silence is better than noise
        if (ok < TextToSpeech.LANG_AVAILABLE && "mr".equals(want.getLanguage())) ok = tts.setLanguage(Locale.forLanguageTag("hi-IN"));
        String id = "u" + (++utterance);
        speaking.put(id, call);
        if (ok < TextToSpeech.LANG_AVAILABLE || tts.speak(call.getString("text", ""), TextToSpeech.QUEUE_FLUSH, null, id) != TextToSpeech.SUCCESS) done(id, false);
    }

    private void done(String id, boolean spoken) {
        PluginCall c = speaking.remove(id);
        if (c != null) c.resolve(new JSObject().put("spoken", spoken));
    }

    private void finishSpeaking(boolean spoken) {
        for (String id : new ArrayList<>(speaking.keySet())) done(id, spoken);
    }

    @PluginMethod
    public void stopSpeaking(PluginCall call) {
        main.post(() -> { if (tts != null) tts.stop(); finishSpeaking(false); call.resolve(); });
    }

    // ---------------- lock-screen mic and bubble ----------------
    @PluginMethod
    public void setLockMic(PluginCall call) {
        if (Boolean.TRUE.equals(call.getBoolean("on")) && !Notifications.allowed(getContext())) {
            requestPermissionForAlias("notify", call, "lockMicAnswered");
        } else lockMicAnswered(call);
    }

    @PermissionCallback
    private void lockMicAnswered(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on")) && Notifications.allowed(getContext());
        Prefs.get(getContext()).edit().putBoolean(Prefs.LOCK_MIC, on).apply();
        Notifications.refreshTalk(getContext());
        call.resolve(new JSObject().put("on", on));
    }

    @PluginMethod
    public void setBubble(PluginCall call) {
        if (Boolean.TRUE.equals(call.getBoolean("on")) && !Settings.canDrawOverlays(getContext())) {
            Intent i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getContext().getPackageName()));
            startActivityForResult(call, i, "overlayAnswered");
        } else applyBubble(call);
    }

    @ActivityCallback
    private void overlayAnswered(PluginCall call, ActivityResult result) {
        if (call != null) applyBubble(call);
    }

    private void applyBubble(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on")) && Settings.canDrawOverlays(getContext());
        if (on) BubbleService.start(getContext()); else BubbleService.stop(getContext());
        Prefs.get(getContext()).edit().putBoolean(Prefs.BUBBLE, on).apply();
        call.resolve(new JSObject().put("on", on));
    }

    // ---------------- reminders ----------------
    private boolean askedNotify;

    @PluginMethod
    public void syncReminders(PluginCall call) {
        JSArray items = call.getArray("items", new JSArray());
        Reminders.replace(getContext(), items);
        // ask for notifications only once there is something to notify about
        if (items.length() > 0 && !askedNotify && Build.VERSION.SDK_INT >= 33 && !Notifications.allowed(getContext())
                && getActivity() instanceof MainActivity) {
            askedNotify = true;
            requestPermissionForAlias("notify", call, "notifyAnswered");
        } else call.resolve();
    }

    @PermissionCallback
    private void notifyAnswered(PluginCall call) { call.resolve(); }

    // ---------------- backup ----------------
    @PluginMethod
    public void shareFile(PluginCall call) {
        try {
            File dir = new File(getContext().getCacheDir(), "backups");
            if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("no space");
            File[] old = dir.listFiles();
            if (old != null) for (File f : old) if (!f.delete()) break;
            File file = new File(dir, new File(call.getString("name", "zubaani-backup.json")).getName());
            try (FileOutputStream out = new FileOutputStream(file)) {
                out.write(call.getString("text", "").getBytes(StandardCharsets.UTF_8));
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            Intent send = new Intent(Intent.ACTION_SEND).setType("application/json")
                .putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(Intent.createChooser(send, null));
            call.resolve();
        } catch (IOException | RuntimeException e) {
            call.reject(e.getMessage());
        }
    }

    // ---------------- cleaning up ----------------
    @Override
    protected void handleOnPause() {
        // never keep the microphone on in the background
        main.post(() -> {
            if (recognizer == null) return;
            session++;
            destroyRecognizer();
            notifyListeners("result", new JSObject().put("alternatives", new JSArray()).put("error", "cancelled"));
        });
    }

    @Override
    protected void handleOnDestroy() {
        session++;
        destroyRecognizer();
        finishSpeaking(false);
        if (tts != null) tts.shutdown();
        tts = null;
        ttsReady = false;
    }
}
