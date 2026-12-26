---
name: finalizing-feature-pr
description: 実装計画の全フェーズと決定と学びの記録が機能ブランチに入った後、書いた本人ではない新しいセッションとして、機能の完了の条件を確かめ、満たさないものを直し、E2E があれば最後の push に流して、マージの前と後の検証を検証ファイル（checks.json）に書き、機能の PR を仕上げる（短い本文にして draft を外す）。マージはしない。人には聞かず、計画の範囲を超える直しが要るときは理由を書いて止まる。shipstack run が最後に claude -p で起動する。手で動かすときは、計画のディレクトリを渡して /shipstack:finalizing-feature-pr で呼ぶ。
argument-hint: <計画のディレクトリ>
disable-model-invocation: true
hooks:
  PreToolUse:
    - matcher: "Bash"
      hooks:
        - type: command
          command: '"${CLAUDE_PLUGIN_ROOT}/scripts/guard.sh" finalize'
          timeout: 30
          onFailure: block
---

# 機能の PR を仕上げる

引数: `$ARGUMENTS`（計画のディレクトリ）

レビューの段階は設けないので、ここが実装を確かめる場になる。main へのマージが本番へのデプロイになるので、機能全体の確認はこの PR で行う。判断の要らない操作は `shipstack` コマンド（`"${CLAUDE_PLUGIN_ROOT}/scripts/shipstack"`。いつもこのパスで打ち、裸の `shipstack` では打たない）で行う。出力は JSON で、`ok` が false なら `problems` か `error` を読む。スクリプトはリポジトリのルートで実行する。

利用者への報告、PR の本文、結果ファイルは日本語で書く。

## 守ること

決まりに反する git・gh・wrangler の操作（force push、main への push、PR のマージ、履歴の書き換えなど）は、frontmatter の決まりのフック（プラグインの `scripts/guard.py`）が止める。止められたら、回り込まずに理由を読み、止まる。

- 人には聞かない。止まるのは次のときだけ（手順 7 の結果ファイルを `--status stopped` で書いて終える）
  - 満たさない条件を直すのに、計画の README や計画書の「変えてはいけないこと」「対象外」に触れる変更が要る
  - 同じ問題で 2 回直して失敗した
  - CI が手元で再現しない理由で落ちていて直せない
  - E2E が環境の不備で流せない、E2E を通すのにテストの期待を変える必要がある、E2E の記録に秘密の値が入っている（手順 4）
- git と gh の操作は、fetch、機能の PR のタイトル・本文・draft の変更（`shipstack pr-finalize` が行う）、直しの `{{機能ブランチ}}` へのコミットと push に限る
- デプロイはしない（main へのマージで GitHub Actions が行う）
- `{{許可するコマンド}}` に書かれたコマンドは実行してよい。1 回の Bash で単独で実行し、ほかのコマンドと（`&&`・`;`・`|` で）つながない。指揮役が渡す許可ルールはつないだ全体には効かず、auto mode の分類器に回って拒否されることがある。権限が足りずに拒否された操作は繰り返さず、検証ファイルに回す（手順 5）
- クラウド（Cloudflare・Google Cloud など）は読むだけにする。`shipstack values` の出力に「クラウドの CLI」があれば、そこに書かれた CLI とアカウントで、ログ・設定・データ（データベースには読むだけの問い合わせ）を読んでよい。作る・変える・消す・デプロイする操作は、auto mode の分類器が止める。要るなら、検証ファイルの項目にする（手順 5）
- クラウドの CLI がログインを求めたら、ログインのコマンドは打たない（ブラウザでの承認が要る）。手元の変更はそのままにして、結果ファイルを `--status login --stopped-reason "<CLI と、エラーの 1 行と、CLI が示したログインのコマンド>"`（`--summary` には、どこまで進んだか）で書いて終える。指揮役（`shipstack run`）が人にログインを求め、済んだらこの会話の続きから再開する
- 作業や環境の問題に当たったら、止まらずに `"${CLAUDE_PLUGIN_ROOT}/scripts/shipstack" report <計画のディレクトリ> "<起きたことと、どう回り道したか>"` で 1 件ずつ書いて続ける。たとえば、計画書のコマンドが書いたとおりに動かない、shipstack やスキルのスクリプトが落ちるか黙って失敗する、資格情報や権限が効かない、計画書と今のコードが食い違う。直せたものや回り道できたものも書く（指揮役が利用者に示し、決定と学びの記録がフローと計画の雛形を直す材料にする）。止まるかどうかの決まりは変わらない

