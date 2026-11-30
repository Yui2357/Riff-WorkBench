# Virtual Guitar Lab

開発専用の信号生成・再生・Chromium自動判定基盤です。本番DSP・Worklet・Worker・React画面は変更していません。

## 実行

アプリの`project/riff-workbench`内で：

```sh
npm ci
npm --prefix lab ci
npm --prefix lab exec playwright install chromium
npm --prefix lab test
npm run build
npm --prefix lab run browser
```

Linuxの初回は`npm --prefix lab exec playwright install --with-deps chromium`を使います。lab専用のPlaywright依存は本番アプリの依存関係から分離しています。

runnerは127.0.0.1:5183にViteを起動し、終了時に停止します。ポートが使用中なら失敗し、他のサーバーを流用しません。`LAB_PORT`、`LAB_OUTPUT`でポートと結果保存先を指定できます。結果は`lab/results/latest/`（Git対象外）。Windowsで今回取得した証拠はリポジトリルートの`verification/virtual-guitar-lab/windows/`へ保存しています。CIでは失敗時も30日間のartifactとして保存します。長期保存が必要な採用結果はverificationへコピーしてコミットしてください。

## 手動lab

`npm run dev -- --host 127.0.0.1`で表示されるURLの`/qa/guitar-lab.html#/tools/tuner`を開きます。信号・centを指定して「試験信号を準備・更新」、次に製品画面の「入力を開始」を押します。実マイクは使わず、信号をMediaStreamに供給します。更新により無音・ノイズへの切り替えも可能です。スピーカーへは出力しません。「JSONを保存」で測定・実描画・資源の情報を取得します。

`source=chromium`はrunner専用です。ブラウザ起動時にWAV入力を指定しないまま手動で使用すると、通常のマイク許可を要求します。このモードではlabはマイク取得を観測するだけで、偽の測定値を注入しません。

## 判定と限界

- 正解値は製品の音程計算を呼ばない独立した解析式から生成。PCM16 WAV、サンプルレート、生成条件、SHA-256をmanifestへ記録します。
- 固定目標で通常・高精度を検証。accuracyケースは20フレームの確定率80%以上、確定フレーム12以上、絶対誤差中央値1cent以下・95百分位2cent以下、表示誤差2cent以下を要求します。
- ストロボはWorkerの実位相差とDOMに描画した累積位置の両方で方向を判定。表示切り替えで入力リクエスト・Workerが増えず、停止でTrack／Context／Capture／Workerが解放されることも要求します。
- 位相の再取得は原点が変わるため、実描画の方向は同じepoch内で比較します。WAVは30秒・非ループ入力で、観測中にループ境界を入れません。
- 無音・ノイズは確定音高を出さないことを要求。60Hzハムと減衰は**性能の観測用**です。`gate: characterize`の`pass`は試験経路が完了した意味で、精度合格ではありません。
- 信号の生成側サンプルレートと、AudioContextが実際に使うサンプルレートは別々に記録します。44.1kHzファイルが48kHz入力へ変換される場合もあります。
- 入力取得後の安定区間を評価し、アタック応答時間や絶対エンドツーエンド遅延の合格を主張しません。Worker時刻とperformance時刻は別時計です。
- 非周期ノイズは固定seedの一例。実ギター・権限ダイアログ・USB・Android・多声音・長時間安定性を保証しません。
- labと製品のDBは別名です。本番ビルドはindex.htmlのみを入口とし、labがdistへ混入していないこともrunnerで確認します。

設計判断と今後の拡張はルートの`docs/LAB_INDEPENDENT_AUDIT.md`、`docs/ARCHITECTURE_V1.md`、`docs/IMPLEMENTATION_ROADMAP.md`を参照してください。

`npm --prefix lab run strobe`でTask 1-3Bの追加6シナリオ（実位相シーケンス、移行、未来版保護、鮮度・離脱、分離した描画時計試験）を実行します。証拠は`lab/results/strobe/`に保存されます。
