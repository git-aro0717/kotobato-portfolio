# GitHub公開前の最終確認（2026-10-18）

## 対象と結果

公開専用ディレクトリの全追跡ファイル・追加資料、全ブランチ/タグ/リフログから到達可能なGitオブジェクトとコミットメタデータを走査対象としました。秘密鍵、サービスアカウント、既知形式のトークン、秘密値代入、本番Firebase接続先、所有者の個人メール・ローカルパスを確認します。検査で完全な不存在や法的許諾を保証するものではありません。

サンプル辞書43語と13個の合成WAVを確認。WAVは固定ヘッダーとサイン波PCMのみで付加メタデータはありません。元辞書・元画像・元音源・提供ZIP/PDF・環境ファイル・署名鍵は公開対象に含まれません。コード自体の権利と公開許諾は所有者確認が残ります。

公開承認の条件に従い、公開用app.jsonと公開用の全コミットからEAS projectIdを除去しました。元アプリのapp.json・Firebase設定・EAS設定は変更していません。Firebaseの本番設定は公開コードに含まれず、オンライン入口とDB関数は停止されています。実環境のセキュリティ設定は未確認です。

メール形式の一致はpackage-lock.json内の依存パッケージの第三者連絡先と、匿名コミットのportfolio@example.invalidに限られます。元の所有者のメールを公開用コミットへ移植していません。既知パターン以外の認証情報、エントロピーの高い値全般、漏えいの有効性、依存パッケージの脆弱性は本検査の保証対象外です。

## 表示・リンク

READMEとdocsの12文書をmarkedでHTMLへ変換。相対リンク19件を検査し成功しました。READMEをEdgeのヘッドレス表示と画像で確認し、表・見出し・コードの表示、横方向にはみ出しがないことを確認しました。相対リンクはファイルの存在と大文字小文字を確認。未撮影の画像記法はHTMLコメント内だけに置き、存在しない画像を描画しません。GitHub上での最終表示と外部リンク先の現在状態は公開後の確認事項です。

## 残るリスク・未完了

- 実機スクリーンショットは未追加。保存先は[こちら](screenshots/README.md)。追加画像には別途検査が必要。
- 提供資料の提出・審査実績は現在の配布状態を保証しない。v1.6とTestFlight配布の詳細は未確認。
- コードの公開許諾と第三者資産の来歴は所有者の最終判断が必要。製品素材の除外は継続。
- 実機・多端末再テスト、クリーンインストール、依存脆弱性監査は未実施。前段の構文/文字処理/iOSバンドル成功と区別。
- Git対象外のdistバンドル内にローカルパスを検出したため、本作業で公開用ディレクトリのdistのみ削除。履歴に含まれていなかったことも確認。再生成した場合もコミット・手作業アップロード対象にしない。
- 元の製品リポジトリは変更せず、公開専用履歴だけを送信する。GitHubへの公開は所有者の承認済み。Firebase・EAS・ストア操作は対象外。

## 最終公開ファイル一覧（38ファイル）

```text
.gitignore
App.js
CHANGELOG.md
README.md
app.json
assets/dict.json
assets/sounds/bgm.wav
assets/sounds/cpu.wav
assets/sounds/draw.wav
assets/sounds/lose.wav
assets/sounds/miss.wav
assets/sounds/ok1.wav
assets/sounds/ok2.wav
assets/sounds/ok3.wav
assets/sounds/pass.wav
assets/sounds/penalty.wav
assets/sounds/tap.wav
assets/sounds/uno.wav
assets/sounds/win.wav
docs/architecture.md
docs/data-and-rights.md
docs/development.md
docs/evidence.md
docs/final-review.md
docs/github-publish.md
docs/profiles.md
docs/publication.md
docs/scan-results.json
docs/screens.md
docs/screenshots/README.md
docs/verification.md
firebase-rules.json
index.js
package-lock.json
package.json
src/Game.js
src/Online.js
src/sounds.js
```

[承認後のpush手順](github-publish.md)。公開前の履歴を含む再検査の結果はローカル作業報告と併せて確認してください。

## 再検査の実測

初期の公開履歴は1コミット、35 blob（全到達オブジェクト41）。追加のREADME/docsを含む最終ファイル数は38です。全43語と13音源を確認し、音源は生成式と全PCMサンプルが一致しました。追跡ファイルと公開履歴の秘密パターン一致なし。Git整合性検査は成功。最終コミット後も全到達履歴を再走査します。

## 公開承認後の処理

所有者が指定したgit-aro0717/kotobato-portfolioへの公開を承認。EAS projectIdを除外し、公開用履歴の同じ設定も修正した後に全公開ファイルと履歴を再検査します。元の2コミットのIDはこの修正により変わります。
