# 最終承認後のGitHub公開手順

この手順は案内のみです。push・GitHub上の新規作成・公開範囲の変更は未実行です。最終承認後に実施してください。

1. GitHubで空のkotobato-portfolioリポジトリを作成します。README、.gitignore、ライセンスは自動生成せず、公開範囲を自分で選びます。URLとアカウント名を確認してください。
2. PowerShellで公開専用フォルダへ移動します。以下のルート指定はローカル作業用であり、実際のパスを自分で設定します。

```powershell
Set-Location "<公開専用フォルダの絶対パス>"
git rev-parse --show-toplevel
git status --short
git branch --show-current
git log --oneline -3
git remote -v
```

ルートがkotobato-portfolioで、作業ツリーが空であることを確認します。親の製品リポジトリでは実行しないでください。現在のブランチ名はcodex/portfolioです。

3. GitHubで表示されたHTTPS URLを設定します。YOUR_ACCOUNTは自分のアカウント名に置き換えます。URLにトークンやパスワードを埋め込まないでください。既存originがある場合は追加せず、そのURLを確認します。

```powershell
git remote add origin https://github.com/YOUR_ACCOUNT/kotobato-portfolio.git
git remote -v
```

4. 最終承認済みのコミットだけをmainへ送信します。親の履歴・全ブランチを送る操作は不要です。

```powershell
git push -u origin HEAD:main
```

5. GitHubでREADME、表、画像、リンク、公開ファイル、コミットの作者表示を確認します。実機画像を後日追加する場合も検査してからコミット・pushしてください。リモートの初期ファイルとの競合があった場合、force pushをせず原因を確認します。

参考: [GitHub公式の既存コード追加ガイド](https://docs.github.com/en/repositories/creating-and-managing-repositories/adding-locally-hosted-code-to-github)。今回、公式ページの取得はできておらず、Web上の現在の画面表示は未確認です。
