# GBL Trainer データ仕様書

版：1.9 / 2026-12-05（Phase 7-2：ホームの制限時間設定）

## 1. 入力データと検証事項
PvPokeの公開リポジトリから通常スーパーリーグ総合ランキング（all/overall、CP1500、特殊カップを除く）、推奨技構成、PvP用技性能を取得する。Phase 2で到達性・構造を確認した。対象再選定時は採用SHAを固定し、ランキングと技性能を同一SHAのraw URLから取得する。性能のみ更新時は旧選定元を保持し、新性能SHAのmoves.jsonだけを取得する。各原本のURL・SHA・取得日時・ハッシュを記録する。

- https://github.com/pvpoke/pvpoke
- https://github.com/pvpoke/pvpoke/blob/master/src/data/rankings/all/overall/rankings-1500.json
- https://github.com/pvpoke/pvpoke/blob/master/src/data/gamemaster/moves.json
- 日本語名入力：`data/move-names-ja.approved.json`（個別確認済み144件とユーザー承認の個人・非商用用途方針）。旧`data/move_names_ja.json`はGit除外の調査原本として保持し、本番生成には入力しない。外部翻訳JSONを本番更新の入力にしない。

日本語名はPvPokeのmoveIdで結合する。未知技はID一覧を報告して更新停止。Codexが日本語版GOの実際の名称をWeb調査し、公式情報を優先、不足時は信頼できる攻略情報等を参照する。英語からの独自翻訳、類似技からの推測、再配布条件不明な外部翻訳JSONの単純転載を禁止する。シーズン更新では対応表を再利用し、未登録技だけ追加調査する。Actions内でAI・Web検索を実行しない。

公式情報で確認できないことだけを理由に名称未確認を継続しない。日本語GOの個別技DBや信頼できる攻略記事から実際の名称を確認し、個別URL・確認日を記録する。既存確認済み名称は再利用し、利用条件の確認を別途行う。必要な個別技名だけを独自対応表へ記録し、DB全体・選定配列・説明文・画像を転載しない。

対応表の各要素は`moveId, nameJa, nameEn, sources[{url, checkedAt, evidenceNote}], usageReview{status, note}`。checkedAtは確認日YYYY-MM-DD、evidenceNoteには日本語版GOのどの記述を確認したかを記す。特殊技は任意の`variantLabelJa`と`variantEvidence`（基礎技ID、対象フォルム、名称対応・性能・実ゲーム仕様それぞれの根拠URLと確認日、確認状態）を持つ。独自調査した短い技名と根拠を記録し、出典本文や外部JSONを複製しない。対応表は初回144件を機械転記して作るものではなく、対象全件を個別確認してから採用する。

名称の確認状態と利用・再配布条件の確認状態は独立して管理する。Webで名前が見つかっただけで利用条件確認済みとはしない。コードとデータの条件も別々に確認し、必要なライセンス・出典を記載する。公開用生成では名称・条件・特殊技実仕様に未確認があれば停止する。ローカル検証候補と公開可能な本番マスターを明示的に区別する。

### 性能・シーズンの採用確認基準

性能の基準はPvPoke。更新方式に従う対象150掲載件と全推奨技の性能を解決し、以下の根拠と確認範囲を記録する。

- 公式GBL開始日時と主要な技変更について、対応するPvPokeの変更後状態・増減方向との整合。
- PvPokeの技・ランキングの更新履歴と採用SHAの時点。次季への先行反映を示す既知の差異がないこと。
- 特殊処理はPvPokeの実装と、信頼できる実戦検証・観察情報を照合。通常技への性能統合や対象除外で回避しない。
- 全対象のID・分類・正整数・日本語名・グループを機械検証。既知の矛盾、明確な根拠不足、未解決項目があれば報告して採用停止。

全技の独自ゲーム内実測や公式の全数値発表は必須条件にしない。全技の性能値そのものは固定PvPokeデータを採用し、照合範囲外を独自実測済みと表現しない。根拠付きの技術的採用評価と、利用方針・データ公開承認・生成ファイルの安全性は別々に判定する。評価済みSHAを変更する場合は再評価する。

