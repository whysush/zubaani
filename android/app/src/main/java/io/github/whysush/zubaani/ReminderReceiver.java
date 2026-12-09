package io.github.whysush.zubaani;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        if (i.getData() != null) Reminders.fire(c, i.getData().getSchemeSpecificPart());
    }
}
