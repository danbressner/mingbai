import React from "react";
import {
  AbsoluteFill,
  Easing,
  interpolate,
  random,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { C, F, Ink, Kicker, Rise, useFadeOut } from "../lib";

const CARD: React.CSSProperties = {
  background: "#1c1d21",
  border: "1px solid #2c2d32",
  borderRadius: 24,
  boxShadow: "0 50px 120px -30px rgba(0,0,0,0.85)",
  textAlign: "center",
};

const clamp = { extrapolateLeft: "clamp" as const, extrapolateRight: "clamp" as const };

const Head: React.FC<{ kicker: string; children: React.ReactNode; color?: string }> = ({
  kicker,
  children,
  color = C.amber,
}) => (
  <Rise from={0} style={{ marginTop: 62, textAlign: "center" }}>
    <Kicker color={color}>{kicker}</Kicker>
    <div style={{ fontFamily: F.display, fontSize: 56, color: C.bone, marginTop: 18 }}>{children}</div>
  </Rise>
);

/* ── 1. Press the button, get the breakdown ─────────────── */

export const STUDY_INTRO_DUR = 200;

const TILES: Array<[number, string]> = [
  [22, "pieces to learn"],
  [2, "sessions away"],
  [2, "of 12 lines readable"],
];
const FOG_LINES: Array<[string, boolean]> = [
  ["重庆是一座建在山上的城市，两条大江在这里汇合。", false],
  ["虽然夏天非常热，但是街上的人还是很多。", true],
  ["很多游客喜欢坐船看夜景，因为从江上看城市特别漂亮。", false],
];

export const StudyIntro: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const fade = useFadeOut(STUDY_INTRO_DUR);
  const btn = spring({ frame: frame - 12, fps, config: { damping: 13 } });
  const press = interpolate(frame, [44, 50, 58], [1, 0.9, 1], clamp);
  const btnOut = interpolate(frame, [58, 70], [1, 0], clamp);
  const card = spring({ frame: frame - 66, fps, config: { damping: 16 } });
  return (
    <Ink glow="amber">
      <AbsoluteFill style={{ opacity: fade, alignItems: "center" }}>
        <Head kicker="01 · Routes">
          Pick an article. <span style={{ fontStyle: "italic", color: C.amber }}>Travel</span> to it.
        </Head>
        {/* the popup button */}
        <div
          style={{
            position: "absolute",
            top: 470,
            opacity: btn * btnOut,
            transform: `scale(${(0.8 + 0.2 * btn) * press})`,
            background: "#f0c674",
            color: "#15161a",
            fontFamily: F.sans,
            fontWeight: 700,
            fontSize: 40,
            padding: "26px 64px",
            borderRadius: 20,
            boxShadow: "0 30px 80px -20px rgba(240,198,116,0.55)",
          }}
        >
          🎮 Study this page
        </div>
        {/* the breakdown card */}
        <div
          style={{
            ...CARD,
            marginTop: 44,
            width: 1120,
            padding: "40px 60px 38px",
            opacity: card,
            transform: `translateY(${(1 - card) * 70}px) scale(${0.94 + 0.06 * card})`,
          }}
        >
          <div style={{ fontFamily: F.sans, fontSize: 17, letterSpacing: "0.3em", color: "#f0c674" }}>DESTINATION</div>
          <div style={{ fontFamily: F.han, fontSize: 40, fontWeight: 600, color: "#e8e8ea", marginTop: 14 }}>
            重庆的夜晚
          </div>
          <div style={{ fontFamily: F.sans, fontSize: 22, color: "#898781", marginTop: 8 }}>
            You already know about 85% of the words here.
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 18, marginTop: 28 }}>
            {TILES.map(([n, label], i) => {
              const s = spring({ frame: frame - 84 - i * 8, fps, config: { damping: 15 } });
              return (
                <div
                  key={label}
                  style={{
                    background: "#22232a",
                    borderRadius: 18,
                    padding: "18px 10px",
                    opacity: s,
                    transform: `translateY(${(1 - s) * 30}px)`,
                  }}
                >
                  <div style={{ fontFamily: F.sans, fontSize: 56, fontWeight: 600, color: "#e8e8ea" }}>
                    {Math.round(n * interpolate(s, [0, 1], [0, 1]))}
                  </div>
                  <div
                    style={{
                      fontFamily: F.sans,
                      fontSize: 16,
                      letterSpacing: "0.1em",
                      textTransform: "uppercase",
                      color: "#898781",
                    }}
                  >
                    {label}
                  </div>
                </div>
              );
            })}
          </div>
          <div style={{ marginTop: 26, fontFamily: F.han, fontSize: 27, lineHeight: 1.9, textAlign: "left" }}>
            {FOG_LINES.map(([line, clear], i) => (
              <span
                key={i}
                style={{
                  filter: clear ? "none" : "blur(6px)",
                  color: clear ? "#e8e8ea" : "#5d5e66",
                  opacity: interpolate(frame, [104 + i * 8, 118 + i * 8], [0, 1], clamp),
                }}
              >
                {line}
              </span>
            ))}
          </div>
          <div
            style={{
              display: "inline-block",
              marginTop: 26,
              background: "#f0c674",
              color: "#15161a",
              fontFamily: F.sans,
              fontWeight: 700,
              fontSize: 26,
              padding: "18px 44px",
              borderRadius: 16,
              opacity: interpolate(frame, [124, 138], [0, 1], clamp),
              transform: `scale(${1 + 0.035 * Math.sin(Math.max(0, frame - 138) / 7)})`,
            }}
          >
            Start session 1 · 14 pieces
          </div>
        </div>
      </AbsoluteFill>
    </Ink>
  );
};

