// 書き出す前に、全シーンの配置を機械で検査する（画像は見ない・残さない）。
//   npm run check-layout -- <slug> [scene...] [--save]
// 各ステップの動きが落ち着いた時点（ステップの 75%）のフレームを、本番と同じコンポジションで描き、
// 動画の中で DOM を測った結果（src/lib/layout.ts）を集める。測るもの: 区画の外・文字の切れ・箱からのはみ出し・
// 文字どうしの重なり・線や箱の縁にかかる文字・21px 未満の文字・字体の読み込み・仮のシーン。
// あわせて、各ステップの話し始めの時点も描き、画面を切り替えるステップで、前の図が消えきる前や次の図が出る前に話し始めていないかを見る。
// 指摘があれば終了コード 1。全部の指摘は out/layout-<slug>.json に書く。
// --save を付けると、指摘のあったフレームを out/layout/<slug>/<シーン>-<ステップ>-<フレーム>.jpg に残す（見ないと直し方が分からないときだけ）。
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
import {
  stepFrames,
  stepStarts,
  toFrames,
  voiceDelayOf,
} from "../src/lib/timing.ts";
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

// 動画本体と同じ尺（音声が無ければ字幕の長さ）で、各シーン・各ステップの時点を出す。
// 各ステップで、動きが落ち着いた時点（ステップの 75%）と、話し始め（2 つ目のステップから。声のあるステップだけ）を測る。
// 話し始めの時点は、配置ではなく、画面の切り替えの途中で話し始めていないかを見るために測る（2026-12-22）
const timeline = buildTimeline(v.PLAN, v.steps, FPS);
type Sample = {
  frame: number;
  key: string;
  step: number;
  /** settled: 動きが落ち着いた時点。voice: 話し始め（配置は測らず、文字の濃さだけを使う） */
  at: "settled" | "voice";
};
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
      samples.push({ frame: at(f), key, step: 0, at: "settled" });
  } else {
    steps.forEach((st, i) => {
      const len = stepFrames(st, FPS, i === steps.length - 1);
      const f =
        starts[i] + Math.min(len - 4, Math.max(70, Math.round(len * 0.75)));
      samples.push({ frame: at(f), key, step: i, at: "settled" });
      if (i > 0 && st.voice)
        samples.push({
          frame: at(starts[i] + toFrames(voiceDelayOf(st), FPS)),
          key,
          step: i,
          at: "voice",
        });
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
const textsAt = new Map<number, Record<string, number>>();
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
      textsAt.set(r.frame, r.texts ?? {});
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
  // 話し始めの時点は、話し始めの検査（下）だけに使う
  if (s.at === "voice") continue;
  for (const i of issues) {
    const id = `${s.key}|${i.kind}|${i.text}|${i.other ?? ""}`;
    if (seen.has(id)) continue;
    seen.add(id);
    findings.push({ ...i, key: s.key, step: s.step, frame: s.frame });
  }
}

// 話し始めの検査。前のステップで出ていた文字の半分以上（2 つ以上）が、このステップで消えるなら、画面を切り替えるステップとみなす
// （図の中の値や札が言葉に合わせて変わるだけのステップは、切り替えとみなさない）。
// 話し始めた時点で、消える文字がまだ残っているか、前のステップに無かった文字が 1 つも出ていなければ指摘する。
// 数字だけの文字（時刻・値・番号の札）は数えない。値が変わるだけで、図は替わらない
// （台本のそのステップに wait を書き、切り替えが終わってから話す。DESIGN.md の「話し始め」）
const SHOWN = 0.5;
const LEFT = 0.1;
const NUMERIC = /^[\d\s:.,/%+\-\u2212]+$/u;
const sampleOf = (key: string, step: number, at: Sample["at"]) =>
  samples.find((x) => x.key === key && x.step === step && x.at === at);
for (const s of samples) {
  if (s.at !== "voice") continue;
  const prev = sampleOf(s.key, s.step - 1, "settled");
  const settled = sampleOf(s.key, s.step, "settled");
  const before = prev && textsAt.get(prev.frame);
  const after = settled && textsAt.get(settled.frame);
  const voice = textsAt.get(s.frame);
  if (!before || !after || !voice) continue;
  const shown = (m: Record<string, number>) =>
    Object.keys(m).filter((t) => m[t] >= SHOWN && !NUMERIC.test(t));
  const old = new Set(shown(before));
  const now = new Set(shown(after));
  const gone = [...old].filter((t) => !now.has(t));
  if (gone.length < 2 || gone.length < old.size * 0.5) continue;
  const fresh = [...now].filter((t) => !old.has(t));
  const left = gone.filter((t) => (voice[t] ?? 0) >= LEFT);
  // 次の図: 落ち着いた時点の新しい文字か、話し始めの時点で出ている新しい文字（話している間に出て消える知らせなど）
  const notYet = fresh.length > 0 && !shown(voice).some((t) => !old.has(t));
  if (!left.length && !notYet) continue;
  findings.push({
    kind: "switch",
    text: left.length ? left[0] : fresh[0],
    other: left.length ? "前の図がまだ消えていない" : "次の図がまだ出ていない",
    rect: [0, 0, 0, 0],
    key: s.key,
    step: s.step,
    frame: s.frame,
  });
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
    if (buf)
      writeFileSync(path.join(dir, `${f.key}-${f.step}-${f.frame}.jpg`), buf);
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
