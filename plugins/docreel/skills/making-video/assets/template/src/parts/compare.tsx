// 比べる部品: 2 つを同じ観点の行で並べる（Compare）・よくない例からよい例へ（NgOk）・同じ図の前と後を仕切りで入れ替える（Wipe）。
// 比べる 2 つは、同じ観点を同じ高さにそろえる（目で行き来する量を減らす）。時間は持たない（DESIGN.md の「比べる」）。
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type React from "react";
import { Fragment } from "react";
import { Card } from "@/components/ui/card";
import type { StepApi } from "@/lib/anim";
import { HEIGHT, WIDTH } from "@/lib/config";
import { LAYOUT_IGNORE } from "@/lib/layout";
import {
  type FigureTone,
  mixColor,
  TONE_BORDER,
  TONE_TEXT,
} from "@/lib/palette";
import { cn } from "@/lib/utils";
import type { Rect } from "./focus";
import { Verdict } from "./graphics";
import { Rich } from "./rich";

const body = (b: React.ReactNode) =>
  typeof b === "string" ? <Rich text={b} /> : b;

export type CompareSide = {
  title: string;
  /** 見出しの色。どちらが良い・悪いではない比べ方は blue と gray など、良し悪しを言うときだけ green・vermillion */
  tone?: FigureTone;
};

export type CompareRow = {
  /** 出すステップ */
  step: number;
  /** 観点（左端の列）。省略すると観点の列を作らない（全部の行で省略する） */
  label?: string;
  left: React.ReactNode;
  right: React.ReactNode;
};

/**
 * 2 つを、同じ観点の行で並べて比べる。行は step で 1 行ずつ出る。見出しは headStep で出る。
 * focus に行の番号を渡すと、その行だけを強調し、ほかの行の文字を沈める（字幕がその観点を話す間）
 */
export const Compare: React.FC<{
  api: StepApi;
  left: CompareSide;
  right: CompareSide;
  rows: readonly CompareRow[];
  headStep?: number;
  /** 強調する行の番号（rows の添字）と、その強さ（0→1） */
  focus?: { row: number; p: number };
  /** 観点の列の幅（px） */
  labelWidth?: number;
  className?: string;
  style?: React.CSSProperties;
}> = ({
  api,
  left,
  right,
  rows,
  headStep = 0,
  focus,
  labelWidth = 240,
  className,
  style,
}) => {
  const { p } = api;
  const labeled = rows.some((r) => r.label);
  const head = p(headStep, 0.13, 0.47);
  const sides = [left, right] as const;
  const cell =
    "rounded-xl px-6 py-4 text-2xl leading-snug font-bold ring-1 ring-border break-phrase";
  return (
    <div
      className={cn("grid gap-x-6 gap-y-3", className)}
      style={{
        gridTemplateColumns: labeled
          ? `${labelWidth}px minmax(0, 1fr) minmax(0, 1fr)`
          : "minmax(0, 1fr) minmax(0, 1fr)",
        ...style,
      }}
    >
      {labeled ? <div /> : null}
      {sides.map((s) => (
        <div
          key={s.title}
          className={cn(
            "border-b-4 px-6 pb-2 text-3xl font-bold",
            TONE_BORDER[s.tone ?? "gray"],
            TONE_TEXT[s.tone ?? "neutral"],
          )}
          style={{ opacity: head }}
        >
          {s.title}
        </div>
      ))}
      {rows.map((r, i) => {
        const show = p(r.step, 0.13, 0.47);
        const on = focus && focus.row === i ? focus.p : 0;
        const dim = focus && focus.row !== i ? focus.p : 0;
        const color = mixColor(
          "var(--muted-foreground)",
          dim,
          "var(--foreground)",
        );
        const cellStyle = {
          opacity: show,
          translate: `0 ${(1 - show) * 12}px`,
          color,
          background: mixColor("var(--marker)", on, "var(--card)"),
        };
        return (
          <Fragment key={`${r.step}-${r.label ?? i}`}>
            {labeled ? (
              <div
                className="flex items-center text-xl font-bold text-muted-foreground"
                style={{ opacity: show }}
              >
                {r.label}
              </div>
            ) : null}
            <div className={cell} style={cellStyle}>
              {body(r.left)}
            </div>
            <div className={cell} style={cellStyle}>
              {body(r.right)}
            </div>
          </Fragment>
        );
      })}
    </div>
  );
};

/**
 * よくない例（朱の ✗）から、よい例（緑の ✓）へ。pNg でよくない例が、pOk でよい例が出る。
 * 緑はよい例を見せるステップまで出さない（先に正解の色が見えると、よくない例を考えなくなる）。
 * よい例が出たら、よくない例の文字を沈める
 */