/* ── 2. Teach the word, then test it ────────────────────── */

export const STUDY_WORDS_DUR = 230;

const OPTIONS = ["river bank", "confluence", "to pass through", "hotpot"];

export const StudyWords: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const fade = useFadeOut(STUDY_WORDS_DUR);
  const cardIn = spring({ frame: frame - 8, fps, config: { damping: 16 } });
  const ch = spring({ frame: frame - 18, fps, config: { damping: 9, mass: 0.6 } });
  const flip = interpolate(frame, [104, 122], [0, 1], { ...clamp, easing: Easing.bezier(0.4, 0, 0.2, 1) });
  const showQuiz = flip > 0.5;
  const rot = showQuiz ? (1 - flip) * -90 : flip * 90;
  const picked = frame >= 172;
  const pick = spring({ frame: frame - 172, fps, config: { damping: 12 } });
  const toast = spring({ frame: frame - 186, fps, config: { damping: 11 } });
  const toastOut = interpolate(frame, [216, 226], [1, 0], clamp);
  return (
    <Ink glow="teal">
      <AbsoluteFill style={{ opacity: fade, alignItems: "center" }}>
        <Head kicker="Teach, then test" color={C.teal}>
          Every word is <span style={{ fontStyle: "italic", color: C.teal }}>met</span> before it is asked
        </Head>
        <div
          style={{
            ...CARD,
            marginTop: 54,
            width: 1060,
            minHeight: 610,
            padding: "46px 60px",
            opacity: cardIn,
            transform: `translateY(${(1 - cardIn) * 60}px) perspective(1600px) rotateY(${rot}deg)`,
          }}
        >
          {!showQuiz ? (
            <>
              <div style={{ fontFamily: F.sans, fontSize: 17, letterSpacing: "0.3em", color: "#f0c674" }}>
                NEW PIECE 1 OF 14
              </div>
              <div
                style={{
                  fontFamily: F.han,
                  fontSize: 170,
                  fontWeight: 600,
                  lineHeight: 1.2,
                  color: C.t1,
                  marginTop: 8,
                  opacity: ch,
                  transform: `translateY(${(1 - ch) * 40}px) scale(${0.7 + 0.3 * ch}) rotate(${(1 - ch) * -8}deg)`,
                }}
              >
                江
              </div>
              <Rise from={30}>
                <div style={{ fontFamily: F.sans, fontSize: 34, color: "#6fc3ff" }}>jiāng</div>
              </Rise>
              <Rise from={38}>
                <div style={{ fontFamily: F.sans, fontSize: 46, color: "#e8e8ea", marginTop: 12 }}>river</div>
              </Rise>
              <Rise from={52}>
                <div
                  style={{
                    marginTop: 30,
                    fontFamily: F.han,
                    fontSize: 34,
                    color: "#b8b9be",
                    background: "#17181c",
                    borderRadius: 16,
                    padding: "18px 26px",
                  }}
                >
                  重庆是一座建在山上的城市，两条大
                  <span style={{ background: "rgba(240,198,116,.22)", color: "#f0c674", borderRadius: 6, padding: "2px 6px" }}>
                    江
                  </span>
                  在这里汇合。
                </div>
              </Rise>
            </>
          ) : (
            <>
              <div style={{ fontFamily: F.sans, fontSize: 17, letterSpacing: "0.3em", color: "#f0c674" }}>
                PICK THE MEANING
              </div>
              <div style={{ fontFamily: F.han, fontSize: 120, fontWeight: 600, lineHeight: 1.25, marginTop: 6 }}>
                <span style={{ color: C.t4 }}>汇</span>
                <span style={{ color: C.t2 }}>合</span>
              </div>
              <div style={{ fontFamily: F.sans, fontSize: 30, color: "#6fc3ff" }}>huì hé</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18, marginTop: 40 }}>
                {OPTIONS.map((o, i) => {
                  const right = i === 1;
                  const on = picked && right;
                  return (
                    <div
                      key={o}
                      style={{
                        position: "relative",
                        overflow: "hidden",
                        fontFamily: F.sans,
                        fontSize: 30,
                        textAlign: "left",
                        color: "#e8e8ea",
                        background: on ? "rgba(126,217,138,.14)" : "#22232a",
                        border: `2.5px solid ${on ? "#7ed98a" : "#34353c"}`,
                        borderRadius: 18,
                        padding: "24px 28px",
                        opacity: picked && !right ? 0.45 : 1,
                        transform: on ? `scale(${1 + 0.04 * Math.sin(Math.min(pick, 1) * Math.PI)})` : undefined,
                      }}
                    >
                      <span style={{ fontFamily: F.mono, fontSize: 18, color: "#6c6d74", marginRight: 16 }}>{i + 1}</span>
                      {o}
                      {on && (
                        <div
                          style={{
                            position: "absolute",
                            left: "50%",
                            top: "50%",
                            width: pick * 900,
                            height: pick * 900,
                            marginLeft: -pick * 450,
                            marginTop: -pick * 450,
                            borderRadius: "50%",
                            background: "rgba(126,217,138,.3)",
                            opacity: 1 - Math.min(1, pick),
                          }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
        <div
          style={{
            position: "absolute",
            top: 958,
            opacity: toast * toastOut,
            transform: `scale(${0.7 + 0.3 * toast})`,
            background: "#f0c674",
            color: "#15161a",
            fontFamily: F.sans,
            fontWeight: 700,
            fontSize: 30,
            padding: "14px 34px",
            borderRadius: 99,
            boxShadow: "0 20px 60px -14px rgba(240,198,116,.7)",
          }}
        >
          🔥 5 in a row
        </div>
      </AbsoluteFill>
    </Ink>
  );
};

/* ── 3. Read it in layers, then rebuild it in layers ────── */

export const STUDY_BUILD_DUR = 290;

const LAYERS: Array<[string, string]> = [
  ["游客看夜景。", "Tourists look at the night view."],
  ["很多游客喜欢坐船看夜景。", "Many tourists like taking a boat to see the night view."],
  ["很多游客喜欢坐船看夜景，因为从江上看城市特别漂亮。", "…because the city is especially beautiful from the river."],
];
const LAYER_AT = [14, 50, 86];
// the rebuild shows layer 2: three pieces already built, three to slot in
const TRAY: Array<{ t: string; at: number | null }> = [
  { t: "很多", at: 156 },
  { t: "游客", at: null },
  { t: "喜欢", at: 186 },
  { t: "坐船", at: 216 },
  { t: "看", at: null },
  { t: "夜景", at: null },
];
const TILE_W = 150;
const GAP = 14;

function markNew(prev: string, cur: string) {
  let j = 0;
  return [...cur].map((ch) => {
    if (j < prev.length && prev[j] === ch) {
      j++;
      return { ch, isNew: false };
    }
    return { ch, isNew: true };
  });
}

export const StudyBuild: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const fade = useFadeOut(STUDY_BUILD_DUR);
  const cardIn = spring({ frame: frame - 8, fps, config: { damping: 16 } });
  const toBuild = interpolate(frame, [122, 138], [0, 1], clamp);
  const k = frame >= LAYER_AT[2] ? 2 : frame >= LAYER_AT[1] ? 1 : 0;
  const prev = k ? LAYERS[k - 1][0] : "";
  const done = frame >= 244;
  const ok = spring({ frame: frame - 244, fps, config: { damping: 12 } });
  const inner = 1160 - 120;
  // how far each tray piece has arrived (built pieces are always there)
  const presence = TRAY.map((x) => (x.at == null ? 1 : spring({ frame: frame - x.at, fps, config: { damping: 15, mass: 0.7 } })));
  const total = presence.reduce((n, p) => n + p, 0);
  const newOnes = TRAY.map((x, i) => ({ ...x, i })).filter((x) => x.at != null);
  return (
    <Ink glow="amber">
      <AbsoluteFill style={{ opacity: fade, alignItems: "center" }}>
        <Head kicker="Layering">
          Read it in layers. <span style={{ fontStyle: "italic", color: C.amber }}>Rebuild</span> it in layers.
        </Head>
        <div
          style={{
            ...CARD,
            position: "relative",
            marginTop: 54,
            width: 1160,
            height: 580,
            opacity: cardIn,
            transform: `translateY(${(1 - cardIn) * 60}px)`,
          }}
        >
          {/* reading: the core, then one layer at a time */}
          <div style={{ position: "absolute", inset: "46px 60px", opacity: 1 - toBuild }}>
            <div style={{ fontFamily: F.sans, fontSize: 17, letterSpacing: "0.3em", color: "#f0c674" }}>
              READ · FROM THE CORE OUT
            </div>
            <div style={{ fontFamily: F.han, fontSize: k === 2 ? 50 : 62, lineHeight: 1.6, color: "#e8e8ea", marginTop: 62, minHeight: 190 }}>
              {(() => {
                let d = 0;
                return markNew(prev, LAYERS[k][0]).map((x, i) => {
                  const s2 = x.isNew && k ? spring({ frame: frame - LAYER_AT[k] - d++ * 1.2, fps, config: { damping: 12 } }) : 1;
                  return (
                    <span
                      key={`${k}-${i}`}
                      style={{
                        display: "inline-block",
                        color: x.isNew && k ? "#f0c674" : "#e8e8ea",
                        opacity: s2,
                        transform: `translateY(${(1 - s2) * 18}px)`,
                      }}
                    >
                      {x.ch}
                    </span>
                  );
                });
              })()}
            </div>
            <div style={{ fontFamily: F.sans, fontSize: 26, fontStyle: "italic", color: "#9a9ba2", marginTop: 14 }}>
              {LAYERS[k][1]}
            </div>
            <div style={{ display: "flex", gap: 12, justifyContent: "center", marginTop: 36 }}>
              {LAYERS.map((_, i) => (
                <div key={i} style={{ width: 13, height: 13, borderRadius: 99, background: i <= k ? "#f0c674" : "#34353c" }} />
              ))}
            </div>
          </div>
          {/* rebuilding: what is built stays, the new pieces slot in */}
          <div style={{ position: "absolute", inset: "46px 60px", opacity: toBuild }}>
            <div style={{ fontFamily: F.sans, fontSize: 17, letterSpacing: "0.3em", color: "#f0c674" }}>
              REBUILD THE LINE · LAYER BY LAYER
            </div>
            <div style={{ fontFamily: F.sans, fontSize: 25, color: "#898781", marginTop: 14 }}>
              Layer 2 of 3: <span style={{ color: "#e8e8ea" }}>Many tourists like taking a boat to see the night view.</span>
            </div>
            <div
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: 138,
                height: 124,
                borderRadius: 20,
                border: `3px ${done ? "solid" : "dashed"} ${done ? "#7ed98a" : "#34353c"}`,
                background: done ? `rgba(126,217,138,${0.08 * ok})` : "transparent",
              }}
            />
            {TRAY.map((x, i) => {
              const before = presence.slice(0, i).reduce((n, p) => n + p, 0);
              const trayX = inner / 2 - (total * (TILE_W + GAP)) / 2 + before * (TILE_W + GAP);
              const p = presence[i];
              const bankIdx = newOnes.findIndex((n) => n.i === i);
              const bankX = inner / 2 - (newOnes.length * (TILE_W + GAP)) / 2 + bankIdx * (TILE_W + GAP);
              const built = x.at == null;
              const held = !built && frame >= (x.at as number) - 16 && p < 0.05;
              const left = built ? trayX : bankX + (trayX - bankX) * p;
              const top = built ? 162 : 356 + (162 - 356) * p - Math.sin(Math.min(1, p) * Math.PI) * 30 - (held ? 10 : 0);
              const appear = built ? 1 : interpolate(frame, [134, 146], [0, 1], clamp);
              return (
                <div
                  key={x.t}
                  style={{
                    position: "absolute",
                    left,
                    top,
                    width: TILE_W,
                    height: 76,
                    lineHeight: "72px",
                    boxSizing: "border-box",
                    fontFamily: F.han,
                    fontSize: 40,
                    color: "#e8e8ea",
                    background: built ? "#1f2a2c" : held ? "rgba(240,198,116,.18)" : "#26272e",
                    border: `2.5px solid ${done ? "#7ed98a" : built ? "rgba(111,179,184,.7)" : "#f0c674"}`,
                    borderRadius: 16,
                    opacity: appear,
                    transform: `scale(${held ? 1.07 : 1})`,
                  }}
                >
                  {x.t}
                </div>
              );
            })}
            <div
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: 452,
                fontFamily: F.sans,
                fontSize: 28,
                color: done ? "#7ed98a" : "#898781",
                fontWeight: done ? 600 : 400,
              }}
            >
              {done ? "✓ Built from the core out." : "What you've built stays put. New words go in the gaps."}
            </div>
          </div>
        </div>
      </AbsoluteFill>
    </Ink>
  );
};

/* ── 4. Level clear, then the article lights up ─────────── */

export const STUDY_RESULT_DUR = 240;

const LINES: Array<[string, boolean]> = [
  ["重庆是一座建在山上的城市，两条大江在这里汇合。", true],
  ["到了晚上，江边的高楼都亮起来，整个城市像一片灯的海洋。", true],
  ["很多游客喜欢坐船看夜景，因为从江上看城市特别漂亮。", false],
  ["虽然夏天非常热，但是街上的人还是很多。", true],
  ["本地人把火锅当作生活的一部分，朋友见面常常去吃火锅。", true],
];
const CONFETTI = ["#f0c674", "#7ed98a", "#6fc3ff", "#e0a271", "#c08ae0", "#ffffff"];

export const StudyResult: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const fade = useFadeOut(STUDY_RESULT_DUR);
  const cardIn = spring({ frame: frame - 6, fps, config: { damping: 16 } });
  const ring = interpolate(frame, [18, 70], [0, 0.83], { ...clamp, easing: Easing.bezier(0.22, 1, 0.36, 1) });
  const swap = interpolate(frame, [104, 122], [0, 1], clamp);
  const r = 104;
  const circ = 2 * Math.PI * r;
  const t = Math.max(0, frame - 30) / fps;
  return (
    <Ink glow="teal">
      <AbsoluteFill style={{ opacity: fade, alignItems: "center" }}>
        <Head kicker="Until the article is yours" color={C.teal}>
          Every line you learn <span style={{ fontStyle: "italic", color: C.teal }}>clears</span>
        </Head>
        <div
          style={{
            ...CARD,
            position: "relative",
            marginTop: 54,
            width: 1160,
            height: 590,
            opacity: cardIn,
            transform: `translateY(${(1 - cardIn) * 60}px)`,
          }}
        >
          {/* level clear */}
          <div style={{ position: "absolute", inset: 0, paddingTop: 50, opacity: 1 - swap }}>
            <div style={{ fontFamily: F.sans, fontSize: 17, letterSpacing: "0.3em", color: "#f0c674" }}>
              SESSION 1 DONE
            </div>
            <div style={{ position: "relative", width: 250, height: 250, margin: "34px auto 0" }}>
              <svg width={250} height={250} style={{ transform: "rotate(-90deg)" }}>
                <defs>
                  <linearGradient id="vrg" x1="0" x2="1">
                    <stop offset="0" stopColor="#2f6fed" />
                    <stop offset="1" stopColor="#7ed98a" />
                  </linearGradient>
                </defs>
                <circle cx={125} cy={125} r={r} fill="none" stroke="#26272c" strokeWidth={17} />
                <circle
                  cx={125}
                  cy={125}
                  r={r}
                  fill="none"
                  stroke="url(#vrg)"
                  strokeWidth={17}
                  strokeLinecap="round"
                  strokeDasharray={circ}
                  strokeDashoffset={circ * (1 - ring)}
                />
              </svg>
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  fontFamily: F.sans,
                  color: "#e8e8ea",
                }}
              >
                <div style={{ fontSize: 62, fontWeight: 600 }}>{Math.round(ring * 100)}%</div>
                <div style={{ fontSize: 16, letterSpacing: "0.14em", color: "#898781" }}>READABLE</div>
              </div>
            </div>
            <div style={{ fontFamily: F.sans, fontSize: 26, color: "#898781", marginTop: 34 }}>
              22 pieces to go → 8 · one session from the whole article
            </div>
          </div>
          {/* the article lighting up */}
          <div style={{ position: "absolute", inset: 0, padding: "46px 64px", opacity: swap, textAlign: "left" }}>
            <div style={{ fontFamily: F.sans, fontSize: 17, letterSpacing: "0.3em", color: "#f0c674", textAlign: "center" }}>
              THE ARTICLE, CLEARING
            </div>
            <div style={{ marginTop: 30, fontFamily: F.han, fontSize: 34, lineHeight: 2.15 }}>
              {LINES.map(([line, clean], i) => {
                const on = interpolate(frame, [130 + i * 13, 142 + i * 13], [0, 1], clamp);
                const col = clean ? "126,217,138" : "240,198,116";
                return (
                  <span
                    key={i}
                    style={{
                      background: `rgba(${col},${0.2 * on * (1 - interpolate(frame, [150 + i * 13, 176 + i * 13], [0, 0.7], clamp))})`,
                      color: on > 0.5 ? "#e8e8ea" : "#5d5e66",
                      filter: `blur(${(1 - on) * 7}px)`,
                      borderRadius: 6,
                      padding: "4px 2px",
                    }}
                  >
                    {line}
                  </span>
                );
              })}
            </div>
            <div
              style={{
                marginTop: 26,
                fontFamily: F.sans,
                fontSize: 24,
                color: "#898781",
                textAlign: "center",
                opacity: interpolate(frame, [196, 208], [0, 1], clamp),
              }}
            >
              What you learn goes into your reviews, and counts on every article after this one.
            </div>
          </div>
        </div>
        {/* confetti on the level clear */}
        {frame >= 30 &&
          frame < 120 &&
          Array.from({ length: 80 }, (_, i) => {
            const vx = (random(`x${i}`) - 0.5) * 1500;
            const vy = -random(`y${i}`) * 1300 - 300;
            const x = 960 + vx * t;
            const y = 520 + vy * t + 950 * t * t;
            const size = 10 + random(`s${i}`) * 12;
            return (
              <div
                key={i}
                style={{
                  position: "absolute",
                  left: x,
                  top: y,
                  width: size,
                  height: size * 1.5,
                  background: CONFETTI[i % CONFETTI.length],
                  transform: `rotate(${random(`r${i}`) * 360 + t * 400 * (random(`v${i}`) - 0.5)}deg)`,
                  opacity: Math.max(0, 1 - t / 2.4),
                }}
              />
            );
          })}
      </AbsoluteFill>
    </Ink>
  );
};

