/* ============================================================
   Hayato Proxy — Hayato Browser専用の自前プロキシ（Cloudflare Worker）
   使い方: GET /?url=<URLエンコードした対象URL>
           GET /health  -> "ok"
   埋め込み禁止ヘッダー（X-Frame-Options / CSP frame-ancestors）を外し、
   ページ内のナビゲーション（リンク・フォーム）だけをプロキシ経由に書き換える。
   CSS/JS/画像/フォント等の静的アセットは直接オリジンから読む（高速化のため
   プロキシを経由させない）。httpアセットだけ混合コンテンツ回避でプロキシする。
   外部依存なし。Cloudflare Workers無料枠で動作。
   ============================================================ */

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36";

function corsHeaders(extra) {
  return Object.assign(
    {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, HEAD, OPTIONS",
      "Access-Control-Allow-Headers": "*",
      "Access-Control-Expose-Headers": "*",
    },
    extra || {}
  );
}

function textResponse(body, status) {
  return new Response(body, {
    status: status || 200,
    headers: corsHeaders({ "Content-Type": "text/plain; charset=utf-8" }),
  });
}

/* localhost / プライベートIP / リンクローカル等へのアクセスを拒否（SSRF対策） */
export function isPrivateHost(hostname) {
  const h = String(hostname || "").toLowerCase().replace(/^\[|\]$/g, "");
  if (!h) return true;
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return true;
  if (h === "::1" || h.startsWith("fe80:") || h.startsWith("fc") && h.includes(":") || h.startsWith("fd") && h.includes(":")) return true;
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

export function validateTarget(raw) {
  if (!raw) return { error: "urlパラメータがありません。例: /?url=https%3A%2F%2Fexample.com" };
  let u;
  try { u = new URL(raw); } catch { return { error: "URLの形式が正しくありません" }; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return { error: "http/https のURLだけ開けます" };
  const inner = u.searchParams.get("url");
  if (inner && /\.workers\.dev$/i.test(u.hostname)) {
    try { const iu = new URL(inner); if (iu.href !== u.href) return validateTarget(iu.href); } catch {}
  }
  if (isPrivateHost(u.hostname)) return { error: "ローカル／プライベートアドレスは開けません" };
  return { url: u };
}

function proxyBase(requestUrl) {
  const u = new URL(requestUrl);
  return u.origin + u.pathname; // 通常は https://xxx.workers.dev/
}

export function toProxyUrl(absoluteUrl, base) {
  return base + "?url=" + encodeURIComponent(absoluteUrl);
}

const SKIP_SCHEMES = /^(javascript:|mailto:|tel:|data:|blob:|about:|#)/i;

export function rewriteUrlValue(value, pageUrl, base) {
  const v = decodeEntities(String(value || "")).trim();
  if (!v || SKIP_SCHEMES.test(v)) return value;
  try {
    const abs = new URL(v, pageUrl).href;
    if (!/^https?:/i.test(abs)) return value;
    return toProxyUrl(abs, base);
  } catch {
    return value;
  }
}

/* 静的アセット用: 絶対URL化して直接オリジンから読む（プロキシ経由にしない）。
   http:// アセットだけは混合コンテンツで止まるためプロキシ経由にする。 */
export function directUrlValue(value, pageUrl, base) {
  const v = decodeEntities(String(value || "")).trim();
  if (!v || SKIP_SCHEMES.test(v)) return value;
  try {
    const abs = new URL(v, pageUrl);
    if (abs.protocol === "https:") return abs.href;
    if (abs.protocol === "http:") return base ? toProxyUrl(abs.href, base) : abs.href;
    return value;
  } catch {
    return value;
  }
}

export function rewriteSrcset(value, pageUrl, base) {
  const v = String(value || "");
  if (/data:/i.test(v)) return value; // data URI入りは壊さない
  return v
    .split(",")
    .map((part) => {
      const seg = part.trim();
      if (!seg) return seg;
      const sp = seg.split(/\s+/);
      sp[0] = directUrlValue(sp[0], pageUrl, base);
      return sp.join(" ");
    })
    .join(", ");
}

/* ページ内ナビゲーションをプロキシ経由に寄せる注入スクリプト */
export function injectionScript(base) {
  return `<script>(function(){
var BASE=${JSON.stringify(base)};
var CUR="";try{CUR=new URL(location.href).searchParams.get("url")||"";}catch(e){}
function nav(){try{if(CUR&&window.parent!==window)window.parent.postMessage({hayatoNav:CUR,title:document.title},"*");}catch(e){}}
nav();document.addEventListener("DOMContentLoaded",nav);
function dest(u){try{var a=new URL(u,CUR||location.href);
  if(a.origin===location.origin&&a.searchParams.get("url"))return a.searchParams.get("url");
  var inner=a.searchParams.get("url");
  if(inner&&/\.workers\.dev$/i.test(a.hostname))return inner;
  return a.href;}catch(e){return u;}}
function px(u){try{var d=dest(u);if(!/^https?:$/i.test(new URL(d).protocol))return u;
  return BASE+"?url="+encodeURIComponent(d);}catch(e){return u;}}
function go(u,newTab){var d=dest(u);
  if(window.parent!==window&&/^https?:/i.test(d)){
    window.parent.postMessage({hayatoNavigate:d,newTab:!!newTab},"*");return;}
  if(newTab){window.open(px(u),"_blank");return;}
  location.href=px(u);}
document.addEventListener("click",function(e){
  var a=e.target.closest&&e.target.closest("a[href]");
  if(!a)return;
  var href=a.getAttribute("href");
  if(!href||/^(javascript:|mailto:|tel:|#)/i.test(href))return;
  var d=dest(href);if(!/^https?:/i.test(d))return;
  e.preventDefault();e.stopPropagation();
  var newTab=(a.target&&a.target!=="_self"&&a.target!=="")||e.ctrlKey||e.metaKey||e.shiftKey||e.button===1;
  go(href,newTab);
},true);
document.addEventListener("auxclick",function(e){
  if(e.button!==1)return;
  var a=e.target.closest&&e.target.closest("a[href]");
  if(!a)return;var href=a.getAttribute("href");
  if(!href||/^(javascript:|mailto:|tel:|#)/i.test(href))return;
  e.preventDefault();go(href,true);
},true);
document.addEventListener("submit",function(e){
  var f=e.target;
  if(!f||!f.action)return;
  var method=(f.method||"get").toLowerCase();
  if(method==="get"){
    e.preventDefault();
    var u=new URL(dest(f.action),CUR||location.href);
    var fd=new FormData(f);
    fd.forEach(function(v,k){u.searchParams.set(k,v);});
    go(u.href,false);
  }else{
    f.action=px(f.action);
  }
},true);
window.open=function(u){if(u){go(u,true);return window;}return null;};
/* SPAのAPI通信: 対象サイト宛てfetch/XHRはプロキシ経由にしてCORSで死なないようにする */
function apiPx(u){try{var d=dest(u);var du=new URL(d),cu=new URL(CUR||location.href);
 if(!/^https?:$/i.test(du.protocol))return null;
 if(du.hostname!==cu.hostname)return null;
 return BASE+"?url="+encodeURIComponent(d);}catch(e){return null;}}
try{var origFetch=window.fetch.bind(window);
 window.fetch=function(input,init){try{
  var url=typeof input==="string"?input:(input&&input.url);
  var p=url&&apiPx(url);
  if(p){if(typeof input==="string")return origFetch(p,init);
   return origFetch(new Request(p,input),init);}
 }catch(e){}
 return origFetch(input,init);};}catch(e){}
try{var origOpen=XMLHttpRequest.prototype.open;
 XMLHttpRequest.prototype.open=function(method,url){
  var p=apiPx(url);var args=[method,p||url];
  for(var i=2;i<arguments.length;i++)args.push(arguments[i]);
  return origOpen.apply(this,args);};}catch(e){}
/* SPAルーティング: 別オリジンURLのpushStateは例外になるため吸収して親へ通知 */
try{["pushState","replaceState"].forEach(function(k){
 var orig=history[k].bind(history);
 history[k]=function(state,title,url){
  if(url){try{var d=dest(url);CUR=d;nav();return orig(state,title);}catch(e){}}
  return orig(state,title,url);};});}catch(e){}
/* プロキシ配下でService Workerを登録させない（汚染・競合防止） */
try{if(navigator.serviceWorker){
 navigator.serviceWorker.register=function(){
  return Promise.resolve({scope:location.href,unregister:function(){return Promise.resolve(true);},
   addEventListener:function(){},removeEventListener:function(){}});};}}catch(e){}
try{
  var origAssign=location.assign.bind(location);
  location.assign=function(u){origAssign(px(u));};
  var origReplace=location.replace.bind(location);
  location.replace=function(u){origReplace(px(u));};
}catch(e){}
})();<\/script>`;
}

export function rewriteHtml(html, pageUrl, base) {
  let out = String(html);
  if (out.length > 2500000) { // 巨大HTMLは軽量処理（base+クリック横取りのみ）
    const bt = `<base href="${pageUrl.replace(/"/g, "&quot;")}">` + injectionScript(base);
    return /<head\b[^>]*>/i.test(out) ? out.replace(/<head\b[^>]*>/i, (m) => m + bt) : bt + out;
  }
  // 既存の <base> は取り除き、対象ページ基準の base を入れる
  out = out.replace(/<base\b[^>]*>/gi, "");
  out = out.replace(/<meta[^>]+http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/gi, "");

  // ナビゲーション（a/area href・form action・iframe src）だけプロキシ経由。
  // それ以外（link/script/img/source/video/audio/embed/input/track 等の
  // href/src/poster/data-src）は絶対URL化して直接オリジンから読む。
  const attrVal = (dq, sq, bare) => dq !== undefined ? dq : sq !== undefined ? sq : bare;
  const setAttr = (tag, attr, val) =>
    tag.replace(new RegExp("\\b" + attr + "\\s*=\\s*(\"[^\"]*\"|'[^']*'|[^\\s>]+)", "i"),
      attr + '="' + String(val).replace(/"/g, "&quot;") + '"');
  out = out.replace(/<(a|area|form|iframe)\b[^>]*>/gi, (tag, name) => {
    const attr = name.toLowerCase() === "form" ? "action"
      : name.toLowerCase() === "iframe" ? "src" : "href";
    const m = tag.match(new RegExp("\\b" + attr + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i"));
    if (!m) return tag;
    return setAttr(tag, attr, rewriteUrlValue(attrVal(m[1], m[2], m[3]), pageUrl, base));
  });
  out = out.replace(
    /\b(href|src|action|poster|data-src|data-srcset|imagesrcset)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi,
    (m, attr, _q, dq, sq, bare) => {
      const val = attrVal(dq, sq, bare);
      const next = /srcset$/i.test(attr)
        ? rewriteSrcset(val, pageUrl, base)
        : directUrlValue(val, pageUrl, base);
      return `${attr}="${String(next).replace(/"/g, "&quot;")}"`;
    }
  );
  // style属性内の url()
  if (/style\s*=/i.test(out)) out = out.replace(/\bstyle\s*=\s*("([^"]*)"|'([^']*)')/gi, (m, _q, dq, sq) => {
    const css = dq !== undefined ? dq : sq;
    return `style="${rewriteCss(decodeEntities(css), pageUrl, base).replace(/"/g, "&quot;")}"`;
  });
  // srcset 属性
  if (/srcset\s*=/i.test(out)) out = out.replace(
    /\bsrcset\s*=\s*("([^"]*)"|'([^']*)')/gi,
    (m, _q, dq, sq) => `srcset="${rewriteSrcset(dq !== undefined ? dq : sq, pageUrl, base).replace(/"/g, "&quot;")}"`
  );
  // <style>要素内の @import / url() は直接URL化。巨大なものは走査せず
  // <base> による相対解決に任せる（性能優先）。
  if (/<style\b/i.test(out)) out = out.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi,
    (m, open, css, close) => css.length > 100000 ? m : open + rewriteCss(css, pageUrl, base) + close);
  // meta refresh
  out = out.replace(
    /(<meta[^>]+http-equiv\s*=\s*["']?refresh["']?[^>]+content\s*=\s*["'][^"']*?url=)([^"'\s;]+)/gi,
    (m, pre, u) => pre + rewriteUrlValue(u, pageUrl, base)
  );

  // base＋横取りスクリプトは属性書き換えの後に注入（書き換え対象にしない）。
  // <head>直後に入れることで、本文の描画・クリックより先に有効になる。
  const headInject = `<base href="${pageUrl.replace(/"/g, "&quot;")}">` + injectionScript(base);
  if (/<head\b[^>]*>/i.test(out)) out = out.replace(/<head\b[^>]*>/i, (m) => m + headInject);
  else out = headInject + out;
  return out;
}

/* CSS内の url()/@import は絶対URL化して直接読む（CSS自体も直接取得が基本） */
export function rewriteCss(css, pageUrl, base) {
  return String(css)
    .replace(/@import\s+(['"])([^'"]+)\1/gi, (m, q, u) =>
      SKIP_SCHEMES.test(u.trim()) ? m : `@import "${directUrlValue(u.trim(), pageUrl, base)}"`)
    .replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (m, q, u) => {
    if (SKIP_SCHEMES.test(u.trim())) return m;
    return `url("${directUrlValue(u.trim(), pageUrl, base)}")`;
  });
}

export function cleanResponseHeaders(srcHeaders) {
  const h = new Headers();
  srcHeaders.forEach((value, key) => {
    const k = key.toLowerCase();
    if (
      k === "x-frame-options" ||
      k === "content-security-policy" ||
      k === "content-security-policy-report-only" ||
      k === "content-encoding" ||
      k === "content-length" ||
      k === "transfer-encoding" ||
      k === "set-cookie"
    ) return;
    h.set(key, value);
  });
  // Set-Cookie: Domain/Secure/SameSite制限を外してiframe内でも使える形に
  const cookies = typeof srcHeaders.getSetCookie === "function"
    ? srcHeaders.getSetCookie()
    : (srcHeaders.get("set-cookie") ? [srcHeaders.get("set-cookie")] : []);
  for (const c of cookies) {
    const cleaned = c
      .replace(/;\s*Domain=[^;]*/gi, "")
      .replace(/;\s*Secure/gi, "")
      .replace(/;\s*SameSite=(Strict|Lax|None)/gi, "; SameSite=Lax");
    h.append("Set-Cookie", cleaned);
  }
  for (const [k, v] of Object.entries(corsHeaders())) h.set(k, v);
  return h;
}

/* ============================================================
   性能: YouTube高速経路 / HTMLRewriterストリーミング / キャッシュ
   ============================================================ */
/* YouTube動画URL -> 公式埋め込みプレイヤー（重いwatchページを経由しない） */
export function youtubeVideoId(raw) {
  try {
    const u = new URL(raw), h = u.hostname.replace(/^www\./, "");
    let id = "";
    if (h === "youtu.be") id = u.pathname.split("/")[1] || "";
    else if (["youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com"].includes(h)) {
      if (u.pathname === "/watch") id = u.searchParams.get("v") || "";
      else { const m = u.pathname.match(/^\/(?:shorts|live|embed|v)\/([^/?#]+)/); if (m) id = m[1]; }
    }
    return /^[A-Za-z0-9_-]{6,20}$/.test(id) ? id : "";
  } catch { return ""; }
}
export function youtubeEmbedUrl(raw) {
  const id = youtubeVideoId(raw);
  if (!id) return "";
  let start = "";
  try {
    const t = new URL(raw).searchParams.get("t") || new URL(raw).searchParams.get("start") || "";
    const m = String(t).match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
    if (m && (m[1] || m[2] || m[3])) {
      const sec = (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
      if (sec > 0) start = "&start=" + sec;
    }
  } catch {}
  return "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=0&rel=0" + start;
}
/* プロキシ経由でwatch URLが来ても、1.5MBのページではなく軽量シェルを返す */
export function youtubeShellHtml(targetUrl) {
  const embed = youtubeEmbedUrl(targetUrl);
  return `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1"><title>YouTube</title>` +
    `<link rel="preconnect" href="https://www.youtube-nocookie.com">` +
    `<style>html,body{margin:0;height:100%;background:#000}iframe{border:0;width:100%;height:100%;display:block}</style>` +
    `</head><body><iframe src="${embed}" title="YouTube" loading="eager" ` +
    `allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>` +
    `<script>try{if(window.parent!==window)window.parent.postMessage({hayatoNav:${JSON.stringify(String(targetUrl))},title:"YouTube"},"*");}catch(e){}<\/script>` +
    `</body></html>`;
}
/* YouTubeホーム/検索/チャンネルは重いWebアプリをプロキシせず、
   サーバー側でytInitialDataを解析し、軽量グリッドで描画する。
   動画クリックはwatch URLへ遷移し、アプリ側の埋め込み高速経路で再生する。 */
export function youtubeBrowseKind(raw) {
  try {
    const u = new URL(raw), h = u.hostname.replace(/^www\./, "");
    if (!["youtube.com", "m.youtube.com"].includes(h)) return null;
    if (youtubeVideoId(raw)) return null;
    const p = u.pathname.replace(/\/+$/, "") || "/";
    if (p === "/") return { kind: "home", url: "https://www.youtube.com/" };
    if (/^\/feed\/(trending|explore|subscriptions|library|history)$/.test(p))
      return { kind: "trending", url: "https://www.youtube.com" + p };
    if (p === "/results") {
      const q = u.searchParams.get("search_query") || "";
      return { kind: "results", query: q,
        url: "https://www.youtube.com/results?search_query=" + encodeURIComponent(q) };
    }
    if (/^\/(@[\w.-]+|channel\/[\w-]+|c\/[\w.-]+|user\/[\w.-]+)(\/(videos|streams|shorts|playlists|community))?$/.test(p))
      return { kind: "channel", url: "https://www.youtube.com" + p };
    return null;
  } catch { return null; }
}
function ytText(o) {
  if (!o || typeof o !== "object") return "";
  if (typeof o.simpleText === "string") return o.simpleText;
  if (typeof o.content === "string") return o.content;
  if (Array.isArray(o.runs)) return o.runs.map((r) => r.text || "").join("");
  return "";
}
/* ytInitialDataのJSONを文字列内の括弧を数えて正確に切り出す */
export function extractYtInitialData(html) {
  const s = String(html || "");
  const at = s.indexOf("ytInitialData");
  if (at < 0) return null;
  const start = s.indexOf("{", at);
  if (start < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
    } else if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) {
      try { return JSON.parse(s.slice(start, i + 1)); } catch { return null; }
    }
  }
  return null;
}
export function parseYoutubeItems(data) {
  const root = typeof data === "string" ? extractYtInitialData(data) : data;
  const out = [], seen = new Set();
  const push = (it) => {
    if (!it || !/^[A-Za-z0-9_-]{6,20}$/.test(it.id || "") || !it.title || seen.has(it.id)) return;
    seen.add(it.id);
    out.push({ id: it.id, title: String(it.title).slice(0, 160),
      channel: String(it.channel || "").slice(0, 80),
      duration: String(it.duration || "").slice(0, 12),
      views: String(it.views || "").slice(0, 40),
      thumb: /^https:\/\/i\.ytimg\.com\//.test(it.thumb || "")
        ? it.thumb : "https://i.ytimg.com/vi/" + it.id + "/mqdefault.jpg" });
  };
  const walk = (o) => {
    if (!o || typeof o !== "object" || out.length >= 24) return;
    if (Array.isArray(o)) { for (const x of o) walk(x); return; }
    for (const [k, v] of Object.entries(o)) {
      if (["videoRenderer", "compactVideoRenderer", "gridVideoRenderer"].includes(k) && v && typeof v === "object") {
        const thumbs = v.thumbnail?.thumbnails || [];
        push({ id: v.videoId, title: ytText(v.title),
          channel: ytText(v.ownerText || v.longBylineText || v.shortBylineText),
          duration: ytText(v.lengthText),
          views: ytText(v.viewCountText || v.shortViewCountText),
          thumb: thumbs.length ? thumbs[thumbs.length - 1].url : "" });
      } else if (k === "lockupViewModel" && v && typeof v === "object" &&
                 (!v.contentType || /VIDEO/.test(v.contentType))) {
        const md = v.metadata?.lockupMetadataViewModel || {};
        const rows = md.metadata?.contentMetadataViewModel?.metadataRows || [];
        const parts = rows.flatMap((r) => (r.metadataParts || [])
          .map((p) => ytText(p.text) || p.accessibilityLabel || "")).filter(Boolean);
        const srcs = v.contentImage?.thumbnailViewModel?.image?.sources || [];
        let duration = "";
        const findBadge = (x) => {
          if (!x || typeof x !== "object" || duration) return;
          if (typeof x.text === "string" && /^\d+:\d{2}(:\d{2})?$/.test(x.text)) { duration = x.text; return; }
          for (const y of Object.values(x)) findBadge(y);
        };
        findBadge(v.contentImage?.thumbnailViewModel?.overlays);
        push({ id: v.contentId, title: ytText(md.title),
          channel: "", duration, views: parts.join(" · "),
          thumb: srcs.length ? srcs[0].url : "" });
      } else walk(v);
      if (out.length >= 24) return;
    }
  };
  walk(root);
  return out;
}
async function fetchYoutubeHtml(url, fetchFn) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 8000);
  try {
    const r = await (fetchFn || fetch)(url, { signal: c.signal, redirect: "follow",
      headers: { "User-Agent": BROWSER_UA, "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
        Accept: "text/html,application/xhtml+xml",
        Cookie: "SOCS=CAI; CONSENT=YES+1; PREF=hl=ja&gl=JP" } });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.text();
  } finally { clearTimeout(t); }
}
const ytWithLocale = (url, hl) => url + (url.includes("?") ? "&" : "?") +
  "hl=" + (hl || "ja") + "&gl=JP";
export async function fetchYoutubeItems(target, fetchFn) {
  const info = youtubeBrowseKind(target);
  if (!info) return { items: [], source: "" };
  const popular = "https://www.youtube.com/results?search_query=" +
    encodeURIComponent("人気") + "&sp=CAMSAhAB";
  const mUrl = info.url.replace("https://www.youtube.com", "https://m.youtube.com");
  const attempts = info.kind === "home" || info.kind === "trending"
    ? [[info.url, "youtube"], [popular, "popular"], [mUrl, "mobile"]]
    : [[info.url, "youtube"], [mUrl, "mobile"]];
  let best = { items: [], source: "" };
  for (const [url, source] of attempts) {
    try {
      const items = parseYoutubeItems(await fetchYoutubeHtml(ytWithLocale(url), fetchFn));
      if (items.length > best.items.length) best = { items, source };
      if (items.length >= 3) return best;
    } catch {}
  }
  // 英語ロケールで最後の試行（同意画面回避）
  try {
    const items = parseYoutubeItems(await fetchYoutubeHtml(ytWithLocale(info.url, "en"), fetchFn));
    if (items.length > best.items.length) best = { items, source: "youtube-en" };
  } catch {}
  return best;
}
export function renderYoutubePage(targetUrl, items, origin) {
  const info = youtubeBrowseKind(targetUrl) || { kind: "home", url: "https://www.youtube.com/" };
  const q = info.kind === "results" ? (info.query || "") : "";
  const heading = info.kind === "results" ? `「${q}」の検索結果`
    : info.kind === "channel" ? "チャンネルの動画"
    : info.kind === "trending" ? "急上昇" : "おすすめ・人気の動画";
  const cats = ["音楽", "ゲーム", "プロスピ", "ニュース", "スポーツ", "アニメ", "料理", "旅行"];
  const chips = cats.map((c) => {
    const dest = "https://www.youtube.com/results?search_query=" + encodeURIComponent(c);
    return `<a class="chip" data-nav="${escapeHtml(dest)}" href="${escapeHtml(origin)}/youtube?url=${encodeURIComponent(dest)}">${escapeHtml(c)}</a>`;
  }).join("");
  const cards = (items || []).map((v) => {
    const watch = "https://www.youtube.com/watch?v=" + v.id;
    const meta = [v.channel, v.views].filter(Boolean).join(" · ");
    return `<a class="card" data-nav="${escapeHtml(watch)}" href="${escapeHtml(origin)}/?url=${encodeURIComponent(watch)}">` +
      `<span class="th"><img src="${escapeHtml(v.thumb)}" alt="" loading="lazy" decoding="async">` +
      (v.duration ? `<span class="dur">${escapeHtml(v.duration)}</span>` : "") + `</span>` +
      `<span class="ttl">${escapeHtml(v.title)}</span>` +
      (meta ? `<span class="meta">${escapeHtml(meta)}</span>` : "") + `</a>`;
  }).join("\n");
  const body = cards ||
    `<div class="empty"><h2>動画を取得できませんでした</h2>` +
    `<p>YouTube側の確認画面などで一時的に取得できません。カテゴリから探すか、少し待って再読み込みしてください。</p></div>`;
  return `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>YouTube</title><link rel="preconnect" href="https://i.ytimg.com"><style>` +
    `*{box-sizing:border-box}body{margin:0;background:#0f0f0f;color:#f1f1f1;font-family:-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif}` +
    `header{position:sticky;top:0;background:#0f0f0f;padding:10px 14px;display:flex;gap:12px;align-items:center;z-index:2}` +
    `.logo{font-weight:700;font-size:18px;white-space:nowrap}.logo b{color:#f03}` +
    `form{flex:1;display:flex;max-width:640px;margin:0 auto}` +
    `input{flex:1;min-width:0;font-size:16px;padding:10px 16px;border:1px solid #303030;border-right:0;border-radius:20px 0 0 20px;background:#121212;color:#f1f1f1;outline:none}` +
    `input:focus{border-color:#1c62b9}button{padding:0 22px;border:1px solid #303030;border-radius:0 20px 20px 0;background:#222;color:#f1f1f1;cursor:pointer;font-size:15px}` +
    `.chips{display:flex;gap:8px;overflow-x:auto;padding:4px 14px 10px;scrollbar-width:none}` +
    `.chip{flex:none;padding:7px 14px;border-radius:8px;background:#272727;color:#f1f1f1;text-decoration:none;font-size:14px}` +
    `h1{font-size:17px;margin:8px 14px 12px}` +
    `.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:20px 14px;padding:0 14px 36px}` +
    `.card{color:inherit;text-decoration:none;display:block}.th{position:relative;display:block;border-radius:12px;overflow:hidden;background:#222;aspect-ratio:16/9}` +
    `.th img{width:100%;height:100%;object-fit:cover;display:block}` +
    `.dur{position:absolute;right:6px;bottom:6px;background:rgba(0,0,0,.8);padding:2px 6px;border-radius:5px;font-size:12px}` +
    `.ttl{display:block;font-size:15px;font-weight:600;line-height:1.4;margin:9px 2px 3px}` +
    `.meta{display:block;font-size:13px;color:#aaa;margin:0 2px}` +
    `.empty{padding:24px 16px;color:#ccc}.empty h2{color:#f1f1f1}` +
    `@media(max-width:560px){.grid{grid-template-columns:1fr 1fr;gap:16px 10px}.ttl{font-size:13px}.logo{font-size:15px}}` +
    `</style></head><body><header><span class="logo"><b>▶</b> YouTube</span>` +
    `<form id="ytf"><input name="q" value="${escapeHtml(q)}" placeholder="YouTubeを検索" autocomplete="off" aria-label="YouTubeを検索">` +
    `<button type="submit">検索</button></form></header>` +
    `<nav class="chips">${chips}</nav><h1>${escapeHtml(heading)}</h1>` +
    `<main class="grid">${body}</main>` +
    `<script>(function(){var TARGET=${JSON.stringify(info.url)};` +
    `try{if(window.parent!==window)window.parent.postMessage({hayatoNav:TARGET,title:"YouTube"},"*");}catch(e){}` +
    `document.getElementById("ytf").addEventListener("submit",function(e){e.preventDefault();` +
    `var q=this.q.value.trim();if(!q)return;` +
    `var d="https://www.youtube.com/results?search_query="+encodeURIComponent(q);` +
    `if(window.parent!==window)window.parent.postMessage({hayatoNavigate:d},"*");` +
    `else location.href="/youtube?url="+encodeURIComponent(d);});` +
    `document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest("a[data-nav]");` +
    `if(!a||window.parent===window)return;e.preventDefault();` +
    `window.parent.postMessage({hayatoNavigate:a.getAttribute("data-nav"),` +
    `newTab:!!(e.ctrlKey||e.metaKey||e.shiftKey)},"*");},true);})();<\/script>` +
    `</body></html>`;
}
async function handleYoutube(reqUrl) {
  let target = reqUrl.searchParams.get("url") || "";
  const q = (reqUrl.searchParams.get("q") || "").trim().slice(0, 200);
  if (!target && q)
    target = "https://www.youtube.com/results?search_query=" + encodeURIComponent(q);
  if (!target) target = "https://www.youtube.com/";
  const info = youtubeBrowseKind(target);
  if (!info) return textResponse("YouTubeのホーム／検索／チャンネルURLを指定してください", 400);
  const found = await fetchYoutubeItems(info.url).catch(() => ({ items: [] }));
  return new Response(renderYoutubePage(info.url, found.items, reqUrl.origin), {
    status: 200,
    headers: corsHeaders({ "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": found.items.length >= 3 ? "private, max-age=300" : "no-store" }) });
}
const STATIC_EXT = /\.(?:css|js|mjs|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|otf|mp4|webm|mp3|ogg|wasm|map)$/i;
const HASHED_ASSET = /[.-][a-f0-9]{8,}\.[a-z0-9]+$/i;
export function isStaticAsset(url, type) {
  try { if (STATIC_EXT.test(new URL(url).pathname)) return true; } catch {}
  return /(image\/|font\/|text\/css|javascript|application\/wasm|video\/|audio\/)/.test(String(type || ""));
}
export function cacheControlFor(url, type, upstreamCC) {
  if (upstreamCC && /no-store|private/i.test(upstreamCC)) return null;
  if (upstreamCC) return upstreamCC;
  if (!isStaticAsset(url, type)) return null;
  let path = ""; try { path = new URL(url).pathname; } catch {}
  if (HASHED_ASSET.test(path)) return "public, max-age=31536000, immutable";
  return "public, max-age=86400, stale-while-revalidate=604800";
}
/* HTMLRewriterでストリーミング書き換え（全文バッファ＋正規表現走査を回避）。
   ローカルNode等で使えない環境ではnullを返し、正規表現経路へフォールバックする。 */
export function streamRewriteHtml(response, pageUrl, base) {
  if (typeof HTMLRewriter === "undefined") return null;
  const rw = new HTMLRewriter();
  const attr = (sel, name, fn) => rw.on(sel, { element(el) {
    const v = el.getAttribute(name);
    if (v != null) { const n = fn(v); if (n !== v) el.setAttribute(name, n); }
  } });
  const rwUrl = (v) => rewriteUrlValue(v, pageUrl, base);
  const direct = (v) => directUrlValue(v, pageUrl, base);
  // ナビゲーションだけプロキシ経由
  attr("a[href],area[href]", "href", rwUrl);
  attr("iframe[src]", "src", rwUrl);
  attr("form[action]", "action", rwUrl);
  // 静的アセットは直接オリジンから（プロキシを経由させない＝高速化の核）
  attr("link[href]", "href", direct);
  attr("script[src],img[src],source[src],video[src],audio[src],embed[src],input[src],track[src]", "src", direct);
  attr("video[poster],img[poster]", "poster", direct);
  attr("[data-src]", "data-src", direct);
  attr("[srcset]", "srcset", (v) => rewriteSrcset(v, pageUrl, base));
  attr("[data-srcset]", "data-srcset", (v) => rewriteSrcset(v, pageUrl, base));
  attr("[imagesrcset]", "imagesrcset", (v) => rewriteSrcset(v, pageUrl, base));
  attr("[style]", "style", (v) => rewriteCss(decodeEntities(v), pageUrl, base));
  rw.on("base", { element(el) { el.remove(); } });
  rw.on("meta[http-equiv]", { element(el) {
    const he = (el.getAttribute("http-equiv") || "").toLowerCase();
    if (he === "content-security-policy") el.remove();
    else if (he === "refresh") {
      const c = el.getAttribute("content") || "";
      el.setAttribute("content", c.replace(/url\s*=\s*([^;\s]+)/i, (m, u) => "url=" + rwUrl(u)));
    }
  } });
  let styleBuf = "", styleHuge = false;
  rw.on("style", { text(chunk) {
    if (styleHuge) return; // 巨大styleは素通し（相対URLは<base>で解決）
    styleBuf += chunk.text;
    if (styleBuf.length > 100000) { styleHuge = true; chunk.replace(styleBuf, { html: true }); styleBuf = ""; return; }
    if (chunk.lastInTextNode) {
      if (styleBuf) chunk.replace(rewriteCss(styleBuf, pageUrl, base), { html: true });
      styleBuf = "";
    } else chunk.remove();
  } });
  let headSeen = false;
  const inject = `<base href="${pageUrl.replace(/"/g, "&quot;")}">` + injectionScript(base);
  rw.on("head", { element(el) { headSeen = true; el.prepend(inject, { html: true }); } });
  rw.onDocument({ end(end) { if (!headSeen) end.append(inject, { html: true }); } });
  return rw.transform(response);
}

/* ============================================================
   検索ページ GET /search?q=<語句>
   Google検索結果はiframe内だと結果リンクが中で開けないため、
   Worker側で検索結果を取得し、Chrome風の結果ページを自前で描画する。
   結果リンクは全て /?url=<行き先> 形式なので、押すとこの中で開く。
   取得先は固定ホストのみ（SSRF対策）。失敗したら次の取得先へ。
   ============================================================ */
export function decodeEntities(s) {
  const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
    middot: "·", hellip: "…", mdash: "—", ndash: "–", copy: "©", reg: "®", trade: "™" };
  return String(s || "")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-zA-Z]+);/g, (m, n) => (n in named ? named[n] : m));
}
export function stripTags(s) {
  return decodeEntities(String(s || "")
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/(p|div|li|h[1-6]|td|tr)>/gi, " ")
    .replace(/<[^>]+>/g, ""))
    .replace(/\s+/g, " ").trim();
}
export function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
/* 検索エンジンのリダイレクト包み（Bing ck/a・DDG uddg・Google /url）を解く */
export function unwrapResultUrl(raw, base) {
  try {
    let u = new URL(decodeEntities(String(raw || "").trim()), base || "https://example.com/");
    for (let i = 0; i < 3; i++) {
      const h = u.hostname.replace(/^www\./, "");
      const uddg = u.searchParams.get("uddg");
      if (uddg && /duckduckgo\.com$/.test(h)) { u = new URL(uddg); continue; }
      if (/bing\.com$/.test(h) && u.pathname.startsWith("/ck/")) {
        let v = u.searchParams.get("u") || "";
        if (v.startsWith("a1")) v = v.slice(2);
        if (v) {
          const b64 = v.replace(/-/g, "+").replace(/_/g, "/");
          const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
          const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
          u = new URL(new TextDecoder().decode(bytes)); continue;
        }
      }
      if (/google\./.test(h) && u.pathname === "/url" && u.searchParams.get("q")) {
        u = new URL(u.searchParams.get("q")); continue;
      }
      break;
    }
    return u.href;
  } catch { return ""; }
}
const SEARCH_HOSTS = /(^|\.)(bing\.com|duckduckgo\.com|google\.[a-z.]+|search\.yahoo\.co\.jp|searx\.be|opnxng\.com|search\.inetol\.net|priv\.au)$/i;
export function cleanResults(list) {
  const seen = new Set(), out = [];
  for (const r of list || []) {
    const title = stripTags(r.title).slice(0, 160);
    const url = unwrapResultUrl(r.url, r.base);
    const snippet = stripTags(r.snippet).slice(0, 300);
    if (!title || !/^https?:\/\//i.test(url)) continue;
    let host; try { host = new URL(url).hostname; } catch { continue; }
    if (SEARCH_HOSTS.test(host) || isPrivateHost(host)) continue;
    const key = url.replace(/\/$/, "").replace(/[?&](utm_[^=&]+|fbclid|gclid)=[^&]*/g, "");
    if (seen.has(key)) continue;
    seen.add(key); out.push({ title, url, snippet });
    if (out.length >= 12) break;
  }
  return out;
}
const pick = (re, s) => { const m = String(s).match(re); return m ? m[1] : ""; };
const unCdata = (s) => String(s || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
export function parseBingRss(xml) {
  const out = [];
  for (const m of String(xml).matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const it = m[1];
    out.push({ title: unCdata(pick(/<title>([\s\S]*?)<\/title>/, it)),
      url: unCdata(pick(/<link>([\s\S]*?)<\/link>/, it)),
      snippet: unCdata(pick(/<description>([\s\S]*?)<\/description>/, it)) });
  }
  return cleanResults(out);
}
export function parseBingHtml(html) {
  const chunks = String(html).split(/<li class="b_algo"/).slice(1);
  return cleanResults(chunks.map((c) => {
    const a = c.match(/<h2[^>]*>\s*<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    return { title: a ? a[2] : "", url: a ? a[1] : "", base: "https://www.bing.com/",
      snippet: pick(/class="b_caption"[^>]*>\s*<p[^>]*>([\s\S]*?)<\/p>/, c) ||
               pick(/<p[^>]*>([\s\S]*?)<\/p>/, c) };
  }));
}
export function parseDdg(html) {
  const out = [], s = String(html);
  const re = /<a[^>]+class="[^"]*(?:result-link|result__a)[^"]*"[^>]*>/g;
  let m;
  while ((m = re.exec(s))) {
    const tag = m[0], rest = s.slice(re.lastIndex, re.lastIndex + 3000);
    const end = rest.indexOf("</a>");
    out.push({ title: end >= 0 ? rest.slice(0, end) : "",
      url: pick(/href="([^"]+)"/, tag) || pick(/href='([^']+)'/, tag),
      base: "https://duckduckgo.com/",
      snippet: pick(/class="[^"]*(?:result-snippet|result__snippet)[^"]*"[^>]*>([\s\S]*?)<\/(?:td|a|div)>/, rest) });
  }
  return cleanResults(out);
}
export function parseSearxng(html, base) {
  const chunks = String(html).split(/<article class="result/).slice(1);
  const list = chunks.length ? chunks : String(html).split(/<div class="result/).slice(1);
  return cleanResults(list.map((c) => {
    const a = c.match(/<h[34][^>]*>\s*<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/) ||
              c.match(/<a[^>]+href="([^"]+)"[^>]*class="[^"]*url_header[^"]*"[^>]*>([\s\S]*?)<\/a>/);
    return { title: a ? a[2] : "", url: a ? a[1] : "", base,
      snippet: pick(/<p class="content"[^>]*>([\s\S]*?)<\/p>/, c) ||
               pick(/<p[^>]*>([\s\S]*?)<\/p>/, c) };
  }));
}
export const SEARCH_SOURCES = [
  { name: "Bing", parse: parseBingHtml,
    url: (q) => "https://www.bing.com/search?setlang=ja&cc=JP&q=" + encodeURIComponent(q) },
  { name: "Bing", parse: parseBingRss,
    url: (q) => "https://www.bing.com/search?format=rss&setlang=ja&cc=JP&q=" + encodeURIComponent(q) },
  { name: "DuckDuckGo", parse: parseDdg,
    url: (q) => "https://lite.duckduckgo.com/lite/?kl=jp-jp&q=" + encodeURIComponent(q) },
  { name: "SearXNG", parse: (h) => parseSearxng(h, "https://opnxng.com/"),
    url: (q) => "https://opnxng.com/search?language=ja&q=" + encodeURIComponent(q) },
  { name: "DuckDuckGo", parse: parseDdg,
    url: (q) => "https://html.duckduckgo.com/html/?kl=jp-jp&q=" + encodeURIComponent(q) },
  { name: "SearXNG", parse: (h) => parseSearxng(h, "https://searx.be/"),
    url: (q) => "https://searx.be/search?language=ja&q=" + encodeURIComponent(q) },
  { name: "SearXNG", parse: (h) => parseSearxng(h, "https://search.inetol.net/"),
    url: (q) => "https://search.inetol.net/search?language=ja&q=" + encodeURIComponent(q) },
  { name: "SearXNG", parse: (h) => parseSearxng(h, "https://priv.au/"),
    url: (q) => "https://priv.au/search?language=ja&q=" + encodeURIComponent(q) },
];
async function fetchSearchSource(src, q, fetchFn) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 4500);
  try {
    const r = await (fetchFn || fetch)(src.url(q), { signal: c.signal, redirect: "follow",
      headers: { "User-Agent": BROWSER_UA, "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
        Accept: "text/html,application/xhtml+xml,application/rss+xml,application/xml;q=0.9,*/*;q=0.8" } });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const results = src.parse(await r.text());
    if (!results.length) throw new Error("結果なし");
    // 無関係な結果を返す取得先を弾く（3文字以上の語がどれにも出てこない場合）
    const terms = q.toLowerCase().split(/\s+/).filter((t) => t.length >= 3);
    if (terms.length && !results.some((x) =>
      terms.some((t) => (x.title + x.snippet).toLowerCase().includes(t))))
      throw new Error("結果が無関係");
    return { source: src.name, results };
  } finally { clearTimeout(t); }
}
/* グループ内は並行取得し、3件以上取れた最初のものを採用（全滅時は最多のもの） */
async function raceSearchGroup(sources, q, fetchFn) {
  return new Promise((resolve) => {
    let pending = sources.length, best = null, done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    if (!pending) return finish(null);
    for (const src of sources) {
      fetchSearchSource(src, q, fetchFn).then((r) => {
        if (!best || r.results.length > best.results.length) best = r;
        if (r.results.length >= 3) finish(r);
        else if (--pending === 0) finish(best);
      }).catch(() => { if (--pending === 0) finish(best); });
    }
  });
}
export async function fetchSearchResults(q, fetchFn) {
  const groups = [[0], [1, 2, 3], [4, 5, 6, 7]];
  let best = null;
  for (const g of groups) {
    const r = await raceSearchGroup(g.map((i) => SEARCH_SOURCES[i]), q, fetchFn);
    if (r && (!best || r.results.length > best.results.length)) best = r;
    if (best && best.results.length >= 3) return best;
  }
  return best;
}
export function rankResults(query, results) {
  const list = [...(results || [])];
  if (/天気|てんき|気温|降水|台風/.test(String(query || ""))) {
    const boost = (r) => {
      let h = ""; try { h = new URL(r.url).hostname; } catch {}
      if (/(^|\.)jma\.go\.jp$/.test(h)) return 0;
      if (/(^|\.)tenki\.jp$/.test(h)) return 1;
      if (/(^|\.)weathernews\.jp$/.test(h)) return 2;
      if (/weather|tenki|kisho|気象|天気/i.test(h + r.title)) return 3;
      return 4;
    };
    list.sort((a, b) => boost(a) - boost(b));
  }
  return list;
}
export function renderSearchPage(query, results, origin, sourceName) {
  results = rankResults(query, results);
  const q = String(query || ""), eq = escapeHtml(q);
  const googleUrl = "https://www.google.com/search?igu=1&q=" + encodeURIComponent(q);
  const items = (results || []).map((r) => {
    let host = ""; try { host = new URL(r.url).hostname; } catch {}
    const disp = escapeHtml(r.url.replace(/^https?:\/\//, "").replace(/\/$/, ""));
    return `<div class="r"><div class="site"><span class="fav">${escapeHtml((host[0] || "?").toUpperCase())}</span>` +
      `<span class="host">${escapeHtml(host)}</span>` +
      `<a class="ext" href="${escapeHtml(r.url)}" target="_blank" rel="noopener" title="外部で開く">↗</a></div>` +
      `<a class="t" href="${escapeHtml(origin)}/?url=${encodeURIComponent(r.url)}">${escapeHtml(r.title)}</a>` +
      `<div class="u">${disp}</div>` +
      (r.snippet ? `<p class="s">${escapeHtml(r.snippet)}</p>` : "") + `</div>`;
  }).join("\n");
  const weatherCard = /天気|てんき|気温|降水|台風/.test(q)
    ? `<div class="wx"><b>🌦 天気</b><span>最新の天気はこちら</span>` +
      `<a href="${escapeHtml(origin)}/?url=${encodeURIComponent("https://tenki.jp/")}">tenki.jp</a>` +
      `<a href="${escapeHtml(origin)}/?url=${encodeURIComponent("https://weathernews.jp/")}">ウェザーニュース</a>` +
      `<a href="${escapeHtml(origin)}/?url=${encodeURIComponent("https://www.jma.go.jp/bosai/forecast/")}">気象庁</a></div>`
    : "";
  const body = results && results.length ? weatherCard + items :
    `<div class="empty"><h2>検索結果を取得できませんでした</h2>` +
    `<p>検索先が一時的に応答していません。少し待って再検索するか、こちらから開いてください。</p>` +
    `<p><a class="btn" href="${escapeHtml(googleUrl)}" target="_blank" rel="noopener">Googleで開く ↗</a> ` +
    `<a class="btn" href="https://www.bing.com/search?q=${encodeURIComponent(q)}" target="_blank" rel="noopener">Bingで開く ↗</a></p></div>`;
  return `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>${eq} - 検索</title><style>` +
    `:root{color-scheme:light dark}*{box-sizing:border-box}` +
    `body{margin:0;font-family:-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif;background:#fff;color:#202124}` +
    `header{position:sticky;top:0;background:inherit;padding:14px 16px 10px;border-bottom:1px solid #dadce0}` +
    `form{display:flex;gap:8px;max-width:680px}` +
    `input{flex:1;font-size:16px;padding:11px 18px;border:1px solid #dadce0;border-radius:24px;outline:none;background:inherit;color:inherit}` +
    `input:focus{box-shadow:0 1px 6px rgba(32,33,36,.28);border-color:transparent}` +
    `button{font-size:15px;padding:0 20px;border:0;border-radius:24px;background:#1a73e8;color:#fff;cursor:pointer}` +
    `main{max-width:680px;padding:8px 16px 40px}` +
    `.r{margin:26px 0}.site{display:flex;align-items:center;gap:8px;font-size:13px;color:#4d5156}` +
    `.fav{display:inline-flex;width:26px;height:26px;border-radius:50%;background:#f1f3f4;align-items:center;justify-content:center;font-weight:600}` +
    `.ext{margin-left:auto;color:#70757a;text-decoration:none}` +
    `.t{display:block;font-size:20px;line-height:1.3;color:#1a0dab;text-decoration:none;margin:4px 0 2px}` +
    `.t:hover{text-decoration:underline}.u{font-size:12px;color:#006621;word-break:break-all}` +
    `.s{margin:3px 0 0;font-size:14px;line-height:1.55;color:#4d5156}` +
    `.note{font-size:11px;color:#9aa0a6;margin-top:36px}` +
    `.wx{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:18px 0 4px;padding:14px 16px;border:1px solid #dadce0;border-radius:16px}` +
    `.wx span{color:#70757a;font-size:13px}.wx a{color:#1a73e8;text-decoration:none;font-size:14px}` +
    `.btn{display:inline-block;padding:9px 18px;border:1px solid #dadce0;border-radius:20px;color:#1a73e8;text-decoration:none}` +
    `@media(prefers-color-scheme:dark){body{background:#202124;color:#e8eaed}header{border-color:#3c4043}` +
    `input{border-color:#5f6368}.wx{border-color:#3c4043}.site,.s{color:#bdc1c6}.fav{background:#303134}.t{color:#8ab4f8}.u{color:#81c995}.btn{border-color:#5f6368;color:#8ab4f8}}` +
    `</style></head><body><header><form action="/search" method="get">` +
    `<input name="q" value="${eq}" autocomplete="off" aria-label="検索">` +
    `<button type="submit">検索</button></form></header><main>${body}` +
    (results && results.length
      ? `<p class="note">Hayato検索 — 結果を押すとこの中で開きます（取得元: ${escapeHtml(sourceName || "Bing等")}。Googleの検索結果ではありません）</p>` : "") +
    `</main><script>(function(){try{if(window.parent!==window)window.parent.postMessage(` +
    `{hayatoNav:${JSON.stringify(googleUrl)},title:document.title},"*");}catch(e){}` +
    `document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest("a[href]");` +
    `if(!a||a.classList.contains("ext")||a.classList.contains("btn"))return;` +
    `var href=a.getAttribute("href");if(!href)return;var d=href;` +
    `try{var u=new URL(href,location.href);d=u.searchParams.get("url")||href;}catch(_){}` +
    `if(window.parent!==window&&/^https?:/i.test(d)){e.preventDefault();` +
    `window.parent.postMessage({hayatoNavigate:d,newTab:!!((a.target&&a.target!=="_self")||e.ctrlKey||e.metaKey||e.shiftKey)},"*");}},true);})();<\/script>` +
    `</body></html>`;
}
async function handleSearch(reqUrl) {
  const q = (reqUrl.searchParams.get("q") || "").trim().slice(0, 200);
  const origin = reqUrl.origin;
  const found = q ? await fetchSearchResults(q).catch(() => null) : null;
  const headers = corsHeaders({ "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": found ? "private, max-age=60" : "no-store" });
  return new Response(
    renderSearchPage(q, found ? found.results : [], origin, found ? found.source : ""),
    { status: 200, headers });
}

export function blockedNoticeHtml(targetUrl, status, base) {
  const host = (() => { try { return new URL(targetUrl).hostname; } catch { return targetUrl; } })();
  const retry = base + "?url=" + encodeURIComponent(targetUrl);
  return `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(host)} は開けませんでした</title>` +
    `<style>:root{color-scheme:light dark}body{margin:0;font-family:-apple-system,"Hiragino Sans",sans-serif;` +
    `display:flex;align-items:center;justify-content:center;min-height:100vh;background:#fff;color:#202124;padding:20px;box-sizing:border-box}` +
    `.c{max-width:460px;text-align:center}h1{font-size:20px}p{line-height:1.7;color:#5f6368}` +
    `a,button{display:inline-block;margin:6px;padding:11px 20px;border-radius:24px;border:1px solid #dadce0;` +
    `color:#1a73e8;text-decoration:none;font-size:15px;background:none;cursor:pointer}` +
    `.pri{background:#1a73e8;color:#fff;border-color:#1a73e8}` +
    `@media(prefers-color-scheme:dark){body{background:#202124;color:#e8eaed}p{color:#bdc1c6}a,button{border-color:#5f6368;color:#8ab4f8}.pri{color:#fff}}</style></head>` +
    `<body><div class="c"><h1>🚫 ${escapeHtml(host)} はWeb版では開けませんでした</h1>` +
    `<p>サイト側がプロキシ経由のアクセスを弾いています（HTTP ${status}）。` +
    `Windows版アプリならそのまま開けます。本文だけならリーダーで読める場合があります。</p>` +
    `<p><a class="pri" href="${escapeHtml(targetUrl)}" target="_blank" rel="noopener">外部で開く ↗</a>` +
    `<button onclick="try{parent.postMessage({hayatoReader:true},'*')}catch(e){}">📖 リーダーで読む</button>` +
    `<a href="${escapeHtml(retry)}">↻ もう一度試す</a></p></div>` +
    `<script>try{if(window.parent!==window)window.parent.postMessage({hayatoNav:${JSON.stringify(String(targetUrl))},title:document.title},"*");}catch(e){}<\/script>` +
    `</body></html>`;
}

/* 最近のニュース GET /news
   Yahoo!ニュース（トピックスRSS）とBingニュースRSSを取得して整形。
   取得元はレスポンスに明示。5分キャッシュ。 */
function decodeXml(s) {
  return String(s || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&")
    .replace(/<[^>]+>/g, "").trim();
}
function parseRss(xml, feedSource) {
  const items = [];
  for (const m of String(xml || "").matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const b = m[1];
    const pick = (tag) => {
      const mm = b.match(new RegExp("<" + tag + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + tag + ">"));
      return mm ? decodeXml(mm[1]) : "";
    };
    let link = pick("link");
    // Bingニュースのリンクは apiclick 経由。実URLを取り出す
    try {
      const u = new URL(link);
      const real = u.searchParams.get("url");
      if (real && /^https?:/i.test(real)) link = real;
    } catch {}
    const title = pick("title");
    if (!title || !/^https?:/i.test(link)) continue;
    const t = Date.parse(pick("pubDate"));
    items.push({
      title,
      link,
      source: pick("News:Source") || feedSource,
      time: Number.isFinite(t) ? t : null,
      desc: pick("description").slice(0, 200),
    });
  }
  return items;
}
async function fetchFeed(url, feedSource) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 8000);
  try {
    const r = await fetch(url, {
      signal: c.signal,
      headers: { "User-Agent": BROWSER_UA, "Accept-Language": "ja,en;q=0.8" },
      cf: { cacheEverything: true, cacheTtl: 300 },
    });
    if (!r.ok) return [];
    return parseRss(await r.text(), feedSource);
  } catch { return []; } finally { clearTimeout(t); }
}
async function handleNews() {
  const [yahoo, bing] = await Promise.all([
    fetchFeed("https://news.yahoo.co.jp/rss/topics/top-picks.xml", "Yahoo!ニュース"),
    fetchFeed("https://www.bing.com/news/search?q=" + encodeURIComponent("ニュース") +
      "&format=rss&setlang=ja&cc=JP", "Bingニュース"),
  ]);
  const seen = new Set(), items = [];
  // Yahoo!を優先し、Bingで補う。タイトル重複は除く
  for (const it of [...yahoo, ...bing]) {
    const key = it.title.replace(/\s+/g, "");
    if (seen.has(key)) continue;
    seen.add(key); items.push(it);
  }
  items.sort((a, b) => (b.time || 0) - (a.time || 0));
  const sources = [yahoo.length ? "Yahoo!ニュース" : "", bing.length ? "Bingニュース" : ""]
    .filter(Boolean).join("／");
  return new Response(JSON.stringify({
    sources: sources || "取得失敗",
    fetchedAt: Date.now(),
    items: items.slice(0, 20),
  }), {
    status: items.length ? 200 : 502,
    headers: corsHeaders({
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": items.length ? "public, max-age=300" : "no-store",
    }),
  });
}


/* 本文取得 GET /reader?url=<対象>
   サーバー側で本文だけを抽出・整形してJSONで返す。
   リンクURL（%XXだらけ）が要約に混入しないよう、ここで完全に落とす。
   1) 対象HTMLを直接取得して本文抽出 2) 駄目なら r.jina.ai 経由を整形 */
export function pctDecodeText(s) {
  let t = String(s || "");
  for (let i = 0; i < 3; i++) {
    const next = t.replace(/(?:%[0-9A-Fa-f]{2})+/g, (m) => {
      try { return decodeURIComponent(m); } catch {
        const bytes = Uint8Array.from(m.match(/%[0-9A-Fa-f]{2}/g).map(h => parseInt(h.slice(1), 16)));
        return new TextDecoder("utf-8").decode(bytes).replace(/�+/g, "");
      }
    });
    if (next === t) break;
    t = next;
  }
  return t;
}
/* Markdownリンク/画像を、括弧の入れ子・タイトル付きでも正確に除去する */
export function stripMarkdownLinks(md) {
  const src = String(md || "");
  let out = "", i = 0;
  while (i < src.length) {
    const isImg = src.startsWith("![", i);
    if (isImg || src[i] === "[") {
      const start = i + (isImg ? 2 : 1);
      let depth = 1, j = start;
      while (j < src.length && depth > 0) {
        if (src[j] === "[") depth++;
        else if (src[j] === "]") depth--;
        j++;
      }
      if (depth === 0) {
        const label = src.slice(start, j - 1);
        let k = j;
        while (k < src.length && (src[k] === " " || src[k] === "\t")) k++;
        if (src[k] === "(") {
          let pd = 1; k++;
          while (k < src.length && pd > 0) {
            if (src[k] === "(") pd++;
            else if (src[k] === ")") pd--;
            k++;
          }
          if (pd === 0) { out += isImg ? " " : label; i = k; continue; }
        } else if (src[k] === "[") {
          let rd = 1; k++;
          while (k < src.length && rd > 0) {
            if (src[k] === "[") rd++;
            else if (src[k] === "]") rd--;
            k++;
          }
          if (rd === 0) { out += isImg ? " " : label; i = k; continue; }
        }
      }
    }
    out += src[i]; i++;
  }
  return out;
}
export function cleanPlainText(raw) {
  let t = stripMarkdownLinks(String(raw || ""));
  t = t.replace(/\[\^[^\]]*\]/g, "").replace(/\[\d+\]/g, "")
       .replace(/https?:\/\/\S+/g, " ")
       .replace(/<[^>]+>/g, " ");
  t = pctDecodeText(decodeEntities(t)).replace(/\\n/g, " ");
  const lines = t.split("\n").map(l => l
      .replace(/^\s{0,3}#{1,6}\s*/, "").replace(/^\s*[-*+>]\s+/, "")
      .replace(/[*_`~]/g, "").replace(/\s+/g, " ").trim())
    .filter(l => {
      if (l.length < 2) return false;
      if (/^\||\[\s*編集\s*\]|^出典[:：]|については「[^」]*」をご覧ください|^この項目では|\|\s*(image|caption)\d+\s*=/.test(l)) return false;
      const pct = (l.match(/%[0-9A-Fa-f]{2}/g) || []).length;
      if (pct >= 2 || pct * 3 / l.length > 0.01) return false;
      const read = (l.match(/[ぁ-んァ-ヶ一-龠A-Za-z0-9]/g) || []).length;
      return read / l.length > 0.3;
    });
  return lines.join("\n").trim();
}
export function extractHtmlText(html) {
  let h = String(html || "");
  const tm = h.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = tm ? pctDecodeText(decodeEntities(tm[1].replace(/<[^>]+>/g, " "))).replace(/\s+/g, " ").trim() : "";
  h = h.replace(/<!--[\s\S]*?-->/g, " ")
       .replace(/<(script|style|noscript|svg|iframe|form|nav|header|footer|aside|button|select|textarea)[\s\S]*?<\/\1>/gi, " ");
  const main = h.match(/<article[\s>][\s\S]*?<\/article>/i) || h.match(/<main[\s>][\s\S]*?<\/main>/i);
  if (main && main[0].length > 800) h = main[0];
  h = h.replace(/<br\s*\/?>/gi, "\n")
       .replace(/<\/(p|div|section|article|li|tr|h[1-6]|blockquote|pre|table)>/gi, "\n")
       .replace(/<li[^>]*>/gi, "\n・");
  return { title, text: cleanPlainText(h) };
}
async function fetchTextTimeout(url, headers, ms) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms || 15000);
  try {
    const r = await fetch(url, { signal: c.signal, redirect: "follow", headers });
    return r;
  } finally { clearTimeout(t); }
}
async function handleReader(reqUrl) {
  const { url: target, error } = validateTarget(reqUrl.searchParams.get("url"));
  if (error) return textResponse(error, 400);
  const json = (obj, status) => new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: corsHeaders({ "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": status ? "no-store" : "public, max-age=300" }),
  });
  // 1) 直接取得してHTMLから本文抽出（リンクURLが入り込む余地がない）
  for (const ua of [BROWSER_UA,
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1"]) {
  try {
    const r = await fetchTextTimeout(target.href, {
      "User-Agent": ua,
      "Accept": "text/html,application/xhtml+xml,*/*;q=0.8",
      "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
    }, 15000);
    const type = (r.headers.get("Content-Type") || "").toLowerCase();
    if (r.ok && (type.includes("html") || type.includes("text"))) {
      const body = await r.text();
      const { title, text } = type.includes("html")
        ? extractHtmlText(body)
        : { title: "", text: cleanPlainText(body) };
      if (text.length >= 200)
        return json({ title: title || target.hostname, text: text.slice(0, 60000), source: "direct" });
    }
  } catch {}
  }
  // 2) r.jina.ai 経由（Markdownをサーバー側で完全整形）
  try {
    const r = await fetchTextTimeout("https://r.jina.ai/" + target.href,
      { "Accept": "text/plain" }, 20000);
    if (r.ok) {
      const raw = await r.text();
      const tm = raw.match(/^Title:\s*(.+)$/m);
      const idx = raw.indexOf("Markdown Content:");
      const body = idx >= 0 ? raw.slice(idx + 17) : raw;
      const text = cleanPlainText(body);
      if (text.length >= 100)
        return json({ title: tm ? pctDecodeText(tm[1].trim()) : target.hostname,
          text: text.slice(0, 60000), source: "jina" });
    }
  } catch {}
  return json({ error: "本文を取得できませんでした" }, 502);
}

async function handle(request) {
  const reqUrl = new URL(request.url);
  if (reqUrl.pathname === "/health") return textResponse("ok");
  if (reqUrl.pathname === "/news") return handleNews();
  if (reqUrl.pathname === "/reader") return handleReader(reqUrl);
  if (reqUrl.pathname === "/search") return handleSearch(reqUrl);
  if (reqUrl.pathname === "/youtube") return handleYoutube(reqUrl);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders() });

  const { url: target, error } = validateTarget(reqUrl.searchParams.get("url"));
  if (error) return textResponse(error, 400);

  // YouTubeホーム/検索/チャンネルは軽量フィードで表示（raw=1で従来経路）
  if (request.method === "GET" && reqUrl.searchParams.get("raw") !== "1" &&
      (request.headers.get("Accept") || "").includes("text/html") && youtubeBrowseKind(target.href)) {
    const found = await fetchYoutubeItems(target.href).catch(() => ({ items: [] }));
    return new Response(renderYoutubePage(target.href, found.items, reqUrl.origin), { status: 200,
      headers: corsHeaders({ "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": found.items.length >= 3 ? "private, max-age=300" : "no-store" }) });
  }
  // YouTube動画は公式埋め込みプレイヤーの軽量シェルで即表示（raw=1で従来経路）
  if (request.method === "GET" && reqUrl.searchParams.get("raw") !== "1" &&
      (request.headers.get("Accept") || "").includes("text/html") && youtubeEmbedUrl(target.href)) {
    return new Response(youtubeShellHtml(target.href), { status: 200,
      headers: corsHeaders({ "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "public, max-age=3600" }) });
  }

  const headers = new Headers();
  headers.set("User-Agent", BROWSER_UA);
  headers.set("Accept", request.headers.get("Accept") || "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8");
  headers.set("Accept-Language", request.headers.get("Accept-Language") || "ja,en-US;q=0.9,en;q=0.8");
  const cookie = request.headers.get("Cookie");
  if (cookie) headers.set("Cookie", cookie);
  const contentType = request.headers.get("Content-Type");
  if (contentType) headers.set("Content-Type", contentType);
  headers.set("Referer", target.origin + "/");
  // 動画等の部分取得・再検証をそのまま通す（重いメディアで効く）
  for (const name of ["Range", "If-None-Match", "If-Modified-Since"]) {
    const v = request.headers.get(name);
    if (v) headers.set(name, v);
  }
  const staticPath = STATIC_EXT.test(target.pathname);
  const acceptEncoding = request.headers.get("Accept-Encoding");
  if (acceptEncoding && staticPath && !headers.has("Range"))
    headers.set("Accept-Encoding", acceptEncoding);

  const init = { method: request.method, headers, redirect: "follow" };
  if (request.method === "GET" && staticPath) {
    // 静的アセットはCloudflareエッジにキャッシュさせ、2回目以降を高速化
    init.cf = { cacheEverything: true, cacheTtl: 86400,
      cacheTtlByStatus: { "200-299": 86400, "301-308": 3600, "404": 60, "500-599": 0 } };
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = await request.arrayBuffer();
  }

  let upstream;
  const fetchUp = async (hdrs) => {
    const i2 = { ...init, headers: hdrs };
    try { i2.signal = AbortSignal.timeout(15000); } catch {}
    return fetch(target.href, i2);
  };
  try {
    upstream = await fetchUp(headers);
    // bot判定で弾かれたらモバイルUAで1回だけ再試行
    if (request.method === "GET" && [403, 429, 503].includes(upstream.status) &&
        (request.headers.get("Accept") || "").includes("text/html")) {
      const h2 = new Headers(headers);
      h2.set("User-Agent", "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) " +
        "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1");
      try {
        const retry = await fetchUp(h2);
        if (retry.status < upstream.status || retry.ok) upstream = retry;
      } catch {}
    }
  } catch (e) {
    if (request.method === "GET" && (request.headers.get("Accept") || "").includes("text/html")) {
      return new Response(blockedNoticeHtml(target.href, 502, proxyBase(request.url)),
        { status: 200, headers: corsHeaders({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }) });
    }
    return textResponse("対象サイトへ接続できませんでした: " + (e && e.message ? e.message : e), 502);
  }

  const finalUrl = upstream.url || target.href;
  const outHeaders = cleanResponseHeaders(upstream.headers);
  const type = (upstream.headers.get("Content-Type") || "").toLowerCase();
  const base = proxyBase(request.url);

  if (upstream.status === 304)
    return new Response(null, { status: 304, headers: outHeaders });
  if (type.includes("text/html") && request.method !== "HEAD") {
    const wantsHtml = (request.headers.get("Accept") || "").includes("text/html");
    // サイト側ブロック（403/429/5xx）は真っ白・素っ気ない画面でなく案内を出す
    if (wantsHtml && request.method === "GET" &&
        (upstream.status === 403 || upstream.status === 429 || upstream.status >= 500)) {
      return new Response(blockedNoticeHtml(finalUrl, upstream.status, base),
        { status: 200, headers: corsHeaders({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }) });
    }
    // 小さいHTMLはブロック/キャプチャ画面の可能性があるため中身を確認
    const clen = Number(upstream.headers.get("Content-Length") || 0);
    if (wantsHtml && request.method === "GET" && clen > 0 && clen < 9000) {
      const html = await upstream.text();
      if (/captcha|are you a robot|access denied|アクセス制限|bot detection|verify you are human|Reference\s+#\d/i.test(html) ||
          upstream.status === 202) {
        return new Response(blockedNoticeHtml(finalUrl, upstream.status, base),
          { status: 200, headers: corsHeaders({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }) });
      }
      outHeaders.set("Content-Type", "text/html; charset=utf-8");
      return new Response(rewriteHtml(html, finalUrl, base), { status: upstream.status, headers: outHeaders });
    }
    // ストリーミング書き換えが使えれば、全文を待たずに先頭から流す
    const streamed = streamRewriteHtml(
      new Response(upstream.body, { status: upstream.status, headers: outHeaders }), finalUrl, base);
    if (streamed) return streamed;
    const html = await upstream.text();
    outHeaders.set("Content-Type", "text/html; charset=utf-8");
    return new Response(rewriteHtml(html, finalUrl, base), { status: upstream.status, headers: outHeaders });
  }
  if (type.includes("text/css")) {
    // CSSは書き換えずストリーム素通し（url()はCSSのオリジン基準で自然に解決。
    // 通常はアセット直接取得なのでここへ来るのはhttpアセット等のみ）
    const cc = cacheControlFor(finalUrl, type, upstream.headers.get("Cache-Control"));
    if (cc && upstream.ok && !outHeaders.has("set-cookie")) outHeaders.set("Cache-Control", cc);
    return new Response(upstream.body, { status: upstream.status, headers: outHeaders });
  }
  if (request.method === "GET" && upstream.ok && upstream.status !== 206 &&
      !outHeaders.has("set-cookie")) {
    const cc = cacheControlFor(finalUrl, type, upstream.headers.get("Cache-Control"));
    if (cc) outHeaders.set("Cache-Control", cc);
  }
  return new Response(upstream.body, { status: upstream.status, headers: outHeaders });
}

export default {
  async fetch(request) {
    try {
      return await handle(request);
    } catch (e) {
      return textResponse("プロキシ内部エラー: " + (e && e.message ? e.message : e), 500);
    }
  },
};
