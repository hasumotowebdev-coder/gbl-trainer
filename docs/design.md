# GBL Trainer 基本設計書

版：1.9 / 2026-12-05（Phase 7-2：ホームの制限時間設定）

## 1. 構成
静的SPA（HTML/CSS/JavaScript ES modules）、Python標準ライブラリ中心の更新処理、Codexによるローカル更新とGitHub Actionsによるユーザーの手動デプロイ。アプリの配信・実行にReact、Node.jsサーバー、DB、Service Workerは不要。CIのJavaScriptテストにはsetup-node@v6で指定したNode.js 24系を使い、実際の版をログへ出力する。ルートの最小package.jsonのtype: moduleで.jsをES Modulesとして解釈し、実験的オプションを使用しない。npm依存・インストール・ビルド処理は追加しない。package.jsonはapp/の外に置き、Pages成果物へ含めない。開発用のテストツール追加は必要性を報告して承認を得る。

```mermaid
flowchart TD
  P[PvPoke・個別確認済み日本語名対応表] --> U[Codex・ローカルPython]
  U --> V[生成・検証・テスト]
  V --> R[GitHubリポジトリ]
  R --> D[Pagesデプロイ]
  D --> B[スマホ・PCブラウザ]
  B --> L[localStorage：履歴・設定]
  B --> S[sessionStorage：簡易ログイン]
  C[Codex・ローカルPC] --> R
```

## 2. 画面
| ID | 画面 | 内容 |
|---|---|---|
| S-01 | ログイン | アプリ名、マスク付きパスワード、ログイン、エラー表示 |
| S-02 | ホーム | 通常技、ゲージ技、割り算、技カウント、総合、変更技の6モード。苦手問題は未実装。設定・ログアウト・シーズン・データ更新日・出典 |
| S-03 | クイズ | モード、進捗、残り秒数とバー、問題、入力値、正誤表示、テンキー、回答、終了 |
| S-04 | 結果 | 正解数/回答数、正答率、平均回答時間、時間切れ数、間違えた問題の復習、再挑戦、ホーム |
| S-05 | 設定 | 制限時間はホームで即時保存。不正解表示時間のUIは未実装。出題数・出題順選択なし |

```text
┌────────────────────────┐
│ 通常技クイズ      3/20  │
│ ━━━━━━━━━━   残り2.1秒 │
│     ようせいのかぜ      │
│     チャージ量は？      │
│                     9  │
│   正誤表示用の固定領域   │
│   7       8       9    │
│   4       5       6    │
│   1       2       3    │
│   C       0       ⌫    │
│         回 答           │
│         終了            │
└────────────────────────┘
```
背景は暗色、通常文字は明色、正解は緑＋文字、不正解・時間切れは赤＋文字。ボタンのタップ領域は44 CSS px以上を目標。狭い端末・文字拡大では操作不能を避けるためスクロールを許容する。入力表示はテキストとしスマホの標準キーボードを開かない（ログイン画面を除く）。PCの数字キー・テンキー・Enter・Backspace・Deleteを対応させる。ログインや設定の入力欄にはクイズ用キーイベントを適用しない。

## 3. 簡易ログイン（F-01）
入力が固定文字列 `PIKACHU` と完全一致した場合だけ画面を解放。認証フラグを `sessionStorage` の `gbl-trainer:auth:v1` に保存し、同一タブのリロードで維持。ログアウト時に削除し進行中クイズを中止する。パスワードは保存・外部送信・画面表示しない。タブの終了をセッション終了とするが、ブラウザの復元・タブ複製によって状態が復元される場合がある。

これは閲覧抑止用UIであってセキュリティ境界ではない。公開リポジトリ・配信JS・JSONの直接閲覧やフラグの改変で回避できる。真の認証が必要になった場合は別途設計する。検索エンジンへの掲載抑止用noindexは任意の補助策（非公開の保証なし）。

