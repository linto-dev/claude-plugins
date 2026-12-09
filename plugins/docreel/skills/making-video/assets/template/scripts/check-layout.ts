// 書き出す前に、全シーンの配置を機械で検査する（画像は見ない・残さない）。
//   npm run check-layout -- <slug> [scene...] [--save]
// 各ステップの動きが落ち着いた時点（ステップの 75%）のフレームを、本番と同じコンポジションで描き、
// 動画の中で DOM を測った結果（src/lib/layout.ts）を集める。測るもの: 区画の外・文字の切れ・箱からのはみ出し・
// 文字どうしの重なり・線や箱の縁にかかる文字・21px 未満の文字・字体の読み込み・仮のシーン。
// 指摘があれば終了コード 1。全部の指摘は out/layout-<slug>.json に書く。
// --save を付けると、指摘のあったフレームを out/layout/<slug>/<シーン>-<ステップ>.jpg に残す（見ないと直し方が分からないときだけ）。
// MacBook の蓋を閉じたまま（画面が無いまま）動かすときは、DOCREEL_CHROME_MODE=chrome-for-testing を付ける（scripts/load.ts の chromeMode）。
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { renderFrames, selectComposition } from "@remotion/renderer";
import { FPS, RENDER_CONCURRENCY } from "../src/lib/config.ts";
import {
  ISSUE_LABEL,
  LAYOUT_LOG,
  LAYOUT_PROP,
  type LayoutIssue,
  type LayoutReport,
} from "../src/lib/layout.ts";
import { buildTimeline } from "../src/lib/timeline.ts";
import { stepFrames, stepStarts } from "../src/lib/timing.ts";
import {
  bundleProject,
  chromeMode,
  loadVideo,
  ROOT,
  withBrowserHint,
} from "./load.ts";

const args = process.argv.slice(2);
const save = args.includes("--save");
const [slugArg, ...keys] = args.filter((a) => !a.startsWith("--"));
const v = await loadVideo(
  slugArg,
  "npm run check-layout -- <slug> [scene...] [--save]",
);
const unknown = keys.filter((k) => !v.PLAN.some((p) => p.key === k));
if (unknown.length) {
  console.error(`plan.ts に無いシーン: ${unknown.join(", ")}`);
  process.exit(1);
}

// 動画本体と同じ尺（音声が無ければ字幕の長さ）で、各シーン・各ステップの時点を出す
const timeline = buildTimeline(v.PLAN, v.steps, FPS);
type Sample = { frame: number; key: string; step: number };
const samples: Sample[] = [];
for (const s of timeline.scenes) {
  const key = s.plan.key;
  if (keys.length && !keys.includes(key)) continue;
  const steps = v.steps[key];
  const { starts } = stepStarts(steps, FPS);
  // 前後のシーンとの切り替えの最中は避ける
  const lo = s.index > 0 ? timeline.transition + 2 : 0;
  const hi =
    s.frames -
    1 -
    (s.index < timeline.scenes.length - 1 ? timeline.transition + 2 : 0);
  const at = (f: number) => s.from + Math.max(lo, Math.min(hi, f));
  if (steps.length === 1) {
    // 1 ステップだけのシーンは、始め・中ほど・終わりの 3 時点
    for (const f of [Math.round(1.3 * FPS), Math.round(s.frames / 2), hi])
      samples.push({ frame: at(f), key, step: 0 });
  } else {
    steps.forEach((st, i) => {
      const len = stepFrames(st, FPS, i === steps.length - 1);
      const f =
        starts[i] + Math.min(len - 4, Math.max(70, Math.round(len * 0.75)));
      samples.push({ frame: at(f), key, step: i });
    });
  }
}
const frames = [...new Set(samples.map((s) => s.frame))].sort((a, b) => a - b);

