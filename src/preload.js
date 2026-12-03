// Предзагрузка картинок интерфейса.
//
// Раньше картинки приходили по мере надобности: открываешь инвентарь — ячейки
// заполняются одна за другой, и это выглядит как недогруженная игра. Здесь все
// адреса собираются заранее — из данных (предметы, биомы) и из стилей (иконки
// кита) — и отдаются браузеру с прогрессом на заставке.
//
// Файл намеренно не трогает DOM на верхнем уровне: списки адресов можно
// посчитать и в проверках из node, а загрузка начинается только в браузере.

import { SLOTS, slotItems, itemArt, itemSkin } from './equipment.js';

// Все картинки предметов: арт ячейки и скин для ядра-шара (без прозрачных углов).
// Это самое заметное «моргание»: инвентарь и сумка показывают именно их.
export function itemImageUrls() {
  const urls = [];
  for (const slot of SLOTS) {
    for (const item of slotItems(slot)) {
      const art = itemArt(item);
      if (art) urls.push(art);
      // Скин нужен только ядру: он натягивается на шар внутри слизня
      // (src/coreItem.js). У шлема, очков, рукава и пояса «-skin» — это лишь имя
      // набора в ключе сета: их 15 файлов на 2.5 МБ никогда не показываются,
      // поэтому в предзагрузку не идут.
      if (slot.id === 'core') {
        const skin = itemSkin(item);
        if (skin) urls.push(skin);
      }
    }
  }
  return [...new Set(urls)];
}

// Иконки кита: берём ровно те, что подключены стилями, а не весь каталог.
// Так предзагрузка не тянет лишние мегабайты «нарисованного в запас».
export function cssImageUrls(doc = typeof document === 'undefined' ? null : document) {
  if (!doc) return [];
  const urls = new Set();
  for (const sheet of doc.styleSheets) {
    let rules = null;
    try { rules = sheet.cssRules; } catch { continue; }   // чужая таблица — пропускаем
    if (!rules) continue;
    for (const rule of rules) {
      const text = rule.cssText || '';
      for (const m of text.matchAll(/url\(["']?([^"')]+\.(?:png|jpe?g|webp))["']?\)/gi)) {
        try { urls.add(new URL(m[1], sheet.href || doc.baseURI).href); } catch { /* мусорный путь */ }
      }
    }
  }
  return [...urls];
}

// Иконки состояний из разметки (data-icon -> icons/<name>.png)
export function iconImageUrls(doc = typeof document === 'undefined' ? null : document, base = './') {
  if (!doc) return [];
  const names = new Set();
  for (const el of doc.querySelectorAll('img[data-icon]')) names.add(el.dataset.icon);
  return [...names].map((n) => `${base}icons/${n}.png`);
}

// Грузим пачками: слишком много параллельных запросов на мобильном только мешает.
export async function preloadImages(urls, { onProgress = null, concurrency = 6 } = {}) {
  const queue = [...new Set((urls || []).filter(Boolean))];
  const total = queue.length;
  let done = 0;
  const tick = () => {
    done += 1;
    if (onProgress) onProgress(done, total);
  };
  const load = (url) => new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => { tick(); resolve(); };
    img.onerror = () => { tick(); resolve(); };   // битая картинка не должна вешать заставку
    img.src = url;
  });
  const workers = Array.from({ length: Math.min(Math.max(1, concurrency), total) }, async () => {
    while (queue.length) await load(queue.shift());
  });
  await Promise.all(workers);
  return { total, done };
}
