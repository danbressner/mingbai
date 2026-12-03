import React from "react";
import {
  AbsoluteFill,
  Easing,
  Img,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
  spring,
} from "remotion";
import { C, F, Ink, useFadeOut } from "../lib";

export const READING_DUR = 400;

/* The capture (tools/videoshots.mjs, from demo-page.html) is 870×560; we display it at 1.62× inside a browser frame. */
const SCALE = 1.62;
const IMG_W = 870 * SCALE;
const IMG_H = 560 * SCALE;
const BAR_H = 64;
/* Where the hovered word sits in the capture: videoshots.mjs prints this. */
const WORD = { x: 511, y: 251 };

const wx = WORD.x * SCALE;
const wy = WORD.y * SCALE + BAR_H;

/** Cursor path: eased glide with a slight arc, then rest. */
const cursorAt = (frame: number) => {
  const t = interpolate(frame, [16, 78], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.3, 0.0, 0.18, 1),
  });
  const sx = 210, sy = 760;
  const cx = 560, cy = 480; /* control point for the arc */
  const x = (1 - t) * (1 - t) * sx + 2 * (1 - t) * t * cx + t * t * wx;
  const y = (1 - t) * (1 - t) * sy + 2 * (1 - t) * t * cy + t * t * wy;
  return { x, y };
};

const Caption: React.FC<{ frame: number; windows: Array<[number, number, string, string]> }> = ({
  frame,
  windows,
}) => {
  const active = windows.find(([a, b]) => frame >= a && frame < b);
  if (!active) return null;
  const [a, b, kicker, text] = active;
  const inO = interpolate(frame, [a, a + 10], [0, 1], { extrapolateRight: "clamp" });
  const outO = interpolate(frame, [b - 8, b], [1, 0], { extrapolateLeft: "clamp" });
  const o = Math.min(inO, outO);
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 44,
        textAlign: "center",
        opacity: o,
        transform: `translateY(${(1 - inO) * 14}px)`,
      }}
    >
      <span
        style={{
          fontFamily: F.sans,
          fontSize: 19,
          letterSpacing: "0.3em",
          textTransform: "uppercase",
          color: C.amber,
          marginRight: 26,
        }}
      >
        {kicker}
      </span>
      <span style={{ fontFamily: F.sans, fontSize: 26, color: C.faint, fontWeight: 300 }}>{text}</span>
    </div>
  );
};