/* ── 5. The route diagram: how you get from here to the article ── */

export const STUDY_MAP_DUR = 220;

type TNode = { id: string; x: number; y: number; w: number; h: number; kind: "block" | "word" | "line" | "end"; zh: string; py?: string; en: string; at: number };

const BW = 250;
const BH = 84;
const NODES: TNode[] = [
  { id: "jiang", x: 150, y: 470, w: BW, h: BH, kind: "block", zh: "江", py: "jiāng", en: "river", at: 56 },
  { id: "la", x: 150, y: 830, w: BW, h: BH, kind: "block", zh: "辣", py: "là", en: "hot, spicy", at: 62 },
  { id: "jiangbian", x: 520, y: 400, w: BW, h: BH, kind: "word", zh: "江边", py: "jiāng biān", en: "river bank", at: 74 },
  { id: "haiyang", x: 520, y: 508, w: BW, h: BH, kind: "word", zh: "海洋", py: "hǎi yáng", en: "ocean", at: 79 },
  { id: "yejing", x: 520, y: 616, w: BW, h: BH, kind: "word", zh: "夜景", py: "yè jǐng", en: "nightscape", at: 84 },
  { id: "huoguo", x: 520, y: 724, w: BW, h: BH, kind: "word", zh: "火锅", py: "huǒ guō", en: "hotpot", at: 89 },
  { id: "weila", x: 520, y: 832, w: BW, h: BH, kind: "word", zh: "微辣", py: "wēi là", en: "mildly spicy", at: 94 },
  { id: "l1", x: 900, y: 410, w: 500, h: BH, kind: "line", zh: "两条大江在这里汇合。", en: "LINE 1", at: 106 },
  { id: "l2", x: 900, y: 530, w: 500, h: BH, kind: "line", zh: "江边的高楼都亮起来，像一片灯的海洋。", en: "LINE 2", at: 112 },
  { id: "l3", x: 900, y: 650, w: 500, h: BH, kind: "line", zh: "很多游客喜欢坐船看夜景。", en: "LINE 3", at: 118 },
  { id: "l6", x: 900, y: 790, w: 500, h: BH, kind: "line", zh: "火锅越辣越受欢迎，最好点微辣。", en: "LINE 6", at: 124 },
  { id: "end", x: 1530, y: 560, w: 250, h: 130, kind: "end", zh: "83%", en: "10 of 12 lines readable", at: 142 },
];
const WIRES: Array<[string, string]> = [
  ["jiang", "jiangbian"], ["la", "weila"], ["jiang", "l1"],
  ["jiangbian", "l2"], ["haiyang", "l2"], ["yejing", "l3"], ["huoguo", "l6"], ["weila", "l6"],
  ["l1", "end"], ["l2", "end"], ["l3", "end"], ["l6", "end"],
];
const HOT = new Set(["jiang", "jiangbian", "l2", "l1"]);
const STOPS: Array<[string, string, string, number]> = [
  ["YOU ARE HERE", "17%", "2 of 12 lines", 17],
  ["SESSION 1", "14 pieces", "then 83% readable", 83],
  ["SESSION 2", "8 pieces", "then 100% readable", 100],
  ["THE ARTICLE", "100%", "all 12 lines", 100],
];
const BORDER = { block: "rgba(139,127,209,.8)", word: "rgba(111,179,184,.65)", line: "#3d4456", end: "rgba(126,217,138,.7)" };

