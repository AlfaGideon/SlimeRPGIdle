#!/usr/bin/env node
// Канон UI-кита: одна стилистика у всех элементов, а не «как нарисовалось».
//
// Проверка ловит именно те расхождения, из-за которых кит выглядит собранным из
// разных игр:
//   • знак (glyph) с плашкой под ним — стрелка влево в квадрате против голой вправо;
//   • медальон не круглый — круглая кнопка на квадратной подложке;
//   • розовая кайма от мадженты на краях (плохо вырезано);
//   • файл больше 512 px или пустой;
//   • зеркальные пары (mirror_of) не совпадают попиксельно.
//
// Элемент, нарисованный до канона, помечается в kit.json полем `redraw: "<причина>"`
// — тогда он идёт в очередь на перерисовку, а проверка остаётся зелёной. Как только
// картинку перерисовали по канону, флаг надо снять: иначе проверка упадёт.
//
//   node scripts/verify_kit_consistency.mjs          — проверка
//   node scripts/verify_kit_consistency.mjs --fix-fR — список расхождений без падения
import fs from 'node:fs';
import path from 'node:path';

import { decodePng, alphaAt } from './png.mjs';

const ROOT = process.cwd();
const KIT = path.join(ROOT, 'src/ui/kit');
const PLAN = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/ui-kit/kit.json'), 'utf8'));

const MAX_SIDE = 512;
const PLATE_FILL = 0.75;   // больше — под знаком уже плашка, а не сам знак
const PLATE_CORNER = 0.2;  // плотный угол = прямоугольная подложка
const ROUND_CORNER = 0.15; // у медальона углы кадра должны быть пустыми
const FRINGE_MAX = 0.03;   // доля пикселей с маджентым ореолом

const errors = [];
const fail = (id, msg) => errors.push(`${id}: ${msg}`);
// --stamp: проставить `redraw` всем расхождениям (для старых элементов кита).
// Снимает флаги только человек: проверка специально не умеет «самолечение»,
// иначе устаревший флаг никто не заметит.
const STAMP = process.argv.includes('--stamp');
const stamped = [];

function stats(img) {
  let opaque = 0;
  let fringe = 0;
  const total = img.width * img.height;
  for (let i = 0; i < total; i += 1) {
    const o = i * 4;
    if (img.rgba[o + 3] < 128) continue;
    opaque += 1;
    const r = img.rgba[o];
    const g = img.rgba[o + 1];
    const b = img.rgba[o + 2];
    if (Math.min(r, b) - g > 60) fringe += 1;
  }
  const corners = [alphaAt(img, 0.02, 0.02), alphaAt(img, 0.98, 0.02),
    alphaAt(img, 0.02, 0.98), alphaAt(img, 0.98, 0.98)];
  return {
    fill: opaque / total,
    fringe: opaque ? fringe / opaque : 0,
    corner: Math.max(...corners),
  };
}

// Что не так с формой элемента (пусто — канон соблюдён).
function formProblems(it, img, s) {
  const bad = [];
  if (it.form === 'glyph' && (s.fill > PLATE_FILL || s.corner > PLATE_CORNER)) {
    bad.push(`под знаком плашка (заливка ${s.fill.toFixed(2)}, угол ${s.corner.toFixed(2)})`);
  }
  if (it.form === 'medallion' && s.corner > ROUND_CORNER) {
    bad.push(`медальон не круглый (угол ${s.corner.toFixed(2)})`);
  }
  if (s.fringe > FRINGE_MAX) {
    bad.push(`розовая кайма ${(s.fringe * 100).toFixed(1)}%`);
  }
  // Пропорции важны у рамок: вертикальная рама сцены, сгенерированная «широкой»,
  // на экране превращается в щель. Знаки и иконки не проверяем — их обрезает по
  // содержимому cut_ui_kit.py, и «квадрат» там относится к кадру генерации.
  if (it.form === 'frame' && it.shape === 'tall' && img.height / img.width < 1.15) {
    bad.push(`вертикальная рама вышла широкой (${img.width}×${img.height})`);
  }
  if (it.form === 'frame' && it.shape === 'wide' && img.width / img.height < 1.5) {
    bad.push(`горизонтальная рама вышла квадратной (${img.width}×${img.height})`);
  }
  if (img.width > MAX_SIDE || img.height > MAX_SIDE) {
    bad.push(`больше ${MAX_SIDE} px (${img.width}×${img.height})`);
  }
  return bad;
}

