import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { Bai, C, F, Ink, Ming, Rise, useFadeOut, useRise } from "../lib";

export const TITLE_DUR = 118;

export const Title: React.FC = () => {
  const frame = useCurrentFrame();
  const fade = useFadeOut(TITLE_DUR);
  const ming = useRise(4, 13);
  const bai = useRise(12, 13);
  const slow = interpolate(frame, [0, TITLE_DUR], [1, 1.04]);

  return (
    <Ink>
      <AbsoluteFill
        style={{
          alignItems: "center",
          justifyContent: "center",
          opacity: fade,
          transform: `scale(${slow})`,
        }}
      >
        <div style={{ display: "flex", alignItems: "baseline" }}>
          <div style={{ opacity: ming, transform: `scale(${0.8 + 0.2 * ming})`, transformOrigin: "bottom" }}>
            <Ming size={240} />
          </div>
          <div style={{ opacity: bai, transform: `scale(${0.8 + 0.2 * bai})`, transformOrigin: "bottom" }}>
            <Bai size={240} />
          </div>
        </div>
        <Rise from={26} style={{ marginTop: 64, textAlign: "center" }}>
          <div
            style={{
              fontFamily: F.display,
              fontSize: 76,
              lineHeight: 1.15,
              color: C.bone,
              letterSpacing: "-0.01em",
            }}
          >
            Read the Chinese internet.
          </div>
        </Rise>
        <Rise from={36} style={{ textAlign: "center" }}>
          <div
            style={{
              fontFamily: F.display,
              fontSize: 76,
              fontStyle: "italic",
              color: C.amber,
              lineHeight: 1.2,
            }}
          >
            Understand it.
          </div>
        </Rise>
        <Rise from={52} style={{ marginTop: 56 }}>
          <div
            style={{
              fontFamily: F.sans,
              fontSize: 22,
              letterSpacing: "0.3em",
              textTransform: "uppercase",
              color: C.dim,
            }}
          >
            Mingbai — a Chrome extension that teaches
          </div>
        </Rise>
      </AbsoluteFill>
    </Ink>
  );
};
