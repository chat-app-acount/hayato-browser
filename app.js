"use strict";
/* ============================================================
   Hayato Browser — 自分で改良できるブラウザ風アプリ
   静的サイト（GitHub Pages）で動作。データはlocalStorageに保存。
   ============================================================ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const STORE_KEY = "hayato-browser-v1";

const APP_VERSION = "2.1.1";
/* Bingは埋め込み可。Googleは igu=1 付きなら埋め込み可（2026-12-13実測）。
   DuckDuckGo/Yahoo! JAPANは埋め込み拒否のため外部で開く。 */
const SEARCH_ENGINES = {
  bing: { name: "Bing", url: "https://www.bing.com/search?q=", embeddable: true },
  google: { name: "Google", url: "https://www.google.com/search?igu=1&q=", embeddable: true },
  duckduckgo: { name: "DuckDuckGo", url: "https://duckduckgo.com/?q=", embeddable: false },
  yahoo: { name: "Yahoo! JAPAN", url: "https://search.yahoo.co.jp/search?p=", embeddable: false },
};
function searchEngine() { return SEARCH_ENGINES[state.settings.searchEngine] || SEARCH_ENGINES.bing; }
function searchUrl(q) { return searchEngine().url + encodeURIComponent(q); }
function isSearchQuery(input) {
  const q = String(input || "").trim();
  if (!q) return false;
  if (/^(https?|about|data):/i.test(q)) return false;
  if (/^localhost(:\d+)?(\/|$)/i.test(q)) return false;
  return !(/^[^\s]+\.[a-z]{2,}([/?#].*)?$/i.test(q) && !q.includes(" "));
}
/* 埋め込み（iframe）を拒否することが多いドメイン */
const EMBED_BLOCKERS = [
  "google.com", "google.co.jp", "github.com", "facebook.com", "instagram.com",
  "twitter.com", "x.com", "chatgpt.com", "claude.ai", "gemini.google.com",
  "amazon.co.jp", "amazon.com", "netflix.com", "line.me", "notion.so",
  "docs.google.com", "drive.google.com", "mail.google.com", "accounts.google.com",
  "apple.com", "microsoft.com", "live.com", "yahoo.co.jp", "search.yahoo.co.jp",
  "rakuten.co.jp", "duckduckgo.com", "youtube.com", "monica.im", "deepl.com",
  "translate.google.com", "weathernews.jp",
];
const THEME_PRESETS = [
  { name: "ミッドナイト", mode: "dark", accent: "#4f7cff", bg: "#0f172a" },
  { name: "サイバー", mode: "dark", accent: "#00e5a0", bg: "#071410" },
  { name: "サクラ", mode: "light", accent: "#e5638c", bg: "#fdf2f5" },
  { name: "オーシャン", mode: "light", accent: "#0284c7", bg: "#eaf6fd" },
  { name: "サンセット", mode: "dark", accent: "#ff8a3d", bg: "#1d120b" },
  { name: "モノクロ", mode: "dark", accent: "#c9d4e6", bg: "#101010" },
  { name: "フォレスト", mode: "dark", accent: "#7bc47f", bg: "#0d1a10" },
  { name: "ラベンダー", mode: "light", accent: "#7c5cd6", bg: "#f2eefc" },
];

function defaultState() {
  return {
    settings: {
      themeMode: "dark", accent: "#4f7cff", bg: "#0f172a", fontSize: 15, radius: 12,
      searchEngine: "bing", homepage: "", tabPosition: "top", showBookmarkBar: true,
      restoreTabs: true, confirmClose: false, panelSide: "right", panelWidth: 360,
      panelOpen: window.innerWidth > 900, customCss: "", zoom: 1,
      proxyUrl: "", apiKey: "", apiEndpoint: "https://api.openai.com/v1", apiModel: "gpt-4o-mini",
    },
    tabs: [], activeTabId: null,
    bookmarks: [
      { id: uid(), title: "Wikipedia", url: "https://ja.wikipedia.org/" },
      { id: uid(), title: "YouTube", url: "https://www.youtube.com/" },
      { id: uid(), title: "GitHub", url: "https://github.com/" },
    ],
    history: [], savedPages: [], notes: "", chat: [], panelTab: "chat",
    shortcuts: [
      { id: uid(), name: "YouTube", url: "https://www.youtube.com/", color: "#e62117" },
      { id: uid(), name: "Wikipedia", url: "https://ja.wikipedia.org/", color: "#5b6b85" },
      { id: uid(), name: "GitHub", url: "https://github.com/", color: "#24292f" },
      { id: uid(), name: "ChatGPT", url: "https://chatgpt.com/", color: "#10a37f" },
      { id: uid(), name: "Claude", url: "https://claude.ai/", color: "#d97757" },
      { id: uid(), name: "Monica", url: "https://monica.im/", color: "#6c5ce7" },
      { id: uid(), name: "天気", url: "https://weathernews.jp/", color: "#0284c7" },
      { id: uid(), name: "地図", url: "https://www.openstreetmap.org/", color: "#7bc47f" },
    ],
    customActions: [
      { id: uid(), name: "敬語に変換", prompt: "次の文章を丁寧な敬語に直してください。直した文章だけを出力してください：\n{input}" },
      { id: uid(), name: "小学生にも分かる説明", prompt: "次を小学生にも分かるように、たとえ話を使って説明してください：\n{input}" },
    ],
    playground: {
      html: "<h1>こんにちは、世界！</h1>\n<p>ここを書き換えて「実行」を押してみよう。</p>\n<button id=\"btn\">押してみて</button>",
      css: "body{font-family:sans-serif;padding:24px;background:#f4f7ff}\nh1{color:#4f7cff}\nbutton{background:#4f7cff;color:#fff;border:none;padding:10px 20px;border-radius:999px;cursor:pointer}",
      js: "let n=0;\ndocument.getElementById('btn').onclick=()=>{n++;alert(n+'回押された！');};",
    },
  };
}

let state = loadState();
function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    const base = defaultState();
    const merged = { ...base, ...parsed, settings: { ...base.settings, ...(parsed.settings || {}) } };
    /* v1の初期設定Google検索は埋め込み表示で確認画面になることがあるため、
       一度だけBing（アプリ内表示が安定）へ移行する。以後の変更は尊重する。 */
    if (!merged.settings.v2SearchMigrated) {
      if (merged.settings.searchEngine === "google") merged.settings.searchEngine = "bing";
      merged.settings.v2SearchMigrated = true;
    }
    return merged;
  } catch { return defaultState(); }
}
let saveTimer = null;
function flushSave() {
  clearTimeout(saveTimer);
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 容量超過などは無視 */ }
}
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, 120);
}
window.addEventListener("beforeunload", flushSave);
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.remove("hidden");
  clearTimeout(t._timer); t._timer = setTimeout(() => t.classList.add("hidden"), 2600);
}
async function copyText(text, msg = "コピーしました") {
  try { await navigator.clipboard.writeText(text); toast(msg); return true; }
  catch {
    const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta);
    ta.select(); try { document.execCommand("copy"); toast(msg); } catch { toast("コピーできませんでした"); }
    ta.remove(); return false;
  }
}
function downloadFile(name, content, type = "application/json") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* ---------- URL判定・変換 ---------- */
function normalizeInput(input) {
  const q = input.trim();
  if (!q) return null;
  if (/^(https?|about|data):/i.test(q)) return q;
  if (/^localhost(:\d+)?(\/|$)/i.test(q)) return "http://" + q;
  const looksLikeDomain = /^[^\s]+\.[a-z]{2,}([/?#].*)?$/i.test(q) && !q.includes(" ");
  if (looksLikeDomain) return "https://" + q;
  return searchUrl(q);
}
function hostnameOf(url) { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } }
function titleOf(url) {
  if (!url || url === "about:home") return "ホーム";
  if (url === "about:playground") return "コード実験場";
  const h = hostnameOf(url);
  try {
    const u = new URL(url);
    if (h.includes("google.") && u.pathname.includes("search")) return "検索: " + (u.searchParams.get("q") || "");
    if (h.includes("bing.com")) return "検索: " + (u.searchParams.get("q") || "");
    if (h.includes("duckduckgo.com")) return "検索: " + (u.searchParams.get("q") || "");
    if (h.includes("yahoo.co.jp")) return "検索: " + (u.searchParams.get("p") || "");
    if (h.includes("youtube")) return "YouTube";
    if (h.includes("wikipedia")) return decodeURIComponent(u.pathname.split("/").pop() || "Wikipedia").replace(/_/g, " ");
  } catch { /* noop */ }
  return h;
}
function iconOf(url) {
  if (!url || url === "about:home") return "⌂";
  if (url === "about:playground") return "</>";
  const h = hostnameOf(url);
  if (h.includes("youtube")) return "▶";
  if (h.includes("wikipedia")) return "W";
  if (h.includes("github")) return "🐙";
  if (h.includes("google")) return "G";
  return "🌐";
}
/* YouTube等を埋め込み可能URLへ変換 */
function embedUrl(url) {
  try {
    const u = new URL(url); const h = u.hostname.replace(/^www\./, "");
    if (h === "youtube.com" || h === "m.youtube.com") {
      const v = u.searchParams.get("v");
      if (v) return "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(v) + "?rel=0";
      if (u.pathname.startsWith("/shorts/")) return "https://www.youtube-nocookie.com/embed/" + u.pathname.split("/")[2];
      if (u.pathname === "/" || u.pathname === "") return url; // トップはそのまま（ブロック警告付き）
    }
    if (h === "youtu.be") return "https://www.youtube-nocookie.com/embed/" + u.pathname.slice(1);
    if (h === "google.com" && u.pathname.startsWith("/maps")) {
      const q = u.searchParams.get("q") || u.pathname.split("/place/")[1] || "Tokyo";
      return "https://maps.google.com/maps?q=" + encodeURIComponent(decodeURIComponent(q)) + "&output=embed";
    }
    if (h === "openstreetmap.org") return "https://www.openstreetmap.org/export/embed.html?bbox=139.6%2C35.6%2C139.85%2C35.75&layer=mapnik";
  } catch { /* noop */ }
  return url;
}
function likelyBlocked(url) {
  if (!url || url.startsWith("about:")) return false;
  if (typeof navigator !== "undefined" && /Electron/i.test(navigator.userAgent || "")) return false; // デスクトップ版はヘッダーを外すので全サイト表示可
  try {
    const u = new URL(url); const h = u.hostname.replace(/^www\./, "");
    if (h === "bing.com" && u.pathname.startsWith("/search")) return false;
    if ((h === "google.com" || h === "google.co.jp") && u.pathname.startsWith("/search") && u.searchParams.get("igu") === "1") return false;
    if (embedUrl(url) !== url) return false; // YouTube埋め込み・Googleマップ埋め込み等
    return EMBED_BLOCKERS.some((d) => h === d || h.endsWith("." + d));
  } catch { return false; }
}


/* ---------- 自前プロキシ（v2.1.1） ---------- */
function normalizeProxyUrl(input) {
  let v = String(input || "").trim();
  if (!v) return "";
  if (!/^https?:\/\//i.test(v)) v = "https://" + v;
  try {
    const u = new URL(v);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    if (!u.hostname.includes(".") && u.hostname !== "localhost") return "";
    return (u.origin + u.pathname).replace(/\/+$/, "");
  } catch { return ""; }
}
function proxyBase() { return normalizeProxyUrl(state.settings.proxyUrl); }
function proxyUrlFor(url) {
  const base = proxyBase();
  if (!base || !/^https?:/i.test(url || "")) return "";
  return base + "/?url=" + encodeURIComponent(url);
}
function isElectron() { return /Electron/i.test(navigator.userAgent || ""); }
function shouldUseProxy(tab, url) {
  if (!proxyBase() || !/^https?:/i.test(url || "")) return false;
  if (tab && tab.proxyOff) return false;
  if (tab && tab.forceProxy) return true;
  return likelyBlocked(url);
}
async function testProxy(rawUrl) {
  const base = normalizeProxyUrl(rawUrl);
  if (!base) throw new Error("URLの形式が正しくありません（例: https://hayato-proxy.〜.workers.dev）");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(base + "/health", { signal: ctrl.signal });
    const text = (await res.text()).trim();
    if (!res.ok || text !== "ok") throw new Error(`応答が想定と違います (${res.status}: ${text.slice(0, 40)})`);
    return base;
  } finally { clearTimeout(timer); }
}
function openProxySetup() {
  $("#proxy-setup-url").value = state.settings.proxyUrl || "";
  $("#proxy-setup-status").textContent = proxyBase() ? "設定済みです。変更する場合は新しいURLを貼ってください。" : "";
  $("#proxy-overlay").classList.remove("hidden");
  setTimeout(() => $("#proxy-setup-url").focus(), 40);
}
function closeProxySetup() { $("#proxy-overlay").classList.add("hidden"); }
async function saveProxyFrom(inputEl, statusEl) {
  const raw = inputEl.value.trim();
  if (!raw) { statusEl.textContent = "プロキシURLを貼り付けてください。"; return false; }
  statusEl.textContent = "接続テスト中…";
  try {
    const base = await testProxy(raw);
    state.settings.proxyUrl = base;
    save(); syncSettingsUI();
    statusEl.textContent = "接続できました ✓ 保存しました。サイトがこの中で開きます。";
    toast("🛰 プロキシを設定しました");
    const t = activeTab();
    if (t && !t.url.startsWith("about:")) { $("#page-frame").dataset.current = ""; showTab(t); }
    return true;
  } catch (e) {
    statusEl.textContent = "接続できませんでした：" + (e.message || e) + " URLとデプロイ状態を確認してください。";
    return false;
  }
}

/* ---------- 外観適用 ---------- */
function applySettings() {
  const s = state.settings;
  const dark = s.themeMode === "dark" || (s.themeMode === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.body.classList.toggle("light", !dark);
  document.body.classList.toggle("tabs-side", s.tabPosition === "side");
  document.body.classList.toggle("panel-left", s.panelSide === "left");
  const root = document.documentElement.style;
  root.setProperty("--accent", s.accent);
  root.setProperty("--bg", s.bg);
  root.setProperty("--font-size", s.fontSize + "px");
  root.setProperty("--radius", s.radius + "px");
  root.setProperty("--panel-width", s.panelWidth + "px");
  $("#bookmark-bar").style.display = s.showBookmarkBar ? "" : "none";
  $("#custom-css").textContent = s.customCss || "";
  $("#side-panel").classList.toggle("closed", !s.panelOpen);
  $("#zoom-label").textContent = Math.round(s.zoom * 100) + "%";
  applyZoom();
  const hasApi = !!s.apiKey;
  $("#panel-mode-badge").textContent = hasApi ? "AI接続可" : "ローカル処理";
  const cn = $("#chat-mode-note");
  if (cn) cn.textContent = hasApi ? "AI接続中：自由に質問できます（コマンドも使えます）" : "ローカルコマンドで動作中。「ヘルプ」でできることを表示";
  $("#ai-run").classList.toggle("hidden", !hasApi);
}
function applyZoom() {
  const z = state.settings.zoom, frame = $("#page-frame");
  frame.style.transform = `scale(${z})`;
  frame.style.width = (100 / z) + "%";
  frame.style.height = (100 / z) + "%";
}

/* ---------- タブ管理 ---------- */
function activeTab() { return state.tabs.find((t) => t.id === state.activeTabId) || state.tabs[0]; }
function newTab(url = "about:home", activate = true) {
  const tab = { id: uid(), url, history: [url], hIndex: 0 };
  state.tabs.push(tab);
  if (activate) state.activeTabId = tab.id;
  save(); renderTabs(); if (activate) showTab(tab);
  return tab;
}
function closeTab(id) {
  const idx = state.tabs.findIndex((t) => t.id === id);
  if (idx < 0) return;
  if (state.settings.confirmClose && state.tabs.length > 1 && !confirm("このタブを閉じますか？")) return;
  state.tabs.splice(idx, 1);
  if (!state.tabs.length) { newTab("about:home"); return; }
  if (state.activeTabId === id) state.activeTabId = state.tabs[Math.min(idx, state.tabs.length - 1)].id;
  save(); renderTabs(); showTab(activeTab());
}
function duplicateTab(id) {
  const src = state.tabs.find((t) => t.id === id); if (!src) return;
  const tab = { id: uid(), url: src.url, history: [...src.history], hIndex: src.hIndex };
  state.tabs.splice(state.tabs.indexOf(src) + 1, 0, tab);
  state.activeTabId = tab.id; save(); renderTabs(); showTab(tab);
}
function renderTabs() {
  const wrap = $("#tabs"); wrap.innerHTML = "";
  state.tabs.forEach((tab, i) => {
    const el = document.createElement("div");
    el.className = "tab" + (tab.id === state.activeTabId ? " active" : "");
    el.setAttribute("role", "tab"); el.setAttribute("aria-selected", tab.id === state.activeTabId);
    el.title = tab.url === "about:home" ? "ホーム" : tab.url;
    el.innerHTML = `<span class="tab-icon">${esc(iconOf(tab.url))}</span><span class="tab-title">${esc(titleOf(tab.url))}</span><button class="tab-close" aria-label="タブを閉じる">✕</button>`;
    el.addEventListener("click", (e) => {
      if (e.target.closest(".tab-close")) { closeTab(tab.id); return; }
      state.activeTabId = tab.id; save(); renderTabs(); showTab(tab);
    });
    el.addEventListener("auxclick", (e) => { if (e.button === 1) closeTab(tab.id); });
    el.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      showContextMenu(e.clientX, e.clientY, [
        { label: "タブを複製", fn: () => duplicateTab(tab.id) },
        { label: "ブックマークに追加", fn: () => addBookmark(titleOf(tab.url), tab.url) },
        { label: "外部で開く ↗", fn: () => openExternal(tab.url) },
        { label: "他のタブを閉じる", fn: () => { state.tabs = [tab]; state.activeTabId = tab.id; save(); renderTabs(); showTab(tab); } },
        { label: "タブを閉じる", danger: true, fn: () => closeTab(tab.id) },
      ]);
    });
    el.dataset.index = i;
    wrap.appendChild(el);
  });
  const act = $(".tab.active", wrap);
  if (act) act.scrollIntoView({ block: "nearest", inline: "nearest" });
}
let loadTimer = null;
function showTab(tab) {
  if (!tab) return;
  const url = tab.url;
  const readerOn = tab.viewMode === "reader" && !url.startsWith("about:");
  $("#home-view").classList.toggle("hidden", url !== "about:home");
  $("#playground-view").classList.toggle("hidden", url !== "about:playground");
  $("#reader-view").classList.toggle("hidden", !readerOn);
  $("#web-view").classList.toggle("hidden", readerOn || url === "about:home" || url === "about:playground");
  const bar = $("#address-bar");
  bar.value = url.startsWith("about:") ? "" : url;
  $("#address-icon").textContent = url.startsWith("https://") ? "🔒" : url.startsWith("about:") ? "⌂" : "🔍";
  $("#back-btn").disabled = tab.hIndex <= 0;
  $("#forward-btn").disabled = tab.hIndex >= tab.history.length - 1;
  updateBookmarkStar();
  if (url === "about:home") { renderHome(); return; }
  if (url === "about:playground") { renderPlayground(); return; }
  if (readerOn) { openReader(tab, url); return; }
  loadPage(url);
}
function loadPage(url) {
  const frame = $("#page-frame");
  const tab = activeTab();
  const blocked = likelyBlocked(url);
  const useProxy = shouldUseProxy(tab, url);
  const target = useProxy ? proxyUrlFor(url) : embedUrl(url);
  const showCard = blocked && !useProxy;
  $("#blocked-card").classList.toggle("hidden", !showCard);
  $("#iframe-wrap").classList.toggle("hidden", showCard);
  $("#proxy-bar").classList.toggle("hidden", !useProxy);
  $("#proxy-btn").classList.toggle("active", !!useProxy);
  $("#embed-banner").classList.add("hidden");
  if (showCard) {
    $("#blocked-title").textContent = `「${hostnameOf(url)}」はこのままでは表示できません`;
    clearTimeout(loadTimer);
    $("#loading-bar").classList.remove("active"); $("#loading-bar").classList.add("done");
    if (frame.dataset.current !== "about:blank") { frame.dataset.current = "about:blank"; frame.src = "about:blank"; }
    return;
  }
  const bar = $("#loading-bar");
  bar.classList.remove("done"); bar.classList.add("active");
  clearTimeout(loadTimer);
  loadTimer = setTimeout(() => {
    bar.classList.remove("active"); bar.classList.add("done");
    $("#embed-banner-text").textContent = useProxy
      ? "プロキシ経由の読み込みに時間がかかっています。表示されない場合はリーダーか外部表示を試してください。"
      : "読み込みに時間がかかっています。表示されない場合は、リーダーモードで本文を読めます。";
    $("#embed-banner").classList.remove("hidden");
  }, 9000);
  if (frame.dataset.current !== target) { frame.dataset.current = target; frame.src = target; }
  else { bar.classList.remove("active"); bar.classList.add("done"); clearTimeout(loadTimer); }
}
$("#page-frame").addEventListener("load", () => {
  const bar = $("#loading-bar");
  bar.classList.remove("active"); bar.classList.add("done");
  clearTimeout(loadTimer);
});
function navigate(tab, url, push = true) {
  if (!tab || !url) return;
  tab.url = url;
  tab.viewMode = "web";
  tab.forceProxy = false;
  tab.proxyOff = false;
  if (push) {
    tab.history = tab.history.slice(0, tab.hIndex + 1);
    if (tab.history[tab.hIndex] !== url) tab.history.push(url);
    tab.hIndex = tab.history.length - 1;
  }
  if (!url.startsWith("about:")) {
    state.history.unshift({ url, title: titleOf(url), ts: Date.now() });
    state.history = state.history.slice(0, 500);
  }
  save(); renderTabs(); showTab(tab);
}
function goBack() { const t = activeTab(); if (t && t.hIndex > 0) { t.hIndex--; t.url = t.history[t.hIndex]; save(); renderTabs(); showTab(t); } }
function goForward() { const t = activeTab(); if (t && t.hIndex < t.history.length - 1) { t.hIndex++; t.url = t.history[t.hIndex]; save(); renderTabs(); showTab(t); } }
function openExternal(url) {
  if (!url || url.startsWith("about:")) { toast("外部で開けるページではありません"); return; }
  window.open(url, "_blank", "noopener");
}
function goHome() {
  const hp = state.settings.homepage.trim();
  navigate(activeTab(), hp ? normalizeInput(hp) : "about:home");
}

