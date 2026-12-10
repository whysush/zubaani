package io.github.whysush.zubaani;

import android.graphics.Color;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

/** A see-through screen with only the assistant (see TalkOnly in App.tsx). */
abstract class TalkActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ZubaaniPlugin.class);
        super.onCreate(savedInstanceState);
        Insets.apply(this, false);
        bridge.getWebView().setBackgroundColor(Color.TRANSPARENT);
    }
}
