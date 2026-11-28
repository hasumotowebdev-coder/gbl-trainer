# Phase 4 本番データ生成・GitHub Pages公開準備報告

> 最新状況：ユーザーよりPagesデプロイ完了・実利用確認の報告を受領。その後の期限自動採点改善をローカルで実装・検証した。最新結果は末尾「実機確認に伴う期限自動採点改善」を参照。本文の未デプロイ・旧テスト件数は各作業時点の記録。今回の改善版の再公開・実機確認とPhase 5開始は行っていない。

実施日：2026-11-28。**実装・ローカル検証・公開準備は完了。Phase 4全体は未完了**。実デプロイと公開先でのスマホ・PC確認が残る。ステージング、コミット、push、Workflow実行、デプロイ、GitHub管理設定変更、Phase 5実装は行っていない。

## 作業前確認

GitルートはD:/gbl-trainer、main、originはhttps://github.com/hasumotowebdev-coder/gbl-trainer.git。開始時の作業ツリーとステージは空。HEADはeb75b31（ユーザーによるPhase 3反映後）。AGENTS.mdと4設計書、既存実装・調査記録を確認した。古いGitでbranch --show-currentが使えなかったためsymbolic-ref --short HEADでmainを確認。リモート変更・認証・ソフト導入はしていない。

## 本番生成結果

基準SHA：`797820327642f49deb8e9706492090ccac680bc7`。対象は黄昏の旅路（Twilight Trails）。PvPokeの同一SHAの通常スーパーリーグ総合ランキングと技性能の生バイトハッシュを検証した。移動するmaster先端や次シーズン調整を取得・混入していない。

score降順・同点元配列順で150掲載件を選び、シャドウ/フォルムは掲載単位を維持し、movesetだけから技IDを抽出した。通常技はenergyGain、ゲージ技はenergyを採用。独立名称表で全144 IDを解決し、特殊版を除外・通常版へ統合していない。旧Phase 2翻訳JSON経路は使用していない。

| 項目 | 結果 |
|---|---:|
| 選定ランキング掲載件 | 150 |
| 通常技ID | 41 |
| ゲージ技ID | 103 |
| 全技ID | 144 |
| 通常技問題 | 41 |
| ゲージ技問題 | 100 |
| 割り算問題 | 117 |
| 全問題 | 258 |

期待件数は今回の固定SHAに対する検査値であり、将来の更新要件ではない。ウェザーボール4技IDは同名・消費35の1問。通常サイコカッターは補足なしで9、特殊版だけ「サイコカッター（ギルガルド）」で6。全技IDをmemberMoveIdsと技マスターへ保持する。

正式seasonIdはtwilight-trails-2026、dataVersion=1、historyEpoch=1。previous=null、changes=[]、questionMigrations=[]。updatedAt/generatedAtは2026-11-28T13:38:39.175585Z（日本時間22:38:39）、PvPoke原本のretrievedAtは2026-11-28T08:44:21.830657+00:00（日本時間17:44:21）。PvPokeコミット日時は2026-11-24T16:02:44Z。名称は日単位のcheckedAt=2026-11-28で記録し、架空の取得時刻を設定しない。

生成ロジックはscripts/production_data.pyへ分離した。初回固有の承認・期待値と、再利用できる抽出・名称結合・初期グループ生成を分けている。今後の更新差分・安定ID移行・履歴世代決定は未実装でPhase 5対象。生成は新しい候補ディレクトリに対し、全検証後に一組で出力する。既存出力は上書き不可。実際の初回配置は検証済み4ファイルだけをapp/dataへコピーした。

## アプリ切替と公開準備

loadDataは正式データのみを読み、release.jsonに記録した3 JSONのSHA-256・シーズン・版を照合する。読み込み失敗や破損・混在時は全モードの開始を停止し、デモに戻らない。ホームでシーズン・データ版・更新日時・取得日を表示し、出典/採用SHA/許諾文をcredits.htmlから確認できる。既存のクイズ設定・採点・入力操作・テンキー配置は維持した。

人工フィクスチャをapp/data/demo-moves.jsonからtests/fixtures/phase3-demo-moves.jsonへ移動し、既存テストを維持した。本番時に人工データ表示は出さない。JSONのハッシュ検証が改行変換で壊れないよう.gitattributesで*.jsonをLF固定にした。

