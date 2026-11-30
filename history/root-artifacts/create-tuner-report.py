from pathlib import Path
import json, statistics, hashlib, zipfile

root = Path('/workspace/scratch/ff92c8e67ede/task-1-3a/riff-workbench')
qa = root / 'qa/task-1-3a'
data = json.loads((qa / 'pitch-evaluation.json').read_text())
commands = json.loads((qa / 'command-results.json').read_text())
evidence = json.loads((qa / 'browser-evidence.json').read_text())
mode_names = {'standard': '標準', 'precise': '高精度'}
summary = '\n'.join(f"| {mode_names[r['mode']]} | {r['detected']}/{r['frames']} | {r['rejected']} | {r['medianAbsErrorCents']:.4f} | {r['p95AbsErrorCents']:.4f} | {r['maxAbsErrorCents']:.4f} | {r['medianAbsoluteDeviationCents']:.4f} | {r['outliersOver5Cents']} |" for r in data['summary'])
profiles = '\n'.join(f"| {mode_names[r['mode']]} | {r['profile']} | {r['detected']}/{r['frames']} | {r['medianAbsErrorCents']:.4f} | {r['p95AbsErrorCents']:.4f} |" for r in data['grouped'])
processing = '\n'.join(f"| {mode_names[r['mode']]} | {r['processingMedianMs']:.3f} | {r['processingP95Ms']:.3f} | {r['processingMaxMs']:.3f} |" for r in data['summary'])
command_table = '\n'.join(f"| `{r['command']}` | {r['passed'] if r['passed'] is not None else '—'} | {r['failed'] if r['failed'] is not None else '—'} | {r['exitCode']} | {r['seconds']:.3f} | `{r['log']}` |" for r in commands['commands'])
notes = {36:'C2',38:'D2',40:'E2',45:'A2',50:'D3',55:'G3',59:'B3',64:'E4',76:'E5'}
pitch_rows = []
for midi, name in notes.items():
    hz = 440 * 2 ** ((midi - 69) / 12)
    row = [name, f'{hz:.6f}']
    for mode in ['standard','precise']:
        rows = [r for r in data['rows'] if r['mode']==mode and r['sampleRate']==48000 and r['midi']==midi and r['detune']==0 and r['profile']=='sine']
        row.extend([f"{statistics.median(r['estimated'] for r in rows):.6f}", f"{statistics.median(r['errorCents'] for r in rows):+.4f}"])
    pitch_rows.append('| ' + ' | '.join(row) + ' |')
pitch_table = '\n'.join(pitch_rows)
temporal = []
for mode in ['standard','precise']:
    values = sorted(g['standardDeviationCents'] for g in data['temporalGroups'] if g['key'].startswith(mode + '/') and g['samples']==3)
    temporal.append(f"| {mode_names[mode]} | {len(values)} | {statistics.median(values):.4f} | {values[int((len(values)-1)*.95)]:.4f} |")
temporal_table = '\n'.join(temporal)

