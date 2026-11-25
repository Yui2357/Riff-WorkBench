# Riff Workbench — 初めて読む人向けの復元入口

バックアップ整理日：2026-11-16（日本時間の依頼日）。対象は **Phase 1 / Task 1-3Aまで、v0.3.0**。ユーザーの「Task 3-A」はこのTask 1-3Aとして整理しました。

## 正本

**開発を再開する基準は `project/riff-workbench/` です。** 添付された監査通過後の `riff-workbench-task-1-3a 2.zip` の全158ファイルを、そのまま展開しました。バックアップのために製品コードや既存レビュー文書を書き換えていません。

- 原本ZIP：`archives/riff-workbench-task-1-3a.zip`
- 原本SHA-256：`df58003916a71d41e6cebe139ecccc6a59626dc24fd13f3bbed9ee0991e35552`
- 内容：React / TypeScript / Vite、共通ナビゲーション、テーマ、ヘルプ、メトロノーム、ニードルチューナー、設定保存、299件の自動テスト、検証データ、画像、過去のレビュー。
- Git履歴は元ZIPにありません。存在しないコミットIDは補っていません。
- ストロボの作業中コードはこの正本に混ぜていません。別の `riff-workbench-task-1-3b-WIP-checkpoint.zip` は未完成・未監査の退避物です。

## 読む順番

1. このファイル。
2. `docs/PROJECT_STATE.md` — 完了範囲、監査の扱い、重要な制約。
3. `docs/ARCHITECTURE_AND_STORAGE.md` — ファイルの役割、音声経路、保存形式。
4. `docs/REQUIREMENTS_THROUGH_1-3A.md` — 再開に必要な仕様と合格条件。
5. `project/riff-workbench/REVIEW_TASK_1-3A.md` — 実装、定量評価、検証済み／未検証の詳細。
6. `docs/PAUSED_1-3B.md` — 直近で中断した作業の場所と残作業。
7. `RESUME_PROMPT.md` — 新しいチャットへ渡せる短い引き継ぎ文。

## 復元と起動

Node.js **24系** と npm が必要です。前回の検証はNode v24.22.1 / npm 11.9.0でした。Python 3はバックアップの検証スクリプト用で、アプリ自体の実行には不要です。

バックアップルートで実行：

```sh
python3 integrity/verify-backup.py
```

アプリのフォルダに移動して実行：

```sh
cd project/riff-workbench
npm ci
npm run typecheck
npm test
npm run build
npm run dev
```

`npm run dev`が表示するURLを開きます。`#/tools/tuner`がチューナー、`#/tools/metronome`がメトロノームです。マイクはHTTPSまたはlocalhostと対応ブラウザが必要です。ユーザーの「入力を開始」操作まで起動しません。

このバックアップ作成時の再実行結果は `verification/restore-results.json` と各ログにあります。過去の299件成功と今回の復元検証を混同しないため、元の `project/.../qa/` の記録は更新していません。

## 収録範囲

| 場所 | 内容 |
| --- | --- |
| `project/riff-workbench/` | v0.3.0正本、全158ファイル |
| `archives/` | v0.1.0、v0.2.0、v0.2.1 UI refined、v0.2.2 final、v0.3.0、途中のチューナー検証ZIP |
| `deliverables/` | 1-1、1-2、1-2最終、1-3Aの提出ファイル一式。画像・レビュー・コマンド結果・精度CSV/JSONを含む |
| `history/` | 途中の作業・検証ツリーのファイル索引、提出版にない差分、レポート生成スクリプトと初期ログ |
| `docs/` | 新しい担当者向けの状態、仕様、設計、直近の中断状況 |
| `verification/` | 今回の復元検証用スクリプト、実行ログ、結果 |
| `integrity/` | 全収録ファイルのSHA-256、原本ZIPの由来、検証スクリプト |

同じ内容の再添付ZIPはSHA-256で同一性を確認し、正本として一本化しました。過去の異なる版は別のZIPとして保持しています。

過去の作業・検証ツリーも調べ、635ファイルを索引化しました。既に原ZIPや提出物に同じバイト列があるものは参照で整理し、異なるものは`history/`へ追加保存しました。`history/WORKSPACE_SNAPSHOT_INDEX.json`から由来を追えます。

過去の作業ツリーを別の場所へ戻す場合：

```sh
python3 history/restore-historical-tree.py --tree ALL --destination ../restored-history
```

既存の異なる内容のファイルは上書きしない設計です。依存関係やビルド出力は再生成してください。

## 含まれないもの・誤認してはいけないもの

- `node_modules`、再生成できる`dist`、開発サーバーのプロセス、キャッシュは含めません。依存関係は元の`package-lock.json`と`npm ci`で復元します。
- 開発物ではないファイル転送専用の補助ツールや認証・転送情報は収録しません。
- 利用者自身のブラウザに保存されたIndexedDBの個人設定、マイク権限、接続機器そのものは取得していません。保存形式・保持テスト・開発用の合成QAデータは含みます。
- チャットサービスの全履歴を逐語エクスポートしたものではありません。見えている開発依頼と成果物を再開用文書に整理しています。Task 1-1の依頼原文や第三者の署名付き監査報告が別に存在するかは確認できません。
- ソース作成時の報告書には「第三者監査は未実施」と書かれています。その後、ユーザーがTask 1-3B依頼で「Task 1-3Aは第三者監査に合格」と明示しました。時点の違いです。原報告書の文面は改変していません。
- 合成信号の数値は実機マイク・ADC・ギター・スピーカーの絶対精度の保証ではありません。実機・未検証ブラウザの検証は引き続き必要です。

再開時はまず正本と検証結果を確認し、ユーザーが指示したTaskだけを進めてください。現在の会話ではTask 1-3Bの依頼後にバックアップ作成へ切り替わっています。Task 1-4以降へは進めません。