/* ---------- ホーム ---------- */
function renderHome() {
  const grid = $("#shortcut-grid"); grid.innerHTML = "";
  state.shortcuts.forEach((sc) => {
    const el = document.createElement("div");
    el.className = "shortcut"; el.setAttribute("role", "button"); el.tabIndex = 0;
    el.title = sc.url;
    el.innerHTML = `<div class="sc-icon" style="background:${esc(sc.color || "#4f7cff")}">${esc((sc.name || "?").slice(0, 1).toUpperCase())}</div><div class="sc-name">${esc(sc.name)}</div>`;
    const open = () => navigate(activeTab(), normalizeInput(sc.url));
    el.addEventListener("click", open);
    el.addEventListener("keydown", (e) => { if (e.key === "Enter") open(); });
    el.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      showContextMenu(e.clientX, e.clientY, [
        { label: "開く", fn: open },
        { label: "新しいタブで開く", fn: () => newTab(normalizeInput(sc.url)) },
        { label: "編集", fn: () => openDialog("ショートカットを編集", sc.name, sc.url, (name, url) => { sc.name = name; sc.url = url; save(); renderHome(); }) },
        { label: "削除", danger: true, fn: () => { state.shortcuts = state.shortcuts.filter((x) => x.id !== sc.id); save(); renderHome(); } },
      ]);
    });
    grid.appendChild(el);
  });
  const hist = $("#home-history"); hist.innerHTML = "";
  const recent = state.history.slice(0, 8);
  if (!recent.length) hist.innerHTML = `<li class="empty">まだ履歴がありません</li>`;
  recent.forEach((h) => {
    const li = document.createElement("li");
    li.textContent = `${iconOf(h.url)} ${h.title} — ${hostnameOf(h.url)}`;
    li.title = h.url;
    li.addEventListener("click", () => navigate(activeTab(), h.url));
    hist.appendChild(li);
  });
  const notes = $("#home-notes");
  if (notes.value !== state.notes) notes.value = state.notes;
  $("#home-notes-count").textContent = state.notes.length + "文字";
}
function tickClock() {
  const now = new Date();
  $("#clock-time").textContent = now.toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" });
  $("#clock-date").textContent = now.toLocaleDateString("ja-JP", { year: "numeric", month: "long", day: "numeric", weekday: "long" });
  const h = now.getHours();
  $("#greeting").textContent = h < 5 ? "夜更かしですね。無理せずに。" : h < 11 ? "おはようございます。今日も任務開始。" : h < 17 ? "こんにちは。作業を進めましょう。" : h < 22 ? "こんばんは。お疲れさまです。" : "そろそろ休む時間かもしれません。";
}

/* ---------- ブックマーク ---------- */
function isBookmarked(url) { return state.bookmarks.some((b) => b.url === url); }
function updateBookmarkStar() {
  const t = activeTab(); const btn = $("#bookmark-toggle");
  const on = t && !t.url.startsWith("about:") && isBookmarked(t.url);
  btn.textContent = on ? "★" : "☆"; btn.classList.toggle("starred", !!on);
}
function addBookmark(title, url) {
  if (!url || url.startsWith("about:")) { toast("このページはブックマークできません"); return; }
  if (isBookmarked(url)) { toast("すでにブックマーク済みです"); return; }
  state.bookmarks.push({ id: uid(), title: title || titleOf(url), url });
  save(); renderBookmarkBar(); updateBookmarkStar(); toast("ブックマークに追加しました ★");
}
function renderBookmarkBar() {
  const bar = $("#bookmark-bar"); bar.innerHTML = "";
  state.bookmarks.forEach((bm) => {
    const chip = document.createElement("button");
    chip.className = "bm-chip"; chip.title = bm.url;
    chip.innerHTML = `<span>${esc(iconOf(bm.url))} ${esc(bm.title)}</span>`;
    chip.addEventListener("click", () => navigate(activeTab(), bm.url));
    chip.addEventListener("contextmenu", (e) => { e.preventDefault(); bookmarkMenu(e, bm); });
    bar.appendChild(chip);
  });
}
function bookmarkMenu(e, bm) {
  showContextMenu(e.clientX, e.clientY, [
    { label: "開く", fn: () => navigate(activeTab(), bm.url) },
    { label: "新しいタブで開く", fn: () => newTab(bm.url) },
    { label: "外部で開く ↗", fn: () => openExternal(bm.url) },
    { label: "編集", fn: () => openDialog("ブックマークを編集", bm.title, bm.url, (name, url) => { bm.title = name; bm.url = normalizeInput(url) || url; save(); renderBookmarkBar(); renderDrawer(); }) },
    { label: "削除", danger: true, fn: () => { state.bookmarks = state.bookmarks.filter((x) => x.id !== bm.id); save(); renderBookmarkBar(); updateBookmarkStar(); renderDrawer(); } },
  ]);
}

