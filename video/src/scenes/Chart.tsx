import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig, spring, Easing } from "remotion";
import { C, F, Ink, Kicker, Rise, useFadeOut } from "../lib";

export const CHART_DUR = 210;

const W = 1240;
const H = 460;
/* a plausible rising comprehension series */
const PTS = [62, 64, 63, 66, 68, 67, 70, 72, 71, 74, 76, 78, 77, 80, 82, 83, 85, 86].map(
  (v, i, a) => ({
    x: (i / (a.length - 1)) * (W - 80) + 40,
    y: H - 50 - ((v - 55) / 35) * (H - 110),
    v,
  })
);

export const Chart: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const fade = useFadeOut(CHART_DUR);
  const cardIn = spring({ frame: frame - 6, fps, config: { damping: 17 } });
  const draw = interpolate(frame, [26, 130], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.3, 0, 0.3, 1),
  });
  const path = PTS.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`).join(" ");
  const area = `${path} L${PTS[PTS.length - 1].x},${H - 40} L${PTS[0].x},${H - 40} Z`;
  const len = 1500;
  const endPt = PTS[Math.min(PTS.length - 1, Math.floor(draw * (PTS.length - 1)))];
  const label = spring({ frame: frame - 128, fps, config: { damping: 13 } });

  return (
    <Ink glow="amber">
      <AbsoluteFill style={{ opacity: fade, alignItems: "center" }}>
        <Rise from={0} style={{ marginTop: 70, textAlign: "center" }}>
          <Kicker>05 · Measure</Kicker>
          <div style={{ fontFamily: F.display, fontSize: 56, color: C.bone, marginTop: 18 }}>
            Watch the internet <span style={{ fontStyle: "italic", color: C.amber }}>get easier</span>
          </div>
        </Rise>
        <div
          style={{
            marginTop: 54,
            width: W + 80,
            background: "#111319",
            border: "1px solid #2c2d32",
            borderRadius: 20,
            padding: "44px 40px 30px",
            boxShadow: "0 50px 120px -30px rgba(0,0,0,0.85)",
            opacity: cardIn,
            transform: `translateY(${(1 - cardIn) * 50}px)`,
          }}
        >
          <div
            style={{
              fontFamily: F.sans,
              fontSize: 20,
              color: C.faint,
              marginBottom: 6,
              paddingLeft: 40,
            }}
          >
            Page comprehension over time —{" "}
            <span style={{ color: C.dim }}>share of words you knew on real pages</span>
          </div>
          <svg width={W} height={H}>
            {[0.25, 0.5, 0.75].map((g) => (
              <line
                key={g}
                x1={40}
                x2={W - 40}
                y1={H - 40 - g * (H - 100)}
                y2={H - 40 - g * (H - 100)}
                stroke="rgba(236,231,224,0.07)"
              />
            ))}
            <path d={area} fill="rgba(57,135,229,0.10)" opacity={draw} />
            <path
              d={path}
              fill="none"
              stroke="#3987e5"
              strokeWidth={5}
              strokeLinecap="round"
              strokeDasharray={len}
              strokeDashoffset={len * (1 - draw)}
            />
            {draw > 0.02 && draw < 1 && (
              <circle cx={endPt.x} cy={endPt.y} r={9} fill="#3987e5" />
            )}
            {label > 0 && (
              <g opacity={label} transform={`translate(${PTS[PTS.length - 1].x - 150}, ${PTS[PTS.length - 1].y - 64})`}>
                <rect width={150} height={46} rx={10} fill="#3987e5" />
                <text
                  x={75}
                  y={30}
                  textAnchor="middle"
                  fontFamily={F.sans}
                  fontSize={24}
                  fontWeight={600}
                  fill="#fff"
                >
                  86% known
                </text>
              </g>
            )}
          </svg>
        </div>
        <Rise from={140} style={{ marginTop: 40 }}>
          <div style={{ fontFamily: F.sans, fontSize: 24, color: C.dim }}>
            Plus retention, streaks, reading volume, page difficulty verdicts, article quizzes
          </div>
        </Rise>
      </AbsoluteFill>
    </Ink>
  );
};
