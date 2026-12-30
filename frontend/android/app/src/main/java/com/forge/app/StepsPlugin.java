package com.forge.app;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONException;
import org.json.JSONObject;

@CapacitorPlugin(
    name = "Steps",
    permissions = {
        @Permission(alias = "activity", strings = { Manifest.permission.ACTIVITY_RECOGNITION }),
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
    }
)
public class StepsPlugin extends Plugin {

    private JSObject status() {
        Context c = getContext();
        PowerManager power = c.getSystemService(PowerManager.class);
        JSObject o = new JSObject();
        o.put("available", StepsSampler.available(c));
        o.put("granted", StepsService.permitted(c));
        o.put("batteryExempt", power.isIgnoringBatteryOptimizations(c.getPackageName()));
        o.put("xiaomi", "xiaomi".equalsIgnoreCase(Build.MANUFACTURER));
        o.put("restored", new StepsStore(c).restored());
        return o;
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        call.resolve(status());
    }

    /** Asks for the permissions if needed and starts counting. */
    @PluginMethod
    public void start(PluginCall call) {
        if (!StepsSampler.available(getContext()) || StepsService.permitted(getContext())) {
            begin(call);
            return;
        }
        String[] aliases = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            ? new String[] { "activity", "notifications" }
            : new String[] { "activity" };
        requestPermissionForAliases(aliases, call, "afterPermission");
    }

    @PermissionCallback
    private void afterPermission(PluginCall call) {
        begin(call);
    }

    private void begin(PluginCall call) {
        StepsService.start(getContext());
        call.resolve(status());
    }

    @PluginMethod
    public void getSteps(PluginCall call) {
        int days = Math.max(1, Math.min(60, call.getInt("days", 7)));
        Context c = getContext();
        new Thread(() -> {
            if (StepsService.permitted(c)) StepsSampler.sample(c);
            JSArray arr = new JSArray();
            for (Object[] row : new StepsStore(c).history(days)) {
                JSObject o = new JSObject();
                o.put("date", (String) row[0]);
                o.put("steps", (Long) row[1]);
                arr.put(o);
            }
            JSObject res = new JSObject();
            res.put("days", arr);
            call.resolve(res);
        }).start();
    }

    @PluginMethod
    public void restore(PluginCall call) {
        List<Object[]> days = new ArrayList<>();
        try {
            for (Object item : call.getArray("days", new JSArray()).toList()) {
                JSONObject day = (JSONObject) item;
                days.add(new Object[] { day.getString("date"), Math.max(0L, day.getLong("steps")) });
            }
        } catch (JSONException | ClassCastException e) {
            call.reject("Invalid days");
            return;
        }
        new StepsStore(getContext()).restore(days);
        call.resolve();
    }

    /** Opens the system screen named by {@code target}: battery, autostart or app. */
    @PluginMethod
    public void openSettings(PluginCall call) {
        String target = call.getString("target", "app");
        Uri self = Uri.parse("package:" + getContext().getPackageName());
        Intent details = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, self);
        Intent intent = details;
        if ("battery".equals(target)) intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, self);
        if ("autostart".equals(target)) intent = new Intent().setComponent(new ComponentName(
            "com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"));
        try {
            getActivity().startActivity(intent);
        } catch (ActivityNotFoundException | SecurityException e) {
            getActivity().startActivity(details);
        }
        call.resolve();
    }
}
