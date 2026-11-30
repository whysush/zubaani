package io.github.whysush.zubaani;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        String a = i.getAction();
        boolean started = Intent.ACTION_BOOT_COMPLETED.equals(a) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a);
        if (!started && !Intent.ACTION_TIME_CHANGED.equals(a) && !Intent.ACTION_TIMEZONE_CHANGED.equals(a)) return;
        Reminders.schedule(c);
        if (!started) return;
        Notifications.refreshTalk(c);
        if (Prefs.get(c).getBoolean(Prefs.BUBBLE, false)) BubbleService.start(c);
    }
}
