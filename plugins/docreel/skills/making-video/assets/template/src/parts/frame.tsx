// 全シーンに共通の枠: 背景・左上の見出し・右上の段階・下の字幕・読み上げ。
// 座標は 1920×1080。図は CONTENT の中に置く（下は字幕の区画）。
import { Audio } from "@remotion/media";
import type React from "react";
import { useMemo } from "react";
import {
  AbsoluteFill,
  interpolate,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { EASE_OUT, ramp, useSteps } from "@/lib/anim";
import { AREAS } from "@/lib/config";
import { layoutArea } from "@/lib/layout";
import { mixColor } from "@/lib/palette";
import { Phrase } from "@/lib/phrase";
import type { TimedStep } from "@/lib/step";
import type { ChapterPos } from "@/lib/timeline";
import { stepStarts, toFrames, VOICE_DELAY, voiceDelayOf } from "@/lib/timing";
import { cn } from "@/lib/utils";
import { ChapterRail } from "./nav";

/** 図を置く区画（左右 96px・上は見出しの下、下は字幕の上）。値は src/lib/config.ts の AREAS */
export const CONTENT = AREAS.content;
/** 字幕の 1 行目の上端（字幕の区画の上端に引く区切り線の 21px 下） */
const CAPTION_TOP = AREAS.caption.top + 21;

export type SceneFrameProps = {
  chapter: string;
  title: string;
  steps: readonly TimedStep[];
  /** 読み上げ音声の接頭辞（public/<voice>-<n>.wav） */
  voice?: string;
  /** 段階（右上に出す）。list は VIDEO.stages */
  stage?: { list: readonly string[]; current: string };
  /** 章の位置（kit.frameOf が plan.ts の mark から作る）。rail なら右上に出し、章の頭では章の名前を目立たせる */
  chapters?: ChapterPos;
  children: React.ReactNode;
};

export const SceneFrame: React.FC<SceneFrameProps> = ({
  chapter,
  title,
  steps,
  voice,
  stage,
  chapters,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const head = ramp(frame, 0, 0.6 * fps);
  const staged = Boolean(stage?.list.length);
  const rail = chapters?.rail ? chapters : undefined;
  // 章の頭のシーン: 章の名前を黒地の札にし、右上の今の章の帯を左から満たす（章が変わったことを示す）
  const chapterStart = Boolean(chapters?.start && chapter);
  const start = chapterStart ? ramp(frame, 0.2 * fps, 0.5 * fps) : 0;
  return (
    <AbsoluteFill lang="ja" className="bg-background font-sans text-foreground">
      <div
        {...layoutArea("head")}
        className="absolute"
        style={{
          left: CONTENT.left,
          top: 54,
          right: staged || rail ? 630 : CONTENT.left,
          opacity: head,
          translate: `0 ${(1 - head) * 15}px`,
        }}
      >
        <div className="text-lg font-bold text-muted-foreground">
          {chapterStart ? (
            // 札はシーンの頭から置き、地と文字の色だけを変える（途中で文字の位置が動かない）。
            // 行の高さは変えない（見出しの位置を、章の頭とほかのシーンでそろえる）
            <span
              className="rounded-4xl px-3"
              style={{
                background: mixColor("var(--primary)", start),
                color: mixColor(
                  "var(--primary-foreground)",
                  start,
                  "var(--muted-foreground)",
                ),
              }}
            >
              {chapter}
            </span>
          ) : (
            chapter
          )}
        </div>
        <div className="text-3xl font-bold whitespace-nowrap">{title}</div>
      </div>
      {staged && stage ? (
        <StageBar list={stage.list} current={stage.current} opacity={head} />
      ) : null}
      {rail ? (
        <ChapterRail
          pos={rail}
          top={staged ? 114 : 63}
          opacity={head}
          fill={rail.start ? ramp(frame, 0.3 * fps, 0.6 * fps) : 1}
        />
      ) : null}
      <AbsoluteFill {...layoutArea("content")}>{children}</AbsoluteFill>
      <Caption steps={steps} />
      {voice ? <Narration voice={voice} steps={steps} /> : null}
    </AbsoluteFill>
  );
};

/** 右上: 段階のどこにいるか（今の段階だけ名前を出す） */
const StageBar: React.FC<{
  list: readonly string[];
  current: string;
  opacity: number;
}> = ({ list, current, opacity }) => {
  const idx = list.indexOf(current);
  return (
    <div
      {...layoutArea("head")}
      className="absolute flex gap-3"
      style={{ right: CONTENT.left, top: 60, opacity }}
    >
      {list.map((s, i) => {
        const on = i === idx;
        const done = i < idx;
        return (
          <Badge
            key={s}
            size="sm"
            variant={on ? "default" : done ? "secondary" : "outline"}
            className={cn(!on && !done && "text-muted-foreground")}
          >
            <span className="tabular-nums">{i + 1}</span>
            {on ? s : null}
          </Badge>
        );
      })}
    </div>
  );
};

/**
 * ステップごとの読み上げ。ステップの頭から、話し始めの秒数（voiceDelayOf。ふつうは VOICE_DELAY、
 * シーンの最初のステップと wait を書いたステップは、画面の切り替えが終わった後）に鳴らす
 */
export const Narration: React.FC<{
  voice: string;
  steps: readonly TimedStep[];
}> = ({ voice, steps }) => {
  const { fps } = useVideoConfig();
  const { starts } = useMemo(() => stepStarts(steps, fps), [steps, fps]);
  return (
    <>
      {steps.map((s, i) =>
        s.voice ? (
          <Sequence
            key={i}
            name={`読み上げ ${i + 1}`}
            from={starts[i] + toFrames(voiceDelayOf(s), fps)}
            durationInFrames={Math.ceil(s.voice * fps) + 2}
            layout="none"
          >
            <Audio src={staticFile(`${voice}-${i}.wav`)} />
          </Sequence>
        ) : null,
      )}
    </>
  );
};

// 字幕の本文。URL は途中で折り返さない。
const URL_RE = /(https?:\/\/[A-Za-z0-9.\-_/~%?=#:…]+)/;
const CaptionText: React.FC<{ text: string }> = ({ text }) => (
  <>
    {text.split(URL_RE).map((part, i) =>
      i % 2 === 1 ? (
        <span key={i} className="whitespace-nowrap">
          {part}
        </span>
      ) : (
        <Phrase key={i} text={part} />
      ),
    )}
  </>
);

/** 半角の文字（ASCII・改行しない空白・半角カナ） */
const HALF_WIDTH = /[\u0020-\u007e\u00a0\uff61-\uff9f]/;
/** 字幕の長さ。全角を 1 字、半角を 0.5 字と数える（Netflix の日本語字幕と同じ数え方） */
const captionLength = (t: string) =>
  Array.from(t).reduce((n, c) => n + (HALF_WIDTH.test(c) ? 0.5 : 1), 0);
/** text-3xl（45px）で 2 行に収まる長さ。これより長い字幕は 1 段小さくする（text-2xl で 3 行まで） */
const CAPTION_FIT = 70;
const captionSize = (t: string) =>
  captionLength(t) > CAPTION_FIT ? "text-2xl" : "text-3xl";

/** 下部の字幕。ステップが変わると前の文が消え、次の文が少し遅れて出る */
const Caption: React.FC<{ steps: readonly TimedStep[] }> = ({ steps }) => {
  const { frame, fps, index, starts } = useSteps(steps);
  const start = starts[index];
  const prev = index > 0 ? steps[index - 1].caption : "";
  const now = steps[index].caption;
  const outP = interpolate(frame, [start, start + 0.23 * fps], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  // 新しい字幕は、話し始めを待つ分（wait）だけ遅れて出る
  const inP = ramp(
    frame,
    start +
      (voiceDelayOf(steps[index]) - VOICE_DELAY + (index === 0 ? 0.2 : 0.17)) *
        fps,
    0.33 * fps,
    EASE_OUT,
  );
  const box = "absolute break-phrase leading-normal";
  const place = { left: 108, right: 108, top: CAPTION_TOP };
  return (
    <>
      <Separator
        className="absolute"
        style={{
          left: 108,
          right: 108,
          top: AREAS.caption.top,
          width: "auto",
        }}
      />
      {prev && outP > 0 ? (
        <div
          {...layoutArea("caption")}
          className={cn(box, captionSize(prev))}
          style={{ ...place, opacity: outP }}
        >
          <CaptionText text={prev} />
        </div>
      ) : null}
      {now ? (
        <div
          {...layoutArea("caption")}
          className={cn(box, captionSize(now))}
          style={{ ...place, opacity: inP, translate: `0 ${(1 - inP) * 12}px` }}
        >
          <CaptionText text={now} />
        </div>
      ) : null}
    </>
  );
};
