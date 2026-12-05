# Codex向けローカル技データ更新手順

更新：2026-12-05。ユーザーが「GBL Trainerの技データを最新シーズンに更新してください」と依頼した際の手順。調査・取得・生成・検証・ローカル反映はCodex、コミット・push・Pages Workflowの実行はユーザーが行う。データ更新専用Workflow、ブラウザ管理画面、自動コミット・push・デプロイは使わない。

## 1. 着手とシーズン確認

AGENTS.md、要件・基本設計・データ仕様・実装計画、本書を読み、git status、ルート、main、origin、現行moves/release/previous/changedの版を確認する。ユーザーの変更を消さない。最新版への更新依頼は通常のローカル更新を実行する指示として扱うが、20%減少の例外承認や公開実行の許可にはしない。Phase 5実装中に次季を反映してよいという意味でもない。

公式Pokémon GOのGOバトルリーグ告知をWeb検索し、最新シーズン名、公式GBL開始日時、技変更を確認する。ゲーム内イベントの現地10時開始とGBL開始を混同しない。既知の情報源は[黄昏の旅路](https://pokemongo.com/news/go-battle-league-twilight-trails)、[Daydream Destinations](https://pokemongo.com/news/go-battle-league-daydream-destinations)。これらを将来も最新だと仮定せず、その時点の告知を確認する。

data/seasons.jsonへ正式なseasonId、nameEn、確認できたnameJa、startsAt（UTC）、sourceUrl、checkedAtを登録する。推測翻訳はしない。スクリプトは登録済みの開始時刻から現在のシーズンを判定し、未知・未来・過去IDを拒否する。最終登録以降に新シーズンがあるかを発見する仕事はCodex側にあり、スクリプトがWeb上の最新性を保証するものではない。

## 2. PvPoke確認・採用SHA

[PvPoke](https://github.com/pvpoke/pvpoke)のコミット履歴と技ファイル・通常スーパーリーグ総合ランキングの更新履歴を確認する。公式の主要変更・増減方向と反映状態を比較し、必要なら信頼できる実戦検証も用いる。全技の独自実測は不要だが、既知の矛盾や次季先行反映を含むSHAは採用しない。名前の確認と性能の確認は分ける。

採用する40桁の性能SHAを固定する。シーズン開始の性能更新では旧ランキング選定SHAを維持する。後日のtargetsだけはランキングと性能を同一SHAで取得する。更新時のPvPoke LICENSEも同じSHAで確認し、許諾文・著作権表示を保持する。条件が変わった場合は新条件を整理するまで停止する。PATや有料APIは不要。

research/配下に今回専用の新しい作業ディレクトリを作り、season-evidence.jsonを保存する。これは調査記録として手で作る承認根拠であり、性能マスターを手作業で編集するものではない。

```json
{
  "seasonId": "確認した登録済みID",
  "revision": "確認した40桁SHA",
  "checkedAt": "YYYY-MM-DD",
  "decision": "accepted",
  "officialUrl": "公式シーズンのHTTPS URL",
  "pvpokeUrl": "照合したPvPokeコミット等のHTTPS URL",
  "note": "照合した変更点・未解決の矛盾なしという判断と確認範囲"
}
```

decision=acceptedは実際に確認した後だけ記入する。空の根拠やURLを書いて検証を通すことは禁止。確認不足・矛盾なら既存正常版を維持し、理由と未解決項目を報告する。

## 3. 取得

以下のpythonはPython 3.7以降を指す。既定のpythonがPython 2なら、既存のPython 3実行ファイルのフルパスを指定する。追加パッケージは不要。SHAとパスは今回の実値へ置換する。

```powershell
python scripts/update_data.py fetch --sha FULL_40_CHARACTER_SHA --moves-only --output research/update-work/snapshot
```

性能のみではsrc/data/gamemaster/moves.jsonだけ取得する。targetsでは--moves-onlyを外し、src/data/rankings/all/overall/rankings-1500.jsonも同一SHAから取得する。HTTP成功・URL・JSON形式・サイズを確認し、SHA・URL・実取得日時・SHA-256をmanifestへ記録する。一時ディレクトリで完了してから出力し、既存出力を上書きしない。外部翻訳JSONは取得も入力もしない。

## 4. 日本語名対応表

data/move-names-ja.approved.jsonを再利用する。既存の確認済み名称を理由なく再調査しない。未知の技があれば候補生成がUNREGISTERED_MOVESとして技ID・英語名を報告して停止する。

Codexが日本語版GOで使われる名称を個別にWeb調査し、公式優先、不足時は信頼できる日本語攻略サイトの個別技ページ等を利用する。英語の独自翻訳・類似技からの推測はしない。moveId/nameEn/nameJa、nameReview.status=confirmed…、sourcesの個別URL/checkedAt/evidenceNote、usageReviewの確認状態を追加する。用途・再配布条件を整理してaccepted_personal_noncommercialを記録し、未確認の条件を承認済みと偽らない。checkedAtも実際の確認日にする。

特殊版には必要最小限のvariantLabelJaとvariantEvidenceを保持する。同じ表示名で回答値が異なる場合だけ識別する。未解決名称や性能を通常版で補完・除外して通さない。DB全体、記事本文、画像、外部翻訳JSONを転載しない。利用方針はphase4-data-policy.mdに従う。表のtargetRevisionは初回調査対象の経緯であり、将来の全更新SHAを固定する条件ではない。新しいsourceハッシュは生成時に実入力から計算する。

## 5. 候補生成

```powershell
python scripts/update_data.py candidate --mode season-energy --snapshot research/update-work/snapshot --evidence research/update-work/season-evidence.json --output research/update-work/candidate
```

--currentの既定はapp/data、--namesは独立名称表、--seasonsはdata/seasons.json。--modeは必須。season-energyは新シーズンの性能のみ更新、correctionは同季性能訂正、targetsは後日の対象再選定。通常のシーズン開始ではseason-energyを使い、ランキングとmovesetを選び直さない。

season-energy/correctionでは現行masterのrankingEntriesで150掲載件・推奨技IDを固定し、新ランキングを選び直しに使わない。初回Twilight Trails版にはrankingEntriesがないため、最初の性能更新で--original-snapshotを指定する。research/phase2が未配置なら、旧SHAをfetch（--moves-onlyなし）して復元する。

```powershell
python scripts/update_data.py candidate --mode season-energy --snapshot research/update-work/snapshot --evidence research/update-work/season-evidence.json --original-snapshot research/phase2 --output research/update-work/candidate
```

元取得物がなければ現行masterのsources[0]と同じSHAをfetchで取り直し、原本ハッシュが一致することを確認して指定する。元の配列や推奨技を推測して再構成しない。新masterにはrankingEntriesとselectionSourceを保持する。sources[0]は旧選定原本、sources[1]は新性能原本、selectionSourceはsources[0]と一致する。seasonEvidence.revisionは性能SHA。updateModeとselectionProofで異なるSHAの意図的使用を検証する。初回復元原本は候補のselection-origin.jsonにも保存しcompare/applyで旧ハッシュを再確認する。原本はGit/Pages対象外。

同一シーズンで技要素・問題グループ・掲載件に実質的変更がなければstatus=unchangedで終了し、出力・dataVersion・historyEpoch・updatedAtを変えない。取得日時や原本の威力だけの変更で不要なデータ更新を行わない。

### 5.1 後日の第2段階（今回実行禁止）

環境安定後、ユーザーが対象再選定を指示した場合だけtargetsを使う。公式変更・PvPoke反映を再確認し、同一SHAのランキングと性能を取得して新しいseason-evidence.jsonを記録する。

```powershell
python scripts/update_data.py fetch --sha REVIEWED_FULL_SHA --output research/targets-work/snapshot
python scripts/update_data.py candidate --mode targets --snapshot research/targets-work/snapshot --evidence research/targets-work/season-evidence.json --output research/targets-work/candidate
```

score降順・同点元配列順で先頭150掲載件を再選定し、movesetのみから抽出する。未知IDは名称調査・対応表追加後に新候補へ再実行。20%減少停止は維持し、以下のcompare/validate/test/applyを行う。同季のpreviousは維持し、前季基準で変更技を再生成する。既存技の正解値が変わらなければhistoryEpochは維持し、questionMigrationsで継続する問題の累積と復習を保持する。新規技追加・削除だけでは全履歴をリセットしない。

同季の性能訂正は--mode correctionと--moves-only取得を使う。season-energyで同じデータを再実行するとunchanged。同季で異なる性能を反映する場合はcorrectionを要求する。対象選定方式を暗黙に切り替えない。

## 6. 差分・安全停止

```powershell
python scripts/update_data.py compare --candidate research/update-work/candidate
python scripts/production_data.py validate --folder research/update-work/candidate
```

review.jsonとmasterのupdateMode・選定元/性能SHA・selectionProof、技数・問題数、現行版とのvalueChanges、前シーズンとのchanges、resetHistory、baseline、differenceSha256を確認する。通常/ゲージ技ID数を個別に比較し、newCount×5 <= oldCount×4なら20%以上減少として停止する。問題統合後の問題数はこの停止条件に使わない。

減少が正常である根拠を調査し、対象seasonId/revision/baseline/differenceSha256を示してユーザーの明示承認を得た場合に限り、これら4項目とapprovedByUser=trueを記したJSONを--count-approvalで指定して再実行する。Codexが独断でこの承認を作らない。差分が変われば承認は無効。他の検証失敗は解除されない。生成実行時刻の違いだけで承認が失効しないよう、差分ハッシュはgeneratedAt/updatedAtを除いている。

データ取得失敗・SHA/ハッシュ不一致・未登録名・名称の利用条件未確認・分類/数値/ID異常・未識別の同名異値・シーズン根拠不足・未来/過去指定・契約違反なら停止する。変更に関係する全ログをresearch/へ保存し、正式データを維持する。

## 7. 前シーズン保持・世代・移行

新シーズンでは直前の正常master全体をmoves_previous.jsonへ保持し、dataVersionとhistoryEpochを各1増加する。同一シーズンではpreviousをそのまま維持し、dataVersionは変更がある場合だけ1増加、既存技IDの獲得/消費値が変わった場合だけhistoryEpochを1増加する。名称訂正だけでは履歴をリセットしない。

変更技はpreviousとの技ID差分。獲得/消費値の変化と新規対象のみ。削除・威力だけの変化は含めない。各変更に現行questionIdを付け、出題時はquestionIdで重複排除する。

問題IDはメンバー対応で保持する。統合は最小の旧IDを残し、分割は旧代表の子（なければ子の最小メンバー）だけへ旧IDを保持する。廃止IDは再使用せず、必要なら:v<版>を付与する。questionMigrationsはfromDataVersion/toDataVersion/mappingsを持つ連続したチェーンで、各mappingはfromQuestionId/toQuestionId（削除はnull）。同一historyEpoch内のチェーンを保持し、長期間未使用の端末も順に移行できるようにする。

## 8. テストとローカル正式反映

候補はまだ正式データではない。まず全試験とcompareを実施し、契約・移行・差分を確認する。正式データを模擬データへ置換してテストしない。

```powershell
python -m unittest discover -s tests -v
```

Node.js 24系が既に利用できる環境ではnode tests/phase4.node.mjsを実行する。なければブラウザの回帰試験で同じJSロジックを実行し、CLI未実施と明記する。追加インストールを勝手に行わない。候補JSONを対象にしたPython検証は必須。人工フィクスチャでは検証できない、新しい実技固有の差異は個別確認する。

候補を採用すると判断でき、今回の更新指示がローカル反映までを含む場合、compareのdifferenceSha256を指定してapplyする。通常更新で不要な確認を繰り返さない。Phase 5実装時の「次季反映禁止」のような制約がある場合はapplyしない。

```powershell
python scripts/update_data.py apply --candidate research/update-work/candidate --backup research/update-work/before-apply --reviewed-fingerprint REVIEWED_DIFFERENCE_SHA256
python scripts/production_data.py validate --require-current-season
python scripts/pages.py
```

baselineが現在の4ファイルに一致しない場合は反映しない。バックアップを新規作成し、候補4ファイルを別ディレクトリで再検証、排他ロック取得後にディレクトリを切り替える。反映途中のrename失敗では旧ディレクトリへ戻す。現在のapp/dataに想定外ファイルがあれば停止する。候補とbackupをapp/data内部へ置かない。ロックが残った場合は他の更新処理が動いていないことと4ファイルの正常性を確認してから、正確なロックファイルだけを除去する。強制解除・再帰削除で回避しない。

反映後にPython/JS/ブラウザ試験と成果物検査を行い、git diffを確認する。失敗した反映候補を公開しない。applyとPagesデプロイは別であり、ローカル反映だけでは公開URLは変わらない。

## 9. 履歴リセットの確認方法

localStorageキーはgbl-trainer:history:v1とgbl-trainer:settings:v1。ホームに累計回答数・正答率・平均時間と、リセット発生時の理由を表示する。ログアウトしても学習履歴・設定を消さない。

Python 3でscripts/serve_local.py --tests --base-path /gbl-trainerを起動し、/__tests__/phase3.htmlを開く。人工masterを使ったseasonId/historyEpoch変更、統合/分割、設定維持、再初期化後保持の試験を実行できる。実localStorageを使う試験は対象2キーを退避・復元する。app/dataを人工masterで上書きしない。

通常利用では1問回答して再読み込みし、累計が保持されることを確認する。復習候補は20問を最後まで完了して結果画面へ進んだときだけ登録する。設定はcount=20固定・order=reviewへ正規化し、limitMs=1500/2000/3000/5000、incorrectMs=2000/3000/5000の保存・復元を維持する。出題数・出題順の選択UIは廃止。制限時間はホームの4択で変更する。保存ボタンはなく即座に保存・表示反映され、次のセッションから適用する。旧10/15秒設定は3秒へ正規化する。不正解表示時間のUIは今回追加しない。無関係なlocalStorageキーを消さない。

採点済みfeedbackオブジェクトを1回だけ保存し、自動正解/誤答は通常カウンター、未入力だけtimeoutへ加算する。自動回答時間は制限時間、手動はperformance.nowによる実時間。保存不能は警告してメモリで続行し、破損や移行欠損は保存物を上書きせず警告する。別タブから新しい版の履歴を巻き戻さない。同じ版での複数タブ同時学習の完全な競合解決は保証しない。

## 10. 失敗・復旧

候補生成・比較失敗なら正式版は未変更。問題を修正して新しい候補ディレクトリへ再実行する。apply中の通常の例外では旧版へ復元し、バックアップも残す。OS停止などの異常終了では4ファイルとreleaseのハッシュを検証し、バックアップ・一時ディレクトリを保全して原因を調べる。壊れた状態でデプロイしない。

公開後の性能訂正を取り消す場合、既知の正常SHAの原本と対応する確認根拠から、現在の同一シーズンの固定選定を使って新候補を生成する。候補・比較・検証・applyを通常どおり行えばdataVersionは増加し、既存正解が元へ戻る場合もhistoryEpochは増加する。古いJSONをそのままコピーして世代を巻き戻さない。backupは原状確認・値の照合に使う。名称だけを戻す場合は履歴を維持する。

過去シーズンへ戻す操作は通常更新としては拒否する。ユーザーの個別復旧指示を受け、現在の公式シーズン・公開表示・履歴世代を含む復旧方針を報告してから対応する。未来/過去拒否を無効化して通常更新に見せかけない。Gitの強制push・履歴破壊は行わない。

## 11. 完了報告とユーザーの公開操作

採用シーズン・公式開始日時・SHA、取得時刻と生成時刻、通常/ゲージ技ID数と問題数、未登録名の解決数と出典、前季の保持、変更技、版と履歴世代、リセット判定、20%比較、試験結果・未実施事項、変更ファイル・除外物、ローカル反映の有無を報告する。名称表・シーズン台帳・許諾表示もレビュー対象に含める。

ユーザーが手動で差分をレビューし、必要ファイルだけステージング・コミット・pushする。その後ActionsのDeploy reviewed app to Pagesをmainから新規Run workflowし、公開URLをスマホ・PCで確認する。Codexはこれらを実行しない。deploy.ymlは検証とapp/配信だけで、データ取得/更新やGitへの書込権限を持たない。公開手順の詳細はpages-guide.md、今回実装の結果はphase5-report.mdを参照。

## 12. Phase 7-1以降の技カウントと履歴

2段階更新は従来どおり。アプリは各起動時にrankingEntriesの推奨通常技/ゲージ技ペアからcomboを再生成する。性能更新時は新性能でceilを計算、再選定時は新ペアを反映。正式JSONへcombo配列を手で追加せず、questionGroupsとrankingEntriesの整合を検証する。countsの従来258問検証と別に、Pythonのcombos_forとJavaScriptのpools.comboの件数・分布を照合する。現在の213問は将来の固定条件にしない。

同一historyEpochで更新する場合、生成されたquestionMigrationsのcomboMappingsもレビューする。旧成分の移行先だけでなく、新rankingEntriesにペアが実在するか確認する。消失ペアはnull、統合は1先、分割は1子。前季masterや旧移行にcombo情報がなくても動作するが、今後の正式更新では明示移行情報を保持する。変更技クイズは従来の技ID差分だけで、comboは追加しない。

機能追加だけではdataVersion/historyEpochを増やさない。履歴キーhistory:v1のschemaVersionは2へ後方互換移行する。公開時は学習中の旧タブをすべて終了し、新版を再読み込みしてから利用する。旧版コードが読込済みの履歴を保持したまま保存する上書きは、新形式だけでは完全に防げない。旧版へのアプリ切戻し時にも新履歴を手動削除せず保全し、旧版がschemaVersion=2を扱えず保存を停止することに注意する。設定キーは変更しない。

## 13. 制限時間の操作（Phase 7-2）

ホームの1.5/2/3/5秒から選ぶ。初期3秒、全6モード共通、セッション中は固定。変更後の再デプロイは不要で、保存は同じブラウザ/プロファイル/オリジン内。設定変更で履歴を初期化しない。保存エラー表示時もその画面内では選択値で練習できるが、再読み込み後の維持は保証しない。ストレージ拒否を回避するために履歴キーを削除しない。
