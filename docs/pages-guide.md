# GitHub Pages 手動公開・ローカル確認

現行方針（2026-12-02）：データ更新はCodexのローカルPython、デプロイはユーザーの手動Workflow。更新手順は[operation-guide.md](operation-guide.md)。app/の許可リストは保存/設定/クレジット用JSを含む17ファイル。更新専用Workflowはない。

2026-11-28。実公開はユーザーの別途操作・承認後に行う。本書の手順をエージェントが実行したという意味ではない。

## ローカルで確認

Python 3.7以降の標準ライブラリのみで動作する。`python`がPython 2の場合は、VS Codeで確認したPython 3実行ファイルのフルパスをPowerShellの`& 'フルパス'`で指定する。

```powershell
Set-Location D:/gbl-trainer
python scripts/production_data.py validate
python scripts/pages.py
python -m unittest discover -s tests -v
python scripts/serve_local.py --tests --base-path /gbl-trainer
```

アプリ：`http://127.0.0.1:8000/gbl-trainer/`。簡易パスワード：`PIKACHU`。
ブラウザ回帰試験：`http://127.0.0.1:8000/__tests__/phase3.html`（86項目）。`--base-path /gbl-trainer`も指定すること。テスト時以外は`--tests`を省略する。終了はCtrl+C。ポート競合時は`--port 8004`などを指定し、URLも合わせる。

試験用サーバーはapp/と明示されたtests/だけを配信し、Git・調査原本・research・ローカル環境文書は配信しない。スマホ実機はループバックURLへ接続できないので、上記の画面サイズ試験を実機確認済みとは扱わない。

## 初回データの再生成（初回固定版の再現用）

通常のローカル起動・公開前検証はGitへ追加予定の正式JSONを使用し、外部アクセス不要。再生成には、固定SHAで取得済みのPvPoke原本2ファイルと承認された取得記録が必要。ローカルのresearch/phase2/pvpoke/を入力に使用できるが、このフォルダ自体はGit・Pages対象にしない。

```powershell
python scripts/production_data.py generate --output research/phase4/new-candidate
python scripts/production_data.py validate --folder research/phase4/new-candidate
```

`new-candidate`が既に存在する場合は停止する。既存正常データを上書きしない。入力はランキング・技性能とdata/move-names-ja.approved.jsonだけで、旧翻訳JSONを使用しない。SHA、原本ハッシュ、名称根拠、技分類、同名異値、グループ、固定期待件数・変換後内容、版を検証した後で出力する。

新候補は元版との比較・レビューを終えてから4ファイルを一組でapp/data/へ配置する。今回の初回配置はこの検証を経て実施済み。候補生成の反復で生成日時は変わるため、試験用候補を理由なく公開版へ上書きしない。新たに原本を取り直す場合は、実取得日時と同一SHA・ハッシュを記録し、data/initial-release.jsonの取得記録もレビューする。旧取得日時を新取得日時として偽らない。今後の更新はoperation-guide.mdのローカルPython手順を使う。初回専用のgenerateでは将来の更新を行わない。

## 手動公開前にユーザーが確認すること

1. [利用方針](phase4-data-policy.md)の配布範囲を確認する。Publicリポジトリ/Pagesは第三者も閲覧可能。簡易パスワードでは非公開にできない。
2. `git diff`と追加予定一覧をレビューし、research、旧名称調査原本、ローカル情報、秘密情報、キャッシュが含まれないことを確認して、ユーザーが手動でステージング・コミット・pushする。
3. GitHubのSettings → Pages → Build and deploymentでSourceをGitHub Actionsにする。エージェントは変更していない。[GitHub公式手順](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)参照。
4. 既存のActions許可設定を維持し、github-pages環境の許可ブランチをmainに限定する。利用可能なら環境保護ルールも確認する。PATは不要。リポジトリ全体の既定書込権限を広げる必要はない。
5. 公開が別途承認された後、Actions → Deploy reviewed app to Pages → Run workflowでmainを選択して実行する。pushやPRでは実行されない。
6. Workflowの検証・artifact一覧・deploy結果を確認し、公開URLをPCとスマホSafariで確認する。実URL：`https://hasumotowebdev-coder.github.io/gbl-trainer/`（Phase 4でユーザーが公開・実機確認済み。今回のPhase 6版は未公開）。

