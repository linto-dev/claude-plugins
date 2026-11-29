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
  withVoice,
} from "../src/lib/timeline.ts";
import { withProjectBundler } from "./bundle.ts";

export const ROOT = path.resolve(import.meta.dirname, "..");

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
  const steps = withVoice(SCRIPT, VOICE_SECONDS);
  const planned = voiced ? steps : withVoice(SCRIPT, estimateVoice(SCRIPT));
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
