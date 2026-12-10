package io.github.whysush.zubaani;

import android.annotation.SuppressLint;
import android.app.KeyguardManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;
import androidx.annotation.RequiresApi;

/**
 * Quick Settings tile: "Speak to Zubaani". It opens the see-through talk screen directly (an
 * activity, never a trampoline through a receiver or service). On a locked phone it opens the
 * lock-screen mic only if the owner turned that on; otherwise Android asks to unlock first.
 */
@RequiresApi(24)
public class MicTile extends TileService {
    @Override
    public void onStartListening() {
        Tile t = getQsTile();
        if (t == null) return;
        t.setState(Tile.STATE_INACTIVE);
        t.setLabel(getString(R.string.bubble_label));
        t.updateTile();
    }

    @Override
    public void onClick() {
        KeyguardManager k = getSystemService(KeyguardManager.class);
        boolean locked = k != null && k.isKeyguardLocked();
        boolean lockMic = Prefs.get(this).getBoolean(Prefs.LOCK_MIC, false);
        if (locked && !lockMic) { unlockAndRun(() -> open(BubbleActivity.class)); return; }
        open(locked ? LockActivity.class : BubbleActivity.class);
    }

    @SuppressLint("StartActivityAndCollapseDeprecated")
    @SuppressWarnings("deprecation")
    private void open(Class<?> activity) {
        Intent i = new Intent(this, activity).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (Build.VERSION.SDK_INT >= 34) {
            startActivityAndCollapse(PendingIntent.getActivity(this, 5, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        } else {
            startActivityAndCollapse(i);
        }
    }
}
