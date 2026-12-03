#!/bin/bash
# Sets up the Raspberry Pi as PMC TV's bridge. Run it once, from the folder it came in:
#   bash install.sh 192.168.1.50          (your TV's IP address)
# It installs what the bridge needs, copies PMC TV to ~/pmc-tv, and starts three things that run on their own:
#   pmc-tv-service   serves PMC TV to the TV at http://<this Pi>:7171 and keeps people and PINs
#   pmc-tv-bridge    talks to the TV (volume, inputs, channels, apps, the watchdog, the guide, Coe, the browser)
#   pmc-tv-update    checks for a new PMC TV every night and installs it
set -euo pipefail
TV_IP="${1:-}"
HERE="$(cd "$(dirname "$0")" && pwd)"
APP="$HOME/pmc-tv"
UNITS="$HOME/.config/systemd/user"

echo "Installing what the bridge needs"
sudo apt-get update -qq
sudo apt-get install -y -qq python3-paho-mqtt python3-websockets curl unzip git python3-pip python3-yaml >/dev/null
# the pairing library newer VIDAA TVs need (PIN pairing and renewing the pairing token)
python3 -m pip install --user --break-system-packages -q "git+https://github.com/warrenrees/myhisense-tv@056de73cbee5d5bd2b1596a3ced4050ed93ec494" || echo "Could not install the pairing library now; the nightly update will try again."

if [ "$HERE" != "$APP" ]; then
  echo "Copying PMC TV to $APP"
  rm -rf "$APP.new" && mkdir -p "$APP.new" && cp -r "$HERE"/. "$APP.new"/
  rm -rf "$APP.old"; [ -d "$APP" ] && mv "$APP" "$APP.old"; mv "$APP.new" "$APP"
fi
[ -f "$APP/VERSION" ] && mkdir -p "$HOME/.pmc-tv" && cp "$APP/VERSION" "$HOME/.pmc-tv/version"

mkdir -p "$UNITS"
cat > "$UNITS/pmc-tv-service.service" <<UNIT
[Unit]
Description=PMC TV (serves the OS to the TV)
After=network-online.target
[Service]
ExecStart=/usr/bin/python3 $APP/pmc-tv-service.py
Restart=always
RestartSec=2
[Install]
WantedBy=default.target
UNIT
cat > "$UNITS/pmc-tv-bridge.service" <<UNIT
[Unit]
Description=PMC TV bridge (talks to the TV)
After=network-online.target
[Service]
ExecStart=/usr/bin/python3 $APP/bridge.py
Restart=always
RestartSec=3
[Install]
WantedBy=default.target
UNIT
cat > "$UNITS/pmc-tv-update.service" <<UNIT
[Unit]
Description=PMC TV update
[Service]
Type=oneshot
ExecStart=/bin/bash $APP/pmc-tv-update.sh
UNIT
cat > "$UNITS/pmc-tv-update.timer" <<UNIT
[Unit]
Description=Check for a new PMC TV every night
[Timer]
OnCalendar=*-*-* 04:20
RandomizedDelaySec=20m
Persistent=true
[Install]
WantedBy=timers.target
UNIT

if [ -n "$TV_IP" ]; then python3 "$APP/bridge.py" setup "$TV_IP"; fi
python3 "$APP/bridge.py" keys || echo "Could not get the TV certificate now. Later, run: python3 ~/pmc-tv/bridge.py keys"

sudo loginctl enable-linger "$USER"          # keep running with nobody logged in
systemctl --user daemon-reload
systemctl --user enable --now pmc-tv-service.service pmc-tv-bridge.service pmc-tv-update.timer
systemctl --user restart pmc-tv-service.service pmc-tv-bridge.service

IP=$(hostname -I | awk '{print $1}')
echo
echo "Checking the link to the TV (switch the TV fully on first). This can take a minute."
python3 "$APP/bridge.py" doctor || true
echo
echo "PMC TV is running. On the TV, PMC TV's address is:  http://$IP:7171/"
echo
echo "Next, link the TV (once):"
echo "  1. Switch the TV fully on."
echo "  2. On the Pi run:  python3 ~/pmc-tv/bridge.py pair"
echo "  3. Type the 4-digit code the TV shows, then press Enter."
echo "  4. Check it with:  python3 ~/pmc-tv/bridge.py test"
echo "  Then add yourself:  python3 ~/pmc-tv/pmc-tv-service.py add \"Your name\" \"#337957\""
