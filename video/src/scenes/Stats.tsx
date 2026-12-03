import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig, spring } from "remotion";
import { C, F, Ink, Kicker, Rise, useFadeOut } from "../lib";

export const STATS_DUR = 150;

const STATS: Array<[number | string, string]> = [
  [198639, "dictionary entries"],
  [145, "grammar detectors"],
  [495, "grammar points indexed"],
  ["100%", "benchmark precision"],
];

const Stat: React.FC<{ v: number | string; label: string; from: number }> = ({ v, label, from }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: frame - from, fps, config: { damping: 14, mass: 0.7 } });
  const shown =
    typeof v === "number"
      ? new Intl.NumberFormat("en-US").format(
          Math.round(v * interpolate(s, [0, 1], [0.2, 1]))
        )
      : v;
  return (
    <div
      style={{
        opacity: s,
        transform: `translateY(${(1 - s) * 60}px) scale(${0.9 + 0.1 * s})`,
        textAlign: "center",
        width: 390,
      }}
    >
      <div
        style={{
          fontFamily: F.display,
          fontSize: 92,
          color: C.bone,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {shown}
      </div>
      <div
        style={{
          marginTop: 10,
          fontFamily: F.sans,
          fontSize: 17,
          letterSpacing: "0.26em",
          textTransform: "uppercase",
          color: C.dim,
        }}
      >
        {label}
      </div>
    </div>
  );
};

export const Stats: React.FC = () => {
  const fade = useFadeOut(STATS_DUR);
  return (
    <Ink>
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", opacity: fade }}>
        <Rise from={0}>
          <Kicker>Everything local · no accounts · no server</Kicker>
        </Rise>
        <div
          style={{
            marginTop: 90,
            display: "grid",
            gridTemplateColumns: "repeat(2, 1fr)",
            gap: "110px 120px",
          }}
        >
          {STATS.map(([v, l], i) => (
            <Stat key={l} v={v} label={l} from={14 + i * 11} />
          ))}
        </div>
      </AbsoluteFill>
    </Ink>
  );
};
