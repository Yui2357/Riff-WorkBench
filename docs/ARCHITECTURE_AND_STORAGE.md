# 設計と保存形式 — v0.3.0正本

この文書のファイルパスは `project/riff-workbench/` からの相対パスです。

## 入口と責務

| ファイル／場所 | 役割 |
| --- | --- |
| `src/main.tsx` | アプリ起動・共通スタイル |
| `src/app/App.tsx` | HashRouterと設定フックの所有。設定は画面をまたいで共有 |
| `src/app/AppShell.tsx`、`routes.ts` | ナビゲーション、パンくず、タイトル、7画面と設定 |
| `src/app/useThemeSettings.ts`、`useHelpMode.ts` | テーマと共通ヘルプの復元、順序付き保存、障害状態 |
| `src/pages/MetronomePage.tsx` | メトロノームUI。純粋な時刻計算や音声エンジンとは分離 |
| `src/metronome/timing.ts`、`engine.ts` | 拍・分割・小節／Lookahead Web Audio予約、停止と解放 |
| `src/pages/TunerPage.tsx` | 入力エンジンの所有・停止、目標音の決定、表示、入力設定、共通ヘルプ |
| `src/tuner/inputEngine.ts` | getUserMedia、AudioContext、Worklet、Worker、トラックのライフサイクル |
| `public/audio/tuner-capture.js` | AudioWorkletのリングバッファ、窓のコピー、取得時刻、常にゼロの出力 |
| `src/tuner/pitch.worker.ts` | WorkerでDSPとPitchTrackerを実行 |
| `src/tuner/dsp.ts` | ReactやAudioContextに依存しない周波数推定 |
| `src/tuner/tracker.ts` | 複数フレーム統合、平滑化、急な変化・古い結果の処理 |
| `src/tuner/music.ts` | MIDI・周波数・音名・cent、クロマチック目標のヒステリシス |
| `src/tuner/settings.ts` | 9初期プリセット、カスタムCRUDの純粋処理、保存値の検証 |
| `src/tuner/TunerDisplay.tsx` | ニードルとファイン。音程とインジケーターの同一データ契約 |
| `src/tuner/AnalysisSettings.tsx`、`PresetEditor.tsx` | 共通解析選択とカスタム編集 |
| `src/data/*Repository.ts` | IndexedDB。UIから独立 |
| `src/styles/theme.css`、`app.css`、`metronome.css`、`tuner.css` | テーマと表示 |

## 音声入力

ユーザー操作 → AudioContext.resume → getUserMedia → MediaStreamAudioSource → AudioWorklet → Worker → React表示、という一つの入力セッションです。Workletの出力はゼロ、さらにGain=0を通して接続します。入力音はスピーカーへ返しません。

Workletは取り込み・コピー・時刻付与だけを行い、FFTや倍音フィットはWorkerで計算します。1件の解析要求を送り、完了通知まで次の送信を待つ方式です。待機中も新しい入力でリングバッファを更新し、古い窓をキューに溜めません。

`acquiredAt`は窓中央、`windowEnd`は窓終端のAudioContext時刻、`processingMs`はWorker処理経過時間です。窓終端から240msを超える結果は表示しません。処理待ち240ms超で表示を消し、2秒超の停止では入力を終了して再開を案内します。画面離脱・非表示・pagehide・中断では停止し、自動再開しません。世代番号と開始トークンで古い非同期結果を拒否します。

停止はtrack.stop、ノードdisconnect、ポートclose、Worker.terminate、タイマー解除、AudioContext.closeを行います。別の表示方式を追加する場合もマイク入力を増やさないことが重要です。

## 周波数推定

MPM系のNSDFをFFTで高速計算し、周期ピークを放物線補間、下位周期候補と倍音を検証し、Hann窓の局所倍音フィットを行います。単純なFFT最大ビン方式ではありません。信頼度0.8未満は確定しません。信頼度は校正された正解確率ではありません。

| 項目 | 標準 | 高精度 |
| --- | --- | --- |
| 窓長 | sampleRate×0.075以上の最小2冪 | sampleRate×0.15以上の最小2冪 |
| 48kHz | 4096 / 85.33ms | 8192 / 170.67ms |
| 更新要求 | 約32ms | 約50ms |
| 周期補間 | 主周期 | 複数周期も統合 |
| 局所フィット | 最大3倍音、17反復 | 最大6倍音、23反復 |
| 前後半整合 | なし | 半窓の周期差等を検証 |
| フレーム統合 | 直近2フレーム幾何平均 | 最大3フレーム中央値 |
| 対数平滑化alpha | 0.8 | 0.7 |

コード上の受付は8〜192kHz、定量マトリクスで検証したのは32/44.1/48/96kHzです。主要検出対象はC2〜E5、追加単体試験でE6も扱います。単音用で、和音の各弦を分離しません。

目標Hz=`440*2^((MIDI-69)/12)`、cent=`1200*log2(検出Hz/目標Hz)`。クロマチックは現在の半音中心から±55centを超えたら切り替えます。プリセットは選択弦のMIDIを固定目標にします。

## IndexedDB

DB名 `riff-workbench`、DB構造バージョン **1**、ストアは `settings` 一つ。DB構造版とレコードの版は別です。

| キー | 保存値 |
| --- | --- |
| `app` | `{version:1, theme:'dark'|'light'|'system'}` |
| `help-mode` | `{version:1, enabled:boolean}` |
| `metronome` | `{version:1, settings:MetronomeSettings}`。正確な項目は`src/metronome/settings.ts` |
| `tuner` | `{version:1, settings:TunerSettings}` |

v0.3.0のチューナー設定：

```ts
interface TunerSettings {
  targetMode: 'chromatic' | 'preset'
  presetId: string
  stringIndex: number // 0=6弦、5=1弦
  view: 'needle' | 'fine' // これは表示の詳細度。ストロボの種類ではない
  analysisMode: 'standard' | 'precise'
  customPresets: { id: string; name: string; notes: number[] }[]
  deviceId: string
}
```

既定値はchromatic / standard-e / 0 / needle / standard / [] / 空deviceId。カスタムは最大32件、名前1〜40文字、6つの整数MIDI（36〜88）、`custom-...` IDと重複を検証します。初期プリセットは編集・削除不可です。

停止／再生中、音声波形、測定結果を保存しません。未知の版・不正なレコードは読み込みエラーとして元データを保持し、明示的な復旧操作を提供します。画面で選んだ値は順序付きで書き込み、トランザクション完了後に保存済みと表示します。他のキーをクリアしてはいけません。

将来、チューナーの種類を増やすなら、`view`を単純に`strobe`へ置換しないでください。旧fineを維持しつつ種類／詳細度を分け、旧レコードと未来のレコードの扱いをテストしてください。

## 検証ファイル

自動テストは`tests/`の12ファイル299件。`tunerSignals.ts`は信号ヘルパーです。既存107件とチューナー追加分を含みます。

`qa/tuner.html`は開発専用の合成MediaStream供給口だけを置き換える検証画面です。製品と同じWorklet／Worker／DSPを通します。`qa/responsive.html`は表示枠検証、`qa/audio.html`はメトロノームのPCMとOfflineAudioContext検証です。本番エントリにQAを読み込ませません。

`TUNER_EVALUATE=1 npm test -- tests/tunerEvaluation.test.ts`で元の精度評価JSON/CSVを再生成できます。過去の証拠を残す場合はコピーで実行し、原本のデータを不用意に上書きしないでください。
