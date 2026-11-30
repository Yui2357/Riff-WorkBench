# Android APK / Release

LoopDeck3の`.github/workflows/build-android-release.yml`を参考に、mainへのpush（PRのmergeを含む）でAPKと単一HTMLを生成する方式を採用しています。2026-11-29に現在のLoopDeck3設定も再確認しました。

- mainへのpush／merge、またはmainでの手動実行：署名付きAPK、単一HTML、Web版ZIPを生成し、ReleaseのLatestへ掲載。
- 手動`publish=false`では公開せず、Actions artifactへ保存。PRではci.ymlが署名なしでWeb版と単一HTMLを検証します。
- `signed-apk-<run>-<attempt>`タグ、`Riff Workbench build <run>.<attempt>`名。package.jsonの版更新やタグの手動pushは不要。
- Yui専用鍵を2026-11-29に新規生成。必要な4つのGitHub Actions secretsは`ANDROID_KEYSTORE_BASE64`、`KEYSTORE_PASSWORD`、`KEY_ALIAS`、`KEY_PASSWORD`。Yui2357リポジトリへのSecrets登録は未完了です。登録・mainへのマージ後に自動リリースが利用できます。
- ビルドごとにコード番号を単調増加させ、版名にrun・attempt・コミット短縮SHAを含める。
- releaseではフル試験を繰り返さず、型を含む本番再ビルド、apksigner検証、証明書SHA-256固定照合、APK内全Web資産とdistのバイト一致、lab除外を確認。失敗したものは公開しない。
- 配布物はAPK、単一HTML、Web版ZIP、SHA256SUMS.txt、payload-manifest.json。APKとWeb ZIPは全Web資産が同一。単一HTMLは同じソースをsingleモードで別ビルドし、JS/CSS/アイコン/音声Worker/AudioWorkletを埋め込みます。単一HTMLはAPK内index.htmlとバイト同一ではありません。
- 秘密鍵はCIで一時復元し、終了時に消去。パスワードはGradleビルドステップにだけ環境変数で渡す。

開発／マージ前は既存の単体試験・lab生成器・ブラウザ試験を維持。mainへのpushでは型チェック・ビルド・軽い生成器試験だけに絞り、フルブラウザ・DSP試験の重複実行を省きます。mainで手動CIを実行した場合はフル試験です。合格閾値を緩めた変更ではありません。

## ホスト

アプリID：`net.riffworkbench.app`。debugは`.debug`を付加して共存。minSdk28、compile/targetSdk35、AGP8.7.3、Gradle8.10.2、Java17。LoopDeck3と同じツールチェーンを使い、AndroidX WebKit1.12.1のみ追加しています。現時点でPlay Store公開要件への適合を主張するものではありません。

Android System WebViewは111以降が必要です。OSのAPIレベルとは別に判定し、古いWebViewには更新案内を表示します。実際にAPI30のWebView83で元のビルドが構文エラーになることを確認したため、空白画面を防ぐガードを追加しています。

WebViewの音声入力に必要な`RECORD_AUDIO`に加え、通常権限の`MODIFY_AUDIO_SETTINGS`を宣言しています。API35／WebView124で後者が不足すると入力デバイスを開けないことをログで確認し、APK配布前の権限検証も追加しました。初回の権限ダイアログでWebViewが非表示になる端末では安全停止するため、許可後にもう一度「入力を開始」を押してください。

ReactのdistをWebViewAssetLoaderの固定HTTPSオリジンへ同梱し、Web/DSPを二重実装しません。マイクはAndroid runtime権限とWebView音声権限を両方処理し、ローカルオリジンの音声要求だけに許可。外部通信・外部ページへの遷移・file/contentアクセス・混在コンテンツは許可しません。INTERNET権限はHTTPSオリジンのWebView動作のために宣言していますが、ホストが外部リソースを取得する構成ではありません。

ユーザーの入力開始操作までマイクを要求せず、バックグラウンド化・終了で既存pagehide処理を呼び、復帰時に自動再開しません。Androidの権限ウィンドウと実際の背景遷移を区別します。画面回転ではWebViewを再生成せず、システムバーのinsetsも確保します。

## ローカルビルド

```sh
cd project/riff-workbench
npm ci
npm run build
cd ../../android
gradle --no-daemon assembleDebug
```

署名付きビルドはGit外の`Use-SigningKey.ps1`からRIFF環境変数を設定して`assembleRelease`を実行します。鍵の場所と復号・バックアップ方法は`docs/ANDROID_SIGNING.md`を参照してください。
