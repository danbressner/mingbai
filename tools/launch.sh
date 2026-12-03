#!/bin/bash
# Starts the test browser (Chrome for Testing + this unpacked extension) with
# remote debugging on port 9333 and a throwaway profile.
#
# Install Chrome for Testing once with:
#   npx @puppeteer/browsers install chrome@stable --path tools/.chrome
# or set CHROME_FOR_TESTING to an existing binary. (Regular Google Chrome
# ignores --load-extension, which is why a separate build is needed.)
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CHROME="${CHROME_FOR_TESTING:-$(ls -d "$ROOT"/tools/.chrome/chrome/*/chrome-*/*.app/Contents/MacOS/* 2>/dev/null | head -1)}"
if [ -z "$CHROME" ] || [ ! -x "$CHROME" ]; then
  echo "Chrome for Testing not found. See the comment at the top of this script." >&2
  exit 1
fi
pkill -f "mb-test-profile" 2>/dev/null; sleep 1
rm -rf /tmp/mb-test-profile
"$CHROME" --headless=new --disable-gpu --user-data-dir=/tmp/mb-test-profile --load-extension="$ROOT" \
  --remote-debugging-port=9333 --window-size=1280,860 about:blank >/dev/null 2>&1 &
sleep 3
