package com.forge.app;

import android.graphics.Color;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Paints the area behind the status bar with the background of the active FORGE theme. */
@CapacitorPlugin(name = "Shell")
public class ShellPlugin extends Plugin {
    @PluginMethod
    public void setBackground(PluginCall call) {
        final int color;
        try {
            color = Color.parseColor(call.getString("color", ""));
        } catch (IllegalArgumentException e) {
            call.reject("Invalid color");
            return;
        }
        getActivity().runOnUiThread(() -> {
            getActivity().findViewById(android.R.id.content).setBackgroundColor(color);
            call.resolve();
        });
    }
}
