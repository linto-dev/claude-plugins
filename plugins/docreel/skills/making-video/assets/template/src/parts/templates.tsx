// シーンの型。どれも frame（SceneFrame に渡す見出し・台本・音声。kit.frameOf(key) の戻り値）を受け取る。
// 型に収まらないシーンは、SceneFrame の中に図を直接書く（scenes.tsx の例を参照）。
import type React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { Card } from "@/components/ui/card";
import { Item, ItemContent, ItemGroup, ItemMedia } from "@/components/ui/item";
import { ramp, type StepApi, useSteps } from "@/lib/anim";
import { LAYOUT_PLACEHOLDER, layoutArea } from "@/lib/layout";
import { mixColor } from "@/lib/palette";
import { Phrase } from "@/lib/phrase";
import { stepFrames } from "@/lib/timing";
import { cn } from "@/lib/utils";
import { AnswerCard, PageTag, ThinkTimer } from "./cards";
import { CONTENT, Narration, SceneFrame, type SceneFrameProps } from "./frame";
import { Chip, NumTag, Verdict } from "./graphics";
import { Reveal } from "./reveal";
import { Rich } from "./rich";

export type Frame = Omit<SceneFrameProps, "children">;

// ───────── 表紙 ─────────
// 見出しと字幕の枠を使わない。題名が出そろってから読み上げる。
export const TitleScene: React.FC<{
  frame: Frame;
  kicker?: string;
  title: string;
  subtitle?: string;
  source?: string;
}> = ({ frame, kicker, title, subtitle, source }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const show = (at: number, dur = 0.6) => ramp(f, at * fps, dur * fps);
  const k = show(0.13);
  const t = show(0.33, 0.73);
  const s = show(0.8, 0.67);
  const src = show(1.33, 0.67);
  return (
    // 表紙は字幕が無いので、画面全体（タイトルセーフの内側）を使う
    <div
      {...layoutArea("safe")}
      lang="ja"
      className="absolute inset-0 bg-background font-sans"
    >
      <div className="absolute inset-0 flex flex-col items-center justify-center px-24 text-center">
        {kicker ? (
          <div
            className="text-2xl font-bold text-muted-foreground"
            style={{ opacity: k, translate: `0 ${(1 - k) * 12}px` }}
          >
            {kicker}
          </div>
        ) : null}
        <div
          className="mt-6 text-6xl leading-snug font-bold break-phrase"
          style={{ opacity: t, translate: `0 ${(1 - t) * 24}px` }}
        >
          <Rich text={title} />
        </div>
        {subtitle ? (
          <div
            className="mt-6 text-4xl leading-snug break-phrase text-muted-foreground"
            style={{ opacity: s, translate: `0 ${(1 - s) * 15}px` }}
          >
            <Rich text={subtitle} />
          </div>
        ) : null}
      </div>
      {source ? (
        <div
          className="absolute inset-x-0 px-24 text-center text-lg break-phrase text-muted-foreground"
          style={{ bottom: 78, opacity: src }}
        >
          <Phrase text={source} />
        </div>
      ) : null}
      {frame.voice ? (
        <Narration voice={frame.voice} steps={frame.steps} delay={0.6} />
      ) : null}
    </div>
  );
};

