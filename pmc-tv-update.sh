#!/bin/bash
# Updates PMC TV on the Pi to the newest release from GitHub, if there is one.
# Run it nightly (systemd timer). Swaps the new files in all at once, so a power cut can't leave half an update.
set -euo pipefail

REPO="PhoenixCoe/pmc-tv"
APP="$HOME/pmc-tv"
STATE="$HOME/.pmc-tv"
mkdir -p "$STATE"

# the pairing library newer VIDAA TVs need; installed once, if it is missing
python3 -c "import pyvidaa" 2>/dev/null || python3 -m pip install --user --break-system-packages -q "git+https://github.com/warrenrees/myhisense-tv@056de73cbee5d5bd2b1596a3ced4050ed93ec494" || echo "Could not install the pairing library. Run: sudo apt install -y git python3-pip python3-yaml  then run this update again."

latest=$(curl -fsSL "https://api.github.com/repos/$REPO/releases/latest")
tag=$(printf '%s' "$latest" | python3 -c 'import json,sys; print(json.load(sys.stdin)["tag_name"])')
url=$(printf '%s' "$latest" | python3 -c 'import json,sys; print(next(a["browser_download_url"] for a in json.load(sys.stdin)["assets"] if a["name"]=="pmc-tv.zip"))')

if [ -f "$STATE/version" ] && [ "$(cat "$STATE/version")" = "$tag" ]; then
  echo "PMC TV is up to date ($tag)"
  exit 0
fi

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
curl -fsSL "$url" -o "$tmp/pmc-tv.zip"
unzip -q "$tmp/pmc-tv.zip" -d "$tmp/new"
python3 -m py_compile "$tmp/new/pmc-tv-service.py" "$tmp/new/bridge.py"          # never install a broken service

rm -rf "$APP.old"
[ -d "$APP" ] && mv "$APP" "$APP.old"
mv "$tmp/new" "$APP"
chmod +x "$APP"/*.sh "$APP"/pmc-tv-service.py
echo "$tag" > "$STATE/version"
echo "Updated PMC TV to $tag"

systemctl --user restart pmc-tv-service.service 2>/dev/null || true
systemctl --user restart pmc-tv-bridge.service 2>/dev/null || true
