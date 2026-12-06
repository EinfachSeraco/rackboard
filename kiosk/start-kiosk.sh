#!/usr/bin/env bash
# Startet Chromium im Vollbild auf dem Raspberry Pi und zeigt RackBoard.
# Aufruf: ./start-kiosk.sh [URL]   (Standard: http://localhost:8080)

URL="${1:-http://localhost:8080}"
BROWSER="$(command -v chromium || command -v chromium-browser)"

if [ -z "$BROWSER" ]; then
  echo "Chromium nicht gefunden: sudo apt install chromium" >&2
  exit 1
fi

# Warten, bis RackBoard antwortet (z. B. nach dem Booten)
for _ in $(seq 1 60); do
  curl -fs "$URL/healthz" >/dev/null 2>&1 && break
  sleep 2
done

exec "$BROWSER" \
  --kiosk \
  --noerrdialogs \
  --disable-infobars \
  --no-first-run \
  --disable-session-crashed-bubble \
  --disable-features=Translate \
  --overscroll-history-navigation=0 \
  --disable-pinch \
  --touch-events=enabled \
  --autoplay-policy=no-user-gesture-required \
  --check-for-update-interval=31536000 \
  "$URL"
