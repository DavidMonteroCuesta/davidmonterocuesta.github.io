package com.forge.app;

/** Pure accounting for the cumulative hardware counter, which restarts from zero on every boot. */
final class StepsMath {
    private StepsMath() {}

    /** Steps to credit for a reading. {@code lastRaw < 0} means there is no baseline yet. */
    static long delta(long lastRaw, int lastBoot, long raw, int boot) {
        if (lastRaw < 0) return 0;
        if (boot != lastBoot) return raw;
        // Batched events can arrive after a fresher reading: a lower value in the same boot is stale.
        return Math.max(0, raw - lastRaw);
    }

    static boolean stale(long lastRaw, int lastBoot, long raw, int boot) {
        return lastRaw >= 0 && boot == lastBoot && raw < lastRaw;
    }
}