export const StudyMap: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const fade = useFadeOut(STUDY_MAP_DUR);
  const byId = Object.fromEntries(NODES.map((n) => [n.id, n]));
  const lit = interpolate(frame, [166, 178], [0, 1], clamp);
  return (
    <Ink glow="amber">
      <AbsoluteFill style={{ opacity: fade }}>
        <div style={{ position: "absolute", left: 0, right: 0, top: 0, display: "flex", justifyContent: "center" }}>
          <Head kicker="The route">
            See how you get <span style={{ fontStyle: "italic", color: C.amber }}>there</span>
          </Head>
        </div>
        {/* the whole route as stops */}
        <div style={{ position: "absolute", left: 150, top: 232, display: "flex", alignItems: "center" }}>
          {STOPS.map(([label, big, sub, pct], i) => {
            const sIn = spring({ frame: frame - 14 - i * 9, fps, config: { damping: 15 } });
            const selected = i === 1;
            return (
              <React.Fragment key={label}>
                {i > 0 && <div style={{ width: 46, height: 3, background: "#3a4052", opacity: sIn }} />}
                <div
                  style={{
                    width: 250,
                    padding: "14px 18px",
                    borderRadius: 18,
                    background: selected ? "#1d2029" : "#171a21",
                    border: `2.5px solid ${selected ? "#f0c674" : i === 0 ? "rgba(111,179,184,.6)" : i === 3 ? "rgba(126,217,138,.6)" : "#262a35"}`,
                    opacity: sIn,
                    transform: `translateY(${(1 - sIn) * 20}px)`,
                    fontFamily: F.sans,
                  }}
                >
                  <div style={{ fontSize: 14, letterSpacing: "0.14em", color: selected ? "#f0c674" : "#898b94" }}>{label}</div>
                  <div style={{ fontSize: 28, fontWeight: 600, color: "#e8e8ea", marginTop: 2 }}>{big}</div>
                  <div style={{ height: 5, background: "#2a2e3a", borderRadius: 99, marginTop: 8 }}>
                    <div style={{ width: `${pct * sIn}%`, height: "100%", borderRadius: 99, background: "linear-gradient(90deg,#6fb3b8,#7ed98a)" }} />
                  </div>
                  <div style={{ fontSize: 14, color: "#898b94", marginTop: 5 }}>{sub}</div>
                </div>
              </React.Fragment>
            );
          })}
        </div>
        {/* wires */}
        <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
          {WIRES.map(([from, to], k) => {
            const a = byId[from];
            const b = byId[to];
            const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = b.x, y2 = b.y + b.h / 2;
            const mid = (x2 - x1) / 2;
            const len = Math.hypot(x2 - x1, y2 - y1) * 1.3 + 30;
            const draw = interpolate(frame, [Math.max(a.at, b.at) + 6, Math.max(a.at, b.at) + 26], [0, 1], clamp);
            const hot = HOT.has(from) && HOT.has(to) && !(from === "l1" || to === "end");
            const base = to === "end" ? "#4d8a5a" : a.kind === "block" && b.kind === "word" ? "#8b7fd1" : "#4f8f95";
            return (
              <path
                key={k}
                d={`M${x1},${y1} C${x1 + mid},${y1} ${x2 - mid},${y2} ${x2},${y2}`}
                fill="none"
                stroke={hot && lit > 0.5 ? "#f0c674" : base}
                strokeWidth={hot ? 2.5 + 2 * lit : 2.5}
                opacity={hot ? 0.8 + 0.2 * lit : 0.8 - 0.55 * lit}
                strokeDasharray={len}
                strokeDashoffset={len * (1 - draw)}
              />
            );
          })}
        </svg>
        {/* column names */}
        {[["BUILDING BLOCKS", 150], ["WORDS AND PATTERNS", 520], ["LINES THAT OPEN", 900], ["AFTER THIS SESSION", 1530]].map(([t, x], i) => (
          <div
            key={t as string}
            style={{
              position: "absolute",
              left: x as number,
              top: 358,
              fontFamily: F.sans,
              fontSize: 14,
              letterSpacing: "0.18em",
              color: "#6c7080",
              opacity: interpolate(frame, [48 + i * 14, 62 + i * 14], [0, 1], clamp),
            }}
          >
            {t}
          </div>
        ))}
        {/* nodes */}
        {NODES.map((n) => {
          const sIn = spring({ frame: frame - n.at, fps, config: { damping: 13, mass: 0.7 } });
          const hot = HOT.has(n.id);
          return (
            <div
              key={n.id}
              style={{
                position: "absolute",
                left: n.x,
                top: n.y,
                width: n.w,
                height: n.h,
                boxSizing: "border-box",
                padding: n.kind === "end" ? "18px 10px" : "10px 18px",
                borderRadius: 16,
                background: n.kind === "end" ? "rgba(126,217,138,.08)" : hot && lit > 0.5 ? "#1f222b" : "#171a21",
                border: `2.5px solid ${hot && lit > 0.5 ? "#f0c674" : BORDER[n.kind]}`,
                opacity: sIn * (hot || n.kind === "end" ? 1 : 1 - 0.55 * lit),
                transform: `scale(${0.85 + 0.15 * sIn})`,
                textAlign: n.kind === "end" ? "center" : "left",
                fontFamily: F.sans,
              }}
            >
              {n.kind === "end" ? (
                <>
                  <div style={{ fontSize: 44, fontWeight: 600, color: "#7ed98a", lineHeight: 1.1 }}>{n.zh}</div>
                  <div style={{ fontSize: 17, color: "#a9acb6", marginTop: 6 }}>{n.en}</div>
                </>
              ) : n.kind === "line" ? (
                <>
                  <div style={{ fontSize: 13, letterSpacing: "0.1em", color: "#6c7080" }}>{n.en}</div>
                  <div style={{ fontFamily: F.han, fontSize: 25, color: "#d8dae0", whiteSpace: "nowrap", overflow: "hidden" }}>{n.zh}</div>
                </>
              ) : (
                <>
                  <div>
                    <span style={{ fontFamily: F.han, fontSize: 30, fontWeight: 600, color: "#e8e8ea" }}>{n.zh}</span>
                    <span style={{ fontSize: 17, color: "#6fc3ff", marginLeft: 10 }}>{n.py}</span>
                  </div>
                  <div style={{ fontSize: 17, color: "#a9acb6" }}>{n.en}</div>
                </>
              )}
            </div>
          );
        })}
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 34,
            textAlign: "center",
            fontFamily: F.sans,
            fontSize: 25,
            color: C.dim,
            opacity: interpolate(frame, [176, 192], [0, 1], clamp),
          }}
        >
          Building blocks, the words made from them, and the lines they open.
        </div>
      </AbsoluteFill>
    </Ink>
  );
};

