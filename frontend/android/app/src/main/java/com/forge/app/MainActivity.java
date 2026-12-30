package com.forge.app;

import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import android.view.View;
import androidx.activity.EdgeToEdge;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(StepsPlugin.class);
        registerPlugin(ShellPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // Keep the page below the status bar. The bottom inset and the keyboard are left to
        // Capacitor and to the CSS safe-area rules, which already handle them.
        View root = findViewById(android.R.id.content);
        // Window background: seen behind the bars whether Capacitor pads the window or we pad the content.
        getWindow().setBackgroundDrawable(new ColorDrawable(Color.parseColor("#101211")));
        int bars = WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout();
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
            Insets i = insets.getInsets(bars);
            v.setPadding(i.left, i.top, i.right, 0);
            // Zeroed instead of CONSUMED: the WebView needs updates to recalculate its safe areas.
            return new WindowInsetsCompat.Builder(insets).setInsets(bars, Insets.of(0, 0, 0, i.bottom)).build();
        });
    }

    @Override
    public void onResume() {
        super.onResume();
        StepsService.start(this);
    }
}