## 4. 出題ロジック
- 通常技・ゲージ技は、技マスターから生成したquestionGroups単位で出題・履歴保存する。安定したquestionId、memberMoveIds、表示名、正解を持つ。グループの生成・ID維持・履歴移行はデータ仕様書に従う。技ID数ではなく統合後の各問題を等確率で選ぶ。
- 表示名はnameJa、variantLabelJaが必要な場合だけ`nameJa（variantLabelJa）`。通常PSYCHO_CUTは「サイコカッター」、AEGISLASH_CHARGE_PSYCHO_CUTはラベル「ギルガルド」を付け「サイコカッター（ギルガルド）」。同名で異なる正解を区別する必要がない技には補足しない。Weather Ball各タイプは同値の間は「ウェザーボール」で1問題。特殊版6の採用根拠はPvPoke実装と実戦検証の一致で評価し、現行評価はphase3-data-readiness.mdに記録する。
- 割り算：重複を除いた獲得量集合×消費量集合の直積。ID `calc:<cost>:<gain>`、正解 `Math.ceil(cost / gain)`。表示は「消費量35 / チャージ量9」等。初期エネルギー0。実在の技構成である必要なし。
- 総合：通常技・ゲージ技・割り算・技カウントの各5問枠を決める。総合モードの直近3完了セッションの誤答から枠内で最大5問を重複なし抽出し、各種類の残り枠を全プールから通常出題で補充する。通常/復習の両グループ間の重複は残す。
- 全6モードは20問固定。復習候補をquestionIdで一意にし最大5問抽出、残り15～20問を通常出題とする。復習は対象モードの直近3完了セッションでincorrect/timeoutになった問題のみ。現在の対象プールに存在しないIDは除く。
- 通常出題は全プールを独立にシャッフルし、必要数を重複なしで抽出する。復習候補や選択済み復習問題を除外しない。プール不足時だけ抽出段階で一巡して再使用する。復習も通常出題に選ばれた問題を除外しない。
- 20問を結合後シャッフルし、グループ間の重複を排除せず、可能な限り同一questionIdの連続を避ける。同じ問題の2回の回答は別の学習実績として記録する。累積正答率を使う苦手専用機能は今回実装しない。
- 変更技：前シーズンとの技ID単位の差分（数値変更・新規対象）を現行questionGroupsへ対応させ、questionIdで重複排除する。変更前後の根拠は技IDごとに保持する。同名同値のグループに新規IDが加わった場合も変更技候補とする。割り算は含めない。空なら開始不可・理由表示。回答履歴は通常クイズと同じquestionIdに1回保存する。
- 復習はセッション内の最大5問として実装する。旧「誤答を一巡しセット問数より優先」の例外は廃止し、将来の復習UIも20問固定に従う。

## 5. 状態・タイマー
状態：IDLE → QUESTION → FEEDBACK → QUESTION または RESULT。中止・ログアウトはIDLEへ戻す。セッション開始時にデータ・設定・出題列を固定する。

QUESTION表示完了時に単調増加時計（performance.now）で期限を設定する。初期3秒、設定値1.5/2/3/5秒。表示は期限から逆算し、タイマーのtick回数に依存しない。セッションに期限内に受理した入力文字列を保持する。数字のみ・最大3桁、先頭0は整数として扱う。入力一致だけでは採点しない。期限前の回答ボタン/Enterは即時採点するが、未入力の手動回答は不可。

期限到達時は保持入力を自動採点する。入力済み数値が一致ならcorrect、不一致ならincorrect、未入力だけtimeout。期限以降の編集・削除・クリアは採点前に拒否し、遅いsubmitの引数で保持値を置換しない。UIは1操作でperformance.nowを1回読み、編集前の期限判定と編集受理に同じ時刻を使う。セッション側もsetInput/submitで期限を確認するため、タイマーが遅延しても直前の受理値を確定できる。

