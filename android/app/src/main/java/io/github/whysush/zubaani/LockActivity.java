package io.github.whysush.zubaani;

import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;

/** Shown over the lock screen. Always treated as locked, even after unlocking. */
public class LockActivity extends TalkActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        if (Build.VERSION.SDK_INT < 27) overLockScreenBeforeAndroid81(); // newer phones use the manifest
        super.onCreate(savedInstanceState);
    }

    @SuppressWarnings("deprecation")
    private void overLockScreenBeforeAndroid81() {
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
    }
}
