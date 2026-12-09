# docreel

原稿（Markdown の解説・学習ノート・技術記事・社内資料・書籍の要約など）から、図と字幕と読み上げで解説する動画を、Claude Code と [Remotion](https://www.remotion.dev/) で作るプラグインです。企画と台本、VOICEVOX の読み上げと読みの点検、シーンと図、配置の検査、書き出しと音量の仕上げ、YouTube の概要欄までを、工程ごとのスキルで進めます。動画は日本語です。

雛形のプロジェクトが付いています。字幕と読み上げの長さから各場面の尺を決める仕組み、全シーン共通の枠（見出し・字幕・読み上げ）、シーンの型（表紙・冒頭の約束・目次・要点・問い・考え方・確認の問い・まとめ・参考資料）、理解を助ける部品（章の位置と次の章の予告・伏せて後で見せる・観点をそろえた比較・よくない例からよい例へ・図の一部に寄る・主題の数字）、配置の検査・絵コンテ・チャプター・音量の仕上げのスクリプトが入っています。部品は 10 分〜1 時間の解説を理解しやすくするためのもので、効果音・点滅・一定の間隔の切り替えのような、見続けさせるためだけの仕掛けは入れていません（理由はプロジェクトの `DESIGN.md`）。見た目は shadcn/ui の Vega（Base UI）・Neutral、アイコンは Hugeicons、Tailwind CSS v4 です。

見た目は静止画を書き出して目で見る代わりに、配置の検査（`npm run check-layout`）が各ステップの DOM を測って確かめます（はみ出し・文字の切れ・重なり・線や箱にかかる文字・角丸の枠の角に重なる地・小さい文字・字体・仮のシーン）。80 シーンの動画で 10 秒ほどです。Remotion Studio は使わず、最後に公開用の MP4 まで書き出します。

## 流れ

```txt
/docreel:making-video <原稿のパス>    入口。プロジェクトを雛形から作り、次の工程を順に呼ぶ
  planning-video       原稿を読み、動画の形・長さ・範囲を利用者と決め、計画（plan.ts）と台本（script.ts）を書く
  narrating-video      VOICEVOX で読み上げを作り、読みを 1 回点検して直す
    reviewing-readings   読みの点検（会話を引き継がないフォーク）
  building-scenes      シーンと図を書き、配置の検査が通るまで直す（長い動画は章ごとに並行）
  finishing-video      書き出し → 公開用の MP4（-15 LUFS）→ 概要欄（チャプターとクレジット）
```

| スキル | 呼び方 | 役目 |
| --- | --- | --- |
| `making-video` | `/docreel:making-video <原稿>` | 全体の入口。作りかけの動画の続きもここから |
| `planning-video` | 入口が呼ぶ・`/docreel:planning-video <原稿>` | 企画と台本 |
| `narrating-video` | 入口が呼ぶ・`/docreel:narrating-video <slug>` | 読み上げと読みの直し |
| `reviewing-readings` | 読み上げのスキルが呼ぶ（`/` のメニューには出ない） | 読みの点検 |
| `building-scenes` | 入口が呼ぶ・`/docreel:building-scenes <slug>` | シーンと図・配置の検査 |
| `finishing-video` | 入口が呼ぶ・`/docreel:finishing-video <slug>` | 書き出しと仕上げ |

動画の形（1 本かシリーズか、網羅か要点か、長さ、話者）は、企画の工程で AskUserQuestion で聞いて決め、`plan.ts` の冒頭に「決めたこと」として残します。別の会話で続きをするときも、それを読んで聞き直しません。

## Remotion 公式のスキルとの関係

雛形から作ったプロジェクトには、Remotion 公式の Agent Skills（[remotion-dev/skills](https://github.com/remotion-dev/skills)。`remotion skills add`）も入れます。Remotion の書き方は公式に従い（1920×1080、`calculateMetadata`、`TransitionSeries`、`interpolate` と `Easing`、`@remotion/media`、`@remotion/google-fonts`、`useDelayRender`）、次の 3 点だけを変えています（プロジェクトの `DESIGN.md` に理由と一緒に書いてあります）。

1. 台本と読み上げから尺や中身を作る部分は、Studio で手で編集するための構造（`Interactive`・`Track`）にしない（公式の「外部のデータから作る部分はプログラムのままでよい」に当たる）
2. 文字の大きさは、ラベルの多い図解に合わせた解説動画向けの段階にする
3. Studio を開かず、making-video の最後の工程として書き出す（公式は「作るときは Studio を開き、書き出しは頼まれたときだけ」。このプラグインは公開用の MP4 を作ることが目的）

## 要るもの

- Claude Code（スキルの `context: fork` を使う）
- Node.js 20.19 以上・22.13 以上・24 以上のどれか
- Docker（VOICEVOX エンジン `voicevox/voicevox_engine` を動かす）
- ffmpeg
- 書き出しのときのネットワーク（字体を Google Fonts から読む）
- macOS では、書き出しと配置の検査の間、画面があること（MacBook の蓋を開けておくか、外部ディスプレイをつなぐ）。蓋を閉じたまま動かすときは `DOCREEL_CHROME_MODE=chrome-for-testing` を付ける（書き出しが約 5 倍遅くなる）

## 入れ方

Claude Code の会話で次を打ちます。

```txt
/plugin marketplace add linto-dev/claude-plugins
/plugin install docreel@linto-dev
```

0.2.0 までの名前は `explainer-video` でした。入れていた場合は `/plugin uninstall explainer-video@linto-dev` で外してから入れ直してください。前の名前のときに作ったプロジェクトは、`making-video` が CLAUDE.md・README.md の旧名を直します。

## 使い方

1. 原稿のあるフォルダ（か、動画のプロジェクトを置きたいフォルダ）で Claude Code を開く
2. `/docreel:making-video <原稿のパス>` を打つ。プロジェクトが無ければ、置き場所を聞かれ、雛形から作られる（`npm install` と公式のスキルの導入で数分かかる）
3. 動画の形を聞かれるので答える。台本ができたら、絵コンテ（`src/videos/<slug>/STORYBOARD.md`）を読んで了承する
4. 読み上げ・シーン・配置の検査・書き出しが進む（40 分の動画の書き出しで 15 分ほど）
5. 公開用の `out/<slug>.mp4` と、概要欄に貼る `out/<slug>-description.txt` ができる

雛形だけが欲しいときは、プラグインの場所で `node skills/making-video/scripts/create-project.mjs <作る場所>` を実行します。

## 権利

- 読み上げの音声を公開するときは、概要欄に「VOICEVOX:話者名」を書きます（概要欄のファイルに入ります）。[VOICEVOX の利用規約](https://voicevox.hiroshiba.jp/term/)と、話者ごとの規約に従ってください
- 原稿に第三者の著作物を使うときは、その使用条件に従い、出典と図の改変を動画と概要欄に書きます（企画の工程で `plan.ts` に書きます）
- Remotion は個人や 3 人までのチームは無料です。会社での利用は [Remotion のライセンス](https://www.remotion.dev/docs/license) を確かめてください
- 雛形の部品は shadcn/ui（MIT）、アイコンは Hugeicons の無料版（MIT）、日本語の文節の区切りは BudouX（Apache-2.0）、字体は Noto Sans JP・Noto Sans Mono（SIL Open Font License）です

## English

A Claude Code plugin that turns a Japanese source document (notes, articles, study guides, internal docs) into a narrated explainer video with Remotion: planning and script, VOICEVOX narration with one independent reading check, scenes and redrawn diagrams verified by an automated DOM layout check (overflow, clipping, overlaps, text on lines, fills covering rounded border corners, small text, font loading) instead of still-frame review, and rendering with loudness normalization (-15 LUFS) and YouTube chapters. It ships a project template (shadcn/ui Vega on Base UI, Neutral theme, Hugeicons, Tailwind CSS v4) and follows Remotion's official Agent Skills, except that script-driven timing is kept programmatic, the type scale is tuned for dense diagrams, and Remotion Studio is not used (the workflow always renders the final MP4). Start with `/docreel:making-video <source>`.
