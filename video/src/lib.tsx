import React from "react";
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { loadFont as loadSerif } from "@remotion/google-fonts/InstrumentSerif";
import { loadFont as loadInter } from "@remotion/google-fonts/Inter";

const serif = loadSerif();
const inter = loadInter();

export const C = {
  ink: "#07090d",
  well: "#0d1118",
  bone: "#ece7e0",
  amber: "#e0a271",
  teal: "#6fb3b8",
  dim: "rgba(236,231,224,0.45)",
  faint: "rgba(236,231,224,0.7)",
  rule: "rgba(236,231,224,0.12)",
  green: "#7ed98a",
  t1: "#e06c6c",
  t2: "#78c878",
  t3: "#6fa8ff",
  t4: "#c08ae0",
};

export const F = {
  display: `${serif.fontFamily}, Georgia, serif`,
  sans: `${inter.fontFamily}, system-ui, sans-serif`,
  han: `'PingFang SC','Hiragino Sans GB',sans-serif`,
  mono: `ui-monospace, SFMono-Regular, Menlo, monospace`,
};

/** Shared stage: ink background, soft radial glows, grain. */
export const Ink: React.FC<{ children?: React.ReactNode; glow?: "amber" | "teal" | "both" }> = ({
  children,
  glow = "both",
}) => (
  <AbsoluteFill style={{ backgroundColor: C.ink, overflow: "hidden" }}>
    {(glow === "amber" || glow === "both") && (
      <div
        style={{
          position: "absolute",
          width: 1400,
          height: 1400,
          left: -480,
          top: -640,
          background: "radial-gradient(circle, rgba(224,162,113,0.07) 0%, transparent 62%)",
        }}
      />
    )}
    {(glow === "teal" || glow === "both") && (
      <div
        style={{
          position: "absolute",
          width: 1500,
          height: 1500,
          right: -560,
          bottom: -700,
          background: "radial-gradient(circle, rgba(111,179,184,0.06) 0%, transparent 62%)",
        }}
      />
    )}
    {children}
    <AbsoluteFill
      style={{
        opacity: 0.035,
        pointerEvents: "none",
        backgroundImage: `url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3'/></filter><rect width='100%25' height='100%25' filter='url(%23n)'/></svg>")`,
      }}
    />
  </AbsoluteFill>
);

/** Spring that starts at `from` (frames into the scene). */
export const useRise = (from: number, damping = 16) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - from, fps, config: { damping, mass: 0.8 } });
};

/** Standard entrance: fade + rise. */
export const Rise: React.FC<{
  from: number;
  children: React.ReactNode;
  dist?: number;
  style?: React.CSSProperties;
}> = ({ from, children, dist = 34, style }) => {
  const s = useRise(from);
  return (
    <div
      style={{
        opacity: s,
        transform: `translateY(${(1 - s) * dist}px)`,
        ...style,
      }}
    >
      {children}
    </div>
  );
};

/** Letter-spaced caps kicker. */
export const Kicker: React.FC<{ children: React.ReactNode; color?: string }> = ({
  children,
  color = C.amber,
}) => (
  <div
    style={{
      fontFamily: F.sans,
      fontSize: 21,
      letterSpacing: "0.34em",
      textTransform: "uppercase",
      color,
      fontWeight: 500,
    }}
  >
    {children}
  </div>
);

/** Scene-level fade out over the last `len` frames of a `dur`-frame scene. */
export const useFadeOut = (dur: number, len = 10) => {
  const frame = useCurrentFrame();
  return interpolate(frame, [dur - len, dur], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
};

/** The mark: a single 明 split amber/teal, plus 白. */
export const Ming: React.FC<{ size: number }> = ({ size }) => (
  <span
    style={{
      fontFamily: F.han,
      fontWeight: 700,
      fontSize: size,
      lineHeight: 1,
      background: `linear-gradient(90deg, ${C.amber} 47%, ${C.teal} 47%)`,
      WebkitBackgroundClip: "text",
      backgroundClip: "text",
      color: "transparent",
    }}
  >
    明
  </span>
);

export const Bai: React.FC<{ size: number }> = ({ size }) => (
  <span
    style={{
      fontFamily: F.han,
      fontWeight: 700,
      fontSize: size,
      lineHeight: 1,
      color: C.bone,
      marginLeft: size * 0.06,
    }}
  >
    白
  </span>
);