// ───────── 目次 ─────────
// items を上から並べ、current の章を強調する（current を省略すると全部を同じ濃さで出す）。
export const AgendaScene: React.FC<{
  frame: Frame;
  items: readonly { label: string; title: string }[];
  current?: number;
}> = ({ frame, items, current }) => {
  const { p } = useSteps(frame.steps);
  return (
    <SceneFrame {...frame}>
      {/* ItemGroup は w-full を持つので、right ではなく width で幅を決める（DESIGN.md の「つまずきやすい所」） */}
      <ItemGroup
        className="absolute gap-3"
        style={{ left: 240, width: 1920 - 480, top: CONTENT.top + 12 }}
      >
        {items.map((it, i) => {
          const on = current === undefined || current === i;
          const show = p(0, 0.2 + i * 0.13, 0.47);
          return (
            <Item
              key={it.title}
              variant="outline"
              className={cn(
                "flex-nowrap gap-6 px-8 py-4",
                current === i && "border-3 border-primary",
                !on && "text-muted-foreground",
              )}
              style={{
                opacity: show,
                translate: `${(1 - show) * -15}px 0`,
              }}
            >
              <ItemMedia className="w-[4.5em] justify-start text-xl font-bold text-muted-foreground">
                {it.label}
              </ItemMedia>
              <ItemContent className="text-2xl font-bold break-phrase">
                <div>
                  <Rich text={it.title} />
                </div>
              </ItemContent>
            </Item>
          );
        })}
      </ItemGroup>
    </SceneFrame>
  );
};

// ───────── 冒頭の約束 ─────────
// 動画の頭（表紙の次）で、この動画が答える問い（question）と、見終えるとできること（outcomes）を示す。
// 冒頭の数秒で「何の動画か」が分からないと、見る人は離れやすい。長い動画では、章立て（chaptersStep で
// plan.ts の章の名前を出す）も添えると、どこまで見ればよいかの見通しになる。目次の AgendaScene を続けるなら章立ては省く。
export const OpeningScene: React.FC<{
  frame: Frame;
  question: string;
  outcomes: readonly ListItem[];
  questionLabel?: string;
  outcomesLabel?: string;
  /** 章立てを出すステップ。省略すると出さない */
  chaptersStep?: number;
}> = ({
  frame,
  question,
  outcomes,
  questionLabel = "この動画で答える問い",
  outcomesLabel = "見終えると",
  chaptersStep,
}) => {
  const { p } = useSteps(frame.steps);
  const names = frame.chapters?.names ?? [];
  const chapters = chaptersStep !== undefined && names.length > 0;
  const q = p(0, 0.13, 0.53);
  return (
    <SceneFrame {...frame}>
      <Card
        className="absolute flex-row items-start gap-6 px-9 py-6 ring-3 ring-primary"
        style={{
          left: CONTENT.left,
          right: CONTENT.left,
          top: CONTENT.top + 3,
          opacity: q,
          translate: `0 ${(1 - q) * 12}px`,
        }}
      >
        <Verdict kind="unknown" size={54} />
        <div className="flex flex-col gap-1">
          <div className="text-lg font-bold text-muted-foreground">
            {questionLabel}
          </div>
          <div className="text-3xl leading-snug font-bold break-phrase">
            <Rich text={question} />
          </div>
        </div>
      </Card>
      <div
        className="absolute flex flex-col gap-3"
        style={{
          left: CONTENT.left,
          top: CONTENT.top + 228,
          width: chapters ? 1020 : 1728,
        }}
      >
        <div
          className="text-xl font-bold text-muted-foreground"
          style={{ opacity: p(outcomes[0]?.step ?? 1, 0, 0.4) }}
        >
          {outcomesLabel}
        </div>
        {outcomes.map((it, i) => {
          const show = p(it.step, 0.13 + i * 0.1, 0.47);
          return (
            <div
              key={it.text}
              className="flex items-start gap-4"
              style={{ opacity: show, translate: `0 ${(1 - show) * 12}px` }}
            >
              <NumTag size="base">{i + 1}</NumTag>
              <div className="text-2xl leading-normal font-bold break-phrase">
                <Rich text={it.text} />
              </div>
            </div>
          );
        })}
      </div>
      {chapters ? (
        <div
          className="absolute flex flex-col gap-2"
          style={{
            left: 1200,
            right: CONTENT.left,
            top: CONTENT.top + 228,
            opacity: p(chaptersStep, 0.13, 0.47),
          }}
        >
          <div className="text-xl font-bold text-muted-foreground">章立て</div>
          {/* 章の名前（plan.ts の chapter）は番号を含むので、番号を足さない */}
          {names.map((name) => (
            <div key={name} className="text-xl font-bold break-phrase">
              <Phrase text={name} />
            </div>
          ))}
        </div>
      ) : null}
    </SceneFrame>
  );
};

