#!/bin/sh
# Installs the APK in the running emulator and collects evidence in ./smoke
set -eu
apk="$1"; app=com.forge.app; mkdir -p smoke
adb root; adb wait-for-device
adb install "$apk"
adb logcat -c
adb shell dumpsys sensorservice | grep -i "step" > smoke/sensors.txt || echo "sin sensor de pasos" > smoke/sensors.txt
adb shell am start -W -n $app/.MainActivity
sleep 20
adb exec-out screencap -p > smoke/1-first-launch.png
adb shell input keyevent BACK
adb shell pm grant $app android.permission.ACTIVITY_RECOGNITION
adb shell pm grant $app android.permission.POST_NOTIFICATIONS
adb shell am force-stop $app
adb shell am start -W -n $app/.MainActivity
sleep 12
adb exec-out screencap -p > smoke/2-granted.png
# With the app in the background: the service must reach startForeground without being rejected.
adb shell input keyevent HOME
adb shell am start-foreground-service -n $app/.StepsService
sleep 4
adb shell dumpsys activity services $app > smoke/services.txt
adb shell am broadcast -a android.intent.action.BOOT_COMPLETED -n $app/.StepsBootReceiver
sleep 4
adb shell dumpsys activity services $app > smoke/services-after-boot.txt
adb logcat -d > smoke/logcat.txt
cat smoke/sensors.txt
grep -E "ForgeSteps|AndroidRuntime" smoke/logcat.txt || true
if grep -q "FATAL EXCEPTION" smoke/logcat.txt && grep -q "Process: $app" smoke/logcat.txt; then echo "La app se ha cerrado"; exit 1; fi
if grep -q "Foreground not allowed" smoke/logcat.txt; then echo "Servicio rechazado"; exit 1; fi