手動・自動は共通の採点処理で、状態を先にFEEDBACKへ遷移し二重採点を防ぐ。正解0.5秒、不正解・未入力時間切れは設定2/3/5秒（初期3秒）後に自動遷移する。表示中は入力無効。非表示中も期限は進行し、復帰時に期限超過なら保持入力を同じ規則で1回だけ採点する。フィードバック表示時間は採点処理時刻から確保し、非表示中の次問遷移を止める。次問表示後に新たに計時し、未表示問題を連続消化しない。画面離脱・終了時はタイマーを解除する。Phase 4ではセッション内だけに結果を記録し、累積保存はPhase 5でlocalStorageへ実装。

## 6. 保存・集計
| キー | 用途 |
|---|---|
| gbl-trainer:settings:v1 | count=20、order=reviewへ正規化。制限時間・不正解表示時間は維持 |
| gbl-trainer:history:v1 | schemaVersion、seasonId、historyEpoch、問題別累積値 |

履歴項目：questionId（辞書キー）、questionType、attempts、correctCount、incorrectCount（未入力時間切れ以外）、timeoutCount、totalResponseTimeMs、lastAnsweredAt。attempts = correctCount + incorrectCount + timeoutCount。入力済みの自動正解はcorrectCount、自動誤答はincorrectCount、未入力の自動採点だけtimeoutCountへ1回加算する。手動回答は実経過時間、自動採点は正誤を問わず制限時間をtotalResponseTimeMsへ計上する。正答率は全確定回答を分母に含め、平均は全確定回答の時間合計÷回答数。画面の不正解数は通常誤答と未入力時間切れの合計。未回答で中止した問題は記録しない。Phase 5の累積保存にも適用する。セッション結果は当該セッションの集計、累積履歴は端末内の同一ブラウザ・プロファイル・オリジンに限定。

初回読み込み時にseasonIdまたはhistoryEpochが異なれば履歴を全消去し設定は維持。更新の詳細はデータ仕様書を参照。保存不能・破損時は警告を表示し、可能ならメモリ内で練習を続行する。異なるタブの同時学習による競合は初期版の制約とし、同時利用を推奨しない。

技IDごとの履歴をグループ内へ複製しない。問題統合・分割時も1回答を二重集計しない。historyEpoch変更があれば移行より全履歴リセットを優先する。同一シーズンで技IDの既存正解が変わった場合、統合後の問題数が変わらなくても全履歴をリセットする。名称だけの変更ではリセットせず、旧questionIdからの対応情報で履歴を維持する。

## 7. モジュール・配置

復習用履歴は既存history:v1の任意項目reviewSessionsへ保存する。fast/charged/calc/mixed/changedそれぞれに最大3要素を持ち、要素はsessionId/completedAt/wrongQuestionIds。完了順に追加し、4件目で最古を落とす。wrongQuestionIdsが空の完了も保持する。旧保存データで項目がなければ空として追加し、累積は維持する。

QuizSessionに一意のsessionIdを持たせ、20問を採点してRESULTへ遷移したときに1回だけ完了登録する。最後のフィードバック中の終了は完了登録しない。同じfeedback通知は1回、異なる出題の同じquestionIdは各1回の累積実績として扱う。完了登録は同一セッション参照と直近履歴のsessionIdで重複を拒否する。

累積と復習は同じ履歴キーにまとめて保存し、適用済みdataVersionを共用する。統合/分割/削除の各移行段階でwrongQuestionIdsも対応先へ写し、統合後は一意にする。削除は除外、分割は既存仕様で選んだ1子だけへ継承する。最終的に対象モードの現在プールにないIDを除く。復習部分だけの破損は警告して復習だけを初期化し、累積全体の破損/移行欠損は従来どおり元保存物を保護する。

