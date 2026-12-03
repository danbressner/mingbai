import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { Bai, C, F, Ink, Ming, Rise, useRise } from "../lib";

export const CLOSE_DUR = 130;

export const Close: React.FC = () => {
  const frame = useCurrentFrame();
  const mark = useRise(4, 14);
  const end = interpolate(frame, [CLOSE_DUR - 14, CLOSE_DUR], [1, 0], {
    extrapolateLeft: "clamp",
  });
  return (
    <Ink>
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", opacity: end }}>
        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            opacity: mark,
            transform: `scale(${0.9 + 0.1 * mark})`,
          }}
        >
          <Ming size={190} />
          <Bai size={190} />
        </div>
        <Rise from={18} style={{ marginTop: 56, textAlign: "center" }}>
          <div style={{ fontFamily: F.display, fontSize: 48, color: C.bone }}>
            The browser you already use, <span style={{ fontStyle: "italic", color: C.teal }}>teaching</span>
          </div>
        </Rise>
        <Rise from={32} style={{ marginTop: 40 }}>
          <div
            style={{
              fontFamily: F.sans,
              fontSize: 23,
              letterSpacing: "0.3em",
              textTransform: "uppercase",
              color: C.dim,
            }}
          >
            danbressner.com/mingbai
          </div>
        </Rise>
      </AbsoluteFill>
    </Ink>
  );
};
