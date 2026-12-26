---
name: merging-main-into-feature
description: 作業中に進んだ main を、実装計画の機能ブランチにマージコミットで取り込む（rebase はしない）。衝突は計画書と main 側の意図を読んで直し、検査とテストを通し、まだ終わっていないフェーズの計画書の前提を確かめてから push する。人には聞かず、決められないときは理由を書いて止まる。shipstack run が次のフェーズの前に claude -p で起動する。手で動かすときは、計画のディレクトリを渡して /shipstack:merging-main-into-feature で呼ぶ。
argument-hint: <計画のディレクトリ>
disable-model-invocation: true
hooks:
  PreToolUse:
    - matcher: "Bash"
      hooks:
        - type: command
          command: '"${CLAUDE_PLUGIN_ROOT}/scripts/guard.sh" merge-main'
          timeout: 30
          onFailure: block
---

# main を機能ブランチに取り込む

引数: `$ARGUMENTS`（計画のディレクトリ）

rebase すると push 済みの機能ブランチの履歴を書き換えることになるので、マージコミットで取り込む。判断の要らない操作は `shipstack` コマンド（`"${CLAUDE_PLUGIN_ROOT}/scripts/shipstack"`。いつもこのパスで打ち、裸の `shipstack` では打たない）で行う。出力は JSON で、`ok` が false なら `problems` か `error` を読む。スクリプトはリポジトリのルートで実行する。

利用者への報告と結果ファイルは日本語で書く。

## 守ること

決まりに反する git・gh・wrangler の操作（force push、main への push、PR のマージ、履歴の書き換えなど）は、frontmatter の決まりのフック（プラグインの `scripts/guard.py`）が止める。止められたら、回り込まずに理由を読み、止まる。

- 人には聞かない。止まるのは、衝突の直し方が計画書の「変えてはいけないこと」と食い違うとき、main の変更でまだ終わっていないフェーズの目的が果たせなくなったとき、同じ問題で 2 回直して失敗したときだけ。止まるときは手順 6 の結果ファイルを `--status stopped` で書いて終える
- git の操作は、`{{機能ブランチ}}` への `origin/main` の merge、コミット、push に限る
- クラウド（Cloudflare・Google Cloud など）は読むだけにする。`shipstack values` の出力に「クラウドの CLI」があれば、そこに書かれた CLI とアカウントで、ログ・設定・データ（データベースには読むだけの問い合わせ）を読んでよい。作る・変える・消す・デプロイする操作は、auto mode の分類器が止める。要るなら、人が行う作業として結果ファイルの `--manual-step` に書く
- クラウドの CLI がログインを求めたら、ログインのコマンドは打たない（ブラウザでの承認が要る）。手元の変更はそのままにして、結果ファイルを `--status login --stopped-reason "<CLI と、エラーの 1 行と、CLI が示したログインのコマンド>"`（`--summary` には、どこまで進んだか）で書いて終える。指揮役（`shipstack run`）が人にログインを求め、済んだらこの会話の続きから再開する
- 作業や環境の問題に当たったら、止まらずに `"${CLAUDE_PLUGIN_ROOT}/scripts/shipstack" report <計画のディレクトリ> "<起きたことと、どう回り道したか>"` で 1 件ずつ書いて続ける。たとえば、計画書のコマンドが書いたとおりに動かない、shipstack やスキルのスクリプトが落ちるか黙って失敗する、資格情報や権限が効かない、計画書と今のコードが食い違う。直せたものや回り道できたものも書く（指揮役が利用者に示し、決定と学びの記録がフローと計画の雛形を直す材料にする）。止まるかどうかの決まりは変わらない

## 値を読む

```bash
"${CLAUDE_PLUGIN_ROOT}/scripts/shipstack" values <計画のディレクトリ> --require 計画名 機能ブランチ インストール 静的解析 テスト
```

`values` の値を、以下の `{{…}}` に使う。表に無い欄があると失敗するので、推測で埋めずに止まる。

## 手順

```txt
- [ ] 1. 始める前の確認
- [ ] 2. main をマージする
- [ ] 3. 検査とテスト
- [ ] 4. 計画への影響を確かめる
- [ ] 5. コミットと push
- [ ] 6. 結果ファイルを書いて報告する
```

### 1. 始める前の確認

`"${CLAUDE_PLUGIN_ROOT}/scripts/shipstack" preflight <計画のディレクトリ>` を実行する（機能ブランチで、origin と同じで、未コミットの変更が無い）。`ok` が false なら止まる。`git merge-base --is-ancestor origin/main HEAD` が終了コード 0（取り込み済み）なら、何もせずにそう報告する（結果ファイルは `--status done`、`--commit` なし）。

### 2. main をマージする

`git merge --no-ff --no-commit origin/main` を実行する。衝突したら、計画書と main 側の変更の意図を読んで直す。

### 3. 検査とテスト

`{{インストール}}` を実行し、`{{静的解析}}` と `{{テスト}}` を通す。

### 4. 計画への影響を確かめる

main から入った変更が、まだ終わっていないフェーズの計画書の前提（変更するファイル、変えてはいけないこと、既存のコードの形）を崩していないかを確かめる。崩していれば、計画書の該当箇所を直し、直したことを 6 の結果ファイルの `--summary` に書く（計画書はリポジトリの外にあって使い捨てなので、コミットメッセージには書かない）。計画書を書き換えてよいのは、このスキルだけ。

### 5. コミットと push

1. 下書きを出す。「取り込んだ範囲」はスクリプトが `git log` から写す

   ```bash
   "${CLAUDE_PLUGIN_ROOT}/scripts/shipstack" commit-skeleton merge-main <計画のディレクトリ>
   ```

2. 「衝突と直し方」を埋め、次の 1 回の Bash で、書く・確かめる・コミットする。`commit-check` が `problems` を出したらコミットされないので、直してもう一度実行する

   ```bash
   msg="$(git rev-parse --git-path shipstack-message.txt)"
   cat > "$msg" <<'EOF'
   <埋めたコミットメッセージの全文>
   EOF
   "${CLAUDE_PLUGIN_ROOT}/scripts/shipstack" commit-check merge-main "$msg" && git commit -F "$msg"
   ```

3. `git push` する。CI は待たない。次のフェーズのワーカーが、自分の push の前にこの push の CI を確かめ、落ちていれば直す。CI を待つコマンド（`shipstack ci`、`gh pr checks --watch`、Monitor）は使わずに 6 に進む

### 6. 結果ファイルを書いて報告する

止まったときも書く（`--status stopped --stopped-reason "<止めた理由と、人に決めてほしいこと>"`）。

```bash
"${CLAUDE_PLUGIN_ROOT}/scripts/shipstack" result <計画のディレクトリ> --name {{計画名}}-merge-main --skill merging-main-into-feature --status done --commit <マージコミットの短いハッシュ> --summary "<取り込んだ範囲と、計画書を直したか（直した計画書と箇所）>"
```

そのうえで、マージコミットのハッシュを、終わったことの報告として示す。
