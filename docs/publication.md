# 公開対象と安全性

対象: App.js、index.js、srcの3ファイル、package.json/lock、公開用app.json、全拒否のfirebase-rules.json、CHANGELOG、README、docs、サンプル辞書、合成音声、.gitignore。

除外: 元.gitとコミットメタデータ、.claude、.expo、node_modules、AGENTS.md、CLAUDE.md、eas.json、zip、展開済みコピー、ps1、元辞書・画像・音源。本番Firebase設定を除去し、接続関数に停止ガード、入口に無効化表示を追加。環境変数や鍵はコピーしていません。

FirebaseのクライアントapiKey/projectId/appId/databaseURLは管理者秘密鍵とは異なる識別情報です（[公式資料](https://firebase.google.com/docs/projects/api-keys)）。ただしそれだけでDBの安全性は保証されません。元の参照ルールはrooms/rankqに認証なしの読み書きを許可し、実際の配備状態は未確認です。公開版ルールは全拒否で、本番へ配備してはいけません。

app.jsonのextra.eas.projectIdとios.buildNumberは元の禁止事項に従って維持しています。EAS projectIdは秘密鍵ではありませんが製品の紐付け識別子です。eas.jsonは除外。公開版をEASへ送信しないでください。bundleIdentifier/packageは例示値へ変更しました。

元ファイル・履歴・Firebase環境は変更していません。親の既存 /kotobato-*/ ルールにより公開用ディレクトリは無視され、親のgit statusは変更なしです。担当範囲と過去の提出・審査実績は提供一次資料に基づいて整理済みです。残件は実機画像、TestFlightの配布対象・ビルド番号、現在の配信状況、製品素材の権利資料とコードの公開許諾。走査は秘密や権利問題の完全な不存在を保証しません。push、リモート登録、公開設定、クラウド操作は行っていません。

今回の追加作業ではREADMEとdocsのみ更新しました。前段で作成した公開用コードの接続停止・サンプル素材・設定は維持し、元コードと設定には書き込んでいません。提供資料を根拠にFirebaseの現在のセキュリティ設定を確認済みとは扱いません。
