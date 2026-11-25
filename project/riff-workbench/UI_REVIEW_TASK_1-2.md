# Riff Workbench v0.2.1 — Task 1-2 UI追加監査と修正レポート

## 対象

唯一の基盤はユーザー提供の `riff-workbench-task-1-2.zip`（v0.2.0）。
この修正は **Task 1-2のデザイン・ヘルプモード改善のみ**。チューナー／Task 1-3へ着手していない。

## 元のTask 1-2の監査

- ソース内に、BPM・サブディビジョン・スウィング・テンポ上昇・無音小節・プリカウントの設定と、それらの音声スケジューラがある。
- `Timeline`がイベントの理論時刻を計算し、`MetronomeEngine`がWeb Audioで予約。UIのフレームレートがクリックの発音時計になっていない。
- プロジェクトに四つのテストファイルと、計90件成功したという元の実行ログが含まれる。
- 実録音相当のOfflineAudioContext検証ログが含まれるが、実機スピーカーの音響遅延を検証したものではない。
- Chrome/Linux以外の実機ブラウザ互換は未検証。
- **重大な実装上の破綻は静的なコード確認では特定できなかった。ただし再実行による独立検証ではない。**

## 元のUIの具体的な改善対象

1. 長い説明がBPM・拍子・スウィング・カウントイン・反復設定で同時に表示され、操作の視線移動を増やしていた。
2. 丸みのあるカード、カードの中の複数の四角いボタン、淡いグラデーション、色付きアイコンなど、汎用ダッシュボードの定型的な表現が多かった。
3. カード枠と詳細テキストが多く、音響ツール本来の主役である **BPM・再生／停止・拍位置** の視覚的優先度が十分ではなかった。
4. 不要なコピーが、メトロノームという反復操作するユーティリティにとって情報密度を下げていた。

## 実施した修正

### ヘルプ表示

- 初期状態はOFF。メトロノームの「？ ヘルプ」でON/OFF可能。
- 同じ設定をアプリ設定画面からも切り替えられる。
- 説明が必要な項目ではONのときだけ補助文を表示。
- 調律や音声ではなく、メトロノームでの操作説明文を対象とした。
- テンポ表示、ラベル、エラーメッセージ、再生状態、入力値検証などの必須情報はOFFでも表示。
- 設定は独立したIndexedDBキー `help-mode` に保存。DB名・バージョン・ストア構造は未変更。
- 未知の保存データは勝手に上書きしない。明示的な初期化操作を用意。

### デザイン修正

- メトロノームの再生エリアとリズム設定をひとつの操作面として整理し、二重のカード枠を廃止。
- BPM数字には等幅数字を採用。周辺操作はコンパクトに、再生ボタンには大きなタッチ領域を維持。
- 拍位置の表示は大きな四角いカード群ではなく、細い上端インジケーター付きの拍表示へ。
- ダッシュボード的なグラデーションや汎用アイコンの装飾を抑えた。
- 共通コンポーネントの角丸、アイコン容器、見出し、仮表示面のデザインを抑制した。
- ホームの大きなグラデーションバナーは落ち着いた単色に変更し、目的を持たない装飾を弱めた。
- 既存のブランド色・ダーク／ライトテーマ・画面構成は維持した。

## 追加・変更ファイル

- 追加：`src/data/helpModeRepository.ts`、`src/app/useHelpMode.ts`、`tests/helpModeRepository.test.ts`
- 変更：`src/app/App.tsx`、`src/app/AppShell.tsx`、`src/pages/MetronomePage.tsx`、`src/pages/SettingsPage.tsx`、`src/components/Ui.tsx`
- 変更：`src/styles/theme.css`、`src/styles/app.css`、`src/styles/metronome.css`、`package.json`、`package-lock.json`、`README.md`
- **音声エンジン、時刻計算、メトロノームの設定スキーマは変更していない。**

## 確認結果と制約

- **確認済み**：ZIP展開、ソース／テストのTypeScript構文解析（27ファイル、構文エラー0）、主要変更ファイルのTypeScript→JavaScript変換（構文エラー0）、CSS構文解析（2ファイル、パースエラー0）。
- **元の提出物に記録**：`npm ci`、`npm run typecheck`、`npm test`（90/90）、`npm run build` が成功。これは **v0.2.0の作業元の記録** であり、v0.2.1の検証として扱わない。
- **未実施**：v0.2.1の `npm run typecheck`、`npm test`、`npm run build`、修正後UIのブラウザスクリーンショット・実機操作。修正環境のNode.jsは22でプロジェクト要求の24とは異なり、依存パッケージのネットワーク取得がタイムアウトして完了しなかった。
- 既存の `screenshots/` はv0.2.0の修正前のもの。**修正後の画像ではない**。

## 次のレビューで必ず確認すること

Node.js 24以上の環境で次を実行する。

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run dev
```

ブラウザで、次を確認：
- PC幅・スマホ幅でヘルプOFF/ON時の説明表示と崩れの有無。
- 「設定」とメトロノームの両方からヘルプを変更し、リロード後も復元できること。
- DB既存 `app`・`metronome` キーが変わらないこと。
- メトロノームのクリック間隔、プリカウント、無音小節、スウィング。
- キーボード操作、Space、エラー時の表示、タッチ対象サイズ。
- 色・コントラスト、OSテーマ切替、モバイルでの文字折返し。

**Task 1-3に進む前に修正版のブラウザ・回帰検証を完了させる。**

## デザイン判断に用いた外部資料

- OpenAI: https://developers.openai.com/blog/designing-delightful-frontends-with-gpt-5-4
- Anthropic: https://claude.com/resources/articles/improving-frontend-design-through-skills
- Nielsen Norman Group, Progressive Disclosure: https://www.nngroup.com/articles/progressive-disclosure/
- Nielsen Norman Group, Contextual Help: https://www.nngroup.com/articles/onboarding-tutorials/