const images = new Map();
for (const it of PLAN.items) {
  const file = path.join(KIT, `${it.id}.png`);
  if (!fs.existsSync(file)) continue;
  const img = decodePng(fs.readFileSync(file));
  images.set(it.id, img);
  if (!img.width || !img.height) fail(it.id, 'пустая картинка');
  const s = stats(img);
  const problems = formProblems(it, img, s);
  if (problems.length && !it.redraw && STAMP) stamped.push({ it, problems });
  if (problems.length && !it.redraw && !STAMP) {
    fail(it.id, `${problems.join('; ')} — перерисуй по канону или пометь "redraw" в kit.json`);
  }
  if (!problems.length && it.redraw) {
    fail(it.id, 'флаг "redraw" устарел: элемент уже по канону, сними его');
  }
}

// Производные пары: второй элемент обязан быть точным поворотом/отражением первого.
const OPS = {
  'flip-x': (x, y, w) => [w - 1 - x, y],
  'flip-y': (x, y, w, h) => [x, h - 1 - y],
  'rotate-180': (x, y, w, h) => [w - 1 - x, h - 1 - y],
};
for (const it of PLAN.items) {
  if (!it.derive_from) continue;
  const src = images.get(it.derive_from);
  const dst = images.get(it.id);
  if (!src || !dst) {
    fail(it.id, `нет файла производной или исходника ${it.derive_from}`);
    continue;
  }
  if (it.derive_op === 'overlay') {
    // накладка: вне центральной области картинка обязана совпадать с основой
    if (src.width !== dst.width || src.height !== dst.height) {
      fail(it.id, `размер накладки не совпал с основой ${it.derive_from}`);
      continue;
    }
    let bad = 0;
    for (let y = 0; y < src.height; y += 2) {
      for (let x = 0; x < src.width; x += 2) {
        const fx = Math.abs(x / src.width - 0.5);
        const fy = Math.abs(y / src.height - 0.5);
        if (fx < 0.32 && fy < 0.32) continue;
        const o = (y * src.width + x) * 4;
        if (Math.abs(src.rgba[o] - dst.rgba[o]) > 24
          || Math.abs(src.rgba[o + 3] - dst.rgba[o + 3]) > 8) bad += 1;
      }
    }
    if (bad > src.width * src.height * 0.002) {
      fail(it.id, `основа отличается от ${it.derive_from} вне знака: ${bad} px`);
    }
    continue;
  }
  // Операнды могут идти цепочкой (flip-x+dim): геометрию проверяем попиксельно,
  // а затемнение (dim) — только по силе: оно не должно двигать силуэт.
  const chain = (it.derive_op || 'flip-x').split('+').map((x) => x.trim());
  const geometry = chain.filter((x) => x !== 'dim');
  const dimmed = chain.includes('dim');
  if (geometry.length !== 1) {
    fail(it.id, `ожидалась одна геометрическая операция, получено ${geometry.join('+')}`);
    continue;
  }
  const op = OPS[geometry[0]];
  if (!op) {
    fail(it.id, `неизвестная операция ${geometry[0]}`);
    continue;
  }
  if (src.width !== dst.width || src.height !== dst.height) {
    fail(it.id, `размер не совпал с ${it.derive_from}`
      + ` (${dst.width}×${dst.height} против ${src.width}×${src.height})`);
    continue;
  }
  let diff = 0;
  let lumSrc = 0;
  let lumDst = 0;
  const opDim = dimmed;
  for (let y = 0; y < src.height; y += 1) {
    for (let x = 0; x < src.width; x += 1) {
      const [sx, sy] = op(x, y, src.width, src.height);
      const a = (sy * src.width + sx) * 4;
      const b = (y * src.width + x) * 4;
      if (Math.abs(src.rgba[a + 3] - dst.rgba[b + 3]) > 8) diff += 1;
      else if (!opDim && src.rgba[a + 3] > 128 && Math.abs(src.rgba[a] - dst.rgba[b]) > 24) diff += 1;
    }
  }
  if (diff > src.width * src.height * 0.002) {
    fail(it.id, `не ${it.derive_op} от ${it.derive_from}: ${diff} px расходятся`);
  }
  if (opDim) {
    // «выключенное» состояние обязано быть темнее исходного, иначе переключатель врёт
    for (let i = 0; i < src.width * src.height; i += 1) {
      const o = i * 4;
      if (src.rgba[o + 3] < 128) continue;
      lumSrc += src.rgba[o] + src.rgba[o + 1] + src.rgba[o + 2];
      lumDst += dst.rgba[o] + dst.rgba[o + 1] + dst.rgba[o + 2];
    }
    if (!(lumDst < lumSrc * 0.95)) {
      fail(it.id, `состояние «выкл» не притушено (${(lumDst / lumSrc).toFixed(3)} от исходного)`);
    }
  }
}