export const Reading: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const fade = useFadeOut(READING_DUR);

  const enter = spring({ frame, fps, config: { damping: 18 } });
  const cur = cursorAt(frame);

  const dwellPulse = interpolate(frame, [80, 100], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const pill = spring({ frame: frame - 100, fps, config: { damping: 15, mass: 0.6 } });
  const pillGone = interpolate(frame, [158, 166], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const card = spring({ frame: frame - 162, fps, config: { damping: 17 } });
  const chip = spring({ frame: frame - 282, fps, config: { damping: 9, mass: 0.5 } });

  /* slow camera punch toward the card once it's open */
  const punch = interpolate(frame, [180, 330], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.3, 0, 0.3, 1),
  });
  const camScale = 1 + punch * 0.16;
  const camX = punch * (960 - (wx + (1920 - IMG_W) / 2)) * 0.45;
  const camY = punch * (540 - (wy + 90)) * 0.35;

  return (
    <Ink glow="teal">
      <AbsoluteFill style={{ opacity: fade }}>
        <div
          style={{
            position: "absolute",
            left: (1920 - IMG_W) / 2,
            top: 64,
            width: IMG_W,
            opacity: enter,
            transform: `translateY(${(1 - enter) * 50}px) scale(${camScale}) translate(${camX / camScale}px, ${camY / camScale}px)`,
            transformOrigin: "50% 40%",
          }}
        >
          {/* browser chrome */}
          <div
            style={{
              height: BAR_H,
              background: "#1a1d24",
              borderRadius: "18px 18px 0 0",
              border: "1px solid rgba(236,231,224,0.14)",
              borderBottom: "none",
              display: "flex",
              alignItems: "center",
              padding: "0 26px",
              gap: 12,
            }}
          >
            {["#ff5f57", "#febc2e", "#28c840"].map((c) => (
              <div key={c} style={{ width: 15, height: 15, borderRadius: 99, background: c }} />
            ))}
            <div
              style={{
                marginLeft: 28,
                flex: 1,
                maxWidth: 560,
                height: 36,
                borderRadius: 10,
                background: "rgba(236,231,224,0.07)",
                display: "flex",
                alignItems: "center",
                padding: "0 18px",
                fontFamily: F.sans,
                fontSize: 17,
                color: C.dim,
              }}
            >
              example.com/article
            </div>
          </div>
          <Img
            src={staticFile("flow-clean.jpg")}
            style={{
              width: IMG_W,
              height: IMG_H,
              display: "block",
              border: "1px solid rgba(236,231,224,0.14)",
              borderTop: "none",
              borderRadius: "0 0 18px 18px",
              boxShadow: "0 50px 120px -30px rgba(0,0,0,0.8)",
            }}
          />

          {/* dwell pulse ring */}
          {dwellPulse > 0 && pill < 0.1 && (
            <div
              style={{
                position: "absolute",
                left: cur.x - 26,
                top: cur.y - 26,
                width: 52,
                height: 52,
                borderRadius: 99,
                border: `2.5px solid ${C.amber}`,
                opacity: (1 - dwellPulse) * 0.9,
                transform: `scale(${0.4 + dwellPulse * 1.1})`,
              }}
            />
          )}

          {/* the pill */}
          <div
            style={{
              position: "absolute",
              left: wx - 10,
              top: wy - 74,
              opacity: pill * pillGone,
              transform: `translateY(${(1 - pill) * 14}px) scale(${0.85 + 0.15 * pill})`,
              transformOrigin: "bottom left",
              background: "#15161a",
              border: "1px solid #3a3b40",
              borderRadius: 11,
              padding: "10px 18px",
              display: "flex",
              alignItems: "baseline",
              gap: 14,
              boxShadow: "0 18px 50px -12px rgba(0,0,0,0.85)",
              whiteSpace: "nowrap",
            }}
          >
            <span style={{ fontFamily: F.han, fontSize: 30, fontWeight: 600 }}>
              <span style={{ color: C.t3 }}>礼</span>
              <span style={{ color: C.t4 }}>物</span>
            </span>
            <span style={{ fontFamily: F.sans, fontSize: 21, color: C.teal }}>lǐ wù</span>
            <span style={{ fontFamily: F.sans, fontSize: 20, color: "#cfd0d4" }}>gift; present</span>
            <span
              style={{
                fontFamily: F.sans,
                fontSize: 16,
                color: "#f0c674",
                border: "1px solid rgba(240,198,116,0.4)",
                borderRadius: 9,
                padding: "2px 10px",
              }}
            >
              ⚡ 把
            </span>
          </div>

          {/* the card */}
          <div
            style={{
              position: "absolute",
              left: wx - 10,
              top: wy + 26,
              width: 470,
              opacity: card,
              transform: `translateY(${(1 - card) * 20}px) scale(${0.92 + 0.08 * card})`,
              transformOrigin: "top left",
              background: "#15161a",
              border: "1px solid #3a3b40",
              borderRadius: 13,
              padding: "20px 24px",
              boxShadow: "0 24px 70px -14px rgba(0,0,0,0.9)",
              fontFamily: F.sans,
            }}
          >
            <div>
              <span style={{ fontFamily: F.han, fontSize: 38, fontWeight: 600 }}>
                <span style={{ color: C.t3 }}>礼</span>
                <span style={{ color: C.t4 }}>物</span>
              </span>
              <span
                style={{
                  marginLeft: 12,
                  verticalAlign: 8,
                  fontSize: 14,
                  fontWeight: 600,
                  background: "#d9cf6f",
                  color: "#15161a",
                  borderRadius: 11,
                  padding: "3px 11px",
                }}
              >
                HSK 2
              </span>
              <span
                style={{
                  marginLeft: 9,
                  verticalAlign: 8,
                  fontSize: 14,
                  color: C.dim,
                  border: "1px solid #3a3b40",
                  borderRadius: 10,
                  padding: "2px 10px",
                }}
              >
                #2,407
              </span>
            </div>
            <div style={{ color: C.teal, fontSize: 21, margin: "6px 0 10px" }}>lǐ wù</div>
            <div style={{ color: "#cfd0d4", fontSize: 19 }}>• gift; present</div>
            <div
              style={{
                borderTop: "1px solid #3a3b40",
                marginTop: 14,
                paddingTop: 12,
                fontSize: 17,
                color: "#9a9ba2",
                lineHeight: 1.75,
              }}
            >
              <div>
                <span style={{ fontFamily: F.han, color: C.bone, fontSize: 20 }}>礼</span> lǐ ·
                ceremony <span style={{ opacity: 0.55 }}>〔礻 altar + 乚〕</span>
              </div>
              <div>
                <span style={{ fontFamily: F.han, color: C.bone, fontSize: 20 }}>物</span> wù ·
                thing <span style={{ opacity: 0.55 }}>〔牛 ox + 勿〕</span> —{" "}
                <span style={{ color: C.green }}>动物、购物</span>
              </div>
            </div>
            <div
              style={{
                borderTop: "1px solid #3a3b40",
                marginTop: 13,
                paddingTop: 12,
                transform: `scale(${1 + (chip > 0 ? Math.sin(Math.min(chip, 1) * Math.PI) * 0.04 : 0)})`,
                transformOrigin: "left center",
              }}
            >
              <span style={{ color: C.amber, fontWeight: 500, fontSize: 18 }}>
                ⚡ 把-construction
              </span>
              <span style={{ marginLeft: 12, color: "#9a9ba2", fontSize: 16 }}>
                Subj + 把 + Obj + Verb
              </span>
              <div style={{ color: "#b8b9be", fontSize: 16, marginTop: 6, lineHeight: 1.7 }}>
                把 pulls the object in front of the verb to say what happens <i>to</i> it — 会把这个梦当作一份礼物.
              </div>
            </div>
          </div>

          {/* cursor */}
          <div
            style={{
              position: "absolute",
              left: cur.x,
              top: cur.y,
              width: 26,
              height: 26,
              transform: "translate(-4px, -3px)",
              zIndex: 10,
            }}
          >
            <svg viewBox="0 0 24 24" width="26" height="26">
              <path
                d="M5 2 L5 19 L9.5 15 L12.5 21.5 L15.3 20.2 L12.4 13.8 L18.5 13.4 Z"
                fill="#fff"
                stroke="#111"
                strokeWidth="1.3"
              />
            </svg>
          </div>
        </div>

        <Caption
          frame={frame}
          windows={[
            [10, 96, "02 · Read", "Or just read. Nothing shows while the mouse moves."],
            [100, 160, "02 · Read", "Rest for ¼ second — the pill."],
            [168, 278, "02 · Read", "Keep resting — tones, anatomy, live grammar."],
            [282, 392, "02 · Read", "The sentence's structure, named — right where you found it."],
          ]}
        />
      </AbsoluteFill>
    </Ink>
  );
};
