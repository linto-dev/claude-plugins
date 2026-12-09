// 伏せて後で見せる部品: 答えを伏せておき、予想させてから見せる（Reveal）・動画が答える問いを札にして残し、答えたら印を付ける（OpenQuestion）。
// どちらも時間を持たない。進み（0→1）をシーンが useSteps() の p で渡す（DESIGN.md の「問いと答え」）。
import { Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type React from "react";
import { Card } from "@/components/ui/card";
import { mixColor } from "@/lib/palette";
import { cn } from "@/lib/utils";
import { Verdict } from "./graphics";
import { Rich } from "./rich";

const body = (b: React.ReactNode) =>
  typeof b === "string" ? <Rich text={b} /> : b;

/** 見せる途中だけかける ぼかしの強さ（px）。止まっている間はかけない（ぼかしは書き出しを遅くする） */
const REVEAL_BLUR = 9;

/**
 * 中身を伏せておき、p（0→1）で見せる。伏せている間は、中身と同じ大きさの「？」の札を置く（中身は見えない）。
 * 予想させてから見せるときに使う: 問いを出すステップ → 考える間（台本の hold）→ 見せるステップで p を渡す。
 * 中身は最初から置いておくので、見せても周りの配置は動かない
 */
export const Reveal: React.FC<{
  p: number;
  children: React.ReactNode;
  /** 伏せている札に出す文字 */
  label?: string;
  /** 札の下に添える一言（「予想してから続きを」など） */
  hint?: string;
  /** 見せる途中に、ぼかしから焦点を合わせる */
  blur?: boolean;
  className?: string;
  style?: React.CSSProperties;
}> = ({ p, children, label = "？", hint, blur = true, className, style }) => {
  const t = Math.max(0, Math.min(1, p));
  const moving = t > 0 && t < 1;
  return (
    <div className={cn("relative", className)} style={style}>
      <div
        style={{
          // 伏せている間は中身を描かない（opacity 0 では、配置の検査が文字として数えない）
          opacity: t,
          filter:
            blur && moving ? `blur(${(1 - t) * REVEAL_BLUR}px)` : undefined,
          scale: moving ? String(1.02 - 0.02 * t) : undefined,
        }}
      >
        {children}
      </div>
      {t < 1 ? (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-xl border-3 border-dashed border-figure-gray bg-muted"
          style={{ opacity: 1 - t }}
        >
          <span className="text-5xl leading-none font-bold text-muted-foreground">
            {label}
          </span>
          {hint ? (
            <span className="text-lg font-bold text-muted-foreground">
              {hint}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

/**
 * 動画（または章）が答える問いの札。p で出てくる。answered（0→1）で「？」が緑の ✓ に替わり、「答えた」の印が付く。
 * 問いを出したシーンから答えるシーンまで、同じ位置に置き続ける（途中のシーンでは answered = 0）
 */
export const OpenQuestion: React.FC<{
  text: React.ReactNode;
  p: number;
  answered?: number;
  label?: string;
  doneLabel?: string;
  className?: string;
  style?: React.CSSProperties;
}> = ({
  text,
  p,
  answered = 0,
  label = "問い",
  doneLabel = "答えた",
  className,
  style,
}) => {
  const a = Math.max(0, Math.min(1, answered));
  return (
    <Card
      className={cn(
        "flex-row items-center gap-5 px-6 py-4 ring-3",
        // 枠の色: 問いのうちは淡い灰、答えたら緑（Box の hi と同じく半ばで切り替え、地の色で移る）
        a > 0.5 ? "ring-figure-green" : "ring-border",
        className,
      )}
      style={{
        opacity: p,
        translate: `0 ${(1 - p) * 12}px`,
        background: mixColor("var(--figure-green-tint)", a, "var(--card)"),
        ...style,
      }}
    >
      {/* 「？」と ✓ を同じ位置に重ねて、入れ替える */}
      <span className="relative inline-flex shrink-0">
        <span style={{ opacity: 1 - a }}>
          <Verdict kind="unknown" size={45} />
        </span>
        <span className="absolute inset-0" style={{ opacity: a }}>
          <Verdict kind="ok" size={45} />
        </span>
      </span>
      <div className="flex flex-col gap-1">
        <span className="text-base font-bold text-muted-foreground">
          {label}
        </span>
        <span className="text-2xl leading-snug font-bold break-phrase">
          {body(text)}
        </span>
      </div>
      {a > 0 ? (
        <span
          className="inline-flex shrink-0 items-center gap-1 text-lg font-bold whitespace-nowrap text-figure-green-text"
          style={{ opacity: a }}
        >
          <HugeiconsIcon icon={Tick02Icon} size={27} strokeWidth={2.6} />
          {doneLabel}
        </span>
      ) : null}
    </Card>
  );
};