report = f'''# REVIEW_TASK_1-3A — Riff Workbench v0.3.0

作成日：2026-11-13。対象はTask 1-3Aのニードルチューナーです。Task 1-3Bのストロボ表示および後続機能は実装していません。第三者による今回の監査は未実施です。

実装・自動検証・合成入力を使ったブラウザ検証を実施しました。新規展開先で **299件成功・0件失敗**、型チェックと本番ビルドも成功しました。実機マイクの精度、USB機器、実機モバイル等は未検証です。追加撮影と最終コンソール取得には検証ブラウザのアクセス制約がありました。

## 1. 継承元と変更範囲

唯一の実装ベースは提供された `riff-workbench-task-1-2-final.zip`（v0.2.2）です。

- ベースZIPのSHA-256：`413e232ac2e65f2551e8f0308edc0ca321cbf57bae033194200a569a1a1d3e40`
- ベースの97ファイルを保持。既存の6テストファイル・107件を変更せずに継承しました。
- メトロノームのエンジン、時刻計算、設定、保存リポジトリ、メトロノーム画面、既存テーマCSS・共通CSSは変更していません。
- React / TypeScript / Vite、HashRouter、7画面と設定、共通ヘルプを維持しています。
- ZIPにはGit履歴がありません。コミットIDはありません。

差分の一覧は `qa/task-1-3a/base-comparison.json`、検証したソースのハッシュは `qa/task-1-3a/source-manifest.json` を参照してください。

## 2. 実装した機能

- ユーザー操作による音声入力の開始・停止、入力デバイスの列挙・選択・切り替え。
- 権限拒否・失効、デバイス切断、ミュート、AudioContext中断、画面離脱時の処理。
- C2〜E5を含む単音の基本周波数検出。追加の単体試験ではE6も確認しました。
- 標準／高精度解析。アプリ設定とチューナー内の両方から変更できます。
- 通常の針表示、ファイン表示、実centに連動する緑の四角、範囲外表示。
- クロマチック判定と、選択弦の周波数を目標にするプリセット判定。
- 指定された9種類の初期プリセット、オリジナルプリセットの作成・保存・選択・編集・削除。
- 共通ヘルプ、ダーク／ライト／システムテーマ、レスポンシブ表示、設定の保存・復元。

入力音声の録音・保存・外部送信はありません。入力音をスピーカーへ返しません。再訪やリロードでマイクは自動起動しません。

## 3. 音程検出方式の比較と採用理由

| 方式 | 検討した性質 | 今回の判断 |
| --- | --- | --- |
| YIN | 差分関数の累積平均正規化と閾値・補間で周期候補を選ぶ | 有力な候補。今回の実装はYINそのものではありません |
| McLeod Pitch Method（MPM） | 正規化した相関／差分から周期とclarityを得られる。FFTによる効率化と補間が可能 | 周期候補と信頼度の中核に採用 |
| 生の自己相関 | 実装は単純。窓端の重なりや振幅変化が候補比較に影響する | 正規化・補間を加えた方式を採用 |
| FFT最大ピーク | 強い倍音を基本周波数と誤認する可能性がある | 採用していません |
| 倍音の周波数領域解析 | 基音以外の情報を使える一方、欠けた倍音・ノイズの影響を受ける | 周期候補の検証と連続周波数の局所フィットに併用 |

この比較は一次資料と方式の性質に基づく設計検討です。YIN等の別実装を同一条件で走らせた性能順位を主張するものではありません。実測比較は、採用した複合方式の標準／高精度です。

採用方式は **FFTで計算するNSDF（MPM系）＋放物線補間＋倍音整合確認＋Hann窓を使う局所的な倍音フィット** です。FFTは自己相関の高速計算に使用します。最大FFTビンを音名に変換する方式ではありません。

処理の流れ：

1. RMS・ピーク・クリッピングを計算。不正値、無音、入力不足を除外します。
2. 平均値を除去し、2倍以上のゼロパディングをしたFFT／逆FFTで線形自己相関を求めます。
3. 重なり区間のエネルギーで正規化したNSDFから、60〜1400 Hzの周期候補を選びます。clarityが0.8未満なら確定しません。
4. 相関ピークを補間します。1/2・1/3の候補について、実際に下位の倍音成分がある場合だけ検討し、強い第2倍音等による誤判定を抑えます。
5. 周期候補の周辺±3.5%で、Hann窓の複数倍音成分のエネルギーを連続周波数で探索します。
6. 高精度では複数周期の補間ピークを統合し、窓の前半・後半の整合性も確認します。
7. 複数フレームを統合し、対数周波数で平滑化します。大きな音程変化では履歴を初期化します。

信頼度はNSDF由来の周期性の指標で、正解確率を校正した値ではありません。偶数倍音しか存在しない信号から元の低い基音を一意に復元することは保証できません。プリセットの目標音でDSPの結果を無理にオクターブ補正していません。

## 4. 標準と高精度の実際の違い

| 処理 | 標準 | 高精度 |
| --- | --- | --- |
| 解析窓 | sampleRate×0.075以上の最小2冪 | sampleRate×0.15以上の最小2冪 |
| 48 kHz時 | 4096サンプル・85.33 ms | 8192サンプル・170.67 ms |
| 更新要求 | 約32 ms | 約50 ms |
| 相関補間 | 主要周期の放物線補間 | 主要周期に加え、最大8倍周期までの利用可能なピークを重み付け統合 |
| 局所倍音フィット | 最大3倍音・17反復 | 最大6倍音・23反復 |
| 前後半の確認 | なし | 半窓の周期が18 cent超ずれる等の場合は確定を見送る |
| フレーム統合 | 直近2フレームの幾何平均 | 最大3フレームの中央値（取得開始時は2フレームで初回確定） |
| 対数平滑化の新規値の比率 | 0.8 | 0.7 |

両モードに補間があります。高精度を単なる更新間隔の変更で実装していません。0.3 centの微細な変化に追従し、固定の不感帯で測定値を丸めないことも単体試験で確認しました。

| サンプルレート | 標準の窓 | 高精度の窓 |
| --- | --- | --- |
| 32,000 Hz | 4096 / 128.00 ms | 8192 / 256.00 ms |
| 44,100 Hz | 4096 / 92.88 ms | 8192 / 185.76 ms |
| 48,000 Hz | 4096 / 85.33 ms | 8192 / 170.67 ms |
| 96,000 Hz | 8192 / 85.33 ms | 16384 / 170.67 ms |

コードの受付範囲は8〜192 kHzです。今回の精度マトリクスで検証したのは上記4レートです。その他のレートや実機のクロック精度は未検証です。ブラウザ内の入力経路では44.1 kHzを観測しました。

## 5. 音声入力・処理スレッド・リソース管理

```mermaid
flowchart TD
  A["MediaStream入力"] --> B["AudioWorklet：リングバッファと時刻付与"]
  B --> C["Worker：音程解析と平滑化"]
  C --> D["React：針・数値・状態表示"]
  B --> E["常にゼロの出力＋Gain 0"]
```

AudioWorkletは取り込み・コピー・時刻付与のみを行い、FFT等は専用Workerで処理します。Reactの描画時刻を音声取得時刻として使いません。Worker／AudioWorkletに対応しない環境では、開始時に説明を表示します。

- 入力開始の操作中にAudioContextを作成・resumeし、getUserMediaを呼び出します。
- echoCancellation、noiseSuppression、autoGainControlは`ideal: false`、1チャンネルは`ideal: 1`を要求します。
- 画面には`getSettings()`が報告した値を表示し、未報告は「未報告」とします。ONが報告された音声処理は警告します。報告値も機器の絶対精度の測定値ではありません。
- デバイスIDは選択時の識別に使用します。ラベルが取得できない場合は「音声入力 n（名称未取得）」です。機材の種類や製品名は推測しません。
- 明示したデバイスが見つからない場合は保存選択を既定へ戻し、再開操作を案内します。既定の入力自体がない場合は、機器がない旨を表示します。
- デバイス変更時は既存入力を停止し、新しいセッションを開始します。世代番号で古い非同期結果を無視します。遅れて許可された古いストリームも停止します。
- 終了時は全track.stop、ノードのdisconnect、ポートclose、Worker.terminate、監視タイマー解除、AudioContext.closeを行います。
- trackのended/mute/unmute、devicechange、利用可能ならPermissions APIの権限変更、contextの状態変更を監視します。
- 画面離脱・pagehide・非表示では停止し、自動再開しない方針です。今回、検証ブラウザのタブ追加では非表示イベントを確認できず、実際のバックグラウンド動作は未検証です。

### 負荷と鮮度

Workletは1件送った後、処理完了の通知まで次の送信を待ちます。待機中もリングバッファを更新し、古い窓を順に貯めません。復帰時には新しい窓を送ります。間引いた回数を表示します。

窓終端から240 msを超える結果は表示しません。処理時間が更新要求間隔の70%を超える状態の蓄積、またはフレームの大量間引きで負荷を通知します。処理待ち240 ms超で測定表示を消し、2秒超の停止では入力を終了して標準モードでの再開を案内します。

WASMは採用していません。今回の実測でWorkerに分離したJavaScriptの処理時間を評価し、保守しやすい実装にしました。処理時間の最大値は後述の通り大きくなる場合があり、すべての端末で高精度モードの更新間隔を守れるという保証はありません。

## 6. 音程・時刻・表示の計算

12平均律、A4=440 Hz固定です。

- 目標周波数：`440 × 2^((MIDI − 69) / 12)`
- 検出音のMIDI値：`69 + 12 × log2(検出Hz / 440)`
- cent偏差：`1200 × log2(検出Hz / 目標Hz)`

検出周波数、目標周波数、音名／オクターブ、cent、信頼度、取得時刻を別フィールドで扱います。`acquiredAt`は解析窓中央、`windowEnd`は窓終端のAudioContext時刻（秒）です。`processingMs`はWorker内の経過時間です。平滑化には過去フレームの情報も含まれます。

クロマチックは最も近い半音を初期目標とし、境界の振動を抑えるため現在の半音中心から±55 centを超えると切り替えます。対象弦の選択は不要です。プリセットは手動選択した弦のMIDI値を目標とし、自動音名判定とは分離しています。

針の角度は`clamp(cent, −50, +50) × 1.1度`。ファインの位置は`clamp(cent, −50, +50) + 50`パーセントです。上部cent、四角内のcent、四角の位置は同じフィルタ後の測定値を使います。数値は小数第1位、位置は丸め前の値です。表示上の負のゼロは0.0に正規化します。

無音、入力不足、信頼度不足、古い結果では音名・針・四角を消し、未検出状態を表示します。±50 cent超は端へ固定し、矢印と「範囲外」を表示します。中央の「合っています」は±2 centです。色だけでなく「低い／高い」と方向でも区別します。

## 7. プリセットとIndexedDB

Standard E、Half Step Down、D Standard、Drop D、Drop C♯、Drop C、DADGAD、Open D、Open Gの各6音を指定通りのMIDI値で登録しています。Half Step Downは♭表記、その他の変化音は♯表記です。異名同音による周波数差はありません。

オリジナルは名前1〜40文字、6弦分の整数MIDI、C2〜E6、IDの形式と重複を検証します。最大32件です。初期プリセットIDの編集・削除は拒否します。削除確認時の対象を保持し、確認中に選択を変えても別のプリセットを削除しません。

DBは既存の`riff-workbench`、バージョン1、`settings`ストアのままです。**新しいキー`tuner`**に`{{version: 1, settings: ...}}`を保存します。単一の設定レコードのため既存ストアを再利用し、DBの構造変更・移行を不要にしました。

保存項目は調律モード、プリセットID、弦、通常／ファイン、高精度／標準、オリジナルプリセット、入力デバイスIDです。入力中かどうかや測定音声は保存しません。既存の`app`、`metronome`、`help-mode`を読み替えたり削除したりしません。

未知の版や不正な値は自動上書きせず、このタブの初期設定で操作し、警告と明示的な保存し直しを提供します。通常の変更は順序付きで保存し、トランザクション完了後に保存済みとします。レコードに版があるので、将来の表示方式の追加時にチューナーのレコードだけを拡張できます。

## 8. 合成信号による精度評価

実行記録：`qa/task-1-3a/pitch-evaluation.json`、全窓の生データ：同名CSV。これは **合成Float32信号に対する計算精度** であり、実機のマイク・ADC・スピーカー・ギターの精度ではありません。

条件は4サンプルレート×9音（C2/D2/E2/A2/D3/G3/B3/E4/E5）×3偏差（−37/0/+23.4 cent）×3プロファイル×3位相・開始位置、各モード972窓、合計1944窓です。乱数は固定シードで再現します。独立した実機録音の反復試験ではありません。

| プロファイル | 合成成分の振幅 | 白色ノイズ振幅 |
| --- | --- | --- |
| sine | 基音0.4 | 0 |
| weak-fundamental | 基音0.02、第2倍音0.32、第3倍音0.2、第4倍音0.1 | 0.015 |
| noisy | 基音0.2、第2倍音0.12、第3倍音0.08 | 0.12 |

追加単体試験では、基音欠落、第2倍音優勢、無音、非周期ノイズ、入力不足、クリッピング、E6等も検査しています。

### 全条件

誤差は「推定周波数と既知の生成周波数」の差です。以下は平滑化前の1窓推定の評価です。

| モード | 検出数 | 未確定 | 絶対誤差中央値 cent | P95 cent | 最大 cent | 符号付き誤差のMAD cent | 5 cent超の外れ値 |
| --- | --- | --- | --- | --- | --- | --- | --- |
{summary}

外れ値率は検出できた窓を分母として両モード0%です。未確定26窓は外れ値から除外し、別に計上しています。両方が検出できた同じ946窓だけの比較でも、絶対誤差中央値は標準0.0162、高精度0.0035 cent、P95は0.5266／0.2129 centでした。

| モード | 条件 | 検出数 | 絶対誤差中央値 cent | P95 cent |
| --- | --- | --- | --- | --- |
{profiles}

高精度の未確定はノイズ条件26/324（約8.0%）です。D2で2、A2で6、D3で9、G3で3、E4で6窓でした。高精度は値の揺れを抑える一方、前後半の整合確認で確定を見送る場合があります。表示の連続性や速い変化を優先する場合は標準が有利です。

### 基準周波数と推定例

48 kHz、偏差0、sine、3位相の中央値です。Hzの表示桁は評価結果の記録用で、実機の精度保証ではありません。

| 音 | 既知Hz | 標準の推定Hz | 誤差cent | 高精度の推定Hz | 誤差cent |
| --- | --- | --- | --- | --- | --- |
{pitch_table}

### ばらつき

同一条件の3位相・開始位置での誤差の標準偏差を集計しました。3窓すべて検出できた条件を使います。母集団や実機の信頼区間を表すものではありません。

| モード | 対象条件数 | SDの中央値 cent | SDのP95 cent |
| --- | --- | --- | --- |
{temporal_table}

## 9. 処理時間・応答遅延

Node {commands['node']}、単独評価コマンドでの壁時計時間です。FFT・倍音フィット・高精度の半窓確認を含み、機種やOSスケジューリングに依存します。

| モード | 処理中央値 ms | P95 ms | 最大 ms |
| --- | --- | --- | --- |
{processing}

高精度では一過性の203 msの処理時間も観測しました。平均的な時間だけで更新間隔を保証できません。実運用では送信待ちによる間引き・鮮度検査・負荷通知が働きます。高精度の誤差改善は測定できましたが、CPU負荷と遅延は増加しています。

サンプル時刻上の初回確定時間（窓取得＋トラッカー）は、44.1 kHzで標準124.88／高精度235.76 ms、48 kHzで117.33／220.67 msでした。C2・E2・E4から7半音変化する試験では、44.1/48 kHzとも標準約128／高精度250 msで新しい音へ2 cent以内に到達しました。ADC、OS、Worker起動・転送、画面描画の遅延はこの計算値に含みません。

ブラウザの合成MediaStream経路では、標準の初回確定291.1 ms、高精度での再開始309.8 msを各1回観測しました。条件や起動状態が異なるため、これは両モードの制御された比較ではありません。実マイクの応答遅延は未測定です。

## 10. UI構成と発見・修正した問題

主役は音名と針です。通常表示にHzや細かなcentを常時並べず、ファインへ切り替えると数値と移動する四角を表示します。設定は罫線による折りたたみにまとめ、入力・解析とプリセット管理を分離しました。新しいカードを多数追加する構成や、装飾的なグラデーションは使用していません。

| 問題・検討点 | 改善 | 根拠・再検証 |
| --- | --- | --- |
| 初期のノイズ条件で相関ピークの位置がずれた | 周期候補を使った連続周波数の倍音フィットを追加 | 初期117試験中2件失敗→修正後117件成功。最終299件成功、精度生データを収録 |
| 開始・保存ボタンのhoverで背景だけが暗くなり、文字が読みにくい | 主ボタンのhover優先度と停止ボタンの配色を修正 | 変更前後の実画像`primary-hover-comparison.jpg`。修正後のブラウザ計算色は背景rgb(134,231,193)、文字rgb(17,21,29) |
| 320px幅で調律モードが縦に折り返され、対象弦が約42px幅 | モードを同じ行で均等配分。360px以下の弦選択は3列×2行 | 変更前140pxの2ボタンが別行。修正後137pxで同一行、弦は約88×58px。実DOM計測で確認 |
| デバイスが一つもない場合にも「既定へ戻しました」と表示 | 保存選択がある場合と既定自体がない場合を分けた | 通常のgetUserMedia経路のNotFoundをブラウザで確認、回帰単体試験追加 |
| モード切り替え時のWorker生成失敗で処理が中途半端に残る可能性 | 例外を捕捉して入力を停止・解放 | 制御可能な入力エンジン試験で確認 |
| プリセット削除確認中の選択変更 | 確認開始時の対象IDと名前を保持 | 確認中に初期プリセットへ切り替えても元のオリジナルだけを削除するブラウザ試験で確認 |
| ほぼ中央の負値が−0.0に見える | 表示丸め後の符号を正規化 | 表示の単体試験。位置は丸め前の同じ測定値を使用 |

ヘルプOFFでも入力・調律・表示・デバイス・解析モード等のラベルは残ります。エラー、負荷、クリッピング、未確定状態は常時表示します。ヘルプON/OFFは既存の共通設定で、チューナー専用のヘルプ保存キーはありません。

## 11. 自動テストと再現手順

最終ソースをZIPにし、新しいディレクトリへ展開して検証しました。検証先は`{commands['validationProject']}`です。検証した61個のソース・設定・公開アセットのハッシュと提出版が一致することを確認しています。

| 実行コマンド | 成功件数 | 失敗件数 | 終了コード | 秒 | ログ（qa/task-1-3a/） |
| --- | --- | --- | --- | --- | --- |
{command_table}

`—`はテスト件数を持たないコマンドです。全体は12テストファイル、既存107＋新規192＝299件です。単独評価の1件は全体299件にも含まれる同じ試験の再実行です。

新規の内訳：DSP・音程数学・追従120、入力18、保存・プリセット18、表示・統合32、実際のWorkletソース3、精度評価1。既存6テストファイルは変更していません。入力試験では仮想時刻とセッションごとに独立したモックを使い、遅い結果、連打、遅れて到着する許可、切断、中断、権限失効、高負荷、Worker生成失敗を検査しています。Workletの試験では実ソースの出力ゼロ、サンプル順、音声時刻、送信待ち、設定変更後の初期化を検査します。

開発中には初期DSP試験の2件失敗（終了1）、Node用型定義不足による型検査失敗、UI試験の1件失敗（終了1）を修正しました。最後のUI試験は、負のゼロの検査が`data-cents`属性の−0.001も拾っていたテスト側の問題で、表示テキストへ対象を限定しました。その修正直後は51/51件成功、最終版では上記の全試験を再実行しています。

環境由来のnpm警告`Unknown env config "http-proxy"`が出ています。各最終コマンドの終了コードは0です。実行時の依存は追加せず、評価スクリプトのNode APIの型のため開発依存`@types/node`を追加しています。

第三者の再現手順：

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run dev
```

必要なら `TUNER_EVALUATE=1 npm test -- tests/tunerEvaluation.test.ts` で精度JSON/CSVを再生成してください。処理時間の値は実行環境によって変わります。

## 12. ブラウザ検証結果と制限

Chrome 156 / Linuxの実ブラウザで、開発サーバーを使用しました。`qa/tuner.html`は入力デバイスの供給部分だけを合成MediaStreamに置き換え、製品と同じAudioWorklet・Worker・DSP・Reactを通します。テスト用DBを分離し、通常のユーザー設定は変更しません。

`qa/task-1-3a/browser-evidence.json`に38グループの取得済み記録を保存しています。38件すべてを実機試験の合格件数と呼ぶものではありません。

| 対象 | 実施内容と結果 |
| --- | --- |
| 音程・針 | 合成E2とC2の実入力経路で音名・中央の針を確認 |
| ファイン | −50/−20/0/+20/+50/+80 cent。位置・四角内・上部数値を同時取得。+80で右端と範囲外を確認 |
| 無音・品質 | 無音で四角消去、低レベル警告、非周期ノイズは未確定、弱い基音のE4、クリッピング警告を確認 |
| モード | 標準／高精度の切り替えと設定画面との共有、長い窓・処理時間・間引きの表示を確認 |
| デバイス | 合成入力A/Bを切り替え、旧トラックの終了を確認。実機の機材切り替えではありません |
| ライフサイクル | 権限拒否とendedを模擬、開始停止5往復後に1トラック、画面離脱後0トラックを確認 |
| 音声の返し | 合成入力中のcapture出力ピークは0。音声をスピーカーへ返さないことをPCMで確認 |
| プリセット | 9種類を順に選択。オリジナルの作成・保存・編集・リロード・削除、不正名・音程の拒否を確認 |
| 保存 | 全項目の復元、入力の自動開始なし、既存3レコードの値維持、未知バージョンの保持と明示復旧を確認 |
| 共通UI | ヘルプOFF/ON、ダーク／ライト／システム、戻る・進む、7画面の見出しとナビゲーションを確認 |
| レイアウト | 320/390/768/820/1024/1280pxの表示枠で横はみ出しなし。320pxのボタン改善も実DOMで再検証 |
| メトロノーム | 再生中BPM・拍子・分割・スウィング・音量、カウントイン、自動上昇の300到達、無音小節から復帰、TAPで114 BPM適用、Spaceの再生停止を確認 |
| 実機マイク | 通常のgetUserMediaは利用可能な入力機器がなくNotFound。適切なエラー表示は確認。実機精度は未検証 |
| バックグラウンド | タブを追加しても非表示になったことを確認できず、実ブラウザの非表示停止は未検証。中断時の内部制御はモック試験で確認 |
| 最終コンソール | 追加の取得操作がブラウザのアクセス制約で拒否されたため未検証。「コンソールエラー0件」とは記録しません |

メトロノームの既存`qa/audio.html`も再実行しました。実時間のPCMピーク0.19789569、停止後0、予約間隔0.5秒の検査に成功。OfflineAudioContextでスウィング、カウントイン＋上昇＋無音、無音拍／分割の3条件が成功し、波形立ち上がりの検出と予約時刻の差は最大約2サンプル（48 kHz）でした。これはスピーカーからの音響出力精度の測定ではありません。

### スクリーンショット

`screenshots/tuner/`に以下を収録しています。すべて実ブラウザの取得画像です。音程を表示した画像の入力は合成MediaStreamです。実機マイクの測定結果ではありません。モバイル画像は390×844pxのiframe表示枠の部分を切り出したもので、実機端末やタッチ操作の検証ではありません。

| ファイル | 内容 |
| --- | --- |
| `01-tuner-pc.jpg` | 通常表示・PC・合成E2 |
| `02-tuner-mobile.jpg` | 通常表示・モバイル表示枠・合成C2 |
| `03-tuner-fine.jpg` | A2 +20 cent、実測に連動した四角 |
| `04-tuner-analysis-settings.jpg` | 高精度モード・解析窓・処理状況 |
| `05-tuner-presets.jpg` | Drop Cの選択・対象弦 |
| `06-tuner-custom-preset.jpg` | オリジナルプリセットの編集 |
| `07-tuner-input-devices.jpg` | 合成入力Bの選択画面 |
| `08-app-settings-precise.jpg` | アプリ設定からの高精度選択 |
| `09-tuner-light-help-on.jpg` | ライトテーマ・ヘルプON |
| `11-tools-integration.jpg` | ツール画面への統合 |
| `primary-hover-comparison.jpg` | ホバーの問題と修正後の比較 |
| `TUNER_SCREENS_TASK_1-3A.jpg` | 必須7画面の一覧 |

画像は検証中の状態を記録しています。最終の追加撮影がアクセス制約でできなかったため、一部の画像には修正前のホバー色や、修正前の調律モードのボタン幅、補足ラベル追加前の編集フォームが残っています。修正後の主ボタン色は比較画像、320pxの幅変更は`browser-evidence.json`の変更前後の実DOM計測で確認しました。画像を新しいUIに見せる描き直しはしていません。

## 13. 変更・追加ファイル

既存ファイルの変更：

- `src/app/App.tsx`：共通チューナー設定の所有、ルート追加。
- `src/app/AppShell.tsx`、`src/app/routes.ts`：タイトル、ツール配下のパンくず、バージョン表示。
- `src/pages/FeaturePage.tsx`：チューナーの起動リンク。録音は未実装のまま。
- `src/pages/SettingsPage.tsx`：解析モードの共通設定、保存対象の表示。
- `qa/responsive.html`：チューナーの表示枠検証を追加。
- `package.json`、`package-lock.json`：v0.3.0、Node型の開発依存。
- `README.md`：起動・チューナー・検証の案内。

追加した製品コード：

- `src/pages/TunerPage.tsx`：入力状態、目標設定、共有ヘルプとの接続。
- `src/styles/tuner.css`：専用表示、テーマ変数、レスポンシブ制御。
- `src/data/tunerRepository.ts`：独立した保存キー。
- `src/tuner/inputEngine.ts`、`protocol.ts`、`pitch.worker.ts`：入力管理、転送、Worker処理。
- `public/audio/tuner-capture.js`：AudioWorkletの入力取り込み。
- `src/tuner/dsp.ts`、`tracker.ts`、`music.ts`：純粋なDSP、追従、音程計算。
- `src/tuner/settings.ts`、`useTunerSettings.ts`：プリセット・設定と保存制御。
- `src/tuner/TunerDisplay.tsx`、`AnalysisSettings.tsx`、`PresetEditor.tsx`：表示・設定・編集UI。

追加した検証：`tests/tunerCapture.test.ts`、`tunerDsp.test.ts`、`tunerEvaluation.test.ts`、`tunerInput.test.ts`、`tunerRepository.test.ts`、`tunerUi.test.tsx`、`tunerSignals.ts`、`qa/tuner.html`、`qa/tuner-fixture.ts`。本レポート、実行記録、画像も追加しました。開発用QAのエントリは本番のアプリから読み込まれません。

## 14. 既知の問題・未検証環境・次の監査への注意

1. 実機ギターのアタック、減衰、歪み、インハーモニシティ、部屋の雑音、マイクやADCの誤差は未評価です。合成信号の小さい誤差を実機の絶対精度として扱えません。
2. 単音用です。和音、極端な基音欠落、周期性の弱い入力の正解を保証しません。信頼度不足では表示を見送ります。
3. 高精度はCPU負荷と遅延が増え、ノイズ条件で未確定が増える場合があります。低性能端末の実測と負荷通知の使いやすさは追加監査の対象です。
4. Windows/macOS、iOS/iPadOS、Android、Safari、Firefox、Edge、内蔵・外部マイク、USBオーディオ機器、権限UIや実機切断・OS割り込み・画面ロックは未検証です。Chrome/Linuxの合成経路で動いたことだけでは保証しません。
5. 入力はモノラルを要求し、複数チャンネルはダウンミックスします。特殊な多チャンネル構成や逆相入力は未検証です。
6. 検証ブラウザの制約により、最終コンソール取得と一部の修正後画像の再撮影は未完です。今回の画像とソースの小さな差異は前節の通りです。
7. 本番ビルドは成功していますが、本番配信URL上のマイク動作は未検証です。HTTPS・オリジン・ブラウザ権限の確認が必要です。

将来の表示方式は、今回の`needle/fine`（ニードル内の表示粒度）とは別の設定として拡張してください。共通エンジンの出力には周波数・信頼度・取得時刻があります。次の実装へ進む前に、今回のソースと実機での音程・負荷・権限動作を第三者が監査する必要があります。

**Task 1-3Aで作業を停止しています。ストロボ表示、録音、演奏評価、TAB、クラウド同期、可変基準ピッチ等は追加していません。**

## 参考にした一次資料

- de Cheveigné / Kawahara, YIN（2002）：https://www.ee.columbia.edu/~dpwe/papers/deChevK02-yin.pdf
- McLeod / Wyvill, A Smarter Way to Find Pitch（2005）：https://quod.lib.umich.edu/cgi/p/pod/dod-idx/smarter-way-to-find-pitch.pdf?c=icmc%3Bidno%3Dbbp2372.2005.107%3Bformat%3Dpdf
- W3C Web Audio API Recommendation：https://www.w3.org/TR/2021/REC-webaudio-20210617/
- W3C Media Capture and Streams（制約・getSettings）：https://www.w3.org/TR/mediacapture-streams/
'''
(root / 'REVIEW_TASK_1-3A.md').write_text(report)

