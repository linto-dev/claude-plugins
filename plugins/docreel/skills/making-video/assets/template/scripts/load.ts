// scripts/ が共通で使う、動画のフォルダ（src/videos/<slug>/）の読み込み。
import { existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { bundle } from "@remotion/bundler";
import { FPS } from "../src/lib/config.ts";
import type { Step } from "../src/lib/step.ts";
import {
  buildTimeline,
  type PlanEntry,
  type VideoMeta,
  type VoiceSeconds,
  withSceneWaits,
  withVoice,
} from "../src/lib/timeline.ts";
import { withProjectBundler } from "./bundle.ts";

export const ROOT = path.resolve(import.meta.dirname, "..");

/** 書き出しと配置の検査に使うブラウザを選ぶ環境変数 */
const CHROME_MODE_ENV = "DOCREEL_CHROME_MODE";
type ChromeMode = "headless-shell" | "chrome-for-testing";

/**
 * 書き出しと配置の検査に使うブラウザ（Remotion の chromeMode）。既定は Chrome Headless Shell（速い）。
 * DOCREEL_CHROME_MODE=chrome-for-testing で Chrome for Testing にする（蓋を閉じたまま動かすとき）。書き出しは約 5 倍、
 * 配置の検査は約 2 倍遅い（初回に node_modules/.remotion/ へ落とす。展開して約 390 MB）。selectComposition・renderMedia・renderFrames に渡す
 */
export const chromeMode = (): ChromeMode => {
  const v = process.env[CHROME_MODE_ENV];
  if (!v || v === "headless-shell") return "headless-shell";
  if (v === "chrome-for-testing") return v;
  console.error(
    `${CHROME_MODE_ENV} は headless-shell か chrome-for-testing にしてください（今の値: ${v}）。`,
  );
  process.exit(1);
};

/**
 * ブラウザがページを読み込めずに止まったとき（root の読み込みの待ちが時間切れ）、理由と直し方を出して終える。
 * macOS で画面が無いとき（MacBook の蓋を閉じ、外部ディスプレイも無いとき）、Remotion の Chrome Headless Shell
 * はこうなる（Remotion 4.0.547・Chrome 158 で、蓋を閉じていた間に起きた。同じ間、インストール済みの Chrome は止まらなかった。
 * Chrome for Testing は同じく画面を持つ Chrome なので切り替え先にしたが、蓋を閉じた状態ではまだ試していない）。ほかの失敗はそのまま投げる
 */
export const withBrowserHint = async <T>(task: Promise<T>): Promise<T> => {
  try {
    return await task;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!/root component to load/.test(message)) throw error;
    console.error(
      [
        "ブラウザがページを読み込めずに止まりました（root の読み込みの待ちが時間切れ）。",
        chromeMode() === "headless-shell" && process.platform === "darwin"
          ? [
              "macOS では、画面が無い状態（MacBook の蓋を閉じ、外部ディスプレイも無い）だと、Chrome Headless Shell がこうなることがあります。",
              "- 蓋を開けて（外部ディスプレイをつないで）、もう一度動かす",
              `- 蓋を閉じたまま動かすなら、${CHROME_MODE_ENV}=chrome-for-testing を付けて動かす（書き出しは約 5 倍遅い。初回に Chrome for Testing を落とす）`,
            ].join("\n")
          : "ブラウザのログを見るには、Remotion の CLI に --log=verbose を付けて同じコンポジションを動かす（npx remotion compositions src/index.ts --log=verbose）。",
        `元のエラー: ${message.split("\n")[0]}`,
      ].join("\n"),
    );
    process.exit(1);
  }
};

/**
 * 書き出し・配置の検査のために、プロジェクトをバンドルする（remotion.config.ts と同じ rspack と別名・Tailwind）。
 * public/ は写さずにリンクする（読み上げの音声が数百 MB あり、写すと遅い）。
 * rspack のキャッシュは同時に 2 つのバンドルが書くと壊れるので、バンドルする間だけロックを取る
 * （サブエージェントが並行で配置の検査を走らせても、順にバンドルし、描くのは並行で進む）。
 */
export const bundleProject = async () => {
  const lock = path.join(ROOT, "node_modules/.cache/explainer-bundle.lock");
  mkdirSync(path.dirname(lock), { recursive: true });
  for (;;) {
    try {
      mkdirSync(lock);
      break;
    } catch {
      // 落ちたプロセスが残したロック（5 分より古い）は外す
      try {
        if (Date.now() - statSync(lock).mtimeMs > 5 * 60_000)
          rmSync(lock, { recursive: true, force: true });
      } catch {}
      await sleep(500);
    }
  }
  try {
    return await bundle({
      entryPoint: path.join(ROOT, "src/index.ts"),
      publicDir: path.join(ROOT, "public"),
      rspack: true,
      bundlerOverride: withProjectBundler,
      symlinkPublicDir: true,
      onProgress: () => {},
    });
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
};

export const loadVideo = async (slug: string | undefined, usage: string) => {
  if (!slug) {
    console.error(`使い方: ${usage}`);
    process.exit(1);
  }
  const dir = path.join(ROOT, "src/videos", slug);
  if (!existsSync(path.join(dir, "plan.ts"))) {
    console.error(`src/videos/${slug}/plan.ts がありません。`);
    process.exit(1);
  }
  const { PLAN, VIDEO } = (await import(path.join(dir, "plan.ts"))) as {
    PLAN: readonly PlanEntry[];
    VIDEO: VideoMeta;
  };
  const { SCRIPT } = (await import(path.join(dir, "script.ts"))) as {
    SCRIPT: Record<string, readonly Step[]>;
  };
  const { VOICE_SECONDS, VOICE_CREDIT } = (await import(
    path.join(dir, "voice.ts")
  )) as { VOICE_SECONDS: VoiceSeconds; VOICE_CREDIT: string };
  const voiced = Object.keys(VOICE_SECONDS).length > 0;
  // 音声がまだ無いときは、読み上げの長さを文字数から見積もる（6.6 字/秒。VOICEVOX の話速 1.1 のとき）。
  // 字幕の無い表紙なども、読み上げの分だけ長く見積もれる。動画本体は音声ができるまで字幕の長さだけで動く
  // steps: 今の動画本体と同じステップ（配置の検査の時点に使う）。planned: 絵コンテ・チャプター用（音声が無ければ見積もり）
  // シーンの頭の話し始めの間（withSceneWaits）も、動画本体（createKit）と同じく足す
  const steps = withSceneWaits(PLAN, withVoice(SCRIPT, VOICE_SECONDS));
  const planned = voiced
    ? steps
    : withSceneWaits(PLAN, withVoice(SCRIPT, estimateVoice(SCRIPT)));
  const timeline = buildTimeline(PLAN, planned, FPS);
  return {
    slug,
    dir,
    PLAN,
    VIDEO,
    SCRIPT,
    VOICE_CREDIT,
    steps,
    planned,
    timeline,
    voiced,
  };
};

/** 台本の文字数から、各ステップの読み上げの秒数を見積もる */
const estimateVoice = (script: Record<string, readonly Step[]>): VoiceSeconds =>
  Object.fromEntries(
    Object.entries(script).map(([key, steps]) => [
      key,
      steps.map((s) => {
        const text = (s.say ?? s.caption).trim();
        return text ? Array.from(text).length / 6.6 : null;
      }),
    ]),
  );

/** フレーム数を「分:秒」（1 時間以上は「時:分:秒」）にする */
export const clock = (frames: number) => {
  const s = Math.floor(frames / FPS);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
};