## 2. 抽出・正規化
1. score降順の安定ソートを行い、同点は元の配列順、先頭150掲載件を採用する。シャドウ・フォルム違いはPvPokeの掲載単位で保持し、同点の全件へ範囲を拡大しない。rating/editorScoreでは並べ替えない。
2. 各掲載件のmovesetのみを抽出し、技IDの集合を作る。候補技一覧を出題対象へ加えない。同一技を複数掲載件が推奨してもマスターは1件とする。種別はmovesetの位置と性能の双方で検証する。
3. 対象再選定では同一SHA、性能更新では新性能SHAの技性能と結合し、通常技はenergyGainを1回の獲得量、ゲージ技はenergyを正の消費量として採用する。通常のenergyとゲージのenergyGainは0であることを検証する。PvE値・EPT・ターン当たりの値は使わない。特殊技の性能を基礎技から補完しない。
4. 日本語名を結合。未解決のIDや欠損を黙って除外しない。
5. 技ID順で安定ソート。推奨掲載件数は参考情報として数える（出題重みには使用しない）。
6. 表示名と問題グループを下記に従って生成する。技ID数と問題グループ数を別集計する。41通常技/103ゲージ技/117割り算は検証時の観測値であり、固定値にしない。

### 表示名・問題統合・履歴ID

表示名はnameJaのみを原則とし、同じ日本語技名で回答数値が異なる場合にだけ最小限のvariantLabelJaを加える。形式は`nameJa（variantLabelJa）`。通常PSYCHO_CUTはラベルなし、特殊AEGISLASH_CHARGE_PSYCHO_CUTは`variantLabelJa: ギルガルド`。Weather Ball各タイプは同値の間ラベルなし。識別表示がなく同じ種別・表示名に複数の正解が残れば検証失敗。特殊技を除外・性能統合して回避しない。ゲーム内仕様の裏付けは表示方針とは別の公開条件。

同じ`questionType, displayNameJa, answer`の技を1グループとする。nameJaは前後空白除去・Unicode NFCのみ正規化し、意味の異なる名称を曖昧一致で統合しない。マスターの全moveIdをmemberMoveIdsとして保持し、出題・履歴・復習はquestionId単位にする。Weather Ball 4種が35なら1問となる。通常・ゲージを跨いで統合しない。割り算は従来どおり数値ペアで一意。

questionGroupsは本番moves.json内に保持する。要素は`questionId, questionType, displayNameJa, answer, memberMoveIds`。各対象moveIdはその種別の1グループにだけ所属し、answerが全メンバーの性能と一致する。初回IDは`fast:<代表moveId>`/`charged:<代表moveId>`（初回代表は技ID辞書順最小）。以後は前回のグループとのメンバー対応でIDを維持し、代表技が消えても不用意にIDを振り直さない。メンバー追加は同じグループの確率を増やさない。

統合では複数の旧グループIDのうち辞書順最小を残し、旧ID→新IDの移行情報を持つ。分割では旧代表が属する子グループへ旧IDを保持し、代表が残らなければメンバー辞書順最小の子へ保持する。他の子は新規IDとする。IDは再利用しない。名称だけの訂正もメンバーの対応でIDを引き継ぐ。更新時は前後グループの対応を`questionMigrations`として同じdataVersion内に保存し、移行不能・曖昧な対応は自動反映停止とする。

historyEpochが変わった場合は全履歴リセットを優先する。変わらない表示訂正・統合・分割では、統合先へ異なる旧questionIdの累積値を1回ずつ加算し、分割元の履歴は旧IDを保持する1グループだけへ引き継ぎ、他は未回答とする。各回答を複数技・複数子へ複製しない。移行処理の適用済みdataVersionを保存し再適用しない。長期間未利用端末のため、公開開始後の移行履歴を累積保持する。同名同値の統合だけでは履歴リセットを起こさない。

## 3. 出力データ契約

Phase 4初回リリースはseasonId=`twilight-trails-2026`、dataVersion=1、historyEpoch=1、dataKind=`production`、seasonName=`黄昏の旅路（Twilight Trails）`。GBL開始・次季開始日時はdata/seasons.jsonに登録済みで、旧「識別子案」は登録前の経緯として扱う。

