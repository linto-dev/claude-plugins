---
name: finishing-video
description: できあがった解説動画を書き出して仕上げる。lint・配置の検査・音声と台本の食い違いを確かめてから、Remotion で 1920×1080 の MP4 を書き出し、音量を YouTube 向け（-15 LUFS・-1.5 dBTP 以下）にそろえた公開用の MP4 と、チャプターとクレジットの入った概要欄のファイルを作り、長さ・音量・音声の頭・概要欄を確かめる。making-video から呼ばれるほか、「書き出して」「MP4 にして」「公開用に仕上げて」と頼まれたときに使う。
argument-hint: <slug>
allowed-tools: Bash(npm run lint), Bash(npm run check-layout *), Bash(node scripts/check-layout.ts *), Bash(npm run storyboard *), Bash(npm run chapters *), Bash(npm run render *), Bash(node scripts/render.ts *), Bash(ffprobe *)
---

# 動画を書き出す

引数: `$ARGUMENTS`（動画の slug）

プロジェクトのルートで作業する。書き出しは長い（40 分の動画で 15 分ほど）ので、確かめてから 1 回で通す。

このプラグインは、原稿から公開用の MP4 を作ることが目的なので、making-video の最後の工程として書き出す（Remotion 公式のスキルの「頼まれたときだけ書き出す」とは違う。DESIGN.md の「Remotion 公式のスキルとの関係」の 3 点目）。

## 手順

```txt
- [ ] 1. 書き出す前に確かめる
- [ ] 2. 書き出す
- [ ] 3. 書き出したものを確かめる
- [ ] 4. 記録を更新し、報告する
```

### 1. 書き出す前に確かめる

次がすべて通るまで直す。直せないものがあれば、書き出さずに報告する。

- `npm run lint` が通る（パスに `:` があれば `./node_modules/.bin/biome check . && ./node_modules/.bin/tsc && ./node_modules/.bin/knip`）
- 音声が台本と合っている: `voice.ts` の `VOICE_SECONDS` のキーとステップの数が、`script.ts` の `SCRIPT` と同じ。違えば `npm run voice -- <slug>` で作り直す（台本を直した後に作り直していない）
- 配置の検査が「指摘なし」: `npm run check-layout -- <slug>`。仮のシーン（`SCENES` に無いキー）と、字体が読み込まれていないことも、ここで分かる。指摘があれば building-scenes の 4 に戻る
- 読みの点検の記録（`out/voice-review-<slug>.md`）があり、指摘に扱いが書いてある
- 絵コンテを作り直し、長さを確かめる（`npm run storyboard -- <slug>`）
- 書き出しのときに字体を Google Fonts から読むので、ネットワークにつながっている

### 2. 書き出す

```bash
mkdir -p out && npm run render -- <slug> > out/render-<slug>.log 2>&1
```

- Bash の run_in_background で動かし、終わりの知らせを待つ。待つ間に同じプロジェクトで重い処理（配置の検査・別の書き出し）を動かさない
- `npm run render` は、書き出し（`out/<slug>.render.mp4`）→ 音量の仕上げ（`out/<slug>.mp4`）→ 概要欄（`out/<slug>-description.txt`）を順に行う。書き出したままの `out/<slug>.render.mp4` は、音量の仕上げが済むと消える（残っていれば、仕上げで止まった）。進み具合は 10% ごとに 1 行だけログに出る
- 失敗したら `out/render-<slug>.log` の最後を読み、原因（読み込めない音声・字体・メモリ）を直してから、もう一度書き出す。並列数は `src/lib/config.ts` の `RENDER_CONCURRENCY`（メモリが足りないときは下げる）
- 「ブラウザがページを読み込めずに止まりました」で終わったら、ログの案内に従う。macOS で蓋を閉じて画面が無いときに起きる。利用者に蓋を開けてもらうか、`DOCREEL_CHROME_MODE=chrome-for-testing` を付けて書き出し直す（約 5 倍遅いので、付けるかは利用者に聞く）

### 3. 書き出したものを確かめる

画像は書き出さない（見た目は 1 の配置の検査で確かめてある）。

- 長さと大きさ: `ffprobe -v error -show_entries format=duration:stream=width,height -of default=nw=1 out/<slug>.mp4`。1920×1080 で、長さが STORYBOARD.md の長さと 1 秒以内で合う
- 音量: ログの最後の `I:`（統合ラウドネス）が -15.0 LUFS 前後、`Peak:` が -1.5 dBFS 以下
- 音声の頭: 最初の無音が終わる時刻（`silence_end`）が 0.5〜1.5 秒あたりにある（表紙で題が出そろってから話し始める）。0 秒なら頭が切れている

  ```bash
  ffmpeg -hide_banner -i out/<slug>.mp4 -af silencedetect=n=-40dB:d=0.3 -f null - 2>&1 | grep -m1 silence_end
  ```

- 概要欄: `out/<slug>-description.txt` のチャプターが 0:00 から始まり、3 つ以上ある。出典と「VOICEVOX:話者名」が入っている

### 4. 記録を更新し、報告する

- プロジェクトの README.md の動画の表に、この動画の行（題・コンポジション・原稿・長さ）を足す。ほかの会話も同じ表を触ることがあるので、直前に読み直して自分の行だけを足す
- 次を示して終える
  - 公開用の MP4（`out/<slug>.mp4`）と概要欄のファイルのパス、長さ、音量、書き出しにかかった時間（ログの最後）
  - チャプターの一覧
  - 公開するときに要ること: 概要欄の「VOICEVOX:話者名」と出典の表記（ファイルに入っている）、話者ごとの利用規約、第三者の著作物の使用条件、YouTube Studio の [AI の使用]（下）

- YouTube の [AI の使用]（アップロードの [属性]）: 実在する人の声を写した声（ボイスクローン）で読み上げたときは「はい」にする。YouTube は「実在する人物が実際には発言していないことを、発言しているように見せる」AI のコンテンツの開示を求め、開示が要らない例に挙げる声は、自分の声を写したナレーションだけ。開示しても、届く範囲と収益化の資格には影響しない（[YouTube ヘルプ](https://support.google.com/youtube/answer/14328491?hl=ja)。2026-12-18 に確かめた）。VOICEVOX のキャラクターの声は、実在の人物の発言に見せるものではないので要件に当たらないと読める（迷うなら「はい」でよい）