GitHub公式Actionsの手動デプロイWorkflowを作成した。workflow_dispatchのみ、mainと指定リポジトリのみでbuildを実行する。buildにcontents:read、deployにpages:write/id-token:writeを指定し、保存用Git認証情報を残さない。Python 3.12を使用し、Python/JS検証・14ファイルの許可リスト検査・秘密情報パターン検査を通過したapp/だけをPages artifactにする。configure-pagesはenablement=falseで、既存Pages設定の不足を自動変更しない。

公開時には全JS importとCSS参照へ同じ内容ハッシュクエリを付ける。JSONはno-storeとreleaseハッシュで照合する。Workflowは自動コミット・データ取得・更新・PR実行を含まない。同時デプロイは直列化し、実行中を自動取消ししない。検証失敗時はdeployを開始しない。GitHub上での正常公開・失敗時旧版維持の実証はまだ行っていない。

## テスト結果

| 試験 | 結果・確認方法 |
|---|---|
| Python unittest全体 | 22/22成功。既存Phase 2・配信分離・本番生成/検証・不正値・次季誤指定・出力保護・成果物・キャッシュ参照・期間境界を含む |
| JavaScriptロジック | 17/17成功。既存人工11＋正式6。Node REPLで同一テストモジュールを実行 |
| ブラウザ回帰/UI | ユーザーから24/24成功・0失敗の結果を受領。ブラウザ名は未申告 |
| 正式データ4モード | ロジックとブラウザ試験で各20問生成・正解・結果まで成功 |
| 読込エラー | 欠損・破損・版不一致拒否、UI全開始ボタン無効、デモへ戻らないことを検証 |
| 画面サイズ | ブラウザの360×640/390×844/1280×800 iframe試験、キー44px・位置不変・スクロール抑制。実機試験とは区別 |
| Pages相当サブパス | /gbl-trainer/から本番読込・CSS・出題成功。HTTPでもHTML/JS/JSON/creditsが200、researchと.gitは404 |
| 原本・独立名称表・正式JSON | ハッシュ・150掲載件・ID/名称/正整数/分類/問題グループを検証。再生成も件数・内容一致、再出力時の既存正常ファイル保持を検証 |
| 公開成果物 | 14ファイルを許可リスト検査。余分なファイル・リンク拒否、クエリ版付けの再実行結果一致 |
| Git | diff --check成功。ステージは空。JSONをLF固定。Git候補53ファイルの秘密情報・不要なユーザー環境パスのパターン一致0件と変更内容確認 |

未実行：GitHub Actionsランナー上でのWorkflow、実際のPagesデプロイ、公開URLでの端末確認、実機スマホSafari、ブラウザ別のPC実操作。Node CLIがこの環境にないためローカルのphase4.node.mjs直接実行は未実施。同じ17試験のモジュールはNode REPLとブラウザで成功したが、ActionsのNodeコマンド自体は初回実行時の確認が必要。fresh checkoutではGit除外原本に依存する4試験を理由付きスキップする設計。

## 名称表・出典・許諾

144/144件の個別確認を再利用し、根拠のない再調査・独自翻訳は行っていない。data/move-names-ja.approved.jsonに個別URL・確認日・用途方針・特殊版根拠を保持した。旧ローカル調査原本はGit除外を維持する。PvPokeのMIT著作権表示・許諾文全文はTHIRD_PARTY_NOTICES.mdおよび配信するlicenses/pvpoke-MIT.txtへ保持した。

個人・非商用の限定用途を記録したが、出典リンクや短い名称の独立対応表であることをもって包括的再配布許諾取得済みとは断定しない。詳細はphase4-data-policy.md。ユーザーの用途意図と、Publicリポジトリ/Pagesでは第三者が閲覧できる実際の配布範囲については公開前の確認が残る。

## 変更ファイルとGit追加予定

以下はレビュー後の手動コミット候補一覧であり、**ステージングしていない**。

変更：

