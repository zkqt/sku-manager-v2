/* ============================================================
   SKU Manager - Service Worker (v290)
   目标：GitHub Pages 国内直连慢（实测 app.js 光拿一个 304 都要 11 秒）。
   策略：静态资源"缓存优先 + 后台静默更新"(stale-while-revalidate)。
   - 首次访问：正常从网络加载并缓存
   - 之后刷新：立即从缓存秒开，同时后台静默拉取新版；发现版本变化即提示用户刷新
   - Supabase / 外部 API 请求一律不缓存，直接走网络
   ============================================================ */

const CACHE_VERSION = 'skuv2-v290';
// 需要离线缓存的站点静态资源（相对路径）
const CORE_ASSETS = [
  './',
  './index.html',
  './style.css',
  './config.js',
  './sync_config.js',
  './app.js',
  './supabase.min.js',
  './lz-string.min.js'
];

self.addEventListener('install', (event) => {
  // install 阶段绝不做慢网络请求（GitHub Pages 国内每个请求 2-11 秒），
  // 否则 SW 一直装不完成、无法接管。这里只开缓存 + 立即 skipWaiting，
  // 真正的资源在首次 fetch 时按需写入（见 staleWhileRevalidate）。
  event.waitUntil(
    caches.open(CACHE_VERSION).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(() => {
        // 接管后再后台静默预热核心资源，不阻塞 activate/接管
        caches.open(CACHE_VERSION).then((cache) => {
          CORE_ASSETS.forEach((u) => {
            cache.match(u).then((hit) => {
              if (!hit) cache.add(u).catch(() => null);
            });
          });
        });
      })
  );
});

// 判断是否为需要缓存的同源静态资源
function isStaticAsset(url) {
  if (url.origin !== self.location.origin) return false; // 外部请求(supabase/CDN)不缓存
  const path = url.pathname.toLowerCase();
  // 只缓存本站的 html/css/js/图片
  return /\.(html?|css|js|png|jpg|jpeg|gif|svg|webp|ico)$/.test(path) || path.endsWith('/');
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // 外部 API / Supabase：直连网络，不缓存
  if (!isStaticAsset(url)) return;

  // 导航请求（打开/刷新页面）：网络优先但快速回退缓存，之后再后台更新
  if (req.mode === 'navigate') {
    event.respondWith(navigateStrategy(req));
    return;
  }

  // 静态子资源：缓存优先 + 后台静默更新
  event.respondWith(staleWhileRevalidate(req));
});

async function navigateStrategy(req) {
  const cache = await caches.open(CACHE_VERSION);
  const cached = await cache.match('./index.html') || await cache.match(req);
  // 网络请求（带 4 秒超时），拿到后更新缓存
  const network = fetch(req).then((res) => {
    if (res && res.ok) cache.put('./index.html', res.clone());
    return res;
  }).catch(() => null);

  if (cached) {
    // 有缓存：立即返回，后台继续更新（不阻塞首屏）
    network.then((res) => notifyIfUpdated(res, cached));
    return cached;
  }
  // 无缓存：等网络（带超时兜底）
  const timeout = new Promise((r) => setTimeout(() => r(null), 6000));
  const res = await Promise.race([network, timeout]);
  return res || fetch(req);
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(CACHE_VERSION);
  const cached = await cache.match(req, { ignoreSearch: false });
  const network = fetch(req).then((res) => {
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  }).catch(() => null);

  if (cached) {
    // 后台比对：若 URL 版本戳对应的内容变了，通知页面提示刷新
    network.then((res) => { if (res && res.ok) detectContentChange(req, res, cached); });
    return cached;
  }
  const timeout = new Promise((r) => setTimeout(() => r(null), 6000));
  const res = await Promise.race([network, timeout]);
  return res || (await cache.match(req)) || fetch(req);
}

// 检测脚本内容是否变化（版本戳没升但内容变了的情况），变化则广播通知
async function detectContentChange(req, freshRes, cachedRes) {
  try {
    const freshUrl = req.url;
    if (!/\.js($|\?)/.test(freshUrl)) return;
    const [freshText, cachedText] = await Promise.all([
      freshRes.clone().text(),
      cachedRes.clone().text()
    ]);
    if (freshText.length !== cachedText.length || freshText !== cachedText) {
      notifyClients();
    }
  } catch (e) { /* ignore */ }
}

async function notifyIfUpdated(freshRes, cachedRes) {
  if (!freshRes || !freshRes.ok) return;
  try {
    const [a, b] = await Promise.all([freshRes.clone().text(), cachedRes.clone().text()]);
    if (a !== b) notifyClients();
  } catch (e) { /* ignore */ }
}

async function notifyClients() {
  const clients = await self.clients.matchAll({ type: 'window' });
  clients.forEach((c) => c.postMessage({ type: 'NEW_VERSION_AVAILABLE' }));
}