/* ---------- ドロワー（一覧） ---------- */
let drawerMode = "bookmarks";
function openDrawer(mode) {
  drawerMode = mode;
  $("#drawer").classList.remove("hidden");
  $$(".drawer-tab").forEach((b) => b.classList.toggle("active", b.dataset.drawer === mode));
  $("#drawer-search").value = "";
  renderDrawer();
}
function closeDrawer() { $("#drawer").classList.add("hidden"); }
function drawerItem(title, sub, onClick, menuFn, deleteFn) {
  const el = document.createElement("div"); el.className = "drawer-item";
  el.innerHTML = `<div class="di-main"><div class="di-title">${esc(title)}</div><div class="di-url">${esc(sub)}</div></div>`;
  if (menuFn) {
    const b = document.createElement("button"); b.className = "di-btn"; b.textContent = "⋯"; b.setAttribute("aria-label", "メニュー");
    b.addEventListener("click", (e) => { e.stopPropagation(); menuFn(e); }); el.appendChild(b);
  }
  if (deleteFn) {
    const b = document.createElement("button"); b.className = "di-btn"; b.textContent = "✕"; b.setAttribute("aria-label", "削除");
    b.addEventListener("click", (e) => { e.stopPropagation(); deleteFn(); }); el.appendChild(b);
  }
  el.addEventListener("click", onClick);
  return el;
}
function renderDrawer() {
  const list = $("#drawer-list"), actions = $("#drawer-actions");
  const q = $("#drawer-search").value.trim().toLowerCase();
  const match = (...ss) => !q || ss.some((s) => String(s).toLowerCase().includes(q));
  list.innerHTML = ""; actions.innerHTML = "";
  $("#drawer-notes").classList.toggle("hidden", drawerMode !== "notes");
  list.classList.toggle("hidden", drawerMode === "notes");
  $("#drawer-search").classList.toggle("hidden", drawerMode === "notes");

  if (drawerMode === "bookmarks") {
    actions.innerHTML = `<button class="primary-btn small" id="da-add-bm">＋ 追加</button>
      <button class="text-btn" id="da-export-bm">書き出し</button>
      <label class="text-btn file-label">読み込み<input type="file" id="da-import-bm" accept="application/json" hidden></label>`;
    $("#da-add-bm").onclick = () => openDialog("ブックマークを追加", "", "", (name, url) => {
      const u = normalizeInput(url); if (u) { state.bookmarks.push({ id: uid(), title: name || titleOf(u), url: u }); save(); renderBookmarkBar(); renderDrawer(); }
    });
    $("#da-export-bm").onclick = exportBookmarks;
    $("#da-import-bm").onchange = (e) => importBookmarksFile(e.target.files[0]);
    const items = state.bookmarks.filter((b) => match(b.title, b.url));
    if (!items.length) list.innerHTML = `<p class="empty-note">ブックマークがありません</p>`;
    items.forEach((bm) => list.appendChild(drawerItem(`${iconOf(bm.url)} ${bm.title}`, bm.url,
      () => navigate(activeTab(), bm.url), (e) => bookmarkMenu(e, bm),
      () => { state.bookmarks = state.bookmarks.filter((x) => x.id !== bm.id); save(); renderBookmarkBar(); updateBookmarkStar(); renderDrawer(); })));
  } else if (drawerMode === "history") {
    actions.innerHTML = `<button class="text-btn danger" id="da-clear-hist">履歴をすべて消去</button>`;
    $("#da-clear-hist").onclick = () => { if (confirm("履歴をすべて消去しますか？")) { state.history = []; save(); renderDrawer(); renderHome(); } };
    const items = state.history.filter((h) => match(h.title, h.url));
    if (!items.length) list.innerHTML = `<p class="empty-note">履歴がありません</p>`;
    items.slice(0, 200).forEach((h) => list.appendChild(drawerItem(`${iconOf(h.url)} ${h.title}`,
      `${hostnameOf(h.url)} · ${new Date(h.ts).toLocaleString("ja-JP")}`,
      () => navigate(activeTab(), h.url), null,
      () => { state.history = state.history.filter((x) => x !== h); save(); renderDrawer(); })));
  } else if (drawerMode === "saved") {
    actions.innerHTML = `<button class="primary-btn small" id="da-save-cur">⬇ 現在のページを保存</button>`;
    $("#da-save-cur").onclick = saveCurrentPage;
    const items = state.savedPages.filter((p) => match(p.title, p.url));
    if (!items.length) list.innerHTML = `<p class="empty-note">保存したページがありません。⬇ボタンで現在のページを保存できます。</p>`;
    items.forEach((p) => list.appendChild(drawerItem(`⬇ ${p.title}`,
      `${hostnameOf(p.url)} · ${new Date(p.ts).toLocaleString("ja-JP")}`,
      () => navigate(activeTab(), p.url),
      (e) => showContextMenu(e.clientX, e.clientY, [
        { label: "外部で開く ↗", fn: () => openExternal(p.url) },
        { label: "URLをコピー", fn: () => copyText(p.url, "URLをコピーしました") },
      ]),
      () => { state.savedPages = state.savedPages.filter((x) => x.id !== p.id); save(); renderDrawer(); })));
  } else if (drawerMode === "notes") {
    const ta = $("#drawer-notes-text");
    if (ta.value !== state.notes) ta.value = state.notes;
    $("#drawer-notes-count").textContent = state.notes.length + "文字";
  }
}
function saveCurrentPage() {
  const t = activeTab();
  if (!t || t.url.startsWith("about:")) { toast("保存できるページではありません"); return; }
  if (state.savedPages.some((p) => p.url === t.url)) { toast("すでに保存済みです"); return; }
  state.savedPages.unshift({ id: uid(), title: titleOf(t.url), url: t.url, ts: Date.now() });
  save(); toast("保存リストに追加しました ⬇"); renderDrawer();
}
function exportBookmarks() { downloadFile("hayato-bookmarks.json", JSON.stringify(state.bookmarks, null, 2)); toast("ブックマークを書き出しました"); }
async function importBookmarksFile(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const arr = Array.isArray(data) ? data : data.bookmarks;
    if (!Array.isArray(arr)) throw new Error("形式が違います");
    let added = 0;
    arr.forEach((b) => {
      if (b && b.url && !isBookmarked(b.url)) { state.bookmarks.push({ id: uid(), title: b.title || titleOf(b.url), url: b.url }); added++; }
    });
    save(); renderBookmarkBar(); renderDrawer(); toast(`ブックマークを${added}件読み込みました`);
  } catch { toast("読み込みに失敗しました（JSON形式を確認）"); }
}

