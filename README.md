# GBL Trainer

非公式・非商用の個人向けPokémon GO GBL学習アプリ。HTML/CSS/JavaScriptとPython標準ライブラリを使用します。

Phase 4のPages公開・実機確認・期限自動採点改善はユーザー確認済み。Phase 5ではローカル技データ更新、学習履歴/設定保存、変更技クイズを実装しました。Phase 6で新シーズンの性能のみをローカル反映しました。今回の版は未デプロイです。

- [要件](docs/requirements.md)・[基本設計](docs/design.md)・[データ仕様](docs/data-specification.md)・[計画](docs/implementation-plan.md)
- [Phase 4報告](docs/phase4-report.md)・[起動/公開手順](docs/pages-guide.md)・[データ利用方針](docs/phase4-data-policy.md)
- [第三者許諾表示](THIRD_PARTY_NOTICES.md)・[Phase 3調査経緯](docs/phase3-data-readiness.md)

Python 3で次を実行します。既定のpythonがPython 2なら、Python 3実行ファイルをフルパスで指定してください。追加パッケージは不要です。

```powershell
Set-Location D:/gbl-trainer
python scripts/production_data.py validate
python scripts/serve_local.py --tests --base-path /gbl-trainer
```

アプリ：[http://127.0.0.1:8000/gbl-trainer/](http://127.0.0.1:8000/gbl-trainer/)。簡易パスワードは`PIKACHU`。ブラウザ試験：[http://127.0.0.1:8000/__tests__/phase3.html](http://127.0.0.1:8000/__tests__/phase3.html)。停止はCtrl+C。

現行ローカルデータは「うたた寝の途（Daydream Destinations）」、dataVersion=2/historyEpoch=2。性能SHAは`a977965d47354ab67c060e4c5941a56e5d13c4f6`、選定元SHAは`797820327642f49deb8e9706492090ccac680bc7`。旧150掲載件・moveset・144技IDを維持し、エネルギー変更4技を反映しました。通常技41 ID・ゲージ技103 ID、出題は41/100/117の258問です。セッションは20問固定・通常15問＋復習最大5問・初期3秒、正解0.5秒/不正解・時間切れ3秒。人工フィクスチャはtests/fixtures/phase3-demo-moves.jsonに分離しました。本番データの読込失敗時は出題を停止します。

`python -m unittest discover -s tests -v`でPython試験、Node.jsが既にある環境では`node tests/phase4.node.mjs`でJavaScriptロジック試験を実行できます。ブラウザ試験にも同じロジック試験を含むため、ローカル開発のためにNode.jsを追加導入する必要はありません。原本依存の試験はresearch取得物がない環境では理由付きでスキップします。

コミット・pushはユーザーが手動で行います。今回はステージング・Workflow実行・公開を行っていません。research/、旧名称調査原本、ローカル環境情報、秘密情報、キャッシュはGit対象外。Pages artifactはapp/の許可済み17ファイルだけです。

簡易ログインは本物の認証ではありません。PublicリポジトリとPagesは第三者も取得可能です。個人利用の意図と実際の配布範囲を公開前に確認してください。名称表の用途限定は、権利者の包括的再配布許諾取得を意味しません。詳細はデータ利用方針を参照してください。

CIのJavaScript試験はactions/setup-node@v6でNode.js 24系を指定し、node --versionをログへ出力します。ルートのpackage.jsonはprivateとtype: moduleのみで、npm依存・npm install・実験的オプションは不要です。ローカルで同じ試験を実行する場合はNode.js 24系を使用してください。

Phase 4の実利用改善として、全6モードで期限時点の入力を自動採点します。入力一致なら正解、不一致なら通常誤答、未入力だけ時間切れ。回答ボタン/Enterも維持し、入力一致だけでは採点しません。自動採点の回答時間は3秒として集計します（初期設定）。ブラウザ回帰試験は86項目です。

Phase 5の更新は[Codex向け運用手順](docs/operation-guide.md)に従います。データ更新専用Workflow・ブラウザ管理画面・自動コミット/push/デプロイはありません。初回版は変更技が空でしたが、現行版は4技が対象です。ホームの累計はlocalStorageへ保存し、シーズン/履歴世代変更でリセット、設定は別保存で維持します。制限時間UIはホームに実装済み。不正解表示時間UIは未実装です。[Phase 5報告](docs/phase5-report.md)を参照してください。

出題方式は通常/復習を独立抽出するため、両グループの同一問題は残します。復習はモード別の直近3完了セッションの誤答・未入力時間切れから選び、中断は累積だけ記録します。旧10問/50問と出題順選択は廃止し、既存累積履歴・時間設定は維持します。[改善報告](docs/question-selection-report.md)を参照してください。

更新はシーズン開始に性能のみ、後日の別指示で対象再選定する2段階方式です。[Phase 6報告](docs/phase6-report.md)を参照してください。

Phase 7-1で技カウントを追加。推奨技ペアの名称から必要回数を回答します。現行150掲載件の300組を213問に統合し、総合は通常技/ゲージ技/割り算/技カウントを各5問に変更しました。正式JSON4ファイルとdataVersion=2/historyEpoch=2は維持。履歴は旧5モードを残して新モードを追加します。公開後は旧タブを閉じ、新版を再読み込みしてください。[Phase 7-1報告](docs/phase7-1-report.md)を参照してください。

Phase 7-2：ホームで1.5秒・2秒・3秒・5秒を選ぶと即時保存します（初期3秒）。次のクイズから全6モードへ反映し、再デプロイは不要。旧10/15秒設定は3秒へ正規化、他設定・学習履歴は維持します。[Phase 7-2報告](docs/phase7-2-report.md)を参照してください。