WorkflowはGitHub公式のcheckout@v6、setup-python@v6、setup-node@v6、upload-pages-artifact@v4、configure-pages@v5、deploy-pages@v4を使用する。setup-nodeはnode-version: '24'とpackage-manager-cache: falseを指定し、node --versionをログへ出力する。24系のパッチ版は取得時の解決結果をログで確認する。JavaScript試験はnode tests/phase4.node.mjsで実行し、ルートのpackage.jsonのtype: moduleにより.jsもES Modulesとして解釈する。npm依存・npm install・実験的オプションは使用しない。buildはcontents:readだけ、deployはpages:write/id-token:writeだけ。mainと指定リポジトリのworkflow_dispatchのみを許可する。Pagesの有効化はユーザー設定に任せ、configure-pagesのenablement=falseとする。設定不備なら自動で設定変更せず失敗する。

初回実行869f556の失敗後は、今回の修正（Workflowとルートpackage.jsonを含む）をユーザーがレビューして手動でコミット・pushし、新しいmainを対象にRun workflowで新規実行する。失敗した旧実行のRe-run jobsでは旧コミットのWorkflowが使われるため、修正は取り込まれない。Node.jsの版、JavaScript全66項目、成果物検査、artifactアップロード、deployの順に成功を確認し、公開URLをスマホ・PCで確認する。

公開前にPython検証・テスト、JavaScriptロジック試験、app/の17ファイル許可リストと秘密情報パターン検査を実行する。全モジュール/CSSを同一内容ハッシュのクエリで参照するようランナー内だけで加工し、app/のみartifactへアップロードする。研究データ・tests・生成用data/はartifactに含めない。artifact保持は1日。自動コミット・データ取得・データ更新処理はない。

## 現行シーズン検証と失敗時の扱い

旧Twilight Trails版は2026-12-01T21:00:00Z（日本時間12月2日06:00）の次季開始以降、現行版としてのデプロイを拒否する。将来版はdata/seasons.jsonと正式masterのseasonIdで汎用に期間検証する。次季反映はoperation-guide.mdの調査・候補検証・ローカル反映とユーザーの手動公開を経て行い、初回SHAや件数で固定しない。

build検証が失敗すればdeployジョブは開始しない。Pagesの以前の正常デプロイをアプリ生成処理で削除しない。同時デプロイはpagesグループで直列化し、実行中ジョブを自動取消ししない。JSONの破損・キャッシュ混在時は出題停止と再読込案内を行い、デモへ戻さない。GitHub側のデプロイ失敗・実サービス上の旧版維持は、実デプロイ未実施のためまだ実証していない。

今回のローカル版はDaydream Destinationsの性能SHAと旧選定SHAを分けた版2/履歴世代2。公開後はログイン/ログアウト、変更技を含む5種の20問、タップ/PCキー、時間切れ、画面崩れ、出典リンク、データ版2、通常サイコカッター9/特殊版6、変更技4技、累積/復習のリセット表示と時間設定維持を確認する。履歴キーを手動削除する必要はない。PCとスマホの実確認・実デプロイが揃うまでPhase 4は完全完了としない。

Phase 7-1公開時は技カウント213問・6モード20問・総合4種類各5問・誤答/時間切れ時の式・長い名前の表示を確認する。正式JSON/版2/履歴世代2は変更しない。学習履歴は形式2へ移行し旧5モードを保持する。公開前に旧タブでの学習を終了し、公開後にすべての旧タブを閉じて再読み込みする。既に読込済みの旧コードによる履歴上書きは完全には防げない。今回のデプロイは未実施。

Phase 7-2公開後はホームの制限時間4択・初期選択・即時保存・再読み込みでの維持・全6モードの期限/バー/自動採点を確認する。旧10/15秒は3秒へ正規化する。正式JSON/版/履歴世代/履歴形式と17ファイル配信は維持する。
