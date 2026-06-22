#!/usr/bin/env bash
# Захват лога краша приложения (не весь logcat — там шум Bluetooth/системы).
# Запуск: ./scripts/capture-android-crash.sh
# Затем откройте приложение и воспроизведите краш, Ctrl+C.
#
# Пакет из app.json — при смене имени обновите APP_ID.
set -euo pipefail
APP_ID="${APP_ID:-com.anonymous.investt}"

echo "Устройства:"
adb devices
echo ""
echo "Ищем PID процесса $APP_ID ..."
PID="$(adb shell pidof -s "$APP_ID" 2>/dev/null || true)"
if [[ -z "${PID:-}" ]]; then
  echo "Приложение не запущено. Сначала откройте приложение на телефоне, затем снова запустите этот скрипт."
  echo ""
  echo "Альтернатива без PID (все React Native + ошибки процесса после краша):"
  exec adb logcat -v time "*:S" "ReactNative:V" "ReactNativeJS:V" "AndroidRuntime:E" "libc:E" "DEBUG:E" "$APP_ID:D"
fi

echo "PID=$PID — только этот процесс + системные FATAL (Ctrl+C для выхода)"
echo "---"
exec adb logcat -v time --pid="$PID" "*:S" "AndroidRuntime:E" "libc:E" "DEBUG:E"
