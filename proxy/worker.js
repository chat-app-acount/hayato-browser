/* ============================================================
   Hayato Proxy — Hayato Browser専用の自前プロキシ（Cloudflare Worker）
   使い方: GET /?url=<URLエンコードした対象URL>
           GET /health  -> "ok"
   埋め込み禁止ヘッダー（X-Frame-Options / CSP frame-ancestors）を外し、
   ページ内のリンク・フォーム・リソースをプロキシ経由に書き換えることで、
   どのサイトも Hayato Browser の中で開けるようにする。
   外部依存なし。Cloudflare Workers無料枠で動作。
   ============================================================ */

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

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
  const v = String(value || "").trim();
  if (!v || SKIP_SCHEMES.test(v)) return value;
  try {
    const abs = new URL(v, pageUrl).href;
    if (!/^https?:/i.test(abs)) return value;
    return toProxyUrl(abs, base);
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
      sp[0] = rewriteUrlValue(sp[0], pageUrl, base);
      return sp.join(" ");
    })
    .join(", ");
}

/* ページ内ナビゲーションをプロキシ経由に寄せる注入スクリプト */
export function injectionScript(base) {
  return `<script>(function(){
var BASE=${JSON.stringify(base)};
try{var cur=new URL(location.href).searchParams.get("url");if(cur&&window.parent!==window)window.parent.postMessage({hayatoNav:cur,title:document.title},"*");}catch(e){}
function px(u){try{var a=new URL(u,location.href);if(!/^https?:$/.test(a.protocol))return u;if(a.origin===location.origin&&a.searchParams.get("url"))return a.href;var inner=a.searchParams.get("url");if(inner&&/\.workers\.dev$/i.test(a.hostname))return BASE+"?url="+encodeURIComponent(inner);return BASE+"?url="+encodeURIComponent(a.href);}catch(e){return u;}}
document.addEventListener("click",function(e){
  var a=e.target.closest&&e.target.closest("a[href]");
  if(!a)return;
  var href=a.getAttribute("href");
  if(!href||/^(javascript:|mailto:|tel:|#)/i.test(href))return;
  if(a.target&&a.target!=="_self"&&a.target!=="")return;
  e.preventDefault();
  location.href=px(href);
},true);
document.addEventListener("submit",function(e){
  var f=e.target;
  if(!f||!f.action)return;
  var method=(f.method||"get").toLowerCase();
  if(method==="get"){
    e.preventDefault();
    var u=new URL(f.action,location.href);
    var fd=new FormData(f);
    fd.forEach(function(v,k){u.searchParams.set(k,v);});
    location.href=px(u.href);
  }else{
    f.action=px(f.action);
  }
},true);
var origOpen=window.open;
window.open=function(u){if(u){location.href=px(u);return window;}return origOpen.apply(window,arguments);};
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
    const bt = `<base href="${pageUrl.replace(/"/g, "&quot;")}">`;
    out = /<head\b[^>]*>/i.test(out) ? out.replace(/<head\b[^>]*>/i, (m) => m + bt) : bt + out;
    const sc = injectionScript(base);
    return /<\/body>/i.test(out) ? out.replace(/<\/body>/i, sc + "</body>") : out + sc;
  }
  // 既存の <base> は取り除き、対象ページ基準の base を入れる
  out = out.replace(/<base\b[^>]*>/gi, "");

  // href / src / action / poster / data-src 属性
  out = out.replace(
    /\b(href|src|action|poster|data-src)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi,
    (m, attr, _q, dq, sq, bare) => {
      const val = dq !== undefined ? dq : sq !== undefined ? sq : bare;
      const next = rewriteUrlValue(val, pageUrl, base);
      return `${attr}="${String(next).replace(/"/g, "&quot;")}"`;
    }
  );
  // srcset 属性
  out = out.replace(
    /\bsrcset\s*=\s*("([^"]*)"|'([^']*)')/gi,
    (m, _q, dq, sq) => `srcset="${rewriteSrcset(dq !== undefined ? dq : sq, pageUrl, base).replace(/"/g, "&quot;")}"`
  );
  // meta refresh
  out = out.replace(
    /(<meta[^>]+http-equiv\s*=\s*["']?refresh["']?[^>]+content\s*=\s*["'][^"']*?url=)([^"'\s;]+)/gi,
    (m, pre, u) => pre + rewriteUrlValue(u, pageUrl, base)
  );

  // baseは属性書き換えの後に注入（書き換え対象にしない）
  const baseTag = `<base href="${pageUrl.replace(/"/g, "&quot;")}">`;
  if (/<head\b[^>]*>/i.test(out)) out = out.replace(/<head\b[^>]*>/i, (m) => m + baseTag);
  else out = baseTag + out;

  const script = injectionScript(base);
  if (/<\/body>/i.test(out)) out = out.replace(/<\/body>/i, script + "</body>");
  else out += script;
  return out;
}

export function rewriteCss(css, pageUrl, base) {
  return String(css).replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (m, q, u) => {
    if (SKIP_SCHEMES.test(u.trim())) return m;
    return `url("${rewriteUrlValue(u.trim(), pageUrl, base)}")`;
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

async function handle(request) {
  const reqUrl = new URL(request.url);
  if (reqUrl.pathname === "/health") return textResponse("ok");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders() });

  const { url: target, error } = validateTarget(reqUrl.searchParams.get("url"));
  if (error) return textResponse(error, 400);

  const headers = new Headers();
  headers.set("User-Agent", BROWSER_UA);
  headers.set("Accept", request.headers.get("Accept") || "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8");
  headers.set("Accept-Language", request.headers.get("Accept-Language") || "ja,en-US;q=0.9,en;q=0.8");
  const cookie = request.headers.get("Cookie");
  if (cookie) headers.set("Cookie", cookie);
  const contentType = request.headers.get("Content-Type");
  if (contentType) headers.set("Content-Type", contentType);
  headers.set("Referer", target.origin + "/");

  const init = { method: request.method, headers, redirect: "follow" };
  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = await request.arrayBuffer();
  }

  let upstream;
  try {
    upstream = await fetch(target.href, init);
  } catch (e) {
    return textResponse("対象サイトへ接続できませんでした: " + (e && e.message ? e.message : e), 502);
  }

  const finalUrl = upstream.url || target.href;
  const outHeaders = cleanResponseHeaders(upstream.headers);
  const type = (upstream.headers.get("Content-Type") || "").toLowerCase();
  const base = proxyBase(request.url);

  if (type.includes("text/html")) {
    const html = await upstream.text();
    outHeaders.set("Content-Type", "text/html; charset=utf-8");
    return new Response(rewriteHtml(html, finalUrl, base), { status: upstream.status, headers: outHeaders });
  }
  if (type.includes("text/css")) {
    const css = await upstream.text();
    return new Response(rewriteCss(css, finalUrl, base), { status: upstream.status, headers: outHeaders });
  }
  if (request.method === "GET" && upstream.ok && !outHeaders.has("set-cookie") &&
      /(image\/|font\/|text\/css|javascript|application\/wasm)/.test(type))
    outHeaders.set("Cache-Control", "public, max-age=86400");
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
