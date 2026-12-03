# Demo video

A [Remotion](https://remotion.dev) project: the video is React code, one
component per scene in `src/scenes/`, rendered frame by frame.

```sh
npm install
python3 scripts/make_music.py     # writes public/track.wav (numpy only)
npm run render                    # writes out/tour.mp4
npm run studio                    # preview and scrub in the browser
```

Most scenes are live animation and need no assets. Two use screenshots of the
extension running on the sample page (`public/flow-clean.jpg`,
`public/flow-lens.jpg`); `tools/videoshots.mjs` regenerates them and prints
the word position that `src/scenes/Reading.tsx` expects.

The soundtrack is synthesized, and its structure follows the scene boundaries.
If you change a scene's length, update `N_BARS`, `BREAKS` and `FULL_END` at the
top of `scripts/make_music.py`.

Remotion has its own licence terms, which are free for individuals and small
teams; check them before using this in a company.
