// 動画を書き出し、音量を YouTube 向けにそろえ、概要欄のチャプターを作る。
//   npm run render -- <slug>
// 出力: out/<slug>.mp4（公開用。音量を YouTube 向けにそろえたもの）・out/<slug>-description.txt
// 書き出したままの動画は out/<slug>.render.mp4 に置き、音量の仕上げが済んだら消す（仕上げに失敗したときは、やり直せるように残す）。
// Remotion の Node API で書き出す（npx を通さない。並列数は src/lib/config.ts の RENDER_CONCURRENCY）。進み具合は 10% ごとに 1 行だけ出す。
// 会社で使うときは、環境変数 REMOTION_LICENSE_KEY にライセンスキーを入れる（Remotion 公式の remotion-license スキル）。
// MacBook の蓋を閉じたまま（画面が無いまま）書き出すときは、DOCREEL_CHROME_MODE=chrome-for-testing を付ける（scripts/load.ts の chromeMode）。
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { RENDER_CONCURRENCY } from "../src/lib/config.ts";
import {
  bundleProject,
  chromeMode,
  clock,
  loadVideo,
  ROOT,
  withBrowserHint,
} from "./load.ts";

const v = await loadVideo(process.argv[2], "npm run render -- <slug>");
if (!v.voiced) {
  console.error(
    `音声がまだありません。先に npm run voice -- ${v.slug} で読み上げを作ってください。`,
  );
  process.exit(1);
}
const started = Date.now();
const elapsed = () => `${((Date.now() - started) / 60000).toFixed(1)} 分`;
const raw = path.join(ROOT, "out", `${v.slug}.render.mp4`);
const out = path.join(ROOT, "out", `${v.slug}.mp4`);
mkdirSync(path.dirname(out), { recursive: true });

const serveUrl = await bundleProject();
const composition = await withBrowserHint(
  selectComposition({
    serveUrl,
    chromeMode: chromeMode(),
    id: v.slug,
    logLevel: "error",
  }),
);
console.log(
  `書き出し: ${v.slug}（${clock(composition.durationInFrames)}・${composition.durationInFrames} フレーム）`,
);
let shown = -1;
await withBrowserHint(
  renderMedia({
    chromeMode: chromeMode(),
    composition,
    serveUrl,
    codec: "h264",
    outputLocation: raw,
    imageFormat: "jpeg",
    concurrency: RENDER_CONCURRENCY,
    overwrite: true,
    logLevel: "error",
    licenseKey: process.env.REMOTION_LICENSE_KEY ?? null,
    onProgress: ({ progress }) => {
      const step = Math.floor(progress * 10);
      if (step > shown) {
        shown = step;
        console.log(`  ${step * 10}%（${elapsed()}）`);
      }
    },
  }),
);

execFileSync("sh", [path.join(ROOT, "scripts/master.sh"), raw, out], {
  stdio: "inherit",
});
rmSync(raw);
// 0.3.0 までの雛形は、公開用を out/<slug>-master.mp4 に書いていた。古い公開用が残っていれば消す
rmSync(path.join(ROOT, "out", `${v.slug}-master.mp4`), { force: true });
execFileSync(
  process.execPath,
  [path.join(ROOT, "scripts/chapters.ts"), v.slug],
  {
    stdio: "inherit",
  },
);
console.log(`公開用: out/${v.slug}.mp4（全体 ${elapsed()}）`);