// ---------- старые версии не возвращаются ----------
// Правило проекта: элемент заменяется НА МЕСТЕ (тот же id и путь). Копий «старой
// версии» в репозитории быть не должно — иначе при откате, пересборке или отключении
// фичи на экран вернётся дореестровый артефакт. Проверяем то, что может его вернуть.
const legacyErrors = [];

// 1. Ни одного элемента со старой версией в реестре: старый кит закрыт целиком.
const stillV1 = PLAN.items.filter((it) => it.v === 1).map((it) => it.id);
if (stillV1.length) {
  legacyErrors.push(`в реестре снова появились v1: ${stillV1.join(', ')} — элемент `
    + 'перерисовывается на месте, а не копией старой версии');
}

// 2. Файлы-копии в проекте: _v1, _old, _copy, _bak, .orig, ~, backup.
const LEGACY_NAME = /(_v1|_old|_copy|_bak|\.orig$|~$|backup)/i;
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'android', '.venv-img', 'ui-src']);
function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}
const legacyFiles = walk(path.join(ROOT, 'src'), [])
  .concat(walk(path.join(ROOT, 'public'), []))
  .concat(walk(path.join(ROOT, 'docs/ui-kit'), []))
  .filter((f) => LEGACY_NAME.test(path.basename(f)))
  .map((f) => path.relative(ROOT, f));
if (legacyFiles.length) {
  legacyErrors.push(`файлы-копии старой версии: ${legacyFiles.join(', ')} — удали, `
    + 'элемент живёт по одному пути');
}

// 3. У производных не должно быть исходника в ui-src: следующий прогон cut_ui_kit.py
//    перерисовал бы старую картинку поверх производной.
const derived = PLAN.items.filter((it) => it.derive_from);
const resurrect = derived.filter((it) => fs.existsSync(path.join(ROOT, 'ui-src', `${it.id}.png`)))
  .map((it) => it.id);
if (resurrect.length) {
  legacyErrors.push(`исходники производных в ui-src: ${resurrect.join(', ')} — `
    + '`npm run kit:purge` удалит их, иначе cut_ui_kit.py вернёт старый рисунок');
}

if (legacyErrors.length) {
  for (const e of legacyErrors) console.log(`  ✗ ${e}`);
  throw new Error(`старые версии: ${legacyErrors.length} проблем`);
}

if (STAMP) {
  for (const { it, problems } of stamped) {
    it.redraw = problems.map((x) => x.replace(/ \(.*\)$/, '')).join('; ');
    console.log(`  ⟳ ${it.id} — ${it.redraw}`);
  }
  if (stamped.length) {
    const file = path.join(ROOT, 'docs/ui-kit/kit.json');
    fs.writeFileSync(file, `${JSON.stringify(PLAN, null, 2)}\n`, 'utf8');
    console.log(`Записано: docs/ui-kit/kit.json — помечено ${stamped.length} элементов`);
  } else {
    console.log('Помечать нечего: все нарисованные элементы уже по канону или уже помечены.');
  }
  process.exit(0);
}

if (errors.length) {
  for (const e of errors) console.log(`  ✗ ${e}`);
  throw new Error(`канон кита: ${errors.length} расхождений`);
}
const checked = images.size;
const debt = PLAN.items.filter((it) => it.redraw).length;
console.log(`OK: канон кита — ${checked} файлов, ${debt} в очереди на перерисовку`);
