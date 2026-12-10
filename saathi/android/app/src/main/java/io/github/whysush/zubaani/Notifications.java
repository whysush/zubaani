package io.github.whysush.zubaani;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

final class Notifications {
    /** One notification for both the lock-screen mic and the bubble's service. */
    static final int TALK_ID = 1;
    private static final String TALK = "talk", REMINDERS = "reminders";

    private Notifications() {}

    static boolean allowed(Context c) {
        return Build.VERSION.SDK_INT < 33
            || ContextCompat.checkSelfPermission(c, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
    }

    private static void channels(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager m = c.getSystemService(NotificationManager.class);
        // default importance (so that it is shown on the lock screen), but silent
        NotificationChannel talk = new NotificationChannel(TALK, c.getString(R.string.talk_channel), NotificationManager.IMPORTANCE_DEFAULT);
        talk.setSound(null, null);
        talk.enableVibration(false);
        talk.setShowBadge(false);
        talk.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        m.createNotificationChannel(talk);
        NotificationChannel rem = new NotificationChannel(REMINDERS, c.getString(R.string.reminder_channel), NotificationManager.IMPORTANCE_HIGH);
        rem.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
        m.createNotificationChannel(rem);
    }

    private static PendingIntent open(Context c, Class<?> activity, int code) {
        Intent i = new Intent(c, activity).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static Notification talk(Context c) {
        channels(c);
        // only if the owner turned the lock-screen mic on may it be seen, or opened, on a locked phone
        boolean lockMic = Prefs.get(c).getBoolean(Prefs.LOCK_MIC, false);
        PendingIntent tap = lockMic ? open(c, LockActivity.class, 1) : open(c, BubbleActivity.class, 4);
        return new NotificationCompat.Builder(c, TALK)
            .setSmallIcon(R.drawable.ic_mic)
            .setContentTitle(c.getString(R.string.talk_title))
            .setContentText(c.getString(R.string.talk_text))
            .setContentIntent(tap)
            .setOngoing(true)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setSilent(true)
            .setShowWhen(false)
            .setVisibility(lockMic ? NotificationCompat.VISIBILITY_PUBLIC : NotificationCompat.VISIBILITY_SECRET)
            .build();
    }

    /** Show, change or remove the mic notification to match the settings. */
    @SuppressLint("MissingPermission") // allowed() checks it
    static void refreshTalk(Context c) {
        boolean wanted = Prefs.get(c).getBoolean(Prefs.LOCK_MIC, false) || BubbleService.running;
        if (wanted && allowed(c)) NotificationManagerCompat.from(c).notify(TALK_ID, talk(c));
        else NotificationManagerCompat.from(c).cancel(TALK_ID);
    }

    @SuppressLint("MissingPermission") // allowed() checks it
    static void reminder(Context c, String id, String title, String text) {
        channels(c);
        if (!allowed(c)) return;
        // the text is hidden on a locked phone if the owner chose "hide sensitive content" in Android's settings
        Notification hidden = new NotificationCompat.Builder(c, REMINDERS)
            .setSmallIcon(R.drawable.ic_mic).setContentTitle(title).setContentText(c.getString(R.string.reminder_locked)).build();
        NotificationManagerCompat.from(c).notify(id, 3, new NotificationCompat.Builder(c, REMINDERS)
            .setSmallIcon(R.drawable.ic_mic)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(hidden)
            .setContentIntent(open(c, MainActivity.class, 2))
            .setAutoCancel(true)
            .build());
    }
}
