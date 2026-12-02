# Phase 6 第1段階：実シーズン切り替え・技性能更新

実施日：2026-12-02（日本時間）。ユーザー指示により、ランキング・推奨技・出題対象IDを維持し、Daydream Destinationsへ技性能のみを更新した。検証後、正式JSON4ファイルをローカル反映済み。公開・ステージング・コミット・push・Workflow実行は行っていない。

## 採用根拠

- 対象：うたた寝の途（Daydream Destinations）、正式ID `daydream-destinations-2026`。
- 公式GBL開始：`2026-12-01T21:00:00Z`＝日本時間2026-12-02 06:00。[英語公式告知](https://pokemongo.com/news/go-battle-league-daydream-destinations)と[日本語公式告知](https://pokemongo.com/ja/news/go-battle-league-daydream-destinations)で開始と変更方向を確認した。メガ版リーグの開催とは分け、今回の選定範囲は通常スーパーリーグの旧選定を維持する。
- 性能SHA：`a977965d47354ab67c060e4c5941a56e5d13c4f6`。[採用コミット](https://github.com/pvpoke/pvpoke/commit/a977965d47354ab67c060e4c5941a56e5d13c4f6)、コミット日時 `2026-12-01T23:28:55Z`。確認時のGitHub公開APIでmaster先端と一致し、compareはidentical。採用候補以降の訂正コミットは確認時点で存在しなかった。最新SHAへの無理由な変更はしていない。
- 選定元SHA：`797820327642f49deb8e9706492090ccac680bc7`。[旧ランキング原本](https://github.com/pvpoke/pvpoke/blob/797820327642f49deb8e9706492090ccac680bc7/src/data/rankings/all/overall/rankings-1500.json)を取り直し、旧正式masterに記録されたSHA-256と一致することを確認。score降順・同点元配列順の150掲載件とmovesetを復元した。新ランキングの取得・再選定はしていない。
- [性能原本](https://github.com/pvpoke/pvpoke/blob/a977965d47354ab67c060e4c5941a56e5d13c4f6/src/data/gamemaster/moves.json)をPythonで取得し、取得日時・URL・SHA・SHA-256を保存。通常技はenergyGain、ゲージ技はenergyを使用する。旧原本の全対象144IDが旧正式masterと一致し、新原本との対象内エネルギー差分が下表だけであることを独立比較した。
- シンクロノイズは[訂正コミット3b6d77a](https://github.com/pvpoke/pvpoke/commit/3b6d77a12d382f4120054e99b02fc118a9d96721)（`2026-12-01T22:31:17Z`）で40→35に訂正済み。採用SHAには35が含まれる。昨日のプレビュー値を採用していない。

公式は数値の増減方向を裏付け、具体的なエネルギー数値はPvPokeを基準とした。全技の独自ゲーム内実測は行っていない。確認範囲に既知の矛盾はない。

## 更新結果

| 技ID | 日本語名 | 種別 | 旧値 | 新値 |
|---|---|---|---:|---:|
| ROCK_THROW | いわおとし | 1回の獲得量 | 5 | 4 |
| ROCK_SLIDE | いわなだれ | 消費量 | 45 | 40 |
| MUD_BOMB | どろばくだん | 消費量 | 45 | 50 |
| DIG | あなをほる | 消費量 | 50 | 45 |

対象外のPSYSTRIKE 45→50、TRIPLE_AXEL 45→40、SYNCHRONOISE 50→35も確認したが追加していない。威力のみの変更はクイズ差分に含めない。上記4技以外の技要素は更新前と一致する。

| 集計 | 更新前 | 更新後 |
|---|---:|---:|
| ランキング掲載件 | 150 | 150（同一順序・moveset） |
| 通常技ID | 41 | 41 |
| ゲージ技ID | 103 | 103 |
| 全技ID | 144 | 144 |
| 通常技問題 | 41 | 41 |
| ゲージ技問題 | 100 | 100 |
| 割り算問題 | 117 | 117（新数値の集合から再生成） |
| 通常/ゲージ/割り算合計 | 258 | 258 |
| 変更技問題 | 0 | 4（上表の全技） |

割り算件数を固定する検証は追加していない。対象全体では獲得量13種類と消費量9種類が更新前後で同じため、生成される117数値ペアも変わらない。通常サイコカッター9、特殊版「サイコカッター（ギルガルド）」6を維持。ウェザーボール4IDは同名同値の1問題。変更技4問は一巡後に再使用して20問を生成する。通常15＋復習最大5の独立抽出、全5モード20問固定、期限自動採点・タイマー・テンキー仕様は変更していない。

## 版・履歴・安全反映

- dataVersion：1→2、historyEpoch：1→2。seasonIdは新シーズンIDへ変更。
- moves_previous.jsonは更新直前のTwilight Trails版moves.jsonとバイト単位で一致する。バックアップは `research/phase6/before-apply/` に4ファイルを保持。第2段階や同季訂正でpreviousを上書きしない。
- シーズン/世代変更をアプリが読み込んだ時点で、累積履歴と5モードの直近3完了セッションを初期化する。キーの無条件削除は追加していない。時間設定・20問への正規化・ログアウト仕様を維持する。
- 実ユーザーのブラウザ履歴を更新試験のために変更していない。旧版からのリセット・設定保持はメモリストレージで検証した。通常利用で新版を読み込めば設計どおり世代更新が適用される。
- 原本取得→research候補→独立差分→Python/JS/成果物検証→compare→backup/排他apply→反映後検証を実施。
- レビュー指紋：`b18f9127df6983e48d588270eb27331e4de8d1bf7f61e559df6935e166b3ff3a`。適用直前の旧版指紋と候補を再検証し、反映後にロックが除去されたことを確認した。
- 性能原本取得：`2026-12-02T13:05:11.003339Z`。生成・更新：`2026-12-02T13:07:27.316048Z`。原本の取得日時・コミット日時・生成日時を区別する。

## スクリプトとデータ契約

candidateのCLIは--modeが必須。season-energyは新季の性能更新、correctionは同季の性能訂正、targetsは別指示による対象再選定。fetch --moves-onlyで新ランキングを取得せず性能だけを取得できる。初回復元は旧SHAのranking/moves原本と旧正式記録のハッシュを照合し、候補のselection-origin.jsonをcompare/applyで再検証する。

sources[0]は実採用の選定原本、sources[1]は新性能原本。selectionSourceはsources[0]と一致。updateMode・rankingEntries・selectionProof（掲載件と技ID集合のSHA-256）を保持する。異なるSHAは性能固定方式に限り許可し、旧範囲・技ID・分類が変われば停止。ブラウザでも掲載件・推奨数・SHA分離条件と内容ハッシュを検証する。単なるSHA一致検証の削除ではない。

データのJSON手編集ではなくPython生成を使用した。取得時SHA/ハッシュ、未解決ID、分類/数値異常、シーズン、個別20%減少、版と移行、旧版保護の検証を維持する。同一データの再実行はseason-energy/correctionともunchangedで、候補を作らず版・世代・更新日時も変更しなかった。

## テスト

| 検証 | 結果 |
|---|---|
| Python | 39/39成功（既存33＋新規6）。人工データの切替、再選定、冪等、SHA/分類/範囲異常、初回原本復元・改変拒否、バックアップ反映を含む |
| JavaScript | 52/52成功（既存48＋新規4）。候補・反映後の双方で実施。変更技4問から20問、隔離履歴/設定、既存採点・出題方式を含む |
| ブラウザ | ユーザー報告67/67成功・0失敗。初回66/67で失敗した65番の人工マスター不整合を修正後、全件成功の詳細結果を受領。全利用可能5モードのUI試験を維持 |
| 本番データ | validate --require-current-season成功。全ID、正整数、問題統合、前季差分、releaseハッシュ・版を検証 |
| Pages相当 | 17ファイル検査成功。research内の隔離コピーでアセット版付け・再検査も成功 |
| 独立監査 | 全144ID、旧ランキング/技原本ハッシュ、期待4差分と対象外3差分、残りの技要素一致、previousのバイト一致をPythonで確認 |
| 冪等性 | 反映後にseason-energyとcorrectionを再実行し、unchanged・候補出力なし |

Python 3.7標準ライブラリとNode REPLを使用。ローカルNode.js 24 CLI・GitHub Actions実行・公開先のPC/スマホ実機確認は未実施。Workflow自体は変更しておらず、Python/JS回帰・汎用正式データ・17ファイルの検証を維持する。

## 変更ファイル

- 正式データ：app/data/moves.json、moves_previous.json、changed_moves.json、release.json。
- 変換/検証：scripts/update_data.py、scripts/production_data.py、app/js/data.js。
- シーズン台帳：data/seasons.json（正式日本語名と確認日）。
- テスト：tests/test_phase6.py（新規）、tests/phase6.logic.mjs（新規）、tests/phase4.node.mjs、tests/phase3.test.js、tests/phase5.logic.mjs。
- 文書：AGENTS.md、README.md、docs/requirements.md、design.md、data-specification.md、implementation-plan.md、operation-guide.md、pages-guide.md、本報告書。

計22ファイル。正式日本語名対応表144件は再利用し、再調査・変更はしていない。MIT許諾文は採用SHAの原本と本文一致（原本SHA-256 `3c8500ea8ad3bc42dbaccaf2e0ebfb2950b7db69b3ed56b80d5805dd02078924`）。既存の出典・非公式/非商用表示・名称利用方針を維持。新サービス・依存パッケージ・データ更新Workflow・GitHub書込権限は追加していない。

research/phase6/の原本・API調査結果・候補・監査・バックアップ・隔離artifact、ローカル環境文書、キャッシュ、排他ロックはGit/Pages対象外。Pagesは従来のapp/17ファイル。ステージ空を確認し、変更22ファイルの秘密情報・個人ローカルパスのパターン検査も一致なし。

## 確認方法・残課題

Python 3で次を実行する。既定pythonがPython 2なら既存のPython 3実行ファイルを指定する。

```powershell
python scripts/production_data.py validate --require-current-season
python -m unittest discover -s tests -v
python scripts/pages.py
python scripts/serve_local.py --tests --base-path /gbl-trainer
```

既存Node.js 24環境では `node tests/phase4.node.mjs`。アプリは `http://127.0.0.1:8000/gbl-trainer/`、試験は `http://127.0.0.1:8000/__tests__/phase3.html`。今回の確認用サーバーは8004。実履歴を消して試験しない。

ローカルの第1段階は反映・スクリプト検証・ブラウザ回帰67項目まで完了。ユーザーによる差分レビュー・手動コミット/push・手動デプロイ後の実機確認が残るため、Phase 6全体の完全完了とはしない。公開後は新季名/版2、4変更値、変更技20問、累積/復習リセットと設定維持、出典リンクを確認する。

後日のランキング再選定は[operation-guide.mdの第2段階](operation-guide.md#51-後日の第2段階今回実行禁止)へ従う。採用SHA・公式根拠を再確認して同一SHAのランキング/性能をfetchし、--mode targetsで候補・名称不足解決・compare・テスト・apply。既存の正解値が変わらない場合historyEpoch=2を維持し、dataVersionのみ増加、previousはTwilight Trailsのまま、前季基準の変更技を再生成する。今回の実データでtargetsは実行していない。

## ブラウザ試験65番の修正（2026-12-02）

正式moves.jsonを複製して2技の人工マスターに置換する旧UI試験が、Phase 6で追加したrankingEntries・selectionProof等を引き継いでいた。150掲載件の技IDと人工2技が一致せず、検証が正しく拒否した。原因はテストデータの不整合。独立したchangedFixtureをtests/phase5.logic.mjsに追加し、150人工掲載件・推奨数150・人工SHA・選定証明ハッシュを整合させた。UI試験と既存ロジック試験で同じfixtureを使用し、正式マスターの版変更に依存しない。試験数は52/67を維持し、ロジック52件を再実行して全件成功。正式4 JSONとアプリの検証条件は今回の修正では変更せず、正式候補とのバイト一致・本番検証・17ファイル検査も再確認した。ブラウザ再試験はユーザーから67/67成功・0失敗の詳細結果を受領。ブラウザ名は未申告。
