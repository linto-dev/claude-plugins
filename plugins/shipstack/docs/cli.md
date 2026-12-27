# shipstack コマンドと決まりのフック

プラグインの `scripts/shipstack`（指揮役と、スキルが使う決定論的な操作のサブコマンド）と、`scripts/guard.py`（決まりのフック）の動きです。使い方は [README](../README.md) にあります。

判断の要らない操作は、文章の指示ではなくここで行います。同じ入力なら同じ結果になり、スキルごとに書き方がずれません。

## 中身

| ファイル | 役目 |
| --- | --- |
| `scripts/shipstack` | 指揮役と、決定論的な操作のサブコマンド（下の表） |
| `scripts/guard.py` | ワーカーのスキルの「守ること」を止める PreToolUse フック |
| `scripts/guard.sh` | フックの入口。python3 が無いときは git・gh・wrangler だけを止める |
| `tests/test_shipstack.py` | 試験。`tests/fakes/` の偽の `gh` と `claude` で、指揮役を最後まで回す |

`shipstack` は `scripts/` に置きます。最上位に `bin/` のあるプラグインは、claude.ai のアカウントに[入れられない](https://claude.com/docs/plugins/build)（クラウドの会話に届かない）ためです。`scripts/` は PATH に入らないので、スキルは `"${CLAUDE_PLUGIN_ROOT}/scripts/shipstack" <サブコマンド>` と呼び、`allowed-tools` も `Bash("${CLAUDE_PLUGIN_ROOT}/scripts/shipstack" check-plan *)` と同じ形で書きます。`${CLAUDE_PLUGIN_ROOT}` が置き換わるのは、SKILL.md の本文と `allowed-tools` です（[公式の説明](https://code.claude.com/docs/en/skills#available-string-substitutions)）。`references/` のファイルでは置き換わらないので、そこには打つコマンドを書かず、`shipstack <サブコマンド>` と名前だけを書きます。2026-12-26 に 2.1.358 で、`claude -p --plugin-dir` で読んだプラグインの、ふつうのスキルとフォークしたスキル（`context: fork`）の両方で、`allowed-tools` に書いたサブコマンドだけが許可なしに通ることを確かめました（場所の名前に空白があっても同じ）。

## 指揮役（shipstack run）

リポジトリのルートで、計画のディレクトリを渡して動かします。`<プラグインの場所>` は、プラグインを入れた場所です。計画のスキル（`/shipstack:writing-implementation-plan`）が最後の報告で、この場所を埋めたコマンドを示します。

```bash
<プラグインの場所>/scripts/shipstack run <計画のディレクトリ> [--dry-run] [--once] [--yes] [--retry] [--fresh]
```

ワーカーは `/shipstack:<スキル>` で起動します（プラグインの名前は、このスクリプトから見た `../.claude-plugin/plugin.json` から読む）。ワーカーには `--plugin-dir` でこのプラグインの根（このスクリプトから見た `..`）を渡すので、ワーカーは指揮役と同じ版のスキルと `shipstack` で動きます。同じ名前のインストール済みのプラグインは、その会話だけ置き換わり（[公式の説明](https://code.claude.com/docs/en/plugins/loading#name-conflicts)）、ワーカーを動かす設定のフォルダ（`CLAUDE_CONFIG_DIR`）にプラグインを入れていなくても動きます。

1. 計画の形を `check-plan` と同じ規則で確かめる。`problems` があれば、何も起動せずに止まる（`warnings` は件数だけを示す）
2. 計画の README の「開始前に人がすること」があれば、最初に一度だけ済んだかを聞く（端末で y。`--yes` で済んだものとする。答えは `.runs/prerequisites.json` に残り、項目が変わるまで聞かない）
3. 次のことを繰り返す
   1. git・機能の PR から状態を読み、`next` と同じ規則で次に行うことを 1 つ決める
   2. 機能ブランチが origin に無ければ、`origin/main` から作って push する
   3. 手元を機能ブランチの最新にする（未コミットの変更や、push していないコミットがあれば触らずに止まる。途中で切れたワーカーの続きなら、その変更はそのワーカーのものなので止まらない）
   4. ワーカーを `claude -p` で起動する（`--permission-mode auto --permission-prompts none`。人に聞く道具は外れる。`--plugin-dir` でこのプラグインを読ませる。`--effort` で手順ごとのエフォートを渡す（[下](#エフォート)）。`--settings` で決まりのフック（`guard.sh`）と、起動の確かめのフック、`ultracode`・`disableAllHooks`・`switchModelsOnFlag` の値、計画に「許可するコマンドのルール」があればそれ（[下](#許可するコマンドのルール)）、クラウドを読むだけにする auto mode の分類器への設定（`autoMode`。[下](#クラウドの-cli-とログイン)）を渡す。環境変数 `CLAUDE_CODE_RETRY_WATCHDOG=1` と `CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG=1` を付ける（[下](#途中で切れたとき)）。プロンプトの `/<スキル> <対象>` は標準入力で渡す）。ワーカーの発言の 1 行目、権限で拒否された操作、API の再試行を待っていることを流す
   5. ワーカーが思った設定で始まったかを、モデルを呼ぶ前に確かめる。合わなければワーカーを止め、理由を示して止まる（[下](#起動の確かめ)）
   6. ワーカーが結果ファイルを書かずに終わったら、途中で切れたとみなし、同じ会話を続きから再開する（[下](#途中で切れたとき)）。安全分類器に断られて終わったときは、再開せずに止まる（[下](#安全分類器に当たったとき)）。結果ファイルが `--status login`（クラウドの CLI がログインを求めた）なら、人のログインを待ってから同じ会話を続きから再開する（[下](#クラウドの-cli-とログイン)）
   7. ワーカーが `shipstack report` で書いた作業や環境の問題があれば示す（[下](#ワーカーの報告)）
   8. `verify` と同じ確かめ（結果ファイル、コミット、PR の進捗、手元）をする。CI を待つのは仕上げの後だけ（[下](#ci-を待たない)）。合わなければ、通知して止まる
4. 仕上げまで済んだら、[検証ファイル](#マージの前と後の検証shipstack-check)の項目と検証を始めるコマンド、ワーカーの報告と `workflow-feedback.md` の場所を示して終える。マージはしない（計画の README に `{{E2E}}` があれば、仕上げのワーカーが最後の push に E2E を流し、変わった記録を読んでからコミットしている）

止まったら、理由と、ワーカーの会話を開くコマンド（`claude -r <ID>`。`CLAUDE_CONFIG_DIR` で `~/.claude` 以外のアカウントを指定して動かしたときは、頭にその指定が付く）を出します。会話は設定のフォルダごとに保存されるので、ID ではほかのアカウントから開けません（記録ファイルのパスを `-r` に渡せば開ける）。直してから同じコマンドを打ち直すと、状態から続きを決め直します。同じ手順が 2 回続けてうまくいかなかったら、`--retry` を付けない限り 3 回目は起動しません（途中で切れただけの記録と、起動の確かめで止めた記録は数えない）。動きの記録は `.runs/history.jsonl` に 1 行ずつ残ります（渡したエフォートは `effort` に残る。権限で拒否された操作は `denials` に、理由と一緒に残る。動かした設定のフォルダは `config_dir`、API の再試行の回数は `api_retries`、途中で切れたものは `interrupted`、続きから再開した回数は `resumes`、安全分類器に当たって切り替わったモデルは `model_switches`、断られて終わったときのモデルは `refused`、起動の確かめで止めたものは `launch`、ワーカーが報告した作業や環境の問題の数は `reports` に残る）。

| 環境変数 | 既定 | 使いどころ |
| --- | --- | --- |
| `CLAUDE_CONFIG_DIR` | — | 2 つ目のアカウントで動かす（`CLAUDE_CONFIG_DIR=~/.claude-b shipstack run …`） |
| `SHIPSTACK_CLAUDE` | `claude` | ワーカーを起動するコマンド（試験では偽物） |
| `SHIPSTACK_PERMISSION_MODE` | `auto` | ワーカーの権限のモード（起動の確かめは、ワーカーがこのモードで始まったかを見る） |
| `SHIPSTACK_MODEL` | — | ワーカーのモデル |
| `CLAUDE_CODE_EFFORT_LEVEL` | — | Claude Code の環境変数。付けて打つと、どのワーカーも手順ごとのエフォートではなくこの値で動く（[下](#エフォート)） |
| `SHIPSTACK_NOTIFY` | `1` | `0` で macOS の通知を出さない |
| `SHIPSTACK_RESUME_PAUSE` | `60` | 途中で切れたワーカーを自動で再開する前に置く秒数 |
| `SHIPSTACK_GUARD` | `scripts/guard.sh` | `--settings` で渡す決まりのフックのコマンド（試験で、呼ばれたことを記録する包みに差し替える） |
| `CLAUDE_CODE_RETRY_WATCHDOG` | `1` | 指揮役がワーカーに付ける。`0` を付けて打つと、ワーカーは既定の 10 回で再試行をやめる |
| `CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG` | `1` | 指揮役がワーカーに付ける。別のアカウントで始めた会話の再開を止めない（[下](#途中で切れたとき)） |
| `SHIPSTACK_REPO` | — | git と gh を動かすリポジトリ。run がワーカーに渡すので、ワーカーが計画のディレクトリに cd しても動く |
| `SHIPSTACK_STEP` | — | run がワーカーに渡す作業名。`report` が報告に付ける |

### エフォート

指揮役は、ワーカーに `--effort` でエフォートを渡します。手順ごとの値は [README の「エフォート」](../README.md#エフォート)、フェーズの基準は [plan-format.md の「フェーズ表」](../skills/writing-implementation-plan/references/plan-format.md#フェーズ表) にあります。フェーズ表に「エフォート」の列の無い前の版の計画は、全フェーズが `high` で動きます。

- **根拠**: 公式の説明（[Claude Code](https://code.claude.com/docs/en/model-config#adjust-effort-level)、[API](https://platform.claude.com/docs/en/build-with-claude/effort)。2026-12-21 に読んだ）。Claude Code の既定のモデルは、多くのプランで Claude Opus 5.6、Enterprise では Opus 5.5（2.1.354 から）。どちらも既定は `medium` で、「`medium` から始めて明示し、前のモデルの設定を持ち越さず、自分の課題で水準を比べる。品質が保てるところは `low`、品質の伸びが費用に見合うところだけ上げる。`xhigh` と `max` は差を測った仕事にだけ使う」。Opus 5.6 は同じ水準でも Opus 5.5 と思考の量が違うので、公式は水準を測り直すよう勧める（下の「流し比べ」）。`medium` は「新しい機能の実装のような、範囲のはっきりした日々の開発」、`high` は「既存のコードベースのバグを直すような、検証が要り端が出やすい仕事」に当たる。前の版は何も渡さず、設定ファイルの値（ある利用者は `xhigh`）で全手順が動いていた
- **効く順**: `CLAUDE_CODE_EFFORT_LEVEL` ＞ スキルの frontmatter の `effort`（スキルが動いている間）＞ 会話で選んだ水準 ＞ `--effort` ＞ 設定ファイル（`modelSettings`・`effortLevel`）＞ モデルの既定。`--effort` は設定ファイルより強いので、`~/.claude/settings.json` で `xhigh` にしていても、ワーカーは表の値で動く。ワーカーのスキルの frontmatter には `effort` を書かない（書くと `--effort` が効かなくなる）
- **全ワーカーを 1 つの値で動かす**（流し比べなど）: `CLAUDE_CODE_EFFORT_LEVEL=high shipstack run …` と打つ。指揮役は始めにそう知らせ、`history.jsonl` にもその値を残す
- **効いた値を確かめる**: `usage` の「モデル（エフォート）」の列は、会話の記録にある実際の値を出す
- **流し比べ**: 公式は自分の課題で水準を比べるよう勧める。終わった計画から性格の違うフェーズ（新しいものを足すだけ、既存の振る舞いを変える、など）を選び、同じ起点のコミットから水準を変えて流し、`usage` の時間とトークン、完了の条件と検査、止まったか、手戻りを比べる。Opus 5.6 では、`medium` に下げても費用は約 1 割しか減らなかった（2026-12-22。[比べ方と結果](experiments.md#opus-56-でフェーズのエフォートを測り直す)）
- 要件定義と計画（`defining-requirements`・`writing-implementation-plan`）と、その点検は `high`（各スキルの frontmatter）。対話のスキルの `effort` は、スキルが動いたターンの終わりまでしか効かない（AskUserQuestion の答えはターンの中）。後から普通のメッセージで頼むと、会話の水準（設定ファイル、無ければモデルの既定の `medium`）に戻る。`allowed-tools` の事前の許可も、次のメッセージで外れる。このため 2 つのスキルは、報告の前の問いをすべて AskUserQuestion で行い、文章で聞いて答えを待たない

### CI を待たない

フェーズ・main の取り込み・決定と学びの記録のワーカーは、push の後に CI を待たずに終え、指揮役も待たずに次の手順を起動します。ある機能の計画（2026-11-07）では、各フェーズが push の後に 7〜10 分（フェーズの時間の約 3 分の 1）CI を待っていました。

- 前の push の CI は、次のフェーズのワーカーが、実装を終えて自分の push をする前に `previous` で確かめる。落ちていれば、そのフェーズで直してそのフェーズのコミットに含める。手元で再現せず原因がコードに無さそうな失敗は、書いて進む（次の push の CI がもう一度確かめる）
- 確かめるのを push の後ではなく前にするのは、同じ PR への次の push で、走っている CI が取り消されるため（GitHub Actions の `concurrency` の `cancel-in-progress`）。次の push の前なら、前の CI はたいてい終わっていて、待つ時間はほとんど無い
- 1 つ前のフェーズの「push の後の確認」も、そのとき確かめる。プレビュー環境は、まだ前の push の状態にある
- 最後のフェーズと決定と学びの記録の push の CI、最後のフェーズの「push の後の確認」は、仕上げのワーカーが確かめて直す。指揮役は仕上げの後に CI を待ち（最長 3600 秒）、通っていなければ止まる。緑でない CI のままマージ待ちにはならない

### 起動の確かめ

ワーカーは誰もいないところで動くので、思った設定で始まらなかったワーカーは、モデルを呼ぶ前に止めます。指揮役は、ワーカーの stream-json の最初の `system/init`（[公式の説明](https://code.claude.com/docs/en/headless#read-session-metadata)）と、それより前に流れるフックの記録を読み、次のどれかに当たれば、ワーカーを止めて理由を示し、止まります。

| 確かめること | 合わないとき |
| --- | --- |
| `permissionMode` が `auto`（`SHIPSTACK_PERMISSION_MODE` の値） | auto mode が使えない（設定の `disableAutoMode`、対応していないモデル、サーバー側で止まっている）と、Claude Code は Manual で始める（[公式の説明](https://code.claude.com/docs/en/permission-modes)）。`--permission-prompts none` と組むと、書き込みがすべて拒否されたまま 1 手順を使い切る |
| `claude_code_version` が 2.1.345 以上（`permissionMode` が `auto` のとき。版が載っていなければ確かめない） | 2027-02-16 から auto mode はサーバー側の確かめを要り、それより前の版では確かめの要る操作が拒否されるか、API が 400（`Auto mode needs a newer version of Claude Code`）で断る（[公式の説明](https://code.claude.com/docs/en/auto-mode-classifier-billing#when-the-fallback-ends)）。計画は日をまたいで動くので、日付によらず確かめる |
| `plugins` に shipstack がある | プラグインが読み込めないと、`/shipstack:<スキル>` が展開されない。`plugin_errors` を理由に添える |
| `--settings` の SessionStart のフック（標準エラーに `shipstack-hooks-on` と書くだけ）の `hook_response` が流れた | `--bare`（公式は将来 `-p` の既定にすると予告している）、`CLAUDE_CODE_SIMPLE`、管理者の設定の `disableAllHooks` や `strictPluginOnlyCustomization` では `--settings` のフックが動かず、決まりのフック（`guard.sh`）が効かない |

- 止めたワーカーは何もしていないので、失敗として数えない（`--retry` は要らない）。`history.jsonl` には `launch: true` で残る。新しい会話は捨て、続きから再開しようとした会話は残すので、直してから打ち直すと同じ会話の続きから進む
- 読んだ shipstack の場所が指揮役と違うとき（管理者の設定でプラグインが固定されていると、`--plugin-dir` は使われない）は、止めずに知らせる
- `--settings` には、ほかに `"ultracode": false` と `"disableAllHooks": false` を入れる。コマンドラインの設定はプロジェクトとユーザーの設定より強い（[公式の説明](https://code.claude.com/docs/en/settings#settings-precedence)）ので、利用者の設定に `ultracode` が付いていてもワーカーが手順ごとに dynamic workflow を組まず、リポジトリの設定の `disableAllHooks` で決まりのフックが止まることもない
- `"switchModelsOnFlag": true` も入れる（[下](#安全分類器に当たったとき)）
- 2026-11-18 に 2.1.327 で確かめた: auto mode を設定で止めると `permissionMode` が `default` になる。`--bare` では `--settings` の SessionStart のフックの記録が流れない（`--plugin-dir` のプラグインと `permissionMode` は bare でも変わらないので、フックで見分ける）。`--plugin-dir` のプラグインは `source: "shipstack@inline"` で読まれ、インストール済みのものと置き換わる

### 安全分類器に当たったとき

Claude のモデルには、サイバーセキュリティ・生物・暗号の解読・LLM の研究に当たる要求を断る安全分類器があります。Claude Opus 5.6 は、生物、暗号と数学の研究、LLM の事前学習で、Opus 5.5 より多く断ります（[公式の説明](https://platform.claude.com/docs/en/models/opus-5-6/whats-new-opus-5-6#refusals-and-fallback)）。ふつうの暗号の実装は断らないつもりだとされていますが、誤って当たることはあり、CLAUDE.md や git の状態だけで当たることもあります（[公式の説明](https://code.claude.com/docs/en/model-config#check-what-triggered-fallback)）。

- **切り替えて続ける**: 指揮役は `--settings` で `"switchModelsOnFlag": true` を渡す。Claude Code は、分類ごとに決まったモデル（Opus 5.6 なら、暗号の解読と LLM の研究は Opus 5.5、生物は Opus 5、サイバーセキュリティは Opus 4.8）で要求をやり直し、その会話は切り替え先のモデルで続く。サブエージェントが当たったときは、サブエージェントの要求だけが切り替わる（[公式の表](https://code.claude.com/docs/en/model-config#automatic-model-fallback)）。利用者の設定が `false`（毎回聞く）だと、聞く相手のいない `claude -p` は拒否のエラーで終わる（[公式の説明](https://code.claude.com/docs/en/model-config#ask-before-switching)）ので、アカウントごとの設定に任せない。対話の会話の設定は変わらない
- **知らせる**: `system/model_refusal_fallback` を読み、「⚠ 安全分類器に当たったので、モデルを … から … に切り替えて続けています」と流す。終わった手順の行にも切り替え先を添え、`history.jsonl` の `model_switches` に残す。切り替わったフェーズは、差分を読むときに気をつける
- **断られて終わったら止まる**: 切り替え先が無いと `system/model_refusal_no_fallback` が流れ、ワーカーは結果ファイルを書かずに終わる。断られた内容は会話に残り、再開しても同じように断られることがある（[公式の説明](https://code.claude.com/docs/en/errors#usage-policy-refusal)）ので、自動では再開せずに通知して止まる。`SHIPSTACK_MODEL` で別のモデルを指定して打ち直すと同じ会話の続きから進み、手元を片付けて `--fresh` を付けると新しいワーカーで始める。サブエージェントだけが断られ、ワーカーが作業を続けたときは止めない
- 出来事の形と設定の効き方は、2026-12-22 に公式の文書で確かめた（[Agent SDK の説明](https://code.claude.com/docs/en/agent-sdk/typescript)）。本物の分類器に当てては確かめていない。このとき残っていた、Opus 5.5 のワーカーの会話 92 件には、拒否は無かった

### 途中で切れたとき

ワーカーは誰もいないところで動くので、API に届かないときは Claude Code 自身に待たせ、それでも切れたら同じ会話を続きから再開します。ある機能のフェーズ（2026-11-07）は、DNS が引けない状態（`ENOTFOUND`）の約 3 分で既定の再試行 10 回を使い切って終わり、手元に未コミットの変更 19 件を残しました。前の指揮役は、打ち直しても「未コミットの変更があります」で止まり、続けられませんでした。

- **待つ**: ワーカーに `CLAUDE_CODE_RETRY_WATCHDOG=1` を付ける（[公式の説明](https://code.claude.com/docs/en/errors#tune-retry-behavior)）。一時的な失敗（通信が切れた、サーバーの失敗）は 300 回（約 3 時間）まで、`429`・`529` は戻るまで、利用上限は戻る時刻まで再試行する。指揮役は `system/api_retry` を読んで「⏳ API に届かないので再試行を待っています（…、次は 15:45:00）」と流し（1 回目、10 回ごと、理由が変わったとき、10 分以上待つとき。10 分以上なら通知も出す）、戻ったら「↺ API に戻りました」と流す。2026-11-07 に、途中でネットワークを 4 分止めたところ、watchdog 無しは 10 回目（約 3.4 分）で `ECONNREFUSED` で終わり、有りは戻った後に続けて最後まで終えた
- **続きから再開する**: それでもワーカーが結果ファイルを書かずに終わったら（3 時間を超える不通、応答の途切れ、エラー無しで終わったのに結果ファイルが無い、など）、60 秒おいて、同じ会話を `claude -p --resume` で続きから再開する。1 回の run で 2 回まで。その後は通知して止まり、同じコマンドを打ち直すと、同じ会話の続きから再開する。利用上限らしい失敗（`limit`・`上限` を含む）は、すぐには再開せずに止まる
- **Ctrl+C・端末を閉じた**: 起動の前に `.runs/active.json`（手順、会話の ID、設定のフォルダ、始めた時刻）を書き、ワーカーが結果ファイルを書いて終えたら消す。指揮役ごと止まっても、打ち直すとこれを読み、同じ会話の続きから再開する。手元の未コミットの変更と push していないコミットは、そのワーカーのものとして触らない
- **指揮役が思いもよらない誤りで落ちた**: ワーカーを止めてから、トレースバックを出して終わる。止めないと、ワーカーは確かめも記録もされないまま作業を続け、打ち直した run が同じ会話を同じチェックアウトで再開して、2 つが同時に動く。2026-11-26 に、分類器の拒否の出来事（`system/permission_denied`。`message` は発言ではなく、モデルに返した拒否の文字列）を発言と読んで指揮役が落ち、ワーカーだけが動き続けた。会話は Ctrl+C と同じく残り（`.runs/history.jsonl` に `interrupted` として記録する）、shipstack を直して打ち直すと続きから再開する
- **再開のプロンプト**: 最初の指示（`/<スキル> <対象>`）と切れた理由を示し、始める前の確認（`preflight`。未コミットの変更があると止まる）をやり直さず、`git status` と `git log -1` で手元を確かめて、切れた手順から結果ファイルまで進めるように頼む
- **決まりのフック**: 再開した会話（`claude -p --resume`）では、スキルの frontmatter のフックが登録されない（2026-11-07 に 2.1.319 で確かめた。新しい会話では止めたコマンドが、再開した会話ではフックが呼ばれずに通った）。このため指揮役は、どのワーカーにも `--settings` の `hooks` で同じ `guard.sh <役目>` を渡す。新しい会話では 2 回動くが、結果は同じ
- **別のアカウントで続ける**: `--resume` には会話の記録ファイルのパスを渡す。パスなら、別の設定のフォルダ（`CLAUDE_CONFIG_DIR`）からでも同じ会話を続けられ、続きは元のファイルに書き足される（2026-11-07 に確かめた）。Claude Code 2.1.341 から `claude -p` は、ほかのアカウントか API キーで始めた会話を続ける前に止まる（段階的に展開。[CHANGELOG](https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md) の 2.1.341）ので、指揮役はワーカーに `CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG=1` を付ける（同じ働きの `--allow-account-switch` は、2.1.340 以前が知らないフラグとして落ちるので使わない）。利用上限を待たずにアカウントを替えたいときは、Ctrl+C で止め、`CLAUDE_CONFIG_DIR` を替えて打ち直す。Claude Opus 5.6 の思考は、それを作ったアカウント（か、つないだアカウント）でしか使えず、ほかのアカウントではエラーを出さずに外される（[公式の説明](https://platform.claude.com/docs/en/build-with-claude/preserved-thinking#account-bound-thinking)）。会話の発言と道具の結果は残るので続けられるが、それまでの考えは引き継がれない。急がなければ、同じアカウントで上限が戻るのを待つ
- **待つ間に人が続けた**: 打ち直すまでの間に、人が会話を開いて結果ファイルまで書き終えていたら、起動せずに確かめる
- **続けずに捨てる**: 手元の変更を片付けてから `--fresh` を付けて打ち直すと、途中の会話を捨て、新しいワーカーで始める
- 前の指揮役が「ワーカーが失敗で終わりました」と記録したワーカー（`active.json` が無い）も、手元に未コミットの変更があれば、最後の記録の会話を続きから再開する

### 使った時間とトークン（usage）

計画ごとに、要件定義から仕上げまでの手順ごとの時間・モデル・エフォート・トークン・推定費用を残します。フローを直す材料にするためで、計画のディレクトリはマージの後も残します。ある機能の計画（2026-11-07）では、要件定義と計画（点検のサブエージェントを含む）だけで、全体のトークンの約半分を使っていました。

- **数字の正は Claude Code の会話の記録**（`<設定のフォルダ>/projects/<フォルダ>/<会話の ID>.jsonl` と、その `subagents/`）。発言ごとの `message.usage`（入力・キャッシュの読み書き・出力・思考のトークン）、`message.model`、`effort`、ターンごとの `system/turn_duration`、会話の合計の `cost-state`（推定費用と API の時間）を読む。記録は `cleanupPeriodDays`（既定 30 日）で消えるので、読めるうちに `.runs/usage/<会話の ID>.json` に写す。消えた後は写しから出す
- **どの会話を数えるか**: 要件定義と計画のスキルが、自分の会話の ID を `session` で `.runs/sessions.jsonl` に書く（対話の会話は指揮役が起動しないため）。ワーカーは `history.jsonl` の会話。指揮役の外で動いたワーカー（手で起動した、指揮役が記録する前に止まった）は、同じフォルダの会話の最初のコマンド（`/shipstack:implementing-plan-phase <計画書>` など。前の名前の `/plan-phases:…` と、プラグインの名前の無い前の版の形も読む）から見つける
- **時間**: ワーカーは指揮役が測った経過（途中で切れて再開したら足す）。要件定義と計画は、AI が動いた時間（ターンの合計。人が考えている間を除く）。ターンの記録は重なることがあるので（ある計画は、135 分の会話を 204 分と数えていた）、重なった所は 1 回だけ数える
- **数えないもの**: 要件定義と計画の会話で、最初のワーカーが始まった後の発言（同じ会話で別のことを続けたとき）。同じ会話の起動が 2 回あっても、トークンは 1 回だけ数える
- **推定費用**は Claude Code の推定（`cost-state`）で、請求ではない（サブスクリプションでは利用枠から出る）。会話を閉じる前などで推定の無い会話は「—」、一部だけのときは「+」を付ける。トークンは発言の記録から数えるので、Claude Code の補助の呼び出し（会話の題名づけなど）は入らない
- 指揮役は、始めるとき（要件定義と計画の会話）と、各ワーカーの後に写し、仕上げまで済んだら合計を出す

### 許可するコマンドのルール

ワーカーは auto mode で動くので、外部に書き込む操作（PR にラベルを貼る `gh api` など）は分類器が判定します。分類器は利用者の発言を許可として読みますが、計画の README に文章で書いた「許可するコマンド」は、ワーカーがスクリプトの出力として読むだけなので許可になりません。このため、ある計画のフェーズ 1（2026-11-05）では、許可したはずのラベル貼りが「Unrequested Commit in a Connected App」で拒否され、プレビュー環境の確認がすべて人の手に回りました。

計画の README の「プロンプトに入れる値」に、次の欄を足すと、指揮役がワーカーに `--settings '{"permissions":{"allow":[…]}}'` で渡します。欄は任意で、無いか「なし」なら何も渡しません。

```md
| `{{許可するコマンドのルール}}` | `Bash(gh api 'repos/{owner}/{repo}/issues/*/labels' -f 'labels[]=preview')`、`Bash(gh run view *)` |
```

- 書き方は Claude Code の[許可ルール](https://code.claude.com/docs/en/permissions)。1 つずつコードの書式で書く。`*` はサブコマンドの後に置く。道具の名前だけ、`Bash(*)`、サブコマンドより前に `*` があるもの（`Bash(gh *)` は `gh pr merge` まで通す）、`Read(**)` のような広いルールは、起動する前に止める
- 許可ルールに合う操作は、分類器を通らずに通る（`--debug` の `permissionDecisionMs` が数 ms。合わないものは分類器に回り数秒かかる。2026-11-05 に Claude Code 2.1.318 で確かめた）
- `&&`・`;`・`|` でつないだコマンドは、つないだ一つ一つがルールに合うか、読み取りだけのコマンドでないと、全体が分類器に回る。`gh pr edit 11 --add-label preview 2>&1; echo "exit=$?"` は分類器に回った。スキルは許可したコマンドを単独で実行させる
- 注意: `*` を含むルールは、`$(…)` やバッククォートで埋め込んだコマンドまで分類器を通さずに通すことがある（`gh pr edit $(<任意のコマンド>) --add-label preview` がルールで通った）。公式の例（`Bash(npm run *)` など）も同じ性質を持つ。ルールは計画に要る最小限にし、`Bash(echo *)` のような、何にでも付けられるコマンドのルールは書かない
- 手で 1 つずつ進めるときは、同じ JSON を `claude --settings '…'` で渡すか、リポジトリの `.claude/settings.local.json` の `permissions.allow` に書く

### クラウドの CLI とログイン

ワーカーはクラウドを読むだけにします。作る・変える・消す・デプロイするのは人と GitHub Actions（main へのマージ）です。そのうえで、ワーカーがログ・設定・データを読めるように、計画の README の「プロンプトに入れる値」に、読むクラウドの CLI とアカウントを書きます（任意。無いか「なし」なら、分類器に伝えない）。

```md
| `{{クラウドの CLI}}` | `wrangler --profile work`、`gcloud --configuration default` |
```

- 形は決めない。書かれたまま、ワーカー（`shipstack values`）と auto mode の分類器に渡す。どの CLI でも書ける
- **読むだけにする**: 指揮役はワーカーに `--settings` の `autoMode` を渡す。`hard_deny` に、クラウドのリソースを作る・変える・消す・デプロイしないこと（CLI を直接打つものも、package.json のスクリプト・IaC・API への直接の呼び出しを通すものも）と、ログインと資格情報を出す操作をしないことを文章で書く。`{{クラウドの CLI}}` のアカウントは、`environment` と `allow` で「読むのは作業の一部」と伝える（既定の分類器は、作業フォルダとリポジトリの remote だけを信頼する）。分類器は `.claude/settings.json` の `autoMode` を読まないが、`--settings` のものは読む（[公式の説明](https://code.claude.com/docs/en/auto-mode-config)。2026-12-09 に 2.1.340 で、`claude --settings '{"autoMode": …}' auto-mode config` に出ることを確かめた）
- shipstack は、クラウドの CLI のサブコマンドやフラグを読み分けない。どれが書き込みかは分類器が決める（CLI の仕様が変わっても、shipstack を直さずに済むように）。決まりのフック（`guard.py`）が wrangler で止めるのは、前からある秘密の値の書き込みだけ
- 「許可するコマンドのルール」に当たるコマンドは、分類器を通らずに通る。クラウドに書くコマンド（`wrangler d1 execute *` のような、書き込みにも使えるもの）はルールに書かない
- **ログイン**: 指揮役は、ログインできているかを前もって確かめない（CLI ごとに確かめ方が違い、変わりうるため）。ワーカーは CLI にログインを求められたら、ログインのコマンドは打たずに、結果ファイルを `--status login` で書いて終える（`--stopped-reason` に、CLI のエラーの 1 行と、CLI が示したログインのコマンド）。指揮役は結果ファイルを消し（失敗としては数えない）、通知して理由を示す。端末なら、人が別の端末でログインして Enter を押すのを待ち、同じ会話を続きから再開する。端末でなければ止まり、打ち直すと続きから再開する。まだログインできていなければ、ワーカーがもう一度 `--status login` で終える
- 要件定義と計画のスキルは、利用者との会話の中で CLI がログインを求めたら、AskUserQuestion でログインを頼む
- クラウドに書く作業（プレビューへの試験データの投入、資源の作成など）は、実装に要るものなら計画の「開始前に人がすること」に、確かめに要るものなら[検証ファイル](#マージの前と後の検証shipstack-check)に回す

### クラウドの会話での資格情報

クラウドの会話では、人がブラウザで行うログイン（`wrangler login`、`gcloud auth login`）が[使えません](https://code.claude.com/docs/en/cloud-environments#what-carries-over-from-your-setup)。読むだけの資格情報を、環境の[ネットワークシークレット](https://code.claude.com/docs/en/cloud-environments#add-network-secrets)に人が登録します。値は会話の VM に入らず、proxy が送り先のホストを見て要求に付けます。

| | Cloudflare（wrangler） | Google Cloud（gcloud） |
| --- | --- | --- |
| 用意するもの | 読むだけの API トークン（期限を付ける） | 読むだけのロールを付けた専用のサービスアカウントの鍵（JSON） |
| 種類 | Bearer | GCP access token (with Service Account Key) |
| 送り先 | `api.cloudflare.com` | `*.googleapis.com` |
| 環境変数 | `CLOUDFLARE_API_TOKEN=proxy-injected`（本物ではない目印。無いと wrangler がログインを求める）と `CLOUDFLARE_ACCOUNT_ID` | 要らない（`CLOUDSDK_AUTH_ACCESS_TOKEN` は、会話が始めから持つ） |
| CLI | リポジトリの依存の wrangler を使う | 始めから入っている |

- 計画の `{{クラウドの CLI}}` は、手元と同じでよい。`CLOUDFLARE_API_TOKEN` があると、wrangler は `--profile` を[使わない](https://developers.cloudflare.com/workers/wrangler/profiles/#profiles-and-environment-variables)（2026-12-26 に wrangler 4 で確かめた）
- 1 つのホストに送るシークレットは、環境ごとに 1 つだけ。Cloudflare のアカウントや Google Cloud のプロジェクトごとに環境を分ける
- 読むだけの決まりは分類器も守らせるが、資格情報の権限でも書けないようにしておく。デプロイの資格情報は渡さない（GitHub Actions が持つ）
- `wrangler tail` は WebSocket を使うので、クラウドの会話の proxy を通らない。ログは手元で読む
- 2026-12-26 の時点で、本物の資格情報を登録して読むところまでは確かめていない

### ワーカーの報告

人のいない実行では、ワーカーが当たった問題を回り道して済ませると、誰にも見えません。ワーカーは、作業や環境の問題（計画書のコマンドが書いたとおりに動かない、shipstack やスキルのスクリプトが落ちるか黙って失敗する、資格情報や権限が効かない、計画書と今のコードが食い違う）に当たったら、止まらずに `shipstack report` で 1 件ずつ書いて続けます。直せたものや回り道できたものも書きます。

- 指揮役は、各手順の後にその手順の報告を示し、記録（`history.jsonl`）に件数を残す。仕上げまで済んだら、報告のファイルの場所を示す
- 決定と学びの記録は `shipstack stops` で報告を読み、フローや計画の雛形、shipstack とスキルのスクリプトの問題は、1 回でも `workflow-feedback.md` に書く（リポジトリの中の対策は、2 回以上のものだけ）
- 止まるかどうかの決まりは変わらない。報告は止まる理由にならない
- Anthropic の [Unhobbling agent harnesses](https://claude.dev/blog/unhobbling-agent-harnesses/)（2026-12-08）が、人のいない実行に問題を報告する道具を渡すよう勧めている。それまでは、決定と学びの記録がコミットメッセージから推し量って `workflow-feedback.md` に書くだけで、フェーズのワーカーが同じ回り道を 5 回繰り返しても、直接の報告は無かった

### マージの前と後の検証（shipstack check）

仕上げのワーカーは、テスト・CI・E2E で確かめられずに残ったことを、計画のディレクトリの検証ファイル `checks.json` に書きます（形は [checks-format.md](../skills/finalizing-feature-pr/references/checks-format.md)）。人がいるときに次を打つと、Claude Code の新しい会話が開き、検証がすぐに始まります。

```bash
<プラグインの場所>/scripts/shipstack check <計画のディレクトリ>
```

- **マージの前か後か**は、PR の状態で決める。開いていれば `before_merge`（プレビュー環境）、マージ済みなら `after_merge`（本番）。残りが無ければ会話を開かずに、マージできることか、次にいつ打つかを示す
- **プレビュー環境が要るか**は、仕上げのワーカーが実際の差分で決め、理由を `before_merge_reason` に書く。要らなければ項目は無く、プレビューのラベルも貼らない。要るときは、検証の会話が PR にラベル（計画の `{{プレビューのラベル}}`）を貼り、デプロイを待つ。プレビュー環境の無いリポジトリでは、`check-file` が preview の項目を止める
- **対話の会話で動かす**のは、ログインなどを人に頼むため。`claude -p` では AskUserQuestion を使えない（[公式の説明](https://code.claude.com/docs/en/headless#turn-off-permission-prompts-in-unattended-runs)）。会話には `--permission-mode auto`、`--plugin-dir`、決まりのフック、auto mode の分類器への設定を渡し、ブラウザか人の作業がある項目が残っていれば `--chrome` も付ける（[公式の説明](https://code.claude.com/docs/en/chrome)）。Chrome の拡張は、Claude Code と同じアカウントと組織でログインしておく。`CLAUDE_CONFIG_DIR` で別のアカウントを使うなら、拡張もそのアカウントに合わせる
- **人の作業**は、ログイン、秘密の値の入力、実機での操作などだけ。会話がその直前まで進めてから頼む
- **書き込み**: プレビューには、項目に書いてあれば聞かずに書く。本番に書き込む項目（`env` が production で `writes` が true）は 1 件ごとに人に聞く。コマンドは決まりのフックが許可を求め（auto mode でもフックの `ask` は人に届く。[公式の説明](https://code.claude.com/docs/en/hooks#pretooluse-ask-decisions-in-auto-mode)）、ブラウザの操作は会話が AskUserQuestion で聞く。項目に無い本番への書き込みは、分類器に `soft_deny` で止めさせる
- **結果**は項目ごとに `.runs/check-results.jsonl` に、証拠と、そのときのコミットと一緒に残る。もう一度打つと、不合格と、まだの項目だけを検証する（`--all` ですべて）。項目の中身を変えると、その項目の前の結果は使わない。合格した後に push があれば、会話が差分を見て、関わる項目だけをやり直す
- **不合格**は記録して報告するだけで、コードは直さない。直すかは人が決める
- **待つ項目**（`wait`。「マージの 7 日後」など）は、時刻が来るまで残りに数えない。時刻の後に同じコマンドを打つ
- 形を JSON にしたのは、`scripts/shipstack` が Python の標準ライブラリだけで動くため（YAML の読み取りは標準ライブラリに無い）

### 次に行うことの決め方（next）

上から順に見て、最初に当たったものを行います。

1. 機能の PR がマージ済み、または機能ブランチがマージコミットで main に入っている → 何もしない
2. 機能ブランチが origin に無い → 作る
3. main が進んでいる → `merging-main-into-feature`
4. コミットの「フェーズ:」の行に無い作業名のうち、フェーズ表でいちばん上のもの → `implementing-plan-phase`
5. 機能の PR が仕上げ済み（本文に「進捗」の節が無い。0.8 までが付けたタイトルの `WIP:` も無い） → 何もしない（マージ待ち）
6. 決定と学びの記録が済んでいない（「手順: <計画名>-decisions」のコミットも、PR の進捗のその行のチェックも無い） → `recording-plan-decisions`
7. → `finalizing-feature-pr`

## GitHub の読み書き

GitHub は REST（`gh api`）で読み書きします。[クラウドの会話](https://code.claude.com/docs/en/cloud-environments#github-proxy)では GraphQL が 403 になり、GraphQL を使う `gh pr` と `gh issue` が動かないためです。手元でもクラウドでも同じ動きになります。

- PR は、機能ブランチと向き先で探す。開いているもの、マージ済み、閉じたものの順に選ぶ
- CI は、PR の先頭のコミットのチェック（GitHub Actions など）とステータス（外のサービス）を合わせ、`gh pr checks` と同じ区分に分ける。同じワークフローを同じきっかけで流し直したら、新しいほうだけを見る
- draft を外す操作は GitHub の REST に無い。手元では `gh pr ready` を使い、GraphQL を断られたら、クラウドの会話の proxy が用意する `POST /repos/{owner}/{repo}/pulls/{n}/ccr/ready_for_review` を使う
- `gh run`（一覧、ログ、待つ）は REST なので、クラウドでもそのまま使える（2026-12-26 に 2.1.358 で、`gh run view --log` まで確かめた）

## サブコマンド

`run` と `check` は人が読む文を、`commit-skeleton`・`pr-body`・`finalize-record` は下書きの文を出します。ほかは結果を 1 つの JSON で出します。終了コードは 0 成功、1 確かめた結果が合わない・止まった・失敗（`problems` か `error` に理由）、2 使い方の誤りです。

| サブコマンド | すること |
| --- | --- |
| `run <計画のディレクトリ>` | 指揮役（上） |
| `next <計画のディレクトリ>` | 次に行うことと、状態の要約を出す。何も変えない |
| `verify <計画のディレクトリ> <phase・merge-main・decisions・finalize> [作業名]` | ワーカーの後の確かめ |
| `values <計画のディレクトリ> [--require <欄>...]` | 計画の README の「プロンプトに入れる値」を読む。「なし」は null。`--require` の欄が表に無ければ失敗 |
| `check-requirements <計画のディレクトリ>` | 要件定義書（`requirements.md`）が、計画のスキルと点検の読む形になっているかを確かめる（[下](#要件定義書の形check-requirements)）。`problems` があれば終了コード 1 |
| `check-plan <計画のディレクトリ>` | 計画の README と計画書が、スキルと指揮役の読む形になっているかを確かめる（[下](#計画の形check-plan)）。`problems` があれば終了コード 1 |
| `preflight <計画のディレクトリ> [--require-phases-done]` | `git fetch origin` をして、今のブランチ、origin との差、未コミットの変更、済んだフェーズを確かめる |
| `pr-create <計画のディレクトリ>` | 機能の PR が無ければ、README の「機能の PR の本文」の「なぜ」と「進捗」を本文に（帰属の行を足す）、「PR のタイトル」をタイトルにして draft PR を作る。有れば URL を返すだけ。リポジトリが draft に対応していなければ、ふつうの PR で作る（`draft` が false） |
| `pr-check-off <計画のディレクトリ> <目印> <ハッシュかなし>` | 機能の PR の進捗で、目印（作業名か「決定と学びの記録」）を含む行をちょうど 1 行だけ `[x]` にして書き足す。ほかの行は変えず、書き戻した後に読み直して確かめる |
| `pr-body <計画のディレクトリ>` | 仕上げた PR の本文（なぜ、変更点、ADR）の下書き |
| `finalize-record <計画のディレクトリ>` | PR に載せない詳しい記録の下書き。完了の条件、変えてはいけないこと、対象外、残したものと残さなかった決定を、README・計画書・コミット・結果ファイルから写す |
| `pr-finalize <計画のディレクトリ> <本文のファイル> <記録のファイル>` | 本文（決まった節だけ、1,500 字以内、チェックボックス無し）、記録（完了の条件ごとの根拠か理由）、検証ファイルを確かめ、記録を `.runs/finalize-record.md` に残し、draft を外して、タイトルと本文を書く。満たしていない完了の条件は、本文にもあることを確かめる |
| `check <計画のディレクトリ> [before-merge・after-merge] [--all] [--dry-run]` | 検証ファイルの残りの項目を、新しい対話の会話で検証する（[上](#マージの前と後の検証shipstack-check)） |
| `check-materials <計画のディレクトリ>` | 検証ファイルの材料（各ワーカーの `manual_steps`、「push の後の確認」、「マージの後に行うこと」、プレビューのラベル）を集める |
| `check-file <計画のディレクトリ>` | 検証ファイルの形を確かめる。`problems` があれば終了コード 1 |
| `check-list <計画のディレクトリ> [before-merge・after-merge] [--all]` | 項目と今の結果、残りの id、PR の番号とコミットを出す。決まりのフックのために、計画の場所を `.git/shipstack-check-plan` に書く |
| `check-record <計画のディレクトリ> <id> <pass・fail・blocked・skipped> --evidence "<結果>"` | 検証の結果を `.runs/check-results.jsonl` に 1 行書く |
| `ci <計画のディレクトリ>` | CI が終わるまで待つ（最長 540 秒）。`pass`・`fail`・`pending`（時間切れ。呼び直す）・`none`（機能の PR が無いか、チェックが現れない）。落ちたチェックには、ログを読むための `run_id` が付く |
| `previous <計画のディレクトリ> <作業名>` | フェーズのワーカーが push の前に呼ぶ。`ci` と同じく前の push の CI を待ち、`previous` に 1 つ前のフェーズの作業名・計画書・`post_push`（計画書の「push の後の確認」と、そのフェーズが結果ファイルの `post_push` に書いた、push の後にしか確かめられなかった完了の条件。前の版のワーカーがコミットで「（push の後に確かめる）」とした条件も読む）を付けて出す。最初のフェーズでは `previous` が null |
| `result <計画のディレクトリ> --name … --skill … --status …` | 結果ファイルを `.runs/<名前>.json` に書く。`--previous-ci` は、フェーズが push の前に確かめた前の push の CI（指揮役が終わった手順の行に出す）、`--ci` は仕上げが待った CI。`--post-push`（フェーズ: push の後にしか確かめられなかった完了の条件。次のフェーズと仕上げが読む）、`--manual-step`（人が手で行う確認）、`--not-kept`（決定と学びの記録が残さなかった決定。コミットしないときも PR に写す）は繰り返せる。`--status login` は、クラウドの CLI がログインを求めたとき（`--stopped-reason` に CLI とエラーの 1 行と、CLI が示したログインのコマンド。指揮役が人のログインを待ってから、同じ会話の続きから再開する） |
| `report <計画のディレクトリ> "<起きたこと>" [--name …]` | ワーカーが当たった作業や環境の問題を、止まらずに `.runs/reports.jsonl` に 1 行書く。作業名は `--name` か、指揮役が渡す `SHIPSTACK_STEP` から付く（[上](#ワーカーの報告)） |
| `stops <計画のディレクトリ>` | `.runs/history.jsonl` のうち、うまくいかなかった記録（`stops`）と、ワーカーの報告（`reports`）を出す（決定と学びの記録が、繰り返した問題とフローの問題を見つけるのに使う） |
| `session <計画のディレクトリ> <requirements・plan> <会話の ID>` | 要件定義と計画のスキルが、自分の会話の ID（スキルの `${CLAUDE_SESSION_ID}`）を `.runs/sessions.jsonl` に書く（同じものは 1 回だけ） |
| `usage <計画のディレクトリ> [--json]` | 計画の会話ごとの時間・モデル・エフォート・トークン・推定費用を集め、`.runs/usage/<会話の ID>.json` に写してから、手順ごとと合計を出す（[下](#使った時間とトークンusage)） |
| `commit-skeleton <phase・decisions・merge-main・fix> …` | コミットメッセージの下書き。指揮役が見分けに使う行（「フェーズ: <作業名>」「手順: <計画名>-decisions」）は、ここで書く。計画書はリポジトリの外にあって使い捨てなので、計画書が無いと読めない中身（計画書の節の写し、計画との差、計画への影響）は下書きに入れない |
| `commit-check <種類> <ファイル> [--plan …]` | タイトル、「フェーズ:」「手順:」の行、項目の有無と順番、置き換える場所が残っていないかを確かめる。フェーズのコミットでは、メッセージと `git add` した変更の足した行に、計画書と要件定義書にだけある番号・記号・名前（「README の規則」「規則 B」「決めたこと 2」「要件の #28」「要件定義書」「計画書」、作業名、計画書のファイル名。メッセージでは「フェーズ 3」「計画どおり」も）が無いかも見る |

## 計画の形（check-plan）

計画の形は [plan-format.md](../skills/writing-implementation-plan/references/plan-format.md) にあります。`check-plan` は、人の判断の要らないことだけを決まった規則で確かめ、結果を `problems`・`warnings`・`assumptions` に分けて出します。計画のスキルは書いた後に、点検のスキルは点検の最初に、指揮役は始める前に使います。

| 出すもの | 中身 |
| --- | --- |
| `problems` | 指揮役やワーカーが読めない、または途中で止まるもの。README の節（フェーズ表、開始前に人がすること、プロンプトに入れる値、決めたこと、機能の PR の本文）、値の表の欄と「なし」にできない欄、`PR のタイトル`の形、広すぎる許可ルール、作業名の付け方と並び、フェーズ表の「エフォート」の値（列があるとき。low・medium・high・xhigh・max のどれか）、作業名ごとにちょうど 1 つの計画書、計画書の節（完了の条件、変えてはいけないこと、対象外、変更するファイル）と空の節、完了の条件のチェックボックス、「機能の PR の本文」の節・進捗の行（作業名ごとと「決定と学びの記録」にちょうど 1 行）・進捗の外のチェックボックス、要件定義書の完了の条件のうち、PR の本文の「機能の完了の条件」か「マージの後に行うこと」に同じ文で無いもの（文末の句点と空白の違いは見ない） |
| `warnings` | 直すかどうかを人か Claude が決めるもの。フェーズ表の「エフォート」の列が無い（前に書いた計画を動かせるように problems にしない。無ければフェーズは high で動く）、medium と high 以外のエフォート、実装が一意にならない言葉（TBD、適切に、適宜など）、値の表に無い `{{欄}}`、`{{プレビューのラベル}}` の欄が無い、`{{E2E}}` の欄が無い（前に書いた計画を動かせるように problems にしない。無ければ仕上げは E2E を流さない）、「マージの後に行うこと」の「マージの前」を含む行、push の後にしか確かめられなさそうな完了の条件、Claude ができそうな「開始前に人がすること」、ルールの無い「許可するコマンド」、「決めたこと」の空の列と技術・業務の無い理由、計画のディレクトリと計画名の食い違い、要件定義書（`requirements.md`）の無い計画（要件定義のスキルより前に書いた計画を動かせるように、problems にしない） |
| `assumptions` | 「決めたこと」のうち、根拠と出典が「見立て」のもの。計画のスキルが報告に並べ、利用者が確かめる |

`requirements.md` は計画書として読みません（作業名を探さない）。

## 要件定義書の形（check-requirements）

要件定義書の形は [requirements-format.md](../skills/defining-requirements/references/requirements-format.md) にあります。`check-requirements <計画のディレクトリ>` は、計画のディレクトリの `requirements.md` を読み、`check-plan` と同じく `problems`・`warnings`・`assumptions` と、完了の条件の一覧（`conditions`）を出します。要件定義のスキルは書いた後に、要件定義の点検は点検の最初に、計画のスキルは書き始める前に使います。git を使わないので、リポジトリの外でも動きます。

| 出すもの | 中身 |
| --- | --- |
| `problems` | 計画のスキルが読めないもの。ファイルが無い、計画のディレクトリの名前（計画名）が英小文字・数字・ハイフンでない、タイトルの見出しが無い、節（目的、材料、範囲、用語、振る舞い、完了の条件、品質特性、権限とデータ、決めたこと、計画に任せること）が無いか空、範囲の「やること」「やらないこと」「後に回すこと」が無いか空、完了の条件に箇条書きが無い |
| `warnings` | 一意にならない言葉（TBD、未定、要検討、適切になど）、残った置き換える場所（`{{…}}` と、コードの書式の外の日本語を含む `<…>`）、タイトルと計画名の食い違い、「やること」に箇条書きが無い、セキュリティの段階（A・B・C）が無い、「決めたこと」の列の抜けと空の列と技術・業務の無い理由 |
| `assumptions` | 要件定義書の「決めたこと」のうち、根拠と出典が「見立て」のもの |

## guard.py が止めるもの

各スキルの frontmatter の `hooks` から、役目を引数にして呼ばれます。指揮役（`shipstack run`）は、同じものをワーカーに `--settings` の `hooks` でも渡します（再開した会話ではスキルのフックが登録されないため。[上](#途中で切れたとき)）。止めたら理由を Claude に返します（終了コード 2）。フックが落ちたり時間切れ（30 秒）になったりしたときも、`onFailure: block` でコマンドを止めます（Claude Code の既定では、失敗したフックはコマンドを通す。[公式の説明](https://code.claude.com/docs/en/hooks#block-the-action-when-a-hook-fails)）。指揮役はスクリプトなので、フックは通りません。

| 役目 | 使うスキル | 止めるもの（全員に共通のものに加えて） |
| --- | --- | --- |
| すべて | — | force push、main への push とコミット、origin に無いブランチの push、ブランチやタグを消す・送る push、push 済みのコミットの amend と reset、`reset --hard`、rebase、pull、ブランチとタグの作成と削除、worktree の作成と削除、`git clean -f`、`gh pr merge`・`close`、PR の向き先の変更、書き込む `gh api`（PR にラベルを足すだけのものは通す）、`gh workflow run`、draft でない PR の作成、秘密の値の書き込み（`gh secret`・`gh variable` の set と delete、wrangler の `secret put`・`delete`・`bulk`、`versions secret`、`secrets-store` の作成・更新・削除、`--secrets-file`） |
| `implement` | implementing-plan-phase | merge |
| `merge-main` | merging-main-into-feature | `origin/<既定のブランチ>` 以外の merge、PR の作成 |
| `decisions` | recording-plan-decisions | merge、PR の作成 |
| `finalize` | finalizing-feature-pr | merge、PR の作成（PR のタイトルを変え、draft を外せるのはこの役目だけ） |
| `verify` | verifying-release | commit、push、merge、PR の作成・コメント・レビュー・本文の変更。検証ファイルの、本番に書き込む項目の `run` に当たるコマンドは、止めずに人に許可を聞く（`permissionDecision: ask`） |

コマンドは bash と同じ区切りで読み、bash が動かすものはすべて同じ決まりで読みます。

- シェルの予約語の後ろ（`if … then`、`{ …; }`、`for … do`、`!` など）と、前置きの後ろ（`env`・`timeout`・`nice`・`sudo` など。値を取るオプションも読む）
- 別のシェルに渡す文字列（`bash -c`、`sh -c`、`eval`、`env -S`）
- コマンド置換（`$(…)`、`` `…` ``、`<(…)`）。二重引用符の中と、引用符の無い区切りのヒアドキュメント（`<<EOF`）の本文の中でも
- `xargs` と `find -exec` が動かすコマンド。足す引数は読めないので、引数しだいで決まりに反する git（push・commit・reset など）・gh（pr・api など。読むだけの操作は除く）・wrangler（secret など）を、`xargs` と `find -exec` で動かすことも止める

一重引用符の中（コミットメッセージなど）、引用符の付いた区切りのヒアドキュメント（`<<'EOF'`）の本文、コメント、リダイレクト（`2>&1`、`> /dev/null`）は、bash も動かさないので見ません。読めないコマンド（引用符や括弧の対応が取れない、入れ子が 8 段より深い）が git・gh・wrangler を含むなら止めます。

間違いを止めるためのもので、わざと回り込む相手を防ぐものではありません。変数で組み立てたコマンドの名前（`$GIT push`）と、シェルに渡すスクリプトのファイルと標準入力（`bash x.sh`、`… | bash`）は読みません。

試験は、手で書いた例に加えて、本物の bash を正解の役にした確かめを持ちます。禁止の操作をシェルの書き方で包んだコマンドを、固定した種で 400 件作り、引数を記録するだけの偽の `git`・`gh` を置いた bash で動かします。そのうえで、bash が禁止の操作を実際に動かしたコマンドを、guard.py がすべて止めたかを確かめます。生成したコマンドの 4 分の 1 以上が禁止の操作まで届かなければ、確かめが空回りしているとして落ちます（`GuardShellOracleTest`）。

フックのコマンドは `"${CLAUDE_PLUGIN_ROOT}/scripts/guard.sh"` です。プラグインのスキルの frontmatter のフックでは `CLAUDE_PLUGIN_ROOT` が使え、`${CLAUDE_SKILL_DIR}` は展開されません（2026-11-13 に Claude Code 2.1.322 で確かめた）。`onFailure: block` も、スキルの frontmatter のフックと `--settings` のフックの両方で効きます（2026-11-18 に 2.1.327 で、落ちるフックを置いて確かめた。無いとコマンドが通り、有ると止まる）。見つからないと、フックの失敗としてすべての Bash が止まるので、置き場所を変えるときは、このパスも直します。`claude -p` でも、スキルの frontmatter のフックは動きます（2026-11-05 に確かめた）。
