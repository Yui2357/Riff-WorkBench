# 新しいチャットへ貼る引き継ぎ文

添付の `Riff_Workbench_Backup_Through_Task_1-3A.zip` を使って、Riff Workbenchの開発状況を復元してください。

最初に `START_HERE.md`、`docs/PROJECT_STATE.md`、`docs/ARCHITECTURE_AND_STORAGE.md`、`docs/REQUIREMENTS_THROUGH_1-3A.md`、`docs/PAUSED_1-3B.md`、正本内の `REVIEW_TASK_1-3A.md` を読んでください。次に整合性を検証し、現在の実装と残作業を把握してください。チャットの過去の記憶がある前提で進めないでください。

正本は `project/riff-workbench/` の **v0.3.0 / Task 1-3A** です。添付原本ZIPのSHA-256は `df58003916a71d41e6cebe139ecccc6a59626dc24fd13f3bbed9ee0991e35552`。全158ファイルを変更せずに収録しています。React / TypeScript / Vite、7画面と設定、テーマ、共通ヘルプ、高機能メトロノーム、ニードル／ファインチューナー、9プリセットとカスタム、標準／高精度解析、入力デバイス選択、IndexedDB保存、既存299件のテストを維持してください。

Node.js 24で `npm ci`、`npm run typecheck`、`npm test`、`npm run build` を使用します。今回の復元検証ログは `verification/`、元の実装・検証記録は正本の `qa/` とレビュー文書にあります。

重要：v0.3.0の `view: 'needle' | 'fine'` はニードル内の表示粒度です。将来の `needle / strobe` という種類と混同しないでください。DBは `riff-workbench` v1 / `settings` ストア。`app`、`metronome`、`help-mode`、`tuner` は独立キーです。未知の保存版を自動で上書きせず、既存設定を保持してください。マイクは自動起動せず、入力音を録音・外部送信・スピーカー返ししません。

Task 1-3Aはユーザーのその後の発言で第三者監査通過とされています。元レビューの「監査未実施」は作成時点の記録です。合成信号の精度を実機の絶対精度と混同せず、実施していない試験を成功と書かないでください。ブランド、テーマ、簡潔な楽器UI、既存の音声・保存・ナビゲーションを維持し、無関係な全面書き換えは避けてください。

直近はTask 1-3Bのストロボを開発中にバックアップ依頼へ切り替わりました。別添の `riff-workbench-task-1-3b-WIP-checkpoint.zip` がある場合、それは未完成・未監査の作業用です。正本へ無条件で上書きしないでください。1-3Bを再開する指示がある場合は、中断メモと作業用ソースを比較して残る検証・成果物を完成させます。Task 1-4以降には着手しません。

回答・作業報告は日本語にしてください。今回の指示がバックアップの復元だけなら、機能追加を始めず復元結果を報告してください。
