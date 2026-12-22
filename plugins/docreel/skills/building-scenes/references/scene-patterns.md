# シーンの書き方

## 目次

- [シーンの形](#シーンの形)
- [型を使う](#型を使う)
- [図を自作する](#図を自作する)
- [理解を助ける部品](#理解を助ける部品)
- [原稿の図表を描き直す](#原稿の図表を描き直す)
- [ステップに合わせて動かす](#ステップに合わせて動かす)
- [よくある不具合](#よくある不具合)
- [並行で書く](#並行で書く)

## シーンの形

```tsx
// src/videos/<slug>/scenes.tsx
import type React from "react";
import { useSteps } from "@/lib/anim";
import { CONTENT, SceneFrame } from "@/parts/frame";
import { kit } from "./kit";
import type { SceneKey } from "./plan";

const Addr: React.FC = () => {
  const f = kit.frameOf("addr");          // 見出し・台本・音声・段階
  const { p, between, only } = useSteps(f.steps);
  return (
    <SceneFrame {...f}>
      {/* 図は CONTENT（上 177・下 831・左右 96）の中に、1920×1080 の px で置く */}
    </SceneFrame>
  );
};

export const SCENES: Partial<Record<SceneKey, React.FC>> = { addr: Addr };
```

- シーンのコンポーネントは props を取らない。必要な値は `kit.frameOf()` と `figures/` から読む
- 長い動画は `scenes/` に章ごとのファイル（`scenes/ch1.tsx` が `CH1_SCENES` を export）を置き、`scenes/index.ts` でまとめて `SCENES` にする

## 型を使う

| 型 | 使うところ | 主な props |
| --- | --- | --- |
| `TitleScene` | 表紙 | `kicker`・`title`・`subtitle`・`source` |
| `OpeningScene` | 冒頭の約束（答える問い・見終えるとできること） | `question`・`outcomes`（`step`・`text`）・`chaptersStep` |
| `AgendaScene` | 目次 | `items`（`label`・`title`）・`current` |
| `PointsScene` | 要点を積む | `items`（`step`・`text`・`head`）・`side`（右の図） |
| `QuestionScene` | 問い・考える時間 | `tag`・`question`・`kind`・`kindStep`・`context` |
| `ThinkScene` | 考え方の順番と正答 | `items`（`step`・`label`・`kind`）・`answer`・`answerStep`・`side`・`answerAt` |
| `CheckScene` | 確認の問い（思い出させる） | `question`・`choices`・`answer`・`answerStep`・`why`・`extra` |
| `ListScene` | 汎用ルール・まとめ | `items`（i 行目はステップ i で出る）・`heading`・`tag` |
| `SourcesScene` | 参考資料 | `entries`（`label`・`title`・`meta`）・`footer` |

- 文の props（`question`・`text`・`label`・`items`）は `Rich` の記法で書ける: `{{マーカー}}`・`__下線__`・`!!注意!!`・` ``等幅`` `・`[[a]]`（空欄）
- `side`・`context`・`extra` は `(api) => ReactNode`。`api` は `useSteps()` の戻り値で、型の中のステップの進みに合わせて図を動かせる

## 図を自作する

使う部品（`@/parts/graphics`・`@/parts/cards`・`@/parts/table`）:

- 箱と矢印: `Box`（`hi` で色の枠と地）・`Arrow`（`progress` で伸びる。`dashed` は例外・応答）・`LabeledArrow`（動詞のラベル）
- 位置: `Place`（`anchor` の点を `x`・`y` に合わせる）
- 文字のかたまり: `Chip`（tone の色のチップ）・`NumTag`（番号）・`ToneCard`（色の枠の囲み）・`Point`・`Note`
- 判定: `Verdict`（✓ ✗ ？）。アイコンは `Glyph`（`@hugeicons/core-free-icons` から読んだアイコンを渡す）
- 原稿: `QuoteCard`（引用。`page` に頁・節）・`CodePanel`（行番号つき。`focus` で行を強調）・`DataTable`（表。`focus`・`show`・`strike`）

組み立て方:

1. 図の中の要素と、その位置（左上起点、左→右・上→下）を決める。対比は同じ行・同じ列にそろえる
2. 座標は定数にまとめる（`const ROW1 = 300`）。同じ種類の要素は同じ大きさ・同じ間隔にする
3. 色は DESIGN.md の「図の色」の意味に合わせる。plan.ts の「決めたこと」に、その動画の色の意味があればそれに従う
4. 図の中の文字は DESIGN.md の「図の中の文字」に従う（名詞句・動詞のラベル・二段構えにしない）

小さい場所（`side` や右半分）に大きな図を置くときは、縮めない（文字が `text-sm` より小さくなる）。要素を減らした配置を、図の部品の props（`variant="compact"` など）で切り替えるか、別の図を描く。

複雑な図（ネットワーク構成図・シーケンス図・状態遷移図）は、`figures/` に部品として書き、表示する要素・強調・経路を props で切り替えられるようにする。シーンごとに図を書き直さず、同じ部品の props を変えて使う。

```tsx
// figures/net.tsx の形の例
<NetworkFig
  show={{ router: 1, fw: p(0), web: p(1) }}       // 要素ごとの出現（0→1）
  hi={{ web: between(1, 3) }}                     // 強調
  flows={[{ path: ["internet", "fw", "web"], p: p(2, 0.2, 1.2), tone: "blue" }]}
/>
```

## 理解を助ける部品

見る人が今どこにいて、何を見ればよいかを示す部品。使う理由と使わない仕掛け（効果音・点滅・一定の間隔の切り替え）は DESIGN.md の「理解を助ける仕掛け」にある。どれも時間を持たず、`p`・`between` の値を渡して動かす。

| 部品 | 使うとき | 使わないとき | 渡すもの |
| --- | --- | --- | --- |
| `ChapterRail` | 章（`mark`）が 3 つ以上の動画。`SceneFrame` が自動で出す | 章が 2 つ以下（自動で出ない）。`VIDEO.chapterRail: false` で消せる | なし |
| `UpNext` | 章の終わりで、字幕が次の章に触れるステップ | 最後の章（`next` が無いので出ない） | `title={f.chapters?.next}`・`p` |
| `Reveal` | 予想させてから答えを見せる。前のステップに `hold` がある | 考える間が無いとき（伏せる意味が無い） | `p`（見せるステップ）・`hint` |
| `OpenQuestion` | 動画や章が答える問いを、答えるシーンまで残す | 1 シーンで問いと答えが済むとき | `text`・`p`・`answered` |
| `Compare` | 2 つを同じ観点で比べる | 観点が 1 つだけ（文で足りる） | `api`・`left`・`right`・`rows`・`focus` |
| `NgOk` | よくない例を見せてから、よい例を見せる | 良し悪しの無い比べ方（`Compare` を使う） | `ng`・`ok`・`pNg`・`pOk` |
| `Wipe` | 同じ図の、変える前と後 | 図の形が大きく変わるとき（シーンを分ける） | `rect`・`p`・`before`・`after` |
| `focusOf` | 字幕が図の要素を 1 つずつ指す | 要素が 2 つ以下（強調しなくても分かる） | `api`・ステップ → 要素のキー |
| `Camera` | 細部（小さな値・コードの一部）を読ませる | 全体の関係を見せたいとき・比べる相手が枠の外に出るとき | `target`・`amount` |
| `StatFocus` | 動画の主題に関わる数字 | 目を引くためだけの数字 | `value`・`p`・`x`・`y`・`unit`・`note` |

台本にそのステップ（次の章の予告・考える間の `hold`）が無ければ、部品を使うために台本を直さず、足したい箇所を 5 の報告に書く。

```tsx
// 予想させてから見せる（台本: ステップ 1 に hold、ステップ 2 で答えを言う）
<Reveal p={p(2, 0.2, 0.6)} hint="予想してから続きを">
  <AnswerCard p={1} label="答え">別の経路で得た値と比べる</AnswerCard>
</Reveal>

// 字幕が指す要素だけを強調する（ステップ 2 では fn と value の両方）
const fx = focusOf(api, { 0: "input", 1: "fn", 2: ["fn", "value"] });
<Box … hi={fx.hi("fn")}><span style={{ color: fx.text("fn") }}>ハッシュ関数</span></Box>

// ステップ 1 の間だけ値に寄り、ステップ 2 で引く（図は画面の座標のまま Camera の中に書く）
<Camera target={{ x: 1095, y: 210, w: 729, h: 230 }} amount={p(1, 0.2, 0.8) * (1 - p(2, 0, 0.8))}>
  {/* 図 */}
</Camera>
```

## 原稿の図表を描き直す

- 原稿の図表は画像を貼らず、React で描き直す（文字がつぶれず、ステップに合わせて動かせる）
- 原稿の図の文字（項目名・値）は原文のまま写す。見た目（配置・線・色）は DESIGN.md に合わせて変えてよい
- 描き直したら、出典に「図は動画用に描き直し（一部改変）」と書く（`VIDEO.source`）
- 表は `DataTable`、行番号のあるコードや設定は `CodePanel`、文の引用は `QuoteCard` を使う
- 原稿の画面に収まらない大きな表は、行を絞る（`show`）か、シーンを分ける。文字を `text-sm` より小さくしない

## ステップに合わせて動かす

`useSteps(f.steps)` の戻り値:

- `p(i, delay, dur)`: ステップ i の頭から `delay` 秒後に、`dur` 秒かけて 0→1（既定は 0.5 秒）
- `between(i, j)`: ステップ i で出て、ステップ j で消える（`j` が `null` なら消えない）
- `only(i)`: ステップ i の間だけ 1
- `at(i, delay)`: ステップ i の頭のフレーム（ほかの部品にフレームで渡すとき）
- `index`: 今のステップの番号

決まり:

- ステップ i の字幕が指すものを、ステップ i で動かす。前のステップの要素は残すか薄くし、消すときは `between` で消す
- 図の動きは字幕より少し遅らせる（`delay` 0.1〜0.3 秒）。ただし画面を切り替えるステップは、声より先に図を出しきる（次の項目）
- 動きは不透明度と小さな移動（12〜24px）にする。`scale` は 0.94→1 程度まで
- 1 つのシーンの中で、同じ場所に別の要素を重ねて入れ替えるときは、前の要素を消しきってから次を出す（半透明の重なりを見せない）
- ステップの頭で画面を切り替える（前の図を消して別の図を出す）ときは、`script.ts` のそのステップに `wait`（ステップの頭から話し始めるまでの秒。目安は 1）を書く。シーンは前の図を `p(i, 0, 0.3)` で消し、次の図を声より前に出しきる。シーンの最初のステップは、シーンの切り替えを `withSceneWaits` が待つので書かない（DESIGN.md の「話し始め」）

```tsx
// ステップ 2 で図を入れ替える（script.ts のステップ 2 に wait: 1）
const old = 1 - p(2, 0, 0.3); // 前の図を 0〜0.3 秒で消す
const next = p(2, 0.3, 0.5); // 次の図を 0.3〜0.8 秒で出す（声は 1 秒から）
```

## よくある不具合

前の動画の点検で多かった指摘。書くときから避ける。

配置の検査（`npm run check-layout`）が見つけるもの:

- 長いラベルが箱からはみ出す、字幕の区画に図がはみ出す → 幅を広げるか、文を短くする。`CONTENT.bottom`（831）より下に置かない
- ラベルが箱の縁や矢印に載る、斜めの矢印の上にラベルがある → ラベルを線から離すか、矢印を水平・垂直の折れ線（`PolyArrow` など）にして、水平の区間の上にラベルを置く
- シーケンス図のラベルがほかのライフラインの上に来る → ラベルの x を 2 本のライフラインの間に寄せる
- アイコンやバッジ（✓ ✗）が、ラベルや矢印の先に重なる → 置き場所を要素の外側の角に決め、矢印の終点から 24px 以上離す
- 見出しの行と段階の表示が重なる → 見出しを短くする（全角 24 字まで）
- 角丸の枠の角に、中の要素の地（表の見出しの行・強調した行）が重なる → 枠を `overflow-hidden` の箱に付け直す（`DataTable` と同じ）
- 図を入れ替えるステップで、前の図が消えきる前や次の図が出る前に話し始める（「画面の切り替えの途中で話し始める」）→ 台本のそのステップに `wait` を書き、前の図を `p(i, 0, 0.3)` で消して、次の図を声より前に出しきる（「ステップに合わせて動かす」）

配置の検査が見ないもの（書くときにコードで確かめる）:

- 応答・例外の矢印が実線 → 破線にする（DESIGN.md の「図」。太い矢印でも同じ）
- 行きと戻りの 2 本の矢印が同じ高さに重なり、両端に矢じりのある 1 本に見える → 別の y に分け、戻りを破線にする
- ふつうの通信に緑を使う、「拒否」「誤り」に緑を使う（色の意味の取り違え）→ plan.ts の決めたことと DESIGN.md の色の意味を見直す
- 正答の緑が、答えを明かす前のステップで見える → 緑の要素は正答のステップで出す（`NgOk` の `pOk`・`CheckScene` の `answerStep`・`OpenQuestion` の `answered` も同じ）
- `Camera` で寄っている間に、字幕が触れる要素が枠の外に出る → `target` を広げるか、寄るステップを分ける
- 寄ったまま次の話に移る、ステップごとに寄ったり引いたりする → 寄るのは細部を読ませる 1〜2 ステップに絞り、引いてから次の話に進む
- 薄くした（`dim`）箱が半透明になり、後ろの線が透けて見える → 箱の地は不透明のまま、枠と文字の色だけを薄くする（`mixColor(色, 割合, "var(--card)")`）
- 済んだ項目を `opacity` で薄くして、文字が 4.5:1 を下回る → 文字の色を `text-muted-foreground` に寄せる（DESIGN.md の「色」）
- 図の題に、図に無いものの名前が入る（「パケットのヘッダ」の帯に「データ」もある）→ 題を図の中身に合わせる
- 語の途中で改行される（「TLS と / IPsec」）→ 字幕は台本で改行しない空白（U+00A0）か U+2060 でつなぐ（`Phrase` が文節の境目でも切らない）。図のラベルは `whitespace-nowrap`
- 表の行を消しても罫線が残る → `DataTable` を使う（`border-separate`）
- `Rich` の下線の中のマーカーが出ない → 下線を分けて書く

## 並行で書く

シーンが多い動画は、章ごとにサブエージェント（Agent ツール）に任せる。

1. 先に自分で書くもの: `figures/data.ts`、共通の図の部品（`figures/*.tsx`）、`scenes/index.ts`（章ごとのファイルを読み込む形）、章ごとの空のファイル（`export const CH1_SCENES = {}`）
2. 章ごとに 1 つのサブエージェントを起動し、同じメッセージの中でまとめて起動する（並行で動く）。渡すもの:
   - 受け持つファイル（`src/videos/<slug>/scenes/ch1.tsx`）と、受け持つシーンのキー
   - 読むもの: DESIGN.md、`plan.ts`・`script.ts`（受け持つシーン）、`figures/`、この scene-patterns.md（`${CLAUDE_SKILL_DIR}/references/scene-patterns.md`）、原稿の該当箇所
   - 変えてはいけないもの: 受け持つファイル以外のすべて（共通の部品・台本・plan.ts）。部品に足りないものがあれば、変えずに報告させる
   - 終わりの条件: `./node_modules/.bin/tsc --noEmit` と `./node_modules/.bin/biome check src/videos/<slug>/scenes/ch1.tsx` が通り、受け持つシーンの配置の検査（`npm run check-layout -- <slug> <キー...>`）が「指摘なし」で、よくある不具合のうち検査が見ないものをコードで確かめたこと。静止画は書き出さない
   - コマンドの注意: プロジェクトのパスに `:` があると `npx` と、`node_modules/.bin` を使う `npm run`（lint・check）が動かない。`./node_modules/.bin/<道具>` を直に呼ぶ
   - 返すもの: 書いたシーン、部品に足りなかったもの、台本を直したい箇所（`wait` を足したいステップを含む）
3. 全部が返ったら、部品に足りなかったものを共通の部品に、返った `wait` を台本に足し、`npm run lint` を通す