selectQuestionGroupsが通常/復習を独立抽出し、generateQuestionsが結合・シャッフル・連続重複抑制を行う。表示はホームの「20問固定・ランダム15問＋復習最大5問」に変更し、クイズ中の出題区分表示・レイアウト変更は加えない。
```text
gbl-trainer/
  AGENTS.md
  README.md
  THIRD_PARTY_NOTICES.md
  docs/{requirements,design,data-specification,implementation-plan,operation-guide}.md
  app/index.html
  app/css/style.css
  app/js/{app,auth,quiz,timer,storage,settings,data}.js
  app/data/{moves,moves_previous,changed_moves}.json
  scripts/{update_data,production_data,pages}.py
  data/{move_names_ja,seasons}.json
  tests/
  .github/workflows/deploy.yml
```
`app.js` は画面・状態制御、`quiz.js` は純粋な問題生成・採点、`timer.js` は期限管理、`storage.js` は履歴・リセット、`settings.js` は設定検証、`data.js` は取得・整合性検証、`auth.js` は閲覧抑止。Pagesにはapp/のみ配信する。相対URL使用。公開時のJSONは通常キャッシュに留意し、起動時再検証・必要に応じてcache bustingを行う。複数ファイルの版不一致時は出題せず再取得を案内する。

data/は生成用入力でPages配信外。日本語名の出典・確認日と利用条件はここで管理し、公開可能なもののみGitへ追加する。research/の取得物・旧候補はローカル検証専用。app/へ検証候補を直接コピーしない。技マスターとquestionGroups・変更技・履歴移行情報は同じdataVersionで検証する。

## 8. 段階実装と公開

Phase 3は基本クイズ・簡易認証、初期値と最低限のタイマー・結果まで。Phase 4でTwilight Trails版のPages公開、Phase 5で履歴・設定維持・変更技・更新・再デプロイを揃え、Phase 6でDaydream Destinationsへの実更新を確認する。苦手問題・誤答復習・選択設定など残りはPhase 7。画面一覧は完成版の構成であり、各段階の実装範囲は実装計画書に従う。

人工データ・検証データでのローカル動作は認める。本番公開条件を満たさない間はPhase 4の公開を保留する。認証UIがあっても公開条件を緩和しない。公開・push・外部設定変更は個別指示後のみ行う。

Phase 4でloadDataを正式マスター専用へ切り替えた。release.jsonをno-storeで取得し、moves.json・moves_previous.json・changed_moves.jsonのSHA-256と版・シーズンを検証してから出題する。検証失敗時は開始不可とし、人工データへ戻さない。シーズン・更新日時・取得日をホームで表示し、出典・採用SHA・許諾文をcredits.htmlから確認できる。人工フィクスチャはtests/fixturesへ移し、アプリの配信対象から外す。

生成はscripts/production_data.py、配信物検査とアセット版付けはscripts/pages.pyに分離する。生成は固定SHA原本のハッシュと独立名称表を検証し、既存出力を上書きしない新規候補ディレクトリへ全ファイルを出力する。全検証後にアプリへ配置する。初回previousはnull、changesとquestionMigrationsは空。Phase 5ではupdate_data.pyで差分・安定ID/移行・シーズン更新を実装。現在の正式データを変えず隔離試験する。

デプロイ前にapp/の許可リストを検査し、HTML・全JSの相対import・CSS参照へ同一の内容ハッシュクエリを付与する。新しいHTMLから古いモジュールグラフを参照するキャッシュ混在を避ける。JSONはno-store・releaseハッシュ・版の一致で保護し、配信途中の混在は出題停止と再読み込み案内で扱う。Service Workerは使用しない。

技性能はPvPokeを基準とし、公式変更・更新履歴・実戦検証で評価する。特殊技について公式数値や独立実測がないことだけで未完了としない。公開判断には採用SHAと既知の矛盾の有無・確認範囲を記録する。コミット・pushはユーザーの手動運用とし、エージェントや更新Workflowによる自動コミットを前提にしない。

## 9. 2段階更新の処理境界

update_data.pyのcandidateは--modeを必須とし、season-energy（新季・旧対象維持）、correction（同季・旧対象維持）、targets（対象再選定）を区別する。性能のみでは新ランキングを選定せず、旧rankingEntriesから変換用の順位を復元する。旧版に記録がなければ旧SHAの原本とハッシュを照合する。targetsは同一SHAのランキング・性能から選ぶ。現在のPhase 6指示ではtargetsを実行しない。

