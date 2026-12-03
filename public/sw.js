// Офлайн-кеш игры.
//
// Зачем: страница живёт на GitHub Pages, а он отдаёт файлы с коротким Cache-Control
// (10 минут). Браузер после этого каждый раз переспрашивает сервер — на телефоне это
// и выглядит как «картинки снова грузятся». Service worker складывает всё в Cache
// Storage один раз и отдаёт из него, не спрашивая сеть.
//
// Правила простые:
//   • переходы по страницам — сначала сеть (чтобы обновление приходило), потом кеш;
//   • картинки, модели, музыка, скрипты — сначала кеш, потом сеть;
//   • version.json — всегда из сети: по нему проверяются обновления.
//
// При выпуске новой версии игры старые файлы с хешем в имени просто перестают
// запрашиваться; кеш прошлой сборки удаляется при активации новой.

const VERSION = 'v1';
const PREFIX = 'slime-';
const CACHE = `${PREFIX}${VERSION}`;
const SHELL = ['./', './index.html', './splash.jpg'];

// Эти адреса кешировать нельзя: по ним узнают о новой сборке
const NETWORK_ONLY = [/\/version\.json(\?|$)/];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // оболочку кладём сразу, но падение одного файла не должно ломать установку
    await Promise.all(SHELL.map((url) => cache.add(url).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE).map((key) => caches.delete(key)),
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;                    // чужие хосты не трогаем
  if (NETWORK_ONLY.some((re) => re.test(url.pathname))) return;       // версия — всегда из сети

  // Переход по странице: сеть, а если её нет — последняя сохранённая оболочка
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        const cache = await caches.open(CACHE);
        if (fresh && fresh.ok) cache.put('./index.html', fresh.clone());
        return fresh;
      } catch {
        const cache = await caches.open(CACHE);
        return (await cache.match('./index.html')) || (await cache.match('./')) || Response.error();
      }
    })());
    return;
  }

  // Всё остальное: сначала кеш. Картинка из кеша не ходит в сеть вовсе.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req);
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    } catch {
      return hit || Response.error();
    }
  })());
});

// Первый запуск проходит без service worker: страница ещё не под его контролем.
// Поэтому сразу после старта она присылает список картинок — складываем их в кеш
// заранее, чтобы уже второй запуск шёл целиком с диска.
self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type !== 'warm' || !Array.isArray(data.urls)) return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const queue = data.urls.slice(0, 400);
    const worker = async () => {
      while (queue.length) {
        const url = queue.shift();
        try {
          if (await cache.match(url)) continue;
          const res = await fetch(url);
          if (res && res.ok) await cache.put(url, res.clone());
        } catch { /* недоступный файл не должен ломать прогрев */ }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
  })());
});

// Кнопка «обновить» может попросить выкинуть старый кеш
self.addEventListener('message', (event) => {
  if (event.data !== 'clear-cache') return;
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(PREFIX)).map((key) => caches.delete(key)));
  })());
});
