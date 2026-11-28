# Phase 3 本番データ準備の調査状況

> 現在の判定（Phase 4、2026-11-28）：以下はPhase 3調査時の経緯。ユーザーは144件の名称、特殊技性能、固定SHAの整合を承認し、個人・非商用用途方針で本番生成を指示した。正式生成・切替・ローカル試験はphase4-report.md、利用方針と残存不確実性はphase4-data-policy.mdを参照。過去の「未実装」「利用方針未承認」は当時の判定であり、現状とは区別する。実デプロイ・公開先での実機確認は未実施。

確認日：2026-11-28（日本時間）。Phase 3の実装と追加レビューに伴う調査。本番更新・公開は行っていない。**現行の採用評価・残作業は末尾の「追加レビュー（現行判定）」を優先する。**

## 初回調査の記録（追加調査前）

以下は初回の99件確認時点の記録。追加調査後は名称144/144件、性能・シーズンの合理的な技術採用評価は達成し、正式本番データの生成・公開承認・アプリ切替は未実施である。

Phase 2の固定PvPoke SHA `797820327642f49deb8e9706492090ccac680bc7`の対象144技IDについて、公式の日英記事を個別対照し、99件（通常技31件・ゲージ技68件）の名称対応を確認した。残り45件は未確認IDとして残し、推測翻訳はしていない。99件のうち1件はPvPoke独自IDのギルガルド特殊版で、基礎名称の公式確認と特殊IDの根拠を分けて記録した。

独立対応表は`data/move_names_ja.json`。全体に`publicationReady: false`、各技に出典URL・確認日・確認内容・名称確認状態・利用条件レビュー状態を持つ。未確認45件は`unresolvedMoves`に技ID・英語名・追加調査理由を保持する。表に技性能は転記していない。Phase 2の対象ID・英語名を調査一覧として使ったが、外部翻訳JSONの日本語値を対応表へ流用していない。

利用・再配布条件の整理が未完了のため、独立表は`data/.gitignore`でGit管理から除外した。app/内にも置いていない。調査用の再構築メモと部分照合結果は`research/phase3/`に隔離され、ルートのresearch除外ルールが適用される。既存正常データの上書き、コミット、ステージング、push、デプロイは行っていない。

## 日本語名の確認方法

日本語記事に実際に掲載された短い技名を確認し、同じ公式英語記事の同一項目または同一ポケモンの習得技記述で英語名を対照した。その英語名をPvPokeのmoveId/nameEnへ対応させた。本文・画像・翻訳JSONは対応表に転載していない。過去記事は名称の根拠として使用し、その当時の性能を現行値として利用していない。

主な対照資料（すべて確認日2026-11-28）：

