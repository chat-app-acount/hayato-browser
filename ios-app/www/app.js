"use strict";
/* Hayato Browser v2.8.2 — Web / Windows(Electron) / iPad(Capacitor・PWA) */
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const STORE_KEY="hayato-browser-v1";
const DEFAULT_PROXY="https://hayato-browser.yui-rugby-1128.workers.dev";
const ENGINES={
 bing:{name:"Bing",url:"https://www.bing.com/search?q=",embed:true},
 google:{name:"Google（Chrome）",url:"https://www.google.com/search?igu=1&q=",embed:true},
 duckduckgo:{name:"DuckDuckGo",url:"https://duckduckgo.com/?q=",embed:false},
 yahoo:{name:"Yahoo! JAPAN",url:"https://search.yahoo.co.jp/search?p=",embed:false}};
const BLOCKERS=["google.com","google.co.jp","github.com","facebook.com","instagram.com","twitter.com","x.com","chatgpt.com","claude.ai","gemini.google.com","amazon.co.jp","amazon.com","netflix.com","line.me","notion.so","docs.google.com","drive.google.com","mail.google.com","accounts.google.com","apple.com","microsoft.com","live.com","yahoo.co.jp","search.yahoo.co.jp","rakuten.co.jp","duckduckgo.com","youtube.com","monica.im","deepl.com","translate.google.com","weathernews.jp"];
/* プロキシ自体を弾くサイト（Web版では案内カード、デスクトップ/iPadアプリ版では直接開く） */
const HARD_BLOCKED=["chatgpt.com","claude.ai","gemini.google.com","netflix.com","accounts.google.com",
 "mail.google.com","drive.google.com","docs.google.com",
 "linkedin.com","paypal.com","auth.openai.com"];
/* 直接iframeで確実に表示できるサイトだけ直接表示。それ以外は全てプロキシ経由
   （大半のサイトはX-Frame-Options/CSPで直接表示が真っ白になるため） */
const DIRECT_OK=["wikipedia.org","wikimedia.org","example.com","example.org","example.net"];
function directOk(url){try{const h=new URL(url).hostname.replace(/^www\./,"");
 return DIRECT_OK.some(d=>h===d||h.endsWith("."+d));}catch{return false;}}
const isElectronUA=()=>/Electron/i.test(navigator.userAgent||"")||!!window.hayatoDesktop;
const capPlugin=()=>window.Capacitor?.Plugins?.HayatoWebView||null;
const isCapacitor=()=>!!(window.Capacitor?.isNativePlatform?.()&&capPlugin());
const isNative=()=>isElectronUA()||isCapacitor();
function hardBlocked(url){if(!url||isNative())return false;
 try{const h=new URL(url).hostname.replace(/^www\./,"");
  return HARD_BLOCKED.some(d=>h===d||h.endsWith("."+d));}catch{return false;}}
const SHORTCUTS=[["YouTube","https://www.youtube.com/","#e62117"],["Wikipedia","https://ja.wikipedia.org/","#5b6b85"],["GitHub","https://github.com/","#24292f"],["ChatGPT","https://chatgpt.com/","#10a37f"],["Claude","https://claude.ai/","#d97757"],["Monica","https://monica.im/","#6c5ce7"],["天気","https://weathernews.jp/","#0284c7"],["地図","https://www.openstreetmap.org/","#7bc47f"]];
function defaults(){return{
 settings:{themeMode:"dark",searchEngine:"google",panelSide:"right",panelOpen:innerWidth>900,
  proxyEnabled:true,proxyUrl:"",ctxOn:true,apiKey:"",apiEndpoint:"https://api.openai.com/v1",apiModel:"gpt-4o-mini"},
 tabs:[],activeTabId:null,panelTab:"chat",chat:[],
 bookmarks:SHORTCUTS.slice(0,3).map(([title,url])=>({id:uid(),title,url})),
 history:[],shortcuts:SHORTCUTS.map(([name,url,color])=>({id:uid(),name,url,color}))};}
let state=load();
function load(){
 try{const raw=localStorage.getItem(STORE_KEY);if(!raw)return defaults();
  const p=JSON.parse(raw),b=defaults();
  const st={...b,...p,settings:{...b.settings,...(p.settings||{})}};
  if(!st.settings.v3SearchMigrated){st.settings.searchEngine="google";st.settings.v3SearchMigrated=true;st.settings.v2SearchMigrated=true;}
  st.tabs=(st.tabs||[]).filter(t=>t&&t.url&&!String(t.url).startsWith("about:playground"));
  st.chat=(st.chat||[]).slice(-60);st.history=(st.history||[]).slice(0,200);
  if(!st.shortcuts?.length)st.shortcuts=b.shortcuts;
  return st;
 }catch{return defaults();}}
let saveT=null;
function flushSave(){clearTimeout(saveT);try{localStorage.setItem(STORE_KEY,JSON.stringify(state));}catch{}}
function save(){clearTimeout(saveT);saveT=setTimeout(flushSave,200);}
addEventListener("beforeunload",flushSave);
function toast(m){const t=$("#toast");t.textContent=m;t.classList.remove("hidden");clearTimeout(t._t);t._t=setTimeout(()=>t.classList.add("hidden"),2400);}
async function copyText(text,msg="コピーしました"){
 try{await navigator.clipboard.writeText(text);toast(msg);}
 catch{const ta=document.createElement("textarea");ta.value=text;document.body.appendChild(ta);ta.select();
  try{document.execCommand("copy");toast(msg);}catch{toast("コピーできませんでした");}ta.remove();}}
