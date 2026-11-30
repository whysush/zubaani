package io.github.whysush.zubaani;

/** Opened from the floating bubble. Not allowed over the lock screen. */
public class BubbleActivity extends TalkActivity {
    @Override
    public void onStop() {
        super.onStop();
        // gone from view (screen off, other app): start fresh next time
        if (!isChangingConfigurations()) finish();
    }
}