/* ── 6. The library: everything you've learned, searchable ── */

export const STUDY_LIBRARY_DUR = 210;

const TONE = ["", C.t1, C.t2, C.t3, C.t4, "#b8b9be"];
const LIB: Array<{ w: string; tones: number[]; p: string; g: string; k: number; hit?: boolean }> = [
  { w: "夜景", tones: [4, 3], p: "yè jǐng", g: "nightscape", k: 0.5 },
  { w: "江边", tones: [1, 1], p: "jiāng biān", g: "river bank", k: 0.7, hit: true },
  { w: "海洋", tones: [3, 2], p: "hǎi yáng", g: "ocean", k: 1 },
  { w: "火锅", tones: [3, 1], p: "huǒ guō", g: "hotpot", k: 0.3 },
  { w: "辣", tones: [4], p: "là", g: "hot (spicy)", k: 0.9 },
  { w: "游客", tones: [2, 4], p: "yóu kè", g: "tourist", k: 0.6 },
  { w: "江", tones: [1], p: "jiāng", g: "river", k: 0.8, hit: true },
  { w: "汇合", tones: [4, 2], p: "huì hé", g: "confluence", k: 0.4 },
  { w: "散步", tones: [4, 4], p: "sàn bù", g: "to stroll", k: 1 },
  { w: "茶馆", tones: [2, 3], p: "chá guǎn", g: "teahouse", k: 0.2 },
  { w: "轻轨", tones: [1, 3], p: "qīng guǐ", g: "light rail", k: 0.75 },
  { w: "想念", tones: [3, 4], p: "xiǎng niàn", g: "to miss", k: 0.45 },
];