固定SHA・原本ハッシュ・実取得日時・期待件数・独立名称表ハッシュ・変換後の内容ハッシュをdata/initial-release.jsonに保持する。41/103/117は初回承認版の検査値であり、将来の汎用更新仕様ではない。Phase 5の更新差分・移行はupdate_data.pyへ実装した。

app/data/release.jsonはmoves.json・moves_previous.json・changed_moves.jsonのSHA-256とseasonId/dataVersion/historyEpochを持つ。生バイトと同一版を検証し、揃うまで出題しない。初回previous=null、changes=[]、questionMigrations=[]。名称表はURL/checkedAt、PvPokeはURL/revision/sha256/retrievedAt/commitDateを記録する。
`app/data/moves.json`（UTF-8）。下記は構造説明用のフィクスチャであり、現行性能・採用数ではない。

```json
{
  "schemaVersion": 1,
  "seasonId": "SEASON_EXAMPLE",
  "dataVersion": 1,
  "historyEpoch": 1,
  "league": "great",
  "rankingLimit": 150,
  "updatedAt": "2026-01-01T00:00:00Z",
  "sources": [{"url": "https://github.com/pvpoke/pvpoke", "revision": "EXAMPLE"}],
  "questionGroups": [
    {"questionId": "fast:FAIRY_WIND", "questionType": "fast", "displayNameJa": "ようせいのかぜ", "answer": 9, "memberMoveIds": ["FAIRY_WIND"]},
    {"questionId": "charged:SWIFT", "questionType": "charged", "displayNameJa": "スピードスター", "answer": 35, "memberMoveIds": ["SWIFT"]}
  ],
  "questionMigrations": [],
  "fastMoves": [{"moveId": "FAIRY_WIND", "nameJa": "ようせいのかぜ", "nameEn": "Fairy Wind", "energyGain": 9, "recommendedPokemonCount": 5}],
  "chargedMoves": [{"moveId": "SWIFT", "nameJa": "スピードスター", "nameEn": "Swift", "energyCost": 35, "recommendedPokemonCount": 3}]
}
```

| 項目 | 意味・制約 |
|---|---|
| schemaVersion | データ構造の版。初期1 |
| seasonId | 手動指定するシーズン識別子。空文字不可。実際のシーズンを確認して入力 |
| dataVersion | 公開データの改訂ごとに増加する整数。変更なしの場合は増やさない |
| historyEpoch | 学習履歴リセット世代。シーズン切替または同一シーズンの正解変更時に増加 |
| updatedAt | アプリの正式データを更新したUTC時刻。初回生成時に設定。PvPoke原本の取得日時ではない。画面表示は日本時間 |
| generatedAt | 生成処理の実行日時（UTC）。初回はupdatedAtと同時刻 |
| sources | 取得元URL、取得コミット等の再現可能な識別子、必要に応じ取得日時 |
| fastMoves / chargedMoves | 技ID一意、各配列1件以上 |
| energyGain / energyCost | 正の整数、最大999。実データ範囲はPhase 2で確認 |
| recommendedPokemonCount | 推奨したランキング掲載件の数（1〜150） |
| variantLabelJa | 技要素の任意項目。括弧を含めない識別語。通常は未設定。例：ギルガルド |
| questionGroups | 上記契約の統合後の問題一覧。技マスターを置き換えず併存 |
| questionMigrations | 旧questionIdから現行IDへの移行と適用dataVersion。回答複製不可 |
| updateMode | season-energy / correction / targets。初回版は未設定 |
| rankingEntries | 順序付き150掲載件のspeciesId/moveset |
| selectionSource | 実採用ランキングの出典。sources[0]と一致 |
| selectionProof | entriesSha256 / moveIdsSha256。掲載件と技ID集合の内容ハッシュ |

schemaVersion 1は未公開の初期契約として上記項目を含める。旧research候補には新項目がないため本番マスターとしての流用不可。生成入力の出典・特殊対応の詳細はdata/move-names-ja.approved.jsonで保存し、公開JSONのsourcesには公開可能な出典・版のみを含める。

