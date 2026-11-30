> v0.3.2でハム・ノイズ条件の精度を改善しました。[比較結果と制限](docs/NOISE_ACCURACY_0.3.2.md)、[Android音声機能の転用判断](docs/ANDROID_AUDIO_ASSESSMENT.md)を参照してください。Task 1-3Bの記録は[こちら](project/riff-workbench/REVIEW_TASK_1-3B.md)。

今回追加した[labの利用方法](project/riff-workbench/lab/README.md)、[提案の独立検証](docs/LAB_INDEPENDENT_AUDIT.md)、[実装設計](docs/ARCHITECTURE_V1.md)、[今後の実装ロードマップ](docs/IMPLEMENTATION_ROADMAP.md)、[APK署名鍵メモ](docs/ANDROID_SIGNING.md)を参照してください。

# Riff Workbench

React / TypeScript / Viteによるギター練習用Webアプリ。現在は **v0.3.2 / Task 1-3Bを基準とする精度改善版** です。ニードル／ストロボ、各通常／ファイン表示を同一入力で利用します。

[ReleasesのLatest](https://github.com/stupidsavacan/riff-workbench/releases/latest)から署名付きAPK、同一内容のWeb版ZIP、SHA256SUMS.txtを取得できます。mainへのpushで自動生成し、featureはActionsに検証用ビルドのみを保存します。[APK手順](android/README.md)を参照してください。Android9（API28）以降、Android System WebView111以降が必要です。Web ZIPはHTTPSまたはlocalhostで配信してください。

## 開発を始める

Node.js 24系を使用します。リポジトリのルートではなく、アプリのフォルダでnpmを実行してください。

```sh
cd project/riff-workbench
npm ci
npm run typecheck
npm test
npm run build
npm run dev
```

## ブランチと保存方針

- `main`: レビューと検証を経た統合先。現在の実装・制限はTask 1-3B報告を参照。
- `wip/task-1-3b-strobe`: Task 1-3Bの作業途中版。未完成・未監査で、mainには統合していません。
- `baseline/task-1-3a-v0.3.0`: 提供バックアップをそのまま取り込んだ初回コミットのタグ。今回より前のGit履歴は提供されていないため、再現していません。

今後は作業ブランチで変更し、検証結果と必要なブラウザ証拠をそろえてレビューしてからmainへ統合します。ZIPは過去成果物の証拠として保持し、日常開発の履歴はGitで管理します。

フル回帰とブラウザ試験はfeature／PR／手動CIで行い、mainへのpushでは型・ビルド・軽い生成器試験を実施。リリース側は署名・APK権限・同梱Web資産の一致検証に絞り、重い試験の重複実行を省きます。

## 資料

- [今回の現状報告・今後の指針](docs/GIT_IMPORT_STATUS_2026-11-16.md)
- [元バックアップの入口](START_HERE.md)
- [開発状況](docs/PROJECT_STATE.md)
- [設計・保存形式](docs/ARCHITECTURE_AND_STORAGE.md)
- [Task 1-3B中断メモ](docs/PAUSED_1-3B.md)
- [今回の検証ログ](verification/git-import-2026-11-16/)

バックアップ内の再開指示や過去の依頼文、START_HERE、PROJECT_STATEはTask 1-3A時点の履歴資料です。現在の状態はTask 1-3B報告が入口です。APK生成と実ギター・実機USBの精度保証は区別します。

元の`integrity/verify-backup.py`はv0.3.0を対象とします。WIPブランチの製品差分に対して失敗するのは仕様上の違いであり、WIP版の検証にはそのブランチのチェックサム資料とテストを使います。
