---
name: building-scenes
description: 解説動画のシーンと図を Remotion（React・Tailwind CSS v4・shadcn/ui・Hugeicons）で書く。計画（plan.ts）と台本（script.ts）に沿って、雛形のシーンの型と部品を使い、原稿の図表を描き直し、字幕のステップに合わせて動かす。長い動画は章ごとにサブエージェントへ並行で任せる。書いた後に配置の検査（npm run check-layout。はみ出し・重なり・小さい文字を DOM で測る）が通るまで直す。making-video から呼ばれるほか、「シーンを書いて」「図を描き直して」「この場面の見た目を直して」と頼まれたときに使う。
argument-hint: <slug> [シーンのキー...]
allowed-tools: Bash(npm run check-layout *), Bash(node scripts/check-layout.ts *), Bash(npm run lint), Bash(./node_modules/.bin/tsc *), Bash(./node_modules/.bin/biome check *), Bash(npm run storyboard *)
---

# シーンと図を書く

引数: `$ARGUMENTS`（動画の slug。続けてシーンのキーを書くと、そのシーンだけを書く・直す）

`src/videos/<slug>/scenes.tsx`（長い動画は `scenes/` に章ごとのファイル）に、plan.ts の各シーンを書き、配置の検査を通す。プロジェクトのルートで作業する。

## 守ること

- 書く前に、プロジェクトの DESIGN.md を読む。配色・文字の段階・区画・図の規則・動きはそれに従う
- Remotion の API と書き方は、公式のスキル（`remotion-markup`・`remotion-docs` など、`.claude/skills/remotion-*`）で確かめる。公式と違うのは DESIGN.md の「Remotion 公式のスキルとの関係」の 3 点だけ（台本から作る部分を Studio の編集用の構造にしない、文字は解説動画向けの段階、Studio を開かない）
- 見た目は静止画を書き出して目で見ずに、`npm run check-layout` で確かめる。検査が見ないもの（色の意味・線の種類・ステップと字幕の対応・図の中の文字）は、書くときにコードと DESIGN.md を突き合わせて守る
- 尺は台本と音声から決まる。シーンの中で尺を数字で決めない（動きの位置は `useSteps()` の `p(i, 秒, 秒)` などでステップに合わせる）
- 字幕・読み上げ・原稿の引用は変えない。シーンを書いていて台本を直したくなったら、直す箇所と理由を控え、5 の報告で伝える（台本を直すと音声の作り直しが要る）
- `src/parts/`・`src/lib/`・`src/components/ui/` は全動画の共通の部品。変えたら、ほかの動画（見本の `sample` を含む）も `npm run check-layout` で確かめる

## 手順

```txt
- [ ] 1. 計画と台本を読む
- [ ] 2. 共通の土台を書く
- [ ] 3. シーンを書く（長い動画は章ごとに並行）
- [ ] 4. 配置の検査を通す
- [ ] 5. 報告する
```

### 1. 計画と台本を読む

- `src/videos/<slug>/plan.ts`（冒頭の「決めたこと」・各シーンの `parts`・`visual`）、`script.ts`、`STORYBOARD.md` を読む
- 原稿の図表を描き直すシーンは、原稿の該当箇所を読む（画像だけの原稿は、画像を見て内容を書き起こす）
- `voice.ts` が空なら、まだ音声が無い。シーンは書けるが、尺は字幕の長さだけの見積もりになる（音声を作った後に検査し直す）
- [references/scene-patterns.md](references/scene-patterns.md) を読む（型の使い方・図の組み立て方・よくある不具合・並行で書くときの分け方）

### 2. 共通の土台を書く

複数のシーンで使うものを、シーンより先に書く。

- 原稿の図表のデータ（本文・表の行・図の要素）: `src/videos/<slug>/figures/data.ts`
- その動画の図の部品（構成図・シーケンス図・表の描き直し）: `src/videos/<slug>/figures/*.tsx`
- 書いたら `./node_modules/.bin/tsc --noEmit` を通し、1 つのシーンで使って検査する（`npm run check-layout -- <slug> <キー>`）

### 3. シーンを書く

- 型（`@/parts/templates`）に収まるシーンは型を使い、収まらないシーンは `SceneFrame` の中に図を書く（見本の `src/videos/sample/scenes.tsx`）
- 各シーンは `kit.frameOf("<キー>")` を枠に渡す。動きは `useSteps(frame.steps)` の `p`・`between`・`only` でステップに合わせる
- 予想させてから見せる・比べる・章の終わりの予告・細部に寄るなど、理解を助ける部品は、台本のステップがその使い方に合うときに使う（scene-patterns.md の「理解を助ける部品」）。効果音・点滅・一定の間隔の切り替えは足さない
- まだ書いていないシーンは `SCENES` に入れなければ、仮のシーン（「作成中」）が出る。書けた順に足してよい
- シーンが 20 を超える動画は、章ごとにサブエージェント（Agent ツール）に任せて並行で書く。分け方と渡すものは scene-patterns.md の「並行で書く」
- 書いたシーンごとに、scene-patterns.md の「よくある不具合」のうち検査が見ないもの（色の意味・応答の破線・同じ高さに重なる矢印・ステップより早く出る正答）が無いかを、コードで確かめる
- 書いたら整形と型の検査を通す

  ```bash
  ./node_modules/.bin/biome check --write src/videos/<slug>
  npm run lint
  ```

### 4. 配置の検査を通す

```bash
npm run check-layout -- <slug>
```

- 各シーンの各ステップの動きが落ち着いた時点を本番と同じコンポジションで描き、DOM を測る。80 シーンで 10 秒ほど（初回はバンドルの分だけ長い）。画像は残さない
- 見つけるもの: 区画の外に出る・文字が切れる・文字が箱からはみ出す・文字どうしが重なる・線が文字にかかる・文字が箱の縁にかかる・21px 未満の文字・字体が読み込まれていない・仮のシーン
- 指摘はすべて直す。共通の部品の不具合は部品で直し、シーンの配置の不具合はシーンで直す。直したシーンのキーを並べて検査し直す（`npm run check-layout -- <slug> <キー...>`）。最後に全シーンを通して「指摘なし」にする
- 指摘の位置（x, y, 幅, 高さ）と相手の要素で、直し方が分からないときだけ、`--save` を付けて指摘のあったフレームを `out/layout/<slug>/` に残し、その画像を見る
- 「ブラウザがページを読み込めずに止まりました」で終わったら、配置の不具合ではない。macOS で蓋を閉じて画面が無いときに起きるので、出力の案内に従う（蓋を開けてもらうか、`DOCREEL_CHROME_MODE=chrome-for-testing` を付けて検査し直す）
- 意図した重なり（取り消し線・飾り）なら、その要素に `{...LAYOUT_IGNORE}`（`@/lib/layout`）を付け、5 の報告に書く。区画の縁に載せたラベルや、破線の囲みの縁に載せた地のあるラベルは、検査が指摘しない

### 5. 報告する

- 書いたシーンの数と、共通の部品に足したもの・変えたもの
- 配置の検査の指摘と、それぞれの直し方（`LAYOUT_IGNORE` を付けたものは理由）
- 台本を直したくなった箇所（あれば。直すなら narrating-video で音声を作り直す）
- `npm run lint` の結果
