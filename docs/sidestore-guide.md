# Hayato Browser iPad版を無料で入れる手順（SideStore）

対象: Hayato Browser iPad/iPhoneネイティブ版（Capacitor + WKWebView、直接接続）。
ChatGPTなどプロキシを弾くサイトも、アプリ版ならiPadから直接開けます。

仕組み: 未署名IPAを、SideStoreが**本人の無料Apple ID**で署名してiPadへ入れます。
初回だけWindows PCが必要です。以後はiPad単体で署名更新（リフレッシュ）できます。

> **Apple IDのパスワードは、iloaderとSideStoreに本人が直接入力してください。**
> チャットや第三者に渡す必要はありません。

## 0. 制限（先に確認）

- 無料Apple IDの署名は**7日**で切れます。切れる前にリフレッシュすれば延長されます。
  切れたアプリは起動しなくなりますが、データは消えません。リフレッシュすれば戻ります。
- 同時に使えるサイドロードアプリは**最大3つ**（SideStore自身を含む）です。
  つまり Hayato Browser 以外にもう1つまでです。
- SideStore自身も7日で切れます。SideStoreが切れると自己リフレッシュできないため、
  その場合はWindowsでiloaderから入れ直しが必要です。自動リフレッシュで防ぎます。
- iPadOS 15.0以上、パスコード設定、Wi-Fi接続が必要です（モバイル回線だけでは不可）。
- iPadOS 16以上では「デベロッパモード」を有効化します（再起動あり）。

## 1. 未署名IPAを用意する（GitHub Actions）

IPAはMac環境でしかビルドできないため、GitHub Actions（macosランナー）で作ります。

### 1-1. ワークフローをGitHubへ追加する（初回のみ・ブラウザ操作）

ワークフローファイルは権限の都合で自動pushできないため、GitHub画面で追加します。

1. ブラウザでリポジトリを開き、GitHubにログインする
   （Google登録アカウントの場合は「Continue with Google」）。
2. **Actions** タブ → **New workflow** → **set up a workflow yourself** を選ぶ。
3. ファイル名を `ios.yml` にする（パスは `.github/workflows/ios.yml`）。
4. 中身を、このリポジトリの `.github/workflows/ios.yml` の内容で置き換える
   （ローカル正本に用意済み。全文を貼る）。
5. **Commit changes** で main へコミットする。

### 1-2. IPAをビルドする

1. **Actions** タブ → **iOS unsigned IPA (SideStore用)** → **Run workflow**。
2. 完了後、次のどちらかから `HayatoBrowser.ipa` を入手する。
   - 実行結果ページの **Artifacts**: `HayatoBrowser-unsigned-ipa`
   - **Releases** の `ios-unsigned-v<バージョン>` に添付された `HayatoBrowser.ipa`
3. IPAをiPadの「ファイル」アプリに保存しておく
   （ReleaseページをiPadで開いてダウンロードするのが簡単）。

## 2. iPad側の準備

1. App Storeで **LocalDevVPN** をインストールする。
2. LocalDevVPNを開いて **Connect**。VPN構成の許可を求められたら「許可」し、
   パスコードを入力する。
   ※ このVPNは端末内ループ用で、通信を外部へ送るものではありません。
   SideStoreでインストール／更新／リフレッシュする時はONが必要です。
3. iPadOS 16以上の場合: 設定 → プライバシーとセキュリティ →
   **デベロッパモード** をONにして再起動する
   （項目が出ない場合は、先に手順3でSideStoreを入れてから再度確認）。

## 3. Windows側の準備とSideStoreインストール（初回のみ）

Windowsは64bit版が必要です（32bit版とWindows 10 on ARMは非対応）。

1. **iTunes** をインストールする（Apple公式版を推奨。Microsoft Store版でも可。
   どちらも駄目な場合は Microsoft Store の「Apple Devices」アプリを試す）。
   ※ iCloud for Windows は現行手順では不要です。
2. **iloader** をインストールする（MSI推奨）:
   https://github.com/nab138/iloader/releases/latest/download/iloader-windows-x64.msi
3. iPadをUSBケーブルでWindowsにつなぎ、iPadで「このコンピュータを信頼」→
   パスコード入力。
