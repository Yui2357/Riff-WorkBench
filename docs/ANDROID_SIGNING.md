# Android署名鍵の準備記録

## Yui2357/Riff-WorkBench の専用鍵（2026-11-29）

Yui専用JKSを新規発行しました。stupidsavacan側の既存鍵は変更していません。

- 保管先：`C:\Users\gamit\Documents\Codex\2026-11-29\github-plugin-github-openai-curated-remote\outputs\yui-riff-signing\yui-riff-workbench-release.jks`
- alias：`yui-riff-workbench-release`
- RSA 3072bit / SHA256withRSA / 有効期間10000日
- 証明書SHA-256：`9D:F7:62:A2:02:FC:E3:3B:E0:C5:1A:76:10:F6:B9:F5:9F:06:E2:46:DD:83:DB:57:4E:10:D9:5B:88:E5:32:E5`
- JKS SHA-256：`233af7f3f947638b6b98461beabeedf1c81bf1c939ab7bf92c9aafa21868b978`
- パスワード：同フォルダの`signing-password.clixml`にWindows DPAPI暗号化。鍵と秘密はGitに含めていません。

Yui側のActions Secrets登録は未完了です。Yui2357でGitHub CLIを認証後、同フォルダの`Register-GitHubSecrets.ps1`で4つの署名Secretsを登録できます。mainへのマージとSecrets登録の両方が必要です。

署名が既存のstupidsavacan版と異なるため、同じアプリIDでも既存APKへ上書きできません。既存配布版の更新には下記の旧鍵を維持します。

## 既存stupidsavacan/riff-workbench鍵の記録

2026-11-16、ユーザーの明示依頼により、用意済みのOpenJDK keytoolで署名用JKSを生成しました。

保管先：`C:\Users\gamit\Documents\Codex\2026-11-16\new-chat\outputs\riff-workbench-signing\riff-workbench-release.jks`

同フォルダのREADMEに、パスワードの暗号化保管方法、利用スクリプト、バックアップの注意を記録しています。秘密鍵とパスワードはこのGitリポジトリには含めません。

| 項目 | 内容 |
| --- | --- |
| alias | `riff-workbench-release` |
| key | RSA 3072bit |
| 証明書署名 | SHA256withRSA |
| 有効期間 | 10000日、2054-04-03まで |
| 証明書SHA-256 | `98:B0:82:F3:F1:42:46:73:60:D7:88:B7:5D:07:D0:86:E8:6E:6E:63:83:D3:F4:E9:E8:95:2D:C7:1E:41:61:76` |
| JKS SHA-256 | `371517d67b2dbb7408c753685c66b800db7abe446d2a582cef0662d5f2de5002` |
| パスワード | ランダム生成しWindows DPAPI暗号化。チャットやGitに平文保存していない |

暗号化パスワードを復号してJKSのPrivateKeyEntryを読み込めることを確認。さらにローカルの検証用JARへ署名し、`jarsigner -verify`で`jar verified`を確認しました。自己署名証明書の信頼チェーン警告はあり、APKをビルド・インストールした検証とは区別します。

DPAPIは現在のWindowsユーザーに依存します。別PCや再インストール後に備えたパスワードマネージャーと暗号化別媒体へのバックアップは未実施です。既に配布したAPKを更新する際には同じ署名鍵を使い、毎回再生成しません。Play App Signingへの登録・鍵アップロード・公開配布は今回行っていません。

## 後続の配布基盤採用

同日のTask 1-3B作業で、本鍵をRiff WorkbenchのGitHub Actions secretsへ設定しました（鍵の値はリポジトリに含めていません）。署名付きAPKの生成・証明書照合・全Web資産一致と、エミュレーターへの上書き更新を確認済みです。mainへのpushでGitHub Releaseへ掲載する手順は`android/README.md`を参照してください。Play App SigningやPlay Storeへの登録は引き続き未実施です。
