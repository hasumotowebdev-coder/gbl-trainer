# GBL Trainer — 設計・技術検証

更新日：2026-11-28。Phase 2完了。Phase 3の基本クイズを人工データでローカル実装しています。本番公開の条件は未達です。

このフォルダを開発用フォルダに展開し、Codexで開いてください。既存リポジトリに取り込む場合は既存のAGENTS.md等を上書きする前に確認してください。

| ファイル | 内容 |
|---|---|
| AGENTS.md | Codex作業ルール |
| docs/requirements.md | 確定要件 |
| docs/design.md | 基本設計・画面・ロジック |
| docs/data-specification.md | マスター・差分・更新・検証 |
| docs/implementation-plan.md | フェーズ・受入テスト |
| docs/phase2-report.md | 技術検証結果とレビュー反映後の完了判定 |
| docs/phase3-report.md | Phase 3実装・起動方法・テスト結果と制約 |
| docs/phase3-data-readiness.md | 本番用名称対応表・特殊技・シーズン整合の調査状況 |
| docs/development-environment.md | ローカルGit/Python・接続確認と配置修正手順（ローカル専用） |

次の指示例：

> AGENTS.mdと4設計書、Phase 2レポートの最新判定を読み、Phase 3の基本クイズ・簡易認証をローカル実装してください。人工データを利用し、本番公開条件未達のデータを本番用に扱わないでください。コミット、push、公開は行わないでください。

開発順はPhase 3基本クイズ→4Pages公開→5技データ更新→6実シーズン切り替え→7残りの学習支援・総合テスト。各段階は個別指示後に着手します。日本語技名の独立対応表・特殊技実仕様・Twilight Trails整合・公開ファイル安全性が揃うまで公開しません。

注意：簡易ログインは閲覧抑止用UIであり、アクセス制御ではありません。research/phase2/の取得物・候補はGit管理と公開から除外します。既存Phase 2スクリプトは外部翻訳JSONを利用した旧検証方式で、改訂仕様の本番更新処理ではありません。

Python 3で`python -m unittest discover -s tests -v`を実行できます（pythonがPython 3を指す環境）。標準ライブラリのみ使用します。Gitに含まれないローカル取得物がなければ実データ依存の3件は理由付きでスキップし、人工フィクスチャ等の4件を実行します。取得物がある環境では7件を実行します。新しい先端データは検証当時の固定スナップショットと異なる可能性があり、固定件数の実データ試験に代用しないでください。

ローカル起動（Python 3の実行ファイルを使用）：

```powershell
Set-Location D:/gbl-trainer
python scripts/serve_local.py --tests
```

既定のpythonがPython 2の場合は、VS Codeで確認したPython 3のフルパスを`& 'Python 3のフルパス' scripts/serve_local.py --tests`の形式で指定してください。追加パッケージは不要です。`http://127.0.0.1:8000/`でアプリ、`http://127.0.0.1:8000/__tests__/phase3.html`でブラウザテストを開けます。終了はターミナルでCtrl+C。`--tests`を省くとテスト配信は無効です。サーバーはapp/と指定したテストだけを配信し、research/・独立名称調査表・Git・ローカル環境文書は配信しません。

簡易パスワードは`PIKACHU`。アプリは自作の`app/data/demo-moves.json`のみを読み込みます。名称・数値は人工フィクスチャで、実戦学習・現行性能の根拠には使えません。通常技4問、ゲージ技4問、割り算16問。1セッション20問の復元抽出で重複を許容します。

コミット・pushはユーザーが手動で実施します。自動ステージング・デプロイは行いません。本番用名称表は利用条件確認前のためGit除外し、アプリ人工データから分離しています。