export const NgOk: React.FC<{
  ng: React.ReactNode;
  ok: React.ReactNode;
  pNg: number;
  pOk: number;
  ngLabel?: string;
  okLabel?: string;
  /** row: 左右に並べる（間に矢印）、column: 上下に並べる */
  direction?: "row" | "column";
  className?: string;
  style?: React.CSSProperties;
}> = ({
  ng,
  ok,
  pNg,
  pOk,
  ngLabel = "よくない例",
  okLabel = "よい例",
  direction = "row",
  className,
  style,
}) => {
  const card = (
    kind: "ng" | "ok",
    label: string,
    content: React.ReactNode,
    p: number,
    color?: string,
  ) => (
    <Card
      className={cn(
        "min-w-0 flex-1 flex-row items-start gap-5 px-7 py-6 ring-3",
        kind === "ng" ? "ring-figure-vermillion" : "ring-figure-green",
      )}
      style={{ opacity: p, translate: `0 ${(1 - p) * 12}px` }}
    >
      <Verdict kind={kind} size={51} />
      <div className="flex min-w-0 flex-col gap-2">
        <span
          className={cn(
            "text-lg font-bold",
            kind === "ng"
              ? "text-figure-vermillion-text"
              : "text-figure-green-text",
          )}
        >
          {label}
        </span>
        <div
          className="text-2xl leading-snug font-bold break-phrase"
          style={color ? { color } : undefined}
        >
          {body(content)}
        </div>
      </div>
    </Card>
  );
  return (
    <div
      className={cn(
        "flex gap-6",
        direction === "row" ? "flex-row items-center" : "flex-col",
        className,
      )}
      style={style}
    >
      {card(
        "ng",
        ngLabel,
        ng,
        pNg,
        mixColor("var(--muted-foreground)", pOk, "var(--foreground)"),
      )}
      {direction === "row" ? (
        <HugeiconsIcon
          icon={ArrowRight01Icon}
          size={48}
          strokeWidth={2.4}
          className="shrink-0 text-foreground"
          style={{ opacity: pOk }}
        />
      ) : null}
      {card("ok", okLabel, ok, pOk)}
    </div>
  );
};

/**
 * 同じ場所で、前の図（before）を後の図（after）に、仕切りを左から右へ動かして入れ替える。p = 0 で前、1 で後。
 * 2 つの図は同じ大きさ・同じ位置に描き、変わる所だけが変わるようにする（並べて比べるより、違いが目に付く）。
 * before と after の中身は、ほかの部品と同じく画面の座標で置く。rect は入れ替える範囲（仕切りが動く幅と高さ）。
 * 範囲の左上の上（54px）に「前」「後」の札を出すので、rect.y は図の区画の上端から 54px 以上空ける
 */
export const Wipe: React.FC<{
  rect: Rect;
  p: number;
  before: React.ReactNode;
  after: React.ReactNode;
  beforeLabel?: string;
  afterLabel?: string;
}> = ({ rect, p, before, after, beforeLabel = "前", afterLabel = "後" }) => {
  const t = Math.max(0, Math.min(1, p));
  const moving = t > 0 && t < 1;
  // 動いている間は、切り取った層を配置の検査から外す（clip-path で隠した文字も、検査は見えるものとして数える）
  const layer = moving ? LAYOUT_IGNORE : {};
  const edge = rect.x + t * rect.w;
  const tag = (on: boolean) =>
    cn(
      "rounded-4xl px-3 text-lg font-bold",
      on ? "bg-foreground text-background" : "bg-muted text-muted-foreground",
    );
  return (
    <>
      {t < 1 ? (
        <div {...layer} className="absolute inset-0">
          {before}
        </div>
      ) : null}
      {t > 0 ? (
        <div
          {...layer}
          className="absolute inset-0"
          // 中身は動かさず、見せる範囲だけを動かす。範囲の中は地の色で前の図を覆う
          style={
            moving
              ? {
                  clipPath: `inset(${rect.y}px ${WIDTH - edge}px ${HEIGHT - rect.y - rect.h}px ${rect.x}px)`,
                }
              : undefined
          }
        >
          {moving ? (
            <div
              className="absolute bg-background"
              style={{
                left: rect.x,
                top: rect.y,
                width: rect.w,
                height: rect.h,
              }}
            />
          ) : null}
          {after}
        </div>
      ) : null}
      {moving ? (
        // 仕切りは範囲の左端に置き、translate で動かす（left を動かすと画素の境目で段々に動く）
        <div
          {...LAYOUT_IGNORE}
          className="absolute w-1.5 rounded-full bg-foreground"
          style={{
            left: rect.x - 4.5,
            top: rect.y,
            height: rect.h,
            translate: `${t * rect.w}px 0`,
          }}
        />
      ) : null}
      <div
        className="absolute flex gap-3"
        style={{ left: rect.x, top: rect.y - 54, opacity: moving ? 0 : 1 }}
      >
        <span className={tag(t < 0.5)}>{beforeLabel}</span>
        <span className={tag(t >= 0.5)}>{afterLabel}</span>
      </div>
    </>
  );
};
