package com.forge.app;

import android.Manifest;
import android.content.Context;
import android.os.Build;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(
    name = "Steps",
    permissions = { @Permission(alias = "activity", strings = { Manifest.permission.ACTIVITY_RECOGNITION }) }
)
public class StepsPlugin extends Plugin {

    private boolean granted() {
        // Below Android 10 the permission does not exist and is implicitly granted.
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || getPermissionState("activity") == PermissionState.GRANTED;
    }

    private JSObject status() {
        Context c = getContext();
        JSObject o = new JSObject();
        o.put("available", StepsSampler.available(c));
        o.put("granted", granted());
        return o;
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        call.resolve(status());
    }

    /** Asks for the permission if needed, then schedules background sampling and takes a first reading. */
    @PluginMethod
    public void start(PluginCall call) {
        if (!StepsSampler.available(getContext())) {
            call.resolve(status());
            return;
        }
        if (!granted()) {
            requestPermissionForAlias("activity", call, "afterPermission");
            return;
        }
        begin(call);
    }

    @PermissionCallback
    private void afterPermission(PluginCall call) {
        if (granted()) begin(call);
        else call.resolve(status());
    }

    private void begin(PluginCall call) {
        StepsWorker.schedule(getContext());
        new Thread(() -> {
            StepsSampler.sample(getContext());
            call.resolve(status());
        }).start();
    }

    @PluginMethod
    public void getSteps(PluginCall call) {
        int days = Math.max(1, Math.min(60, call.getInt("days", 7)));
        Context c = getContext();
        new Thread(() -> {
            if (granted()) StepsSampler.sample(c);
            StepsStore store = new StepsStore(c);
            JSArray arr = new JSArray();
            for (Object[] row : store.history(days)) {
                JSObject o = new JSObject();
                o.put("date", (String) row[0]);
                o.put("steps", (Long) row[1]);
                arr.put(o);
            }
            JSObject res = new JSObject();
            res.put("days", arr);
            res.put("tracking", store.hasBaseline());
            call.resolve(res);
        }).start();
    }
}