const engine=()=>ENGINES[state.settings.searchEngine]||ENGINES.google;
const searchUrl=q=>engine().url+encodeURIComponent(q);
function isSearch(q){q=String(q||"").trim();if(!q||/^(https?|about|data):/i.test(q))return false;
 if(/^localhost(:\d+)?(\/|$)/i.test(q))return false;
 return !(/^[^\s]+\.[a-z]{2,}([/?#].*)?$/i.test(q)&&!q.includes(" "));}
function normalizeInput(input){const q=String(input||"").trim();if(!q)return null;
 if(/^(https?|about|data):/i.test(q))return q;
 if(/^localhost(:\d+)?(\/|$)/i.test(q))return"http://"+q;
 if(/^[^\s]+\.[a-z]{2,}([/?#].*)?$/i.test(q)&&!q.includes(" "))return"https://"+q;
 return searchUrl(q);}
const hostOf=u=>{try{return new URL(u).hostname.replace(/^www\./,"");}catch{return u;}};
function titleOf(url){if(!url||url==="about:home")return"ホーム";const h=hostOf(url);
 try{const u=new URL(url);
  if(h.includes("bing.com")||h.includes("google."))return"検索: "+(u.searchParams.get("q")||"");
  if(h.includes("youtube"))return"YouTube";
  if(h.includes("wikipedia"))return decodeURIComponent(u.pathname.split("/").pop()||"Wikipedia").replace(/_/g," ");
 }catch{}return h;}
function youtubeVideoId(url){try{const u=new URL(url),h=u.hostname.replace(/^www\./,"");let id="";
 if(h==="youtu.be")id=u.pathname.split("/")[1]||"";
 else if(["youtube.com","m.youtube.com","music.youtube.com","youtube-nocookie.com"].includes(h)){
  if(u.pathname==="/watch")id=u.searchParams.get("v")||"";
  else{const m=u.pathname.match(/^\/(?:shorts|live|embed|v)\/([^/?#]+)/);if(m)id=m[1];}}
 return/^[A-Za-z0-9_-]{6,20}$/.test(id)?id:"";}catch{return"";}}
function youtubeEmbedUrl(url){const id=youtubeVideoId(url);if(!id)return"";
 let start="";try{const u=new URL(url),t=u.searchParams.get("t")||u.searchParams.get("start")||"";
  const m=String(t).match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  if(m&&(m[1]||m[2]||m[3])){const sec=(+m[1]||0)*3600+(+m[2]||0)*60+(+m[3]||0);
   if(sec>0)start="&start="+sec;}}catch{}
 return"https://www.youtube-nocookie.com/embed/"+id+"?autoplay=0&rel=0"+start;}
const isEmbeddable=url=>{const e=embedUrl(url);return e&&e!==url;};
/* YouTubeホーム/検索/チャンネルはWorkerの軽量フィードで表示する */
function youtubeBrowseUrl(url){try{const u=new URL(url),h=u.hostname.replace(/^www\./,"");
 if(!["youtube.com","m.youtube.com"].includes(h)||youtubeVideoId(url))return false;
 const p=u.pathname.replace(/\/+$/,"")||"/";
 return p==="/"||p==="/results"||/^\/feed\/(trending|explore|subscriptions|library|history)$/.test(p)
  ||/^\/(@[\w.-]+|channel\/[\w-]+|c\/[\w.-]+|user\/[\w.-]+)(\/(videos|streams|shorts|playlists|community))?$/.test(p);
 }catch{return false;}}
function embedUrl(url){const yt=youtubeEmbedUrl(url);if(yt)return yt;
 try{const u=new URL(url),h=u.hostname.replace(/^www\./,"");
 if(h==="google.com"&&u.pathname.startsWith("/maps")){
  const q=u.searchParams.get("q")||u.pathname.split("/place/")[1]||"Tokyo";
  return"https://maps.google.com/maps?q="+encodeURIComponent(decodeURIComponent(q))+"&output=embed";}
 }catch{}return url;}
const isElectron=isElectronUA;
function likelyBlocked(url){if(!url||url.startsWith("about:")||isNative())return false;
 try{const u=new URL(url),h=u.hostname.replace(/^www\./,"");
  if(h==="bing.com"&&u.pathname.startsWith("/search"))return false;
  if((h==="google.com"||h==="google.co.jp")&&u.pathname.startsWith("/search")&&u.searchParams.get("igu")==="1")return false;
  if(embedUrl(url)!==url)return false;
  return BLOCKERS.some(d=>h===d||h.endsWith("."+d));
 }catch{return false;}}
/* プロキシ（組み込み初期設定あり） */
function normalizeProxy(input){let v=String(input||"").trim();if(!v)return"";
 if(!/^https?:\/\//i.test(v))v="https://"+v;
 try{const u=new URL(v);if(!/^https?:$/.test(u.protocol))return"";
  if(!u.hostname.includes(".")&&u.hostname!=="localhost")return"";
  return(u.origin+u.pathname).replace(/\/+$/,"");}catch{return"";}}
const proxyBase=()=>state.settings.proxyEnabled===false?"":(normalizeProxy(state.settings.proxyUrl)||DEFAULT_PROXY);
const proxyUrlFor=url=>{const b=proxyBase();return b&&/^https?:/i.test(url||"")?b+"/?url="+encodeURIComponent(url):"";};
function shouldProxy(tab,url){if(isNative()||!proxyBase()||!/^https?:/i.test(url||""))return false;
 if(tab?.proxyOff)return false;if(tab?.forceProxy)return true;
 if(searchQueryOf(url)!==null||youtubeBrowseUrl(url)||isEmbeddable(url))return false;
 return !directOk(url);}
async function testProxy(raw){const base=normalizeProxy(raw)||DEFAULT_PROXY;
 const c=new AbortController(),t=setTimeout(()=>c.abort(),12000);
 try{const r=await fetch(base+"/health",{signal:c.signal}),tx=(await r.text()).trim();
  if(!r.ok||tx!=="ok")throw new Error(`応答が想定と違います (${r.status})`);return base;}
 finally{clearTimeout(t);}}
function openProxySetup(){$("#proxy-setup-url").value=state.settings.proxyUrl||"";
 $("#proxy-setup-status").textContent="組み込みプロキシでそのまま使えます。自分専用に変える場合だけ設定してください。";
 $("#proxy-overlay").classList.remove("hidden");}
async function saveProxyFrom(input,status){const raw=input.value.trim();
 status.textContent="接続テスト中…";
 try{const base=await testProxy(raw);
  state.settings.proxyUrl=raw?base:"";state.settings.proxyEnabled=true;save();syncSettings();
  status.textContent="接続できました ✓ 保存しました。サイトがこの中で開きます。";toast("🛰 プロキシを設定しました");
  const t=activeTab();if(t&&!t.url.startsWith("about:")){activeFrame().dataset.cur="";showTab(t);}
  return true;
 }catch(e){status.textContent="接続できませんでした："+(e.message||e);return false;}}
/* 外観・パネル */
function applySettings(){const s=state.settings;
 const dark=s.themeMode==="dark"||(s.themeMode==="auto"&&matchMedia("(prefers-color-scheme: dark)").matches);
 document.body.classList.toggle("light",!dark);
 document.body.classList.toggle("panel-left",s.panelSide==="left");
 $("#side-panel").classList.toggle("closed",!s.panelOpen);
 $("#panel-mode-badge").textContent=s.apiKey?"AI接続可":"ローカル処理";
 $("#chat-mode-note").textContent=s.apiKey?"AI接続中：自由に質問できます":"「ヘルプ」でできることを表示";
 $("#ai-run").classList.toggle("hidden",!s.apiKey);}
let panelReady=false;
function togglePanel(force){state.settings.panelOpen=force!==undefined?force:!state.settings.panelOpen;save();applySettings();
 if(state.settings.panelOpen&&!panelReady){panelReady=true;renderChat();fillUnits();setPanelTab(state.panelTab||"chat");}}
/* タブ・表示 */
const activeTab=()=>state.tabs.find(t=>t.id===state.activeTabId)||state.tabs[0];
window.addEventListener("message",e=>{const d=e.data;if(!d)return;const frame=activeFrame();
 if(e.source&&![...framePool.values()].some(f=>f.contentWindow===e.source))return;
 if(d.hayatoReader){toggleReader(true);return;}
 if(typeof d.hayatoNavigate==="string"){try{const u=new URL(d.hayatoNavigate);
   if(!/^https?:$/.test(u.protocol))return;
   const wasProxied=(frame.dataset.cur||"").startsWith(proxyBase()||"\0");
   const keepProxy=!isEmbeddable(u.href)&&!youtubeBrowseUrl(u.href)&&(wasProxied||!directOk(u.href));
   if(d.newTab){const nt=newTab(u.href);nt.forceProxy=keepProxy;nt.proxyOff=false;save();showTab(nt);}
   else{const t=activeTab();if(!t)return;t.forceProxy=keepProxy;t.proxyOff=false;navigate(t,u.href);}
  }catch(_){}return;}
 if(typeof d.hayatoNav!=="string")return;const t=activeTab();if(!t||t.viewMode!=="web")return;
 try{const u=new URL(d.hayatoNav);if(!/^https?:$/.test(u.protocol))return;
  const wasProxied=(frame.dataset.cur||"").startsWith(proxyBase()||"\0")||!!searchQueryOf(t.url);
  if(wasProxied&&!searchQueryOf(u.href)&&!isEmbeddable(u.href)&&!youtubeBrowseUrl(u.href)){t.forceProxy=true;t.proxyOff=false;}
  endLoad();hideFail();
  if(t.url!==u.href){t.url=u.href;
   if(t.history[t.hIndex]!==u.href){t.history=t.history.slice(0,t.hIndex+1);t.history.push(u.href);t.hIndex++;}
   $("#address-bar").value=u.href;save();renderTabs();updateStar();
   $("#back-btn").disabled=t.hIndex<=0;$("#forward-btn").disabled=t.hIndex>=t.history.length-1;}
  frameFor(t).dataset.cur=frameSrcFor(t,u.href).src;
 }catch(_){}});
function newTab(url="about:home",act=true){const t={id:uid(),url,history:[url],hIndex:0};
 state.tabs.push(t);if(act)state.activeTabId=t.id;save();renderTabs();if(act)showTab(t);return t;}
function closeTab(id){const i=state.tabs.findIndex(t=>t.id===id);if(i<0)return;
 const f=framePool.get(id);if(f){f.remove();framePool.delete(id);}
 state.tabs.splice(i,1);
 if(!state.tabs.length){newTab();return;}
 if(state.activeTabId===id)state.activeTabId=state.tabs[Math.min(i,state.tabs.length-1)].id;
 save();renderTabs();showTab(activeTab());}
function renderTabs(){const w=$("#tabs");w.innerHTML="";
 for(const t of state.tabs){const el=document.createElement("div");
  el.className="tab"+(t.id===state.activeTabId?" on":"");el.title=t.url;
  el.innerHTML=`<span class="tt">${esc(t.title||titleOf(t.url))}</span><button class="tx" aria-label="閉じる">✕</button>`;
  el.onclick=e=>{if(e.target.closest(".tx"))closeTab(t.id);
   else{state.activeTabId=t.id;save();renderTabs();showTab(t);}};
  el.onauxclick=e=>{if(e.button===1)closeTab(t.id);};
  w.appendChild(el);}}
function showTab(tab){if(!tab)return;hideSuggest();const url=tab.url;
 $("#address-bar").value=url==="about:home"?"":url;$("#address-bar").placeholder="URLを入力、または"+(ENGINES[state.settings.searchEngine]?.name||"")+"で検索 (Ctrl+L)";
 $("#back-btn").disabled=tab.hIndex<=0;$("#forward-btn").disabled=tab.hIndex>=tab.history.length-1;
 updateStar();
 const home=url==="about:home",reader=tab.viewMode==="reader"&&!home;
 $("#home-view").classList.toggle("hidden",!home);
 $("#reader-view").classList.toggle("hidden",!reader);
 $("#web-view").classList.toggle("hidden",home||reader);
 if(home||reader){if(isCapacitor())capPlugin().hide().catch(()=>{});}
 updateContextBar();
 if(home){endLoad();renderHome();return;}
 if(reader){endLoad();openReader(tab,url);return;}
 loadPage(tab,url);}
/* Google/Bing検索は結果リンクが中で開けないため、プロキシの検索ページで表示する */
function searchQueryOf(url){try{const u=new URL(url),h=u.hostname.replace(/^www\./,"");
 if(((h==="google.com"||h==="google.co.jp")||h==="bing.com")&&u.pathname.startsWith("/search"))
  return u.searchParams.get("q")||"";}catch{}return null;}
function frameSrcFor(tab,url){
 if(isNative()){const emb=embedUrl(url); // YouTube動画/地図は高速経路、それ以外は直接表示
  return{src:emb,blocked:false,useP:false,useSearch:false,useEmbed:emb!==url,useYt:false,native:true};}
 const blocked=likelyBlocked(url),q=searchQueryOf(url);
 const emb=embedUrl(url),useEmbed=emb!==url&&!tab.forceProxy;
 const useSearch=!useEmbed&&q!==null&&!!proxyBase()&&!tab.proxyOff;
 const useYt=!useEmbed&&!useSearch&&youtubeBrowseUrl(url)&&!!proxyBase()&&!tab.proxyOff;
 const useP=!useEmbed&&(useSearch||useYt||shouldProxy(tab,url));
 const src=useEmbed?emb:useSearch?proxyBase()+"/search?q="+encodeURIComponent(q)
  :useYt?proxyBase()+"/youtube?url="+encodeURIComponent(url)
  :useP?proxyUrlFor(url):emb;
 return{src,blocked,useP,useSearch,useEmbed,useYt};}
/* 読み込みプログレスバー（重いページでも反応を即返す） */
let loadTimer=null;
function startLoad(){const b=$("#load-bar");if(!b)return;
 b.classList.remove("done");b.classList.add("on");
 clearTimeout(loadTimer);loadTimer=setTimeout(endLoad,20000);}
function endLoad(){const b=$("#load-bar");if(!b||!b.classList.contains("on"))return;
 clearTimeout(loadTimer);b.classList.add("done");
 setTimeout(()=>b.classList.remove("on","done"),250);}
const pageView=()=>isElectronUA()?$("#page-webview"):$("#page-frame");
let failTimer=null;
function hideFail(){$("#fail-card")?.classList.add("hidden");clearTimeout(failTimer);}
function showFail(msg){endLoad();const c=$("#fail-card");if(!c)return;
 if(msg)$("#fail-desc").textContent=msg;
 c.classList.remove("hidden");
 hideAllFrames();$("#page-webview")?.classList.add("hidden");}
function showBlocked(tab,url,hard){hideFail();
 $("#blocked-card").classList.remove("hidden");
 hideAllFrames();$("#page-webview")?.classList.add("hidden");
 $("#proxy-bar").classList.add("hidden");endLoad();
 $("#blocked-title").textContent=hard?`${hostOf(url)} はWeb版では開けません`:"このサイトはそのまま表示できません";
 $("#blocked-desc").textContent=hard
  ?"このサイトはプロキシ経由のアクセスを弾いています。Windows版（本物のブラウザとして動作）ならそのまま開けます。外部で開くか、本文だけリーダーで読むこともできます。"
  :"プロキシ経由ならこの中で開けます。本文だけならリーダーでも読めます。";
 $("#blocked-desktop").classList.toggle("hidden",!hard);
 $("#blocked-dl-note")?.classList.toggle("hidden",!hard);
 $("#blocked-proxy").textContent=hard?"🛰 それでもプロキシで試す":"🛰 プロキシで開く";}
/* タブごとにiframeを保持（最大3枚）。タブ切替で再読み込みしない */
const framePool=new Map();
function frameFor(tab){
 let f=framePool.get(tab.id);
 if(!f){f=document.createElement("iframe");f.className="page-frame";f.title="Webページ";
  f.setAttribute("allow","autoplay; encrypted-media; picture-in-picture; fullscreen");
  f.setAttribute("sandbox","allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads allow-presentation");
  f.setAttribute("referrerpolicy","no-referrer-when-downgrade");f.allowFullscreen=true;
  f.dataset.cur="";f.dataset.tabId=tab.id;
  f.addEventListener("load",()=>{f.dataset.loaded="1";
   if(activeTab()?.id===tab.id){endLoad();clearTimeout(failTimer);}});
  $("#web-view").appendChild(f);framePool.set(tab.id,f);
  if(framePool.size>3){for(const [id,of] of framePool){
   if(id!==tab.id&&id!==state.activeTabId){of.remove();framePool.delete(id);break;}}}}
 return f;}
function activeFrame(){const t=activeTab();
 return (!isNative()&&t&&framePool.get(t.id))||$("#page-frame");}
function hideAllFrames(){for(const f of framePool.values())f.classList.add("hidden");
 $("#page-frame")?.classList.add("hidden");}
function loadPage(tab,url){hideFail();
 const{src,blocked,useP,useSearch,useEmbed,useYt}=frameSrcFor(tab,url);
 if(!isNative()&&hardBlocked(url)&&!tab.tryHard){hideAllFrames();showBlocked(tab,url,true);return;}
 if(blocked&&!useP&&!useEmbed&&!isNative()){hideAllFrames();showBlocked(tab,url,false);return;}
 $("#blocked-card").classList.add("hidden");
 $("#proxy-bar").classList.toggle("hidden",!useP);
 $("#proxy-bar-label").textContent=useYt?"▶ YouTube — 動画を押すとこの中で再生":useSearch?"🔎 検索結果 — サイトを押すとこの中で開きます":"🛰 プロキシ表示中";
 if(isCapacitor()){
  hideAllFrames();$("#page-webview")?.classList.add("hidden");
  const r=$("#content").getBoundingClientRect();
  startLoad();
  capPlugin().show({url:src,x:r.x,y:r.y,width:r.width,height:r.height}).catch(()=>showFail());
  tab._nativeSrc=src;return;}
 if(isElectronUA()){const view=$("#page-webview");hideAllFrames();
  view.classList.remove("hidden");
  if(view.dataset.cur!==src){view.dataset.cur=src;startLoad();
   view.setAttribute("src",src);try{view.src=src;}catch{}}
  return;}
 const view=frameFor(tab);
 for(const [id,f] of framePool)f.classList.toggle("hidden",id!==tab.id);
 $("#page-frame")?.classList.add("hidden");$("#page-webview")?.classList.add("hidden");
 if(view.dataset.cur!==src){view.dataset.cur=src;view.dataset.loaded="";startLoad();
  view.src=src;
  clearTimeout(failTimer);
  const started=Date.now();
  const check=()=>{if(activeTab()!==tab||tab.viewMode!=="web")return;
   if(view.dataset.loaded)return;
   const waited=Date.now()-started;
   if(!useP&&proxyBase()&&waited>=9000&&!tab._autoProxied){
    tab._autoProxied=true;tab.forceProxy=true;tab.proxyOff=false;
    toast("🛰 表示できないためプロキシ経由に切り替えました");
    view.dataset.cur="";loadPage(tab,url);return;}
   if(waited>=22000){showFail("読み込みに時間がかかっています。サイト側の制限かもしれません。");return;}
   failTimer=setTimeout(check,3000);};
  failTimer=setTimeout(check,9000);}}
function navigate(tab,url,push=true){if(!tab||!url)return;
 hideSuggest();hideFail();if(tab.url!==url){tab.tryHard=false;tab._autoProxied=false;}
 tab.viewMode="web";
 if(isEmbeddable(url)||youtubeBrowseUrl(url))tab.forceProxy=false; // YouTube等は高速経路を優先
 if(push&&tab.url!==url){tab.history=tab.history.slice(0,tab.hIndex+1);tab.history.push(url);tab.hIndex++;}
 tab.url=url;state.activeTabId=tab.id;
 if(/^https?:/i.test(url)){state.history=[{url,title:titleOf(url),ts:Date.now()},
  ...state.history.filter(h=>h.url!==url)].slice(0,200);}
 save();renderTabs();showTab(tab);}
function syncNav(url,title){const t=activeTab();setTimeout(updateContextBar,0);if(!t||!/^https?:/i.test(url||""))return;
 if(title)t.title=title;
 if(t.url!==url){
  if(t.history[t.hIndex-1]===url)t.hIndex--;
  else if(t.history[t.hIndex+1]===url)t.hIndex++;
  else{t.history=t.history.slice(0,t.hIndex+1);t.history.push(url);t.hIndex++;}
  t.url=url;state.history=[{url,title:title||titleOf(url),ts:Date.now()},
   ...state.history.filter(h=>h.url!==url)].slice(0,200);}
 $("#address-bar").value=url;save();renderTabs();updateStar();
 $("#back-btn").disabled=t.hIndex<=0;$("#forward-btn").disabled=t.hIndex>=t.history.length-1;}
const goBack=()=>{const t=activeTab();if(!t)return;
 if(isElectronUA()&&t.viewMode==="web"){const v=$("#page-webview");
  try{if(v.canGoBack&&v.canGoBack()){v.goBack();return;}}catch{}}
 if(isCapacitor()&&t.viewMode==="web"){capPlugin().goBack().catch(()=>{});return;}
 if(t.hIndex>0){t.hIndex--;t.url=t.history[t.hIndex];t.viewMode="web";save();renderTabs();showTab(t);}};
const goForward=()=>{const t=activeTab();if(!t)return;
 if(isElectronUA()&&t.viewMode==="web"){const v=$("#page-webview");
  try{if(v.canGoForward&&v.canGoForward()){v.goForward();return;}}catch{}}
 if(isCapacitor()&&t.viewMode==="web"){capPlugin().goForward().catch(()=>{});return;}
 if(t.hIndex<t.history.length-1){t.hIndex++;t.url=t.history[t.hIndex];t.viewMode="web";save();renderTabs();showTab(t);}};
function reloadPage(){const t=activeTab();if(!t)return;hideFail();
 if(isElectronUA()&&t.viewMode==="web"){try{$("#page-webview").reload();startLoad();return;}catch{}}
 if(isCapacitor()&&t.viewMode==="web"){capPlugin().reload().catch(()=>{});startLoad();return;}
 activeFrame().dataset.cur="";showTab(t);}
const openExternal=url=>{if(!url||!/^https?:/i.test(url))return;
 if(window.hayatoDesktop?.openExternal)window.hayatoDesktop.openExternal(url);
 else window.open(url,"_blank","noopener");};
const goHome=()=>navigate(activeTab(),"about:home");
function openSearch(q,newTabFlag){q=String(q||"").trim();if(!q)return;
 if(!engine().embed){toast(engine().name+"は外部で開きます");window.open(searchUrl(q),"_blank","noopener");return;}
 if(newTabFlag)newTab(searchUrl(q));else navigate(activeTab(),searchUrl(q));}
function handleInput(input,opts={}){const q=String(input||"").trim();if(!q)return;
 if(opts.external){const u=normalizeInput(q);if(u)window.open(u,"_blank","noopener");return;}
 if(isSearch(q)){openSearch(q,opts.newTab);return;}
 const u=normalizeInput(q);if(!u)return;
 if(opts.newTab)newTab(u);else navigate(activeTab(),u);}
/* ホーム */
function renderHome(){const g=$("#shortcut-grid");g.innerHTML="";
 for(const s of state.shortcuts){const b=document.createElement("button");b.className="sc";
  b.innerHTML=`<span class="ic" style="background:${esc(s.color||"#5b6b85")}">${esc((s.name||"?")[0])}</span>${esc(s.name)}`;
  b.onclick=()=>navigate(activeTab(),s.url);g.appendChild(b);}
 const ul=$("#home-history");ul.innerHTML="";
 for(const h of state.history.slice(0,8)){const li=document.createElement("li");
  li.innerHTML=`${esc(h.title||h.url)} <small>${esc(hostOf(h.url))}</small>`;
  li.onclick=()=>navigate(activeTab(),h.url);ul.appendChild(li);}
 if(!state.history.length)ul.innerHTML="<li><small>まだ履歴がありません</small></li>";
 loadHomeNews();}
function tickClock(){const d=new Date();
 $("#clock-time").textContent=d.toLocaleTimeString("ja-JP",{hour:"2-digit",minute:"2-digit"});
 $("#clock-date").textContent=d.toLocaleDateString("ja-JP",{month:"long",day:"numeric",weekday:"long"});}
/* ブックマーク・履歴 */
const isBookmarked=url=>state.bookmarks.some(b=>b.url===url);
function updateStar(){const t=activeTab();$("#bookmark-toggle").textContent=t&&isBookmarked(t.url)?"★":"☆";}
function addBookmark(title,url){if(!url||url.startsWith("about:"))return;
 if(isBookmarked(url)){toast("すでにブックマーク済みです");return;}
 state.bookmarks.unshift({id:uid(),title:title||titleOf(url),url});save();renderBookmarkBar();updateStar();toast("ブックマークに追加しました ★");}
function renderBookmarkBar(){const w=$("#bookmark-bar");w.innerHTML="";
 for(const b of state.bookmarks.slice(0,20)){const c=document.createElement("button");
  c.className="bmchip";c.textContent=b.title;c.title=b.url;
  c.onclick=()=>navigate(activeTab(),b.url);w.appendChild(c);}}
let drawerMode="bookmarks";
function openDrawer(mode){drawerMode=mode;$("#drawer").classList.remove("hidden");
 $("#drawer-title").textContent=mode==="history"?"履歴":"ブックマーク";
 $("#drawer-search").value="";renderDrawer();}
function renderDrawer(){const q=$("#drawer-search").value.trim().toLowerCase();
 const list=$("#drawer-list"),act=$("#drawer-actions");list.innerHTML="";act.innerHTML="";
 const items=(drawerMode==="history"?state.history:state.bookmarks)
  .filter(x=>!q||(x.title+" "+x.url).toLowerCase().includes(q)).slice(0,100);
 if(drawerMode==="history"&&state.history.length){
  const b=document.createElement("button");b.className="tb danger";b.textContent="履歴をすべて消す";
  b.onclick=()=>{state.history=[];save();renderDrawer();renderHome();};act.appendChild(b);}
 if(!items.length){list.innerHTML="<p class='hint'>まだありません</p>";return;}
 for(const x of items){const el=document.createElement("div");el.className="ditem";
  el.innerHTML=`<span class="dt"><b>${esc(x.title||x.url)}</b><small>${esc(x.url)}</small></span><button class="ib sm" aria-label="削除">✕</button>`;
  el.onclick=e=>{if(e.target.closest("button")){
    if(drawerMode==="history")state.history=state.history.filter(h=>h.url!==x.url);
    else{state.bookmarks=state.bookmarks.filter(b=>b.id!==x.id);renderBookmarkBar();updateStar();}
    save();renderDrawer();
   }else{navigate(activeTab(),x.url);$("#drawer").classList.add("hidden");}};
  list.appendChild(el);}}
/* リーダー */
const readerCache=new Map();
/* %E3%83%88…形式（URLエンコード済み日本語）を復号する。途中から切れた列でも壊れない */
function pctDecode(s){return String(s||"").replace(/(?:%[0-9A-Fa-f]{2})+/g,m=>{
 try{return decodeURIComponent(m);}catch{
  const bytes=Uint8Array.from(m.match(/%[0-9A-Fa-f]{2}/g).map(h=>parseInt(h.slice(1),16)));
  return new TextDecoder("utf-8").decode(bytes).replace(/�+/g,"");}});}
/* Markdownリンク/画像を括弧の入れ子・タイトル付きでも正確に除去（URL残留防止） */
function stripMdLinks(md){const src=String(md||"");let out="",i=0;
 while(i<src.length){const isImg=src.startsWith("![",i);
  if(isImg||src[i]==="["){const start=i+(isImg?2:1);let depth=1,j=start;
   while(j<src.length&&depth>0){if(src[j]==="[")depth++;else if(src[j]==="]")depth--;j++;}
   if(depth===0){const label=src.slice(start,j-1);let k=j;
    while(k<src.length&&(src[k]===" "||src[k]==="\t"))k++;
    if(src[k]==="("){let pd=1;k++;
     while(k<src.length&&pd>0){if(src[k]==="(")pd++;else if(src[k]===")")pd--;k++;}
     if(pd===0){out+=isImg?" ":label;i=k;continue;}}
    else if(src[k]==="["){let rd=1;k++;
     while(k<src.length&&rd>0){if(src[k]==="[")rd++;else if(src[k]==="]")rd--;k++;}
     if(rd===0){out+=isImg?" ":label;i=k;continue;}}}}
  out+=src[i];i++;}
 return out;}
/* Markdown本文→読めるプレーン文。リンクURL（%XXだらけ）を落としてから復号し、
   それでも%XXが残る行は丸ごと除外する */
function cleanReaderText(md){
 let t=stripMdLinks(String(md||""));
 t=t.replace(/\[\^[^\]]*\]/g,"").replace(/\[\s*\d+\s*\]/g,"")
    .replace(/https?:\/\/\S+/g," ")
    .replace(/<[^>]+>/g," ")
    .replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g,m=>({"&amp;":"&","&lt;":"<","&gt;":">","&quot;":'"',"&#39;":"'","&nbsp;":" "}[m]))
    .replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(+n));
 for(let i=0;i<3;i++){const n=pctDecode(t);if(n===t)break;t=n;} t=t.replace(/\\n/g," ");
 const lines=t.split("\n").map(l=>l.replace(/^\s{0,3}#{1,6}\s*/,"").replace(/^\s*[-*+>]\s+/,"")
   .replace(/[*_`~]/g,"").replace(/^=+\s*/,"").replace(/\s*=+$/,"").replace(/\s+/g," ").trim())
  .filter(l=>{if(l.length<2||/^[|\-=:・\s]+$/.test(l))return false;
   if(/^\||\[\s*編集\s*\]|^出典[:：]|については「[^」]*」をご覧ください|^この項目では|\|\s*(image|caption)\d+\s*=/.test(l))return false;
   const pct=(l.match(/%[0-9A-Fa-f]{2}/g)||[]).length;
   if(pct>=2||pct*3/l.length>0.01)return false;
   const read=(l.match(/[ぁ-んァ-ヶ一-龠A-Za-z0-9]/g)||[]).length;
   return read/l.length>0.3;});
 return lines.join("\n").trim();}
/* 復号後も読めない文字列ならfalse（呼び出し側でタイトル文脈へフォールバック） */
function isReadableText(t){const s=String(t||"");if(s.length<30)return false;
 const pct=(s.match(/%[0-9A-Fa-f]{2}/g)||[]).length;
 if(pct*3/s.length>0.02)return false;
 const read=(s.match(/[ぁ-んァ-ヶ一-龠A-Za-z0-9]/g)||[]).length;
 return read/s.length>0.25;}
function parseReader(raw,url){let title=titleOf(url),body=String(raw||"");
 const m=body.match(/^Title:\s*(.+)$/m);if(m)title=pctDecode(m[1].trim());
 const i=body.indexOf("Markdown Content:");
 body=i>=0?body.slice(i+17):body.replace(/^(Title|URL Source|Published Time):.*$/gm,"");
 return{title,text:cleanReaderText(body),raw:body.trim()};}
function mdSafe(md){const out=[];let list=false,code=false;
 const inl=t=>esc(t)
  .replace(/!\[([^\]]*)\]\((https?:[^)\s]+)\)/g,'<img alt="$1" src="$2" loading="lazy">')
  .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g,'<a href="$2" data-rl="$2">$1</a>')
  .replace(/\*\*([^*]+)\*\*/g,"<strong>$1</strong>").replace(/`([^`]+)`/g,"<code>$1</code>");
 for(const raw of String(md||"").split("\n")){const line=raw.trimEnd();
  if(/^```/.test(line)){out.push(code?"</code></pre>":"<pre><code>");code=!code;continue;}
  if(code){out.push(esc(line));continue;}
  if(!line.trim()){if(list){out.push("</ul>");list=false;}continue;}
  const h=line.match(/^(#{1,4})\s+(.*)$/);
  if(h){if(list){out.push("</ul>");list=false;}const lv=Math.min(h[1].length+1,5);out.push(`<h${lv}>${inl(h[2])}</h${lv}>`);continue;}
  if(/^[-*]\s+/.test(line)){if(!list){out.push("<ul>");list=true;}out.push(`<li>${inl(line.replace(/^[-*]\s+/,""))}</li>`);continue;}
  if(list){out.push("</ul>");list=false;}
  out.push(`<p>${inl(line.replace(/^>\s?/,""))}</p>`);}
 if(list)out.push("</ul>");if(code)out.push("</code></pre>");
 return out.join("\n");}
async function fetchReader(url){if(readerCache.has(url))return readerCache.get(url);
 let err=null;
 const put=e=>{if(readerCache.size>20)readerCache.clear();readerCache.set(url,e);return e;};
 /* 1) Worker /reader（サーバー側で整形済みプレーンテキスト。%XX混入なし） */
 try{const base=(proxyBase()||DEFAULT_PROXY).replace(/\/$/,"");
  const c=new AbortController(),t=setTimeout(()=>c.abort(),25000);
  const r=await fetch(base+"/reader?url="+encodeURIComponent(url),{signal:c.signal});
  clearTimeout(t);
  if(r.ok){const d=await r.json();
   const text=cleanReaderText(d.text||"");
   if(isReadableText(text))return put({title:pctDecode(d.title||titleOf(url)),text,
    html:text.split("\n").filter(Boolean).map(l=>"<p>"+esc(l)+"</p>").join("")});}
 }catch(e){err=e;}
 /* 2) r.jina.ai 直接（フォールバック） */
 for(let a=0;a<2;a++){try{
   const c=new AbortController(),t=setTimeout(()=>c.abort(),25000);
   const r=await fetch("https://r.jina.ai/"+url,{signal:c.signal,headers:{Accept:"text/plain"}});
   clearTimeout(t);if(!r.ok)throw new Error("HTTP "+r.status);
   const raw=await r.text();if(!raw||raw.trim().length<20)throw new Error("本文を取得できませんでした");
   const p=parseReader(raw,url);
   if(!isReadableText(p.text))throw new Error("本文を読み取れませんでした");
   return put({title:p.title,text:p.text,html:mdSafe(p.raw)});
  }catch(e){err=e;if(a===0)await new Promise(r=>setTimeout(r,700));}}
 throw err||new Error("取得に失敗しました");}
async function openReader(tab,url){const art=$("#reader-article");$("#reader-url").textContent=url;
 const show=e=>{art.innerHTML=`<h1>${esc(e.title)}</h1>`+e.html;
  $$("a[data-rl]",art).forEach(a=>a.onclick=ev=>{ev.preventDefault();navigate(activeTab(),a.dataset.rl);});};
 const cached=readerCache.get(url);if(cached){show(cached);return cached;}
 art.innerHTML=`<p>📖 本文を取得しています…（${esc(hostOf(url))}）</p>`;
 try{const e=await fetchReader(url);
  if(activeTab()===tab&&tab.url===url&&tab.viewMode==="reader")show(e);return e;
 }catch(e){if(activeTab()===tab&&tab.viewMode==="reader"){
   art.innerHTML=`<h2>本文を取得できませんでした</h2><p>${esc(e.message||"不明")}</p>
    <button class="pri" id="reader-err-ext">外部で開く ↗</button>
    <button class="tb" id="reader-err-retry">もう一度試す</button>`;
   $("#reader-err-ext").onclick=()=>openExternal(url);
   $("#reader-err-retry").onclick=()=>{readerCache.delete(url);openReader(tab,url);};}
  return null;}}
function toggleReader(force){const t=activeTab();
 if(!t||t.url.startsWith("about:")){toast("リーダーで読めるページを開いてください");return;}
 t.viewMode=(force!==undefined?force:t.viewMode!=="reader")?"reader":"web";save();showTab(t);}
async function summarizePage(){const t=activeTab();
 if(!t||t.url.startsWith("about:")){toast("要約できるページを開いてください");return null;}
 setPanelTab("tools");togglePanel(true);setResult("📖 本文を取得して要約しています…");
 try{const e=await fetchReader(t.url);
  $("#assist-input").value=e.text.slice(0,20000);updateCount();toolSummarize();return e;
 }catch(e){setResult("本文を取得できませんでした（"+e.message+"）。本文をコピーして貼り付けると要約できます。","エラー");return null;}}
/* ツール（ローカル処理） */
function setResult(text,label="ローカル処理"){$("#assist-result").textContent=text;$("#result-label").textContent=label;}
const assistInput=()=>$("#assist-input").value.trim();
function updateCount(){$("#assist-count").textContent=$("#assist-input").value.length+"文字";}
function needInput(){if(assistInput())return false;
 setResult("まず上の欄に問題・文章・式を入れてください。\n例）3x+5=20");$("#assist-input").focus();return true;}
const fmtNum=n=>{if(!isFinite(n))return String(n);const r=Math.round(n*1e10)/1e10;
 return Number.isInteger(r)?r.toLocaleString("ja-JP"):String(r);};
function evalExpression(src){let e=src.replace(/[×✕]/g,"*").replace(/÷/g,"/").replace(/[−ー]/g,"-")
 .replace(/,/g,"").replace(/π/g,"pi").replace(/\^/g,"**").replace(/√\s*\(/g,"sqrt(")
 .replace(/(\d+(?:\.\d+)?)%/g,"($1/100)");
 if(!/^[0-9+\-*/().\s*a-zA-Z]+$/.test(e))throw new Error("式として読めませんでした");
 const ok={sqrt:Math.sqrt,abs:Math.abs,sin:Math.sin,cos:Math.cos,tan:Math.tan,log:Math.log10,ln:Math.log,pi:Math.PI,e:Math.E,floor:Math.floor,ceil:Math.ceil,round:Math.round};
 for(const id of e.match(/[a-zA-Z]+/g)||[])if(!(id in ok))throw new Error(`「${id}」は使えません`);
 const v=new Function(...Object.keys(ok),`"use strict";return (${e});`)(...Object.values(ok));
 if(typeof v!=="number"||Number.isNaN(v))throw new Error("数値になりませんでした");return v;}
function parseSide(side){let s=side.replace(/\s+/g,"").replace(/[×✕]/g,"*").replace(/−/g,"-");
 if(!s)return{q:0,a:0,b:0};s=s.replace(/-/g,"+-");if(s[0]==="+")s=s.slice(1);
 let q=0,a=0,b=0;
 for(const term of s.split("+")){if(!term)continue;
  if(/x\^2|x²/.test(term)){const c=term.replace(/\*?x(\^2|²)/,"");q+=c===""?1:c==="-"?-1:evalExpression(c);}
  else if(term.includes("x")){const c=term.replace(/\*?x/,"");a+=c===""?1:c==="-"?-1:evalExpression(c);}
  else b+=evalExpression(term);}
 return{q,a,b};}
function solveEquation(src,explain){const parts=src.replace(/＝/g,"=").replace(/X/g,"x").split("=");
 if(parts.length!==2)return null;
 const L=parseSide(parts[0]),R=parseSide(parts[1]),q=L.q-R.q,a=L.a-R.a,b=L.b-R.b,lines=[];
 if(explain)lines.push(`方程式: ${src.trim()}`,"両辺を整理して左辺−右辺=0の形にします。");
 if(Math.abs(q)>1e-12){const d=a*a-4*q*b;
  if(explain)lines.push(`${fmtNum(q)}x²+${fmtNum(a)}x+${fmtNum(b)}=0`,`判別式 D=${fmtNum(d)}`);
  if(d<0)return[...lines,"判別式が負なので実数解はありません。"].join("\n");
  const r1=(-a+Math.sqrt(d))/(2*q),r2=(-a-Math.sqrt(d))/(2*q);
  return[...lines,Math.abs(r1-r2)<1e-12?`答え: x=${fmtNum(r1)}（重解）`:`答え: x=${fmtNum(r1)}, x=${fmtNum(r2)}`].join("\n");}
 if(Math.abs(a)<1e-12)return Math.abs(b)<1e-12?"恒等式です。":"解はありません。";
 const x=-b/a;
 if(explain)lines.push(`${fmtNum(a)}x+${fmtNum(b)}=0`,`${fmtNum(a)}x=${fmtNum(-b)}`,`x=${fmtNum(-b)}÷${fmtNum(a)}`);
 return[...lines,`答え: x=${fmtNum(x)}`].join("\n");}
function toolSolve(explain=false){if(needInput())return;
 const src=assistInput().replace(/^(答え|計算|解いて)[:：]?\s*/,"");
 try{if(src.includes("=")||src.includes("＝")){const r=solveEquation(src,explain);if(r){setResult(r);return;}}
  const v=evalExpression(src);
  setResult(explain?`式: ${src}\n括弧→べき乗→掛け算・割り算→足し算・引き算の順で計算します。\n答え: ${fmtNum(v)}`:`${src} = ${fmtNum(v)}`);
 }catch(e){setResult(`ローカルでは解けませんでした（${e.message}）。\n下のAI連携から外部AIへ渡すか、設定でAPIキーを入れると自動生成できます。`);}}
const splitSentences=t=>pctDecode(String(t||"")).replace(/\n+/g," ")
 .replace(/(\d)\.(\d)/g,"$1\u0001$2") /* 小数点で文を割らない */
 .match(/[^。．.!?！？]+[。．.!?！？]?/g)?.map(s=>s.replace(/\u0001/g,".").trim())
 .filter(s=>{if(s.length<=3||s.length>500||/https?:\/\//.test(s))return false;const pct=(s.match(/%[0-9A-Fa-f]{2}/g)||[]).length;if(pct>=1)return false;const read=(s.match(/[ぁ-んァ-ヶ一-龠A-Za-z0-9]/g)||[]).length;return read/s.length>0.35;})||[];
function toolSummarize(){if(needInput())return;const sents=splitSentences(assistInput());
 if(sents.length<=2){setResult("要約するには文章が短すぎます。\n\n"+assistInput());return;}
 const freq=new Map(),grams=s=>{const g=[],c=s.replace(/[\s、。．.!?！？「」『』（）]/g,"");
  for(let i=0;i<c.length-1;i++)g.push(c.slice(i,i+2));return g;};
 sents.forEach(s=>grams(s).forEach(g=>freq.set(g,(freq.get(g)||0)+1)));
 const scored=sents.map((s,i)=>{const g=grams(s);
  let sc=g.reduce((n,x)=>n+(freq.get(x)||0),0)/Math.max(g.length,1);
  if(i===0)sc*=1.4;if(i===sents.length-1)sc*=1.2;if(/つまり|結論|重要|まとめ/.test(s))sc*=1.5;
  return{s,i,sc};});
 const k=Math.max(1,Math.min(5,Math.round(sents.length/4)));
 const picked=[...scored].sort((a,b)=>b.sc-a.sc).slice(0,k).sort((a,b)=>a.i-b.i);
 setResult(`（${sents.length}文→${k}文を抽出）\n\n`+picked.map(p=>"・"+p.s).join("\n")+"\n\n※抽出型のローカル要約です。");}
function toolPolish(){if(needInput())return;const before=assistInput();let t=before
 .replace(/[ \t]+/g," ").replace(/\n{3,}/g,"\n\n")
 .replace(/([ぁ-んァ-ヶ一-龠])\s+([ぁ-んァ-ヶ一-龠])/g,"$1$2")
 .replace(/、、+/g,"、").replace(/。。+/g,"。")
 .replace(/([。！？])([^\s」』）\n])/g,"$1\n$2");
 let out=t.split("\n").map(s=>s.trim()).filter(Boolean).join("\n");
 if(out&&!/[。！？」』]$/.test(out))out+="。";
 setResult(out+`\n\n※ルールベース整形（${before.length}字→${out.length}字）`);}
function toolContinue(){if(needInput())return;const text=assistInput();
 const last=splitSentences(text).pop()||text.slice(-40);
 const mail=/様|御中|お世話になって|よろしくお願い/.test(text);
 const rep=/について|考察|結果|調査|実験/.test(text);
 const sc=mail?"・補足「なお、〜につきましては、〜」\n・「ご確認のほど、よろしくお願いいたします。」\n・締めと署名"
  :rep?"1. 結果「以上の結果から、〜が分かった。」\n2. 考察「この理由として、〜が考えられる。」\n3. 課題「一方で、〜も残る。」\n4. 結論「結論として、〜が重要である。」"
  :"1. 具体例「たとえば、〜。」\n2. 理由「なぜなら、〜だからだ。」\n3. 反対意見「もちろん、〜という見方もある。」\n4. まとめ「このように、〜だと考える。」";
 setResult(`直前の文:「${last}」\n\n${sc}\n\n※構成テンプレートです。自然な続きはAI連携で。`);}
function toolTranslate(){if(needInput())return;const text=assistInput(),ja=/[ぁ-んァ-ヶ一-龠]/.test(text);
 setResult(`翻訳は外部翻訳へ渡します（${ja?"日本語→英語":"外国語→日本語"}）。`);
 const row=document.createElement("div");row.className="calc wrap";
 [["DeepLで翻訳 ↗",`https://www.deepl.com/translator#${ja?"ja/en":"en/ja"}/${encodeURIComponent(text.slice(0,1500))}`],
  ["Google翻訳 ↗",`https://translate.google.com/?sl=auto&tl=${ja?"en":"ja"}&text=${encodeURIComponent(text.slice(0,1500))}&op=translate`]]
 .forEach(([label,url])=>{const b=document.createElement("button");b.className="pri sm";b.textContent=label;
  b.onclick=()=>window.open(url,"_blank","noopener");row.appendChild(b);});
 $("#assist-result").appendChild(row);}
function toolIdea(){if(needInput())return;const th=assistInput().replace(/[。．]$/,"");
 setResult(`「${th}」のアイデア\n\n■5W1H\n・誰のため？・いつ？・どこで？・なぜ？・どうやって？\n\n■掛け算\n・×ゲーム要素\n・×自動化\n・×誰かと一緒に\n・×1日1分だけ\n\n■逆転\n・あえて不便にしたら？\n・有料/無料を逆にしたら？\n・弱点を強みに変えたら？`);}
function toolCount(){if(needInput())return;const t=assistInput(),ns=t.replace(/\s/g,"");
 const kanji=(t.match(/[一-龠]/g)||[]).length;
 setResult(`文字数: ${t.length.toLocaleString()}字（空白除く ${ns.length.toLocaleString()}字）\n文: ${splitSentences(t).length}文\n漢字率: ${ns.length?Math.round(kanji/ns.length*100):0}%\n読了時間: 約${Math.max(1,Math.round(ns.length/500))}分\n原稿用紙: 約${(ns.length/400).toFixed(1)}枚`);}
const UNITS={"長さ":{mm:.001,cm:.01,m:1,km:1000,inch:.0254,"フィート":.3048,"マイル":1609.344},
 "重さ":{g:.001,kg:1,t:1000,"ポンド":.453592},"容量":{mL:.001,L:1,"合":.18039,"升":1.8039},
 "データ":{B:1,KB:1024,MB:1024**2,GB:1024**3,TB:1024**4},
 "時間":{"秒":1,"分":60,"時間":3600,"日":86400},"温度":{"℃":"C","℉":"F",K:"K"}};
function fillUnits(){const o=Object.entries(UNITS).flatMap(([c,u])=>
 Object.keys(u).map(x=>`<option value="${c}:${x}">${c}・${x}</option>`)).join("");
 $("#unit-from").innerHTML=o;$("#unit-to").innerHTML=o;
 $("#unit-from").value="長さ:km";$("#unit-to").value="長さ:m";}
function convertUnit(){const v=parseFloat($("#unit-value").value);
 if(isNaN(v)){setResult("数値を入れてください。");return;}
 const[cf,uf]=$("#unit-from").value.split(":"),[ct,ut]=$("#unit-to").value.split(":");
 if(cf!==ct){setResult("同じ種類同士で変換してください。");return;}
 let r;
 if(cf==="温度"){const c=uf==="℃"?v:uf==="℉"?(v-32)*5/9:v-273.15;
  r=ut==="℃"?c:ut==="℉"?c*9/5+32:c+273.15;}
 else r=v*UNITS[cf][uf]/UNITS[ct][ut];
 setResult(`${fmtNum(v)} ${uf} = ${fmtNum(r)} ${ut}`);}
const PROMPTS={solve:"次の問題を解いてください。答えと短い理由を示してください：\n",
 explain:"次の問題の解き方を、順を追って説明してください：\n",continue:"次の文章の自然な続きを書いてください：\n",
 polish:"次の文章を読みやすく整えてください。整えた文章だけを出力してください：\n",
 summarize:"次を簡潔に要約してください：\n",translate:"次を翻訳してください：\n",
 idea:"次についてアイデアを10個出してください：\n"};
const buildPrompt=a=>(PROMPTS[a]||PROMPTS.solve)+assistInput();
async function callAi(messages){const s=state.settings,c=new AbortController();
 const t=setTimeout(()=>c.abort(),90000);
 try{const r=await fetch(s.apiEndpoint.replace(/\/$/,"")+"/chat/completions",{method:"POST",signal:c.signal,
   headers:{"Content-Type":"application/json",Authorization:"Bearer "+s.apiKey},
   body:JSON.stringify({model:s.apiModel||"gpt-4o-mini",messages})});
  if(!r.ok)throw new Error(`APIエラー (${r.status})`);
  const d=await r.json(),tx=d.choices?.[0]?.message?.content;
  if(!tx)throw new Error("応答の形式が想定と違います");return tx;
 }finally{clearTimeout(t);}}
async function runAi(){if(needInput())return;setResult("AIが生成しています…","AI");
 try{setResult(await callAi([{role:"user",content:buildPrompt($("#prompt-action").value)}]),"AI");}
 catch(e){setResult("AI実行に失敗しました："+e.message,"エラー");}}

/* ニュース（Worker /news: Yahoo!ニュース＋BingニュースRSS） */
let newsCache=null,newsAt=0;
async function fetchNews(force=false){
 if(!force&&newsCache&&Date.now()-newsAt<5*60*1000)return newsCache;
 const base=(proxyBase()||DEFAULT_PROXY).replace(/\/$/,"");
 const c=new AbortController(),t=setTimeout(()=>c.abort(),12000);
 try{const r=await fetch(base+"/news",{signal:c.signal});
  if(!r.ok)throw new Error("HTTP "+r.status);
  const d=await r.json();
  if(!d.items?.length)throw new Error("ニュースを取得できませんでした");
  newsCache=d;newsAt=Date.now();return d;
 }finally{clearTimeout(t);}}
const fmtTime=ts=>{if(!ts)return"";const d=new Date(ts);
 return d.toLocaleString("ja-JP",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"});};
async function loadHomeNews(){
 const ul=$("#news-list");if(!ul)return;
 try{const d=await fetchNews();
  if(activeTab()?.url!=="about:home")return;
  ul.innerHTML="";
  for(const n of d.items.slice(0,10)){const li=document.createElement("li");
   li.innerHTML=`${esc(n.title)} <span class="nsrc">${esc(n.source||"")} ${esc(fmtTime(n.time))}</span>`;
   li.onclick=()=>navigate(activeTab(),n.link);ul.appendChild(li);}
  $("#news-note").textContent="取得元: "+(d.sources||"Yahoo!ニュース／Bingニュース")+"（押すとこの中で開きます）";
 }catch(e){ul.innerHTML="<li><small>ニュースを取得できませんでした。少し待って開き直してください。</small></li>";}}
/* ページ文脈 */
function ctxOn(){return state.settings.ctxOn!==false;}
function isHomeTab(){const t=activeTab();return !t||t.url==="about:home";}
function updateContextBar(){
 const bar=$("#ctx-bar");if(!bar)return;const t=activeTab();
 const label=$("#ctx-label"),btn=$("#ctx-toggle");
 btn.textContent=ctxOn()?"文脈ON":"文脈OFF";
 if(isHomeTab())label.textContent="🏠 ホーム（ニュースと雑談）";
 else label.textContent="📄 いま見ているページ: "+(t.title||titleOf(t.url))+"（"+hostOf(t.url)+"）";
 const q=$("#quick-qs");q.innerHTML="";
 const items=isHomeTab()
  ?["今日のニュースは？","今日の話題は？","こんにちは","ヘルプ"]
  :["要約して","要点は？","分かりやすく説明して","キーワードは？","関連を検索して"];
 for(const s of items){const b=document.createElement("button");b.textContent=s;
  b.onclick=()=>handleChat(s);q.appendChild(b);}}
async function pageText(){
 const t=activeTab();if(!t||t.url.startsWith("about:"))return null;
 if(readerCache.has(t.url))return readerCache.get(t.url);
 try{return await fetchReader(t.url);}catch{return null;}}
function summarizeText(text,k=5){
 let sents=splitSentences(cleanReaderText(text));
 const long=sents.filter(s=>s.length>=15);if(long.length>=3)sents=long;
 if(!sents.length)return "";
 if(sents.length<=2)return sents.join("\n");
 const freq=new Map(),grams=s=>{const g=[],c=s.replace(/[\s、。．.!?！？「」『』（）]/g,"");
  for(let i=0;i<c.length-1;i++)g.push(c.slice(i,i+2));return g;};
 sents.forEach(s=>grams(s).forEach(g=>freq.set(g,(freq.get(g)||0)+1)));
 const scored=sents.map((s,i)=>{const g=grams(s);
  let sc=g.reduce((n,x)=>n+(freq.get(x)||0),0)/Math.max(g.length,1);
  sc*=Math.min(1,s.length/50);if(i<5)sc*=1.6-i*0.12;
  if(/つまり|結論|重要|まとめ|ポイント/.test(s))sc*=1.5;
  return{s,i,sc};});
 const n=Math.max(1,Math.min(k,Math.round(sents.length/4)));
 return [...scored].sort((a,b)=>b.sc-a.sc).slice(0,n).sort((a,b)=>a.i-b.i)
  .map(p=>"・"+p.s).join("\n");}
function keywordsOf(text){
 const freq=new Map();
 for(const m of cleanReaderText(text).matchAll(/[一-龠]{2,6}|[ァ-ヶー]{3,10}|[A-Za-z][A-Za-z0-9]{2,}/g)){
  const w=m[0];if(/^(こと|もの|ため|これ|それ|あれ|する|ある|いる|なる|れる|です|ます)$/.test(w))continue;
  freq.set(w,(freq.get(w)||0)+1);}
 return [...freq.entries()].filter(([,c])=>c>=2).sort((a,b)=>b[1]-a[1]).slice(0,8).map(([w])=>w);}
function answerFromPage(q,text){
 const sents=splitSentences(cleanReaderText(text));
 const grams=s=>{const g=new Set(),c=s.replace(/[\s、。．.!?！？「」『』（）はがをにのへとでやもか？]/g,"");
  for(let i=0;i<c.length-1;i++)g.add(c.slice(i,i+2));return g;};
 const qg=grams(q);if(!qg.size)return null;
 const scored=sents.map((s,i)=>{const g=grams(s);let hit=0;
  qg.forEach(x=>{if(g.has(x))hit++;});return{s,i,hit};})
  .filter(x=>x.hit>=2).sort((a,b)=>b.hit-a.hit).slice(0,3).sort((a,b)=>a.i-b.i);
 if(!scored.length)return null;
 return "ページ内の関連箇所だ。\n"+scored.map(x=>"・"+x.s).join("\n");}
async function newsReply(reply){
 try{const d=await fetchNews();
  const items=d.items.slice(0,8);
  pushChat("assistant","最近のニュースだ（取得元: "+(d.sources||"Yahoo!ニュース／Bingニュース")+"）。見出しを押すとこの中で開く。深掘りしたい話題を言ってくれてもいい。",
   items.map(n=>({label:n.title+"（"+(n.source||"")+" "+fmtTime(n.time)+"）",url:n.link})));
 }catch(e){reply("ニュースを取得できなかった（"+(e.message||e)+"）。少し待ってからもう一度聞いてくれ。");}}
/* チャット */
function setPanelTab(w){state.panelTab=w==="tools"?"tools":"chat";
 $("#panel-tab-chat").classList.toggle("on",state.panelTab==="chat");
 $("#panel-tab-tools").classList.toggle("on",state.panelTab==="tools");
 $("#chat-pane").classList.toggle("hidden",state.panelTab!=="chat");
 $("#tools-pane").classList.toggle("hidden",state.panelTab!=="tools");save();}
function openChat(){togglePanel(true);setPanelTab("chat");setTimeout(()=>$("#chat-input").focus(),50);}
function renderChat(){const w=$("#chat-messages");w.innerHTML="";
 const msgs=state.chat.length?state.chat.slice(-40):
  [{role:"assistant",text:"承知した。いま見ているページの内容に沿って話せる。ホームでは「今日のニュースは？」と聞いてくれ。「ヘルプ」で一覧を出す。"}];
 for(const m of msgs){const el=document.createElement("div");
  el.className="msg "+(m.role==="user"?"user":"assistant");
  el.innerHTML=`<div class="who">${m.role==="user"?"太田":"ハヤト"}</div>${esc(m.text)}`;
  if(m.links?.length){const box=document.createElement("div");box.className="mlinks";
   for(const l of m.links){const b=document.createElement("button");b.textContent=l.label;
    b.onclick=()=>navigate(activeTab(),l.url);box.appendChild(b);}
   el.appendChild(box);}
  w.appendChild(el);}
 w.scrollTop=w.scrollHeight;}
function pushChat(role,text,links){state.chat.push({role,text:String(text),ts:Date.now(),...(links?{links}:{})});
 state.chat=state.chat.slice(-60);save();renderChat();}
const CHAT_HELP=["できること:","・「〜を検索して」→この中で検索","・URLやサイト名→開く",
 "・「要約して」「要点は？」→いま見ているページの内容で回答","・「今日のニュースは？」→最近のニュース（Yahoo!ニュース／Bingニュース）","・「リーダーで読む」","・「プロキシ設定」",
 "・「12*8+4」「3x+5=20」→計算","・「ブックマークして」","・「新しいタブ」「コマンド」",
 "・「ダークにして」「ライトにして」","・「翻訳して: 〜」",
 "APIキーを設定すると自由な質問にも答える。"].join("\n");
async function handleChat(text){const q=text.trim();if(!q)return;
 pushChat("user",q);const reply=t=>pushChat("assistant",t),tab=activeTab();let m;
 try{
  if(/^(ヘルプ|help|できること|使い方)$/i.test(q))return reply(CHAT_HELP);
  if(/ニュース|今日の話題|最近の話題|何かあった/.test(q)&&!/(検索して|調べて)$/.test(q))
   return newsReply(reply);
  if(/^(こんにちは|こんばんは|おはよう|やあ|ども|ハロー|hello|hi)[！!。\s]*$/i.test(q)){
   const h=new Date().getHours();
   const g=h<11?"おはよう":h<18?"こんにちは":"こんばんは";
   return reply(g+"、太田。"+(isHomeTab()?"「今日のニュースは？」で最近の見出しを出す。気になる話題があれば検索もする。":"いま見ているページについて聞いてくれ。要約・要点・説明ができる。"));}
  if(/ありがとう|助かった|サンキュー/.test(q))return reply("承知した。また何かあれば指示してくれ。");
  if(/^(元気|調子は|どうしてた)/.test(q))return reply("問題ない。任務に就いている。"+(isHomeTab()?"ニュースでも見るか？「今日のニュースは？」で出す。":"このページ、要約しようか？"));
  if(/何時|今日は何日|日付/.test(q)){
   const d=new Date();
   return reply("いまは"+d.toLocaleString("ja-JP",{month:"long",day:"numeric",weekday:"long",hour:"2-digit",minute:"2-digit"})+"だ。");}

  if(m=q.match(/^(.+?)(を|について)?(検索して|調べて|ググって)$/)){
   openSearch(m[1].trim());return reply(`「${m[1].trim()}」を検索した。結果は左の画面だ。`);}
  if(/^(このページを)?(要約して|要約|要点は？?|ポイントは？?|分かりやすく説明して|説明して|キーワードは？?|関連を検索して)$/.test(q)){
   if(isHomeTab())return newsReply(reply);
   if(/関連を検索/.test(q)){const kw=tab.title||titleOf(tab.url);
    openSearch(kw);return reply("「"+kw+"」で関連を検索した（取得元はBing等）。");}
   reply("本文を取得している。少し待て。");
   const e=ctxOn()?await pageText():null;
   state.chat=state.chat.filter(c=>c.text!=="本文を取得している。少し待て。");
   if(!e)return reply("本文を取得できなかった。タイトルは「"+(tab.title||titleOf(tab.url))+"」（"+hostOf(tab.url)+"）だ。本文をコピーしてツールに貼るか、リーダーで読んでみてくれ。");
   if(/キーワード/.test(q)){const kw=keywordsOf(e.text);
    return reply(kw.length?"キーワード: "+kw.join("、"):"キーワードを抽出できなかった。");}
   if(/分かりやすく|説明/.test(q))
    return reply("「"+e.title+"」の内容だ。\n"+summarizeText(e.text,4)+"\n\n※本文からの抽出だ。詳しく聞きたい点を言ってくれれば、関連箇所を探す。");
   const sm=summarizeText(e.text,5);
   return reply(sm?"要約した（「"+e.title+"」）。\n"+sm+"\n\n※抽出型のローカル要約だ。":"本文を読み取れなかった。タイトルは「"+e.title+"」だ。リーダーで読んでみてくれ。");}
  if(/プロキシ|サイト内で開|この中で開けるように/.test(q)){openProxySetup();
   return reply("プロキシは組み込み済みだ。表示を拒否するサイトも自動でこの中で開く。自分専用に変える場合だけ設定してくれ。");}
  if(/リーダー/.test(q)&&/(読|開|表示|して)/.test(q)){toggleReader(true);return reply("リーダーで本文を表示した。");}
  if(/ブックマーク/.test(q)){if(tab&&!tab.url.startsWith("about:")){addBookmark(titleOf(tab.url),tab.url);return reply("ブックマークに追加した ★");}
   return reply("ブックマークできるページを開いてから指示してくれ。");}
  if(/新しいタブ|新規タブ/.test(q)){newTab();return reply("新しいタブを開いた。");}
  if(/コマンド|パレット/.test(q)){openPalette();return reply("コマンドを開いた（Ctrl+Kでも開く）。");}
  if(/ダーク|暗く/.test(q)){state.settings.themeMode="dark";save();applySettings();syncSettings();return reply("ダークにした。");}
  if(/ライト|明るく/.test(q)){state.settings.themeMode="light";save();applySettings();syncSettings();return reply("ライトにした。");}
  if(m=q.match(/^翻訳(して)?[:：\s]*(.+)$/s)){setPanelTab("tools");
   $("#assist-input").value=m[2].trim();updateCount();toolTranslate();
   return reply("翻訳メモをツール側に用意した。");}
  if(/^(ホーム|トップ)(に|へ)?(戻|行)/.test(q)){goHome();return reply("ホームに戻った。");}
  if(/戻って|前のページ/.test(q)){goBack();return reply("前のページに戻った。");}
  if(/^[0-9０-９+\-*/().\s×÷＝=xX^%π√a-zA-Z]+$/.test(q)&&/\d/.test(q)&&/[+\-*/×÷=＝^%]/.test(q)){
   const src=q.replace(/[０-９]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xFEE0));
   if(src.includes("=")||src.includes("＝")){const r=solveEquation(src,false);if(r)return reply(r);}
   return reply(`${src} = ${fmtNum(evalExpression(src))}`);}
  if(!q.includes(" ")&&(/^https?:\/\//i.test(q)||/^[^\s]+\.[a-z]{2,}([/?#].*)?$/i.test(q))){
   handleInput(q);return reply("開いた。");}
  if(m=q.match(/^(.+?)(を開いて|を見せて)$/)){handleInput(m[1].trim());return reply(`「${m[1].trim()}」を開いた。`);}
  if(state.settings.apiKey){reply("考えている…");
   const hist=state.chat.slice(-12).map(c=>({role:c.role==="user"?"user":"assistant",content:c.text}));
   let ctx="";
   if(ctxOn()&&!isHomeTab()){const e=await pageText();
    ctx="\n\n[いま見ているページ]\nタイトル: "+(tab.title||titleOf(tab.url))+"\nURL: "+tab.url+
     (e?"\n本文（抜粋）:\n"+e.text.slice(0,6000):"\n（本文は取得できなかった）");}
   else if(ctxOn()&&isHomeTab()){try{const d=await fetchNews();
     ctx="\n\n[最近のニュース見出し（取得元: "+(d.sources||"")+"）]\n"+
      d.items.slice(0,10).map(n=>"- "+n.title+"（"+(n.source||"")+"）").join("\n");}catch{}}
   const ans=await callAi([{role:"system",content:"あなたはハヤト。簡潔で冷静、任務・報告中心の口調で日本語で答える。文脈がある場合はそれに沿って答え、文脈に無いことは推測と明示する。"+ctx},...hist]);
   state.chat=state.chat.filter(c=>c.text!=="考えている…");return reply(ans);}
  if(ctxOn()&&!isHomeTab()&&/[？?]|とは|なぜ|どう|何|いつ|どこ|誰|教えて/.test(q)){
   const e=await pageText();
   if(e){const a=answerFromPage(q,e.text);
    if(a)return reply(a+"\n\n※本文からの抽出だ。自由な会話には設定でAPIキーを入れてくれ。");
    const sm=summarizeText(e.text,3);return reply(sm?"ページ内に直接の答えが見当たらなかった。要点はこうだ。\n"+sm:"ページ内に直接の答えが見当たらなかった。");}
   return reply("本文を取得できなかったので、このページの内容には答えられない。タイトルは「"+(tab.title||titleOf(tab.url))+"」だ。");}
  if(isHomeTab()&&/[？?]|とは|なぜ|どう|教えて/.test(q))
   return reply("その質問はローカルでは答えられない。「〜を検索して」と言ってくれればこの中で調べる。ニュースなら「今日のニュースは？」だ。自由な会話には設定でAPIキーを入れてくれ。");
  return reply("その指示はローカルでは処理できない。\n・検索は「〜を検索して」\n・計算は式をそのまま\n・一覧は「ヘルプ」\n自由な質問には設定でAPIキーを入れてくれ。");
 }catch(e){return reply("処理に失敗した："+(e.message||e));}}
/* コマンドパレット */
const ACTIONS=[
 {label:"新しいタブ",hint:"Ctrl+T",fn:()=>newTab()},
 {label:"ホームへ",hint:"",fn:goHome},
 {label:"リーダー切替",hint:"本文だけ読む",fn:()=>toggleReader()},
 {label:"プロキシ表示切替",hint:"現在のタブ",fn:()=>$("#proxy-btn").click()},
 {label:"自分のプロキシに変える",hint:"任意",fn:openProxySetup},
 {label:"このページを要約",hint:"",fn:summarizePage},
 {label:"ハヤトとチャット",hint:"",fn:openChat},
 {label:"ブックマーク一覧",hint:"",fn:()=>openDrawer("bookmarks")},
 {label:"履歴",hint:"",fn:()=>openDrawer("history")},
 {label:"ブックマークに追加",hint:"Ctrl+D",fn:()=>{const t=activeTab();if(t)addBookmark(titleOf(t.url),t.url);}},
 {label:"設定",hint:"",fn:()=>{syncSettings();$("#settings-overlay").classList.remove("hidden");}},
 {label:"ダーク/ライト切替",hint:"",fn:()=>{state.settings.themeMode=state.settings.themeMode==="dark"?"light":"dark";save();applySettings();syncSettings();}},
 {label:"外部で開く",hint:"",fn:()=>openExternal(activeTab()?.url)},
 {label:"ヘルプ",hint:"",fn:()=>$("#help-overlay").classList.remove("hidden")}];
let palIdx=0,palItems=[];
function renderPalette(){const q=$("#palette-input").value.trim();
 palItems=ACTIONS.filter(a=>!q||(a.label+a.hint).toLowerCase().includes(q.toLowerCase()));
 if(q)palItems=[...palItems,{label:`「${q}」を検索／開く`,hint:"Enter",fn:()=>handleInput(q)}];
 palIdx=Math.min(palIdx,Math.max(palItems.length-1,0));
 const list=$("#palette-list");list.innerHTML=palItems.length?"":"<div class='pitem'>該当なし。Enterで検索できます。</div>";
 palItems.forEach((it,i)=>{const b=document.createElement("button");
  b.className="pitem"+(i===palIdx?" on":"");
  b.innerHTML=`<span>${esc(it.label)}</span><small>${esc(it.hint)}</small>`;
  b.onclick=()=>{closePalette();it.fn(q);};list.appendChild(b);});}
function openPalette(){$("#palette-overlay").classList.remove("hidden");
 $("#palette-input").value="";palIdx=0;renderPalette();
 setTimeout(()=>$("#palette-input").focus(),40);}
const closePalette=()=>$("#palette-overlay").classList.add("hidden");
/* アドレス候補 */
let sugItems=[],sugIdx=-1,sugTimer=null,sugSeq=0;
function hideSuggest(){sugSeq++;clearTimeout(sugTimer);const w=$("#address-suggest");if(w)w.classList.add("hidden");sugItems=[];sugIdx=-1;}
function renderSuggest(){const w=$("#address-suggest");
 if(!sugItems.length){hideSuggest();return;}
 w.innerHTML="";w.classList.remove("hidden");
 sugItems.forEach((it,i)=>{const b=document.createElement("button");
  b.className="sug"+(i===sugIdx?" on":"");
  b.innerHTML=`${esc(it.label)}<small>${esc(it.sub||"")}</small>`;
  b.onmousedown=e=>{e.preventDefault();hideSuggest();it.fn();};w.appendChild(b);});}
function updateSuggest(){const q=$("#address-bar").value.trim();
 if(q.length<1){hideSuggest();return;}
 const local=[...state.bookmarks,...state.history]
  .filter(x=>(x.title+" "+x.url).toLowerCase().includes(q.toLowerCase()))
  .slice(0,5).map(x=>({label:x.title||x.url,sub:x.url,fn:()=>navigate(activeTab(),x.url)}));
 sugItems=[{label:`「${q}」を検索`,sub:engine().name,fn:()=>openSearch(q)},...local];
 sugIdx=-1;renderSuggest();
 clearTimeout(sugTimer);const seq=++sugSeq;
 sugTimer=setTimeout(async()=>{try{
   const r=await fetch("https://ja.wikipedia.org/w/api.php?action=opensearch&limit=4&namespace=0&format=json&origin=*&search="+encodeURIComponent(q));
   const d=await r.json();
   if(seq!==sugSeq||$("#address-bar").value.trim()!==q)return;
   const wiki=(d[1]||[]).map((t,i)=>({label:t,sub:"Wikipedia",fn:()=>navigate(activeTab(),d[3][i])}));
   sugItems=[sugItems[0],...local,...wiki].slice(0,9);renderSuggest();
  }catch{}},350);}
/* 設定 */
function syncSettings(){const s=state.settings;
 $("#set-theme").value=s.themeMode;$("#set-search-engine").value=s.searchEngine;
 $("#set-panel-side").value=s.panelSide;$("#set-proxy-enabled").checked=s.proxyEnabled!==false;
 $("#set-proxy-url").value=s.proxyUrl||"";
 $("#proxy-status").textContent=s.proxyUrl?"自分のプロキシを使用中。":"組み込みプロキシを使用中（設定不要）。";
 $("#set-api-key").value=s.apiKey||"";$("#set-api-endpoint").value=s.apiEndpoint||"";
 $("#set-api-model").value=s.apiModel||"";}
function bindSettings(){const s=()=>state.settings;
 $("#set-theme").onchange=e=>{s().themeMode=e.target.value;save();applySettings();};
 $("#set-search-engine").onchange=e=>{s().searchEngine=e.target.value;save();toast("検索エンジンを変更しました");};
 $("#set-panel-side").onchange=e=>{s().panelSide=e.target.value;save();applySettings();};
 $("#set-proxy-enabled").onchange=e=>{s().proxyEnabled=e.target.checked;save();syncSettings();
  const t=activeTab();if(t){activeFrame().dataset.cur="";showTab(t);}};
 $("#proxy-save").onclick=async()=>{const v=$("#set-proxy-url").value.trim();
  if(!v){s().proxyUrl="";s().proxyEnabled=true;save();syncSettings();
   $("#proxy-status").textContent="組み込みプロキシに戻しました。";
   const t=activeTab();if(t){activeFrame().dataset.cur="";showTab(t);}return;}
  await saveProxyFrom($("#set-proxy-url"),$("#proxy-status"));};
 $("#proxy-test").onclick=async()=>{$("#proxy-status").textContent="接続テスト中…";
  try{await testProxy($("#set-proxy-url").value);$("#proxy-status").textContent="接続できました ✓";}
  catch(e){$("#proxy-status").textContent="接続できませんでした："+e.message;}};
 $("#proxy-setup-open").onclick=()=>{$("#settings-overlay").classList.add("hidden");openProxySetup();};
 $("#api-save").onclick=()=>{s().apiKey=$("#set-api-key").value.trim();
  s().apiEndpoint=$("#set-api-endpoint").value.trim()||"https://api.openai.com/v1";
  s().apiModel=$("#set-api-model").value.trim()||"gpt-4o-mini";save();applySettings();
  $("#api-status").textContent=s().apiKey?"保存しました。チャットとツールでAIが使えます。":"キーが空です。";};
 $("#api-test").onclick=async()=>{$("#api-save").click();
  if(!s().apiKey){$("#api-status").textContent="先にAPIキーを入れてください。";return;}
  $("#api-status").textContent="接続テスト中…";
  try{await callAi([{role:"user",content:"「OK」とだけ返してください"}]);$("#api-status").textContent="接続できました ✓";}
  catch(e){$("#api-status").textContent="接続できませんでした："+e.message;}};
 $("#api-clear").onclick=()=>{s().apiKey="";save();applySettings();syncSettings();$("#api-status").textContent="キーを削除しました。";};
 $("#export-data").onclick=()=>{const{apiKey,...rest}=s();
  const blob=new Blob([JSON.stringify({...state,settings:rest},null,2)],{type:"application/json"});
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);
  a.download="hayato-browser.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);};
 $("#import-data").onchange=async e=>{const f=e.target.files[0];if(!f)return;
  try{const p=JSON.parse(await f.text()),b=defaults();
   state={...b,...p,settings:{...b.settings,...(p.settings||{}),apiKey:state.settings.apiKey}};
   if(!state.tabs?.length)state.tabs=[{id:uid(),url:"about:home",history:["about:home"],hIndex:0}];
   state.activeTabId=state.tabs[0].id;save();location.reload();
  }catch{toast("読み込めませんでした");}};
 $("#reset-all").onclick=()=>{if(confirm("すべてのデータを初期化しますか？")){
  localStorage.removeItem(STORE_KEY);location.reload();}};}
/* イベント・初期化 */
function bindEvents(){
 $("#new-tab-btn").onclick=()=>newTab();
 $("#back-btn").onclick=goBack;$("#forward-btn").onclick=goForward;
 $("#reload-btn").onclick=reloadPage;
 $("#home-btn").onclick=goHome;
 $("#address-form").onsubmit=e=>{e.preventDefault();hideSuggest();
  handleInput($("#address-bar").value,{external:e.ctrlKey||e.metaKey});};
 $("#address-bar").addEventListener("input",()=>{clearTimeout(sugTimer);const seq=++sugSeq;
  sugTimer=setTimeout(()=>{if(seq===sugSeq&&document.activeElement===$("#address-bar"))updateSuggest();},120);});
 $("#address-bar").addEventListener("keydown",e=>{
  if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();
   sugIdx=Math.max(-1,Math.min(sugItems.length-1,sugIdx+(e.key==="ArrowDown"?1:-1)));renderSuggest();}
  else if(e.key==="Enter"&&sugIdx>=0){e.preventDefault();const it=sugItems[sugIdx];hideSuggest();it?.fn();}
  else if(e.key==="Escape")hideSuggest();});
 $("#address-bar").addEventListener("blur",()=>setTimeout(hideSuggest,150));
 $("#bookmark-toggle").onclick=()=>{const t=activeTab();if(!t||t.url.startsWith("about:"))return;
  if(isBookmarked(t.url)){state.bookmarks=state.bookmarks.filter(b=>b.url!==t.url);save();renderBookmarkBar();updateStar();toast("ブックマークを外しました");}
  else addBookmark(titleOf(t.url),t.url);};
 $("#reader-btn").onclick=()=>toggleReader();
 $("#reader-close").onclick=()=>toggleReader(false);
 $("#reader-external").onclick=()=>openExternal(activeTab()?.url);
 $("#reader-copy").onclick=()=>{const c=readerCache.get(activeTab()?.url);
  copyText(c?c.text:$("#reader-article").innerText,"本文をコピーしました");};
 $("#reader-summarize").onclick=summarizePage;
 $("#proxy-btn").onclick=()=>{const t=activeTab();if(!t||t.url.startsWith("about:"))return;
  if(isNative()){toast("アプリ版は直接接続なのでプロキシは不要です");return;}
  if(!proxyBase()){state.settings.proxyEnabled=true;save();syncSettings();}
  const on=shouldProxy(t,t.url);
  t.forceProxy=!on;t.proxyOff=on;save();activeFrame().dataset.cur="";showTab(t);
  toast(on?"プロキシを切りました":"🛰 プロキシ表示にしました");};
 $("#proxy-off").onclick=()=>$("#proxy-btn").click();
 $("#proxy-reader").onclick=()=>toggleReader(true);
 $("#proxy-external").onclick=()=>openExternal(activeTab()?.url);
 $("#blocked-proxy").onclick=()=>{const t=activeTab();if(!t)return;
  state.settings.proxyEnabled=true;t.proxyOff=false;t.forceProxy=true;t.tryHard=true;save();
  activeFrame().dataset.cur="";showTab(t);};
 $("#fail-retry").onclick=()=>{hideFail();const t=activeTab();if(!t)return;
  activeFrame().dataset.cur="";showTab(t);};
 $("#fail-external").onclick=()=>openExternal(activeTab()?.url);
 $("#fail-reader").onclick=()=>{hideFail();toggleReader(true);};
 $("#ipad-how-btn").onclick=()=>{$("#settings-overlay").classList.add("hidden");
  $("#help-overlay").classList.remove("hidden");};
 const ipadBtn=$("#ipad-install-btn");
 if(ipadBtn)ipadBtn.onclick=()=>$("#help-overlay").classList.remove("hidden");
 $("#blocked-reader").onclick=()=>toggleReader(true);
 $("#blocked-external").onclick=()=>openExternal(activeTab()?.url);
 $("#blocked-search").onclick=()=>openSearch(hostOf(activeTab()?.url||""));
 $("#external-btn").onclick=()=>openExternal(activeTab()?.url);
 $("#bookmarks-btn").onclick=()=>openDrawer("bookmarks");
 $("#history-btn").onclick=()=>openDrawer("history");
 $("#drawer-close").onclick=()=>$("#drawer").classList.add("hidden");
 $("#drawer-search").addEventListener("input",renderDrawer);
 $("#settings-btn").onclick=()=>{syncSettings();$("#settings-overlay").classList.remove("hidden");};
 $("#settings-close").onclick=()=>$("#settings-overlay").classList.add("hidden");
 $("#help-btn").onclick=()=>$("#help-overlay").classList.remove("hidden");
 $("#help-close").onclick=()=>$("#help-overlay").classList.add("hidden");
 $("#palette-btn").onclick=openPalette;
 $("#palette-input").addEventListener("input",()=>{palIdx=0;renderPalette();});
 $("#palette-input").addEventListener("keydown",e=>{
  if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();
   palIdx=Math.max(0,Math.min(palItems.length-1,palIdx+(e.key==="ArrowDown"?1:-1)));renderPalette();}
  else if(e.key==="Enter"){const it=palItems[palIdx];closePalette();it?.fn($("#palette-input").value.trim());}});
 for(const id of["settings-overlay","help-overlay","palette-overlay","proxy-overlay"])
  $("#"+id).addEventListener("click",e=>{if(e.target.id===id)e.target.classList.add("hidden");});
 $("#proxy-close").onclick=$("#proxy-setup-cancel").onclick=
  ()=>$("#proxy-overlay").classList.add("hidden");
 $("#proxy-setup-save").onclick=async()=>{
  if(await saveProxyFrom($("#proxy-setup-url"),$("#proxy-setup-status")))
   setTimeout(()=>$("#proxy-overlay").classList.add("hidden"),600);};
 $("#panel-toggle").onclick=()=>togglePanel();
 $("#panel-close").onclick=()=>togglePanel(false);
 $("#panel-tab-chat").onclick=()=>setPanelTab("chat");
 $("#panel-tab-tools").onclick=()=>setPanelTab("tools");
 $("#chat-form").onsubmit=e=>{e.preventDefault();const v=$("#chat-input").value;
  $("#chat-input").value="";handleChat(v);};
 $("#ctx-toggle").onclick=()=>{state.settings.ctxOn=!ctxOn();save();updateContextBar();toast(ctxOn()?"ページ文脈をONにした":"ページ文脈をOFFにした");};
 $("#chat-clear").onclick=()=>{state.chat=[];save();renderChat();};
 $("#home-search-form").onsubmit=e=>{e.preventDefault();handleInput($("#home-search").value);};
 $$(".qa [data-qa]").forEach(b=>b.onclick=()=>{
  if(b.dataset.qa==="chat")openChat();
  else if(b.dataset.qa==="palette")openPalette();
  else{syncSettings();$("#settings-overlay").classList.remove("hidden");}});
 $("#assist-input").addEventListener("input",updateCount);
 $("#assist-clear").onclick=()=>{$("#assist-input").value="";updateCount();};
 $("#assist-paste").onclick=async()=>{try{$("#assist-input").value=await navigator.clipboard.readText();updateCount();}
  catch{toast("貼り付けできませんでした。長押しで貼り付けてください");}};
 const tools={solve:()=>toolSolve(false),explain:()=>toolSolve(true),continue:toolContinue,
  polish:toolPolish,summarize:toolSummarize,translate:toolTranslate,idea:toolIdea,count:toolCount};
 $$("[data-action]").forEach(b=>b.onclick=()=>tools[b.dataset.action]?.());
 $("#unit-convert").onclick=convertUnit;
 $("#pct-calc").onclick=()=>{const a=parseFloat($("#pct-a").value),b=parseFloat($("#pct-b").value);
  setResult(isNaN(a)||isNaN(b)||b===0?"数値を入れてください（Bは0以外）。":
   `${fmtNum(a)} は ${fmtNum(b)} の ${fmtNum(a/b*100)}% です。\n${fmtNum(b)} の ${fmtNum(a)}% は ${fmtNum(b*a/100)} です。`);};
 $("#prompt-copy").onclick=()=>{if(needInput())return;
  copyText(buildPrompt($("#prompt-action").value),"プロンプトをコピーしました。外部AIに貼ってください");};
 const AI={chatgpt:"https://chatgpt.com/",claude:"https://claude.ai/",gemini:"https://gemini.google.com/",monica:"https://monica.im/"};
 $$(".ai-open").forEach(b=>b.onclick=()=>{if(assistInput())copyText(buildPrompt($("#prompt-action").value),"プロンプトをコピーしました");
  window.open(AI[b.dataset.ai],"_blank","noopener");});
 $("#ai-run").onclick=runAi;
 $("#result-copy").onclick=()=>copyText($("#assist-result").innerText);
 $("#result-to-input").onclick=()=>{$("#assist-input").value=$("#assist-result").innerText;updateCount();};
 document.addEventListener("keydown",e=>{
  const mod=e.ctrlKey||e.metaKey;
  if(e.key==="Escape"){closePalette();hideSuggest();$("#drawer").classList.add("hidden");
   for(const id of["settings-overlay","help-overlay","proxy-overlay"])$("#"+id).classList.add("hidden");return;}
  if(e.altKey&&e.key==="ArrowLeft"){e.preventDefault();goBack();return;}
  if(e.altKey&&e.key==="ArrowRight"){e.preventDefault();goForward();return;}
  if(e.key==="F5"){e.preventDefault();reloadPage();return;}
  if(!mod)return;const k=e.key.toLowerCase();
  if(k==="tab"){e.preventDefault();cycleTab(e.shiftKey?-1:1);}
  else if(k==="r"){e.preventDefault();reloadPage();}
  else if(k==="f"){e.preventDefault();openFind();}
  else if(k==="t"){e.preventDefault();newTab();}
  else if(k==="w"){e.preventDefault();closeTab(state.activeTabId);}
  else if(k==="l"){e.preventDefault();$("#address-bar").focus();$("#address-bar").select();}
  else if(k==="k"&&e.shiftKey){e.preventDefault();togglePanel();}
  else if(k==="k"){e.preventDefault();openPalette();}
  else if(k==="d"){e.preventDefault();$("#bookmark-toggle").click();}
  else if(/^[1-9]$/.test(k)){const t=state.tabs[Number(k)-1];
   if(t){e.preventDefault();state.activeTabId=t.id;save();renderTabs();showTab(t);}}});
 let installEvent=null;
 addEventListener("beforeinstallprompt",e=>{e.preventDefault();installEvent=e;
  $("#install-btn").classList.remove("hidden");});
 $("#install-btn").onclick=async()=>{if(installEvent){installEvent.prompt();installEvent=null;}};
}
function cycleTab(dir){if(state.tabs.length<2)return;
 const i=state.tabs.findIndex(t=>t.id===state.activeTabId);
 const n=state.tabs[(i+dir+state.tabs.length)%state.tabs.length];
 state.activeTabId=n.id;save();renderTabs();showTab(n);}
function openFind(){const bar=$("#find-bar");bar.classList.remove("hidden");
 $("#find-input").focus();$("#find-input").select();}
function closeFind(){$("#find-bar").classList.add("hidden");
 try{$("#page-webview")?.stopFindInPage?.("clearSelection");}catch{}}
function findInPage(forward=true){const q=$("#find-input").value;if(!q)return;
 if(isElectronUA()){try{$("#page-webview").findInPage(q,{forward,findNext:true});return;}catch{}}
 if(isCapacitor()){capPlugin().find({query:q,forward}).catch(()=>{});return;}
 toast("ページ内検索はアプリ版で使えます。リーダー表示中はブラウザの検索が使えます");}
function bindFind(){
 $("#find-next").onclick=()=>findInPage(true);
 $("#find-prev").onclick=()=>findInPage(false);
 $("#find-close").onclick=closeFind;
 $("#find-input").addEventListener("keydown",e=>{
  if(e.key==="Enter"){e.preventDefault();findInPage(!e.shiftKey);}
  else if(e.key==="Escape")closeFind();});
 $("#page-webview")?.addEventListener?.("found-in-page",e=>{
  const r=e.result||{};$("#find-count").textContent=r.matches?`${r.activeMatchOrdinal}/${r.matches}`:"0件";});}
function handleShortcut(action){
 const map={"new-tab":()=>newTab(),"close-tab":()=>closeTab(state.activeTabId),
  address:()=>{$("#address-bar").focus();$("#address-bar").select();},
  reload:reloadPage,palette:openPalette,panel:()=>togglePanel(),
  bookmark:()=>$("#bookmark-toggle").click(),find:openFind,
  back:goBack,forward:goForward,home:goHome,
  "next-tab":()=>cycleTab(1),"prev-tab":()=>cycleTab(-1),
  bookmarks:()=>openDrawer("bookmarks"),history:()=>openDrawer("history"),
  help:()=>$("#help-overlay").classList.remove("hidden")};
 if(map[action])map[action]();
 else if(/^tab-[1-9]$/.test(action)){const t=state.tabs[Number(action[4])-1];
  if(t){state.activeTabId=t.id;save();renderTabs();showTab(t);}}}
function bindNative(){
 if(isElectronUA()){
  const v=$("#page-webview");
  v.addEventListener("did-start-loading",startLoad);
  v.addEventListener("did-stop-loading",()=>{endLoad();hideFail();});
  v.addEventListener("did-navigate",e=>syncNav(e.url));
  v.addEventListener("did-navigate-in-page",e=>{if(e.isMainFrame)syncNav(e.url);});
  v.addEventListener("page-title-updated",e=>{const t=activeTab();
   if(t){t.title=e.title;save();renderTabs();}});
  v.addEventListener("new-window",e=>{e.preventDefault();if(e.url)newTab(e.url);});
  v.addEventListener("did-fail-load",e=>{
   if(e.errorCode===-3||!e.isMainFrame)return; // 中断は無視
   showFail(`読み込めませんでした（${e.errorDescription||e.errorCode}）。通信を確認してもう一度試してください。`);});
  window.hayatoDesktop?.onShortcut?.(handleShortcut);
  window.hayatoDesktop?.onOpenTab?.(url=>newTab(url));
  window.hayatoDesktop?.onDownload?.(info=>{
   toast(info.state==="completed"?`⬇ ダウンロード完了: ${info.name}`
    :info.state==="started"?`⬇ ダウンロード中: ${info.name}`:`ダウンロード${info.state}: ${info.name}`);});
 }
 if(isCapacitor()){
  const pl=capPlugin();
  pl.addListener?.("navigation",e=>{endLoad();hideFail();syncNav(e.url,e.title);});
  pl.addListener?.("title",e=>{const t=activeTab();if(t&&e.title){t.title=e.title;save();renderTabs();}});
  pl.addListener?.("newWindow",e=>{if(e.url)newTab(e.url);});
  pl.addListener?.("loadError",e=>showFail(e.message||"読み込めませんでした。"));
  const syncFrame=()=>{const t=activeTab();
   const overlayOpen=["settings-overlay","help-overlay","palette-overlay","proxy-overlay"]
    .some(id=>!$("#"+id).classList.contains("hidden"))
    ||!$("#drawer").classList.contains("hidden")
    ||!$("#find-bar").classList.contains("hidden");
   if(!t||t.viewMode!=="web"||t.url.startsWith("about:")||overlayOpen){
    pl.hide().catch(()=>{});return;}
   const r=$("#content").getBoundingClientRect();
   pl.show({url:t._nativeSrc||embedUrl(t.url),x:r.x,y:r.y,width:r.width,height:r.height}).catch(()=>{});};
  let rz=null;
  addEventListener("resize",()=>{clearTimeout(rz);rz=setTimeout(syncFrame,120);});
  if(window.ResizeObserver)new ResizeObserver(()=>{clearTimeout(rz);rz=setTimeout(syncFrame,60);})
   .observe($("#content"));
  const mo=new MutationObserver(()=>{clearTimeout(rz);rz=setTimeout(syncFrame,30);});
  for(const id of["settings-overlay","help-overlay","palette-overlay","proxy-overlay","drawer","find-bar","side-panel"])
   mo.observe($("#"+id),{attributes:true,attributeFilter:["class"]});
 }
 if(isNative()){
  $("#proxy-btn").title="アプリ版は直接接続（プロキシ不要）";
  const dh=$("#desktop-hint");
  if(dh)dh.textContent=isCapacitor()
   ?"iPadアプリ版は直接接続なので、ChatGPTなどもそのまま開けます。"
   :"デスクトップ版は直接接続なので、ChatGPTなどもそのまま開けます。プロキシ設定は不要です。";
 }
 // iPad Safari: ホーム画面追加の案内
 const isIOS=/iPad|iPhone/.test(navigator.userAgent)||
  (navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
 const standalone=matchMedia("(display-mode: standalone)").matches||navigator.standalone;
 if(isIOS&&!standalone&&!isCapacitor()){
  $("#ipad-install-btn")?.classList.remove("hidden");
  if(!state.settings.ipadHintDismissed)$("#ipad-banner")?.classList.remove("hidden");}
 $("#ipad-banner-how")?.addEventListener("click",()=>$("#help-overlay").classList.remove("hidden"));
 $("#ipad-banner-close")?.addEventListener("click",()=>{
  state.settings.ipadHintDismissed=true;save();
  $("#ipad-banner")?.classList.add("hidden");});
 if(isNative()){$("#dl-card")?.classList.add("hidden");$("#ipad-dl-card")?.classList.add("hidden");} // アプリ版ではダウンロード案内は不要
}
function init(){
 for(const t of state.tabs){if(!Array.isArray(t.history)||!t.history.length)t.history=[t.url];
  if(typeof t.hIndex!=="number"||t.hIndex<0||t.hIndex>=t.history.length)t.hIndex=t.history.length-1;
  if(t.viewMode!=="reader")t.viewMode="web";}
 if(!state.tabs.length)state.tabs=[{id:uid(),url:"about:home",history:["about:home"],hIndex:0}];
 if(!state.tabs.some(t=>t.id===state.activeTabId))state.activeTabId=state.tabs[0].id;
 if(matchMedia("(pointer:coarse)").matches&&innerWidth<=1180)state.settings.panelOpen=false;
 applySettings();bindEvents();bindSettings();bindFind();bindNative();
 if(state.settings.panelOpen){renderChat();setPanelTab(state.panelTab||"chat");}
 try{const pb=proxyBase();if(pb){const l=document.createElement("link");
  l.rel="preconnect";l.href=new URL(pb).origin;document.head.appendChild(l);}}catch{}
 renderTabs();renderBookmarkBar();
 tickClock();setInterval(tickClock,20000);
 const wv=$("#page-webview");if(wv)wv.dataset.cur="";
 showTab(activeTab());
 if("serviceWorker" in navigator&&location.protocol.startsWith("http")&&!isNative())
  navigator.serviceWorker.register("sw.js").catch(()=>{});
}
init();