/* ---------- コンテキストメニュー / ダイアログ ---------- */
function showContextMenu(x, y, items) {
  const menu = $("#context-menu"); menu.innerHTML = "";
  items.forEach((it) => {
    const b = document.createElement("button");
    b.textContent = it.label; if (it.danger) b.className = "danger"; b.setAttribute("role", "menuitem");
    b.addEventListener("click", () => { hideContextMenu(); it.fn(); });
    menu.appendChild(b);
  });
  menu.classList.remove("hidden");
  menu.style.left = Math.min(x, window.innerWidth - 210) + "px";
  menu.style.top = Math.min(y, window.innerHeight - items.length * 42 - 16) + "px";
}
function hideContextMenu() { $("#context-menu").classList.add("hidden"); }
document.addEventListener("click", (e) => { if (!e.target.closest("#context-menu")) hideContextMenu(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { hideContextMenu(); closeDrawer(); $("#find-bar").classList.add("hidden"); closePalette(); hideSuggestions(); } });

let dialogCallback = null;
function openDialog(title, name, url, cb) {
  $("#dialog-title").textContent = title;
  $("#dialog-name").value = name || ""; $("#dialog-url").value = url || "";
  dialogCallback = cb;
  $("#dialog-overlay").classList.remove("hidden");
  $("#dialog-name").focus();
}
function closeDialog() { $("#dialog-overlay").classList.add("hidden"); dialogCallback = null; }

/* ---------- ページ内検索（ホーム・メモ内のみ。iframe内は仕様上不可） ---------- */
function runFind() {
  const q = $("#find-input").value.trim();
  const count = $("#find-count");
  if (!q) { count.textContent = ""; return; }
  const tab = activeTab();
  if (tab && !tab.url.startsWith("about:")) {
    count.innerHTML = `埋め込み内は検索不可 <button class="text-btn" id="find-site">サイト内検索 ↗</button>`;
    $("#find-site").onclick = () => {
      openSearch(`site:${hostnameOf(tab.url)} ${q}`, true);
    };
    return;
  }
  const hay = (state.notes + " " + state.shortcuts.map((s) => s.name).join(" ") + " " + state.history.map((h) => h.title).join(" ")).toLowerCase();
  const n = hay.split(q.toLowerCase()).length - 1;
  count.textContent = n ? `${n}件ヒット（メモ・ショートカット・履歴内）` : "見つかりませんでした";
}

/* ============================================================
サイドパネル：ローカル処理ツール（偽AIは出さない）
============================================================ */
function setResult(text, label = "ローカル処理") {
const el = $("#assist-result");
el.textContent = text; el.classList.remove("loading");
$("#result-label").textContent = label;
}
function assistInput() { return $("#assist-input").value.trim();}
function needInput() {
if (assistInput()) return false;
setResult("まず上の欄に、問題・文章・式を入れてください。\n例）3x + 5 = 20\n例）(1200 × 0.08) + 300\n例）要約したい長い文章");
$("#assist-input").focus(); return true;
}
const fmtNum = (n) => {
if (!isFinite(n)) return String(n);
const r = Math.round(n * 1e10) / 1e10;
return Number.isInteger(r)? r.toLocaleString("ja-JP"): String(r);
};

/* --- 安全な式評価（許可文字・関数のみ） --- */
function evalExpression(src) {
let expr = src.replace(/[×✕]/g, "*").replace(/÷/g, "/").replace(/[−ー]/g, "-")
.replace(/,/g, "").replace(/π/g, "pi").replace(/\^/g, "**").replace(/√\s*\(/g, "sqrt(")
.replace(/(\d+(?:\.\d+)?)%/g, "($1/100)");
if (!/^[0-9+\-*/().\s*a-zA-Z]+$/.test(expr)) throw new Error("式として読めませんでした");
const allowed = { sqrt: Math.sqrt, abs: Math.abs, sin: Math.sin, cos: Math.cos, tan: Math.tan, log: Math.log10, ln: Math.log, pi: Math.PI, e: Math.E, floor: Math.floor, ceil: Math.ceil, round: Math.round};
const ids = expr.match(/[a-zA-Z]+/g) || [];
for (const id of ids) if (!(id in allowed)) throw new Error(`「${id}」は使えません（使える関数: sqrt, sin, cos, tan, log, ln, abs）`);
const fn = new Function(...Object.keys(allowed), `"use strict"; return (${expr});`);
const val = fn(...Object.values(allowed));
if (typeof val!== "number" || Number.isNaN(val)) throw new Error("計算結果が数値になりませんでした");
return val;
}
/* --- 方程式ソルバー（一次・二次） --- */
function parseLinearSide(side) {
// ax + b の形を {a, b} に。x^2 があれば {q} も返す
let s = side.replace(/\s+/g, "").replace(/[×✕]/g, "*").replace(/−/g, "-");
if (!s) return { q: 0, a: 0, b: 0};
s = s.replace(/-/g, "+-"); if (s.startsWith("+")) s = s.slice(1);
let q = 0, a = 0, b = 0;
for (const term of s.split("+")) {
if (!term) continue;
if (/x\^2|x²/.test(term)) {
const c = term.replace(/\*?x(\^2|²)/, "");
q += c === ""? 1: c === "-"? -1: evalExpression(c);
} else if (term.includes("x")) {
const c = term.replace(/\*?x/, "");
a += c === ""? 1: c === "-"? -1: evalExpression(c);
} else b += evalExpression(term);
}
return { q, a, b};
}
function solveEquation(src, explain) {
const norm = src.replace(/[＝]/g, "=").replace(/X/g, "x");
const parts = norm.split("=");
if (parts.length!== 2) return null;
const L = parseLinearSide(parts[0]), R = parseLinearSide(parts[1]);
const q = L.q - R.q, a = L.a - R.a, b = L.b - R.b;
const lines = [];
if (explain) lines.push(`方程式: ${src.trim()}`, "両辺を整理して、左辺 − 右辺 = 0 の形にします。");
if (Math.abs(q) > 1e-12) {
if (explain) lines.push(`${fmtNum(q)}x² + ${fmtNum(a)}x + ${fmtNum(b)} = 0`, "解の公式 x = (−b ± √(b²−4ac)) / 2a を使います。");
const disc = a * a - 4 * q * b;
if (disc < 0) return [...lines, `判別式 D = ${fmtNum(disc)} < 0 なので、実数解はありません。`].join("\n");
const r1 = (-a + Math.sqrt(disc)) / (2 * q), r2 = (-a - Math.sqrt(disc)) / (2 * q);
if (explain) lines.push(`判別式 D = ${fmtNum(a)}² − 4×${fmtNum(q)}×${fmtNum(b)} = ${fmtNum(disc)}`);
return [...lines, Math.abs(r1 - r2) < 1e-12? `答え: x = ${fmtNum(r1)}（重解）`: `答え: x = ${fmtNum(r1)}, x = ${fmtNum(r2)}`].join("\n");
}
if (Math.abs(a) < 1e-12) return Math.abs(b) < 1e-12? "恒等式です（xが何でも成り立ちます）。": "解はありません（矛盾した式です）。";
const x = -b / a;
if (explain) {
lines.push(`${fmtNum(a)}x + ${fmtNum(b)} = 0`, `${fmtNum(a)}x = ${fmtNum(-b)}`, `x = ${fmtNum(-b)} ÷ ${fmtNum(a)}`);
lines.push(`検算: 左辺に x=${fmtNum(x)} を代入すると両辺が一致します。`);
}
return [...lines, `答え: x = ${fmtNum(x)}`].join("\n");
}
function toolSolve(explain = false) {
if (needInput()) return;
const src = assistInput().replace(/^(答え|計算|解いて)[:：]?\s*/, "");
try {
if (src.includes("=") || src.includes("＝")) {
const r = solveEquation(src, explain);
if (r) { setResult(r); return;}
}
const val = evalExpression(src);
const lines = explain
? [`式: ${src}`, "演算の優先順位（括弧 → べき乗 → 掛け算・割り算 → 足し算・引き算）で計算します。", `答え: ${fmtNum(val)}`]
: [`${src} = ${fmtNum(val)}`];
setResult(lines.join("\n"));
} catch (e) {
setResult(`ローカルでは解けませんでした（${e.message}）。\n\n文章題や複雑な問題は、下の「AIに仕上げてもらう」からプロンプトをコピーして外部AIに渡すか、改良モードでAPIキーを設定すると自動生成できます。`);
}
}
/* --- 要約（抽出型：文の重要度スコア） --- */
function splitSentences(text) {
return text.replace(/\n+/g, " ").match(/[^。．.!?！？]+[。．.!?！？]?/g)?.map((s) => s.trim()).filter((s) => s.length > 3) || [];
}
function toolSummarize() {
if (needInput()) return;
const text = assistInput();
const sentences = splitSentences(text);
if (sentences.length <= 2) { setResult("要約するには文章が短すぎます（3文以上が目安）。\n\n" + text); return;}
const freq = new Map();
const grams = (s) => { const g = []; const clean = s.replace(/[\s、。．.!?！？「」『』（）]/g, ""); for (let i = 0; i < clean.length - 1; i++) g.push(clean.slice(i, i + 2)); return g;};
sentences.forEach((s) => grams(s).forEach((g) => freq.set(g, (freq.get(g) || 0) + 1)));
const scored = sentences.map((s, i) => {
const g = grams(s);
let score = g.reduce((sum, x) => sum + (freq.get(x) || 0), 0) / Math.max(g.length, 1);
if (i === 0) score *= 1.4; if (i === sentences.length - 1) score *= 1.2;
if (/つまり|結論|重要|要するに|まとめ/.test(s)) score *= 1.5;
return { s, i, score};
});
const k = Math.max(1, Math.min(5, Math.round(sentences.length / 4)));
const picked = [...scored].sort((a, b) => b.score - a.score).slice(0, k).sort((a, b) => a.i - b.i);
setResult(`（${sentences.length}文 → ${k}文を抽出）\n\n` + picked.map((p) => "・" + p.s).join("\n") +
`\n\n※ 抽出型のローカル要約です。自然な文章の要約はAI連携（下部）を使ってください。`);
}
/* --- 文章を整える（ルールベース） --- */
function toolPolish() {
if (needInput()) return;
let t = assistInput();
const before = t;
t = t.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n")
.replace(/([ぁ-んァ-ヶ一-龠])\s+([ぁ-んァ-ヶ一-龠])/g, "$1$2")
.replace(/、、+/g, "、").replace(/。。+/g, "。")
.replace(/([。！？])([^\s」』）\n])/g, "$1\n$2")
.replace(/です。です。/g, "です。").replace(/ます。ます。/g, "ます。");
const keigo = [["ください", "くださいませ"], ["ありがとう", "ありがとうございます"], ["すみません", "申し訳ございません"], ["わかりました", "承知いたしました"], ["思います", "存じます"]];
const suggestions = keigo.filter(([a]) => before.includes(a)).map(([a, b]) => `「${a}」→「${b}」`);
const lines = t.split("\n").map((s) => s.trim()).filter(Boolean);
let out = lines.join("\n");
if (out &&!/[。！？」』]$/.test(out)) out += "。";
setResult(out + (suggestions.length? `\n\n\n` + suggestions.join("\n"): "") +
`\n\n※ ルールベースの整形です（${before.length}字 → ${out.length}字）。本格的な推敲はAI連携を使ってください。`);
}
/* --- 文章の続き（構成テンプレート生成） --- */
function toolContinue() {
if (needInput()) return;
const text = assistInput();
const sentences = splitSentences(text);
const last = sentences[sentences.length - 1] || text.slice(-40);
const isMail = /様|御中|お世話になって|よろしくお願い/.test(text);
const isReport = /について|考察|結果|調査|実験/.test(text);
let scaffold;
if (isMail) scaffold = `\n・本題の補足: 「なお、〜につきましては、〜」\n・お願い/確認: 「ご確認のほど、よろしくお願いいたします。」\n・締め: 「ご不明な点がございましたら、お気軽にお知らせください。」\n・署名（名前・連絡先）`;
else if (isReport) scaffold = `\n1. 結果の整理: 「以上の結果から、〜であることが分かった。」\n2. 考察: 「この理由として、〜が考えられる。」\n3. 課題: 「一方で、〜という課題も残る。」\n4. 結論: 「結論として、〜が重要である。」`;
else scaffold = `\n1. 具体例: 「たとえば、〜。」\n2. 理由: 「なぜなら、〜だからだ。」\n3. 反対意見への配慮: 「もちろん、〜という見方もある。」\n4. まとめ: 「このように、〜だと考える。」`;
setResult(`直前の文: 「${last}」\n\n${scaffold}\n\n書き出しの候補:\n・「さらに、」\n・「一方で、」\n・「このことから、」\n\n※ ローカル生成の構成テンプレートです。自然な続き文の自動生成は、APIキー設定時または外部AI連携でできます。`);
}
/* --- 翻訳メモ / アイデア / 文字数 --- */
function toolTranslate() {
if (needInput()) return;
const text = assistInput();
const isJa = /[ぁ-んァ-ヶ一-龠]/.test(text);
const target = isJa? "en": "ja";
const deepl = `https://www.deepl.com/translator#${isJa? "ja/en": "en/ja"}/${encodeURIComponent(text.slice(0, 1500))}`;
const gtrans = `https://translate.google.com/?sl=auto&tl=${target}&text=${encodeURIComponent(text.slice(0, 1500))}&op=translate`;
setResult(`翻訳はローカルでは正確にできないため、外部翻訳へワンクリックで渡せるようにしました。\n\n対象: ${isJa? "日本語 → 英語": "外国語 → 日本語"}\n\n下のボタンから開いてください（入力文はURLに含まれます）。`);
const res = $("#assist-result");
const row = document.createElement("div"); row.className = "ai-row wrap"; row.style.marginTop = "10px";
[["DeepLで翻訳 ↗", deepl], ["Google翻訳 ↗", gtrans]].forEach(([label, url]) => {
const b = document.createElement("button"); b.className = "primary-btn small"; b.textContent = label;
b.onclick = () => window.open(url, "_blank", "noopener"); row.appendChild(b);
});
res.appendChild(row);
}
function toolIdea() {
if (needInput()) return;
const theme = assistInput().replace(/[。．]$/, "");
setResult(`\n\n` +
`■ 5W1Hで広げる\n・誰のため？（対象を変える）\n・いつ使う？（場面を変える）\n・どこで？（場所を変える）\n・なぜ必要？（目的を掘る）\n・どうやって？（手段を変える）\n\n` +
`■ 掛け算する\n・「${theme}」× ゲーム要素\n・「${theme}」× 自動化\n・「${theme}」× 誰かと一緒に\n・「${theme}」× 1日1分だけ\n\n` +
`■ 逆転させる\n・あえて不便にしたら？\n・有料/無料を逆にしたら？\n・一番の弱点を強みに変えたら？\n\n※ ローカル生成の発想フレームです。具体案の大量生成はAI連携が得意です。`);
}
function toolCount() {
if (needInput()) return;
const t = assistInput();
const noSpace = t.replace(/\s/g, "");
const sentences = splitSentences(t).length;
const kanji = (t.match(/[一-龠]/g) || []).length;
setResult(`文字数: ${t.length.toLocaleString()}字（空白除く ${noSpace.length.toLocaleString()}字）\n文の数: ${sentences}文\n漢字率: ${noSpace.length? Math.round(kanji / noSpace.length * 100): 0}%\n読了時間の目安: 約${Math.max(1, Math.round(noSpace.length / 500))}分（500字/分）\n原稿用紙: 約${(noSpace.length / 400).toFixed(1)}枚（400字詰め）`);
}

/* --- 単位変換 --- */
const UNITS = {
"長さ": { "mm": 0.001, "cm": 0.01, "m": 1, "km": 1000, "inch": 0.0254, "フィート": 0.3048, "マイル": 1609.344},
"重さ": { "g": 0.001, "kg": 1, "t": 1000, "ポンド": 0.453592},
"容量": { "mL": 0.001, "L": 1, "合": 0.18039, "升": 1.8039},
"データ": { "B": 1, "KB": 1024, "MB": 1024 ** 2, "GB": 1024 ** 3, "TB": 1024 ** 4},
"時間": { "秒": 1, "分": 60, "時間": 3600, "日": 86400},
"温度": { "℃": "C", "℉": "F", "K": "K"},
};
function fillUnitSelects() {
const opts = Object.entries(UNITS).flatMap(([cat, units]) =>
Object.keys(units).map((u) => `<option value="${cat}:${u}">${cat}・${u}</option>`)).join("");
$("#unit-from").innerHTML = opts; $("#unit-to").innerHTML = opts;
$("#unit-from").value = "長さ:cm"; $("#unit-to").value = "長さ:inch";
}
function convertUnit() {
const v = parseFloat($("#unit-value").value);
if (Number.isNaN(v)) { setResult("変換する数値を入れてください。"); return;}
const [catF, uF] = $("#unit-from").value.split(":");
const [catT, uT] = $("#unit-to").value.split(":");
if (catF!== catT) { setResult(`「${catF}」から「${catT}」へは変換できません。同じ種類を選んでください。`); return;}
let result;
if (catF === "温度") {
const c = uF === "℃"? v: uF === "℉"? (v - 32) * 5 / 9: v - 273.15;
result = uT === "℃"? c: uT === "℉"? c * 9 / 5 + 32: c + 273.15;
} else result = v * UNITS[catF][uF] / UNITS[catT][uT];
setResult(`${fmtNum(v)} ${uF} = ${fmtNum(result)} ${uT}`);
}

/* --- AIプロンプト連携 / API実行 --- */
const PROMPTS = {
solve: "次の問題を解いて、答えと簡単な理由を示してください：\n{input}",
explain: "次の問題の解き方を、順を追って分かりやすく説明してください：\n{input}",
continue: "次の文章の続きを、自然な流れで書いてください：\n{input}",
polish: "次の文章を、意味を変えずに読みやすく整えてください：\n{input}",
summarize: "次の文章を3行程度で要約してください：\n{input}",
translate: "次の文章を自然な日本語（日本語なら英語）に翻訳してください：\n{input}",
idea: "次について、具体的なアイデアを10個出してください：\n{input}",
};
const AI_SITES = {
chatgpt: "https://chatgpt.com/", claude: "https://claude.ai/",
gemini: "https://gemini.google.com/", monica: "https://monica.im/",
};
function buildPrompt(action) {
return (PROMPTS[action] || PROMPTS.solve).replace("{input}", assistInput());
}
async function runAi(promptText) {
const s = state.settings;
if (!s.apiKey) { await copyText(promptText, "プロンプトをコピーしました。外部AIに貼り付けてください"); return;}
const el = $("#assist-result");
el.textContent = "AIが生成中…"; el.classList.add("loading");
$("#result-label").textContent = "AI生成";
try {
const endpoint = s.apiEndpoint.replace(/\/$/, "") + "/chat/completions";
const ctrl = new AbortController();
const timer = setTimeout(() => ctrl.abort(), 90000);
const res = await fetch(endpoint, {
method: "POST", signal: ctrl.signal,
headers: { "Content-Type": "application/json", "Authorization": "Bearer " + s.apiKey},
body: JSON.stringify({
model: s.apiModel || "gpt-4o-mini",
messages: [
{ role: "system", content: "あなたは優秀なアシスタントです。日本語で、分かりやすく簡潔に答えてください。"},
{ role: "user", content: promptText},
],
}),
});
clearTimeout(timer);
if (!res.ok) throw new Error(`APIエラー (${res.status}): ${(await res.text()).slice(0, 200)}`);
const data = await res.json();
const text = data.choices?.[0]?.message?.content;
if (!text) throw new Error("応答の形式が想定と違います");
setResult(text, "AI生成");
} catch (e) {
setResult(`AI実行に失敗しました：${e.message}\n\n改良モード → AI API で、キー・エンドポイント・モデルを確認してください。CORSを許可していないAPIではブラウザから直接呼べない場合があります。`, "エラー");
}
}
function renderCustomActions() {
const wrap = $("#custom-actions"); wrap.innerHTML = "";
state.customActions.forEach((ca) => {
const b = document.createElement("button");
b.className = "action-btn custom"; b.textContent = "⚡ " + ca.name;
b.title = ca.prompt;
b.addEventListener("click", () => {
if (needInput()) return;
runAi(ca.prompt.replace(/\{input\}/g, assistInput()));
});
wrap.appendChild(b);
});
}

/* ============================================================
   改良モード（設定）
   ============================================================ */
function syncSettingsUI() {
  const s = state.settings;
  $("#set-theme-mode").value = s.themeMode;
  $("#set-accent").value = s.accent; $("#set-bg").value = s.bg;
  $("#set-fontsize").value = s.fontSize; $("#fontsize-val").textContent = s.fontSize + "px";
  $("#set-radius").value = s.radius; $("#radius-val").textContent = s.radius + "px";
  $("#set-search-engine").value = s.searchEngine;
  $("#set-homepage").value = s.homepage;
  $("#set-tab-position").value = s.tabPosition;
  $("#set-bookmark-bar").checked = s.showBookmarkBar;
  $("#set-restore-tabs").checked = s.restoreTabs;
  $("#set-confirm-close").checked = s.confirmClose;
  $("#set-panel-side").value = s.panelSide;
  $("#set-panel-width").value = s.panelWidth; $("#panelwidth-val").textContent = s.panelWidth + "px";
  $("#set-custom-css").value = s.customCss;
  $("#set-proxy-url").value = s.proxyUrl || "";
  $("#proxy-status").textContent = normalizeProxyUrl(s.proxyUrl) ? "設定済み：埋め込み不可サイトもこの中で開きます 🛰" : "未設定：埋め込み不可サイトはリーダー／外部表示になります。";
  $("#set-api-key").value = s.apiKey;
  $("#set-api-endpoint").value = s.apiEndpoint;
  $("#set-api-model").value = s.apiModel;
  renderCustomActionList();
}
function renderThemePresets() {
  const wrap = $("#theme-presets"); wrap.innerHTML = "";
  THEME_PRESETS.forEach((p) => {
    const b = document.createElement("button"); b.className = "preset";
    b.innerHTML = `<div class="swatches"><span class="sw" style="background:${p.bg}"></span><span class="sw" style="background:${p.accent}"></span></div>${esc(p.name)}`;
    b.addEventListener("click", () => {
      Object.assign(state.settings, { themeMode: p.mode, accent: p.accent, bg: p.bg });
      save(); applySettings(); syncSettingsUI(); toast(`テーマ「${p.name}」を適用しました`);
    });
    wrap.appendChild(b);
  });
}
function renderCustomActionList() {
  const wrap = $("#custom-action-list"); wrap.innerHTML = "";
  if (!state.customActions.length) wrap.innerHTML = `<p class="empty-note">まだありません</p>`;
  state.customActions.forEach((ca) => {
    const el = document.createElement("div"); el.className = "ca-item";
    el.innerHTML = `<div class="ca-main"><strong>⚡ ${esc(ca.name)}</strong><div class="ca-prompt-preview">${esc(ca.prompt)}</div></div>`;
    const del = document.createElement("button"); del.className = "text-btn danger"; del.textContent = "削除";
    del.onclick = () => { state.customActions = state.customActions.filter((x) => x.id !== ca.id); save(); renderCustomActionList(); renderCustomActions(); };
    el.appendChild(del); wrap.appendChild(el);
  });
}
function bindSettings() {
  const s = () => state.settings;
  const on = (id, ev, fn) => $(id).addEventListener(ev, fn);
  on("#set-theme-mode", "change", (e) => { s().themeMode = e.target.value; save(); applySettings(); });
  on("#set-accent", "input", (e) => { s().accent = e.target.value; save(); applySettings(); });
  on("#set-bg", "input", (e) => { s().bg = e.target.value; save(); applySettings(); });
  on("#set-fontsize", "input", (e) => { s().fontSize = +e.target.value; $("#fontsize-val").textContent = s().fontSize + "px"; save(); applySettings(); });
  on("#set-radius", "input", (e) => { s().radius = +e.target.value; $("#radius-val").textContent = s().radius + "px"; save(); applySettings(); });
  on("#set-search-engine", "change", (e) => { s().searchEngine = e.target.value; save(); toast("検索エンジンを変更しました"); });
  on("#set-homepage", "change", (e) => { s().homepage = e.target.value.trim(); save(); });
  on("#set-tab-position", "change", (e) => { s().tabPosition = e.target.value; save(); applySettings(); });
  on("#set-bookmark-bar", "change", (e) => { s().showBookmarkBar = e.target.checked; save(); applySettings(); });
  on("#set-restore-tabs", "change", (e) => { s().restoreTabs = e.target.checked; save(); });
  on("#set-confirm-close", "change", (e) => { s().confirmClose = e.target.checked; save(); });
  on("#set-panel-side", "change", (e) => { s().panelSide = e.target.value; save(); applySettings(); });
  on("#set-panel-width", "input", (e) => { s().panelWidth = +e.target.value; $("#panelwidth-val").textContent = s().panelWidth + "px"; save(); applySettings(); });
  on("#css-apply", "click", () => { s().customCss = $("#set-custom-css").value; save(); applySettings(); toast("カスタムCSSを適用しました"); });
  on("#css-reset", "click", () => { s().customCss = ""; $("#set-custom-css").value = ""; save(); applySettings(); toast("カスタムCSSをリセットしました"); });
  on("#css-sample", "click", () => {
    $("#set-custom-css").value = "/* サンプル: ツールバーをグラデーションに、タブを丸く */\n#toolbar{background:linear-gradient(90deg,var(--surface),color-mix(in srgb,var(--accent) 35%,var(--surface)))}\n.tab{border-radius:999px}\n.shortcut{border-radius:24px}";
  });
  on("#ca-add", "click", () => {
    const name = $("#ca-name").value.trim(), prompt = $("#ca-prompt").value.trim();
    if (!name || !prompt) { toast("名前とプロンプトを入れてください"); return; }
    state.customActions.push({ id: uid(), name, prompt });
    $("#ca-name").value = ""; $("#ca-prompt").value = "";
    save(); renderCustomActionList(); renderCustomActions(); toast(`アクション「${name}」を追加しました`);
  });
  on("#api-save", "click", () => {
    s().apiKey = $("#set-api-key").value.trim();
    s().apiEndpoint = $("#set-api-endpoint").value.trim() || "https://api.openai.com/v1";
    s().apiModel = $("#set-api-model").value.trim() || "gpt-4o-mini";
    save(); applySettings();
    $("#api-status").textContent = s().apiKey ? "保存しました。サイドパネルに「AIで実行」が表示されます。" : "キーが空のため、ローカル処理モードです。";
    toast("API設定を保存しました");
  });
  on("#api-clear", "click", () => {
    s().apiKey = ""; $("#set-api-key").value = ""; save(); applySettings();
    $("#api-status").textContent = "APIキーを削除しました。"; toast("APIキーを削除しました");
  });
  on("#api-test", "click", async () => {
    $("#api-save").click();
    if (!s().apiKey) { $("#api-status").textContent = "先にAPIキーを入れてください。"; return; }
    $("#api-status").textContent = "接続テスト中…";
    try {
      const res = await fetch(s().apiEndpoint.replace(/\/$/, "") + "/models", { headers: { "Authorization": "Bearer " + s().apiKey } });
      $("#api-status").textContent = res.ok ? "接続できました ✓" : `接続エラー (${res.status})。キーやエンドポイントを確認してください。`;
    } catch (e) { $("#api-status").textContent = "接続できませんでした：" + e.message + "（CORS制限の可能性）"; }
  });
  on("#proxy-save", "click", async () => {
    const v = $("#set-proxy-url").value.trim();
    if (!v) { s().proxyUrl = ""; save(); syncSettingsUI(); toast("プロキシを未設定にしました"); return; }
    await saveProxyFrom($("#set-proxy-url"), $("#proxy-status"));
  });
  on("#proxy-test", "click", async () => {
    $("#proxy-status").textContent = "接続テスト中…";
    try { await testProxy($("#set-proxy-url").value); $("#proxy-status").textContent = "接続できました ✓（保存は「保存」ボタンで）"; }
    catch (e) { $("#proxy-status").textContent = "接続できませんでした：" + (e.message || e); }
  });
  on("#proxy-clear", "click", () => { s().proxyUrl = ""; save(); syncSettingsUI(); toast("プロキシ設定を削除しました"); });
  on("#proxy-setup-open", "click", () => openProxySetup());
  on("#export-settings", "click", () => {
    const copy = JSON.parse(JSON.stringify(state));
    if (copy.settings) copy.settings.apiKey = ""; // キーは書き出さない
    downloadFile("hayato-browser-data.json", JSON.stringify(copy, null, 2));
    toast("書き出しました（APIキーは含みません）");
  });
  on("#import-settings", "change", async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!data.settings) throw new Error("形式が違います");
      const keepKey = state.settings.apiKey;
      const base = defaultState();
      state = { ...base, ...data, settings: { ...base.settings, ...data.settings, apiKey: keepKey } };
      save(); applySettings(); syncSettingsUI(); renderTabs(); renderBookmarkBar(); renderCustomActions(); renderChat(); setPanelTab(state.panelTab || "chat"); showTab(activeTab());
      toast("データを読み込みました");
    } catch { toast("読み込みに失敗しました"); }
    e.target.value = "";
  });
  on("#export-bookmarks", "click", exportBookmarks);
  on("#import-bookmarks", "change", (e) => { importBookmarksFile(e.target.files[0]); e.target.value = ""; });
  on("#reset-all", "click", () => {
    if (!confirm("すべてのデータ（タブ・ブックマーク・履歴・設定・メモ）を初期化します。よろしいですか？")) return;
    localStorage.removeItem(STORE_KEY);
    state = defaultState(); save();
    applySettings(); syncSettingsUI(); renderBookmarkBar(); renderCustomActions(); renderChat(); setPanelTab("chat");
    state.tabs = []; newTab("about:home");
    toast("初期化しました");
  });
  $$(".settings-tab").forEach((btn) => btn.addEventListener("click", () => {
    $$(".settings-tab").forEach((b) => b.classList.toggle("active", b === btn));
    $$(".settings-sec").forEach((sec) => sec.classList.toggle("active", sec.dataset.sec === btn.dataset.sec));
  }));
}

