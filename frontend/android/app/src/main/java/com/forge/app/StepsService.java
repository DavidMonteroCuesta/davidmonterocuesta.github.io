package com.forge.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.IBinder;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;
import java.text.NumberFormat;
import java.util.Locale;

/** Keeps the step sensor active with the app closed. Android requires the ongoing notification. */
public class StepsService extends Service implements SensorEventListener {
    private static final String TAG = "ForgeSteps";
    private static final String CHANNEL = "steps";
    private static final int ID = 41;
    private static final int BATCH_US = 10_000_000;

    private SensorManager sensors;
    private boolean registered;

    static boolean permitted(Context c) {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
            || ContextCompat.checkSelfPermission(c, Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED;
    }

    /** Starts counting if the user granted the permission. Safe to call repeatedly. */
    static void start(Context c) {
        if (!permitted(c) || !StepsSampler.available(c)) return;
        StepsWorker.schedule(c);
        try {
            ContextCompat.startForegroundService(c, new Intent(c, StepsService.class));
        } catch (IllegalStateException e) {
            // Android forbids some starts from the background; the next worker run or app launch retries.
            Log.w(TAG, "Start not allowed now", e);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        try {
            ServiceCompat.startForeground(this, ID, notification(),
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE ? ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH : 0);
        } catch (IllegalStateException | SecurityException e) {
            Log.w(TAG, "Foreground not allowed", e);
            stopSelf();
            return START_NOT_STICKY;
        }
        if (!registered) {
            sensors = (SensorManager) getSystemService(SENSOR_SERVICE);
            Sensor counter = sensors == null ? null : sensors.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
            registered = counter != null && sensors.registerListener(this, counter, SensorManager.SENSOR_DELAY_NORMAL, BATCH_US);
        }
        if (!registered) {
            Log.w(TAG, "No step sensor");
            stopSelf();
            return START_NOT_STICKY;
        }
        return START_STICKY;
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        new StepsStore(this).record((long) event.values[0]);
        getSystemService(NotificationManager.class).notify(ID, notification());
    }

    @Override public void onAccuracyChanged(Sensor sensor, int accuracy) {}

    @Override
    public void onDestroy() {
        if (sensors != null) sensors.unregisterListener(this);
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    private Notification notification() {
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Contador de pasos", NotificationManager.IMPORTANCE_LOW);
        channel.setShowBadge(false);
        getSystemService(NotificationManager.class).createNotificationChannel(channel);
        String steps = NumberFormat.getIntegerInstance(new Locale("es", "ES")).format(new StepsStore(this).steps(StepsStore.today()));
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class),
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_steps)
            .setContentTitle(steps + " pasos hoy")
            .setContentIntent(open)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .build();
    }
}