lines = ['Riff Workbench Task 1-3A / v0.3.0', f"Node {commands['node']} / npm {commands['npm']}", 'Clean extraction: ' + commands['validationProject'], 'Production source/config/assets verified by SHA-256: 61 files', '']
for result in commands['commands']:
    lines.extend(['COMMAND: ' + result['command'], f"EXIT: {result['exitCode']} / PASSED: {result['passed']} / FAILED: {result['failed']} / SECONDS: {result['seconds']}", (qa/result['log']).read_text(), ''])
(root / 'COMMAND_RESULTS_TASK_1-3A.txt').write_text('\n'.join(lines))

readme = '''# チューナーの検証画像

01〜07が必須画面です。音程が表示されている画像は合成MediaStreamの測定結果です。実機マイクで測定した画像ではありません。02は390×844の表示枠を切り出しています。

画像は検証中の状態です。最終追加撮影はブラウザのアクセス制約で実施できませんでした。一部の画面には修正前のhover色・ボタン幅・補足ラベルが残ります。修正後のhoverは比較画像、320pxの幅改善は検証JSONの実DOM計測を参照してください。

'''
for name in ['01-tuner-pc.jpg','02-tuner-mobile.jpg','03-tuner-fine.jpg','04-tuner-analysis-settings.jpg','05-tuner-presets.jpg','06-tuner-custom-preset.jpg','07-tuner-input-devices.jpg']:
    readme += f'## {name}\n\n![{name}]({name})\n\n'