`moves_previous.json`：直前シーズンの最後に正常公開した技マスター。初回はJSONのnullを配置する。同一シーズンの再更新では変更しない。

`changed_moves.json`：schemaVersion、seasonId、dataVersion、previousSeasonId（初回null）、changes配列。各要素はmoveId、questionType（fast/charged）、reason（value_changed/new_target）、oldValue（新規時null）、newValue。現行マスターと一致すること。初回は空配列、変更技モードは利用不可。技の威力・ターン数だけの変更、対象外になった技は出題しない。比較範囲は前シーズンの出題対象マスターとする。

changes要素に現行questionIdを付ける。差分はグループ統合前の技IDで計算するため、同名同値の別技が新規対象になった場合や、グループ内の一部だけ性能が変わった場合も検出する。出題時にquestionIdで重複排除し、グループに紐づく全変更理由を保持する。通常クイズと変更技クイズは同じ履歴を使う。履歴リセット用の直前公開版比較と、変更技出題用の前シーズン比較を混同しない。

## 3.1 復習用完了セッションとローカル履歴

出題方式改善で追加したhistory:v1の契約：後方互換のreviewSessionsを追加する。6モードの配列を持ち、各配列の最新3要素はsessionId（非空一意）、completedAt（完了日時）、wrongQuestionIds（誤答・未入力時間切れの一意なquestionId）。空の誤答配列の完了も1セッションで、中断は追加しない。

既存のquestions累積と同じseasonId/historyEpoch/dataVersionで管理する。旧履歴でreviewSessionsがない場合は累積を維持したまま空から開始する。全リセットでは両者を初期化し、設定は維持。questionMigrationsの各from/to版で累積と復習IDを同時に移行し、保存済みdataVersionによって再適用を防ぐ。削除はnullで除外、分割は1子へ、統合は重複IDを一意化。現在の対象モードに存在しないIDは復習候補にしない。

復習部分の形式破損・重複セッションID・不正な移行IDは復習を空にして警告し、読める累積値は残す。履歴全体が読めない場合は保存物を上書きしない。settings:v1のcount/orderは20/reviewへ正規化し、limitMs/incorrectMsは既存の許可値を維持する。履歴schemaVersionは2へ後方互換移行し、旧1の累積と5モードの履歴を保持する。
## 4. シーズン更新

ユーザーがCodexへ更新を指示し、Codexがローカルで公式シーズン・PvPoke反映・名称を調査してPythonスクリプトを実行する。詳細はoperation-guide.md。データ更新専用Workflowとブラウザ管理画面は作らない。data/seasons.jsonのseasonId・公式GBL startsAt・公式URL/checkedAtを使い、未知/未来/過去シーズンを通常更新として拒否する。ユーザーの手動コミット/push後に既存Pages Workflowを手動実行する。

初回公開対象はTwilight Trails。公式GBL開始は2026-09-08T20:00:00Z。次のDaydream Destinationsは2026-12-01T21:00:00Z（日本時間12月2日06:00）。出典はPhase 2レポート記載の公式GBL記事、確認日2026-11-28。登録名は識別子案`twilight-trails-2026`/`daydream-destinations-2026`とし、実装時に上記レジストリへ正式登録する。ゲーム内シーズンの現地10時開始ではなくGBL開始を使う。

各実行で対象シーズンとPvPokeの反映状態を確認した証跡（対象SHA、確認日、公式変更点との照合、差異・判定）を記録する。未確認なら停止。次シーズンの開始を過ぎたら、Twilight Trailsを現行版として新規公開しない。初回リリースが間に合わない場合は実地試験の日程・対象をユーザーへ報告し、無断で差し替えない。

シーズン開始はseason-energyで旧150掲載件・moveset・全技IDを固定し、新シーズンの性能のみ更新する。同季性能訂正はcorrectionで同じ固定範囲を使う。後日の別指示でtargetsを実行し、同一SHAのランキング・性能から上位150掲載件を再選定する。未解決IDは停止し、再取得ランキングで対象をすり替えない。過去シーズンへの復旧は通常更新から分離し、個別指示で既知の正常版を復旧しつつhistoryEpochを巻き戻さない。

