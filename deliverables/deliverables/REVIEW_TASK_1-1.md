# REVIEW_TASK_1-1.md

**Riff Workbench v0.1.0** · エレキギター総合練習Webアプリ  
**対象**　Phase 1 / Task 1-1「プロジェクト基盤・UIシェル構築」  
**検証日**　2026年11月3日

## 1. 実装済み機能

| 画面 | ルート | 実装内容 |
| --- | --- | --- |
| ホーム | `#/` | 今日の練習、練習時間、最近の練習履歴、練習中の楽曲、技術別の進捗、クイックアクセス |
| プラクティス | `#/practice` | セッション用スペース、練習メニュー、技術別トレーニングの空状態 |
| ソング | `#/songs` | TAB譜用スペース、楽曲ライブラリ、部分練習の空状態 |
| ラーニング | `#/learning` | 指板用スペース、音楽理論、指板トレーニングの空状態 |
| ツール | `#/tools` | 録音・波形用スペース、メトロノーム、チューナーの未実装表示 |
| アナリティクス | `#/analytics` | グラフ用スペース、セッション履歴、演奏分析の空状態 |
| バンド | `#/band` | セットリスト、練習曲、リハーサル記録の空状態 |
| 設定 | `#/settings` | ダーク・ライト・システムの選択、IndexedDBへの自動保存と復元 |

- ホームのデータ領域には空状態を表示。架空の記録・数値・達成率は使っていない。
- 実際に移動できる操作にリンクを使い、練習開始やツール起動などの未実装操作は説明または「未実装」の表示にした。
- デスクトップはサイドバー、760〜1099pxは省幅のサイドバー、759px以下は下部ナビゲーション。スマートフォンでは「その他」からラーニング・アナリティクス・バンドを開き、設定は上部から開く。
- 本文スキップリンク、現在地を示す `aria-current`、遷移時の見出しフォーカス、ネイティブのラジオボタンを実装。「その他」は Escape で閉じ、トリガーへフォーカスを戻す。

## 2. ファイル構成

| パス | 内容 |
| --- | --- |
| `src/main.tsx`、`index.html` | Reactの起動、言語指定、初期テーマ |
| `src/app/App.tsx`、`routes.ts` | ルート定義、共通シェルへの接続、未知のルートの案内 |
| `src/app/AppShell.tsx` | レスポンシブナビゲーション、現在地、タイトル、フォーカス |
| `src/app/useThemeSettings.ts` | テーマの状態、復元、保存順の管理、保存状態の通知 |
| `src/components/` | Card、PageHeader、EmptyState、リンク、未実装表示、SVGアイコン |
| `src/pages/` | ホーム、6機能画面の基礎UI、設定 |
| `src/data/models.ts` | AppSettings、PracticeSession、PracticeMenu、SkillProgress、SongMetadata |
| `src/data/settingsRepository.ts` | IndexedDBの作成、設定レコードの読み書き、形式の検証 |
| `src/styles/`、`public/mark.svg` | テーマ、レスポンシブCSS、ローカルSVG |
| `tests/settingsRepository.test.ts` | fake-indexeddbを使用するVitestテスト |
| `package.json`、`package-lock.json`、`.nvmrc`、`tsconfig.json`、`vite.config.ts` | 依存関係、Node.jsの対象、strict型チェック、ビルド |
| `screenshots/` | Chromeで撮影した4画面 |

## 3. 技術と設計判断

- React 19.3.1、TypeScript 5.9.3、Vite 8.3.5、React Router 7.18.5、Vitest 4.1.12。ブラウザで動作する直接依存はReact・React DOM・React Routerの3つ。フォント・アイコン・スタイルの外部配信に依存しない。
- HashRouterとViteの相対ベースパスを採用。静的配信でパス書き換えの設定が不要で、個別画面を開き直せる。設定の状態はルーターより上に置き、画面が切り替わっても保持する。
- Card、EmptyState、PageHeaderなど現在使うUIを共通化。汎用Modal、Tabs、Progressなどは、必要な機能で使い方が明確になってから導入できる。
- 初期テーマはダーク。システム選択時の解決はCSSの `prefers-color-scheme` に委ねる。選択したモードを保存するため、システム選択時の見た目が端末の設定に応じて変わっても保存値は `system` のまま。
- IndexedDBのDB名は `riff-workbench`、DBスキーマはバージョン1。 `settings` ストアの `app` キーに `{ version: 1, theme }` を保存する。設定の操作はUIから分離し、同一タブ内の変更は選択順に書き込む。保存完了はトランザクションの完了を待って表示する。
- 保存形式のバージョンとDBスキーマのバージョンは独立。ストア・インデックスの変更はDBのバージョンを上げて `onupgradeneeded` で段階的に移行し、レコードの変更は形式バージョンで判定する。現在の設定読み込みは未知の形式をエラーとし、上書きせずこのタブ内だけでテーマ変更を許可する。
- 設定以外の4つのドメイン型は今後の設計で使うための初期定義。対応するストアやCRUDはこの段階では持たない。PWA・音声・TAB譜の依存や常駐処理は、機能を導入する段階で追加できる。

## 4. 起動と再検証

Node.js 24 LTS（検証環境では24.22.1）とnpmを用意する。ZIPを展開し、`package.json` がある `riff-workbench/` で以下を実行する。

```sh
npm ci
npm run dev
```

表示された Local URL を開く。開発用の既定ポートは5173。 `npm run build` の成果物は `dist/` に生成される。 `npm run preview` で確認する場合、開発URLとは配信元が異なるためIndexedDBの保存内容も独立する。