(root/'screenshots/tuner/README.md').write_text(readme)

status = {'environment': 'Chrome 156 / Linux; development server', 'evidenceGroups': len(evidence), 'automated': {'passed':299,'failed':0,'originalTestsUnmodified':107}, 'nativeMicrophone': 'No device available; NotFound handling verified; real microphone accuracy unverified', 'backgroundVisibility': 'Unverified; creating another cloud tab did not demonstrate hidden state', 'finalConsole': 'Unverified; browser policy rejected additional observation', 'screenshots': 'Actual captures from verification; some precede minor final visual fixes; see report', 'scope': 'Task 1-3A only'}
(qa/'browser-verification.json').write_text(json.dumps(status,ensure_ascii=False,indent=2))

base = zipfile.ZipFile(root.parent.parent/'tuner-input/riff-workbench-task-1-2-final.zip')
comparison = {'baseSHA256':'413e232ac2e65f2551e8f0308edc0ca321cbf57bae033194200a569a1a1d3e40','changed':[],'missing':[],'unchanged':[]}
for name in base.namelist():
    if name.endswith('/'): continue
    rel = name.removeprefix('riff-workbench/')
    p = root/rel
    comparison['missing' if not p.exists() else 'unchanged' if p.read_bytes()==base.read(name) else 'changed'].append(rel)
(qa/'base-comparison.json').write_text(json.dumps(comparison,indent=2))
assert not comparison['missing']
print('REPORT_BYTES',len(report.encode()),'BASE_CHANGED',len(comparison['changed']),'BASE_UNCHANGED',len(comparison['unchanged']))