新シーズンでは旧マスターを前シーズン用に退避し、historyEpochを増加。同一シーズンでは既存問題の正解値が変わった場合のみhistoryEpochを増加する。名称・取得日時だけの変更では履歴リセットしない。変更技リストは前シーズンを基準に毎回再生成する。正解変更が元に戻った場合も更新ごとに世代を進めることで古い履歴を復活させない。

正解変更の検出は直前正常公開版の既存moveIdごとに行う。グループ数・表示名・代表IDが同じでも1技のenergyGain/energyCostが変われば全履歴をリセットする。ユーザー設定は別保存して維持する。同一シーズン再更新でmoves_previous.jsonを更新しない。

初回版にrankingEntriesがない場合、--original-snapshotの旧SHA・旧記録ハッシュを確認して復元する。候補だけにselection-origin.json原本を保存し、compare/applyでも旧ハッシュと150掲載件を再照合する。この原本は公開しない。性能のみ更新で技ID・分類・選定範囲が変われば停止。targets時の新規対象は名称を解決し、継続する問題IDを移行して履歴を維持する。

## 5. 検証・安全な反映

Phase 5の実装契約：update_data.pyのfetch → candidate → compare → applyを分離する。ローカルのreview.jsonに現行4ファイルのbaseline、対象SHA、前後件数、リセット判定、差分ハッシュを記録する。applyはbaselineとレビュー指紋を再検証し、新規バックアップ・排他ロック・全候補の再検証後にディレクトリを切り替え、通常の例外時は旧ディレクトリへ復元する。詳細はoperation-guide.md。

追加管理項目はrankingEntries（speciesId/movesetの150掲載件）、selectionSource（実採用の元選定取得根拠、sources[0]と完全一致）、seasonEvidence（seasonId/revision/checkedAt/decision/officialUrl/pvpokeUrl/note）、retiredQuestionIds。sources[0]は選定に実使用したランキング、sources[1]は性能。seasonEvidence.revisionは性能SHAと一致する。updateModeはseason-energy/correction/targets。targetsでは両SHA同一、性能固定更新では異なるSHAを条件付き許容する。selectionProof.entriesSha256はencoded(rankingEntries)、moveIdsSha256はencoded(全対象IDの辞書順配列)のSHA-256。encodedはUTF-8・日本語非エスケープ・2空白インデントJSON＋末尾LF。rankingEntriesの150掲載件、各movesetの分類、対象ID集合、recommendedPokemonCountと証明ハッシュを検証する。初回公開済みのschemaVersion=1にはこれらがないが、SHA固定の初回承認記録で検証できる。将来版は初回SHA/件数に固定せず、実際の根拠と汎用契約で検証する。

questionMigrationsは連続した更新ごとの配列。各要素はfromDataVersion、toDataVersion（+1）、mappings。mappingはfromQuestionId/toQuestionIdを持ち、削除先はnull。全旧グループを1回ずつ対応させ、統合先は複数可、分割元を複数先へ複製しない。新IDが廃止IDと衝突したら:v<dataVersion>を付ける。同じhistoryEpochのチェーンを累積保持し、変わる場合はリセットを優先する。

