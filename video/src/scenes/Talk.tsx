import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig, spring } from "remotion";
import { C, F, Ink, Kicker, Rise, useFadeOut } from "../lib";

export const TALK_DUR = 220;

const Bubble: React.FC<{
  from: number;
  side: "left" | "right";
  zh: string;
  sub?: string;
  hint?: string;
}> = ({ from, side, zh, sub, hint }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: frame - from, fps, config: { damping: 14, mass: 0.7 } });
  const typing = frame >= from - 26 && frame < from;
  const dots = Math.floor(((frame - (from - 26)) / 9) % 3) + 1;
  if (frame < from - 26) return null;
  return (
    <div
      style={{
        display: "flex",
        justifyContent: side === "left" ? "flex-start" : "flex-end",
        marginTop: 26,
      }}
    >
      {typing ? (
        <div
          style={{
            background: "#1c1d21",
            border: "1px solid #2c2d32",
            borderRadius: 18,
            padding: "16px 28px",
            fontFamily: F.sans,
            fontSize: 26,
            color: C.dim,
            letterSpacing: 4,
          }}
        >
          {"·".repeat(dots)}
        </div>
      ) : (
        <div
          style={{
            maxWidth: 760,
            background: side === "left" ? "#1c1d21" : "rgba(47,111,237,0.16)",
            border: `1px solid ${side === "left" ? "#2c2d32" : "rgba(47,111,237,0.4)"}`,
            borderRadius: 18,
            padding: "20px 28px",
            opacity: s,
            transform: `translateY(${(1 - s) * 22}px) scale(${0.95 + 0.05 * s})`,
            transformOrigin: side === "left" ? "bottom left" : "bottom right",
          }}
        >
          <div style={{ fontFamily: F.han, fontSize: 30, color: "#e8e8ea", lineHeight: 1.6 }}>
            {zh}
          </div>
          {sub && (
            <div style={{ fontFamily: F.sans, fontSize: 18, color: C.dim, marginTop: 8 }}>{sub}</div>
          )}
          {hint && (
            <div
              style={{
                fontFamily: F.han,
                fontSize: 20,
                color: "#f0c674",
                marginTop: 12,
                borderTop: "1px solid #2c2d32",
                paddingTop: 10,
              }}
            >
              💡 {hint}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const Talk: React.FC = () => {
  const frame = useCurrentFrame();
  const fade = useFadeOut(TALK_DUR);
  const mic = interpolate(frame, [40, 70], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <Ink glow="teal">
      <AbsoluteFill style={{ opacity: fade, alignItems: "center" }}>
        <Rise from={0} style={{ marginTop: 66, textAlign: "center" }}>
          <Kicker color={C.teal}>04 · Speak</Kicker>
          <div style={{ fontFamily: F.display, fontSize: 56, color: C.bone, marginTop: 18 }}>
            对话 — a partner who knows <span style={{ fontStyle: "italic", color: C.teal }}>your</span> words
          </div>
        </Rise>
        <div style={{ width: 1060, marginTop: 36 }}>
          <Bubble from={34} side="left" zh="嗨！你最近在看什么有意思的东西吗？" sub="小明 · spoken aloud, replayable, slowable" />
          <Bubble from={92} side="right" zh="我昨天看一个关于重庆的文章。" sub="🎙 spoken through the mic" />
          <Bubble
            from={150}
            side="left"
            zh="重庆很有意思！火锅特别有名。"
            hint="我昨天看了一个…的文章 — 了 after the verb for a completed action"
          />
        </div>
        <div
          style={{
            marginTop: 44,
            opacity: mic,
            fontFamily: F.sans,
            fontSize: 23,
            color: C.dim,
          }}
        >
          Calibrated to your HSK level · corrections as gentle 💡 recasts, never lectures
        </div>
      </AbsoluteFill>
    </Ink>
  );
};