export const StudyLibrary: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const fade = useFadeOut(STUDY_LIBRARY_DUR);
  const typed = "jiang".slice(0, Math.max(0, Math.floor((frame - 66) / 6)));
  const filtered = interpolate(frame, [100, 116], [0, 1], clamp);
  const panel = spring({ frame: frame - 122, fps, config: { damping: 17 } });
  const caret = Math.floor(frame / 12) % 2 === 0;
  return (
    <Ink glow="teal">
      <AbsoluteFill style={{ opacity: fade, alignItems: "center" }}>
        <Head kicker="The library" color={C.teal}>
          Everything you've learned, <span style={{ fontStyle: "italic", color: C.teal }}>searchable</span>
        </Head>
        <div style={{ position: "absolute", left: 150, top: 250, width: 1090 }}>
          {/* search + tabs */}
          <div
            style={{
              height: 66,
              borderRadius: 16,
              background: "#171a21",
              border: `2.5px solid ${typed ? "#6fb3b8" : "#2a2e3a"}`,
              display: "flex",
              alignItems: "center",
              padding: "0 24px",
              fontFamily: F.sans,
              fontSize: 27,
              color: typed ? "#e8e8ea" : "#6c7080",
              opacity: interpolate(frame, [8, 22], [0, 1], clamp),
            }}
          >
            {typed || "Search characters, pinyin or English…"}
            {typed && caret ? <span style={{ color: "#6fb3b8" }}>|</span> : null}
          </div>
          <div style={{ display: "flex", gap: 12, marginTop: 18, opacity: interpolate(frame, [16, 30], [0, 1], clamp) }}>
            {[["Words", "36"], ["Characters", "68"], ["Grammar", "4"], ["Sentences", "8"]].map(([t, n], i) => (
              <div
                key={t}
                style={{
                  fontFamily: F.sans,
                  fontSize: 20,
                  padding: "8px 20px",
                  borderRadius: 99,
                  border: `2px solid ${i === 0 ? "#f0c674" : "#2a2e3a"}`,
                  color: i === 0 ? "#f0c674" : "#898b94",
                }}
              >
                {t} <b style={{ marginLeft: 6 }}>{n}</b>
              </div>
            ))}
          </div>
          {/* tiles */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 16, marginTop: 24 }}>
            {LIB.map((x, i) => {
              const sIn = spring({ frame: frame - 26 - i * 3, fps, config: { damping: 14 } });
              const dim = x.hit ? 1 : 1 - 0.82 * filtered;
              return (
                <div
                  key={x.w}
                  style={{
                    background: "#171a21",
                    border: `2.5px solid ${x.hit && filtered > 0.5 ? "#f0c674" : "#262a35"}`,
                    borderRadius: 18,
                    padding: "16px 20px 14px",
                    opacity: sIn * dim,
                    transform: `translateY(${(1 - sIn) * 16}px) scale(${x.hit ? 1 + 0.03 * filtered : 1})`,
                    fontFamily: F.sans,
                  }}
                >
                  <div style={{ fontFamily: F.han, fontSize: 44, fontWeight: 600, lineHeight: 1.2 }}>
                    {[...x.w].map((ch, k2) => (
                      <span key={k2} style={{ color: TONE[x.tones[k2]] }}>
                        {ch}
                      </span>
                    ))}
                  </div>
                  <div style={{ fontSize: 18, color: "#6fc3ff" }}>{x.p}</div>
                  <div style={{ fontSize: 18, color: "#a9acb6", marginTop: 2 }}>{x.g}</div>
                  <div style={{ height: 6, background: "#2a2e3a", borderRadius: 99, marginTop: 12 }}>
                    <div style={{ width: `${x.k * 100}%`, height: "100%", borderRadius: 99, background: "linear-gradient(90deg,#6fb3b8,#7ed98a)" }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        {/* the detail panel for 江边 */}
        <div
          style={{
            position: "absolute",
            left: 1290,
            top: 250,
            width: 480,
            height: 720,
            boxSizing: "border-box",
            background: "#13151b",
            border: "2px solid #23252d",
            borderRadius: 22,
            padding: "30px 34px",
            fontFamily: F.sans,
            opacity: panel,
            transform: `translateX(${(1 - panel) * 80}px)`,
          }}
        >
          <div style={{ fontFamily: F.han, fontSize: 96, fontWeight: 600, lineHeight: 1.15 }}>
            <span style={{ color: C.t1 }}>江</span>
            <span style={{ color: C.t1 }}>边</span>
          </div>
          <div style={{ fontSize: 28, color: "#6fc3ff" }}>jiāng biān</div>
          <div style={{ fontSize: 24, color: "#cfd0d4", marginTop: 8 }}>river bank</div>
          <div style={{ fontSize: 15, letterSpacing: "0.2em", color: "#e0a271", marginTop: 28 }}>WHERE YOU MET IT</div>
          <div style={{ fontFamily: F.han, fontSize: 25, lineHeight: 1.7, color: "#b8b9be", background: "#17181c", borderRadius: 14, padding: "10px 16px", marginTop: 8 }}>
            到了晚上，<span style={{ background: "rgba(240,198,116,.22)", color: "#f0c674", borderRadius: 5, padding: "0 4px" }}>江边</span>的高楼都亮起来。
          </div>
          <div style={{ fontSize: 15, letterSpacing: "0.2em", color: "#e0a271", marginTop: 26 }}>MADE OF</div>
          <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
            {[["江", "river"], ["边", "side"]].map(([ch, g]) => (
              <div key={ch} style={{ border: "2px solid #2a2e3a", borderRadius: 12, padding: "6px 14px", fontSize: 26, color: "#e8e8ea" }}>
                <span style={{ fontFamily: F.han }}>{ch}</span>
                <span style={{ fontSize: 17, color: "#898b94", marginLeft: 8 }}>{g}</span>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 15, letterSpacing: "0.2em", color: "#e0a271", marginTop: 26 }}>HOW WELL YOU KNOW IT</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginTop: 8 }}>
            {[["learning", "status"], ["9 d", "strength"], ["in 4 days", "next review"]].map(([v, l]) => (
              <div key={l} style={{ background: "#1b1d25", borderRadius: 12, padding: "12px 6px", textAlign: "center" }}>
                <div style={{ fontSize: 21, fontWeight: 600, color: "#e8e8ea" }}>{v}</div>
                <div style={{ fontSize: 12, letterSpacing: "0.06em", color: "#898b94", textTransform: "uppercase" }}>{l}</div>
              </div>
            ))}
          </div>
        </div>
      </AbsoluteFill>
    </Ink>
  );
};
