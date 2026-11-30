# Virtual Guitar Test Bench 提案の独立検証

2026-11-16。指定チャット`6afa2cfc-0d64-83ee-b5e7-231f27afcea2`（「開発状況報告」）の最終提案と、その直前のロードマップ／技術設計提案を読み、現行ソース・公式資料・実行結果と照合しました。第三者機関の認証を意味するものではありません。

## 判定

**修正条件付きで採用可能。修正した最小構成を実装しました。** 仮想音声だけで全実機性能を保証する解釈、および実現性未確認のポリフォニック完成を前提にする解釈は採用しません。

| 提案 | 問題・修正 | 採用結果 |
| --- | --- | --- |
| 数学的ギター・Karplus–Strong | 遅延線の整数化・フィルタで実際の基本周波数が指定値からずれる。指定centを無条件に正解にすると循環評価になる | 今回は解析式による倍音PCMとアタック／減衰を採用。独立したゼロ交差測定で生成周波数を検証。物理撥弦モデルは後段の観測用 |
| 実録音をcent加工 | 元録音自体の揺れ・ラベル精度・弦間漏れ・加工歪みがある。加工量だけでは440Hz基準の絶対正解にならない | 元注釈・原音・変換・ライセンス・不確かさをmanifestに残す設計。今回の自動ダウンロードや再配布は行わない |
| Chromium WAVマイク | 実際に利用可能。ただし起動時にファイルを固定し、既定はループ。ブラウザ側でレート変換や音声処理が入り得る | ケースごとにブラウザを新規起動。PCM16とSHA-256を記録。製品のマイク取得→Worklet→Workerを通す。入力実設定と実Contextレートも保存 |
| Source交換API | 現在の`TunerInputEngine`に依存注入の境界が既に存在。将来設計のためだけに本番へ新しい音源選択を足す必要はない | dev専用入口で入力提供のみ交換。本番のDSP・入力管理は変更しない。native Chromiumモードは本来のgetUserMediaへ委譲 |
| ストロボ判定 | 周波数が合うだけでは描画方向・位相整合・逆流錯視を検証できない | Worker位相差、実rAFの累積位置・SVG変換を保存し方向を検証。動き抑制の静止と偏差表示も確認 |
| Androidエミュレーター | ホストマイク入力はあるが既定OFF。仮想ケーブルの経路、ホストの権限、エミュレーター音声処理は別途実証が必要 | Web側を先行。Android・物理USB・OS割り込みを試験済みと扱わない |
| 6弦を合成してPoly検証 | 音源を作れることと6弦を識別できることは別。E2倍音とE4などの重なりは識別不能な条件もある | Polyの実装可能性は別ゲート。単音6回実行をPoly実装と呼ばない。未発音・不確かを明示する |
| JSON証拠とlab | 一時領域だけでは証拠を失う。成功フレームだけの集計は未確定率を隠す | 全測定を保存し、確定率と誤差を別記。採用証拠をGitに保存。CIは失敗時もartifact保存 |

## 変更範囲

WIPストロボ版を親に`feat/virtual-guitar-lab`を作成。`main`は正本のままです。`project/riff-workbench/lab/`、`qa/guitar-lab.html`、`qa/guitar-lab.js`、管理用文書とCIを追加。Playwrightはlab専用開発依存として分離し、製品`src/`・`public/audio/`・既存テストを変更していません。

音声を加工した測定値や期待値をWorkerへ注入せず、期待値は製品の`music.ts`／`dsp.ts`を呼ばない信号生成側で保持します。labは測定メッセージを観測するだけです。lab用DBを分離し、表示切替で入力セッションを増やさず、停止時には合成入力側も解放します。

## 今回の検証

Windows／Node24／Chromium159。10種類のWAV×標準／高精度で20シナリオ、対話型合成入力の開始・信号更新・無音・停止も成功。精度ゲート12シナリオは全て合格し、今回の95百分位絶対誤差の最大値は約0.150cent。これは限定した合成入力の安定区間20フレームの値で、物理精度の保証ではありません。

無音・固定seedノイズ4シナリオでは確定音高0件。ストロボの正負の位相差と実描画方向、同一入力セッション、資源解放、PC・390pxモバイル・動き抑制を確認。生成器の独立試験3件成功。本番ビルドにはlab識別子を含まないことを確認しました。

**観測により実際に見つかった制約：** C2に60Hzを加えた標準モードでは、観測区間の誤差中央値が約6.69cent、95百分位約10.17cent。高精度側は確定率10%でした。これらは`gate: characterize`として観測のみで、精度合格とはしていません。性能改善タスクD/F/G/Rの入力証拠にします。減衰ケースでも高精度側の確定率低下を記録しています。

証拠：`verification/virtual-guitar-lab/windows/summary.json`、各ケースのJSON、WAV再生成用manifest、スクリーンショット。過去ログと今回ログを区別しています。

今回未検証：実録音、実機マイク・USB、Android APK／エミュレーター入力、権限ダイアログ、全ブラウザ、長時間、ポリフォニック、絶対的な入力→表示遅延。lab導入成功はTask 1-3Bの最終監査完了を意味しません。

## 一次資料

- [Chromiumのfake WAV入力の実装](https://chromium.googlesource.com/chromium/src/+/10300ac7da93a7e322274f1e/media/audio/fake_audio_input_stream.cc)：WAVとループ／noloopの選択。
- [Android Emulatorの拡張コントロール](https://developer.android.com/studio/run/emulator-extended-controls)：ホストマイク設定。
- [Android WebViewAssetLoader](https://developer.android.com/develop/ui/views/layout/webapps/load-local-content)：ローカル資産をHTTP(S)オリジンで扱う方式。
- [Android PermissionRequest](https://developer.android.com/reference/android/webkit/PermissionRequest)：WebView側音声権限要求。
- [Klapuri 2006のMultiple F0論文](https://archives.ismir.net/ismir2006/paper/000125.pdf)：倍音和・反復除去・同時推定の研究上の候補。採用コードの性能保証ではない。
- [Android app signing](https://developer.android.com/studio/publish/app-signing)：署名鍵・upload key・app signing keyの区別。

## Linux CIでの再検証

最終実装コミット`279bdd2`を[GitHub Actions](https://github.com/stupidsavacan/riff-workbench/actions/runs/43793053826)で実行し、既存531件・生成器3件・ブラウザ20シナリオ・対話型入力・ビルド除外チェックがすべて成功しました。CI artifactに加え、全JSONと画像を`verification/virtual-guitar-lab/linux-ci/`へ恒久保存しました。WindowsとLinuxのデータは分けて保持しています。