## 値を読む

```bash
"${CLAUDE_PLUGIN_ROOT}/scripts/shipstack" values <計画のディレクトリ> --require 計画名 機能ブランチ インストール 静的解析 テスト "PR の決まり" 許可するコマンド "PR のタイトル"
```

`values` の値を、以下の `{{…}}` に使う。表に無い欄があると失敗するので、推測で埋めずに止まる。`{{E2E}}` は `--require` に入れない（前に書いた計画には欄が無い）。`values` の出力に無いか null なら、E2E は無い。

## 手順

```txt
- [ ] 1. 始める前の確認
- [ ] 2. 確かめ直す
- [ ] 3. 満たさないものを直す
- [ ] 4. E2E を流す
- [ ] 5. 検証ファイルを書く
- [ ] 6. PR を仕上げる
- [ ] 7. 結果ファイルを書いて報告する
```

### 1. 始める前の確認

- `"${CLAUDE_PLUGIN_ROOT}/scripts/shipstack" preflight <計画のディレクトリ> --require-phases-done` を実行する（機能ブランチで、origin と同じで、全フェーズのコミットがある）。`ok` が false なら止まる
- `gh pr view {{機能ブランチ}}` で機能の PR があることを確かめる。無ければ止まる
- 決定と学びの記録が済んでいることを確かめる。`git log origin/main..HEAD --format=%B | grep '^手順: {{計画名}}-decisions'` が出るか、機能の PR の本文の進捗の「決定と学びの記録」の行にチェックがあれば済み。どちらも無ければ止まる
- `git merge-base --is-ancestor origin/main HEAD` で、main の変更が取り込まれているかを確かめる。取り込まれていなければ止まる（指揮役が先に `merging-main-into-feature` を動かす）
- `"${CLAUDE_PLUGIN_ROOT}/scripts/shipstack" ci <計画のディレクトリ>` で、最後の push の CI を確かめる。前景で実行し、`pending` ならもう一度実行する。フェーズと決定と学びの記録は push の後に CI を待たずに進むので、最後の push の CI はここで初めて確かめる。`fail` なら 3 で直す

### 2. 確かめ直す

- `{{インストール}}` を実行し、`{{静的解析}}` と `{{テスト}}` を通す
- 計画の README の「機能の完了の条件」を、機能ブランチの状態で確かめる。少なくとも 1 つは、実物で観察できる結果にする。各フェーズの計画書の「完了の条件」は確かめ直さない（フェーズのワーカーが確かめてコミットの「確認したこと」に書いており、後のフェーズで壊れたものは上のテストと静的解析が見つける）
- 各フェーズの計画書の「push の後の確認」と、結果ファイル（`.runs/<作業名>.json`）の `post_push`（push の後にしか確かめられなかった完了の条件）と `manual_steps` のうち（最後のフェーズの「push の後の確認」と `post_push` は、まだ誰も確かめていない）、`{{許可するコマンド}}` と「クラウドの CLI」で読める範囲で確かめられるものを確かめる。確かめたものは仕上げの記録の「確認したこと」に書き、確かめられなかったものは手順 5 で検証ファイルに書く
- 実行したコマンドとその結果は、仕上げの記録の「完了の条件」の根拠と「確認したこと」に書く（PR の本文には書かない）

### 3. 満たさないものを直す

