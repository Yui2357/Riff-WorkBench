# 音声・検証・Androidの実装方針 v1

2026-11-16。labは実装済み。以下の将来モジュール・型は設計契約であり、すでに本番実装されたという意味ではありません。

## 採用する境界

入力セッションは1本。Webの`getUserMedia → AudioWorklet → Worker`を継続し、現在の世代番号・目標リビジョン・転送バッファ・1件解析中の背圧・古い結果の棄却・停止時解放を維持します。PCM取得と解析と表示を分離し、表示方式の切替でマイクを作り直しません。

```mermaid
flowchart LR
  MIC[Web microphone] --> CAP[Worklet: PCM + sample clock]
  WAV[Dev WAV / synthetic provider] --> CAP
  CAP --> WORK[Worker: selected analysis strategy]
  WORK --> MONO[Mono pitch + optional strobe phase]
  WORK --> POLY[Future Poly strategy]
  MONO --> UI[React result views]
  POLY --> UI
  WORK --> EVIDENCE[Dev observer: raw JSON]
```

NeedleとStrobeは同じ単音結果を使います。現在はその両表示で位相処理を共有するWIPです。将来Polyを追加するときだけWorker内の選択戦略を導入し、重いMono／Polyの全同時実行を既定にしません。WASM化は計測でボトルネックが判明してから判断し、現時点でC++への全面移植はしません。

## データ契約

現在の`CaptureFrame`の`sampleRate/windowEnd/dropped`、`AnalysisRequest`の`generation/targetRevision`を正本とします。Androidネイティブ経路が必要になった段階で次の共通ヘッダを追加：`sessionId`、`sequence`、`firstSampleIndex`、`frameCount`、実`sampleRate`、`channelCount`、品質フラグ。時刻はサンプルカウンターを正本にし、performance時刻やAndroid monotonic clockとは別フィールドで保持。リサンプルしたら元レートと処理後レートと変換履歴を保持します。

Mono結果は現在のHz・信頼度・取得窓・処理時間・未確定理由を維持。Poly結果は`strings[]`に`stringIndex/targetMidi/frequency/cents/status`を持ち、statusは`inactive/acquiring/tracking/uncertain`を区別。エネルギー不足や倍音の曖昧さで6本分を埋めません。confidenceは校正するまで正解確率と表示しません。

設定は`settings`ストアの独立キー方針を継続。DB構造版とレコード版を混同せず、v1 fine→v2 needle+fine移行を保持。未知の未来版の保護、別タブの競合、各キー保持を移行ごとに試験。新設定の不正値はUIと読み込み境界で検証します。

## Android方式を固定する基準

第一候補は小さいJava/Kotlinホスト＋WebViewAssetLoader、ローカルHTTPSの`appassets.androidplatform.net`にReactビルドを収録する方式。`file://`で安全なコンテキストを回避する方法や、外部URLへ無条件で権限を渡す方法は採用しません。

Android runtime `RECORD_AUDIO`とWebView `RESOURCE_AUDIO_CAPTURE`の両方を処理。要求オリジンを固定し、音声以外は拒否。取消要求・画面離脱・Activity停止・画面ロックでは停止し、復帰後の自動入力開始はしません。外部リンクはWebViewの許可オリジン外へ遷移させず、外部ブラウザへ明示的に渡します。設定DBはこの固定オリジンで継続利用し、Web版とAPK版のデータが自動共有されるとは扱いません。

最小APKでAudioWorklet／Workerの動作、権限、内部音声処理の報告、停止解放、CPU・更新間隔を計測します。lab WAVのエミュレーター入力と実機を分け、機種／Android／WebView版を必ず記録。未達の場合だけOboe／AAudio取得→有界リングバッファ→共通解析のPoCへ進みます。PCMをJSON/Base64で毎フレームJSへ送る方式は初期候補から外し、転送コスト・サンプル時刻・背圧を測ったバイナリ経路を比較します。

**方式の優先順位は確定、WebViewで全実機品質を満たすとの断定は保留**です。同日後続のTask 1-3B作業で最小APKと署名配布を実装し、API35／WebView124で無音入力・権限・背景停止・更新時設定保持を確認しました。API30のWebView83は非対応のため更新案内を表示。実ギター・実機USBの性能実証は今後です。

## Poly実現性の判断

最初は指定プリセット近傍の候補へ制約した倍音テンプレート＋同時適合＋時間追跡を比較試作。候補の±50centを探索し、単純なスペクトル最大ピークや現在の単音DSP6回による見かけの6弦表示を採用しません。倍音和による基準実装と、重なりを同時に評価する方式の誤認・未確定・負荷を同じ評価セットで比較します。

先に1/2/4/6弦、各弦±5/±10cent、未発音弦、音量差、非調和性、アタック／減衰、オクターブ重なりを持つfixture manifestを拡張。録音は原注釈の不確かさと分割単位を明示し、調整用と未使用評価用を楽器・録音セッションで分離します。処理後の録音の既知シフト量を、元録音の絶対ピッチ誤差と混同しません。

合成での初期採用ゲート案：発音弦のprecision/recall各95%以上、未発音弦の誤確定1%以下、確定フレームのcent誤差中央値2以下・95百分位5以下。認識できなかったフレームは分母から除外しません。静定400ms以内を90%以上、基準端末で処理時間95百分位がhop間隔の70%未満。これらは今後のPoC用目標で、今回達成した値ではありません。実録音・実機の別評価で成立しなければ本実装へ進まず、認識範囲または方式を再検討します。

## 証拠と品質判定

生成器の信号正確性、DSP数値、ブラウザの入力経路、実描画、Android、物理系を別の試験レイヤーにします。labはJSONと画像を保存し、CIは失敗時も保存。入力波形は合成または利用許諾済みfixtureに限定し、一般ユーザーのマイクをlabが自動録音・送信する機能は作りません。

現在のlabの1cent／2centゲートは限定した定常合成ケース用です。将来のアタック／Poly／実機の目標へ無条件に流用しません。CPU使用率とWorker処理ms、窓長と応答遅延、生成レートと実入力レートも別の指標として扱います。
