// 動画を組み立てる。各動画の kit.ts が createKit で台本と音声を束ね、index.tsx が buildVideo でシーンを並べる。
// 尺は台本と読み上げの長さから計算する（Studio で手で動かす構造にはしない。DESIGN.md の「Remotion 公式のスキルとの関係」）。
// 入力の props に layoutCheck: true があると、各フレームの配置を測って console に書く（npm run check-layout。src/lib/layout.ts）。
import { linearTiming, TransitionSeries } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { slide } from "@remotion/transitions/slide";
import type React from "react";
import { Fragment, useLayoutEffect, useRef } from "react";
import {
  AbsoluteFill,
  type CalculateMetadataFunction,
  getInputProps,
  useCurrentFrame,
  useDelayRender,
} from "remotion";
import { type Frame, PlaceholderScene } from "@/parts/templates";
import { FPS, HEIGHT, WIDTH } from "./config";
import {
  fontLoaded,
  LAYOUT_LOG,
  LAYOUT_PROP,
  LAYOUT_ROOT,
  type LayoutReport,
  measureLayout,
  visibleTexts,
} from "./layout";
import type { Script, TimedStep } from "./step";
import {
  buildTimeline,
  chapterPositions,
  type PlanEntry,
  type VideoMeta,
  type VoiceSeconds,
  withSceneWaits,
  withVoice,
} from "./timeline";

/** 台本・音声・計画を束ね、シーンの枠に渡す値（frameOf）を作る */
export const createKit = <const P extends readonly PlanEntry[]>(o: {
  meta: VideoMeta;
  plan: P;
  script: Script<P[number]["key"]>;
  voiceSeconds: VoiceSeconds;
}) => {
  type K = P[number]["key"];
  const steps = withSceneWaits(o.plan, withVoice(o.script, o.voiceSeconds));
  const chapters = chapterPositions(o.plan, o.meta);
  /** SceneFrame やシーンの型に渡す値（見出し・台本・音声・段階・章の位置） */
  const frameOf = (key: K): Frame => {
    const p = o.plan.find((x) => x.key === key);
    if (!p) throw new Error(`plan.ts に ${key} がない`);
    return {
      chapter: p.chapter,
      title: p.title,
      steps: steps[key],
      voice: `voice/${o.meta.slug}/${key}`,
      stage:
        o.meta.stages && p.stage
          ? { list: o.meta.stages, current: p.stage }
          : undefined,
      chapters: chapters[key],
    };
  };
  return { ...o, steps, frameOf };
};

/** buildVideo が使う kit の部分 */
type KitLike<K extends string> = {
  meta: VideoMeta;
  plan: readonly (PlanEntry & { key: K })[];
  steps: Record<K, readonly TimedStep[]>;
  frameOf: (key: K) => Frame;
};

type SceneEntry = {
  key: string;
  name: string;
  frames: number;
  Component: React.FC;
};

/** シーンを TransitionSeries で並べた動画と、その長さを返す calculateMetadata */
export const buildVideo = <K extends string>(
  kit: KitLike<K>,
  scenes: Partial<Record<K, React.FC>>,
) => {
  const timeline = buildTimeline(
    kit.plan,
    kit.steps as Record<string, readonly TimedStep[]>,
    FPS,
  );
  const list: (SceneEntry & { chapterStart: boolean })[] = timeline.scenes.map(
    (s) => {
      const key = s.plan.key as K;
      return {
        key,
        name: `${String(s.index + 1).padStart(2, "0")} ${s.plan.title}`,
        frames: s.frames,
        chapterStart: Boolean(s.plan.mark),
        Component:
          scenes[key] ??
          (() => <PlaceholderScene frame={kit.frameOf(key)} sceneKey={key} />),
      };
    },
  );

  // biome-ignore lint/correctness/noComponentHookFactories: buildVideo は各動画の index.tsx の読み込み時に 1 回だけ呼ぶ（描画のたびには作らない）
  const Video: React.FC = () => (
    <AbsoluteFill {...LAYOUT_ROOT} className="bg-background">
      <TransitionSeries>
        {list.map((s, i) => (
          <Fragment key={s.key}>
            {i > 0 ? (
              <TransitionSeries.Transition
                presentation={
                  s.chapterStart ? slide({ direction: "from-right" }) : fade()
                }
                timing={linearTiming({ durationInFrames: timeline.transition })}
              />
            ) : null}
            <TransitionSeries.Sequence
              name={s.name}
              durationInFrames={s.frames}
            >
              <s.Component />
            </TransitionSeries.Sequence>
          </Fragment>
        ))}
      </TransitionSeries>
      {getInputProps()[LAYOUT_PROP] ? <LayoutProbe /> : null}
    </AbsoluteFill>
  );

  // 尺は台本と音声から決まる（静的な値ではないので calculateMetadata で返す）
  const calculateMetadata: CalculateMetadataFunction<
    Record<string, unknown>
  > = () => ({
    durationInFrames: timeline.total,
    fps: FPS,
    width: WIDTH,
    height: HEIGHT,
  });

  return { id: kit.meta.slug, Video, calculateMetadata };
};

/**
 * 配置の検査: 各フレームの描画が終わった時点で DOM を測り、console で scripts/check-layout.ts に渡す。
 * 測り終えるまで、そのフレームの書き出しを待たせる。
 */
const LayoutProbe: React.FC = () => {
  const frame = useCurrentFrame();
  const ref = useRef<HTMLSpanElement>(null);
  const { delayRender, continueRender } = useDelayRender();
  useLayoutEffect(() => {
    const root = ref.current?.closest("[data-layout-root]");
    if (!root) return;
    const handle = delayRender(`配置の検査（${frame}）`);
    let raf = 0;
    let done = false;
    let tries = 0;
    const run = () => {
      // 各タブの最初のフレームは、Remotion が描画先（portal）を画面に付ける前、字体を読み終える前に呼ばれる。
      // 付いて、字体が使えるようになるまで待つ（字体は 10 秒で諦め、検査が「字体が読み込まれていない」と報告する）
      const shown = root.getBoundingClientRect().width > 0;
      if (!shown || (!fontLoaded(root) && tries++ < 600)) {
        raf = requestAnimationFrame(run);
        return;
      }
      const report: LayoutReport = {
        frame,
        issues: measureLayout(root, WIDTH),
        texts: visibleTexts(root),
      };
      console.log(`${LAYOUT_LOG}${JSON.stringify(report)}`);
      done = true;
      continueRender(handle);
    };
    run();
    return () => {
      cancelAnimationFrame(raf);
      if (!done) continueRender(handle);
    };
  }, [frame, delayRender, continueRender]);
  return <span ref={ref} hidden />;
};