/* ============================================================
   コード実験場
   ============================================================ */
const PG_TEMPLATES = {
  hello: { html: "<h1>はじめの一歩</h1>\n<p>文字を変えて実行してみよう。</p>", css: "body{font-family:sans-serif;padding:24px}h1{color:#e5638c}", js: "console.log('hello');" },
  counter: { html: "<div class='box'><div id='num'>0</div><button id='plus'>＋1</button><button id='minus'>−1</button></div>", css: "body{font-family:sans-serif;display:grid;place-items:center;height:90vh}.box{text-align:center}#num{font-size:64px;font-weight:800}button{font-size:20px;padding:8px 22px;margin:4px;border-radius:999px;border:none;background:#4f7cff;color:#fff;cursor:pointer}", js: "let n=0;const el=document.getElementById('num');\ndocument.getElementById('plus').onclick=()=>el.textContent=++n;\ndocument.getElementById('minus').onclick=()=>el.textContent=--n;" },
  todo: { html: "<h2>ミニToDo</h2><input id='in' placeholder='やること'><button id='add'>追加</button><ul id='list'></ul>", css: "body{font-family:sans-serif;padding:24px}li{margin:6px 0;cursor:pointer}li.done{text-decoration:line-through;color:#999}", js: "const list=document.getElementById('list'),inp=document.getElementById('in');\ndocument.getElementById('add').onclick=()=>{if(!inp.value)return;const li=document.createElement('li');li.textContent=inp.value;li.onclick=()=>li.classList.toggle('done');list.appendChild(li);inp.value='';};" },
  canvas: { html: "<canvas id='c' width='520' height='340'></canvas>", css: "body{margin:0;display:grid;place-items:center;height:100vh;background:#0f172a}canvas{background:#16213c;border-radius:16px}", js: "const ctx=document.getElementById('c').getContext('2d');let t=0;\n(function draw(){t+=0.03;ctx.clearRect(0,0,520,340);\nfor(let i=0;i<40;i++){const x=260+Math.cos(t+i)*180*Math.sin(i),y=170+Math.sin(t*1.3+i)*110;\nctx.fillStyle=`hsl(${(t*60+i*9)%360},85%,65%)`;ctx.beginPath();ctx.arc(x,y,7,0,7);ctx.fill();}\nrequestAnimationFrame(draw);})();" },
};
function renderPlayground() {
  $("#pg-html").value = state.playground.html;
  $("#pg-css").value = state.playground.css;
  $("#pg-js").value = state.playground.js;
  runPlayground();
}
function playgroundDoc() {
  return `<!DOCTYPE html><html lang="ja"><head><meta charset="UTF-8"><style>${$("#pg-css").value}</style></head><body>${$("#pg-html").value}<script>${$("#pg-js").value.replace(/<\/script>/g, "<\\/script>")}<\/script></body></html>`;
}
function runPlayground() {
  state.playground = { html: $("#pg-html").value, css: $("#pg-css").value, js: $("#pg-js").value };
  save();
  $("#pg-preview").srcdoc = playgroundDoc();
}

/* ============================================================
   イベント配線・初期化
   ============================================================ */