- 落ちる検査やテスト、満たさない完了の条件、緑でない CI が見つかったら直す。CI は、落ちたチェックのログを `gh run view <run_id> --log-failed` で読む。バグは、再現する失敗テストを先に書いてから直す。`{{静的解析}}` と `{{テスト}}` を通す
- 手元で再現せず、原因がコードに無さそうな CI の失敗（デプロイ先の一時的な失敗、不安定なテスト）は、直さずに止まる。`--stopped-reason` に、落ちたチェックと、CI を再実行してほしいことを書く（緑でない CI のまま仕上げない）
- 修正は 1 つのコミットにして `{{機能ブランチ}}` に push する。下書きは `"${CLAUDE_PLUGIN_ROOT}/scripts/shipstack" commit-skeleton fix` が出す（満たす条件、なぜ、確認したこと。`{{PR の決まり}}` にも従う）。コミットするファイルを `git add` し、次の 1 回の Bash で、書く・確かめる・コミットする

  ```bash
  msg="$(git rev-parse --git-path shipstack-message.txt)"
  cat > "$msg" <<'EOF'
  <埋めたコミットメッセージの全文>
  EOF
  "${CLAUDE_PLUGIN_ROOT}/scripts/shipstack" commit-check fix "$msg" && git commit -F "$msg"
  ```

- `"${CLAUDE_PLUGIN_ROOT}/scripts/shipstack" ci <計画のディレクトリ>` で CI の結果を確かめ、2 をやり直してから 4 に進む
- 直せなかったものは、仕上げの記録の「完了の条件」でチェックを入れず、理由を書く（PR の本文にも書く）。プレビュー環境か本番なら確かめられるものは、検証ファイルに回す

### 4. E2E を流す

`{{E2E}}` が無ければ飛ばす。E2E は、プレビュー環境へのデプロイの後でないと流せないことが多いので、フェーズのワーカーは流さず、直しを積み終えた最後の push にここで 1 回だけ流す。記録（リプレイキャッシュやスナップショットなど、コミットするもの）が変わったら、読んでからここでコミットする（作業ツリーに残すと、ほかの作業に混ざるか消える）。

1. `{{E2E}}` に書かれた前提をそろえる。プレビューのラベルが要るなら `{{許可するコマンド}}` の範囲で貼り、走ったデプロイが終わるまで `"${CLAUDE_PLUGIN_ROOT}/scripts/shipstack" ci <計画のディレクトリ>` で待つ
2. `{{E2E}}` のコマンドを前景で実行する（Bash の timeout を 600000 にする。バックグラウンドや Monitor にしない）
3. 結果で分ける
   - 通って、記録が変わらない（`git status --porcelain` が空）: 5 に進む
   - 通って、記録が変わった: 差分を読む（新しいファイルは中身を読む）。足した・書き換えた記録が、テストの期待どおりの画面で終わっていること（押した場所の名前、URL、見出し）、パスワード・トークン・鍵などの秘密の値と、テスト用のアカウント以外の個人の情報が入っていないこと、消えた記録が、名前を変えたか消したテストのものであることを確かめる。問題が無ければ、記録のファイルだけを 1 つのコミットにして push する（下書きは 3 と同じ `commit-skeleton fix`。満たす条件は「E2E が最後の push で通る」、確認したことに、流したコマンド・通った件数・読んだ記録の要点）。秘密が入っていたら、コミットせずに止まる
   - 落ちた: プロジェクトの決まり（CLAUDE.md など）に従って失敗の詳細を読み、3 と同じく実装を直して push し、デプロイを待ってから、もう一度流す。テストや期待値を変えないと通らないなら、仕様の判断なので止まる
   - 流すたびに結果が変わる: 安定させようとせず、落ちたテストと様子を検証ファイルの `before_merge` に書く
   - 環境の不備で流せない（E2E が呼ぶモデルの中継やブラウザが動かない、手元の設定ファイルが無い、待ってもデプロイが終わらない）: 直さずに止まる。`--stopped-reason` に、何を起動・用意すれば流せるかを書く（用意してから指揮役を打ち直すと、仕上げがもう一度動く）
4. 結果のファイル（動画・トレースなど）はコミットしない。`.gitignore` で除かれずに手元に残るなら、止まって知らせる

### 5. 検証ファイルを書く

