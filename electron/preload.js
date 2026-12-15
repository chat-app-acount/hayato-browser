"use strict";
/* Hayato Browser デスクトップ版 preload: 安全な橋渡しだけを公開する */
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("hayatoDesktop", {
  isDesktop: true,
  platform: process.platform,
  versions: { electron: process.versions.electron, chrome: process.versions.chrome },
  onShortcut: (cb) => ipcRenderer.on("hayato:shortcut", (_e, action) => cb(action)),
  onOpenTab: (cb) => ipcRenderer.on("hayato:open-tab", (_e, url) => cb(url)),
  onDownload: (cb) => ipcRenderer.on("hayato:download", (_e, info) => cb(info)),
  openExternal: (url) => ipcRenderer.invoke("hayato:open-external", url),
});
