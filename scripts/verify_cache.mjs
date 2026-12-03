// Офлайн-кеш игры.
// node scripts/verify_cache.mjs
//
// GitHub Pages отдаёт файлы с коротким Cache-Control, поэтому браузер каждый раз
// переспрашивает сервер — со стороны игрока это выглядит как «картинки снова грузятся».
// Проверка держит service worker: он кеширует картинки и модели и не трогает
// version.json, по которому проверяются обновления.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ok = [];
const pending = [];
const check = (name, fn) => {
  const out = fn();
  if (out && typeof out.then === 'function') { pending.push(out.then(() => ok.push(name))); return; }
  ok.push(name);
};

const swPath = 'public/sw.js';
const sw = fs.existsSync(swPath) ? fs.readFileSync(swPath, 'utf8') : '';
const main = fs.readFileSync('src/main.js', 'utf8');

check('service worker лежит в public и попадает в сборку', () => {
  assert.ok(sw.length > 500, 'public/sw.js есть');
  assert.ok(/self\.addEventListener\('install'/.test(sw), 'есть install');
  assert.ok(/self\.addEventListener\('activate'/.test(sw), 'есть activate');
  assert.ok(/self\.addEventListener\('fetch'/.test(sw), 'есть fetch');
  assert.ok(/self\.addEventListener\('message'/.test(sw), 'есть message');
});

check('картинки и модели отдаются из кеша, страница — сначала из сети', () => {
  assert.match(sw, /req\.mode === 'navigate'/, 'переходы обрабатываются отдельно');
  const nav = sw.slice(sw.indexOf("req.mode === 'navigate'"), sw.indexOf('// Всё остальное'));
  assert.match(nav, /await fetch\(req\)/, 'страница берётся из сети');
  assert.match(nav, /cache\.match\('\.\/index\.html'\)/, 'и есть запасная копия в кеше');
  const rest = sw.slice(sw.indexOf('// Всё остальное'));
  assert.match(rest, /const hit = await cache\.match\(req\)/, 'остальное сначала из кеша');
  assert.ok(rest.indexOf('cache.match(req)') < rest.indexOf('await fetch(req)'),
    'кеш проверяется раньше сети');
});

check('version.json никогда не кешируется', () => {
  assert.match(sw, /NETWORK_ONLY/, 'есть список адресов только из сети');
  assert.match(sw, /version\\\.json/, 'в нём version.json');
  const guard = sw.slice(sw.indexOf('NETWORK_ONLY.some'), sw.indexOf('NETWORK_ONLY.some') + 120);
  assert.match(guard, /return;/, 'такие запросы уходят мимо service worker');
  // сам файл версии на месте и обновляется сборкой
  const version = JSON.parse(fs.readFileSync('public/version.json', 'utf8'));
  assert.ok(Number.isFinite(version.build), 'в version.json есть номер сборки');
});

check('старый кеш удаляется, чужие хосты не кешируются', () => {
  assert.match(sw, /caches\.keys\(\)/, 'кеши перечисляются');
  assert.match(sw, /key !== CACHE/, 'прошлые версии отличаются от текущей');
  assert.match(sw, /caches\.delete\(key\)/, 'и удаляются');
  assert.match(sw, /url\.origin !== self\.location\.origin/, 'запросы на другие хосты не трогаем');
  assert.match(sw, /self\.skipWaiting\(\)/, 'новая версия включается сразу');
  assert.match(sw, /self\.clients\.claim\(\)/, 'и забирает уже открытые страницы');
});

check('регистрация: только в собранной игре и по правильному адресу', () => {
  assert.match(main, /'serviceWorker' in navigator/, 'проверяем поддержку');
  assert.match(main, /import\.meta\.env\.PROD/, 'в дев-сервере не включаем');
  assert.match(main, /register\(new URL\('sw\.js', document\.baseURI\)/, 'адрес считается от страницы (Pages в подпапке)');
  assert.match(main, /scope: '\.\/'/, 'область — вся игра');
  // падение регистрации не должно ломать запуск
  assert.match(main, /catch\(\(e\) => console\.warn\('офлайн-кеш не включился/, 'ошибка не критична');
});

check('первый запуск прогревает кеш списком картинок', () => {
  // страница не под контролем service worker, поэтому кеш наполняется сообщением
  assert.match(sw, /data\.type !== 'warm'/, 'service worker принимает прогрев');
  assert.match(sw, /cache\.put\(url, res\.clone\(\)\)/, 'и складывает файлы в кеш');
  assert.match(main, /postMessage\(\{ type: 'warm', urls: imageUrls \}\)/, 'страница присылает список');
  // прогрев не должен задерживать запуск игры
  const after = main.slice(main.indexOf("postMessage({ type: 'warm'"));
  assert.ok(main.indexOf("imagesReady.then(") < main.indexOf("postMessage({ type: 'warm'"),
    'прогрев идёт после загрузки картинок');
  assert.ok(after.length > 0, 'код прогрева на месте');
});

check('кеш не мешает проверке обновлений', () => {
  const updater = fs.readFileSync('src/updater.js', 'utf8');
  // перезагрузка игры идёт с новым адресом — значит переход всегда идёт в сеть
  assert.match(updater, /searchParams\.set\('v'/, 'перезагрузка обновляет адрес');
  assert.match(sw, /try \{\s*const fresh = await fetch\(req\)/, 'переход всё равно сначала идёт в сеть');
});

check('service worker действительно кеширует: прогон в песочнице', async () => {
  const listeners = {};
  const store = new Map();
  let fetches = 0;
  const key = (r) => (typeof r === 'string' ? r : r.url);
  const cache = {
    match: async (r) => store.get(key(r)),
    put: async (r, res) => { store.set(key(r), res); },
    add: async (u) => { store.set(u, { ok: true }); },
  };
  const sandbox = {
    URL,
    console,
    Response: { error: () => ({ ok: false, error: true }) },
    fetch: async (req) => {
      fetches += 1;
      const url = key(req);
      return { ok: true, url, clone() { return { ok: true, url }; } };
    },
    caches: {
      open: async () => cache,
      keys: async () => ['slime-v1'],
      delete: async () => true,
    },
    self: {
      addEventListener: (type, fn) => { listeners[type] = fn; },
      skipWaiting: async () => {},
      clients: { claim: async () => {} },
      location: { origin: 'https://game.test' },
    },
  };
  vm.runInNewContext(sw, sandbox);

  const run = (request) => new Promise((resolve) => {
    listeners.fetch({ request, respondWith: (p) => resolve(p) });
  });

  // 1) картинка: первый раз из сети, второй — уже из кеша
  const img = { method: 'GET', url: 'https://game.test/items/cap.png', mode: 'no-cors' };
  await run(img);
  const afterFirst = fetches;
  const cached = await run(img);
  assert.equal(fetches, afterFirst, 'второй запрос картинки не идёт в сеть');
  assert.ok(cached && cached.url.endsWith('cap.png'), 'отдаётся сохранённая картинка');

  // 2) version.json всегда идёт в сеть и не кешируется
  const before = fetches;
  const versionEvent = { request: { method: 'GET', url: 'https://game.test/version.json', mode: 'no-cors' }, respondWith: () => { throw new Error('version.json не должен перехватываться'); } };
  listeners.fetch(versionEvent);
  assert.equal(fetches, before, 'version.json ушёл мимо кеша (fetch не вызывали мы)');

  // 3) чужой хост не перехватывается
  listeners.fetch({ request: { method: 'GET', url: 'https://api.github.com/x', mode: 'no-cors' }, respondWith: () => { throw new Error('чужой хост не наш'); } });

  // 4) страница: переход идёт в сеть и обновляет копию в кеше
  const nav = { method: 'GET', url: 'https://game.test/', mode: 'navigate' };
  const page = await run(nav);
  assert.ok(page && page.ok, 'переход по странице отдан');
  assert.ok(store.has('./index.html'), 'копия страницы сохранена для офлайна');
});

await Promise.all(pending);
console.log(ok.map((n) => 'ok: ' + n).join('\n'));
console.log(`OK: офлайн-кеш — ${ok.length} проверок пройдено`);