// ───────── 確認の問い ─────────
// 章の終わりなどで、いま説明したことを思い出させる問い。問い → 考える時間（answerStep の 1 つ前のステップの hold 秒）→ 答え。
// choices を渡すと選択肢を並べ、answerStep で正しい選択肢（answer の番号）に緑の ✓ を付けてほかを沈める。
// choices が無ければ、answer（文）を伏せた札に入れて answerStep で見せる。why は答えと一緒に出す一言の理由。
// 思い出そうとすること自体が記憶を強める（答えを見る前に考える間を必ず置く）。正答の色（緑）は answerStep まで出さない。
export const CheckScene: React.FC<{
  frame: Frame;
  question: string;
  answerStep: number;
  choices?: readonly string[];
  /** choices があれば正しい選択肢の番号（0 始まり）、無ければ答えの文 */
  answer: number | string;
  why?: string;
  tag?: string;
  /** ほかに重ねるもの（章の終わりの UpNext など） */
  extra?: (api: StepApi) => React.ReactNode;
}> = ({
  frame,
  question,
  answerStep,
  choices,
  answer,
  why,
  tag = "確認",
  extra,
}) => {
  const api = useSteps(frame.steps);
  const { p, at, fps } = api;
  const prev = frame.steps[answerStep - 1];
  const hold = prev ? Math.round((prev.hold ?? 0) * fps) : 0;
  const shown = p(answerStep, 0.2, 0.53);
  const width = hold > 0 ? 1440 : 1728;
  return (
    <SceneFrame {...frame}>
      <Card
        className="absolute flex-row items-start gap-6 px-9 py-6"
        style={{
          left: CONTENT.left,
          right: CONTENT.left,
          top: CONTENT.top + 3,
          opacity: p(0, 0.13, 0.53),
        }}
      >
        <NumTag size="xl">{tag}</NumTag>
        <div className="text-2xl leading-normal font-bold break-phrase">
          <Rich text={question} />
        </div>
      </Card>
      <div
        className="absolute flex flex-col gap-3"
        style={{ left: CONTENT.left, top: CONTENT.top + 186, width }}
      >
        {choices ? (
          <ItemGroup className="gap-3">
            {choices.map((c, i) => {
              const right = i === answer;
              const show = p(0, 0.47 + i * 0.13, 0.47);
              return (
                <Item
                  key={c}
                  variant="outline"
                  className={cn(
                    "flex-nowrap items-center gap-4 px-6 py-3",
                    right &&
                      shown > 0.5 &&
                      "border-figure-green ring-3 ring-figure-green",
                  )}
                  style={{
                    opacity: show,
                    color: right
                      ? undefined
                      : mixColor(
                          "var(--muted-foreground)",
                          shown,
                          "var(--foreground)",
                        ),
                  }}
                >
                  <ItemMedia>
                    <NumTag size="base">{String.fromCharCode(65 + i)}</NumTag>
                  </ItemMedia>
                  <ItemContent className="text-2xl leading-normal font-bold break-phrase">
                    <div>
                      <Rich text={c} />
                    </div>
                  </ItemContent>
                  {right ? (
                    <span className="shrink-0" style={{ opacity: shown }}>
                      <Verdict kind="ok" size={45} />
                    </span>
                  ) : null}
                </Item>
              );
            })}
          </ItemGroup>
        ) : (
          <Reveal p={shown} hint="思い出してから続きを" className="self-start">
            <AnswerCard p={1} label="答え" size="2xl">
              <Rich text={String(answer)} />
            </AnswerCard>
          </Reveal>
        )}
        {why ? (
          <div
            className="text-xl leading-normal font-bold break-phrase text-muted-foreground"
            style={{ opacity: shown }}
          >
            <Rich text={why} />
          </div>
        ) : null}
      </div>
      {hold > 0 ? (
        // 考える時間は、答えを出すステップで消す（0 のまま残すと、次の札と重なる）
        <div
          className="absolute"
          style={{
            right: CONTENT.left + 15,
            top: 450,
            opacity: 1 - p(answerStep, 0, 0.4),
          }}
        >
          <ThinkTimer
            frame={api.frame}
            fps={fps}
            from={at(answerStep) - hold}
            dur={hold}
          />
        </div>
      ) : null}
      {extra ? extra(api) : null}
    </SceneFrame>
  );
};

