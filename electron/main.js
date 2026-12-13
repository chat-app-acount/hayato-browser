/* ============================================================
   Hayato Browser デスクトップ版（Electron）
   Web版と同じ画面を読み込み、埋め込み禁止ヘッダー
   （X-Frame-Options / CSP frame-ancestors）を外すことで、
   どのサイトもアプリの中で開けるようにする。
   ============================================================ */
const { app, BrowserWindow, session, shell, Menu } = require("electron");
const path = require("path");
const fs = require("fs");

function indexHtmlPath() {
  if (app.isPackaged) {
    const packaged = path.join(process.resourcesPath, "web", "index.html");
    if (fs.existsSync(packaged)) return packaged;
  }
  return path.join(__dirname, "..", "index.html");
}

function stripEmbedBlockers() {
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const headers = Object.assign({}, details.responseHeaders);
    for (const key of Object.keys(headers)) {
      const k = key.toLowerCase();
      if (k === "x-frame-options") {
        delete headers[key];
      } else if (k === "content-security-policy" || k === "content-security-policy-report-only") {
        headers[key] = headers[key].map((value) =>
          value
            .split(";")
            .filter((directive) => !/^\s*frame-ancestors\b/i.test(directive))
            .join(";")
        );
      }
    }
    callback({ responseHeaders: headers });
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 720,
    minHeight: 520,
    title: "Hayato Browser",
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webviewTag: true,
    },
  });

  // window.open は外部ブラウザへ（アプリ内タブは通常リンクで開く）
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });

  win.loadFile(indexHtmlPath());
  return win;
}

app.whenReady().then(() => {
  stripEmbedBlockers();
  Menu.setApplicationMenu(null);
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
