package io.github.whysush.zubaani;

import android.annotation.SuppressLint;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.PixelFormat;
import android.os.Build;
import android.os.IBinder;
import android.provider.Settings;
import android.util.Log;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.ViewConfiguration;
import android.view.WindowManager;
import android.widget.ImageView;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;

/** The floating microphone above other apps. Tap to speak, drag to move. */
public class BubbleService extends Service {
    static boolean running;
    private WindowManager wm;
    private ImageView bubble;

    static void start(Context c) {
        if (!Settings.canDrawOverlays(c)) return;
        try {
            ContextCompat.startForegroundService(c, new Intent(c, BubbleService.class));
        } catch (RuntimeException e) {
            Log.w("Zubaani", "bubble could not start", e); // not allowed right now; the app starts it when opened
        }
    }

    static void stop(Context c) {
        c.stopService(new Intent(c, BubbleService.class));
    }

    @Override
    public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        running = true;
        ServiceCompat.startForeground(this, Notifications.TALK_ID, Notifications.talk(this),
            Build.VERSION.SDK_INT >= 34 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE : 0);
        if (!Settings.canDrawOverlays(this)) { stopSelf(); return START_NOT_STICKY; }
        if (bubble == null) show();
        return START_STICKY;
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    @SuppressLint("ClickableViewAccessibility") // performClick() is called for taps
    private void show() {
        wm = getSystemService(WindowManager.class);
        bubble = new ImageView(this);
        bubble.setImageResource(R.drawable.ic_mic);
        bubble.setBackgroundResource(R.drawable.bubble);
        bubble.setPadding(dp(16), dp(16), dp(16), dp(16));
        bubble.setContentDescription(getString(R.string.bubble_label));
        bubble.setOnClickListener(v ->
            startActivity(new Intent(this, BubbleActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)));

        int type = Build.VERSION.SDK_INT >= 26 ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : legacyType();
        WindowManager.LayoutParams lp = new WindowManager.LayoutParams(dp(64), dp(64), type,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE, PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.TOP | Gravity.END;
        lp.x = dp(8);
        lp.y = dp(320);

        int slop = ViewConfiguration.get(this).getScaledTouchSlop();
        float[] down = new float[2];
        int[] from = new int[2];
        boolean[] moved = new boolean[1];
        bubble.setOnTouchListener((v, e) -> {
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    down[0] = e.getRawX(); down[1] = e.getRawY();
                    from[0] = lp.x; from[1] = lp.y;
                    moved[0] = false;
                    return true;
                case MotionEvent.ACTION_MOVE:
                    float dx = e.getRawX() - down[0], dy = e.getRawY() - down[1];
                    if (Math.abs(dx) > slop || Math.abs(dy) > slop) moved[0] = true;
                    if (moved[0]) {
                        lp.x = Math.max(0, from[0] - Math.round(dx)); // measured from the right edge
                        lp.y = Math.max(0, from[1] + Math.round(dy));
                        wm.updateViewLayout(v, lp);
                    }
                    return true;
                case MotionEvent.ACTION_UP:
                    if (!moved[0]) v.performClick();
                    return true;
                default:
                    return false;
            }
        });
        wm.addView(bubble, lp);
    }

    @SuppressWarnings("deprecation")
    private static int legacyType() { return WindowManager.LayoutParams.TYPE_PHONE; }

    @Override
    public void onDestroy() {
        if (bubble != null) wm.removeView(bubble);
        bubble = null;
        running = false;
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        Notifications.refreshTalk(this); // the lock-screen mic may still be on
        super.onDestroy();
    }
}
