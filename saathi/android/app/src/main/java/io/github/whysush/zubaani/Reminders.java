package io.github.whysush.zubaani;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Keeps the app's open reminders scheduled with Android. The list is stored to survive a restart. */
final class Reminders {
    private static final long MISSED_OK = 24L * 3600 * 1000;

    private Reminders() {}

    private static JSONArray stored(Context c) {
        try { return new JSONArray(Prefs.get(c).getString(Prefs.REMINDERS, "[]")); } catch (JSONException e) { return new JSONArray(); }
    }

    private static PendingIntent intent(Context c, String id) {
        Intent i = new Intent(c, ReminderReceiver.class).setData(Uri.fromParts("zubaani", id, null));
        return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static synchronized void replace(Context c, JSONArray items) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        JSONArray old = stored(c);
        for (int k = 0; k < old.length(); k++) {
            JSONObject o = old.optJSONObject(k);
            if (o != null) am.cancel(intent(c, o.optString("id")));
        }
        Prefs.get(c).edit().putString(Prefs.REMINDERS, items.toString()).apply();
        schedule(c);
    }

    /** After a restart, update or clock change. A reminder missed while the phone was off rings now. */
    static synchronized void schedule(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        JSONArray items = stored(c);
        long now = System.currentTimeMillis();
        boolean exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
        // Android allows 500 alarms per app
        for (int k = 0; k < Math.min(items.length(), 400); k++) {
            JSONObject o = items.optJSONObject(k);
            if (o == null || now - o.optLong("at") > MISSED_OK) continue;
            long at = Math.max(o.optLong("at"), now + 1000);
            PendingIntent pi = intent(c, o.optString("id"));
            if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        }
    }

    static synchronized void fire(Context c, String id) {
        JSONArray items = stored(c), rest = new JSONArray();
        for (int k = 0; k < items.length(); k++) {
            JSONObject o = items.optJSONObject(k);
            if (o == null) continue;
            if (o.optString("id").equals(id)) Notifications.reminder(c, id, o.optString("title"), o.optString("text"));
            else rest.put(o);
        }
        Prefs.get(c).edit().putString(Prefs.REMINDERS, rest.toString()).apply();
    }
}
