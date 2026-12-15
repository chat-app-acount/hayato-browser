/* ============================================================
   Hayato Browser デスクトップ版（Electron / Windows・Mac・Linux）
   - Web版と同じ画面を読み込む
   - ページ表示は <webview>（本物のChromium・自分のIP・ログイン保持）
     なので ChatGPT などプロキシを弾くサイトも普通に開く
   - 埋め込み禁止ヘッダー（X-Frame-Options / CSP frame-ancestors）は
     ゲスト側でのみ外す
   ============================================================ */
const { app, BrowserWindow, session, shell, Menu, dialog, ipcMain, nativeImage } = require("electron");
const path = require("path");
const fs = require("fs");

const APP_NAME = "Hayato Browser";
const GUEST_PARTITION = "persist:hayato";
const EXTERNAL_PROTOCOLS = /^(mailto|tel|sms|facetime|maps|geo):/i;

let mainWindow = null;

/* ---------- パス ---------- */
function webIndexPath() {
  if (app.isPackaged) {
    const packaged = path.join(process.resourcesPath, "web", "index.html");
    if (fs.existsSync(packaged)) return packaged;
  }
  return path.join(__dirname, "..", "index.html");
}
function iconPath() {
  const candidates = [
    path.join(__dirname, "build", "icon.png"),
    path.join(process.resourcesPath || "", "web", "icon.svg"),
    path.join(__dirname, "..", "icon.svg"),
  ];
  return candidates.find((p) => p && fs.existsSync(p));
}

/* ---------- ウィンドウ状態の保存 ---------- */
const stateFile = () => path.join(app.getPath("userData"), "window-state.json");
function loadWindowState() {
  try {
    const s = JSON.parse(fs.readFileSync(stateFile(), "utf8"));
    if (s && s.width >= 720 && s.height >= 520) return s;
  } catch {}
  return { width: 1360, height: 880 };
}
function saveWindowState(win) {
  try {
    const b = win.getBounds();
    fs.writeFileSync(stateFile(), JSON.stringify({ ...b, maximized: win.isMaximized() }));
  } catch {}
}

/* ---------- 埋め込み禁止ヘッダーの除去（ゲスト＋本体） ---------- */
function stripEmbedBlockers(sess) {
  sess.webRequest.onHeadersReceived((details, callback) => {
    const headers = Object.assign({}, details.responseHeaders);
    for (const key of Object.keys(headers)) {
      const k = key.toLowerCase();
      if (k === "x-frame-options") {
        delete headers[key];
      } else if (k === "content-security-policy" || k === "content-security-policy-report-only") {
        headers[key] = headers[key].map((value) =>
          value.split(";").filter((d) => !/^\s*frame-ancestors\b/i.test(d)).join(";"));
      }
    }
    callback({ responseHeaders: headers });
  });
}

/* ---------- 外部プロトコル / URL 振り分け ---------- */
function handleUrlFromGuest(url) {
  if (!url) return;
  if (/^https?:/i.test(url)) {
    if (mainWindow) mainWindow.webContents.send("hayato:open-tab", url);
  } else if (EXTERNAL_PROTOCOLS.test(url)) {
    shell.openExternal(url).catch(() => {});
  }
  // file: javascript: data: などは開かない
}
ipcMain.handle("hayato:open-external", (_e, url) => {
  if (/^https?:/i.test(String(url || "")) || EXTERNAL_PROTOCOLS.test(String(url || ""))) {
    return shell.openExternal(url);
  }
  return false;
});

/* ---------- ダウンロード ---------- */
function setupDownloads(sess) {
  sess.on("will-download", (_event, item) => {
    const name = item.getFilename();
    const savePath = path.join(app.getPath("downloads"), name);
    item.setSavePath(savePath);
    const send = (state) => {
      if (mainWindow) mainWindow.webContents.send("hayato:download", { name, state, path: savePath });
    };
    send("started");
    item.on("done", (_e, state) => send(state === "completed" ? "completed" : state));
  });
}

/* ---------- ショートカット（ゲストにフォーカスがあっても効く） ---------- */
const SHORTCUTS = [
  ["t", false, "new-tab"], ["w", false, "close-tab"], ["l", false, "address"],
  ["r", false, "reload"], ["k", false, "palette"], ["k", true, "panel"],
  ["d", false, "bookmark"], ["f", false, "find"],
];
function shortcutAction(input) {
  if (input.type !== "keyDown") return null;
  const mod = input.control || input.meta;
  const key = String(input.key || "").toLowerCase();
  if (mod && key === "tab") return input.shift ? "prev-tab" : "next-tab";
  if (mod && /^[1-9]$/.test(key)) return "tab-" + key;
  if (input.alt && key === "arrowleft") return "back";
  if (input.alt && key === "arrowright") return "forward";
  if (key === "f5") return "reload";
  if (!mod) return null;
  for (const [k, shift, action] of SHORTCUTS) {
    if (key === k && !!input.shift === shift) return action;
  }
  return null;
}
function wireShortcuts(contents) {
  contents.on("before-input-event", (event, input) => {
    const action = shortcutAction(input);
    if (action && mainWindow) {
      event.preventDefault();
      mainWindow.webContents.send("hayato:shortcut", action);
    }
  });
}