履歴はschemaVersion/seasonId/historyEpoch/dataVersion/questionsを単一localStorageキーへ保存する。questionsのキーはquestionId。各行はquestionType/attempts/correctCount/incorrectCount/timeoutCount/totalResponseTimeMs/lastAnsweredAt。dataVersionを適用済み版として順次移行し、全チェーン適用後に1回保存する。統合時は異なる旧IDの値だけを合算、分割時は選ばれた子だけへ保持し、calcの数値ペアIDは存続するものを維持する。保存不能時は警告、破損・移行欠損時は保存物を上書きせずメモリで続ける。設定は別キーでリセットしない。
- HTTP成功、JSON解析、期待する形式・単位、同一スナップショットを検証。
- 新シーズンは上位150件を確保し、全推奨技を一意に解決。空の推奨構成や分類不能、翻訳欠損、不正値、ID重複、空プールは失敗とする。
- 変更技リストと現行マスターの版・数値の整合性を検証。前シーズンの保存とhistoryEpochの単調増加を検証。
- 件数減少は直前の正常公開版との通常技ID数・ゲージ技ID数を個別比較する。いずれかで`newCount * 5 <= oldCount * 4`（20%以上減少）なら自動反映停止。グループ統合後の問題数はこの判定に使わない。初回は比較対象なしと明示し、150掲載件等の他検証を行う。
- 正常な環境変化と確認できた減少に限り、ユーザーが対象seasonId・取得SHA・前後件数・差分ハッシュを指定して明示承認した再実行を許可する。既定falseのallowCountDecrease等と承認記録を対応させ、差分が変われば再承認とする。包括的な検証無効化にしない。承認があっても翻訳・権利・シーズン・特殊仕様・版等の他検証はすべて必須。
- 同一表示名で正解が異なる未識別技、日本語名対応表の欠損・出典/確認日欠損、想定外形式、シーズン不整合は停止する。sourceとvariant根拠を記録する。
- 一時ディレクトリで生成し、全検証・テスト成功まで公開元を変更しない。検証済み候補をユーザーがレビューして手動で関連ファイルを1コミットにまとめpushし、別途承認された公開手順でPagesへ反映する。Codexはステージング・コミット/pushを自動で行わず、データ更新Workflowも作らない。同時更新・同時デプロイを直列化する。
- 変更なしは正常終了・不要な再公開を避ける。失敗時はエラーと差分をローカルの作業ログへ残す。既存の公開版を維持し、再実行または既知の正常版への復旧ができること。

データ取得の成功はゲームの最新シーズンとの一致を保証しない。運用者がシーズン切替とPvPoke側の反映を確認して起動する。確認できないときは更新を見送る。

## 7. 動的な技カウント契約（Phase 7-1）

正式データにはcomboの配列を追加しない。runtimeのpools.comboへ推奨ペアを生成する。IDは `combo:<encodeURIComponent(fastQuestionId)>|<encodeURIComponent(chargedQuestionId)>`。例 `combo:fast%3APECK|charged%3ASURF`。構成IDを正規形でdecode/encodeできることを確認する。順序・掲載名・時刻に依存しない。同じ構成グループペアを統合するため、タイプ違いWeather Ball等も同名同値の間は1ペアとなる。

更新時のquestionMigrations各stepへ任意comboMappingsを追加する。fromQuestionId/toQuestionId形式で、構成するfast/chargedの移行先が新しい推奨ペアに存在すれば移行、消失ならnull。旧combo全件を一度ずつ対応させる。統合は合算と復習ID一意化、分割は旧成分IDを保持する1子のみで複製しない。mapping作成後に新ペア存在性も確認し、構成技が残るだけの消失ペアを復活させない。

comboMappingsがない旧チェーンでは、成分の既存mappingsから1対1で合成し、現行プールにないものを除く。成分の対応がない旧情報はcomboだけ除外し、従来履歴の移行を破壊しない。過去の中間版でペアが一度消失したかは古いmappingsだけでは判断できないため、このフォールバックは互換用であり、今後はcomboMappingsを保存する。旧版masterでrankingEntriesがなければ空ペア。シーズン/正解変更時は累積・復習の全リセットを優先し、名称/再選定だけは移行する。

countsの従来totalQuestionsは通常/ゲージ/数値割り算の検証用合計として維持し、combo件数はcombos_forで別集計する。現在は基礎258問＋combo213問。213・300・分布は固定SHA版の受入期待値で、将来の一般検証の固定要件ではない。履歴キーはhistory:v1のままschemaVersion=2、combo欠損は旧版として正常に追加する。

## 8. Phase 7-2の設定契約

settings:v1のlimitMsは1500/2000/3000/5000のみ。初期3000。旧10000/15000、その他の型/値は3000へ正規化する。count=20/order=reviewとincorrectMsの従来許可値は維持し、ホームでの保存では既存値を展開してlimitMsだけ変更する。正式データの版、historyEpoch、履歴schemaVersion=2、問題ID、履歴キーと累積/復習の内容に変更はない。

ユーザーの追加指示により1秒を1.5秒へ置換。保存済みの数値limitMs=1000は1500へ移行し、他設定・学習履歴は維持する。文字列等の不正値は引き続き3000へ正規化する。