- .gitattributes、AGENTS.md、README.md
- app/css/style.css、app/index.html、app/js/app.js、app/js/data.js
- data/.gitignore
- docs/requirements.md、docs/design.md、docs/data-specification.md、docs/implementation-plan.md、docs/phase3-data-readiness.md
- scripts/serve_local.py
- tests/phase3.html、tests/phase3.test.js、tests/test_preview.py

新規：

- .github/workflows/deploy.yml、THIRD_PARTY_NOTICES.md
- app/credits.html、app/licenses/pvpoke-MIT.txt
- app/data/moves.json、app/data/moves_previous.json、app/data/changed_moves.json、app/data/release.json
- data/initial-release.json、data/move-names-ja.approved.json、data/seasons.json
- docs/phase4-data-policy.md、docs/pages-guide.md、docs/phase4-report.md
- scripts/production_data.py、scripts/pages.py
- tests/fixtures/phase3-demo-moves.json、tests/phase4.logic.mjs、tests/phase4.node.mjs、tests/test_production.py

削除/移動元：app/data/demo-moves.json（内容はtests/fixturesへ維持）。

Git除外を継続：research/全体（原本・旧外部翻訳JSON・旧候補・今回の候補を含む）、data/move_names_ja.json、docs/development-environment.md、Pythonキャッシュ、内側旧チェックアウト、エディター設定、.env類、秘密鍵・認証情報、.aws/.codex/.agents等のローカル設定。パターン検査は完全な秘密検出の保証ではなく、ユーザーのpush前レビューも必要。

## Pages公開成果物

```text
index.html
credits.html
css/style.css
js/main.js
js/app.js
js/auth.js
js/data.js
js/quiz.js
js/timer.js
data/moves.json
data/moves_previous.json
data/changed_moves.json
data/release.json
licenses/pvpoke-MIT.txt
```

生成用data/・tests/・docs/・research/・GitメタデータはPages artifactに含まれない。これらがPublicリポジトリにコミットされた場合のGitHub上での閲覧可能性は、Pages成果物の除外とは別問題。

## 残課題・次の操作

1. 個人利用の意図と第三者閲覧可能な配布範囲を確認し、ユーザーが今回の差分・正式JSON・名称表をレビューする。
2. ユーザーが手動でコミット・pushする。今回は未ステージ。
3. ユーザーがPagesのSourceをGitHub Actionsにし、github-pages環境をmainに限定する。権限設定・具体的操作はpages-guide.mdを参照。
4. 別途公開承認後にユーザーがWorkflowを手動実行し、ログ・公開URL・実機スマホSafari/PCを確認する。

対象シーズンの期限は2026-12-01T21:00:00Z（日本時間12月2日06:00）未満。初回公開が遅れた場合はWorkflowの期間検証で停止する。日程・対象を報告して方針を決め、勝手にDaydream Destinationsを反映しない。

ローカル起動はpages-guide.mdの手順に従う。今回確認用の一時サーバーは作業終了時に停止するため、必要なら同手順で再起動する。Phase 4完全完了とPhase 5開始の判断は、実公開とスマホ・PC確認後の別途レビューに残す。

## 初回デプロイ失敗の修正（2026-11-28）

