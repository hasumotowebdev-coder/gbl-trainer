# Phase 5 ローカル技データ更新・学習履歴 実装報告

実施日：2026-11-29（日本時間）。**Phase 5の実装・ローカル検証は完了**。正式Twilight Trailsの技JSONは維持し、次季の本番反映・実シーズン切り替え・公開実行は行っていない。Phase 6/7へは着手していない。

開始時：GitルートD:/gbl-trainer、main、HEAD 9ca8433、作業ツリー/ステージは空。AGENTS.mdと4設計書を確認し、今回のユーザー方針を優先して旧Actions更新計画を修正した。Phase 4の公開・実機確認・自動採点改善の完了はユーザー報告による。

## 実装内容

### ローカル更新

scripts/update_data.pyへfetch/candidate/compare/applyを実装した。既存production_data.pyの変換・初回検証を再利用し、汎用のグループ・移行・前季差分・版・出典検証を追加した。

- fetch：同一の40桁SHAから通常スーパーリーグ総合ランキングと技性能を取得。URL・HTTP・形式・サイズ・ハッシュ・実取得日時を検証/記録し、新規スナップショットへ出力する。外部翻訳JSONは利用しない。
- candidate：登録済み公式GBL開始日時とシーズン根拠を検証。新季はscore降順/同点元配列順の150掲載件からmovesetのみ抽出。同季は現行のrankingEntriesで対象150掲載件/推奨技IDを固定し、選び直さない。初回版で未保存の選定は元SHA・原本ハッシュが一致するoriginal-snapshotから復元する。
- 日本語名：独立対応表を再利用し、未登録技は技ID・英語名をまとめて報告して停止。名称確認・出典・個別の利用方針が揃うまで通さない。追加調査は今後の更新依頼時にCodexが行う。
- 差分：前シーズンとの技ID差分を変更技として生成。威力だけの変更・削除は出題対象外。新しい同名同値メンバーの追加も検出し、出題時にはquestionIdで重複排除する。
- 版：実質的な変更がなければ何も出力・更新しない。変更時だけdataVersionを1増加。新季または同季の既存正解値変更ならhistoryEpochを1増加。名称だけの訂正では増加しない。同季再更新ではpreviousを保持する。
- ID/移行：既存メンバー対応で安定IDを維持。統合/分割の経路を連続したquestionMigrationsとして保持し、廃止IDを再利用しない。世代リセットを移行より優先する。
- 安全性：通常/ゲージ技ID数の個別20%以上減少で停止。対象差分へユーザーが明示承認した記録だけで解除でき、他検証は解除しない。compareでbaseline・候補内容・世代・移行・previousを再確認し、applyはレビュー指紋・排他ロック・バックアップ・全ファイル検証後に反映する。通常の反映途中例外では旧ディレクトリへ復元する。

snapshot/candidate/review/evidence/backupはresearch/へ隔離する。出力に失敗した候補や未確認原本をapp/へコピーしない。正式反映は4 JSONを一組で扱う。今回、applyは人工データを置いた一時ディレクトリだけで試験した。

### 履歴・設定・変更技

app/js/storage.jsにquestionId単位の累積履歴を実装。attempts/correctCount/incorrectCount/timeoutCount/totalResponseTimeMs/lastAnsweredAtを保存し、schemaVersion/seasonId/historyEpoch/dataVersionを持つ単一localStorageキーへ書き込む。正答率と平均時間は累積値から計算する。

採点直後のfeedbackを1回だけ記録する。同じオブジェクトによる再通知を除外し、回答連打・タイマー競合でも二重記録しない。自動正解/誤答は通常カウンター、未入力だけtimeout。手動は実回答時間、自動は制限時間。小数ミリ秒も保持し、再読み込み後も扱える。

seasonId/historyEpochの変更で全履歴を初期化するが設定は別キーで維持する。同じ世代では適用済みdataVersionから移行チェーンを1回ずつ適用する。統合は各旧問題を1回だけ合算、分割は選ばれた1子だけへ履歴を引き継ぐ。長期間の未利用で版を飛び越しても処理し、再読み込み時に再適用しない。名称訂正だけでは履歴を消さない。

保存不能時は警告してメモリで続け、履歴破損や移行欠損時は元の保存物を上書きしない。古いタブから新しい版の履歴を巻き戻さない。同じ版の複数タブ同時学習の完全な競合解決は既存設計どおり保証しない。

