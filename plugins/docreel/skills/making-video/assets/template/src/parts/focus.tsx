// 注目させる部品: 図の一部に寄る（Camera）・字幕が指す要素だけを強調してほかを沈める（focusOf）・主題の数字を大きく見せる（StatFocus）。
// どれも時間を持たない。進み（0→1）をシーンが useSteps() の p・between・only で渡す（DESIGN.md の「注目させる」）。
import type React from "react";
import { interpolate } from "remotion";
import type { StepApi } from "@/lib/anim";
import { AREAS, HEIGHT, WIDTH } from "@/lib/config";
import { LAYOUT_CAMERA } from "@/lib/layout";
import { mixColor, TONE_TEXT, type Tone } from "@/lib/palette";
import { TEXT_SIZE } from "@/lib/text";
import { cn } from "@/lib/utils";
import { Place } from "./graphics";

/** 1920×1080 の画面の矩形 */
export type Rect = { x: number; y: number; w: number; h: number };

/** 寄る倍率の上限の既定と、上げてよい上限（DESIGN.md の「動き」。大きな拡大は乗り物酔いのような症状を招きやすい） */
const CAMERA_MAX = 1.3;
const CAMERA_LIMIT = 1.6;

/**
 * 図の一部に寄る。children は画面の座標（1920×1080）のまま置く。
 * amount = 0 で全体、1 で target が図の区画（CONTENT）の中心に来るまで寄る。倍率は max（既定 1.3、上限 1.6）と、
 * target が区画に収まる倍率の小さい方。区画の外は切る（配置の検査は、枠で切った文字・箱・線を測らない）。
 * 寄るのは話している所を見せるときだけ。寄ったら、その話を終えるまで留める（例: amount={p(2, 0.2, 0.7) * (1 - p(4, 0, 0.7))}）
 */
export const Camera: React.FC<{
  target: Rect;
  amount: number;
  max?: number;
  children: React.ReactNode;
}> = ({ target, amount, max = CAMERA_MAX, children }) => {
  const c = AREAS.content;
  const w = c.right - c.left;
  const h = c.bottom - c.top;
  const t = Math.max(0, Math.min(1, amount));
  const fit = Math.max(
    1,
    Math.min(max, CAMERA_LIMIT, w / target.w, h / target.h),
  );
  // 倍率は見た目の速さがそろうように補間する（大きくなるほど速く見えるのを防ぐ。Remotion の perceptual-scale）
  const s = interpolate(t, [0, 1], [1, fit], { output: "perceptual-scale" });
  // 区画の中心を原点に拡大し、target の中心を区画の中心へ運ぶ。注目点を中心から target へ直線で動かし、
  // 移動量を倍率から決める（移動量を別に補間すると、target が中心からずれた弧を描く）
  const cx = (c.left + c.right) / 2;
  const cy = (c.top + c.bottom) / 2;
  const tx = (cx - (target.x + target.w / 2)) * s * t;
  const ty = (cy - (target.y + target.h / 2)) * s * t;
  const zoomed = t > 0;
  return (
    <div
      {...LAYOUT_CAMERA}
      // 寄っていないときは切らず、変形もしない（ふつうに置いたときと同じ絵にし、配置の検査も同じにする）
      className={cn("absolute", zoomed && "overflow-hidden")}
      style={{ left: c.left, top: c.top, width: w, height: h }}
    >
      <div
        className="absolute"
        style={{
          left: -c.left,
          top: -c.top,
          width: WIDTH,
          height: HEIGHT,
          ...(zoomed
            ? {
                transformOrigin: `${cx}px ${cy}px`,
                scale: s,
                translate: `${tx}px ${ty}px`,
                // 動いている間だけ、ごくわずかに傾ける。軸に沿った変形では Chrome が文字を整数の画素にそろえ、
                // ゆっくり寄ると文字が 1px ずつ跳ねて見える
                rotate: t < 1 ? "0.01deg" : undefined,
              }
            : null),
        }}
      >
        {children}
      </div>
    </div>
  );
};

