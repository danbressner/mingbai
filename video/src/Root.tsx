import React from "react";
import { Audio, Composition, Sequence, staticFile } from "remotion";
import { Title, TITLE_DUR } from "./scenes/Title";
import { Stats, STATS_DUR } from "./scenes/Stats";
import { Reading, READING_DUR } from "./scenes/Reading";
import { Lens, LENS_DUR, Modes, MODES_DUR } from "./scenes/Shots";
import {
  StudyIntro, STUDY_INTRO_DUR, StudyWords, STUDY_WORDS_DUR,
  StudyBuild, STUDY_BUILD_DUR, StudyResult, STUDY_RESULT_DUR, StudyMap, STUDY_MAP_DUR,
  StudyLibrary, STUDY_LIBRARY_DUR,
} from "./scenes/Study";
import { Talk, TALK_DUR } from "./scenes/Talk";
import { Chart, CHART_DUR } from "./scenes/Chart";
import { Close, CLOSE_DUR } from "./scenes/Close";

const SCENES: Array<[React.FC, number]> = [
  [Title, TITLE_DUR],
  [Stats, STATS_DUR],
  [StudyIntro, STUDY_INTRO_DUR],
  [StudyWords, STUDY_WORDS_DUR],
  [StudyBuild, STUDY_BUILD_DUR],
  [StudyResult, STUDY_RESULT_DUR],
  [StudyMap, STUDY_MAP_DUR],
  [StudyLibrary, STUDY_LIBRARY_DUR],
  [Reading, READING_DUR],
  [Lens, LENS_DUR],
  [Modes, MODES_DUR],
  [Talk, TALK_DUR],
  [Chart, CHART_DUR],
  [Close, CLOSE_DUR],
];

const TOTAL = SCENES.reduce((a, [, d]) => a + d, 0);

const Tour: React.FC = () => {
  let at = 0;
  return (
    <>
      <Audio src={staticFile("track.wav")} volume={0.85} />
      {SCENES.map(([Comp, dur], i) => {
        const from = at;
        at += dur;
        return (
          <Sequence key={i} from={from} durationInFrames={dur}>
            <Comp />
          </Sequence>
        );
      })}
    </>
  );
};

export const Root: React.FC = () => (
  <Composition
    id="MingbaiTour"
    component={Tour}
    durationInFrames={TOTAL}
    fps={30}
    width={1920}
    height={1080}
  />
);