app/js/settings.jsで出題数・制限時間・不正解表示時間の保存/復元を実装した。初期値は20/3000ms/3000ms、完全ランダム。許可値を検証し、不正値は初期値へ戻す。詳細設定UI・他の出題順選択はPhase 7。設定確認方法はoperation-guide.mdに記載した。

ホームに変更技ボタン・空の場合の理由・累計・リセット理由を追加した。変更技は通常と同じquestionIdと履歴を使う。正式初回データの変更技は空のままなので開始不可。既存4モード・入力/採点・制限時間・自動採点・クイズ中の配置を維持する。

### デプロイ・出典表示

既存deploy.ymlを維持し、データ検証の実装を初回固定条件から汎用契約へ変更した。指定リポジトリ/main限定のworkflow_dispatch、buildのcontents:read、deployのpages:write/id-token:write、Python/JS試験、成果物検査、app/配信を維持する。Gitへの書込権限・更新専用Workflow・データ取得/生成・自動コミット/push/再デプロイは追加していない。

公開成果物はstorage.js/settings.js/credits.jsの3ファイルを追加して17ファイル。クレジットは固定の初回SHA/日時表示から、読込・検証したmasterのシーズン/版/出典/採用SHA/取得日時へ追従させた。PvPoke MIT全文と名称の利用方針・残存する不確実性は保持する。初回版の回帰用masterはtests/fixturesへ分離し、将来の正常データに初回41/103/117を要求しない。

## 検証結果

| 検証 | 結果 |
|---|---|
| Python回帰/更新 | 33/33成功。既存22＋更新11試験。人工データ・隔離一時ディレクトリを使用 |
| JavaScriptロジック | 32/32成功。従来23＋履歴/設定/移行9。Node REPLでテスト入口から実行 |
| ブラウザ回帰/UI | ユーザーから45/45成功・0失敗の詳細結果を受領。従来33＋ロジック9＋UI3 |
| 実localStorage | 保存・再初期化後保持・設定復元・二重記録防止がブラウザ試験で成功。対象2キーを退避/復元 |
| 人工シーズン更新 | previous保持、数値/新規技抽出、historyEpoch、同季選定固定、再実行の無変更、名称訂正の履歴維持を確認 |
| 問題統合/分割 | Pythonの安定ID割当・廃止ID非再使用、JSの合算/単一子への継承・版飛び越し・再適用防止を確認 |
| 異常系 | 未登録名/英語名報告、根拠不足、SHA/ハッシュ不一致、不正シーズン、個別20%減少、差分限定承認、反映例外復元、排他ロックを確認 |
| 将来版の汎用公開検証 | 初回と異なる人工SHA・シーズン・件数の正常bundleがPages成果物検査を通過 |
| 実取得CLI | 初回承認済みSHA 797820327642f49deb8e9706492090ccac680bc7の公開raw2ファイルを再取得成功 |
| 実CLIの冪等性 | 同一SHAの再取得物と元選定でcandidateを実行し、status=unchanged。候補出力・版/日時更新なし |
| 正式データ・Pages | 現在の正式データは144技ID/258問のまま検証成功、現行シーズン検証・17ファイル許可リスト検査成功 |
| Git | diff --check成功。ステージ空。app/data/・生成用data/に差分なし。Git候補の秘密情報/不要なユーザーパスのパターン一致0件、Workflowは既存deploy.ymlの1件のみ |

初回版テストはtests/fixtures/phase4-initial-moves.jsonと初回承認記録へ分離。原本がないfresh checkoutでは原本依存4試験を理由付きスキップする。将来、名称表が拡張されて初回入力ハッシュと異なる場合は、初回原本再生成の1試験を初回入力不足として明示的にスキップし、汎用更新試験は続行する。

未実施：Node 24 CLI（ローカルにないため追加導入なし）、今回のWorkflow実行・Pagesデプロイ、Phase 5公開版の実機試験、次季の本番反映・実シーズン切り替え。ブラウザ名は未申告。実際のフルページ再読み込み・実機のタブ非表示/復帰と、ブラウザ試験内の再初期化・非表示シミュレーションを区別する。実取得で確認したのは既存承認SHAであり、最新先端・次季の採用確認を実施したという意味ではない。

## 更新スクリプトの使い方

