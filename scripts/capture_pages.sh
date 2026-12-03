#!/bin/bash
# Headless capture rig: loads the unpacked extension into headless Chrome,
# seeds demo data, and screenshots every product surface into captures/.
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# Branded Chrome ignores --load-extension; Chrome for Testing honors it.
# Install one with:  npx @puppeteer/browsers install chrome@stable --path tools/.chrome
# or point CHROME_FOR_TESTING at an existing binary.
CHROME="${CHROME_FOR_TESTING:-$(ls -d "$ROOT"/tools/.chrome/chrome/*/chrome-*/*.app/Contents/MacOS/* 2>/dev/null | head -1)}"
if [ -z "$CHROME" ] || [ ! -x "$CHROME" ]; then
  echo "Chrome for Testing not found. See the comment at the top of this script." >&2
  exit 1
fi
PROFILE="/tmp/mb-capture-profile"
# An unpacked extension's id is derived from its absolute path.
EXT_ID="$(python3 -c "import hashlib,sys;h=hashlib.sha256(sys.argv[1].encode()).hexdigest()[:32];print(''.join(chr(97+int(c,16)) for c in h))" "$ROOT")"
OUT="$ROOT/captures"
mkdir -p "$OUT"
rm -rf "$PROFILE"

shot () { # url, outfile, WxH, virtual-time-ms (0 = real time, used with the
        # delay server: virtual time starves content-script async work)
  local VT=""
  [ "$4" != "0" ] && VT="--virtual-time-budget=$4"
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars \
    --user-data-dir="$PROFILE" --load-extension="$ROOT" \
    --window-size="$3" $VT \
    --screenshot="$OUT/$2" "$1" 2>/dev/null
  echo "shot $2"
}

# local server (with a stalling /delay endpoint that holds the load event so
# content-script glosses finish before the screenshot) for the sample page
python3 "$ROOT/scripts/delay_server.py" >/dev/null 2>&1 &
SRV=$!
trap "kill $SRV 2>/dev/null" EXIT
sleep 0.5

# ---- seed + extension surfaces ----
shot "chrome-extension://$EXT_ID/seed.html?preset=full" seed.png 600,220 0
shot "chrome-extension://$EXT_ID/popup.html"    p1-popup.png    340,640  4000
shot "chrome-extension://$EXT_ID/review.html"   p2-review.png   1000,680 5000
shot "chrome-extension://$EXT_ID/stats.html"    p3-stats.png    1100,760 6000
shot "chrome-extension://$EXT_ID/grammar.html"  p4-grammar.png  1000,760 5000
shot "chrome-extension://$EXT_ID/analysis.html?still=1" p5-analyzer.png 900,820  0
shot "chrome-extension://$EXT_ID/talk.html"     p6-talk.png     1000,680 5000
shot "chrome-extension://$EXT_ID/options.html"  p7-options.png  860,1060 4000
shot "chrome-extension://$EXT_ID/newtab.html"   p8-newtab.png   1150,720 5000

# ---- in-page modes on the sample article (content scripts) ----
shot "http://localhost:8124/demo-page.html" m1-known.png 1000,620 0
shot "chrome-extension://$EXT_ID/seed.html?preset=gloss" seed.png 600,220 0
shot "http://localhost:8124/demo-page.html" m2-gloss.png 1000,620 0
shot "chrome-extension://$EXT_ID/seed.html?preset=zebra" seed.png 600,220 0
shot "http://localhost:8124/demo-page.html" m3-zebra.png 1000,620 0

# ---- Routes: autoplay to a step, then screenshot (real time) ----
# (interactive session screenshots come from tools/routecheck.mjs)
shot "chrome-extension://$EXT_ID/seed.html?preset=study" seed.png 600,220 0
shot "chrome-extension://$EXT_ID/study.html?auto=1&stop=0"  s1-destination.png 900,900 0
shot "chrome-extension://$EXT_ID/study.html?auto=1&stop=1"  s2-piece.png       900,640 0
shot "chrome-extension://$EXT_ID/study.html?auto=1"         s3-session.png     900,900 0

# ---- the map, with three seeded destinations ----
shot "chrome-extension://$EXT_ID/seed.html?preset=map" seed.png 600,220 0
shot "chrome-extension://$EXT_ID/map.html?still=1" s4-map.png 1280,720 0

rm -f "$OUT/seed.png"
echo done
