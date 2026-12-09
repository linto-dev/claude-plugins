// 今どこにいるかを示す部品: 右上の章の位置（SceneFrame が出す）と、章の終わりの「次の章」の札。
// 動画全体の時間の帯は作らない（YouTube のプレーヤーの再生位置のバーと重なる）。章の単位で位置を示す（DESIGN.md の「今どこかを示す」）。
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type React from "react";
import { Card } from "@/components/ui/card";
import { AREAS } from "@/lib/config";
import { layoutArea } from "@/lib/layout";
import { Phrase } from "@/lib/phrase";
import type { ChapterPos } from "@/lib/timeline";
import { cn } from "@/lib/utils";

/** 章の帯の幅の合計（章が多いときは 1 本を細くする） */
const RAIL_WIDTH = 330;
const SEG_MAX = 54;
const SEG_MIN = 15;
const SEG_GAP = 6;

/**
 * 右上の章の位置（「2 / 5」と、章の数だけの短い帯）。済んだ章は灰、今の章は黒、先の章は淡い灰。
 * fill（0→1）で今の章の帯が左から満ちる（章の頭のシーンで動かす。ほかのシーンは 1）
 */
export const ChapterRail: React.FC<{
  pos: ChapterPos;
  top: number;
  opacity: number;
  fill?: number;
}> = ({ pos, top, opacity, fill = 1 }) => {
  const seg = Math.max(
    SEG_MIN,
    Math.min(SEG_MAX, (RAIL_WIDTH - SEG_GAP * (pos.total - 1)) / pos.total),
  );
  return (
    <div
      {...layoutArea("head")}
      className="absolute flex items-center gap-3"
      style={{ right: AREAS.head.left, top, opacity }}
    >
      <span className="text-lg font-bold whitespace-nowrap text-muted-foreground tabular-nums">
        {pos.index} / {pos.total}
      </span>
      <div className="flex items-center" style={{ gap: SEG_GAP }}>
        {pos.names.map((name, i) => {
          const n = i + 1;
          return (
            <div
              key={`${n}-${name}`}
              className={cn(
                "relative h-1.5 overflow-hidden rounded-full",
                n < pos.index ? "bg-figure-gray" : "bg-border",
              )}
              style={{ width: seg }}
            >
              {n === pos.index ? (
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-primary"
                  style={{ width: `${Math.max(0, Math.min(1, fill)) * 100}%` }}
                />
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
};

/**
 * 章の終わりの「次の章」の札（図の区画の右下）。字幕が次の章に触れるステップで p を渡す。
 * title は frame.chapters?.next（次の章の名前）を渡す。最後の章では出さない
 */
export const UpNext: React.FC<{
  title: string | undefined;
  p: number;
  label?: string;
}> = ({ title, p, label = "次は" }) => {
  if (!title) return null;
  return (
    <Card
      className="absolute flex-row items-center gap-4 px-6 py-4 ring-3 ring-primary"
      style={{
        right: AREAS.content.left,
        bottom: 1080 - AREAS.content.bottom + 6,
        maxWidth: 840,
        opacity: p,
        translate: `${(1 - p) * 18}px 0`,
      }}
    >
      <span className="text-base font-bold whitespace-nowrap text-muted-foreground">
        {label}
      </span>
      <span className="text-2xl leading-snug font-bold break-phrase">
        <Phrase text={title} />
      </span>
      <HugeiconsIcon
        icon={ArrowRight01Icon}
        size={39}
        strokeWidth={2.2}
        className="shrink-0 text-foreground"
      />
    </Card>
  );
};