4. iloaderを開き、**Apple IDでサインイン**する（パスワードは大文字小文字を区別。
   2段階認証の確認コードが出たらiPad側で許可し、コードをiloaderへ入力）。
5. iloaderでiPadを選択し、**Install SideStore (Stable)** を実行する。

## 4. iPadでSideStoreを有効化する

1. 設定 → 一般 → **VPNとデバイス管理** → 自分のApple IDのプロファイルを
   **信頼**する。
2. LocalDevVPNを開いて **Connect**（ONにする）。
3. SideStoreを開き、手順3と同じApple IDでサインインする。
4. **My Apps** タブで、SideStore右側の「**7 DAYS**」をタップして
   手動リフレッシュし、初期設定を完了する。
   証明書の取り消し／新規作成を聞かれたら「Yes」または「Refresh Now」。
   成功すると一度ホーム画面へ戻り、数秒でSideStoreが使えるようになります。

## 5. Hayato Browserを入れる

1. LocalDevVPNがON、Wi-Fi接続中であることを確認する。
2. SideStore → **My Apps** → **＋** → 「ファイル」から `HayatoBrowser.ipa` を選ぶ。
3. 署名とインストールが終わるまで待つ。
4. ホーム画面の **Hayato Browser** を起動し、ChatGPT等が中で開くこと、
   サイドパネル（✦ ハヤト）とホームのニュースが表示されることを確認する。

## 6. 自動リフレッシュを設定する（Windows不要にする要）

SideStoreはバックグラウンド更新も試みますが、iOSの都合で確実ではありません。
ショートカットの自動化で毎日走らせます。

1. iPadの「ショートカット」アプリで新規ショートカットを作る（名前例: `refresh apps`）。
   アクションを順に追加する:
   1. **LocalDevVPN** のアクション（Enable／有効化。「切り替え」ではなく有効化を選ぶ）
   2. **待機** 3秒
   3. **SideStore** の「**Refresh All Apps**（すべてのアプリを更新）」アクション
   4. （任意）LocalDevVPNのアクション（Disable／無効化）
2. 一度手動で実行し、許可を求められたら「常に許可」。SideStoreで
   残り日数が7日に戻ることを確認する。
3. 「オートメーション」タブ → ＋ → **時刻** → 毎日、Wi-Fi接続中が多い時刻
   （例: 03:00）→ **すぐに実行** → 上のショートカットを選ぶ。
   最初の1週間は「実行時に通知」をONにして、走っているか確認すると安心です。

注意:
- iPadの電源OFF／Wi-Fi切断中はその回は失敗します。毎日走らせれば、
  7日のうち1回成功すれば足ります。
- iPadを再起動したら、LocalDevVPNがOFFになっている場合があります。
  自動化の先頭で有効化する構成にしてあるため通常は戻りますが、
  失敗が続く場合は手動でConnectしてください。

## 7. 困ったとき

- **アプリが起動しない（期限切れ）**: LocalDevVPN ON＋Wi-Fiで、SideStore →
  My Apps → 対象の「◯ DAYS」をタップしてリフレッシュ。
- **SideStore自体が期限切れ**: WindowsでiloaderからSideStoreを入れ直す
  （手順3〜4）。アプリとデータは残ります。
- **UDID／ペアリングのエラー**: iloaderでペアリングを作り直す／入れ直す。
  iPadOSの大型アップデートや初期化の後にも必要になることがあります。
- **Wi-Fi／VPNエラー**: Wi-Fi接続とLocalDevVPNのConnectを確認。
  他のVPNアプリと同時には使えません。
- **アプリ数が上限（3つ）**: 不要なサイドロードアプリを消す。
  SideStore＋Hayato Browserで2枠を使います。
- **サインインできない**: パスワードの大文字小文字、2段階認証コードを確認。
  何度も失敗を繰り返さず、時間をおいて試す。

## 出典（公式情報）

- SideStore公式ドキュメント（前提条件）:
  https://github.com/sidestore/sidestore-docs/blob/HEAD/docs/installation/prerequisites.mdx
- SideStore公式ドキュメント（インストール）:
  https://github.com/sidestore/sidestore-docs/blob/HEAD/docs/installation/install.mdx
- iloader（公式配布）: https://github.com/nab138/iloader
- SideStore公式サイト: https://sidestore.io/
