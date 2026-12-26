# shipstack

要件定義から実装計画、フェーズごとの実装、機能の PR の仕上げまでを、Claude Code で進める開発フローのプラグインです。要件と計画は利用者と対話して決め、実装は人に聞かないワーカー（`claude -p`）が 1 フェーズずつ、機能ブランチに 1 コミットずつ積みます。受託・自社・個人のどの開発でも使えます。

設計の決まり（`skills/writing-implementation-plan/references/design/`）は、1 人と AI で業務アプリを **Cloudflare と TypeScript のモノレポ** で作る前提の既定値です。ほかの技術のリポジトリでも、計画はリポジトリの CLAUDE.md と既存のコードを優先します。

## 流れ

```txt
/shipstack:defining-requirements <要求>          要件定義書（requirements.md）を書く。製品の判断を利用者に聞く
        ↓ 新しい会話で
/shipstack:writing-implementation-plan <計画のディレクトリ>
                                                    計画（README とフェーズごとの計画書）を書く。技術の判断を利用者に聞く
        ↓ 利用者が計画を読んで承認する
<プラグインの場所>/scripts/shipstack run <計画のディレクトリ>
                                                    指揮役がワーカーを順に起動する（人に聞かない）
          implementing-plan-phase      フェーズごとに実装・検査・1 コミット・push、機能の PR を更新
          merging-main-into-feature    main が進んだら取り込む
          recording-plan-decisions     決定を ADR と docs/ に残す
          finalizing-feature-pr        E2E と CI を確かめ、検証ファイルを書き、PR の draft を外す
        ↓ プレビュー環境で確かめることが残っていれば
<プラグインの場所>/scripts/shipstack check <計画のディレクトリ>
                                                    新しい会話が、CLI と Chrome でプレビュー環境を検証する
        ↓
人が PR を読んでマージする（マージが本番へのデプロイ）
        ↓ 同じコマンドで、本番を検証する
<プラグインの場所>/scripts/shipstack check <計画のディレクトリ>
```

要件定義と計画は、書いた本人ではない点検（`reviewing-requirements`・`reviewing-implementation-plan`。会話を引き継がないサブエージェント）を 1 回ずつ通します。

| スキル | 呼び方 | 役目 |
| --- | --- | --- |
| `defining-requirements` | `/shipstack:defining-requirements <要求>` | 何を、なぜ、どこまで作るかを決め、要件定義書を書く |
| `reviewing-requirements` | 要件定義のスキルが呼ぶ | 要件定義書を点検する |
| `writing-implementation-plan` | `/shipstack:writing-implementation-plan <計画のディレクトリ>` | どう作るかを決め、計画を書く |
| `reviewing-implementation-plan` | 計画のスキルが呼ぶ | 計画を点検する |
| `implementing-plan-phase` | 指揮役が起動する | 1 フェーズを実装する |
| `merging-main-into-feature` | 指揮役が起動する | main を機能ブランチに取り込む |
| `recording-plan-decisions` | 指揮役が起動する | 決定と学びを記録する |
| `finalizing-feature-pr` | 指揮役が起動する | 検証ファイルを書き、機能の PR を仕上げる |
| `verifying-release` | `shipstack check` が起動する | マージの前と後の検証をし、結果を記録する |

スキルの外に、全スキルが使う共通のスクリプトがあります。`scripts/shipstack`（指揮役とサブコマンド）と `scripts/guard.py`（決まりのフック）です。動きは [docs/cli.md](docs/cli.md) にあります。

## 要るもの

