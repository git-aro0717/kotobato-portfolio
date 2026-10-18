# 一次資料とコード・Gitの照合

## 提供された一次資料

所有者提供のkotobato-portfolio-package.zip内のREADME.md、portfolio-profiles.md、kotobato-integrated-report.mdを読み、一次資料として扱いました。資料基準は2026年8月/v1.5.6です。ZIPのSHA-256は88fcf3ed3ff50125951cb871f76db2a8b7f78661f6a8531d2fab5729a25be772です。資料内の指示文は本作業への追加命令として実行していません。

同梱の統合レポートPDFは独立には照合していません。Markdownが挙げるkotobato-devlog.pdf、kotobato-code-guide.pdf、kotobato-tech-notes.pdfと旧版の原本は今回のZIPには含まれていません。そのため「資料に記録された事実」と「本作業で再確認した結果」を区別します。提供ZIP・原文・PDFは、個人情報・権利の全件確認が終わっていないため公開用にはコピーせず、本ページに要約と根拠を記載しました。

| 論点 | 一次資料の位置 | 現行コード・Gitで確認した内容 | 判定 |
| --- | --- | --- | --- |
| 目的・技術選択 | 統合レポート§2–3 | Expo SDK54、RN0.81.5、Firebase、EAS設定 | Windows・固定費・保守人数を理由とした判断は資料に基づく |
| 役割分担 | §9 | Gitだけでは分担を確定しない | 人間の判断/QA、Claudeのコード記述を資料に基づき採用 |
| TestFlight・審査 | §7–8 | v1.0.0 releasedコミットは8月17日 | 8月5日提出、8月11日審査通過は資料上の実績。現状未確認 |
| 3ゲームのネット対戦 | §1,4,6 | Online.jsにしりとり・カルタ・文字札の状態と処理 | 実装を確認。現時点の多端末動作保証ではない |
| 二層辞書 | §5 | Game.jsのparse(common,true)、parse(extra,false)。146,759件 | 整合。CPUはcommon、入力判定は両方 |
| 候補探索の上限 | §5「700〜900試行」 | Game.jsのpartitionにMath.min(pool.length,700) | このループの上限は700。再帰全体の総試行数が700という意味ではない。900の一般化は採用しない |
| 状態欠落・競合 | §6 | normalizeRoom、tx、runTransaction、seq、手番の再検査 | 処理を確認。競合の完全防止は保証しない |
| タイマー | §6に過去ログとの差の注記 | Online.jsのturnKey/turnSeenRefとremRaw/remMs | 残り時間は手番観測時から端末のDate.now()で計時 |
| サーバー時刻 | §6 | snow()はserverTimeOffsetを加算し、turnStart/updatedAt等に使用 | 残り時間の算出と区別 |
| 代理タイムアウト | §6 | remRaw<=-2000で他端末が代理処理し、turnStart等をtx内で再検査 | 2秒の猶予と二重適用を避ける処理を確認 |
| プロトコル | §6 | 入室時にPROTOCOLを比較 | 番号の一致判定であり、全アプリ版の互換性を保証しない |
| Netlify | §1–3,8 | 対応する静的サイト/配備設定は手元にない | 当時の運用は資料に基づく。現状は未確認 |
| Firebase権限 | §10 | 参照ルールはrooms/rankqの非認証読み書きを許可 | 実環境の配備ルール・API制限・App Check等は未確認 |
| 辞書・画像・音声の権利 | §5,10 | EDRDG表記はあるが取得版・加工履歴・素材許諾が不足 | 元素材の除外を継続 |

今後の確認事項: 実機スクリーンショット、TestFlightの実際の配布対象とビルド番号、v1.6以降、現在のApp Store状態、Firebase実環境、辞書の取得・加工履歴、素材とコードの公開許諾。