function bindEvents() {
  $("#new-tab-btn").addEventListener("click", () => newTab("about:home"));
  $("#playground-btn").addEventListener("click", () => newTab("about:playground"));
  $("#back-btn").addEventListener("click", goBack);
  $("#forward-btn").addEventListener("click", goForward);
  $("#reload-btn").addEventListener("click", () => {
    const t = activeTab(); if (!t) return;
    if (t.url.startsWith("about:")) { showTab(t); return; }
    const frame = $("#page-frame"); frame.dataset.current = "";
    loadPage(t.url);
  });
  $("#home-btn").addEventListener("click", goHome);
  $("#address-form").addEventListener("submit", (e) => {
    e.preventDefault();
    hideSuggestions();
    handleInput($("#address-bar").value);
    $("#address-bar").blur();
  });
  $("#home-search-form").addEventListener("submit", (e) => {
    e.preventDefault();
    handleInput($("#home-search").value);
  });
  $("#bookmark-toggle").addEventListener("click", () => {
    const t = activeTab(); if (!t || t.url.startsWith("about:")) return;
    if (isBookmarked(t.url)) {
      state.bookmarks = state.bookmarks.filter((b) => b.url !== t.url);
      save(); renderBookmarkBar(); updateBookmarkStar(); toast("ブックマークを外しました");
    } else addBookmark(titleOf(t.url), t.url);
  });
  $("#external-btn").addEventListener("click", () => openExternal(activeTab()?.url));
  $("#embed-external").addEventListener("click", () => openExternal(activeTab()?.url));
  $("#embed-reader").addEventListener("click", () => toggleReader(true));
  $("#blocked-reader").addEventListener("click", () => toggleReader(true));
  $("#blocked-external").addEventListener("click", () => openExternal(activeTab()?.url));
  $("#blocked-search").addEventListener("click", () => {
    const t = activeTab(); if (t) openSearch(hostnameOf(t.url) + " " + titleOf(t.url), true);
  });
  $("#blocked-proxy-setup").addEventListener("click", openProxySetup);
  $("#proxy-close").addEventListener("click", closeProxySetup);
  $("#proxy-setup-cancel").addEventListener("click", closeProxySetup);
  $("#proxy-overlay").addEventListener("click", (e) => { if (e.target === e.currentTarget) closeProxySetup(); });
  $("#proxy-setup-save").addEventListener("click", async () => {
    if (await saveProxyFrom($("#proxy-setup-url"), $("#proxy-setup-status"))) setTimeout(closeProxySetup, 900);
  });
  $("#proxy-btn").addEventListener("click", () => {
    const t = activeTab();
    if (!t || t.url.startsWith("about:")) { toast("まずページを開いてください"); return; }
    if (!proxyBase()) { openProxySetup(); return; }
    const turningOn = !shouldUseProxy(t, t.url);
    t.forceProxy = turningOn;
    t.proxyOff = !turningOn;
    save(); $("#page-frame").dataset.current = ""; showTab(t);
    toast(turningOn ? "🛰 プロキシ表示に切り替えました" : "通常表示に戻しました");
  });
  $("#proxy-reader").addEventListener("click", () => toggleReader(true));
  $("#proxy-external").addEventListener("click", () => openExternal(activeTab()?.url));
  $("#proxy-off").addEventListener("click", () => {
    const t = activeTab(); if (!t) return;
    t.forceProxy = false; t.proxyOff = true; save(); $("#page-frame").dataset.current = "";
    if (likelyBlocked(t.url)) { toast("プロキシを切るとこのサイトは表示できません"); }
    showTab(t);
  });
  $("#reader-btn").addEventListener("click", () => toggleReader());
  $("#reader-close").addEventListener("click", () => toggleReader(false));
  $("#reader-external").addEventListener("click", () => openExternal(activeTab()?.url));
  $("#reader-copy").addEventListener("click", () => {
    const c = readerCache.get(activeTab()?.url);
    copyText(c ? c.text : $("#reader-article").innerText, "本文をコピーしました");
  });
  $("#reader-summarize").addEventListener("click", () => summarizeCurrentPage());
  $("#split-btn").addEventListener("click", () => toggleSplit());
  $("#palette-btn").addEventListener("click", openPalette);
  $("#embed-dismiss").addEventListener("click", () => $("#embed-banner").classList.add("hidden"));
  $("#save-page-btn").addEventListener("click", saveCurrentPage);
  $("#bookmarks-btn").addEventListener("click", () => openDrawer("bookmarks"));
  $("#history-btn").addEventListener("click", () => openDrawer("history"));
  $("#drawer-close").addEventListener("click", closeDrawer);
  $$(".drawer-tab").forEach((b) => b.addEventListener("click", () => openDrawer(b.dataset.drawer)));
  $("#drawer-search").addEventListener("input", renderDrawer);
  $("#shortcut-add").addEventListener("click", () => openDialog("ショートカットを追加", "", "", (name, url) => {
    const u = normalizeInput(url); if (!u) return;
    const colors = ["#4f7cff", "#e5638c", "#00a878", "#ff8a3d", "#7c5cd6", "#0284c7"];
    state.shortcuts.push({ id: uid(), name: name || titleOf(u), url: u, color: colors[state.shortcuts.length % colors.length] });
    save(); renderHome();
  }));
  const syncNotes = (val) => {
    state.notes = val; save();
    $("#home-notes-count").textContent = val.length + "文字";
    $("#drawer-notes-count").textContent = val.length + "文字";
    if ($("#home-notes").value !== val) $("#home-notes").value = val;
    if ($("#drawer-notes-text").value !== val) $("#drawer-notes-text").value = val;
  };
  $("#home-notes").addEventListener("input", (e) => syncNotes(e.target.value));
  $("#drawer-notes-text").addEventListener("input", (e) => syncNotes(e.target.value));
  $("#notes-copy").addEventListener("click", () => copyText(state.notes, "メモをコピーしました"));
  $("#notes-download").addEventListener("click", () => downloadFile("hayato-memo.txt", state.notes, "text/plain"));

  /* ズーム */
  const setZoom = (z) => { state.settings.zoom = Math.min(2.5, Math.max(0.4, Math.round(z * 100) / 100)); save(); applySettings(); };
  $("#zoom-in").addEventListener("click", () => setZoom(state.settings.zoom + 0.1));
  $("#zoom-out").addEventListener("click", () => setZoom(state.settings.zoom - 0.1));
  $("#zoom-label").addEventListener("click", () => setZoom(1));

  /* サイドパネル */
  const togglePanel = (force) => {
    state.settings.panelOpen = force !== undefined ? force : !state.settings.panelOpen;
    save(); applySettings();
    if (state.settings.panelOpen && window.innerWidth > 620) (state.panelTab === "tools" ? $("#assist-input") : $("#chat-input")).focus();
  };
  $("#panel-toggle").addEventListener("click", () => togglePanel());
  $("#panel-close").addEventListener("click", () => togglePanel(false));
  window.__togglePanel = togglePanel;
  /* パネル幅ドラッグ */
  const resizer = $("#panel-resizer");
  resizer.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    const startX = e.clientX, startW = state.settings.panelWidth;
    const move = (ev) => {
      const delta = state.settings.panelSide === "left" ? ev.clientX - startX : startX - ev.clientX;
      state.settings.panelWidth = Math.min(620, Math.max(260, startW + delta));
      applySettings();
    };
    const up = () => { document.removeEventListener("pointermove", move); document.removeEventListener("pointerup", up); save(); syncSettingsUI(); };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
  });

  /* アシスト */
  $("#assist-input").addEventListener("input", (e) => { $("#assist-count").textContent = e.target.value.length + "文字"; });
  $("#assist-clear").addEventListener("click", () => { $("#assist-input").value = ""; $("#assist-count").textContent = "0文字"; $("#assist-input").focus(); });
  $("#assist-paste").addEventListener("click", async () => {
    try { const t = await navigator.clipboard.readText(); $("#assist-input").value = t; $("#assist-count").textContent = t.length + "文字"; }
    catch { toast("貼り付けできませんでした（権限を確認）"); }
  });
  const actions = {
    solve: () => toolSolve(false), explain: () => toolSolve(true), continue: toolContinue,
    polish: toolPolish, summarize: toolSummarize, translate: toolTranslate, idea: toolIdea, count: toolCount,
  };
  $$("#action-grid .action-btn").forEach((b) => b.addEventListener("click", () => actions[b.dataset.action]?.()));
  $("#unit-convert").addEventListener("click", convertUnit);
  $("#pct-calc").addEventListener("click", () => {
    const a = parseFloat($("#pct-a").value), b = parseFloat($("#pct-b").value);
    if (Number.isNaN(a) || Number.isNaN(b) || b === 0) { setResult("AとBに数値を入れてください（Bは0以外）。"); return; }
    setResult(`${fmtNum(a)} は ${fmtNum(b)} の ${fmtNum(a / b * 100)}％ です。\n（${fmtNum(b)} の ${fmtNum(a / b * 100)}％ = ${fmtNum(a)}）`);
  });
  $("#prompt-copy").addEventListener("click", () => { if (!needInput()) copyText(buildPrompt($("#prompt-action").value), "プロンプトをコピーしました"); });
  $$(".ai-open").forEach((b) => b.addEventListener("click", async () => {
    if (!needInput()) await copyText(buildPrompt($("#prompt-action").value), "プロンプトをコピーしました。貼り付けてください");
    window.open(AI_SITES[b.dataset.ai], "_blank", "noopener");
  }));
  $("#ai-run").addEventListener("click", () => { if (!needInput()) runAi(buildPrompt($("#prompt-action").value)); });
  $("#result-copy").addEventListener("click", () => copyText($("#assist-result").textContent));
  $("#result-to-input").addEventListener("click", () => {
    $("#assist-input").value = $("#assist-result").textContent;
    $("#assist-count").textContent = $("#assist-input").value.length + "文字";
  });

  /* 設定・ヘルプ・ダイアログ */
  $("#settings-btn").addEventListener("click", () => { syncSettingsUI(); $("#settings-overlay").classList.remove("hidden"); });
  $("#settings-close").addEventListener("click", () => $("#settings-overlay").classList.add("hidden"));
  $("#help-btn").addEventListener("click", () => $("#help-overlay").classList.remove("hidden"));
  $("#help-close").addEventListener("click", () => $("#help-overlay").classList.add("hidden"));
  $$(".overlay").forEach((ov) => ov.addEventListener("click", (e) => { if (e.target === ov) ov.classList.add("hidden"); }));
  $("#dialog-close").addEventListener("click", closeDialog);
  $("#dialog-cancel").addEventListener("click", closeDialog);
  $("#dialog-ok").addEventListener("click", () => {
    const name = $("#dialog-name").value.trim(), url = $("#dialog-url").value.trim();
    if (dialogCallback) dialogCallback(name, url);
    closeDialog();
  });
  $("#dialog-url").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#dialog-ok").click(); });

  /* 実験場 */
  $("#pg-run").addEventListener("click", runPlayground);
  ["#pg-html", "#pg-css", "#pg-js"].forEach((id) => $(id).addEventListener("input", () => {
    state.playground = { html: $("#pg-html").value, css: $("#pg-css").value, js: $("#pg-js").value }; save();
  }));
  $("#pg-template").addEventListener("change", (e) => {
    const t = PG_TEMPLATES[e.target.value]; if (!t) return;
    $("#pg-html").value = t.html; $("#pg-css").value = t.css; $("#pg-js").value = t.js;
    runPlayground(); e.target.value = "";
  });
  $("#pg-download").addEventListener("click", () => downloadFile("my-page.html", playgroundDoc(), "text/html"));

  /* ページ内検索 */
  $("#find-input").addEventListener("input", runFind);
  $("#find-close").addEventListener("click", () => $("#find-bar").classList.add("hidden"));

  /* キーボードショートカット */
  document.addEventListener("keydown", (e) => {
    const mod = e.ctrlKey || e.metaKey;
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "");
    if (mod && e.key.toLowerCase() === "t") { e.preventDefault(); newTab("about:home"); }
    else if (mod && e.key.toLowerCase() === "w") { e.preventDefault(); closeTab(state.activeTabId); }
    else if (mod && e.key.toLowerCase() === "l") { e.preventDefault(); $("#address-bar").focus(); $("#address-bar").select(); }
    else if (mod && e.shiftKey && e.key.toLowerCase() === "k") { e.preventDefault(); togglePanel(); }
    else if (mod && e.key.toLowerCase() === "k") { e.preventDefault(); openPalette(); }
    else if (mod && e.key.toLowerCase() === "d") { e.preventDefault(); const t = activeTab(); if (t) addBookmark(titleOf(t.url), t.url); }
    else if (mod && e.key.toLowerCase() === "f") { e.preventDefault(); $("#find-bar").classList.remove("hidden"); $("#find-input").focus(); }
    else if (mod && /^[1-9]$/.test(e.key)) {
      const tab = state.tabs[+e.key - 1];
      if (tab) { e.preventDefault(); state.activeTabId = tab.id; save(); renderTabs(); showTab(tab); }
    }
    else if (e.altKey && e.key === "ArrowLeft") { e.preventDefault(); goBack(); }
    else if (e.altKey && e.key === "ArrowRight") { e.preventDefault(); goForward(); }
    else if (!typing && e.key === "/" ) { e.preventDefault(); $("#address-bar").focus(); }
  });
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applySettings);
}


/* ============================================================
   v2.0: 検索をこの中で完結 / リーダー / ハヤトチャット /
   コマンドパレット / 分割表示 / アドレス候補
   ============================================================ */

/* ---------- 入力の振り分け（検索・URL・外部エンジン） ---------- */
function openSearch(query, newTabFlag = false) {
  const q = String(query || "").trim();
  if (!q) return;
  const engine = searchEngine();
  if (!engine.embeddable) {
    toast(`${engine.name}は埋め込み不可のため外部で開きます（設定でBing/Googleにするとこの中で検索できます）`);
    window.open(searchUrl(q), "_blank", "noopener");
    return;
  }
  if (newTabFlag) newTab(searchUrl(q));
  else navigate(activeTab(), searchUrl(q));
}
function handleInput(input, opts = {}) {
  const q = String(input || "").trim();
  if (!q) return;
  if (opts.external) {
    const url = normalizeInput(q);
    if (url) window.open(url, "_blank", "noopener");
    return;
  }
  if (isSearchQuery(q)) { openSearch(q, !!opts.newTab); return; }
  const url = normalizeInput(q);
  if (!url) return;
  if (opts.newTab) newTab(url); else navigate(activeTab(), url);
}