sources[0]は実際に採用したランキング原本、sources[1]は性能原本。selectionSourceはsources[0]と一致する。updateMode・rankingEntries・selectionProof（掲載件と対象IDの内容ハッシュ）を保存する。SHA混在はseason-energy/correctionだけ許可し、候補比較で旧選定・ID集合・出典を照合する。ブラウザも公開JSONの選定契約・ハッシュを確認する。

新季は前季masterを保持しdataVersion/historyEpochを増加。同季targetsはpreviousを保持し、既存IDの正解値変更時だけhistoryEpochを増加。それ以外はquestionMigrationsで累積と復習を引き継ぐ。設定のキーは変更・削除しない。前季比較の変更技と直前版比較の履歴リセットを分離する。候補・比較・バックアップ・指紋・排他反映と旧版保護は従来どおり。手動Pages Workflowと17ファイル配信を維持する。

## 10. 補完判断
未指定の細部として、タイムアウトの集計方法、空プールの扱い、誤答復習の問数、バックグラウンド時の挙動、入力上限、保存異常の扱いを本書で補完した。仕様変更が必要なら実装前に報告する。

## 11. 技カウントの実装設計

prepareData内のbuildComboQuestionsはrankingEntriesを走査し、moveset先頭のfastグループと2番目以降のchargedグループを結合する。組み合わせIDで一意化し、掲載数で確率を重み付けしない。questionType=combo、fastNameJa/chargedNameJa、energyGain/energyCost、構成グループIDとanswerを持つ。questionGroups自体や正式JSONは書き換えない。既存questionGroupsの表示名・識別と安定IDを用いる。

comboの単独と総合は同一IDの累積履歴を共有するが、reviewSessionsは別モード。総合は各5問の枠内で復習を最大5問抽出し、通常と独立抽出する。旧版・人工データでrankingEntriesが未定義の場合はcomboを空・開始不可とし、既存3種類の総合を維持する。rankingEntriesが存在するのに不正なら開始停止。現行正式版は必ず4種類各5問。

UIはゲージ技/通常技ラベルと2つの名前を表示する。combo専用と4種総合では問題・フィードバック領域を固定し、誤答時の式でテンキーが動かないようにする。correctは既存時間、不正解/時間切れは正解回数と式。comboCalculationは元整数のceil済みanswerを表示し、小数は最大3桁、厳密にその桁で表せない値に約を付ける。他モードへラベルや式を残さない。

履歴のschemaVersionを2に進め、1と2を読み込んで既存累積・5モードを保持する。データのhistoryEpoch/dataVersionは変更しない。将来のschemaVersionを見た新コードは保存を止める。schemaVersion=1だけを認識する旧コードは新版保存物を開き直すと保存停止するが、既に読み込み済みの旧タブのpersistは形式を検査しないため完全な上書き防止はできない。公開時は旧タブを全終了し、再読み込み後に学習する。

## 12. ホームの制限時間設定（Phase 7-2）

fieldset/legendと同名のradio入力4つを使用し、CSS Gridで横4列に配置する。各選択肢は44px以上、チェック印・背景・枠線・キーボードフォーカスで識別する。ホーム以外と未ログイン/データ未読込中は無効にする。change処理もhome/loggedIn/dataを確認し、非表示UIへの人工イベントでセッション設定を変えない。

refreshSettingsは選択状態とsession-settingsを現在値から描画する。設定変更はsettings.save({...settings.value, limitMs})で保存し、他設定を引き継ぐ。警告は既存refreshStorageに集約する。既存startが設定のコピーをQuizSessionへ渡す構造を維持し、タイマー/採点/保存/問題生成の処理を変更しない。再挑戦は同じstartを使用する。localStorageへ保存できないときもメモリの選択値を使用し、再読み込み時の復元は保存成功時に保証する。