詳細は[operation-guide.md](operation-guide.md)。ユーザーから更新依頼を受けたCodexが公式GBL/PvPokeを確認し、SHAを固定、名前不足を調査・記録して実行する。以下は将来のコマンド形であり、今回の次季反映を指示するものではない。

```powershell
python scripts/update_data.py fetch --sha FULL_SHA --output research/update-work/snapshot
python scripts/update_data.py candidate --snapshot research/update-work/snapshot --evidence research/update-work/season-evidence.json --output research/update-work/candidate
python scripts/update_data.py compare --candidate research/update-work/candidate
python scripts/production_data.py validate --folder research/update-work/candidate
python -m unittest discover -s tests -v
python scripts/update_data.py apply --candidate research/update-work/candidate --backup research/update-work/before-apply --reviewed-fingerprint REVIEWED_DIFFERENCE_SHA256
```

初回版の同季訂正は--original-snapshotで元のランキングを指定する。未知名・20%減少・根拠不足は止めて解決する。通常の承認済みローカル更新で不要な再確認はしないが、20%減少の例外は対象差分へのユーザー明示承認が必要。反映とデプロイを分離し、Git/Pages操作はユーザーに残す。

## ローカル確認

Python 3で実行する。既定pythonがPython 2なら、既存Python 3実行ファイルをフルパスで指定する。追加パッケージは不要。

```powershell
Set-Location D:/gbl-trainer
python scripts/serve_local.py --tests --base-path /gbl-trainer
```

アプリ：http://127.0.0.1:8000/gbl-trainer/（簡易パスワードPIKACHU）。試験：http://127.0.0.1:8000/__tests__/phase3.html（45項目）。1問答えて再読み込みし、ホームの累計が保持されることを確認できる。初回データの変更技は空なので理由表示・開始不可が正常。

シーズン/履歴世代のリセット・設定維持・統合/分割は人工masterを使う回帰試験で確認する。正式JSONを書き換えたり、本番履歴を消して模擬試験を行ったりしない。詳細設定UIは未実装だが、operation-guide.mdの有効値を開発者ツールの設定キーへ保存してリロードすると復元を確認できる。今回の一時8004サーバーは作業終了時に停止する。

## 変更ファイル

変更：

- .github/workflows/deploy.yml、.gitignore、AGENTS.md、README.md
- app/index.html、app/credits.html、app/js/app.js、app/js/data.js、app/js/quiz.js
- scripts/production_data.py、scripts/pages.py
- tests/test_production.py、tests/phase4.logic.mjs、tests/phase4.node.mjs、tests/phase3.test.js
- docs/requirements.md、docs/design.md、docs/data-specification.md、docs/implementation-plan.md、docs/pages-guide.md

新規：

- app/js/storage.js、app/js/settings.js、app/js/credits.js
- scripts/update_data.py
- tests/test_update.py、tests/phase5.logic.mjs、tests/fixtures/phase4-initial-moves.json
- docs/operation-guide.md、docs/phase5-report.md

Git除外を維持：research/の取得物・根拠・候補・バックアップ、旧名称調査原本、ローカル環境文書、認証情報・秘密鍵、エディター設定、キャッシュ等。反映排他ロックapp/.gbl-data-update.lockも除外した。Pagesにはapp/の17許可ファイルだけを含め、tests/・研究原本・生成用data/・運用文書・Gitメタデータは配信しない。

## 残課題・完了判定

Phase 5の実装・ローカル検証は完了と判定する。ユーザーの差分レビュー・手動コミット/push・既存Workflowによる手動公開と、その公開版の確認が残る。今回はこれらを行っていない。

Phase 6では、実際の次季GBL開始後にCodexが公式/PvPoke反映・追加名・利用条件を確認し、新しいSHAで更新依頼を実行する。実切り替え前の履歴/設定を準備し、previous/変更技・リセット・設定維持・手動再公開を実証する。これらの実更新を人工試験の成功で代替したとは扱わない。

復旧は、同じ現行シーズンの既知正常SHAから新候補を生成して版・履歴世代を巻き戻さず反映する手順を整備した。過去シーズンへの復旧は通常更新で拒否し、ユーザーの個別指示と復旧方針の確認後に対応する。OS強制終了など通常例外を越える障害はバックアップ/4ファイルの検証を含む手動復旧が必要。同じ版の複数タブ同時学習の完全な競合解決・詳細設定UI・苦手問題等は今回の対象外。