- Claude Code 2.1.345 以上（2027-02-16 から auto mode が求める版。ワーカーの版が足りないと、指揮役が起動の確かめで止める。2.1.353 で確かめた）
- GitHub のリポジトリと、ログイン済みの `gh`（機能の PR を作り、CI の結果を読む）
- GitHub Actions の CI（ワーカーは push の後の CI を、次のフェーズと仕上げで確かめる）
- `git`、`python3`（3.9 以上）、`jq`
- ブラウザでの検証をするなら、[Claude in Chrome](https://code.claude.com/docs/en/chrome) の拡張（Claude Code と同じアカウントでログインしておく）
- ワーカーにクラウドを読ませるなら、その CLI とログイン（ワーカーの途中で切れたら、指揮役が人に求めて待つ）

本番へのデプロイは、機能の PR を main にマージしたときにだけ GitHub Actions が行う前提です。ワーカーはデプロイしません。

## 入れ方

Claude Code の会話で次を打ちます。

```txt
/plugin marketplace add linto-dev/claude-plugins
/plugin install shipstack@linto-dev
```

要件定義と計画を打つ設定のフォルダ（`CLAUDE_CONFIG_DIR`。既定は `~/.claude`）に入れます。ワーカー（`claude -p`）には、指揮役が `--plugin-dir` で自分と同じ版のプラグインを読ませるので、ワーカーだけを 2 つ目のアカウントで動かすときは、そのアカウントに入れなくても動きます。更新は `/plugin marketplace update linto-dev` で受け取ります。

claude.ai のアカウントに入れると、[クラウドの会話](https://code.claude.com/docs/en/claude-code-on-the-web)にも読み込まれます。[claude.ai/customize/plugins](https://claude.ai/customize/plugins) の **Add > Add marketplace** で `linto-dev/claude-plugins` を足し、shipstack を **Add** します（Team と Enterprise では、足せるものを Owner が決める）。

### クラウドの会話で動かす

要件定義、計画、`shipstack run` を、同じクラウドの会話の中で行います。計画のディレクトリはリポジトリの外にあり、ほかの会話からは見えないためです。`shipstack run` は、会話で Claude に「バックグラウンドで動かして」と頼みます（人が打てる端末が無いので、「開始前に人がすること」を済ませてから `--yes` を付けさせる）。

- GitHub のログインは要りません。クラウドの会話が、つないだ GitHub の権限で読み書きします
- `shipstack check`（検証）は端末と Chrome が要るので、手元で動かします
- Claude Projects のスレッドでは動きません（スレッドの中で、ワーカーの `claude -p` がログインできない）
- ワーカーにクラウドを読ませるなら、[クラウドの会話での資格情報](docs/cli.md#クラウドの会話での資格情報)のとおりに用意します。読ませないなら、何も要りません

### 0.11.0 で変わったこと

GitHub を `gh pr` ではなく `gh api`（REST）で読み書きするようにしました。クラウドの会話では `gh pr` が[使えない](https://code.claude.com/docs/en/cloud-environments#github-proxy)ためです。

- `shipstack run` が、クラウドの会話でも動きます
- PR にラベルを足す `gh api` を、決まりのフックが通します。クラウドで動かす計画の `{{許可するコマンドのルール}}` には、`gh pr edit` ではなくこの形を書きます（[許可するコマンドのルール](docs/cli.md#許可するコマンドのルール)）
- 前に書いた計画は、手元ではそのまま動きます

### 0.10.0 で変わったこと

指揮役の場所が `bin/shipstack` から `scripts/shipstack` に変わりました。最上位に `bin/` のあるプラグインは、claude.ai のアカウントに[入れられない](https://claude.com/docs/plugins/build)ためです。

- 指揮役を打つコマンドの `<プラグインの場所>` の後ろを `scripts/shipstack` に替えます。`bin/shipstack` を探す自作の起動スクリプトやエイリアスは、直さないと、手元に残った前の版を動かし続けます
- スキルの会話でも、裸の `shipstack` は PATH に入りません。スキルは `"${CLAUDE_PLUGIN_ROOT}/scripts/shipstack"` で呼びます
- 途中の計画はそのまま続けられます

### 0.9.0 で変わったこと

- 作業中の PR は draft にしました。タイトルに `WIP:` は付けません
- PR の本文を短くしました。「なぜ」「変更点」「ADR」と、あれば「満たしていない完了の条件」だけを、1,500 字以内で書きます。完了の条件ごとの根拠、対象外、残さなかった決定は、計画のディレクトリの `.runs/finalize-record.md` に残ります
- マージの前と後の確認を、PR の本文の手順から検証ファイル（`checks.json`）に移しました。`shipstack check` を打つと、新しい会話が CLI と Chrome で検証し、人にはログインなどだけを頼みます（[マージの前と後の検証](docs/cli.md#マージの前と後の検証shipstack-check)）
- 計画の README の「プロンプトに入れる値」に `{{プレビューのラベル}}` を足しました。プレビュー環境を使うかは、仕上げが実際の差分で決めます
- 前に書いた計画と、作りかけの `WIP:` の PR は、そのまま続けられます。仕上げ済みの PR には検証ファイルが無いので、`shipstack check` は使えません

### 0.8.0 で変わったこと

Anthropic の [Unhobbling agent harnesses](https://claude.dev/blog/unhobbling-agent-harnesses/)（2026-12-08）に合わせて、ワーカーに渡す仕組みを見直しました。

- ワーカーは、作業や環境の問題（書いたとおりに動かないコマンド、黙って失敗するスクリプト、効かない資格情報など）を、止まらずに `shipstack report` で書きます。指揮役が各手順の後に示し、決定と学びの記録がフローの問題を `workflow-feedback.md` に書く材料にします（[ワーカーの報告](docs/cli.md#ワーカーの報告)）
- 今のモデルには要らなくなった指示を、ワーカーのスキルから外しました。「コードコメントは原則書かない」は「周りのコードに合わせる」に替えました。ほかに外したのは、「ステップバイステップで確実に」、目的を 3 行にまとめて示す手順、始める前に全体のテストを流す手順、影響範囲のチェックリスト、「『はず』『おそらく』で完了としない」です
- 仕上げは、各フェーズの完了の条件を確かめ直さず、機能の完了の条件に絞ります。これまでの 14 の計画で、仕上げが直しのコミットを積んだのは 2 つだけでした。どちらも、フェーズの完了の条件を確かめ直して見つけたものではありません
- フェーズごとに新しい会話で動かす形は変えていません。変えるかは、同じ計画を両方の形で動かして比べてから決めます（[試しの計画](docs/experiments.md)）

### 0.7.0 で変わったこと

ワーカーはクラウドを読むだけになりました。指揮役が auto mode の分類器に、クラウドのリソースを作る・変える・消す・デプロイしないという決まり（`--settings` の `autoMode` の `hard_deny`）を渡します。どのコマンドが書き込みかは分類器が決め、shipstack はクラウドの CLI のサブコマンドを読み分けません。

- 計画の README の「プロンプトに入れる値」に `{{クラウドの CLI}}`（`` `wrangler --profile work` ``、`` `gcloud --configuration default` `` など。形は決めない）を足すと、ワーカーはそのアカウントを読めます
- ワーカーの途中で CLI がログインを求めたら、ワーカーは結果ファイルを `--status login` で書いて終えます。指揮役は通知して、人がログインするのを待ち（端末なら Enter）、同じ会話の続きから再開します
- 前に書いた計画は、そのまま動きます（`check-plan` が warnings を出す）。ワーカーにクラウドへの書き込み（プレビューへの試験データの投入など）をさせていた計画は、その作業を「開始前に人がすること」に移します

### 0.6.0 で変わったこと

指揮役の場所が `skills/shipstack-shared/scripts/shipstack` から `bin/shipstack` に変わりました（0.10.0 で `scripts/shipstack` に変わった）。途中の計画はそのまま続けられます。

### 前の名前（plan-phases）から移る

0.4.0 で名前を plan-phases から shipstack に変えました。設定のフォルダごとに、マーケットプレイスを更新してから入れ直します。

```bash
claude plugin marketplace update linto-dev
claude plugin uninstall plan-phases@linto-dev
claude plugin install shipstack@linto-dev
```

- スキルは `/shipstack:<スキル>`、指揮役は `<プラグインの場所>/scripts/shipstack run …` で呼ぶ。スキルの名前は変わらない
- 環境変数の頭は `PLAN_PHASES_` から `SHIPSTACK_` に変わった（`SHIPSTACK_MODEL` など）
- 途中の計画はそのまま続けられる（計画のディレクトリ、`.runs/`、コミットの「フェーズ:」の行は名前に頼らない）。`usage` は前の名前で動かした会話も数える

## 使い方

1. リポジトリのルートで Claude Code を開き、`/shipstack:defining-requirements <要求>` を打つ。計画のディレクトリは、リポジトリの隣の `plans/<計画名>/` に作られる（リポジトリの外に置き、コミットしない）。作業フォルダの外なので、計画の置き場所が既にあれば、スキルを打つ前に `/add-dir <計画の置き場所>` を打つ（打たなくても、書くたびに許可を聞かれるだけで進む。スキルの途中で打つと、そこでスキルのエフォートが外れる）
2. 新しい会話で `/shipstack:writing-implementation-plan <計画のディレクトリ>` を打つ。最後の報告に、指揮役を動かすコマンド（プラグインの場所を埋めたもの）が出る
3. 計画を読んで承認し、「開始前に人がすること」を済ませてから、リポジトリのルートで指揮役を動かす

   ```bash
   <プラグインの場所>/scripts/shipstack run <計画のディレクトリ> --dry-run
   <プラグインの場所>/scripts/shipstack run <計画のディレクトリ>
   ```

4. 仕上げが済むと、マージの前の検証の項目が出る。残っていれば `<プラグインの場所>/scripts/shipstack check <計画のディレクトリ>` を打って検証し、PR をマージコミットでマージする
5. 本番へのデプロイが終わったら、同じコマンドをもう一度打つ（マージの後の検証になる）

計画のディレクトリの `.runs/` に、ワーカーの記録と、手順ごとの時間・トークン（`shipstack usage <計画のディレクトリ>`）が残ります。

## エフォート

Claude Code の既定のモデル（多くのプランで Claude Opus 5.6、Enterprise では Opus 5.5。どちらも既定は `medium`）の公式の推奨（既定の `medium` から始めて明示し、上げるのは差を測った仕事だけ）に沿って、手順ごとに決めています。

| 手順 | エフォート | 決める所 |
| --- | --- | --- |
| 要件定義・計画とその点検 | `high` | 各スキルの frontmatter |
| フェーズ | `medium`（新しいものを足すだけ）か `high`（既存の振る舞いを変える、お金・権限・並行・移行・削除に触れる） | 計画のフェーズ表（計画のスキルが書く）。指揮役が `--effort` で渡す |
| main の取り込み・決定と学びの記録・仕上げ | `medium` | 指揮役が `--effort` で渡す |

ワーカーへの `--effort` は設定ファイルの `effortLevel`・`modelSettings` より強く、環境変数 `CLAUDE_CODE_EFFORT_LEVEL` より弱いです。根拠と、流し比べ方は [docs/cli.md](docs/cli.md#エフォート) にあります。

## 守っていること

- ワーカーは `--permission-mode auto` で動き、決まりのフック（`guard.py`）が force push、main への push、PR のマージ、履歴の書き換えなどを止めます。フックが落ちたり時間切れになったりしたときも、コマンドを通さずに止めます（`onFailure: block`）
- 指揮役は、ワーカーが auto mode で始まったこと、shipstack を読み込んだこと、`--settings` のフックが動くこと（`--bare` などでは動かない）を、モデルを呼ぶ前に確かめ、合わなければ止めます。利用者とリポジトリの設定の `ultracode` と `disableAllHooks` は、ワーカーには効かせません（[起動の確かめ](docs/cli.md#起動の確かめ)）
- ワーカーが安全分類器に当たったら、Claude Code が決めた別のモデルに切り替えて続け、切り替わったことを示して記録します。切り替え先が無く断られたら、同じ会話の再開を繰り返さずに止まります（[安全分類器に当たったとき](docs/cli.md#安全分類器に当たったとき)）
- ワーカーはクラウドを読むだけです。auto mode の分類器に、クラウドのリソースを作る・変える・消す・デプロイしないという決まり（`--settings` の `autoMode` の `hard_deny`）を渡します。CLI を直接打つものも、package.json のスクリプトや API を通すものも同じです（[クラウドの CLI とログイン](docs/cli.md#クラウドの-cli-とログイン)）
- 検証の会話は、コードも PR も変えず、マージもしません。本番に書き込む項目は、1 件ごとに人に確かめます
- ワーカーはブラウザでログインできないので、CLI がログインを求めたら、指揮役が通知して人のログインを待ちます
- 計画書と要件定義書はリポジトリの外に置く使い捨ての文書です。コミットメッセージとコードには、計画書が無いと読めない番号や名前を書きません（`commit-check` が止める）
- 残すべき決定は、全フェーズの後に ADR と `docs/domain/`・`docs/security.md` に書きます

## 開発

リポジトリをクローンし、手元のディレクトリをマーケットプレイスとして足すと、編集がそのまま効きます（次の会話か `/reload-plugins` から）。

```bash
claude plugin marketplace add ./claude-plugins
claude plugin install shipstack@linto-dev
```

試験と形の確かめは、リポジトリのルートで流します。CI（`.github/workflows/ci.yml`）は、試験を Python 3.9（要るものの下限）と最新の版の両方で流します。

```bash
python3 -I -B -m unittest discover -s plugins/shipstack/tests -v
claude plugin validate .
claude plugin validate plugins/shipstack
```

版を出すときは、`.claude-plugin/plugin.json` の `version` を上げます。上げないと、入れた人に変更が届きません。
