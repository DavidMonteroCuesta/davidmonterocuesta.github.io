package com.forge.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.provider.Settings;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;

/** Local per-day step totals, fed with readings of the cumulative hardware counter. */
final class StepsStore {
    private static final String FILE = "forge_steps";
    private static final String LAST_RAW = "last_raw";
    private static final String LAST_BOOT = "last_boot";
    private static final String RESTORED = "restored";
    private static final ZoneId ZONE = ZoneId.of("Europe/Madrid");
    // The service, the worker and the plugin use different instances: lock on the class.
    private static final Object LOCK = new Object();

    private final SharedPreferences prefs;
    private final int boot;

    StepsStore(Context context) {
        prefs = context.getApplicationContext().getSharedPreferences(FILE, Context.MODE_PRIVATE);
        boot = Settings.Global.getInt(context.getContentResolver(), Settings.Global.BOOT_COUNT, 0);
    }

    static String today() {
        return LocalDate.now(ZONE).toString();
    }

    /** Registers a cumulative counter reading and credits the new steps to today. */
    void record(long raw) {
        synchronized (LOCK) {
            long last = prefs.getLong(LAST_RAW, -1);
            int lastBoot = prefs.getInt(LAST_BOOT, boot);
            if (StepsMath.stale(last, lastBoot, raw, boot)) return;
            long delta = StepsMath.delta(last, lastBoot, raw, boot);
            SharedPreferences.Editor edit = prefs.edit().putLong(LAST_RAW, raw).putInt(LAST_BOOT, boot);
            if (delta > 0) add(edit, today(), delta);
            edit.apply();
        }
    }

    /** Adds the account's totals once per install, so reinstalling does not restart the count. */
    void restore(List<Object[]> days) {
        synchronized (LOCK) {
            if (restored()) return;
            SharedPreferences.Editor edit = prefs.edit().putBoolean(RESTORED, true);
            for (Object[] day : days) add(edit, (String) day[0], (Long) day[1]);
            edit.apply();
        }
    }

    boolean restored() {
        return prefs.getBoolean(RESTORED, false);
    }

    private void add(SharedPreferences.Editor edit, String date, long steps) {
        edit.putLong("d_" + date, steps(date) + steps);
    }

    long steps(String date) {
        return prefs.getLong("d_" + date, 0);
    }

    /** Totals for the last {@code days} days, oldest first, as [date, steps] pairs. */
    List<Object[]> history(int days) {
        List<Object[]> out = new ArrayList<>();
        LocalDate now = LocalDate.now(ZONE);
        for (int i = days - 1; i >= 0; i--) {
            String d = now.minusDays(i).toString();
            out.add(new Object[] { d, steps(d) });
        }
        return out;
    }
}
