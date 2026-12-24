# 検証ファイル（checks.json）の形

マージの前と後に確かめることを、計画のディレクトリの `checks.json` に書く。仕上げのワーカーが書き、`shipstack check` が開く会話（`verifying-release`）が上から順に検証する。`shipstack check-file` が形を確かめる。

```json
{
  "before_merge_reason": "予約の画面が変わり、幅 360px での見え方を自動の試験で確かめられない",
  "before_merge": [
    {
      "id": "seed-volume",
      "title": "プレビューに合成データ 10 万件を入れる",
      "env": "preview",
      "writes": true,
      "run": "pnpm exec wrangler --profile work d1 execute app-db-pr-{{pr}} --remote --file /tmp/volume-seed.sql",
      "expect": "終了コード 0"
    },
    {
      "id": "visit-record-narrow",
      "title": "狭い画面で来店を記録できる",
      "env": "preview",
      "writes": true,
      "steps": [
        "{{preview_url}}/ledger を幅 360 CSS ピクセルで開く",
        "開始の時刻を過ぎた予約の「来店」を押す",
        "予約の詳細を開き直す"
      ],
      "human": "管理者のアカウントでログインする",
      "expect": "氏名とボタンが重ならず、詳細の履歴に「未記録 → 来店」が 1 件出る"
    }
  ],
  "after_merge": [
    {
      "id": "no-failed-requests",
      "title": "予約の API に失敗が無い",
      "env": "production",
      "writes": false,
      "steps": ["Workers Observability で event = \"http.request\"、outcome = \"failed\" に絞る"],
      "expect": "0 件",
      "wait": "24h",
      "source": "本番の Workers Logs で、予約の API に outcome: failed が無いことを確かめる"
    }
  ]
}
```

| 欄 | 書くこと |
| --- | --- |
| `before_merge_reason` | マージの前の検証が要る理由、または要らない理由を 1 文で |
| `id` | 英小文字・数字・ハイフン。全体で重ならない |
| `title` | 確かめることを 1 文で |
| `env` | `preview` か `production`。`after_merge` は `production` だけ |
| `writes` | その環境のデータや設定を変えるなら `true`。`production` で `true` の項目は、検証の会話が 1 件ごとに利用者に確かめる |
| `run` | 1 回の Bash でそのまま動くコマンド。`steps` とはどちらか 1 つ |
| `steps` | ブラウザの操作を 1 つずつ。画面の名前、押すものの文言、入れる値まで書く |
| `human` | 人にしかできないこと（ログイン、秘密の値の入力、実機での操作、見た目の判断）。無ければ書かない |
| `expect` | 合否が 1 つに決まる結果（終了コード、件数、文言、状態） |
| `wait` | `after_merge` だけ。マージから待つ時間（`18h`、`7d`） |
| `source` | `after_merge` で、README の「マージの後に行うこと」から来た項目に、その文を同じ文で。すべての文がどれかの項目に要る |

`{{preview_url}}` はプレビューの URL、`{{pr}}` は PR の番号に、検証の会話が置き換える。本番の項目には使わない。

## 書き方

- **項目は少なくする。** 自動の試験と CI で確かめたことは入れない。同じ画面とログインで続けて見られるものは 1 項目にまとめ、不合格のときに原因を分けたいものだけを分ける
- `run` を先に考える。できれば、合格のときだけ終了コード 0 になる形にする（例: `test "$(…)" = 0`）。CLI で読めるものを、ブラウザや人に回さない
- 順番に頼るもの（データを入れてから測る、など）は、その順に並べる
- `human` には、人がする一手だけを書く。画面を開く、値を探す、結果を見るのは検証の会話が行う
- 本番に試しのデータを作る項目は、片付けまで `steps` に書く
- 秘密の値と個人の情報を書かない
