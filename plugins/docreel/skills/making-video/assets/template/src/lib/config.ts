// 動画の画面の大きさとフレームレート・画面の区画・書き出しの並列数。src/Root.tsx の <Composition>・シーンの部品と、scripts/ の計算が使う。
// node からも読むので、このファイルは "@/" の別名と JSX を使わない（src/lib/timing.ts・timeline.ts・step.ts・layout.ts も同じ）。
export const WIDTH = 1920;
export const HEIGHT = 1080;
export const FPS = 30;

/**
 * 画面の区画（1920×1080 の px）。DESIGN.md の「画面の区画」。
 * 図は content に置く（CONTENT として parts/frame.tsx から使う）。safe はタイトルセーフ（左右 96px・上下 54px の内側）で、表紙のように画面全体を使うシーンの区画。
 * 配置の検査（npm run check-layout）は、要素がどの区画に属するかを data-layout-area で知り、この範囲に収まるかを測る。
 */
export const AREAS = {
  head: { top: 54, bottom: 177, left: 96, right: 1824 },
  content: { top: 177, bottom: 831, left: 96, right: 1824 },
  // 字幕は上端の区切り線の 21px 下から。下端は、長い字幕（text-2xl で 3 行）がタイトルセーフに収まる位置
  caption: { top: 843, bottom: 1026, left: 108, right: 1812 },
  safe: { top: 54, bottom: 1026, left: 96, right: 1824 },
} as const;
export type AreaName = keyof typeof AREAS;

/** 書き出し・配置の検査の並列数（CPU のスレッド数に対する割合）。Remotion の既定（半分）より 3 割ほど速い */
export const RENDER_CONCURRENCY = "80%";
