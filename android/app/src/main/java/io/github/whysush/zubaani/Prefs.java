package io.github.whysush.zubaani;

import android.content.Context;
import android.content.SharedPreferences;

final class Prefs {
    static final String LOCK_MIC = "lockMic", BUBBLE = "bubble", REMINDERS = "reminders";

    private Prefs() {}

    static SharedPreferences get(Context c) {
        return c.getSharedPreferences("zubaani", Context.MODE_PRIVATE);
    }
}