// ───────── 要点を積む ─────────
// items をステップ（step）ごとに 1 つずつ積む。side に図を渡すと左右に分ける（左に要点、右に図）。
// dense は行の余白と間隔を詰める（見出し付きの要点を 4 つ以上積むと、既定の余白では区画の下にはみ出す）。
export type ListItem = { step: number; text: string; head?: string };

export const PointsScene: React.FC<{
  frame: Frame;
  items: readonly ListItem[];
  side?: (api: StepApi) => React.ReactNode;
  listWidth?: number;
  dense?: boolean;
}> = ({ frame, items, side, listWidth = side ? 780 : 1440, dense = false }) => {
  const api = useSteps(frame.steps);
  const { p, index } = api;
  return (
    <SceneFrame {...frame}>
      <ItemGroup
        className={cn("absolute", dense ? "gap-2" : "gap-4")}
        style={{
          left: side ? CONTENT.left : (1920 - listWidth) / 2,
          top: CONTENT.top + 12,
          width: listWidth,
        }}
      >
        {items.map((it, i) => {
          const show = p(it.step, 0.13, 0.47);
          const current =
            index >= it.step &&
            (items[i + 1]?.step ?? Number.POSITIVE_INFINITY) > index;
          return (
            <Item
              key={i}
              variant="outline"
              className={cn(
                "flex-nowrap items-start gap-4 px-6",
                dense ? "py-2" : "py-4",
                current && "border-primary ring-2 ring-primary",
                !current && "text-muted-foreground",
              )}
              style={{
                opacity: show,
                translate: `0 ${(1 - show) * 15}px`,
              }}
            >
              <ItemMedia className="mt-1">
                <NumTag size="base">{i + 1}</NumTag>
              </ItemMedia>
              <ItemContent className="gap-1">
                {it.head ? (
                  <div className="text-base font-bold text-muted-foreground">
                    {it.head}
                  </div>
                ) : null}
                <div className="text-2xl leading-normal font-bold break-phrase">
                  <Rich text={it.text} />
                </div>
              </ItemContent>
            </Item>
          );
        })}
      </ItemGroup>
      {side ? side(api) : null}
    </SceneFrame>
  );
};

// ───────── 問い ─────────
// 問いの文 → 補足（context。原稿の該当箇所など）→ 問いの種類（kind）→ 考える時間（最後のステップの hold 秒）。
export const QuestionScene: React.FC<{
  frame: Frame;
  tag: string;
  question: string;
  kind?: string;
  kindLabel?: string;
  kindStep?: number;
  context?: (api: StepApi) => React.ReactNode;
}> = ({
  frame,
  tag,
  question,
  kind,
  kindLabel = "問いの種類",
  kindStep = 0,
  context,
}) => {
  const api = useSteps(frame.steps);
  const { p, at, fps } = api;
  const last = frame.steps.length - 1;
  const hold = Math.round((frame.steps[last].hold ?? 0) * fps);
  const timerFrom = at(last) + stepFrames(frame.steps[last], fps, true) - hold;
  return (
    <SceneFrame {...frame}>
      <div
        className="absolute"
        style={{
          left: CONTENT.left,
          right: CONTENT.left,
          top: CONTENT.top + 3,
          opacity: p(0, 0.13, 0.53),
        }}
      >
        <Card className="flex-row items-start gap-6 px-9 py-6">
          <NumTag size="xl">{tag}</NumTag>
          <div className="text-2xl leading-normal font-bold break-phrase">
            <Rich text={question} />
          </div>
        </Card>
      </div>
      {context ? context(api) : null}
      {kind ? (
        <div
          className="absolute inline-flex items-center gap-3 text-xl font-bold whitespace-nowrap"
          style={{
            left: CONTENT.left,
            bottom: 1080 - CONTENT.bottom + 3,
            opacity: p(kindStep, 0.2, 0.47),
          }}
        >
          <span className="text-muted-foreground">{kindLabel}</span>
          <Chip tone="emphasis">{kind}</Chip>
        </div>
      ) : null}
      {hold > 0 ? (
        <div
          className="absolute"
          style={{ right: CONTENT.left + 15, top: 450 }}
        >
          <ThinkTimer frame={api.frame} fps={fps} from={timerFrom} dur={hold} />
        </div>
      ) : null}
    </SceneFrame>
  );
};

