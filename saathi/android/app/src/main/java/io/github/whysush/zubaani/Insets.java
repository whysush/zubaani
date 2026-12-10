package io.github.whysush.zubaani;

import android.graphics.Color;
import android.os.Build;
import android.view.View;
import android.view.Window;
import android.webkit.WebView;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

/**
 * The app draws right to the edges of the screen, behind the status and navigation bars, so
 * nothing shows as a separate strip (a dimmed screen behind a card is dimmed edge to edge).
 * The page keeps its own content clear of the bars: it is told their sizes as the CSS
 * variables --sat and --sab. Only the keyboard pushes the page up from here.
 */
final class Insets {
    private Insets() {}

    private static float top, bottom;

    static void apply(BridgeActivity a) { apply(a, true); }

    /** see-through screens (lock screen, bubble) keep their transparent window */
    static void apply(BridgeActivity a, boolean opaque) {
        Window w = a.getWindow();
        WindowCompat.setDecorFitsSystemWindows(w, false);
        w.setStatusBarColor(Color.TRANSPARENT);
        w.setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= 29) { w.setNavigationBarContrastEnforced(false); w.setStatusBarContrastEnforced(false); }
        if (opaque) w.getDecorView().setBackgroundColor(Color.WHITE);
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(w, w.getDecorView());
        bars.setAppearanceLightStatusBars(true);     // dark icons on the white page
        bars.setAppearanceLightNavigationBars(true);

        View content = a.findViewById(android.R.id.content);
        if (opaque) content.setBackgroundColor(Color.WHITE);
        float density = a.getResources().getDisplayMetrics().density;
        ViewCompat.setOnApplyWindowInsetsListener(content, (v, insets) -> {
            androidx.core.graphics.Insets sys = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            androidx.core.graphics.Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
            boolean typing = insets.isVisible(WindowInsetsCompat.Type.ime());
            v.setPadding(sys.left, 0, sys.right, typing ? ime.bottom : 0);
            top = sys.top / density;
            bottom = typing ? 0 : sys.bottom / density;
            push(a);
            return WindowInsetsCompat.CONSUMED;
        });
        // a page that loads (or reloads) later is told the sizes again
        a.getBridge().addWebViewListener(new WebViewListener() {
            @Override public void onPageLoaded(WebView webView) { push(a); }
        });
    }

    private static void push(BridgeActivity a) {
        if (a.getBridge() == null || a.getBridge().getWebView() == null) return;
        String js = "document.documentElement.style.setProperty('--sat','" + top + "px');"
            + "document.documentElement.style.setProperty('--sab','" + bottom + "px');";
        a.getBridge().getWebView().post(() -> a.getBridge().getWebView().evaluateJavascript(js, null));
    }
}
