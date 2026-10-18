# ことばと! — 日本語ことば対戦アプリ

日本語の語彙で遊びたい人、友人と短時間で対戦したい人に向けたiOSアプリです。Wantedly・Green向けに、画面実装、辞書検索、対戦状態同期の設計を紹介します。

元アプリは1.5.6。公開版は43語の手書きサンプル辞書・合成音声を使用し、ネット対戦を無効化しています。製品版の辞書や音源は含みません。

## 実績と担当

提供された開発資料では、2026年8月5日にTestFlight/App Store Connectへ提出し、8月11日にv1.0.0のApp Store審査を通過したと記録されています。現在の配信状況、TestFlightの配布人数・ビルド番号、資料に記載されたv1.6の提出結果は未確認です。

人間が企画、仕様・ゲームバランス、技術選択の方針、優先順位、実機QAと公開判断を担当し、Claudeがコード記述・実装を支援しました。Windows環境、固定費、個人での保守を考慮し、Expo/EASとFirebaseを選んだ経緯を紹介します。[担当と開発年表](docs/development.md)、[資料・コード・Gitの照合](docs/evidence.md)。

## 主な機能（製品コードで確認）

| 機能 | 内容 |
| --- | --- |
| しりとり | CPU対戦、難易度、能力、カテゴリ縛り、語尾お題 |
| 速別カルタ | 最大6人相当のCPU戦、ターン制・速攻、特殊札 |
| 文字札（β） | 手札で単語を作り5ラウンドの合計点を競う |
| 辞書 | 15カテゴリと五十音、最大400語表示 |
| ネット対戦（β） | 合言葉ルーム、3ゲーム、通報・ブロック、対局記録 |
| 操作 | 五十音・フリック入力、音声、振動 |

## スクリーンショット

実機画像は準備中です。[保存先・撮影と追加手順](docs/screenshots/README.md)を用意しています。画像追加後はここにロビー・しりとり・カルタを掲載し、[詳細な画面構成](docs/screens.md)から残りの画面を案内します。

<!-- 画像を保存し確認した後、存在する画像の行だけコメントの外へ移動してください。
![ロビー（撮影対象とバージョンを追記）](docs/screenshots/lobby.png)
![しりとり（撮影対象とバージョンを追記）](docs/screenshots/shiritori.png)
![カルタ（撮影対象とバージョンを追記）](docs/screenshots/karuta.png)
-->

## 技術スタック

Expo SDK 54、React 19.1、React Native 0.81.5、Firebase JS SDK 12系、expo-av、expo-haptics。React Nativeが画面・入力・CPU戦を、Firebase Realtime Databaseが部屋・対局状態の同期を担当します。CPUは辞書とルールに基づく処理で、LLMではありません。製品のビルド・提出設定はEASでした。

## 起動

    npm ci
    npm start

SDK 54対応のExpo Goまたは開発ビルドを使用します。iOSシミュレーターにはmacOS/Xcodeが必要です。公開版は少数語彙のためCPU候補が偏り、カテゴリは構造確認用です。製品のゲームバランスは再現しません。

## 資料

- [設計と改善予定](docs/architecture.md)
- [画面構成とスクリーンショット](docs/screens.md)
- [辞書・素材の出典と権利](docs/data-and-rights.md)
- [開発体制・Git履歴・配布状況](docs/development.md)
- [公開対象・除外対象と安全性](docs/publication.md)
- [検査・動作確認](docs/verification.md)
- [Wantedly・Green向け紹介文](docs/profiles.md)
- [公開前の最終確認・ファイル一覧](docs/final-review.md)
- [承認後のGitHub公開手順](docs/github-publish.md)

閲覧用ポートフォリオとして準備しました。コード全体への新しいOSSライセンス付与は行っていません。