対象コミットは869f556ed63ef19f58ab222b28b6f1bd5f526c91。[実行46152198377](https://github.com/hasumotowebdev-coder/gbl-trainer/actions/runs/46152198377)について、ユーザー提供のログでは本番検証成功、Python18成功/4想定スキップの後、JavaScriptテスト起動が`node: bad option: --experimental-default-type=module`で終了し、artifact検査以降とdeployはスキップされた。この実行ログは今回こちらから独立取得していない。以前の本文にある「Workflow未実行」は当初の作業時点の記録であり、ユーザーによる今回の実行と区別する。

開始時の作業ツリー・ステージは空、HEADは上記対象コミット。原因はテスト用Node.jsの版を指定せず、ランナーのnodeに実験的オプションを渡していたこと。エラーから版番号そのものは断定しない。Actions自身を動かすNodeと、runコマンドから呼ぶnodeの版は同一とは限らないため、テスト用環境を明示する。

変更は次の6ファイルだけで、app/、技マスター、出題仕様、テスト内容、公開成果物14ファイルは変更しない。

- .github/workflows/deploy.yml：公式actions/setup-node@v6、node-version: '24'、package-manager-cache: falseを追加。node --versionをログへ出力し、JavaScript試験コマンドを`node tests/phase4.node.mjs`へ変更。
- package.json：ルートへprivate=trueとtype=moduleだけを追加。.mjsのテスト入口と、そこからimportするapp/js/*.jsをES Modulesとして解釈する。依存パッケージ、scripts、npmインストール、lockfileは追加しない。app/外なのでPagesには配信しない。
- README.md、docs/pages-guide.md：新コマンド、Node.js 24系、修正後コミットからの新規手動実行を記載。
- docs/design.md：ブラウザアプリの実行環境とCIのNode.js環境を区別し、ES Modules設定を追記。
- docs/phase4-report.md：本節。

採用根拠：[setup-node@v6公式README](https://github.com/actions/setup-node/tree/v6)はNodeの明示指定と24系の使用例、不要なパッケージキャッシュの無効化を案内している。[Node.js公式Packages仕様](https://nodejs.org/api/packages.html#type)に従い、.mjsはES Modules、最も近い親package.jsonにtype: moduleがある.jsもES Modulesとして扱う。24系の具体的なパッチ版は実行時に解決されるため、再実行のnode --versionログを実際の使用版として記録する。

修正後のローカル検証：

| 検証 | 結果 |
|---|---|
| Python全試験 | 22/22成功（原本のあるローカル環境）。fresh checkoutでは18成功/4想定スキップ |
| 本番データ検証・期間検証 | 成功、144技ID・258問 |
| JavaScriptテスト入口 | Node REPLでtests/phase4.node.mjs自体をimportし、既存人工11＋正式6の全17項目成功。実験的オプションは使用していない |
| Node.js 24 CLIでの同一コマンド | 未実行。PATHおよび確認した標準インストール先にNode CLIがなく、追加インストールはしていない。REPLでの成功をNode 24 CLI/Actions実行成功とは扱わない |
| 公開成果物 | scripts/pages.pyの14ファイル検査成功。app/の差分なし |
| Git差分 | diff --check成功。ステージは空 |

再デプロイ手順：ユーザーが6ファイルをレビューし、手動コミット・push後、ActionsのDeploy reviewed app to Pagesからmainを選びRun workflowで新規実行する。旧実行のRe-run jobsは旧コミットを再実行するため、修正反映の確認には使わない。[GitHub公式の再実行仕様](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs)参照。Node版表示、JS17試験、成果物検査、アップロード、deployの成功後、公開URLでスマホ/PCを確認する。

ステージング、コミット、push、Workflow実行、デプロイ、GitHub設定変更は今回も未実施。Phase 5には着手していない。次季開始の期間検証は維持し、Phase 4全体は実デプロイと公開先のスマホ/PC確認まで未完了。

## 実機確認に伴う期限自動採点改善（2026-11-28）

ユーザーは初回デプロイ成功・実利用確認済みと報告した。入力が完了していても回答操作が間に合わない問題への明示的な仕様変更として、通常技・ゲージ技・割り算・総合すべてに期限自動採点を実装した。作業開始時のツリー・ステージは空、HEADは0f189c2。実デプロイ結果や端末情報を今回独立取得したという意味ではない。

### 変更後の動作

| 操作・状態 | 採点・集計 | 回答時間 | 表示時間（初期値） |
|---|---|---|---|
| 期限内の回答ボタン/Enter | 入力数値の一致で通常の正解/不正解 | 実回答時間 | 正解0.5秒・誤答3秒 |
| 期限到達、入力済み数値が一致 | 通常の正解 | 制限時間 | 0.5秒 |
| 期限到達、入力済み数値が不一致 | 通常の不正解 | 制限時間 | 3秒 |
| 期限到達、未入力 | 時間切れによる不正解 | 制限時間 | 3秒 |

先頭0は整数として扱い、009と9は同じ正解。0の入力は未入力ではなく通常の誤答。正解値を入力しただけでは採点せず、手動回答または期限到達まで待つ。表示設定・その他のUI・問題選定は維持した。

QuizSessionは期限前に受理した入力文字列を保持する。setInput/submit/tickが共通の採点処理へ入り、状態を先にFEEDBACKへ変更して1回だけ確定する。期限以降の追加・削除・クリアは受け付けず、遅い回答引数も採点対象にしない。app.jsでは入力操作のperformance.nowを1回だけ取得し、期限判定と編集受理で共用する。

非表示中・復帰時も保持入力を同じ規則で採点する。タイマーが遅延しても自動採点の回答時間は制限時間に固定し、表示時間は処理時刻から確保する。非表示中の次問遷移は止め、次問を表示してから新しい期限を設定する。未表示問題の連続消化はしない。

自動正解はcorrect、自動誤答はincorrect、未入力だけtimeout。結果の不正解数は通常誤答＋未入力時間切れ、正答率の分母・平均時間は全確定回答を含む。Phase 5の将来の履歴保存でも同じoutcome/responseTimeMsを使用し、correctCount/incorrectCount/timeoutCountを排他的に1回だけ加算する設計へ更新した。履歴保存機能そのものは実装していない。

### 変更ファイル（11ファイル、未ステージ）

- app/js/quiz.js：期限内入力の保持、共通採点、自動採点時間、次問入力リセット。
- app/js/app.js：入力受理との連携、1操作1時刻での期限確認。
- tests/phase3.logic.mjs：旧期限テストの期待仕様を更新し、自動正誤・未入力・先頭0・期限境界・編集拒否・競合・復帰・集計・全モードの6試験を追加。
- tests/phase3.test.js：全4モード完走、期限後編集/連打拒否、非表示/復帰のUI3試験を追加。
- AGENTS.md、docs/requirements.md、docs/design.md、docs/implementation-plan.md：現行仕様とPhase 5への集計契約を反映。
- README.md、docs/pages-guide.md：改善動作・現在の試験件数を反映。
- docs/phase4-report.md：本節。

技データ、シーズン、dataVersion/historyEpoch、HTML/CSS、Workflow、公開成果物14ファイルの構成は変更していない。app/data/・生成用data/・app/index.html・app/css/・.github/に差分がないことを確認した。

### 検証結果

| 検証 | 結果 |
|---|---|
| JavaScriptロジック全体 | 23/23成功。既存人工11＋新規6＋正式6をNode REPLでテスト入口から実行 |
| ブラウザ回帰/UI | ユーザーから33/33成功・0失敗の詳細結果を受領。既存24項目を維持・必要な旧期待値を更新し、ロジック6＋UI3を追加 |
| Python回帰 | 22/22成功 |
| 正式データ | 144技ID・258問の検証成功。取得・生成・値の変更なし |
| 公開成果物 | 既存14ファイルの検査成功。構成維持 |
| Git | diff --check成功、ステージ空。コミット・push・デプロイなし |

ブラウザ名は未申告。非表示試験はdocument.hiddenとvisibilitychangeを使ったシミュレーションであり、改善版の実際のタブ切替・スマホ実機・公開先動作を独立確認したものではない。Node CLIでの再実行・GitHub Actions実行も今回は未実施。ユーザーの33成功報告には、期限直前の入力、期限後の数字/Backspace/Delete/C/Enter/クリック拒否、20問自動正解の100%・平均3.00秒、誤答3秒、未入力時間切れ、背景復帰、既存ログイン・配置・サブパス試験を含む。

### ローカル確認

Python 3で次を実行する。既定pythonがPython 2の場合は、既存のPython 3実行ファイルのフルパスを指定する。追加導入・依存パッケージは不要。

```powershell
Set-Location D:/gbl-trainer
python scripts/serve_local.py --tests --base-path /gbl-trainer
```

アプリはhttp://127.0.0.1:8000/gbl-trainer/、簡易パスワードPIKACHU。試験はhttp://127.0.0.1:8000/__tests__/phase3.html（33項目）。各モードで正解を入力して回答せず待つ、誤答で待つ、未入力で待つ、期限内にEnterを押す、の順に確認できる。今回の確認用8004サーバーは作業終了時に停止する。

今回の改善はローカル実装・回帰検証まで完了。ユーザーによる差分レビュー、手動コミット/push、別途の再デプロイ・実機確認は残る。ステージング、コミット、push、Workflow実行、デプロイ、GitHub設定変更は行わず、Phase 5には着手していない。