/* ---------- リーダーモード ---------- */
const readerCache = new Map(); // url -> {title, text, html}
function parseReaderText(raw, url) {
  let title = titleOf(url), body = String(raw || "");
  const titleMatch = body.match(/^Title:\s*(.+)$/m);
  if (titleMatch) title = titleMatch[1].trim();
  const marker = body.indexOf("Markdown Content:");
  if (marker >= 0) body = body.slice(marker + "Markdown Content:".length);
  else body = body.replace(/^Title:.*$/m, "").replace(/^URL Source:.*$/m, "").replace(/^Published Time:.*$/m, "");
  return { title, text: body.trim() };
}
/* Markdownを安全にHTML化（先にエスケープし、許可した記法だけ変換） */
function renderMarkdownSafe(md) {
  const lines = String(md || "").split("\n");
  const out = [];
  let inList = false, inCode = false;
  const inline = (t) => esc(t)
    .replace(/!\[([^\]]*)\]\((https?:[^)\s]+)\)/g, (m, alt, src) => `<img alt="${alt}" src="${src}" loading="lazy">`)
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, (m, label, href) => `<a href="${href}" data-reader-link="${href}">${label}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (/^```/.test(line)) { out.push(inCode ? "</code></pre>" : "<pre><code>"); inCode = !inCode; continue; }
    if (inCode) { out.push(esc(line)); continue; }
    if (!line.trim()) { if (inList) { out.push("</ul>"); inList = false; } continue; }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) { if (inList) { out.push("</ul>"); inList = false; } const lv = Math.min(h[1].length + 1, 5); out.push(`<h${lv}>${inline(h[2])}</h${lv}>`); continue; }
    if (/^[-*]\s+/.test(line)) { if (!inList) { out.push("<ul>"); inList = true; } out.push(`<li>${inline(line.replace(/^[-*]\s+/, ""))}</li>`); continue; }
    if (inList) { out.push("</ul>"); inList = false; }
    if (/^---+$/.test(line)) { out.push("<hr>"); continue; }
    out.push(`<p>${inline(line.replace(/^>\s?/, ""))}</p>`);
  }
  if (inList) out.push("</ul>");
  if (inCode) out.push("</code></pre>");
  return out.join("\n");
}
async function fetchReader(url) {
  if (readerCache.has(url)) return readerCache.get(url);
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) { // 失敗時は1回だけ再試行
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 25000);
      const res = await fetch("https://r.jina.ai/" + url, { signal: ctrl.signal, headers: { "Accept": "text/plain" } });
      clearTimeout(timer);
      if (!res.ok) throw new Error("HTTP " + res.status);
      const raw = await res.text();
      if (!raw || raw.trim().length < 20) throw new Error("本文を取得できませんでした");
      const parsed = parseReaderText(raw, url);
      const entry = { title: parsed.title, text: parsed.text, html: renderMarkdownSafe(parsed.text) };
      readerCache.set(url, entry);
      return entry;
    } catch (e) {
      lastErr = e;
      if (attempt === 0) await new Promise((r) => setTimeout(r, 800));
    }
  }
  throw lastErr || new Error("取得に失敗しました");
}
async function openReader(tab, url) {
  const article = $("#reader-article");
  $("#reader-url").textContent = url;
  const cached = readerCache.get(url);
  if (cached) {
    article.innerHTML = `<h1>${esc(cached.title)}</h1>` + cached.html;
    bindReaderLinks(article);
    return cached;
  }
  article.innerHTML = `<p class="reader-loading">📖 本文を取得しています…（${esc(hostnameOf(url))}）</p>`;
  try {
    const entry = await fetchReader(url);
    if (activeTab() !== tab || tab.url !== url || tab.viewMode !== "reader") return entry;
    article.innerHTML = `<h1>${esc(entry.title)}</h1>` + entry.html;
    bindReaderLinks(article);
    return entry;
  } catch (e) {
    if (activeTab() === tab && tab.viewMode === "reader") {
      article.innerHTML = `<div class="reader-error"><h2>本文を取得できませんでした</h2>
        <p>理由: ${esc(e.message || "不明")}。ログインが必要なページや、取得を拒否するサイトでは読めないことがあります。</p>
        <button class="primary-btn" id="reader-error-external">外部で開く ↗</button>
        <button class="text-btn" id="reader-error-retry">もう一度試す</button></div>`;
      $("#reader-error-external").onclick = () => openExternal(url);
      $("#reader-error-retry").onclick = () => { readerCache.delete(url); openReader(tab, url); };
    }
    return null; // エラーは画面に表示済み。未処理例外にしない
  }
}
function bindReaderLinks(root) {
  $$("a[data-reader-link]", root).forEach((a) => a.addEventListener("click", (e) => {
    e.preventDefault();
    navigate(activeTab(), a.dataset.readerLink);
  }));
}
function toggleReader(force) {
  const tab = activeTab();
  if (!tab || tab.url.startsWith("about:")) { toast("リーダーで読めるページを開いてください"); return; }
  const on = force !== undefined ? force : tab.viewMode !== "reader";
  tab.viewMode = on ? "reader" : "web";
  save(); showTab(tab);
}
async function summarizeCurrentPage() {
  const tab = activeTab();
  if (!tab || tab.url.startsWith("about:")) { toast("要約できるページを開いてください"); return null; }
  setPanelTab("tools");
  if (!state.settings.panelOpen) window.__togglePanel?.(true);
  setResult("📖 本文を取得して要約しています…");
  try {
    const entry = await fetchReader(tab.url);
    $("#assist-input").value = entry.text.slice(0, 20000);
    $("#assist-count").textContent = $("#assist-input").value.length + "文字";
    toolSummarize();
    return entry;
  } catch (e) {
    setResult(`本文を取得できませんでした（${e.message}）。\n外部で開いて本文をコピーし、ここに貼り付けると要約できます。`, "エラー");
    return null;
  }
}

/* ---------- サイドパネル切替（チャット/ツール） ---------- */
function setPanelTab(which) {
  state.panelTab = which === "tools" ? "tools" : "chat";
  $("#panel-tab-chat").classList.toggle("active", state.panelTab === "chat");
  $("#panel-tab-tools").classList.toggle("active", state.panelTab === "tools");
  $("#chat-pane").classList.toggle("hidden", state.panelTab !== "chat");
  $("#tools-pane").classList.toggle("hidden", state.panelTab !== "tools");
  save();
}
function openChat() {
  if (!state.settings.panelOpen) window.__togglePanel?.(true);
  setPanelTab("chat");
  setTimeout(() => $("#chat-input").focus(), 60);
}

/* ---------- ハヤトチャット ---------- */
function renderChat() {
  const wrap = $("#chat-messages");
  wrap.innerHTML = "";
  if (!state.chat.length) {
    const el = document.createElement("div");
    el.className = "chat-msg assistant";
    el.innerHTML = `<div class="chat-who">ハヤト</div><div class="chat-text">承知した。ここから検索・要約・計算・ブックマーク・テーマ変更まで指示できる。「ヘルプ」と送れば一覧を出す。</div>`;
    wrap.appendChild(el);
  }
  state.chat.forEach((m) => {
    const el = document.createElement("div");
    el.className = "chat-msg " + (m.role === "user" ? "user" : "assistant");
    el.innerHTML = `<div class="chat-who">${m.role === "user" ? "太田" : "ハヤト"}</div><div class="chat-text">${esc(m.text)}</div>`;
    wrap.appendChild(el);
  });
  wrap.scrollTop = wrap.scrollHeight;
}
function pushChat(role, text) {
  state.chat.push({ role, text: String(text), ts: Date.now() });
  state.chat = state.chat.slice(-100);
  save(); renderChat();
}
const CHAT_HELP = [
  "できること（ローカルコマンド）:",
  "・「〜を検索して」→ この中で検索",
  "・URLやサイト名 → そのページを開く",
  "・「このページを要約して」→ 本文取得＋要約",
  "・「リーダーで読む」→ 現在のページを本文表示",
  "・「プロキシ設定」→ サイトをこの中で開く設定",
  "・「12*8+4」や「3x+5=20」→ 計算・方程式",
  "・「ブックマークして」→ 現在のページを保存",
  "・「新しいタブ」「分割して」「コマンド」",
  "・「ダークにして」「ライトにして」「テーマをサクラに」",
  "・「翻訳して: 〜」→ 翻訳メモを開く",
  "APIキーを設定すると、自由な質問にもAIで答える。",
].join("\n");
async function callAiChat(messages) {
  const s = state.settings;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 90000);
  try {
    const res = await fetch(s.apiEndpoint.replace(/\/$/, "") + "/chat/completions", {
      method: "POST", signal: ctrl.signal,
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + s.apiKey },
      body: JSON.stringify({ model: s.apiModel || "gpt-4o-mini", messages }),
    });
    if (!res.ok) throw new Error(`APIエラー (${res.status})`);
    const data = await res.json();
    const text = data.choices?.[0]?.message?.content;
    if (!text) throw new Error("応答の形式が想定と違います");
    return text;
  } finally { clearTimeout(timer); }
}
async function handleChat(text) {
  const q = text.trim();
  if (!q) return;
  pushChat("user", q);
  const reply = (t) => pushChat("assistant", t);
  const tab = activeTab();
  try {
    if (/^(ヘルプ|help|できること|使い方)$/i.test(q)) return reply(CHAT_HELP);
    let m;
    if ((m = q.match(/^(.+?)(を|について)?(検索して|調べて|ググって)$/))) {
      openSearch(m[1].trim()); return reply(`「${m[1].trim()}」を検索した。結果は左の画面だ。`);
    }
    if (/^(このページを)?(要約して|要約)$/.test(q)) {
      reply("本文を取得して要約する。少し待て。");
      const entry = await summarizeCurrentPage();
      if (entry) { setPanelTab("chat"); return reply("要約をツール側に出した。\n" + $("#assist-result").textContent); }
      setPanelTab("chat"); return reply("本文を取得できなかった。外部で開いてコピーしてくれれば要約する。");
    }
    if (/プロキシ/.test(q) || /サイト内で開|この中で開けるように/.test(q)) { openProxySetup(); return reply("プロキシ設定を開いた。無料で1回設定すれば、どのサイトもこの中で開ける。"); }
    if (/リーダー/.test(q) && /(読|開|表示|して)/.test(q)) { toggleReader(true); return reply("リーダーモードで本文を表示した。"); }
    if (/ブックマーク/.test(q)) {
      if (tab && !tab.url.startsWith("about:")) { addBookmark(titleOf(tab.url), tab.url); return reply("ブックマークに追加した ★"); }
      return reply("ブックマークできるページを開いてから指示してくれ。");
    }
    if (/新しいタブ|新規タブ/.test(q)) { newTab("about:home"); return reply("新しいタブを開いた。"); }
    if (/分割/.test(q)) { toggleSplit(true); return reply("分割表示にした。右側にもう1ページ開ける。"); }
    if (/コマンド|パレット/.test(q)) { openPalette(); return reply("コマンドパレットを開いた（Ctrl+Kでも開く）。"); }
    if (/ダーク|暗く/.test(q)) { state.settings.themeMode = "dark"; save(); applySettings(); syncSettingsUI(); return reply("ダークモードにした。"); }
    if (/ライト|明るく/.test(q)) { state.settings.themeMode = "light"; save(); applySettings(); syncSettingsUI(); return reply("ライトモードにした。"); }
    if ((m = q.match(/テーマを(.+?)(に|へ)/))) {
      const preset = THEME_PRESETS.find((p) => m[1].includes(p.name));
      if (preset) {
        Object.assign(state.settings, { themeMode: preset.mode, accent: preset.accent, bg: preset.bg });
        save(); applySettings(); syncSettingsUI();
        return reply(`テーマ「${preset.name}」に変更した。`);
      }
      return reply("テーマ名が分からなかった。使えるのは: " + THEME_PRESETS.map((p) => p.name).join("、"));
    }
    if ((m = q.match(/^翻訳(して)?[:：\s]*(.+)$/s))) {
      setPanelTab("tools");
      $("#assist-input").value = m[2].trim();
      toolTranslate();
      return reply("翻訳メモをツール側に用意した。DeepL／Google翻訳へ渡せる。");
    }
    if (/^(ホーム|トップ)(に|へ)?(戻|行)/.test(q)) { goHome(); return reply("ホームに戻った。"); }
    if (/戻って|前のページ/.test(q)) { goBack(); return reply("前のページに戻った。"); }
    /* 計算・方程式 */
    if (/^[0-9０-９+\-*/().\s×÷＝=xX^%π√a-zA-Z]+$/.test(q) && /\d/.test(q) && /[+\-*/×÷=＝^%]/.test(q)) {
      const src = q.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
      if (src.includes("=") || src.includes("＝")) {
        const r = solveEquation(src, false);
        if (r) return reply(r);
      }
      return reply(`${src} = ${fmtNum(evalExpression(src))}`);
    }
    /* URL・サイト名 */
    if (!q.includes(" ") && (/^https?:\/\//i.test(q) || /^[^\s]+\.[a-z]{2,}([/?#].*)?$/i.test(q))) {
      handleInput(q); return reply(proxyBase() ? "開いた。" : "開いた。表示できないサイトは「プロキシ設定」か「リーダーで読む」と指示してくれ。");
    }
    if ((m = q.match(/^(.+?)(を開いて|を見せて)$/))) {
      handleInput(m[1].trim()); return reply(`「${m[1].trim()}」を開いた。`);
    }
    /* AI接続時は本当に答える */
    if (state.settings.apiKey) {
      reply("考えている…");
      const history = state.chat.slice(-12).map((c) => ({ role: c.role === "user" ? "user" : "assistant", content: c.text }));
      let context = "";
      if (tab && !tab.url.startsWith("about:") && readerCache.has(tab.url)) {
        context = `\n\n[現在のページ本文（抜粋）]\n${readerCache.get(tab.url).text.slice(0, 6000)}`;
      }
      const answer = await callAiChat([
        { role: "system", content: "あなたはハヤト。簡潔で冷静、任務・報告中心の口調で日本語で答える。" + context },
        ...history,
      ]);
      state.chat = state.chat.filter((c) => c.text !== "考えている…");
      return reply(answer);
    }
    return reply("その指示はローカルでは処理できない。\n・検索なら「〜を検索して」\n・計算なら式をそのまま\n・一覧は「ヘルプ」\n自由な質問に答えるには、改良モードでAPIキーを設定してくれ。");
  } catch (e) {
    return reply("処理に失敗した：" + (e.message || e));
  }
}

/* ---------- コマンドパレット ---------- */
const PALETTE_ACTIONS = [
  { label: "新しいタブ", hint: "Ctrl+T", fn: () => newTab("about:home") },
  { label: "ホームへ", hint: "", fn: () => goHome() },
  { label: "検索する", hint: "入力した語で検索", fn: (q) => openSearch(q) },
  { label: "リーダーモード切替", hint: "本文だけ読む", fn: () => toggleReader() },
  { label: "プロキシ設定（サイトをこの中で開く）", hint: "無料・1回だけ", fn: () => openProxySetup() },
  { label: "プロキシ表示切替", hint: "現在のタブ", fn: () => $("#proxy-btn").click() },
  { label: "このページを要約", hint: "本文取得＋要約", fn: () => summarizeCurrentPage() },
  { label: "ハヤトとチャット", hint: "サイドパネル", fn: () => openChat() },
  { label: "アシストツールを開く", hint: "", fn: () => { if (!state.settings.panelOpen) window.__togglePanel?.(true); setPanelTab("tools"); } },
  { label: "ブックマーク一覧", hint: "", fn: () => openDrawer("bookmarks") },
  { label: "履歴", hint: "", fn: () => openDrawer("history") },
  { label: "現在のページをブックマーク", hint: "Ctrl+D", fn: () => { const t = activeTab(); if (t) addBookmark(titleOf(t.url), t.url); } },
  { label: "分割表示切替", hint: "", fn: () => toggleSplit() },
  { label: "改良モード（設定）", hint: "", fn: () => { syncSettingsUI(); $("#settings-overlay").classList.remove("hidden"); } },
  { label: "テーマ切替（ダーク/ライト）", hint: "", fn: () => { state.settings.themeMode = state.settings.themeMode === "dark" ? "light" : "dark"; save(); applySettings(); syncSettingsUI(); } },
  { label: "ショートカット追加", hint: "", fn: () => $("#shortcut-add").click() },
  { label: "コード実験場", hint: "", fn: () => newTab("about:playground") },
  { label: "外部で開く", hint: "", fn: () => openExternal(activeTab()?.url) },
  { label: "ヘルプ", hint: "", fn: () => $("#help-overlay").classList.remove("hidden") },
];
let paletteIndex = 0, paletteItems = [];
function fuzzyMatch(query, text) {
  const q = query.toLowerCase(), t = text.toLowerCase();
  if (!q) return true;
  if (t.includes(q)) return true;
  let i = 0;
  for (const ch of t) if (ch === q[i]) i++;
  return i >= q.length;
}
function renderPalette() {
  const q = $("#palette-input").value.trim();
  paletteItems = PALETTE_ACTIONS.filter((a) => fuzzyMatch(q, a.label + " " + a.hint));
  if (q) paletteItems = [...paletteItems, { label: `「${q}」を検索／開く`, hint: "Enter", fn: () => handleInput(q) }];
  paletteIndex = Math.min(paletteIndex, Math.max(paletteItems.length - 1, 0));
  const list = $("#palette-list");
  list.innerHTML = paletteItems.length ? "" : `<div class="palette-empty">該当なし。Enterで検索できます。</div>`;
  paletteItems.forEach((item, i) => {
    const el = document.createElement("button");
    el.className = "palette-item" + (i === paletteIndex ? " selected" : "");
    el.setAttribute("role", "option");
    el.innerHTML = `<span>${esc(item.label)}</span><span class="palette-hint">${esc(item.hint || "")}</span>`;
    el.addEventListener("click", () => runPaletteItem(item));
    el.addEventListener("mousemove", () => { paletteIndex = i; renderPaletteSelection(); });
    list.appendChild(el);
  });
}
function renderPaletteSelection() {
  $$("#palette-list .palette-item").forEach((el, i) => el.classList.toggle("selected", i === paletteIndex));
}
function runPaletteItem(item) {
  const q = $("#palette-input").value.trim();
  closePalette();
  item.fn(q);
}
function openPalette() {
  $("#palette-overlay").classList.remove("hidden");
  $("#palette-input").value = "";
  paletteIndex = 0;
  renderPalette();
  setTimeout(() => $("#palette-input").focus(), 30);
}
function closePalette() { $("#palette-overlay").classList.add("hidden"); }

/* ---------- 分割表示 ---------- */
let splitUrl = "";
function toggleSplit(force) {
  const pane = $("#split-pane");
  const on = force !== undefined ? force : pane.classList.contains("hidden");
  pane.classList.toggle("hidden", !on);
  $("#content").classList.toggle("split", on);
  if (on && !splitUrl) {
    const t = activeTab();
    loadSplit(t && !t.url.startsWith("about:") ? t.url : "https://ja.wikipedia.org/");
  }
  if (on) setTimeout(() => $("#split-bar").focus(), 40);
}
function loadSplit(input) {
  const url = normalizeInput(input);
  if (!url) return;
  splitUrl = url;
  $("#split-bar").value = url;
  const blocked = likelyBlocked(url);
  const useProxy = blocked && !!proxyBase();
  $("#split-blocked").classList.toggle("hidden", !blocked || useProxy);
  $("#split-frame").classList.toggle("hidden", blocked && !useProxy);
  $("#split-article").classList.add("hidden");
  if (useProxy) $("#split-frame").src = proxyUrlFor(url);
  else if (!blocked) $("#split-frame").src = embedUrl(url);
}
async function splitReader() {
  if (!splitUrl) return;
  const art = $("#split-article");
  art.classList.remove("hidden");
  $("#split-frame").classList.add("hidden");
  $("#split-blocked").classList.add("hidden");
  art.innerHTML = `<p class="reader-loading">📖 本文を取得しています…</p>`;
  try {
    const entry = await fetchReader(splitUrl);
    art.innerHTML = `<h1>${esc(entry.title)}</h1>` + entry.html;
    $$("a[data-reader-link]", art).forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); loadSplit(a.dataset.readerLink); }));
  } catch (e) {
    art.innerHTML = `<p>本文を取得できませんでした（${esc(e.message)}）。外部で開いてください。</p>`;
  }
}

