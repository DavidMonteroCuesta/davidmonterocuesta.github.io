package com.forge.app;

import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/** Reads the hardware step counter once and stores the delta. */
final class StepsSampler {
    private StepsSampler() {}

    static boolean available(Context context) {
        SensorManager sm = (SensorManager) context.getSystemService(Context.SENSOR_SERVICE);
        return sm != null && sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null;
    }

    /** Blocks up to 5 s. Returns true if a reading was stored. */
    static boolean sample(Context context) {
        SensorManager sm = (SensorManager) context.getSystemService(Context.SENSOR_SERVICE);
        if (sm == null) return false;
        Sensor sensor = sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        if (sensor == null) return false;
        final CountDownLatch latch = new CountDownLatch(1);
        final long[] value = { -1 };
        SensorEventListener listener = new SensorEventListener() {
            @Override public void onSensorChanged(SensorEvent event) {
                value[0] = (long) event.values[0];
                latch.countDown();
            }
            @Override public void onAccuracyChanged(Sensor s, int accuracy) {}
        };
        try {
            if (!sm.registerListener(listener, sensor, SensorManager.SENSOR_DELAY_NORMAL)) return false;
            latch.await(5, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } finally {
            sm.unregisterListener(listener);
        }
        if (value[0] < 0) return false;
        new StepsStore(context).record(value[0]);
        return true;
    }
}
