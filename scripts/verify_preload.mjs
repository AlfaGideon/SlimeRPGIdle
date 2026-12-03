// Предзагрузка картинок.
// node scripts/verify_preload.mjs
//
// Игра открывала инвентарь полупустым: картинки приходили по одной, и ячейки
// «дорисовывались» на глазах. Проверка держит три вещи: список адресов собирается
// из данных (а не руками), все файлы существуют, и заставка ждёт предзагрузку.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { itemImageUrls, cssImageUrls, iconImageUrls, preloadImages } from '../src/preload.js';
import { SLOTS, slotItems, ART_PENDING } from '../src/equipment.js';

const ok = [];
const check = (name, fn) => { fn(); ok.push(name); };

check('список картинок предметов собирается из данных', () => {
  const urls = itemImageUrls();
  const expected = SLOTS.reduce((n, slot) => n + slotItems(slot).length, 0);
  assert.ok(expected >= 20, `предметов в игре: ${expected}`);
  assert.ok(urls.length >= expected, `адресов ${urls.length} при ${expected} предметах — есть и скины ядра`);
  assert.equal(new Set(urls).size, urls.length, 'адреса не повторяются');
  // каждый предмет, у которого нарисован арт, попал в список
  let missing = 0;
  for (const slot of SLOTS) {
    for (const item of slotItems(slot)) {
      if (!item.art || ART_PENDING.has(item.id)) continue;
      if (!urls.includes(`./${item.art}`)) missing += 1;
    }
  }
  assert.equal(missing, 0, `не в списке предзагрузки: ${missing}`);

  // скин ядра-шара: у вещей ячейки «ядро» он обязан быть в списке, иначе на сфере
  // на секунду появляются чёрные углы прозрачности. У остальных ячеек «-skin» —
  // это только имя набора в ключе сета, такой файл в игре не показывается.
  const skinMissing = [];
  const skinExtra = [];
  for (const slot of SLOTS) {
    for (const item of slotItems(slot)) {
      if (!item.art || ART_PENDING.has(item.id)) continue;
      const skin = `./${item.art.replace(/\.png$/, '-skin.png')}`;
      const onDisk = `public/${skin.slice(2)}`;
      const listed = urls.includes(skin);
      if (slot.id === 'core' && fs.existsSync(onDisk) && !listed) skinMissing.push(skin);
      if (slot.id !== 'core' && listed) skinExtra.push(skin);
    }
  }
  assert.deepEqual(skinMissing, [], `скины ядра не в списке: ${skinMissing.join(', ')}`);
  assert.deepEqual(skinExtra, [], `лишние скины в предзагрузке: ${skinExtra.slice(0, 4).join(', ')}`);
});


check('все адреса предзагрузки существуют на диске', () => {
  const urls = itemImageUrls();
  const absent = urls.filter((u) => !fs.existsSync(`public/${u.replace(/^\.\//, '')}`));
  assert.deepEqual(absent, [], `нет файлов: ${absent.slice(0, 5).join(', ')}`);
  // суммарный вес: предзагрузка не должна незаметно вырасти в сотни мегабайт
  const bytes = urls.reduce((sum, u) => sum + fs.statSync(`public/${u.replace(/^\.\//, '')}`).size, 0);
  assert.ok(bytes < 40 * 1024 * 1024, `картинки предметов весят ${(bytes / 1048576).toFixed(1)} МБ`);
});

check('иконки кита и разметки тоже в списке', () => {
  // китовые картинки берём из стилей: ровно те, что подключены, без «нарисованного в запас»
  assert.ok(typeof cssImageUrls === 'function' && typeof iconImageUrls === 'function', 'обе функции есть');
  const src = fs.readFileSync('src/preload.js', 'utf8');
  assert.ok(/\.styleSheets/.test(src), 'иконки кита берутся из таблиц стилей');
  assert.ok(/data-icon/.test(src), 'иконки состояния берутся из разметки');
  // без браузера функции обязаны молча вернуть пусто, а не упасть
  assert.deepEqual(cssImageUrls(null), [], 'нет документа — нет списка');
  assert.deepEqual(iconImageUrls(null), [], 'нет документа — нет иконок');
});

check('заставка ждёт предзагрузку, но не дольше отведённого времени', () => {
  const main = fs.readFileSync('src/main.js', 'utf8');
  assert.match(main, /preloadImages\(/, 'предзагрузка запускается при старте');
  assert.match(main, /itemImageUrls\(\)/, 'картинки предметов в списке');
  assert.match(main, /cssImageUrls\(\)/, 'иконки кита в списке');
  assert.match(main, /iconImageUrls\(document/, 'иконки разметки в списке');
  assert.match(main, /BOOT_IMAGE_WAIT/, 'есть предел ожидания на заставке');
  assert.match(main, /Promise\.all\(\[assetsReady, imagesOrTimeout\]\)/,
    'заставка скрывается, когда готовы модели и картинки');
});

check('загрузка идёт пачками и не падает на битой картинке', () => {
  const src = fs.readFileSync('src/preload.js', 'utf8');
  assert.match(src, /concurrency/, 'есть ограничение параллельных запросов');
  assert.match(src, /img\.onerror/, 'битая картинка не вешает заставку');
  assert.match(src, /new Set\(\(urls \|\| \[\]\)\.filter\(Boolean\)\)/, 'адреса чистятся от пустых и повторов');
  assert.equal(typeof preloadImages, 'function');
});

console.log(ok.map((n) => 'ok: ' + n).join('\n'));
console.log(`OK: предзагрузка картинок — ${ok.length} проверок пройдено`);