// ───────── 考え方の順番 ─────────
// 左に手順を 1 つずつ積み、右に図（side）。answerStep で正答・結論のカードを出す。
export type ThinkItem = {
  step: number;
  label: string;
  /** step: ふつうの手順、pitfall: 落とし穴（朱）、note: 補足 */
  kind?: "step" | "pitfall" | "note";
};

export const ThinkScene: React.FC<{
  frame: Frame;
  items: readonly ThinkItem[];
  answer: React.ReactNode;
  answerStep: number;
  answerLabel?: string;
  answerSize?: React.ComponentProps<typeof AnswerCard>["size"];
  side?: (api: StepApi) => React.ReactNode;
  /** 正答カードの中心。省略で右下 */
  answerAt?: { x: number; y: number };
  listWidth?: number;
  /** 左の手順を最大いくつまで並べるか。超えたら古いものから畳む */
  maxVisible?: number;
}> = ({
  frame,
  items,
  answer,
  answerStep,
  answerLabel,
  answerSize = "3xl",
  side,
  answerAt = { x: 1350, y: 705 },
  listWidth = 705,
  maxVisible = 7,
}) => {
  const api = useSteps(frame.steps);
  const { p, index } = api;
  const started = items.filter((it) => it.step <= index).length;
  const firstShown = Math.max(0, started - maxVisible);
  let n = 0;
  return (
    <SceneFrame {...frame}>
      <ItemGroup
        className="absolute gap-4"
        style={{ left: CONTENT.left, top: CONTENT.top, width: listWidth }}
      >
        {items.map((it, i) => {
          const show = p(it.step, 0.13, 0.47);
          const current =
            index >= it.step &&
            (items[i + 1]?.step ?? Number.POSITIVE_INFINITY) > index;
          const kind = it.kind ?? "step";
          if (kind === "step") n++;
          if (i < firstShown) return null;
          const mark =
            kind === "pitfall" ? "!" : kind === "note" ? "＋" : String(n);
          const pitfall = kind === "pitfall";
          return (
            <Item
              key={i}
              size="xs"
              className="flex-nowrap items-start gap-3 p-0"
              style={{
                opacity: show,
                translate: `${(1 - show) * -15}px 0`,
              }}
            >
              <ItemMedia
                className={cn(
                  "mt-0.5 size-11 rounded-full border-3 text-sm font-bold",
                  current
                    ? pitfall
                      ? "border-figure-vermillion-solid bg-figure-vermillion-solid text-white"
                      : "border-primary bg-primary text-primary-foreground"
                    : "border-figure-gray bg-card text-muted-foreground",
                )}
              >
                {mark}
              </ItemMedia>
              <ItemContent
                className={cn(
                  "text-xl leading-snug break-phrase",
                  current ? "font-bold" : "font-normal text-muted-foreground",
                  pitfall && current && "text-figure-vermillion-text",
                )}
              >
                <div>
                  <Rich text={it.label} />
                </div>
              </ItemContent>
            </Item>
          );
        })}
      </ItemGroup>
      {side ? side(api) : null}
      <div
        className="absolute w-max"
        style={{ left: answerAt.x, top: answerAt.y, translate: "-50% -50%" }}
      >
        <AnswerCard
          p={p(answerStep, 0.2, 0.53)}
          size={answerSize}
          label={answerLabel}
        >
          {answer}
        </AnswerCard>
      </div>
    </SceneFrame>
  );
};