const started = Date.now();
const serveUrl = await bundleProject();
const inputProps = { [LAYOUT_PROP]: true };
const composition = await withBrowserHint(
  selectComposition({
    serveUrl,
    chromeMode: chromeMode(),
    id: v.slug,
    inputProps,
    logLevel: "error",
  }),
);
if (composition.durationInFrames !== timeline.total)
  console.warn(
    `動画の長さ（${composition.durationInFrames}f）と計算（${timeline.total}f）が違います。voice.ts と script.ts を確かめてください。`,
  );

const reports = new Map<number, LayoutIssue[]>();
const buffers = new Map<number, Buffer>();
await withBrowserHint(
  renderFrames({
    chromeMode: chromeMode(),
    composition,
    serveUrl,
    inputProps,
    frames,
    outputDir: null,
    imageFormat: "jpeg",
    jpegQuality: 70,
    scale: save ? 0.5 : 0.25,
    muted: true,
    concurrency: RENDER_CONCURRENCY,
    logLevel: "error",
    onStart: () => {},
    onFrameUpdate: () => {},
    onFrameBuffer: (buffer, frame) => {
      if (save) buffers.set(frame, buffer);
    },
    onBrowserLog: (log) => {
      if (!log.text.startsWith(LAYOUT_LOG)) return;
      const r = JSON.parse(log.text.slice(LAYOUT_LOG.length)) as LayoutReport;
      reports.set(r.frame, r.issues);
    },
  }),
);

// シーンごとに、同じ指摘は最初に出たステップだけにまとめる
type Finding = LayoutIssue & { key: string; step: number; frame: number };
const findings: Finding[] = [];
const seen = new Set<string>();
const missing: Sample[] = [];
for (const s of samples) {
  const issues = reports.get(s.frame);
  if (!issues) {
    missing.push(s);
    continue;
  }
  for (const i of issues) {
    const id = `${s.key}|${i.kind}|${i.text}|${i.other ?? ""}`;
    if (seen.has(id)) continue;
    seen.add(id);
    findings.push({ ...i, key: s.key, step: s.step, frame: s.frame });
  }
}

mkdirSync(path.join(ROOT, "out"), { recursive: true });
writeFileSync(
  path.join(ROOT, `out/layout-${v.slug}.json`),
  `${JSON.stringify({ slug: v.slug, frames: frames.length, findings }, null, 2)}\n`,
);
if (save) {
  const dir = path.join(ROOT, "out/layout", v.slug);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const f of findings) {
    const buf = buffers.get(f.frame);
    if (buf) writeFileSync(path.join(dir, `${f.key}-${f.step}.jpg`), buf);
  }
}

const scenes = new Set(samples.map((s) => s.key)).size;
const sec = Math.round((Date.now() - started) / 1000);
console.log(
  `配置の検査: ${scenes} シーン・${frames.length} フレーム（${sec} 秒）`,
);
if (missing.length) {
  console.error(
    `測れなかったフレーム ${missing.length} 件（${missing
      .slice(0, 5)
      .map((s) => `${s.key}-${s.step}`)
      .join(
        "・",
      )}）。src/lib/video.tsx の LayoutProbe と、シーンの描画の失敗を確かめてください。`,
  );
}
if (!findings.length && !missing.length) {
  console.log("指摘なし");
  process.exit(0);
}
if (findings.length) {
  const SHOW = 60;
  console.log(`指摘 ${findings.length} 件\n`);
  console.log("| シーン | ステップ | 何が | 文字 | 相手 | 位置 x,y,幅,高さ |");
  console.log("| --- | --- | --- | --- | --- | --- |");
  for (const f of findings.slice(0, SHOW))
    console.log(
      `| ${f.key} | ${f.step} | ${ISSUE_LABEL[f.kind]} | ${f.text} | ${f.other ?? ""} | ${f.rect.join(",")} |`,
    );
  if (findings.length > SHOW) console.log(`…ほか ${findings.length - SHOW} 件`);
  console.log(`\n全部: out/layout-${v.slug}.json`);
  if (save) console.log(`フレーム: out/layout/${v.slug}/`);
}
process.exit(1);