/**
 * 字幕が指す要素を強調し、ほかを沈める。map はステップの番号 → そのステップで指す要素のキー（複数可）。
 * - hi(key): その要素を指している間 1（Box の hi などに渡す）。続くステップで同じ要素を指すと、途中で消えない
 * - dim(key): ほかの要素を指している間 1
 * - text(key): 沈めた要素の文字の色（opacity ではなく色で薄くする。DESIGN.md の「色」）
 * 例: const fx = focusOf(api, { 0: "input", 1: "fn", 2: ["fn", "value"] })
 */
export const focusOf = <K extends string>(
  api: StepApi,
  map: Partial<Record<number, K | readonly K[]>>,
  delay = 0.2,
) => {
  const n = api.starts.length;
  const keysAt = (i: number): readonly K[] => {
    const v = map[i];
    if (v === undefined) return [];
    return typeof v === "string" ? [v as K] : (v as readonly K[]);
  };
  const all = [
    ...new Set(Array.from({ length: n }, (_, i) => keysAt(i)).flat()),
  ];
  const hi = (key: K) => {
    let v = 0;
    for (let i = 0; i < n; i++) {
      if (!keysAt(i).includes(key) || keysAt(i - 1).includes(key)) continue;
      let j = i;
      while (j + 1 < n && keysAt(j + 1).includes(key)) j++;
      v = Math.max(v, api.between(i, j + 1 < n ? j + 1 : null, delay));
    }
    return v;
  };
  const any = () => Math.max(0, ...all.map(hi));
  const dim = (key: K) => Math.max(0, any() - hi(key));
  const text = (key: K) =>
    mixColor("var(--muted-foreground)", dim(key), "var(--foreground)");
  return { hi, dim, text };
};

const formatNumber = (v: number, digits: number) =>
  new Intl.NumberFormat("ja-JP", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(v);

/**
 * 主題の数字を大きく見せる（見出し・数字・単位・出典の注記）。p で出てくる。count で 0 から数え上げる。
 * 動画の主題に関わる数字だけに使う（目を引くためだけの数字は理解を下げる）。集中線や点滅は付けない
 */
export const StatFocus: React.FC<{
  value: number;
  p: number;
  x: number;
  y: number;
  anchor?: React.ComponentProps<typeof Place>["anchor"];
  unit?: string;
  label?: string;
  note?: string;
  digits?: number;
  count?: boolean;
  size?: "6xl" | "7xl" | "8xl";
  tone?: Tone;
}> = ({
  value,
  p,
  x,
  y,
  anchor = "center",
  unit,
  label,
  note,
  digits = 0,
  count = false,
  size = "8xl",
  tone = "neutral",
}) => {
  const t = Math.max(0, Math.min(1, p));
  const final = formatNumber(value, digits);
  const shown = count ? formatNumber(value * t, digits) : final;
  return (
    <Place
      x={x}
      y={y}
      anchor={anchor}
      opacity={t}
      style={{ scale: String(0.94 + 0.06 * t) }}
    >
      <div className="flex flex-col items-center gap-3 text-center">
        {label ? (
          <div className="text-2xl font-bold whitespace-nowrap text-muted-foreground">
            {label}
          </div>
        ) : null}
        <div className="flex items-baseline gap-3 font-bold whitespace-nowrap">
          {/* 数え上げで桁と区切りが増えても幅を変えない（最後の値を見えないまま重ねて幅を取り、右にそろえる） */}
          <span
            className={cn(
              "inline-grid justify-items-end leading-none tabular-nums",
              TEXT_SIZE[size],
              TONE_TEXT[tone],
            )}
          >
            <span className="invisible col-start-1 row-start-1" aria-hidden>
              {final}
            </span>
            <span className="col-start-1 row-start-1">{shown}</span>
          </span>
          {unit ? <span className="text-4xl">{unit}</span> : null}
        </div>
        {note ? (
          <div className="text-base text-muted-foreground">{note}</div>
        ) : null}
      </div>
    </Place>
  );
};