// ───────── 一覧（汎用ルール・まとめ） ─────────
// 枠の付いた行を、ステップごとに 1 行ずつ出す（i 行目はステップ i で出る）。
export const ListScene: React.FC<{
  frame: Frame;
  heading?: string;
  tag?: string;
  items: readonly string[];
}> = ({ frame, heading, tag, items }) => {
  const { p } = useSteps(frame.steps);
  return (
    <SceneFrame {...frame}>
      <div
        className="absolute flex flex-col gap-6"
        style={{ left: 210, right: 210, top: CONTENT.top + 48 }}
      >
        {heading || tag ? (
          <div
            className="flex items-center gap-6"
            style={{ opacity: p(0, 0, 0.47) }}
          >
            {tag ? <NumTag size="lg">{tag}</NumTag> : null}
            {heading ? (
              <div className="text-2xl font-bold">{heading}</div>
            ) : null}
          </div>
        ) : null}
        <ItemGroup className="gap-6">
          {items.map((r, i) => {
            const s = p(Math.min(i, frame.steps.length - 1), 0.2, 0.53);
            return (
              <Item
                key={i}
                variant="outline"
                className="flex-nowrap border-3 border-primary bg-card px-9 py-6"
                style={{ opacity: s, translate: `0 ${(1 - s) * 18}px` }}
              >
                <ItemContent className="text-2xl leading-normal font-bold break-phrase">
                  <div>
                    <Rich text={r} />
                  </div>
                </ItemContent>
              </Item>
            );
          })}
        </ItemGroup>
      </div>
    </SceneFrame>
  );
};

// ───────── 出典と参考資料 ─────────
export const SourcesScene: React.FC<{
  frame: Frame;
  entries: readonly { label: string; title: string; meta?: string }[];
  footer?: readonly string[];
}> = ({ frame, entries, footer = [] }) => {
  const { p } = useSteps(frame.steps);
  return (
    <SceneFrame {...frame}>
      <div
        className="absolute"
        style={{ left: CONTENT.left, right: CONTENT.left, top: CONTENT.top }}
      >
        {entries.map((r, i) => (
          <div
            key={`${r.label}-${r.title}`}
            className={cn(
              "flex items-baseline gap-6 py-2",
              i > 0 && "border-t border-border",
            )}
            style={{ opacity: p(0, 0.2 + i * 0.13, 0.47) }}
          >
            <div className="w-[7em] shrink-0 text-base font-bold text-muted-foreground">
              {r.label}
            </div>
            <div className="flex-1 text-xl font-bold break-phrase">
              {r.title}
            </div>
            {r.meta ? <PageTag>{r.meta}</PageTag> : null}
          </div>
        ))}
        <div
          className="mt-9 flex flex-col gap-1 text-base text-muted-foreground"
          style={{ opacity: p(0, 0.3 + entries.length * 0.13, 0.53) }}
        >
          {footer.map((line) => (
            <div key={line} className="break-phrase">
              <Phrase text={line} />
            </div>
          ))}
        </div>
      </div>
    </SceneFrame>
  );
};

/** まだ書いていないシーン（作業中の仮） */
export const PlaceholderScene: React.FC<{ frame: Frame; sceneKey: string }> = ({
  frame,
  sceneKey,
}) => (
  <SceneFrame {...frame}>
    <div
      {...LAYOUT_PLACEHOLDER}
      className="absolute text-3xl text-muted-foreground"
      style={{ left: CONTENT.left, top: 300 }}
    >
      （{sceneKey} は作成中）
    </div>
  </SceneFrame>
);
