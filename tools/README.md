# Test-browser tools

Scripts that load the unpacked extension into Chrome for Testing and drive it
the way a user would. They exist because regular Google Chrome ignores
`--load-extension`, and because ordinary browser automation cannot open an
extension's own pages.

## Setup

```sh
cd tools
npm install
npx @puppeteer/browsers install chrome@stable --path .chrome
```

Or set `CHROME_FOR_TESTING` to the path of an existing Chrome for Testing
binary.

## Use

```sh
./launch.sh                      # start the browser (port 9333, throwaway profile)
node routecheck.mjs              # walk one full session on the sample article, open the route diagram
node treeshot.mjs                # screenshot the route diagram, including a hover
node libshot.mjs                 # the library and a layered sentence review card
node drive.mjs state             # print what the session page is showing
node drive.mjs opt 2             # press option 2; also: key Enter, click "#go", tiles "a|b|c"
```

Screenshots are written to `/tmp`.

Scripts that call the real API need a key file and never print the key:

```sh
MB_KEY_FILE=/path/to/keyfile node layertest.mjs            # layering on the sample article
MB_KEY_FILE=/path/to/keyfile node realkey.mjs <article url>
```

`keypath.mjs` tests the same path against a mocked API (requests to
`api.anthropic.com` are intercepted in the service worker), so it costs
nothing.

`videoshots.mjs` re-captures the two page backdrops the demo video uses; it
needs `python3 ../scripts/delay_server.py` running.

The pages have a few hooks these scripts rely on: `seed.html?preset=…` fills
the extension's storage with sample data, `study.html?auto=1&stop=N` autoplays
a session and pauses before step N, and `window.__mbAuto()` answers the current
step correctly.
