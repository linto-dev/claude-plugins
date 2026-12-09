# 動画のデザインの規則

動画の見た目の決まり。部品は shadcn/ui（Vega・Base UI）、配色は Neutral のトークン、アイコンは Hugeicons を使う。シーンや部品を足すときは、先にこの文書を読む。

## 目次

- [Remotion 公式のスキルとの関係](#remotion-公式のスキルとの関係)
- [画面の区画](#画面の区画)
- [className と style の分担](#classname-と-style-の分担)
- [部品](#部品)
- [理解を助ける仕掛け](#理解を助ける仕掛け)
- [色](#色)
- [文字](#文字)
- [余白・角丸・影](#余白角丸影)
- [図](#図)
- [動き](#動き)
- [見た目を差し替える](#見た目を差し替える)
- [つまずきやすい所](#つまずきやすい所)

## Remotion 公式のスキルとの関係

Remotion の書き方は、公式の Agent Skills（`npx remotion skills add` で `.claude/skills/` に入る `remotion-*`）に従う。公式から外れるのは次の 3 つだけ。

1. 台本と読み上げから尺や中身を作る部分（シーンの並び・ステップの尺・字幕・読み上げ）は、Studio で手で編集するための構造（`Interactive`・`Track`・JSX に直に書いた尺）にしない。公式の remotion-interactivity の「外部のデータから作る部分はプログラムのままでよい」に当たる。尺を Studio で動かしても、台本を直して音声を作り直すと消えるので、直すときは台本（`script.ts`）を直す。
2. 文字の大きさは、この文書の「文字」の段階に従う。公式の目安（幅 1080px の画面で見出し 84px・本文 44px）は短い紹介動画向けで、ラベルの多い図解には入らない。
3. Studio を開かない。公式の remotion-best-practices は「動画を作るときは Studio を開き、書き出しは頼まれたときだけ」とするが、このプロジェクトは原稿から公開用の MP4 を作ることが目的で、途中の見た目は `npm run check-layout`（配置を DOM で測る）で確かめ、最後に `npm run render` で書き出す。

ほかは公式どおりにする。主なもの:

- コンポジションは 1920×1080・30fps。尺は `calculateMetadata` で返す（`src/lib/video.tsx`）
- シーンは `TransitionSeries` でつなぐ。切り替えの重なりは尺の計算に入っている
- 動きは `useCurrentFrame()` と `interpolate()`（`extrapolateLeft`・`extrapolateRight` を `clamp`）で付け、`Easing.bezier()` で緩急を付ける。CSS の `transition`・`animation`、Tailwind の `animate-*`・`transition-*` は使わない
- 秒からフレームへの換算は `useVideoConfig()` の `fps` で行う（`useSteps()` の `p(i, 秒, 秒)` が換算する）
- `transform` より `scale`・`translate`・`rotate` のプロパティを使う
- 音声は `@remotion/media` の `<Audio>`、画像は `<Img>`、`public/` のファイルは `staticFile()` で参照する（先頭に `/` を付けない）
- 乱数は `Math.random()` ではなく `random(seed)` を使う
- 背景画像（`background-image: url(...)`）で画像を読まない（書き出しで読み込みを待てない）。マーカーの `linear-gradient` は画像ではないのでよい
- 字体は `@remotion/google-fonts` で読む（`src/lib/fonts.ts`）

公式のスキルに無い表現（地図・3D・動画の素材・キャプションの文字起こしなど）を足すときは、公式のスキルを読んでから書く。

## 画面の区画

座標は 1920×1080 の px で書く。

| 区画 | 位置 | 中身 |
| --- | --- | --- |
| 見出し | 上 54・左右 96 | 章の名前（`text-lg`）とシーンの見出し（`text-3xl`）。段階と章の位置は右上 |
| 図（`CONTENT`） | 上 177・下 831・左右 96 | 図・カード・表 |
| 字幕 | 上 843（区切り線）・下 1026・左右 108 | 字幕（`text-3xl`、長いときは `text-2xl`）。区切り線の 21px 下から書き、2 行に収める（「文字」の「字幕」） |

- 左右 96px・上下 54px は、テレビのタイトルセーフ（画面の 5%）。大事な文字はこの内側に置く
- 図は `CONTENT` からはみ出さない。字幕の区画に図を置かない
- 区画の値は `src/lib/config.ts` の `AREAS`。`SceneFrame` が各区画の要素に `data-layout-area` を付け、`npm run check-layout` がその区画に収まるかを測る。画面全体を使う型（表紙）は `layoutArea("safe")` を付ける

## className と style の分担

| 書く場所 | 書くもの |
| --- | --- |
| `className`（Tailwind） | 色・文字（大きさ・太さ・字体・行の高さ）・枠線・角丸・余白・並べ方（flex・grid・gap）・`absolute` など、見た目の決まりごと |
| `style` | 画面の座標と寸法（`left`・`top`・`width`・`height`）と、フレームで変わる値（`opacity`・`translate`・`scale`・進み具合で伸びる幅・色の混ぜ具合） |

- トークンの代わりに Tailwind の任意値（`text-[19px]`・`bg-[#2563EB]`・`left-[130px]`）を使わない。任意値を使ってよいのは、周りの文字に比例する寸法（`min-w-[3.2em]` など `em` の値）だけ。使うときは `biome.json` の `allowedClasses` に足す
- 同じ見た目を 2 か所以上で使うなら、`src/parts/` の部品にする。見た目の違いは `cva` の variant か、完全なクラス名を並べた表（`src/lib/palette.ts`）で表す
- クラス名を文字列の連結で作らない（`` `bg-${tone}` `` は Tailwind が拾えない）
- クラスの結合は `cn()`（`src/lib/utils.ts`）を使う
- 任意値・Tailwind の既定の色（`bg-red-500` など）・連結で作ったクラス名・クラスの並び順は、`npm run lint`（Biome）が検査する。並び順は `npm run check` で直る

## 部品

画面の部品は、まず `src/components/ui/`（shadcn/ui）を使う。`src/parts/` の部品は、それを組み合わせて作っている。

| 部品 | 場所 | 使うところ |
| --- | --- | --- |
| `SceneFrame`・`CONTENT` | `parts/frame.tsx` | すべてのシーンの枠（見出し・字幕・読み上げ） |
| `TitleScene`・`OpeningScene`・`AgendaScene`・`PointsScene`・`QuestionScene`・`ThinkScene`・`CheckScene`・`ListScene`・`SourcesScene` | `parts/templates.tsx` | シーンの型 |
| `Rich`・`Mark`・`Blank` | `parts/rich.tsx` | 本文の記法（マーカー・下線・注意の語・等幅・空欄） |
| `QuoteCard`・`PageTag`・`CodePanel`・`Point`・`Note`・`AnswerCard`・`ThinkTimer` | `parts/cards.tsx` | 引用・コード・要点・説明・正答・考える時間 |
| `DataTable` | `parts/table.tsx` | 原稿の表の描き直し |
| `Box`・`Arrow`・`LabeledArrow`・`Place`・`Chip`・`NumTag`・`ToneCard`・`Verdict`・`Glyph` | `parts/graphics.tsx` | 図の箱・矢印・位置指定・チップ・判定・アイコン |
| `ChapterRail`・`UpNext` | `parts/nav.tsx` | 章の位置（`SceneFrame` が出す）・次の章の札 |
| `Reveal`・`OpenQuestion` | `parts/reveal.tsx` | 伏せて後で見せる・動画が答える問いの札 |
| `Compare`・`NgOk`・`Wipe` | `parts/compare.tsx` | 観点をそろえて並べる・よくない例からよい例へ・前と後の入れ替え |
| `Camera`・`focusOf`・`StatFocus` | `parts/focus.tsx` | 図の一部に寄る・指す要素だけの強調・主題の数字 |

新しい見た目が要るときは、`npx shadcn add <name>` で部品を足し、`src/components/ui/` の各ファイルの頭に書いた「動画向けに変えた点」を同じように当てる（`transition`・`hover:`・`focus-visible:` を外す、`font-medium` を `font-bold` にする）。アイコンは Hugeicons（`@hugeicons/core-free-icons` を `<Glyph icon={…} />` で使う）。

## 理解を助ける仕掛け

長い解説動画（10 分〜1 時間）で、見る人が今どこにいて、何を見ればよいかを分かるようにする部品。見続けてもらうための仕掛け（一定の間隔で画面を変える・効果音・点滅）は使わず、理解を助けるものだけを置く。どの部品も時間を持たない。シーンが `useSteps()` の `p`・`between`・`only` で進み（0→1）を渡す。

### 今どこかを示す

- `plan.ts` で `mark` を付けたシーン（章の頭）が 3 つ以上ある動画では、`SceneFrame` が右上に章の位置（`ChapterRail`。「2 / 5」と章の数だけの帯）を出す。段階（`VIDEO.stages`）があれば、その下に出す。出さないなら `VIDEO.chapterRail: false`、章が 2 つ以下でも出すなら `true`
- 章の頭では、見出しの章の名前が黒地の札になり、右上の今の章の帯が左から満ちる。切り替えの `slide` と合わせて、章が変わったことを示す
- 章の終わりは、次の章で何をするかを字幕で予告し、そのステップで `UpNext` を出す（次の章の名前は `frame.chapters?.next`）
- 動画全体の進み具合の帯は作らない。YouTube のプレーヤーの再生位置のバーと重なる。一定の速さで進む帯は、途中で離れる人を減らさなかった（Web の調査票での研究）

### 問いと答え

- 答えはすぐに見せず、予想させてから見せる（`Reveal`）。問いを出すステップの台本に `hold` を付けて考える間を置き、次のステップで `p` を渡す。答える前に考えると、予想が外れても答えを覚えやすい
- 動画や章が答える問いは、`OpenQuestion` の札にして、答えるシーンまで同じ位置に置く。答えたステップで `answered` を渡す
- 章の終わりに、`CheckScene` で確認の問いを置ける。思い出す練習は覚えを強め、長い動画の途中で注意がそれるのも減らす。答えの前に考える間（`hold`）を必ず置く
- 動画の頭（表紙の次）に、`OpeningScene` で答える問いと、見終えるとできることを示せる。冒頭の数秒で何の動画かが分からないと、見る人は離れやすい

### 比べる

- 2 つの違いは、同じ観点の行で並べる（`Compare`）。対応する要素を同じ行にそろえると、目で行き来する量が減る
- よくない例からよい例へは `NgOk`。緑（よい例）は、見せるステップまで出さない
- 同じ図の前と後は、並べずに同じ場所で入れ替える（`Wipe`）。変わった所だけが動くので、違いが目に付く

### 注目させる

- 字幕が指す要素だけを強調し、ほかの文字を muted に寄せる（`focusOf`）。強調は絞って使う。全部を強調すると、どれも目立たない
- 図の一部に寄る（`Camera`）のは、細部を読ませるときだけ。倍率は 1.3 倍まで（`max` で 1.6 倍まで上げられる）。寄ったら、その話を終えるまで留め、引いてから次の話に進む。寄っている間は枠の外が見えないので、比べる相手は枠の中に入れる
- 主題の数字は `StatFocus` で大きく見せ、出典を `note` に書く。目を引くためだけの数字・集中線・数字の点滅は使わない

### 使わない仕掛け

- 効果音・BGM: 解説の声と重なり、覚えた量も応用する力も下がった実験がある。音は読み上げだけにする
- 点滅: 1 秒に 3 回を超えて光らせない（WCAG 2.3.1）。注目させるのに点滅は使わない
- 一定の間隔で画面を変える仕掛け（数秒ごとの切り替え・割り込みのカード）: 中身と関係のない変化は、注意を本題からそらす
- 早送りのモンタージュ・速いカウントダウン: 読み切れない速さで動く文字は、理解の妨げになる

## 色

### トークン

| 役割 | トークン | クラスの例 |
| --- | --- | --- |
| 本文・見出し | `--foreground` / `--background` | `text-foreground`・`bg-background` |
| 章の名前・補足・注記・頁番号 | `--muted-foreground` | `text-muted-foreground` |
| 段階・考える時間・一覧の枠・手順の今の行 | `--primary` | `bg-primary text-primary-foreground`・`border-primary` |
| マーカー（蛍光ペン）・解説の要点（emphasis） | `--marker`（動画用に足した淡い黄色） | `bg-marker text-marker-foreground` |
| 淡い地（表の見出し行） | `--muted` | `bg-muted` |
| 装飾の線（区切り・カードの枠） | `--border`・`ring-foreground/10` | `border-border` |

- `--border` は装飾の線だけに使い、情報を担う線（矢印・図の枠）には使わない
- 文字は大きさに関係なく、背景とのコントラスト比を 4.5:1 以上にする（`--muted-foreground` は Neutral の既定より濃くしてある）
- 済んだ項目や強調していない行を薄く見せるときは、`opacity` ではなく文字の色を `text-muted-foreground` にする（フレームで変えるなら `mixColor("var(--muted-foreground)", 割合, "var(--foreground)")`）。`opacity` で薄くした文字は 4.5:1 を下回る。出てくる途中（0→1）の `opacity` は構わない

### 図の色（Okabe-Ito）

図の中で区別するものにだけ色を付け、1 色に 1 つの意味を持たせる。既定の意味は次のとおり。動画ごとに変えるなら、絵コンテ（plan.ts の冒頭のコメント）に書き、その動画の中では変えない。

| 色 | 既定の意味 |
| --- | --- |
| `blue`（青） | 注目させる要素・ふつうの流れ・取り出した値 |
| `vermillion`（朱） | 注意・危険・誤り・攻撃者・改ざん |
| `green`（緑） | 正答・正しい・安全・うまくいく状態 |
| `gray`・`ink` | 補足・前提・軸・原稿の図の線 |

各色に 4 つの値がある（`src/styles/globals.css`）。

| 値 | 使うところ | クラスの例 |
| --- | --- | --- |
| 線（`--figure-blue`） | 矢印・枠線（白地に 3:1 以上） | `border-figure-blue`・`stroke-figure-blue` |
| 文字（`--figure-blue-text`） | 淡色の上の文字（4.5:1 以上） | `text-figure-blue-text` |
| 淡色（`--figure-blue-tint`） | 区別の地 | `bg-figure-blue-tint` |
| 濃色（`--figure-blue-solid`） | その図で一番言いたい 1 か所の地。文字は白 | `bg-figure-blue-solid text-white` |

- 基本は青と朱の 2 色。緑は「正答・正しい」の意味で使うときだけ足す。正答の緑は、答えを明かす前のステップで出さない
- 朱の線の色は白文字に 4.5:1 届かないので、文字を載せる地には `--figure-vermillion-solid` を使う
- 色だけで意味を伝えない。色で分けたものには、ラベルやアイコン（`Verdict` の ✓ ✗）も添える
- フレームの進み具合で色を混ぜるときは `mixColor()`（`src/lib/palette.ts`）を使う

## 文字

- 字体は Noto Sans JP（`font-sans`）。コード・URL・16 進数は Noto Sans Mono（`font-mono`）
- 太さは 400（`font-normal`）と 700（`font-bold`）だけ
- 大きさは次の段階から選ぶ（`src/styles/globals.css` の `@theme` で、Tailwind の段階を 1920×1080 の動画向けに置き換えてある）。`text-sm` より小さくしない

  | クラス | 大きさ | 主な使いどころ |
  | --- | --- | --- |
  | `text-sm` | 21px | 頁番号・図の注記（補足に限る） |
  | `text-base` | 24px | 図のラベル・図の題・コード・表の注 |
  | `text-lg` | 27px | 章の名前・表・小さい図の本文 |
  | `text-xl` | 30px | 図の本文・手順・要点 |
  | `text-2xl` | 36px | 引用・問いの文・長い字幕・一覧 |
  | `text-3xl` | 45px | シーンの見出し・字幕 |
  | `text-4xl` | 54px | 正答 |
  | `text-5xl`・`text-6xl` | 72px・90px | 表紙の題 |
  | `text-7xl`・`text-8xl` | 135px・180px | 主題の数字（`StatFocus` だけ） |

- 行の高さは、日本語の本文が `leading-relaxed`、見出しが `leading-snug`
- 日本語は文節の境目で折り返す。BudouX で境目に `<wbr>` を入れ、`break-phrase` で `<wbr>`・空白・句読点の後でだけ改行させる（`src/lib/phrase.tsx` の `Phrase`。`Rich` は自動で使う）。CSS の `word-break: auto-phrase` は使わない（Chrome の版で区切り方が変わる）
- 半角の語と和文の間の空白は改行しない空白にする（`keepTogether()`。「SHA-256 なら」を泣き別れにしない）

### 字幕

字幕は `SceneFrame`（`src/parts/frame.tsx`）が出す。シーンの側では書かない。

- 大きさは `text-3xl`（45px）、太さは 400、行の高さは `leading-normal`。長さは全角を 1 字、半角を 0.5 字と数える（Netflix の日本語字幕と同じ数え方）。70 字を超えると `text-2xl`（36px）にする（45px で 2 行に収まるのは、文節で折り返して全角約 70 字まで）。台本の字幕は 70 字までにする
- 地（箱）や縁取りは付けない。字幕は図と分けた白い区画にあり、背景が変わらないので、黒字のままでコントラスト比 19.8:1 を保てる。半透明の地は、映像の上に重ねる字幕のためのもの。白地の上では灰色の帯になり、比も下がる（黒 70% の地で約 8.5:1）
- 太さを 700 にしない。シーンの見出し（`text-3xl`・700）と区別がつかなくなる
- 位置は、区切り線が y=843、文字の上端が y=864。2 行の字幕の下に 91px 空く。これは、長い字幕（`text-2xl` で 3 行）の下端が、タイトルセーフ（下 54px）にちょうど収まる位置。これより下げない
- YouTube の操作バー（再生位置のバーとボタン）は、ポインタがプレーヤーの上にある間、1080 に換算して下 100〜125px（全画面では約 64px）を覆い、字幕の 2 行目にかかる（2026 年 11 月の実測）。ポインタを外すと、一時停止中でも消える。このため、字幕を上げて避けることはしない

### 画面での大きさの目安

動画は縮小して見られる。次の表は、1920×1080 の px が、見る機器でどのくらいの大きさになるかの目安。比べる先はアプリの文字の最小の大きさで、Apple HIG は iOS 11pt・tvOS 23pt、Amazon Fire TV は本文 28px 以上としている。tvOS は 1920×1080 を 1 倍で描くので、px と pt が同じになる。

| クラス | 大きさ | スマホを横にした全画面（×0.36） | PC の通常の大きさのプレーヤー（×0.5） | テレビ（tvOS） |
| --- | --- | --- | --- | --- |
| `text-sm` | 21px | 7.6pt | 10.5px | 21pt（最小の 23 未満） |
| `text-base` | 24px | 8.7pt | 12px | 24pt |
| `text-lg` | 27px | 9.8pt | 13.5px | 27pt |
| `text-xl` | 30px | 10.9pt | 15px | 30pt |
| `text-2xl` | 36px | 13.1pt | 18px | 36pt |
| `text-3xl` | 45px | 16.4pt | 22.5px | 45pt |

- 字幕（`text-3xl`）は、どの見方でも本文の既定の大きさ（iOS 17pt・tvOS 29pt）に近いか、それ以上になる
- `text-lg` 以下（表・図のラベル・注記）は、スマホの全画面で iOS の最小を下回る。図の文字の下限は、まだこの結果に合わせていない
- 縦持ちのまま（×0.2）だと、字幕でも 9pt ほどになる。図を読ませる動画なので、全画面で見る前提にしている

## 余白・角丸・影

- 余白は Tailwind の段階（1 段 = 6px）。偶数の段階（`gap-2`・`p-4`）を基本にし、部品の内側の細かい調整だけ奇数（`gap-1`・`py-3`）を使う
- 角丸は、表・コード・小さな箱が `rounded-md`、囲み・カードが `rounded-xl`（`Card` の既定）、チップが `rounded-4xl`（`Badge` の既定）
- 影は付けない。囲みは `Card` の淡い枠か、意味のある色の枠線（`ring-3`・`border-3`）で区切る
- 片側だけに色の線を付ける装飾（左だけ太い線）は使わない

## 図

- 起点は左上。左→右、上→下に読ませる
- 矢印は一方向にし、何をする関係かを動詞で書く（「送信する」「計算する」）
- 線の種類の意味を固定する: 実線 = ふつうの流れ、破線 = 例外・任意の流れ・応答、破線の囲み = 範囲・前提
- 線どうしを交差させない。線や部品を、ほかの部品やラベルの上に通さない
- 同じ種類の要素は同じ大きさ・同じ間隔にそろえる。対比では、対応する要素を同じ行・同じ列に置く
- 入れ子の囲みは 2 重まで
- シーケンス図は、時間を上から下に流し、応答を破線にする
- 原稿の図表を描き直したときは、出典に「一部改変」と書く（表紙・参考資料のシーン・概要欄）

### 図の中の文字

図のラベル・矢印・注記・チップに当てる。字幕・読み上げと、原稿からの引用（`QuoteCard`・`CodePanel` の本文、原稿の図表の再現）は原文のまま変えない。

- 読点で前後に分けた二段構え、対比（〜ではなく〜）、決め台詞（〜だけ・〜こそ）、疑問・感嘆・コロン・ダッシュを使わない。列挙は「・」で書く
- 図の題は「対象＋観点」の名詞句にする（「送信先のホスト名」）。結論や評価は図に書かず、字幕に任せる
- ラベルは原稿と字幕の語をそのまま使う

## 動き

- 出てくる動きは、不透明度と小さな移動（12〜24px）の組み合わせにする。大きく飛び込む動きや回転は使わない
- 拡大は `Camera`（1.3 倍まで）だけにする。大きな拡大や速い拡大は、乗り物酔いのような症状を招きやすい（「理解を助ける仕掛け」の「注目させる」）
- ぼかし（`filter: blur()`）は、`Reveal` が見せる途中だけかける。止まっている間に残すと、書き出しが遅くなる
- 1 つのステップで動かすのは、字幕が指しているものだけにする。前のステップの要素は、そのまま残すか、文字の色を muted に寄せる（「色」の薄く見せるとき）。消すときは `between()`・`only()` で消しきる
- 字幕が先に出て、図はそれに少し遅れて（0.1〜0.3 秒）動く
- 章の頭は `slide`、ほかのシーンの切り替えは `fade`（`src/lib/video.tsx`）

## 見た目を差し替える

- 配色だけを変えるとき: `src/styles/globals.css` の `:root` の値を変える。ブランドの色は `--primary` に入れ、白文字とのコントラスト比 4.5:1 以上を確かめる。マーカーの色は `--marker`
- shadcn/ui のスタイル（Vega・Nova・Maia など）を変えるとき: `components.json` の `style` を変え、`npx shadcn add <部品> --overwrite` で部品を取り込み直し、「動画向けに変えた点」を当て直す
- 字体を変えるとき: `src/lib/fonts.ts` の読み込みと、`globals.css` の `--font-sans`・`--font-mono` を変える
- 図の色（`--figure-*`）は、色覚の多様性を考えた Okabe-Ito のまま使う。変えるなら、線・文字・淡色・濃色のコントラストを測り直す

## つまずきやすい所

- `ItemGroup` は `w-full` を持つので、`absolute` で `left`・`right` を指定しても幅が画面の外まで伸びる。`width` を指定する
- `Table` は `border-collapse` なので、行を `opacity` で消しても罫線が残る。行を出し入れする表は `DataTable`（`border-separate`）を使う
- 角丸の枠（`rounded-*` と `border-*`）の中で、地のある要素（表の見出しの行・強調した行）を角まで置くと、四角い地が枠の角の線に重なって欠けて見える。枠は `overflow-hidden` の箱に付けて、中身を角丸の内側で切る（`DataTable` と同じ）。`npm run check-layout` が「枠の角に中の地が重なる」と指摘する
- 黒丸の番号は `NumTag` を使う。1〜2 桁の数字は、桁数によらず同じ大きさの正円になる（直径は文字の 2 倍）。`Badge` に数字を入れると、2 桁で横に伸びる
- `Card` は `overflow-hidden` を持つ。枠の外にはみ出す子（チップ・番号）があるときは `overflow-visible` を足す
- Tailwind の preflight で `box-sizing: border-box` になる。幅に余白と枠線が含まれるので、文字が収まらないときは幅を広げる
- `Rich` の `__…__`（下線）の中に `{{…}}`（マーカー）は書けない。下線を分けて書く
- 意図して文字に重ねる飾り（取り消し線など）は、`npm run check-layout` に「線が文字にかかる」と言われる。その要素に `{...LAYOUT_IGNORE}`（`src/lib/layout.ts`）を付ける。範囲の囲み（破線）の縁に地のあるラベルを載せるのはよい（検査も指摘しない）
- `Camera` の中の図も、ほかと同じく画面の座標（1920×1080）で書く。寄っていないときは枠で切らないので、`CONTENT` の外にはみ出した図は、寄っていないステップの検査で指摘される。寄っている間は、枠の外の文字・箱・線を検査しない
- `Wipe` の `before` と `after` は、同じ位置・同じ大きさで描く（違う所だけが入れ替わって見える）。入れ替えの途中は検査しない（検査はステップの動きが落ち着いた時点を描く）
- 読み込むだけで効くファイル（`src/lib/fonts.ts` のような副作用の import）を足すときは、`package.json` の `sideEffects` に足す。足さないと、書き出しのバンドルで消える（Studio では消えないので気付きにくい）
