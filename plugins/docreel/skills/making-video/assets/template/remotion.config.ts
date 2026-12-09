/**
 * Remotion の CLI（npx remotion still・npx remotion render を直に使うとき）の設定。
 * npm run render・npm run check-layout は Node の API で書き出すので、このファイルを読まない。
 * 同じ設定（rspack・別名と Tailwind・並列数）を scripts/load.ts の bundleProject と src/lib/config.ts で渡している。
 *
 * All configuration options: https://remotion.dev/docs/config
 */
import { Config } from "@remotion/cli/config";
import { withProjectBundler } from "./scripts/bundle.ts";
import { RENDER_CONCURRENCY } from "./src/lib/config.ts";

Config.setRspack(true);
Config.setVideoImageFormat("jpeg");
Config.setOverwriteOutput(true);
Config.setConcurrency(RENDER_CONCURRENCY);
// ブラウザは scripts/load.ts の chromeMode() と同じ環境変数で選ぶ（画面が無い macOS では chrome-for-testing）
if (process.env.DOCREEL_CHROME_MODE === "chrome-for-testing")
  Config.setChromeMode("chrome-for-testing");
Config.overrideBundlerConfig(withProjectBundler);
