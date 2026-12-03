import React from "react";
import {
  AbsoluteFill,
  Easing,
  Img,
  interpolate,
  staticFile,
  useCurrentFrame,
} from "remotion";
import { C, F, Ink, Kicker, Rise, useFadeOut, useRise } from "../lib";

/* ── Lens: slow punch-in on the real lens capture ── */

export const LENS_DUR = 170;

export const Lens: React.FC = () => {
  const frame = useCurrentFrame();
  const fade = useFadeOut(LENS_DUR);
  const enter = useRise(0, 20);
  const z = interpolate(frame, [10, LENS_DUR], [1, 1.22], {
    easing: Easing.bezier(0.3, 0, 0.4, 1),
    extrapolateRight: "clamp",
  });
  return (
    <Ink glow="amber">
      <AbsoluteFill style={{ opacity: fade, alignItems: "center" }}>
        <div style={{ marginTop: 64, opacity: enter, textAlign: "center" }}>
          <Kicker>Press X</Kicker>
          <div style={{ fontFamily: F.display, fontSize: 56, color: C.bone, marginTop: 18 }}>
            Any sentence becomes a <span style={{ fontStyle: "italic", color: C.amber }}>diagram</span>
          </div>
        </div>
        <div
          style={{
            marginTop: 46,
            width: 1340,
            height: 700,
            overflow: "hidden",
            borderRadius: 18,
            border: "1px solid rgba(236,231,224,0.15)",
            boxShadow: "0 50px 120px -30px rgba(0,0,0,0.85)",
            opacity: enter,
            transform: `translateY(${(1 - enter) * 40}px)`,
          }}
        >
          <Img
            src={staticFile("flow-lens.jpg")}
            style={{
              width: 1340,
              display: "block",
              transform: `scale(${z})`,
              transformOrigin: "76% 12%",
            }}
          />
        </div>
      </AbsoluteFill>
    </Ink>
  );
};

/* ── Modes: three captures sliding through with parallax ── */

export const MODES_DUR = 230;

const MODES: Array<[string, string, string]> = [
  ["mode-known.png", "Known words", "Saved vocabulary glows green — on every page, forever"],
  ["mode-gloss.png", "Gloss mode", "Textbook annotations, only above your level · Alt+G"],
  ["mode-zebra.png", "Zebra mode", "Word boundaries made visible · Alt+Z"],
];

export const Modes: React.FC = () => {
  const frame = useCurrentFrame();
  const fade = useFadeOut(MODES_DUR);
  const per = 70;
  return (
    <Ink glow="teal">
      <AbsoluteFill style={{ opacity: fade, alignItems: "center" }}>
        <Rise from={0} style={{ marginTop: 62, textAlign: "center" }}>
          <Kicker color={C.teal}>03 · Modes</Kicker>
          <div style={{ fontFamily: F.display, fontSize: 56, color: C.bone, marginTop: 18 }}>
            Three ways to see the same page
          </div>
        </Rise>
        <div style={{ position: "relative", width: 1920, height: 760, marginTop: 40 }}>
          {MODES.map(([src, name, sub], i) => {
            const start = 14 + i * per;
            const t = interpolate(frame, [start, start + 26], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
              easing: Easing.bezier(0.25, 0.1, 0.25, 1),
            });
            const out = interpolate(frame, [start + per + 6, start + per + 30], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
            const isLast = i === MODES.length - 1;
            const gone = isLast ? 0 : out;
            return (
              <div
                key={src}
                style={{
                  position: "absolute",
                  left: 960 - 560,
                  top: 10,
                  width: 1120,
                  opacity: t * (1 - gone),
                  transform: `translateX(${(1 - t) * 520 - gone * 560}px) scale(${
                    0.94 + t * 0.06 - gone * 0.05
                  }) rotateY(${(1 - t) * -7 + gone * 6}deg)`,
                  transformOrigin: "center",
                }}
              >
                <Img
                  src={staticFile(src)}
                  style={{
                    width: 1120,
                    borderRadius: 16,
                    border: "1px solid rgba(236,231,224,0.2)",
                    boxShadow: "0 44px 110px -26px rgba(0,0,0,0.85)",
                    background: "#fff",
                    display: "block",
                  }}
                />
                <div style={{ textAlign: "center", marginTop: 26 }}>
                  <span
                    style={{
                      fontFamily: F.sans,
                      fontSize: 25,
                      color: C.bone,
                      fontWeight: 500,
                      marginRight: 22,
                    }}
                  >
                    {name}
                  </span>
                  <span style={{ fontFamily: F.sans, fontSize: 22, color: C.dim }}>{sub}</span>
                </div>
              </div>
            );
          })}
        </div>
      </AbsoluteFill>
    </Ink>
  );
};
