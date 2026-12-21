package com.afiyet.app;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppBars.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        // Back leaves cook mode first (js/cook.js keeps it in the page history). With nothing to
        // go back to, the app goes to the background instead of closing, so timers are kept.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView w = getBridge().getWebView();
                if (w.canGoBack()) w.goBack();
                else moveTaskToBack(true);
            }
        });
    }
}
