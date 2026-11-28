#!/bin/sh
# Starts PMC TV full screen. The Pi runs nothing else, so the browser gets the whole machine:
# GPU on for the shader, sound allowed without a click, no cursor, no pop-ups, no update nags.
until curl -s -o /dev/null http://127.0.0.1:7171/; do sleep 0.2; done   # wait for the PMC TV service

exec chromium \
  --kiosk --app=http://127.0.0.1:7171/ \
  --autoplay-policy=no-user-gesture-required \
  --ignore-gpu-blocklist --enable-gpu-rasterization --enable-zero-copy \
  --noerrdialogs --disable-infobars --disable-session-crashed-bubble \
  --disable-features=Translate,MediaRouter \
  --disable-pinch --overscroll-history-navigation=0 \
  --check-for-update-interval=31536000 \
  --no-first-run --password-store=basic \
  --user-data-dir="$HOME/.pmc-tv/browser"
