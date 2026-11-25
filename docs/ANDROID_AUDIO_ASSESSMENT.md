# APKでAndroid標準の音声機能を使う優位性

調査日：2026-11-16。結論は、**音声入力の制御・診断はネイティブAPIを使う利点がある。一方、今回再現した60Hzの音程誤差はPCM解析の問題なので、ネイティブ化だけでは直らない**、です。今回は共通DSPを改善し、入力エンジンをJava/C++へ置き換える変更はしていません。

## 使う価値がある機能

| Android機能 | 現在のWebView入力より有利になる点 | 条件・未検証事項 |
| --- | --- | --- |
| AudioRecord + UNPROCESSED | 入力ソースを選び、機器側の音声処理を避ける経路を要求できる | 未対応端末ではDEFAULTと同じ動作。対応プロパティと実測の両方が必要 |
| AudioRecordの経路API | 入力機器の希望指定、実際に使われた機器、経路変更を直接扱える。USB診断に有用 | 希望デバイスと実デバイスは同じとは限らない。実機USBでの確認が必要 |
| AudioRecord.getTimestamp | 取得フレーム数と時刻を用いた遅延・欠落診断ができる | タイムスタンプを取得できない場合もある。ADCの絶対精度の保証ではない |
| Oboe / AAudio | 低遅延モード、バッファ、コールバック処理を制御する候補 | 現在の端末でWeb Audioより速いとの実測はしていない。JSへのPCM転送も含めて測る必要がある |

これらは公式API上の能力です。本アプリの実機で精度・遅延が何%改善するかを確認したという意味ではありません。

根拠：UNPROCESSEDは未対応時にDEFAULTへフォールバックすると定義されています。[AudioSource](https://developer.android.com/reference/android/media/MediaRecorder.AudioSource)、[対応確認プロパティ](https://developer.android.com/reference/android/media/AudioManager#PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED)

希望経路と実際の経路は区別し、取得タイムスタンプは利用可否を確認して扱います。[AudioRecord](https://developer.android.com/reference/android/media/AudioRecord)

OboeはAAudio等を包み、低遅延設定や機種固有の調整を提供します。入力を含む本アプリでの優位性はPoCで測るべきものです。[Androidの低遅延音声ガイド](https://developer.android.com/games/sdk/oboe/low-latency-audio)

## NoiseSuppressorを既定採用しない理由

Android標準のNoiseSuppressorは背景雑音を減らす前処理で、主に音声通話用途と説明されています。端末が実装していなければ生成できません。[公式説明](https://developer.android.com/reference/android/media/audiofx/NoiseSuppressor)、[AOSP実装と説明](https://raw.githubusercontent.com/aosp-mirror/platform_frameworks_base/master/media/java/android/media/audiofx/NoiseSuppressor.java)

**本アプリについての判断：** ギターの弱い基音、倍音、減衰、微小cent変化、ストロボの位相を保つかは未検証です。そのため「標準機能だからチューナーにも高精度」とは判断せず、既定ONにしていません。採用するなら未加工と処理済みを同じ信号で比較し、cent誤差・誤音名・未確定率・位相・遅延を全て測ります。ノイズ低減量だけでは選定しません。

## 推奨する次のPoC

1. 最小のAudioRecord入力でUNPROCESSEDの対応、実経路、実フォーマット、フレーム時刻、バッファ欠落を記録。
2. 現在のWebView入力と、同じ端末・同じ電気的入力条件で比較。仮想PCMだけの成功をマイク／ADCの品質改善と混同しない。
3. PCMは有界リングバッファとバイナリ転送を検証し、世代番号・サンプル時刻・背圧・停止時解放を現在の共通DSP契約に合わせる。1窓ごとのJSON/Base64転送は避ける。
4. AudioRecordで必要品質を満たせなければOboeを比較する。最初からUI・音程解析を全てネイティブへ書き直さない。

採用ゲートは、cent誤差・誤音名が非劣化、遅延／欠落／入力制御のいずれかに測定可能な利点、低性能端末で更新間隔内に処理、権限・切断・背景停止の回帰なし、とします。新しいネイティブライブラリはその比較結果を受けて選びます。

現在のWebViewはechoCancellation／noiseSuppression／autoGainControlをOFF要求し、報告された実設定を扱っています。これは全端末で完全な未加工入力を保証するものではなく、この点にネイティブ入力を調べる価値があります。