```sh
npm run typecheck
npm test
npm run build
npm run preview
```

## 5. 実施したテスト

**自動テスト（実行済み）**　初回起動時の既定値、3テーマを保存して接続を開き直した際の復元、並行呼び出し時の保存順、未知のレコード形式の拒否、DBを開けない状態からの再試行を検証。

| Chromeでの検証項目 | 観測結果 |
| --- | --- |
| 起動 | ホームの見出しと6領域を確認。 |
| デスクトップの7画面 | サイドバーから全画面へ移動。見出し・URL・アクティブリンクを確認。設定へも移動できた。 |
| モバイルの7画面 | 下部ナビゲーションと「その他」から全画面へ移動。上部の設定リンクも確認。 |
| 戻る・進む | ホーム→バンド→アナリティクス（戻る2回）、アナリティクス→バンド→ホーム（進む2回）。見出しと遷移先へのフォーカスを確認。 |
| ホームのリンク | メインのプラクティスリンク、カード3か所のリンク、クイックアクセス3件の遷移を確認。 |
| テーマ変更 | ダーク・ライト・システムを選択でき、保存完了の表示を確認。矢印キーでライトへ変更できた。検証環境の外観はライトで、システム選択時のCSSの計算値もライト。 |
| 設定の復元 | ライトを保存し、ホームへ移動、戻る、リロード、タブを閉じて同じURLを再度開く各操作の後にテーマを確認。 |
| キーボード | 本文スキップ、「その他」の Enter・Escape とフォーカス復帰を確認。 |
| 直接アクセス | `#/practice/` がプラクティスの見出しとタイトルを表示。未知のURLでは案内とホームへの復帰を確認。 |
| コンソール | 対象ページのエラー・警告0件。検証環境のChrome拡張が出力したエラーは発生元URLで区別した。 |

| 検証用の表示枠（幅×高さ） | 対象 | 結果 |
| --- | --- | --- |
| 320×700、390×844 | ホーム、設定、プラクティス | 下部ナビゲーション、カード1列、横方向のオーバーフローなし。 |
| 768×1024、820×1180 | 同上 | 省幅サイドバー、カード2列、横方向のオーバーフローなし。 |
| 1024×768 | 同上 | 省幅サイドバー、ホームは3列と2列の組み合わせ、横方向のオーバーフローなし。 |
| デスクトップ（Chromeの既定ウィンドウ） | 全画面の遷移、ホーム・設定・プラクティスの撮影 | フルサイズのサイドバーと画面の表示を確認。 |

表示枠はChrome上で指定サイズのiframeにアプリを表示して検証した。各画面で `documentElement.clientWidth === documentElement.scrollWidth` を確認。縦スクロールバーのある画面の実測コンテンツ幅は表示枠より15px狭い。

## 6. コマンドの実行結果

最終ソースで実行した出力の抜粋。 `exit 0` はシェルで終了コードが0だったことを確認した記録。

```text
$ node --version
v24.22.1
$ npm --version
11.9.0

$ npm ci --prefer-offline --no-audit --no-fund
added 58 packages in 7s
exit 0

$ npm run typecheck
> riff-workbench@0.1.0 typecheck
> tsc --noEmit
exit 0

$ npm test
RUN  v4.1.12
Test Files  1 passed (1)
     Tests  7 passed (7)
exit 0

$ npm run build
> riff-workbench@0.1.0 build
> tsc --noEmit && vite build
vite v8.3.5 building client environment for production...
✓ 31 modules transformed.
dist/index.html                   0.73 kB │ gzip:  0.49 kB
dist/assets/index-DD9Ny3MM.css   13.29 kB │ gzip:  3.71 kB
dist/assets/index-tVQgPEYr.js   282.54 kB │ gzip: 89.62 kB
✓ built in 408ms
exit 0
```

依存関係のクリーンインストールは、同じ `package.json` とロックファイルをコピーした空の一時ディレクトリで確認。npmは環境にある `http-proxy` 設定に警告を出したが、インストール・検査・ビルドはいずれも終了コード0だった。

撮影ファイルは `screenshots/home-desktop.jpg`、`screenshots/home-mobile.jpg`（390×844）、`screenshots/practice.jpg`、`screenshots/settings.jpg`（ライト）を収録。

## 7. 既知の制約と未実装事項

- 確認した実ブラウザはChrome。Windows・iPad・Androidの実機、Safari、ブラウザプロセス自体の終了・再起動、OSテーマの実切り替えは未検証。ブラウザを閉じた後も保存できるIndexedDBを使用し、今回の実ブラウザ検証ではリロードとタブの閉じ直しまで確認した。
- 初回描画から保存済み設定の読み込みが完了するまで、既定のダークテーマが一時的に出る可能性がある。保存はブラウザプロファイルと配信元に依存する。別タブでの変更を開いたままのタブへ配信する処理はない。
- 練習開始・メニューCRUD・記録、メトロノーム、チューナー、音声録音・解析、TAB譜エンジン、採点・自動メニュー生成、認証・同期・共有、PWAのインストールとオフラインキャッシュは対象外。

## 8. 次のTaskで注意すべきこと

- このTaskを第三者レビューにかけ、指摘の解消と承認を経てから次の作業範囲を決める。
- ストアやレコードを追加する際は、設定を保持したままアップグレードできることを検証する。4つのドメイン型は実際の入出力要件に合わせて再確認する。
- 空状態を実データに差し替える段階で、読み込み中、未登録、失敗を区別する。音声、TAB譜、PWAの方式や対応ブラウザの判断は各Taskのレビューに残す。