| 資料 | 日英URL | 確認の範囲 |
|---|---|---|
| Memories in Motion | [日本語](https://pokemongo.com/ja/news/go-battle-league-memories-in-motion) / [英語](https://pokemongo.com/news/go-battle-league-memories-in-motion) | わざ変更・習得変更の同一項目 |
| Delightful Days | [日本語](https://pokemongo.com/ja/news/go-battle-league-delightful-days) / [英語](https://pokemongo.com/news/go-battle-league-delightful-days) | 技名見出し・対象ポケモンの習得技 |
| Tales of Transformation | [日本語](https://pokemongo.com/ja/news/go-battle-league-tales-of-transformation) / [英語](https://pokemongo.com/news/go-battle-league-tales-of-transformation) | 技名見出し・習得技。Weather Ballは各型の共通名称として保持 |
| Max Out | [日本語](https://pokemongo.com/ja/news/go-battle-league-max-out) / [英語](https://pokemongo.com/news/go-battle-league-max-out) | 技変更の同一項目 |
| December 2025 Community Day | [日本語](https://pokemongo.com/ja/news/community-day-december-2025) / [英語](https://pokemongo.com/news/community-day-december-2025) | 同一進化先の特別なわざ |
| December 2019 Combat Rebalance | [日本語](https://pokemongo.com/ja/news/combatrebalance-dec2019) / [英語](https://pokemongo.com/news/combatrebalance-dec2019) | 既存技変更と同一ポケモンの習得技 |
| December 2022 Community Day | [日本語](https://pokemongo.com/ja/news/community-day-december-2022) / [英語](https://pokemongo.com/news/community-day-december-2022) | 同一進化先の特別なわざ |
| Precious Paths | [日本語](https://pokemongo.com/ja/news/go-battle-league-precious-paths) / [英語](https://pokemongo.com/news/go-battle-league-precious-paths) | 技変更と習得変更の同一項目 |
| Forever Forward | [日本語](https://pokemongo.com/ja/news/go-battle-league-forever-forward) / [英語](https://pokemongo.com/news/go-battle-league-forever-forward) | 技変更と習得変更の同一項目 |
| World of Wonders | [日本語](https://pokemongo.com/ja/news/go-battle-league-world-of-wonders) / [英語](https://pokemongo.com/news/go-battle-league-world-of-wonders) | 新しい通常技の同一項目 |

Web検索により表記の一致を確認することと、表の公開利用条件を確認することは別工程である。各レコードのusageReviewはpendingのまま。本番生成時にこの表を完成済みと扱ってはならない。次回は既存99件の記録を再利用し、未登録45件と新規対象IDから追加調査する。

未確認ID（名称を推測で登録していない）：

```text
AQUA_JET, AURA_WHEEL_ELECTRIC, BITE, BRAVE_BIRD, BRINE,
BUBBLE, BULLDOZE, DARK_PULSE, DISCHARGE, DRUM_BEATING,
DYNAMIC_PUNCH, FIRE_PUNCH, FLAME_CHARGE, FOCUS_BLAST,
GIGATON_HAMMER, GRASS_KNOT, HIGH_HORSEPOWER, ICE_BEAM,
ICE_PUNCH, ICE_SHARD, INFESTATION, IRON_HEAD, LUNGE,
MEGAHORN, MIRROR_COAT, MOONBLAST, OUTRAGE, POISON_JAB,
RAGE_FIST, ROCK_THROW, SACRED_SWORD, SCRATCH, SKULL_BASH,
SLUDGE_BOMB, SLUDGE_WAVE, SOLAR_BEAM, SPARKLING_ARIA,
STONE_EDGE, TAKE_DOWN, THUNDERBOLT, THUNDER_FANG,
UPPER_HAND, WATER_SHURIKEN, WILD_CHARGE, X_SCISSOR
```

## 利用・再配布条件

PvPokeリポジトリのMIT表記と、外部翻訳JSON側で条件が未確認だった点はPhase 2レポートのとおり。今回は外部翻訳JSONを本番入力とせず、公式に公表された技名の個別対照へ切り替えた。

公式サイトのフッターから[利用規約](https://explore.scopely.com/terms)を確認した（2026-11-28）。第5節はコンテンツの利用範囲と権利帰属、第6節は利用方法の制約を定めている。今回の独立した短い名称対応表を公開配布できることを明示的に確認できたとは判断しない。名前を確認できたことだけでpendingを解除しない。対応表の公開方法・対象範囲の整理が必要で、ユーザーから外部問い合わせの指示はないため問い合わせは行っていない。

法的な可否を推測で断定せず、現段階では名前表をGit・公開対象から除外する。アプリの人工フィクスチャと、この本番準備用表は別物である。

## ギルガルド特殊版

名称の基礎となるPsycho Cutは、上記Memories in Motionの公式日英対応で確認できる。[日本語攻略記事](https://pokemongo.gamewith.jp/article/show/36219)ではギルガルドのシールドフォルムと習得技名称、ゲージ技・シールド使用によるフォルム変化を確認した。ただし同記事の一般的な技性能表はシールド中の特殊処理の値と区別されていないため、そこから6という値を導出していない。

実ゲーム仕様の裏付けとして、[当事者の観察報告](https://www.reddit.com/r/TheSilphRoad/comments/1m7shhd/deep_dive_into_aegislash_forme_stats/)はシールド中に通常技のパラメーターが置換され、1回6エネルギー、技時間は元の技のままと報告している。[GO Hubの実戦分析](https://pokemongohub.net/post/meta/an-updated-pvp-analysis-on-aegislash/)も同じ挙動を説明し、PvPokeの特殊処理との対応を述べている。これらはコミュニティ観察・分析であり、公式が数値を保証したものとは扱わない。

固定SHAの[特殊技データ](https://github.com/pvpoke/pvpoke/blob/797820327642f49deb8e9706492090ccac680bc7/src/data/gamemaster/moves.json#L4450)のnameと獲得量6、およびBattle.jsのシールド中の処理が上記と一致する。独自IDを通常版に統合せず、名称だけ基礎技へ対応させ、variantLabelJa「ギルガルド」を保持した。

**今回、現行ゲームを操作した独立実測や公式の数値確認は未実施。** 対応表には確認水準を記録し、特殊技の公開条件を無条件に完了へ変更していない。

## Twilight Trailsと固定PvPokeデータの整合

[公式Twilight Trails案内](https://pokemongo.com/news/go-battle-league-twilight-trails)のGBL開始は2026-09-08 13:00 PDT（UTC20:00）。[次シーズン公式案内](https://pokemongo.com/news/go-battle-league-daydream-destinations)は2026-12-01 13:00 PST（UTC21:00、日本時間12月2日06:00）開始と確認した。日本語のゲーム内シーズン表示の10:00開始とGBL開始を混同しない。日本語Twilight TrailsのGBL記事は今回Webツールから取得できなかったため、取得できた英語公式記事をシーズン・性能変更の根拠として用いた。

固定SHAの技データを、公式Twilight Trails記事の明示された変更後の威力18件と照合したところ18/18一致した。部分照合の一覧はローカル`research/phase3/season-check.json`に保存した。また次シーズンDaydream Destinationsの公式案内が変更対象として掲げるRock SlideとMud Bombについて、固定SHAはそれぞれ威力75と65で、次シーズン発表の70と75へ変わる前の値を保持していた。これらは現行シーズン側の状態を支持する部分的な証拠である。

ただし、公式案内のエネルギー変更は増減方向だけを示す項目が多く、クイズの回答となる144件の正確なエネルギー数値すべてを検証できたわけではない。ランキングの全掲載件についてもシーズン整合を立証したとはしない。**本番採用の整合確認は未完了。** 次シーズンの反映前後で同じ調査記録を混在させず、採用SHA・対象シーズン・確認した数値・未確認範囲を固定して記録する必要がある。

## 検証したこと・残課題

- 独立対応表のJSON構文、moveIdの一意性、対象144件に対する99確認＋45未確認の分割、全確認レコードの出典URL・確認日・利用条件状態を検査した。
- 確認した名前99件の表に、外部翻訳JSONの値や本番技性能を一括転載していない。名称と性能・条件の確認水準を分離した。
- data/move_names_ja.jsonとresearch/phase3/のGit除外を確認した。app/への配信配置は行っていない。
- 未登録45件の個別調査、独立表の公開利用条件整理、特殊技の現行実測、全回答エネルギーとランキングの現行シーズン整合が残る。
- Phase 3ローカル実装の完了判定はアプリ実装・テストの報告へ、本番公開条件は本書の未解決事項として別管理する。

## 追加レビュー（現行判定）

### 名称は144/144件確認済み

既存99件の名称記録を変更せず、未確認45件を[ポケマピの技一覧](https://pokemongo-get.com/move/)から各個別技ページへ進んで確認した。名称確認の出典を公式だけに限定しない今回の指示に基づく。各ページは日本語版ポケモンGOの技名と習得ポケモンを扱っており、必要な名前・個別URL・確認日（2026-11-28）だけを独立表へ追加した。DB全体、説明文、画像、性能表、外部翻訳JSONは転載していない。

例えばGigaton Hammerは[デカハンマー](https://pokemongo-get.com/move/676/)、Upper Handは[はやてがえし](https://pokemongo-get.com/move/665/)という実際の日本語GO技ページで確認した。英語から「メガトンハンマー」などと独自翻訳していない。タイプを括弧で付記したページ見出しはsourceDisplayNameに保持し、基礎技名とタイプ情報を分離した。全角数字は見た目の推測で置換せず、確認した表記を保持した。

独立対応表`data/move_names_ja.json`は、確認済み144件（通常41・ゲージ103）、未確認0件。既存99件のレコードを維持したことと、対象IDの一意性・完全一致を検査した。各追加レコードに個別URL・確認日を持つ。今回も未承認なのでpublicationReady:false・usageReview:pendingを維持し、Git・アプリ配信・ステージングから除外する。pendingは名称が未確認という意味ではない。

独立表の名称を固定PvPoke性能へメモリ上で結合し、既存Phase 3検証関数で通常41問・ゲージ100問・割り算117問を得た。全144技IDを保持し、Weather Ball4種の同名同値を1問へ統合するためゲージ技ID数103と問題数100は異なる。検証用seasonIdはRESEARCH_JOIN_ONLYであり、本番の正式メタデータ付与やマスター生成・配置は行っていない。

### PvPoke基準の性能・シーズン採用評価

ユーザー指定により、性能の基準をPvPokeとし、全技の独自実測・公式数値発表を必須条件から外した。基準SHAは`797820327642f49deb8e9706492090ccac680bc7`、ランキングはall/overall/1500の同一SHAである。技・ランキング履歴をGitHub APIから取得し、次を確認した。

| 確認 | 結果と解釈 |
|---|---|
| 公式Twilight変更後の威力 | 既存の18件が18/18一致 |
| 公式エネルギー増減方向 | シーズン前SHA `33fbe92d3d5056fba280719aaf37380c23e2b277`（2026-08-06）と基準SHAを比較し17/17一致。増減方向の照合であり、公式が全数値を保証したという意味ではない |
| 変更反映履歴 | [9ff408bc6f](https://github.com/pvpoke/pvpoke/commit/9ff408bc6f)は2026-09-08T21:17:42ZのFinal move updates, ranking updates。公式GBL開始後に技・ランキングが更新されている |
| ランキング履歴 | 基準SHA内の通常GLランキング最終変更は[a8c817915e](https://github.com/pvpoke/pvpoke/commit/a8c817915e)（11月20日）。対象150件にMega/Primal掲載はなく、特殊カップ用のパスを使っていない |
| 次季先行反映の確認例 | Rock Slide/Mud Bombは公式Daydream変更前の威力75/65を保持。基準SHAまでの当該ファイル履歴に、調査した次季変更の先行反映を示す差異は見つからない |
| 機械検証 | 同一SHA・全144技ID解決・技分類・正整数・独立日本語名・グループ整合を確認 |

公式根拠は[Twilight Trails変更情報](https://pokemongo.com/news/go-battle-league-twilight-trails)と[Daydream Destinations変更情報](https://pokemongo.com/news/go-battle-league-daydream-destinations)。前後の比較期間には他の更新も含まれるので、すべての差異が1コミットだけで生じたとは主張しない。履歴・公式方向・変更後状態を組み合わせた評価である。全144件の回答数値はPvPokeの取得値を使用し、攻略サイトの別時点の性能値で上書きしない。

**この固定SHAはTwilight Trailsの本番データ生成基準として合理的に採用可能と評価する。** 確認した範囲に既知の矛盾はない。全技のゲーム内独自実測や完全な無誤差の保証ではなく、SHA変更時には評価し直す。調査証跡はGit除外済み`research/phase3/commit-preparation/`へ保存した。

ギルガルドのシールド中の通常技6獲得は、[当事者観察](https://www.reddit.com/r/TheSilphRoad/comments/1m7shhd/deep_dive_into_aegislash_forme_stats/)と[実戦分析](https://pokemongohub.net/post/meta/an-updated-pvp-analysis-on-aegislash/)がPvPokeの処理と一致する。**特殊サイコカッターを6、通常版を9の別技として採用可能と評価する。** 公式数値や今回の独立実測がないことだけを未完了理由にしない。表示は指定どおり特殊版のみ「サイコカッター（ギルガルド）」。新しい矛盾情報が出た場合は停止・再確認する。

### 日本語名の利用・再配布条件の整理

今回確認したのは「名前の確認根拠」「元サイトの公開条件」「本アプリが配布するもの」を分けた利用方針である。

| 対象 | 整理結果 |
|---|---|
| PvPoke | MIT表記を確認済み。配布する派生技マスターに出典・SHAを残し、著作権/許諾文を保持する。ゲーム由来の名称等までMITで別途許諾されたと解釈しない |
| 既存99件の公式情報 | [Scopely Explore規約](https://explore.scopely.com/terms)のコンテンツ・権利・利用制約を確認。公式本文・画像・JSONの配布には置き換えず、個別名称確認の出典として記録する |
| 追加45件の攻略情報 | [ポケマピ規約](https://pokemongo-get.com/kiyaku/)と[GameWith日本語規約](https://gamewith.jp/terms)を確認。DB全体や文章の再配布許諾を確認したとは扱わない。GameWith英語サイトや同名の別サービスの条件を日本語サイトへ流用しない |
| 本アプリ独自表 | 短い技名と自分で作成したID対応・確認記録のみを保持する方式。原サイトの説明・画像・性能表・網羅的DBの選択配列をコピーしない。出典リンクを保持し、公式アプリと誤認させる表示や公式ロゴを使わない |

[文化庁の利用判断フロー](https://www.bunka.go.jp/seisaku/chosakuken/seidokaisetsu/chosakukensha_fumei/)では、単なる事実・データ等の著作物性と、法令・利用条件等の確認を区別している。これを根拠に、本件も個別の名称識別情報とサイト文章/DBの転載を分けて扱う方針案とする。ただし、これだけで全名称や全利用方法について権利問題がないと断定したり、リンクだけで転載許可を得たことにしたりしない。

**残るのは、この限定した独立対応表の利用方針・権利表示・配布範囲を公開前レビューで承認すること。** 全個別名称について必ず個別許諾や公式の数値発表が必要という追加条件は設けない。方針の承認前は表をGit除外のまま保持する。今回の指示は未承認データのステージ追加を認めていないため、名前が全件確認できてもステージへ追加しない。外部への問い合わせ・同意手続は行っていない。

### 本番生成とデモ切替の手順案（未実装）

1. 名称表の利用方針・公開対象・出典/許諾表示をレビューし、対象表・採用SHA・対象シーズンの承認記録を固定する。
2. 承認済みSHAのランキングと技性能だけを入力し、score降順・同点配列順の先頭150掲載件からmovesetのみ抽出。独立表のmoveIdで名前を結合し、未知IDがあれば停止する。旧phase2_probe.pyの外部翻訳JSON経路は本番用に流用しない。
3. dataVersion/historyEpoch/seasonId/updatedAt/sourcesを正式設定し、全技IDとquestionGroupsを保持した候補moves.jsonを一時出力する。初回のmoves_previousはnull、changed_movesは空。以後の移行・差分はPhase 5の契約に従う。
4. ID・名称・数値・表示名の一意性、グループ、3桁範囲、150掲載件、版・SHA、前回比較と20%減少条件を検証する。初回は前回比較なしと明示。合格前はapp/の正常ファイルを変更しない。
5. 本番切替の別途指示後、app/data/moves.jsonなど承認済みファイルだけを配置する。現行app/js/data.jsの読込先と人工データ限定判定を、本番データの明示指定・検証へ変更する。index.htmlの人工データ固定表示とホームのシーズン/出典表示も、実データの情報に切り替える。
6. 読込失敗時にデモへ黙って戻らず開始不可にする。本番/デモ両方のテスト、公開成果物の内容・キャッシュ/版整合・スマホ確認後に、ユーザーが手動でコミット/pushし、別途承認された公開手順へ進む。

今回は上記の実装や本番JSONの生成・配置、アプリ切替を行っていない。採用候補の基準SHAを変更した場合や、次季開始後に初回公開する場合は、評価とシーズン指定を見直す。

### 公開条件の達成状況

| 条件 | 現行判定 |
|---|---|
| 対象144技の日本語名 | 達成、144/144、出典URL・確認日あり |
| 特殊技の性能根拠 | 今回の基準で達成、PvPokeと実戦観察が一致 |
| 現行シーズンとの合理的整合 | 固定SHAについて達成、確認範囲・限界を記録 |
| 名称表の利用方針・公開承認 | 条件整理済み、限定方式の公開前レビュー/承認は未実施 |
| 正式マスター生成・アプリ切替 | 未実装・未実施。手順案を提示 |
| 公開用の許諾/出典表示・実機/成果物確認 | 本番データ切替後に実施が必要 |

本番公開は引き続き不可だが、「残り45技の名称」「全技の独自実測」「公式数値発表の欠如」を阻害理由として残さない。次の作業は利用方針のレビューと、別途指示されたフェーズでの正式生成・切替・公開前検証である。