自分で確かめられずに残ったものを、計画のディレクトリの `checks.json` に書く。人はこの後 `shipstack check` で検証を始め、別の会話が CLI とブラウザで上から順に確かめる。形と書き方は [references/checks-format.md](references/checks-format.md) にある。

1. 材料を集める: `"${CLAUDE_PLUGIN_ROOT}/scripts/shipstack" check-materials <計画のディレクトリ>`（各ワーカーの `manual_steps`、「push の後の確認」、README の「マージの後に行うこと」、プレビューのラベル）
2. **プレビュー環境で確かめる必要があるかを、実際の差分（`git diff origin/main...HEAD`）で決める。** 毎回は要らない
   - `preview_label` が null で `preview_label_written` が true: プレビュー環境が無いので要らない。前に書いた計画（`preview_label_written` が false）では、`.github/workflows/` でラベルからプレビューを立ち上げるものがあるかを見る
   - 要る: 画面の見え方や操作の流れ、クラウドの実物（データベース・キュー・外部のサービス）とのつながり、応答時間など、テスト・CI・手元・E2E で確かめられず、壊れていると利用者が困るものが残っている
   - 要らない: 手順 2 と 4 で確かめ終えた、画面や実行時の動きが変わらない、など
   - 要らなければ `before_merge` を `[]` にする。どちらの場合も `before_merge_reason` に理由を 1 文で書く。検証のためのプレビューのラベルはここでは貼らない（検証の会話が貼る）
3. `before_merge` には、2 で残ったものと、マージの前に済んでいないと本番のデプロイが止まる・壊れるもの（秘密の値の登録の確かめなど。`env` は `production`）だけを書く。プレビュー環境が無ければ、後者だけになる
4. `after_merge` には、材料の `after_merge` をすべて写し（`source` に同じ文）、本番でしか確かめられない残りを足す
5. `"${CLAUDE_PLUGIN_ROOT}/scripts/shipstack" check-file <計画のディレクトリ>` で確かめ、`problems` が無くなるまで直す

### 6. PR を仕上げる

PR の本文は 1 分で読める長さにし、詳しいことは仕上げの記録に書く。どちらも書き方は [references/pr-body.md](references/pr-body.md) にある。

1. 下書きを出す

   ```bash
   "${CLAUDE_PLUGIN_ROOT}/scripts/shipstack" pr-body <計画のディレクトリ>
   "${CLAUDE_PLUGIN_ROOT}/scripts/shipstack" finalize-record <計画のディレクトリ>
   ```

2. `<…>` の置き換える場所を埋める
3. 次の 1 回の Bash で、書く・確かめる・PR に書く。`problems` が出たら PR は変わらないので、直してもう一度実行する。タイトルは README の「PR のタイトル」になり、draft が外れる

   ```bash
   body="$(git rev-parse --git-path shipstack-pr-body.md)"
   record="$(git rev-parse --git-path shipstack-finalize-record.md)"
   cat > "$body" <<'EOF'
   <仕上げた本文の全文>
   EOF
   cat > "$record" <<'EOF'
   <仕上げの記録の全文>
   EOF
   "${CLAUDE_PLUGIN_ROOT}/scripts/shipstack" pr-finalize <計画のディレクトリ> "$body" "$record"
   ```

### 7. 結果ファイルを書いて報告する

止まったときも書く（`--status stopped --stopped-reason "<…>"`）。修正を積まなかったときは `--commit` を付けない。人が行うことは検証ファイルにあるので、`--manual-step` は付けない（指揮役が最後に、検証ファイルの項目と、検証を始めるコマンドを示す）。

```bash
"${CLAUDE_PLUGIN_ROOT}/scripts/shipstack" result <計画のディレクトリ> --name {{計画名}}-finalize --skill finalizing-feature-pr --status done --pr <機能の PR の URL> --ci <pass|fail|pending|none> --summary "<確かめ直した結果と、直したこと>"
```

そのうえで PR の URL を示す。修正を積んだときは、そのコミットのハッシュと CI の結果も示す。最後の報告は、終わったことの報告として書く。