/* ---------- 右クリックメニュー（ゲスト） ---------- */
function wireContextMenu(contents) {
  contents.on("context-menu", (_event, params) => {
    const items = [];
    if (params.linkURL) {
      items.push(
        { label: "リンクを新しいタブで開く", click: () => handleUrlFromGuest(params.linkURL) },
        { label: "リンクのアドレスをコピー", click: () => require("electron").clipboard.writeText(params.linkURL) },
        { type: "separator" },
      );
    }
    if (params.mediaType === "image" && params.srcURL) {
      items.push(
        { label: "画像を新しいタブで開く", click: () => handleUrlFromGuest(params.srcURL) },
        { label: "画像のアドレスをコピー", click: () => require("electron").clipboard.writeText(params.srcURL) },
        { type: "separator" },
      );
    }
    items.push(
      { label: "戻る", enabled: contents.canGoBack(), click: () => contents.goBack() },
      { label: "進む", enabled: contents.canGoForward(), click: () => contents.goForward() },
      { label: "再読み込み", click: () => contents.reload() },
      { type: "separator" },
      { role: "copy", label: "コピー" },
      { role: "paste", label: "貼り付け" },
      { role: "selectAll", label: "すべて選択" },
    );
    if (!app.isPackaged) {
      items.push({ type: "separator" },
        { label: "検証", click: () => contents.inspectElement(params.x, params.y) });
    }
    Menu.buildFromTemplate(items).popup({ window: mainWindow || undefined });
  });
}

/* ---------- ゲスト（webview）の面倒を見る ---------- */
app.on("web-contents-created", (_event, contents) => {
  if (contents.getType() === "webview") {
    contents.setWindowOpenHandler(({ url }) => {
      handleUrlFromGuest(url);
      return { action: "deny" };
    });
    contents.on("will-navigate", (event, url) => {
      if (EXTERNAL_PROTOCOLS.test(url)) {
        event.preventDefault();
        shell.openExternal(url).catch(() => {});
      } else if (!/^(https?|about|data|blob):/i.test(url)) {
        event.preventDefault();
      }
    });
    wireShortcuts(contents);
    wireContextMenu(contents);
  }
});

