package io.github.whysush.zubaani;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ZubaaniPlugin.class);
        super.onCreate(savedInstanceState);
        Insets.apply(this);
    }
}