/* ---------- アドレス候補 ---------- */
let suggestItems = [], suggestIndex = -1, suggestTimer = null;
function hideSuggestions() { $("#address-suggest").classList.add("hidden"); suggestIndex = -1; }
function renderSuggestions() {
  const box = $("#address-suggest");
  if (!suggestItems.length) { hideSuggestions(); return; }
  box.innerHTML = "";
  suggestItems.forEach((item, i) => {
    const el = document.createElement("button");
    el.className = "suggest-item" + (i === suggestIndex ? " selected" : "");
    el.setAttribute("role", "option");
    el.innerHTML = `<span class="suggest-icon">${esc(item.icon)}</span><span class="suggest-main">${esc(item.label)}</span><span class="suggest-sub">${esc(item.sub || "")}</span>`;
    el.addEventListener("mousedown", (e) => { e.preventDefault(); pickSuggestion(item); });
    box.appendChild(el);
  });
  box.classList.remove("hidden");
}
function pickSuggestion(item) {
  hideSuggestions();
  if (item.url) navigate(activeTab(), item.url);
  else openSearch(item.query);
  $("#address-bar").blur();
}
async function updateSuggestions() {
  const q = $("#address-bar").value.trim();
  if (!q) { suggestItems = []; hideSuggestions(); return; }
  const ql = q.toLowerCase();
  const local = [];
  const seen = new Set();
  const pushLocal = (icon, label, url, sub) => {
    if (seen.has(url) || local.length >= 5) return;
    seen.add(url); local.push({ icon, label, url, sub });
  };
  state.bookmarks.forEach((b) => { if ((b.title + b.url).toLowerCase().includes(ql)) pushLocal("★", b.title, b.url, hostnameOf(b.url)); });
  state.shortcuts.forEach((sc) => { if ((sc.name + sc.url).toLowerCase().includes(ql)) pushLocal("⚡", sc.name, normalizeInput(sc.url), hostnameOf(sc.url)); });
  state.history.forEach((h) => { if ((h.title + h.url).toLowerCase().includes(ql)) pushLocal("🕘", h.title, h.url, hostnameOf(h.url)); });
  suggestItems = [{ icon: "🔍", label: `「${q}」を検索`, query: q, sub: searchEngine().name }, ...local];
  suggestIndex = -1;
  renderSuggestions();
  /* Wikipedia候補（CORS可・失敗時は静かに無視） */
  try {
    const res = await fetch("https://ja.wikipedia.org/w/api.php?action=opensearch&limit=4&namespace=0&format=json&origin=*&search=" + encodeURIComponent(q));
    if (!res.ok) return;
    const data = await res.json();
    if ($("#address-bar").value.trim() !== q) return; // 古い結果は捨てる
    const titles = data[1] || [], urls = data[3] || [];
    const wiki = titles.map((t, i) => ({ icon: "W", label: t, url: urls[i], sub: "Wikipedia" })).filter((x) => x.url && !seen.has(x.url));
    suggestItems = [...suggestItems, ...wiki].slice(0, 9);
    renderSuggestions();
  } catch { /* 候補は補助機能。失敗しても検索自体は使える */ }
}

/* ---------- v2イベント配線 ---------- */
let deferredInstall = null;
function bindV2() {
  $("#panel-tab-chat").addEventListener("click", () => setPanelTab("chat"));
  $("#panel-tab-tools").addEventListener("click", () => setPanelTab("tools"));
  $("#chat-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const v = $("#chat-input").value;
    $("#chat-input").value = "";
    handleChat(v);
  });
  $("#chat-clear").addEventListener("click", () => { state.chat = []; save(); renderChat(); toast("チャット履歴を消しました"); });

  $$(".qa-btn[data-qa]").forEach((b) => b.addEventListener("click", () => {
    const qa = b.dataset.qa;
    if (qa === "search") $("#home-search").focus();
    else if (qa === "chat") openChat();
    else if (qa === "reader") {
      const recent = state.history.find((h) => !h.url.startsWith("about:"));
      if (recent) { navigate(activeTab(), recent.url); setTimeout(() => toggleReader(true), 30); }
      else toast("まずページを開いてからリーダーを使ってください");
    }
    else if (qa === "palette") openPalette();
    else if (qa === "split") toggleSplit(true);
    else if (qa === "settings") { syncSettingsUI(); $("#settings-overlay").classList.remove("hidden"); }
  }));
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstall = e;
    $("#install-btn").classList.remove("hidden");
  });
  $("#install-btn").addEventListener("click", async () => {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    await deferredInstall.userChoice.catch(() => {});
    deferredInstall = null;
    $("#install-btn").classList.add("hidden");
  });

  /* コマンドパレット */
  $("#palette-input").addEventListener("input", () => { paletteIndex = 0; renderPalette(); });
  $("#palette-input").addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); paletteIndex = Math.min(paletteIndex + 1, paletteItems.length - 1); renderPaletteSelection(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); paletteIndex = Math.max(paletteIndex - 1, 0); renderPaletteSelection(); }
    else if (e.key === "Enter") { e.preventDefault(); const item = paletteItems[paletteIndex]; if (item) runPaletteItem(item); }
  });
  $("#palette-overlay").addEventListener("click", (e) => { if (e.target === e.currentTarget) closePalette(); });

  /* 分割 */
  $("#split-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const v = $("#split-bar").value;
    if (isSearchQuery(v) && !searchEngine().embeddable) { openSearch(v); return; }
    loadSplit(v);
  });
  $("#split-close").addEventListener("click", () => toggleSplit(false));
  $("#split-reader").addEventListener("click", splitReader);
  $("#split-blocked-reader").addEventListener("click", splitReader);
  $("#split-external").addEventListener("click", () => openExternal(splitUrl));
  $("#split-blocked-external").addEventListener("click", () => openExternal(splitUrl));

  /* アドレス候補 */
  const bar = $("#address-bar");
  bar.addEventListener("input", () => { clearTimeout(suggestTimer); suggestTimer = setTimeout(updateSuggestions, 160); });
  bar.addEventListener("focus", () => { if (bar.value.trim()) updateSuggestions(); });
  bar.addEventListener("blur", () => setTimeout(hideSuggestions, 150));
  bar.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault(); hideSuggestions(); handleInput(bar.value, { external: true }); return;
    }
    if (e.key === "ArrowDown" && suggestItems.length) {
      e.preventDefault(); suggestIndex = Math.min(suggestIndex + 1, suggestItems.length - 1); renderSuggestions();
    } else if (e.key === "ArrowUp" && suggestItems.length) {
      e.preventDefault(); suggestIndex = Math.max(suggestIndex - 1, -1); renderSuggestions();
    } else if (e.key === "Enter" && suggestIndex >= 0 && suggestItems[suggestIndex]) {
      e.preventDefault(); pickSuggestion(suggestItems[suggestIndex]);
    }
  });
  const homeSearch = $("#home-search");
  homeSearch.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); handleInput(homeSearch.value, { external: true }); }
  });
}


let initialized = false;
function init() {
  if (initialized) return;
  initialized = true;
  applySettings();
  renderThemePresets();
  fillUnitSelects();
  bindSettings();
  bindEvents();
  bindV2();
  renderChat();
  setPanelTab(state.panelTab || "chat");
  renderBookmarkBar();
  renderCustomActions();
  if (!state.settings.restoreTabs || !state.tabs.length) {
    state.tabs = [{ id: uid(), url: "about:home", history: ["about:home"], hIndex: 0 }];
    state.activeTabId = state.tabs[0].id;
  }
  if (!state.tabs.some((t) => t.id === state.activeTabId)) state.activeTabId = state.tabs[0].id;
  renderTabs();
  showTab(activeTab());
  tickClock(); setInterval(tickClock, 10000);
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    navigator.serviceWorker.register("sw.js").catch(() => { /* SW失敗でも本体は動く */ });
  }
}
document.addEventListener("DOMContentLoaded", init);
