package com.forge.app;

import android.content.Context;
import android.content.SharedPreferences;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Map;

/** Local per-day step totals. The hardware counter is cumulative since boot, so we store deltas. */
final class StepsStore {
    private static final String FILE = "forge_steps";
    private static final String LAST_RAW = "last_raw";
    private static final ZoneId ZONE = ZoneId.of("Europe/Madrid");

    private final SharedPreferences prefs;

    StepsStore(Context context) {
        prefs = context.getApplicationContext().getSharedPreferences(FILE, Context.MODE_PRIVATE);
    }

    static String today() {
        return LocalDate.now(ZONE).toString();
    }

    /** Registers a cumulative counter reading and credits the delta to today. */
    synchronized void record(long raw) {
        long last = prefs.getLong(LAST_RAW, -1);
        long delta;
        if (last < 0) delta = 0;            // first reading: just set the baseline
        else if (raw >= last) delta = raw - last;
        else delta = raw;                   // reboot reset the counter
        SharedPreferences.Editor edit = prefs.edit().putLong(LAST_RAW, raw);
        if (delta > 0) {
            String key = "d_" + today();
            edit.putLong(key, prefs.getLong(key, 0) + delta);
        }
        edit.apply();
    }

    long steps(String date) {
        return prefs.getLong("d_" + date, 0);
    }

    /** Totals for the last {@code days} days, oldest first, as [date, steps] pairs. */
    java.util.List<Object[]> history(int days) {
        java.util.List<Object[]> out = new java.util.ArrayList<>();
        LocalDate now = LocalDate.now(ZONE);
        for (int i = days - 1; i >= 0; i--) {
            String d = now.minusDays(i).toString();
            out.add(new Object[] { d, steps(d) });
        }
        return out;
    }

    boolean hasBaseline() {
        return prefs.getLong(LAST_RAW, -1) >= 0;
    }
}
