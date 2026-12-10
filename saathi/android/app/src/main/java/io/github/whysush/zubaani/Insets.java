package io.github.whysush.zubaani;

import android.app.Activity;
import android.graphics.Color;
import android.view.View;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

/** Android 15 draws apps behind the status bar, navigation bar and keyboard: keep clear of them. */
final class Insets {
    private Insets() {}

    static void apply(Activity a) {
        View content = a.findViewById(android.R.id.content);
        // the app is black on white: the strips behind the status and navigation bars are white
        // too, with dark icons, whatever the phone's dark mode, so there are no grey bars
        a.getWindow().getDecorView().setBackgroundColor(Color.WHITE);
        content.setBackgroundColor(Color.WHITE);
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(a.getWindow(), a.getWindow().getDecorView());
        bars.setAppearanceLightStatusBars(true);
        bars.setAppearanceLightNavigationBars(true);
        ViewCompat.setOnApplyWindowInsetsListener(content, (v, insets) -> {
            androidx.core.graphics.Insets i = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
    }
}