/* ---------- アプリメニュー（日本語） ---------- */
function sendAction(action) {
  if (mainWindow) mainWindow.webContents.send("hayato:shortcut", action);
}
function buildMenu() {
  const isMac = process.platform === "darwin";
  const template = [
    ...(isMac ? [{ label: APP_NAME, submenu: [
      { role: "about", label: `${APP_NAME} について` }, { type: "separator" },
      { role: "hide", label: "隠す" }, { role: "quit", label: "終了" },
    ] }] : []),
    { label: "ファイル", submenu: [
      { label: "新しいタブ", accelerator: "CmdOrCtrl+T", click: () => sendAction("new-tab") },
      { label: "タブを閉じる", accelerator: "CmdOrCtrl+W", click: () => sendAction("close-tab") },
      { type: "separator" },
      isMac ? { role: "close", label: "ウィンドウを閉じる" } : { role: "quit", label: "終了" },
    ] },
    { label: "編集", submenu: [
      { role: "undo", label: "元に戻す" }, { role: "redo", label: "やり直す" },
      { type: "separator" },
      { role: "cut", label: "切り取り" }, { role: "copy", label: "コピー" },
      { role: "paste", label: "貼り付け" }, { role: "selectAll", label: "すべて選択" },
      { type: "separator" },
      { label: "ページ内を検索", accelerator: "CmdOrCtrl+F", click: () => sendAction("find") },
    ] },
    { label: "表示", submenu: [
      { label: "再読み込み", accelerator: "CmdOrCtrl+R", click: () => sendAction("reload") },
      { label: "アドレスバー", accelerator: "CmdOrCtrl+L", click: () => sendAction("address") },
      { label: "コマンド", accelerator: "CmdOrCtrl+K", click: () => sendAction("palette") },
      { type: "separator" },
      { role: "zoomIn", label: "拡大" }, { role: "zoomOut", label: "縮小" },
      { role: "resetZoom", label: "実際のサイズ" },
      { type: "separator" },
      { role: "togglefullscreen", label: "フルスクリーン" },
    ] },
    { label: "移動", submenu: [
      { label: "戻る", accelerator: "Alt+Left", click: () => sendAction("back") },
      { label: "進む", accelerator: "Alt+Right", click: () => sendAction("forward") },
      { label: "ホーム", click: () => sendAction("home") },
      { type: "separator" },
      { label: "次のタブ", accelerator: "Ctrl+Tab", click: () => sendAction("next-tab") },
      { label: "前のタブ", accelerator: "Ctrl+Shift+Tab", click: () => sendAction("prev-tab") },
    ] },
    { label: "ブックマーク", submenu: [
      { label: "ブックマークに追加", accelerator: "CmdOrCtrl+D", click: () => sendAction("bookmark") },
      { label: "ブックマーク一覧", click: () => sendAction("bookmarks") },
      { label: "履歴", click: () => sendAction("history") },
    ] },
    { label: "ヘルプ", submenu: [
      { label: "使い方", click: () => sendAction("help") },
      { label: "GitHub リポジトリ", click: () =>
        shell.openExternal("https://github.com/chat-app-acount/hayato-browser") },
      { label: `${APP_NAME} について`, click: () => {
        dialog.showMessageBox(mainWindow, {
          type: "info", title: APP_NAME,
          message: `${APP_NAME} v${app.getVersion()}`,
          detail: "検索もサイトもこの中で。ChatGPTなどもデスクトップ版ならそのまま開けます。",
        });
      } },
    ] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/* ---------- 自動更新（任意・失敗しても起動を妨げない） ---------- */
function setupAutoUpdate() {
  if (!app.isPackaged) return;
  try {
    const { autoUpdater } = require("electron-updater");
    autoUpdater.autoDownload = true;
    autoUpdater.checkForUpdatesAndNotify().catch(() => {});
  } catch {}
}

/* ---------- ウィンドウ ---------- */
function createWindow() {
  const state = loadWindowState();
  const icon = iconPath();
  mainWindow = new BrowserWindow({
    x: state.x, y: state.y,
    width: state.width, height: state.height,
    minWidth: 760, minHeight: 540,
    title: APP_NAME,
    backgroundColor: "#10141c",
    autoHideMenuBar: process.platform !== "darwin",
    icon: icon && icon.endsWith(".png") ? nativeImage.createFromPath(icon) : undefined,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webviewTag: true,
      preload: path.join(__dirname, "preload.js"),
    },
  });
  if (state.maximized) mainWindow.maximize();

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    handleUrlFromGuest(url);
    return { action: "deny" };
  });
  wireShortcuts(mainWindow.webContents);

  let saveTimer = null;
  const queueSave = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => mainWindow && saveWindowState(mainWindow), 400);
  };
  mainWindow.on("resize", queueSave);
  mainWindow.on("move", queueSave);
  mainWindow.on("close", () => saveWindowState(mainWindow));
  mainWindow.on("closed", () => { mainWindow = null; });

  mainWindow.loadFile(webIndexPath());

  if (process.env.HAYATO_SMOKE) {
    mainWindow.webContents.once("did-finish-load", async () => {
      try {
        const info = await mainWindow.webContents.executeJavaScript(
          `({title:document.title,badge:document.querySelector('.badge')?.textContent,` +
          `desktop:!!window.hayatoDesktop,webview:!!document.querySelector('#page-webview'),` +
          `tabs:document.querySelectorAll('.tab').length})`);
        console.log("HAYATO_SMOKE_OK " + JSON.stringify(info));
      } catch (e) {
        console.log("HAYATO_SMOKE_FAIL " + e.message);
      }
      setTimeout(() => app.quit(), 300);
    });
  }
  return mainWindow;
}

/* ---------- 起動 ---------- */
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", (_e, argv) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      const url = argv.find((a) => /^https?:\/\//i.test(a));
      if (url) mainWindow.webContents.send("hayato:open-tab", url);
    }
  });

  app.whenReady().then(() => {
    app.setName(APP_NAME);
    const guest = session.fromPartition(GUEST_PARTITION);
    stripEmbedBlockers(session.defaultSession);
    stripEmbedBlockers(guest);
    setupDownloads(guest);
    guest.setPermissionRequestHandler((_wc, permission, callback) => {
      // 通知・位置情報などは既定で拒否、メディア再生系は許可
      callback(["media", "fullscreen", "pointerLock"].includes(permission));
    });
    buildMenu();
    createWindow();
    setupAutoUpdate();
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
