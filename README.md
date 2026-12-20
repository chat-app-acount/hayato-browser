# Hayato Browser v2.8.2 🌐✦

検索もサイトもこの中で完結する、軽量ブラウザです。
**Windows版・iPad版は本物のブラウザとして直接接続**するので、
ChatGPTなどプロキシを弾くサイトもそのまま開けます。

公開URL（Web版）: https://chat-app-acount.github.io/hayato-browser/

## 入手方法

### 💻 Windows版（推奨・全サイト対応）
Web版ホーム画面の「💻 Windows版をダウンロード」ボタン、または
[直接ダウンロード](https://github.com/chat-app-acount/hayato-browser/releases/latest/download/HayatoBrowser-2.6.0-Windows-Portable.zip)（約111MB）から入手できます。
zipを解凍して中の `Hayato Browser.exe` を実行してください（インストール不要）。
うまくいかないときは [Releases](https://github.com/chat-app-acount/hayato-browser/releases) を確認してください。

- 本物のChromiumで直接接続します。ログインも保持されます
- 未署名のため、初回起動時にSmartScreenの警告が出る場合があります
  （「詳細情報」→「実行」で起動できます）

### 📱 iPad / iPhone
**方法1: ホーム画面に追加（今すぐ・無料）**
1. Safariで公開URLを開く
2. 共有ボタン（□↑）→「ホーム画面に追加」
3. ホーム画面のアイコンから全画面アプリとして起動

**方法2: ネイティブアプリ版（`ios-app/`・無料サイドロード）**
Capacitor + WKWebView の本物のiPadアプリです。直接接続なので
ChatGPTなども開けます。未署名IPAをGitHub Actionsでビルドし、
SideStoreで本人の無料Apple ID署名をして入れます（初回のみWindows経由、
以後はiPad単体で自動リフレッシュ）。手順は
[docs/sidestore-guide.md](docs/sidestore-guide.md) を参照してください。

### 🌐 Web版 / PWA
ブラウザで公開URLを開くだけ。対応ブラウザでは「アプリを入れる」から
インストールもできます。表示を拒否するサイトは組み込みプロキシ経由で
自動表示しますが、ChatGPTなどプロキシ自体を弾くサイトはWeb版では
開けません（案内カードから外部表示・Windows版へ誘導します）。

### 🍎 Mac / 🐧 Linux
`electron/` からビルドできます（下記）。Mac版は未署名のため
右クリック→「開く」が必要な場合があります。

## できること

- **検索がこの中で完結**：Chrome風の検索結果ページで、結果のサイトを
  押しても同じタブでこの中で開きます。天気カード・アドレス候補付き
- **サイトがこの中で開く**：GitHubやSNSなど埋め込みを拒否するサイトも表示
- **YouTubeが速い**：ホーム／検索／チャンネルは軽量フィード、
  動画は公式プレイヤーで直接再生
- タブ（複数・履歴・復元）、ブックマーク、履歴、ホーム
- **📖 リーダーモード**：本文だけを読みやすく表示。要約・コピー付き
- **✦ ハヤトチャット**：「〜を検索して」「要約して」「3x+5=20」などの指示で操作
- **🧰 ツール**：問題を解く・文章を整える・要約・翻訳メモ・単位変換など
- **⌘ コマンド**（Ctrl+K）、ページ内検索（Ctrl+F、アプリ版）、ダーク/ライト
- ショートカット：Ctrl+T/W/L/R/K/D/F、Ctrl+Tab、Alt+←/→
- 任意でOpenAI互換APIキーを入れると本当に自動生成できます（キーは端末内のみ）

## どの版で何が開けるか（正直な話）

| | Web/PWA | Windows/Mac/Linux | iPadアプリ |
|---|---|---|---|
| 検索・通常サイト | ○ | ○ | ○ |
| 埋め込み拒否サイト（GitHub等） | ○（プロキシ） | ○ | ○ |
| ChatGPT・Claude等 | ×（サイトがプロキシを弾く） | ○ | ○ |
| ログイン保持 | △ | ○ | ○ |

Web版は「Webページの中で動くアプリ」である以上、サイト側が
データセンターIP（プロキシ）を弾くと開けません。これは仕様上の限界で、
デスクトップ/iPadアプリ版がその答えです。

## 開発

### Web版
静的サイトです。`index.html` / `styles.css` / `app.js` を編集して
GitHub Pagesへ反映するだけです。プロキシは `proxy/worker.js`
（Cloudflare Workers）で、組み込み済みのため設定不要です。
自分のプロキシに変える場合は設定（⚙）→「自分のプロキシを作る」から。

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/chat-app-acount/hayato-browser)

### デスクトップ版（Electron）
```bash
cd electron
npm install
npm start          # 起動
npm run dist:win   # Windows インストーラー＋ポータブル
npm run dist:mac   # Mac dmg（Mac上でのビルド推奨）
npm run dist:linux # Linux AppImage
```
成果物は `release/` に出ます。自動更新はGitHub Releases
（electron-updater）に対応しています。

### iPad / iPhone版（Capacitor）
```bash
cd ios-app
npm install
npm run sync       # Web版を www/ へ同期して cap sync
npm run open       # Xcodeで開く
```
- **自分のiPadに入れる（無料）**：GitHub Actions
  （`.github/workflows/ios.yml`）で未署名IPAをビルドし、SideStoreで
  無料Apple ID署名をして入れます。手順は
  [docs/sidestore-guide.md](docs/sidestore-guide.md)（7日ごとの署名更新は
  ショートカット自動化で自動化）。Mac + Xcodeで直接入れる方法も可能です
- **TestFlight / App Store**：Apple Developer Program（有料）への登録と
  署名証明書・プロビジョニングプロファイルが必要です
- 未署名IPAはGitHub Actions（macosランナー）で作れます。署名は
  SideStoreが本人のApple IDで行います
- ページ表示はカスタムプラグイン
  `ios/App/App/HayatoWebViewPlugin.swift`（WKWebView直接接続）が担当します

### GitHub Actions
`.github/workflows/release.yml`（Windows/Mac/Linux）と
`.github/workflows/ios.yml`（iOSシミュレータビルド／署名アーカイブ雛形）を
用意しています。ワークフローファイルは権限の都合でリポジトリへ
手動で追加してください（GitHubのWeb画面から新規作成で貼り付け）。

## プライバシー

- ブックマーク・履歴・タブ・チャット・設定は端末内にのみ保存されます
- Web版でプロキシ経由表示したページのURLは、組み込みプロキシ
  （オーナーのCloudflare Worker）を通ります。設定で自分のプロキシへ
  変更・無効化できます
- デスクトップ/iPadアプリ版は直接接続で、プロキシを通りません
- APIキーは端末内にのみ保存され、書き出しデータにも含まれません

## 変更履歴（抜粋）

- v2.8.0: Web版ホーム/設定/案内カードにWindows版ダウンロードボタン
  （直接リンク・手順付き）、iPadホーム画面追加の案内バナー
  （閉じると記憶）。アイコン参照をSVG＋埋め込みPNGに変更し404解消
- v2.6.0: Windows版を本物のブラウザとして完成（webview直接接続・
  ダウンロード・ページ内検索・日本語メニュー）。iPadアプリ
  （Capacitor/WKWebView）プロジェクト追加。Web版は開けないサイトで
  案内カード表示、読み込み失敗時のリトライ導線、PWA/iPad最適化
- v2.5.1: YouTubeホーム／検索／チャンネルを軽量フィードで表示
- v2.5.0: アセット直接読み込みで大幅高速化
- v2.4.0: YouTube公式プレイヤー高速経路、ストリーミング書き換え
- v2.3.1: 検索結果・リンクは同じタブで開き「戻る」で復帰
- v2.2: 大幅軽量化（本体 約169KB → 約76KB）

- v2.8.0: サイドチャットが表示中ページの内容に沿って会話（要約・要点・キーワード・関連箇所抽出、APIキー時は文脈付きAI回答）。ホームに最近のニュース（Worker `/news`、Yahoo!ニュース／BingニュースRSS、5分キャッシュ）とニュース会話の入口を追加。

- v2.8.2: 要約文字化けを根本修正。本文取得をWorkerの `/reader`（サーバー側でリンクURL除去・%XX復号・整形済みテキスト返却）に寄せ、アプリ側でも%XXを含む文を要約候補から除外。アセットにバージョン付きURLを付けキャッシュ残留も防止。
- v2.8.1: ページ要約でリンクURLの%XX文字列がそのまま出る不具合を修正（リンク除去・URLエンコード復号・読めない本文はタイトル文脈へフォールバック）。