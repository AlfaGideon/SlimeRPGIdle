#!/usr/bin/env node
// Реестр UI-кита: что уже нарисовано, что подключено, что генерировать следующим.
//
//   node scripts/kit_status.mjs            — сводка по группам и партиям
//   node scripts/kit_status.mjs --next     — следующая партия из 10 с готовыми промптами
//   node scripts/kit_status.mjs --batch 3  — конкретная партия (нумерация с 1)
//   node scripts/kit_status.mjs --list     — полный список с пометками
//   node scripts/kit_status.mjs --write    — переписать docs/ui-kit-plan.md
//   node scripts/kit_status.mjs --json     — то же в JSON (для других агентов)
//
// План лежит в docs/ui-kit/kit.json, стандарт генерации — docs/ui-kit/README.md.
// Скрипт ничего не генерирует: он даёт агенту ровно 10 промптов и пути, а картинки
// потом вырезаются `python3 scripts/cut_ui_kit.py`.

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const PLAN = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/ui-kit/kit.json'), 'utf8'));
const KIT = path.join(ROOT, 'src/ui/kit');
const BATCH = 10;

// ---------- стиль: один и тот же текст для всех элементов ----------
const BASE = 'Hand-painted 2D asset for a fantasy mobile RPG interface: '
  + 'dark walnut wood and brown leather with an ornate antique-gold bevel, warm candle-like highlights, '
  + 'crisp beveled edges, subtle inner shadow, front view, centred, no perspective.';
const TECH = 'Isolated on a perfectly uniform flat magenta #FF00FF background: no drop shadow, '
  + 'no glow outside the object, no reflection, no text, no letters, no numbers, no watermark; '
  + 'the whole element fits inside the image with a magenta margin on all sides.';
const SHAPE = {
  square: 'Square proportions.',
  wide: 'Very wide and short proportions.',
  tall: 'Tall vertical proportions.',
};

// ---------- состояние ----------
const sources = ['src/style.css', 'index.html']
  .concat(fs.readdirSync(path.join(ROOT, 'src')).filter((f) => f.endsWith('.js')).map((f) => `src/${f}`))
  .map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8'))
  .join('\n');

const items = PLAN.items.map((it, order) => {
  const file = path.join(KIT, `${it.id}.png`);
  const exists = fs.existsSync(file);
  const wired = new RegExp(`ui/kit/${it.id}\\.png`).test(sources);
  return { ...it, order, exists, wired };
});

const missing = items.filter((it) => !it.exists);
const done = items.filter((it) => it.exists);
const spare = done.filter((it) => !it.wired);
// v2 — по новому стандарту (docs/ui-kit/README.md), v1 — старый кит до реестра
const v2 = items.filter((it) => it.v === 2);
const v2done = v2.filter((it) => it.exists);
const legacy = items.filter((it) => it.v === 1);

// Партии: сначала приоритет 0, внутри — порядок из плана; по 10 штук.
// Старый кит (v1) стоит на экранах прямо сейчас, поэтому его замену рисуем раньше
// новых элементов: игрок видит разницу сразу, а не «когда-нибудь».
const needsWork = (it) => !it.exists || it.v === 1;
const ordered = [...items].sort((a, b) => ((a.v === 1 ? 0 : 1) - (b.v === 1 ? 0 : 1))
  || (a.p - b.p) || (a.order - b.order));
const batches = [];
for (let i = 0; i < ordered.length; i += BATCH) batches.push(ordered.slice(i, i + BATCH));

const promptOf = (it) => [BASE, it.subject + '.', SHAPE[it.shape] || SHAPE.square, TECH].join(' ');

function batchNumber(it) {
  return batches.findIndex((b) => b.some((x) => x.id === it.id)) + 1;
}

function printBatch(n, onlyTodo = false) {
  const list = batches[n - 1];
  if (!list) {
    console.log(`Партии ${n} нет: всего ${batches.length}.`);
    return;
  }
  const todo = onlyTodo ? list.filter(needsWork) : list;
  console.log(`\nПартия ${n} из ${batches.length} — ${todo.length} элементов`
    + `${todo.length < list.length ? ` (в партии всего ${list.length}, часть уже готова)` : ''}\n`);
  todo.forEach((it, i) => {
    console.log(`${i + 1}) ${it.id} — ${it.title}${it.v === 1 && it.exists ? ' · ЗАМЕНА старого v1' : ''}`);
    console.log(`   группа: ${it.group} · приоритет: ${it.p} · куда: ${it.use || 'в запас'}`);
    console.log(`   файл: ui-src/${it.id}.png → src/ui/kit/${it.id}.png`);
    console.log(`   ПРОМПТ: ${promptOf(it)}\n`);
  });
  console.log('Дальше: сгенерировать каждую картинку отдельно в ui-src/<id>.png,');
  console.log('затем `python3 scripts/cut_ui_kit.py` и вписать элемент в CSS/разметку.');
}

const arg = process.argv[2] || '';

if (arg === '--json') {
  console.log(JSON.stringify({
    total: items.length,
    done: done.length,
    missing: missing.length,
    batches: batches.map((b, i) => ({
      n: i + 1,
      remaining: b.filter(needsWork).map((it) => it.id),
    replace: b.filter((it) => it.exists && it.v === 1).map((it) => it.id),
    })),
    items: items.map(({ id, title, group, p, exists, wired, use, slice }) => ({
      id, title, group, p, exists, wired, use, slice,
    })),
  }, null, 2));
} else if (arg === '--next' || arg === '--batch') {
  const n = arg === '--next'
    ? batches.findIndex((b) => b.some(needsWork)) + 1
    : Number(process.argv[3] || 1);
  printBatch(n, true);
} else if (arg === '--list') {
  for (const b of batches) {
    console.log(`\n— партия ${batches.indexOf(b) + 1} —`);
    for (const it of b) {
      const mark = it.v === 1 && it.exists
        ? '↻ заменить (v1)'
        : (it.exists ? (it.wired ? '✔ подключён' : '✔ нарисован, в запасе') : '· нужно');
      console.log(`  ${it.id.padEnd(22)} ${it.title.padEnd(26)} ${mark}`);
    }
  }
} else if (arg === '--write') {
  writePlan();
} else {
  const byGroup = new Map();
  for (const it of items) {
    const g = byGroup.get(it.group) || { total: 0, have: 0 };
    g.total += 1;
    if (it.exists) g.have += 1;
    byGroup.set(it.group, g);
  }
  console.log(`Новый стандарт (v2): ${v2done.length} из ${v2.length} нарисовано, `
    + `${v2.length - v2done.length} в плане.`);
  console.log(`Старый кит (v1, до реестра): ${legacy.length} элементов — стоят на экранах `
    + `и идут на замену первыми.`);
  console.log(`Партий по ${BATCH}: ${batches.length}. Следующая — `
    + `${batches.findIndex((b) => b.some(needsWork)) + 1}.`);
  console.log(`В запасе (нарисовано, но пока без места): ${spare.length}.`);
  console.log('\nпо группам:');
  for (const [g, v] of [...byGroup].sort((a, b) => b[1].total - a[1].total)) {
    console.log(`  ${g.padEnd(10)} ${String(v.have).padStart(3)} / ${String(v.total).padEnd(3)}`);
  }
  console.log('\nПодробно: node scripts/kit_status.mjs --list');
  console.log('Следующая партия с промптами: node scripts/kit_status.mjs --next');
}

// ---------- читаемый план ----------
function writePlan() {
  const lines = [];
  lines.push('# План UI-кита: элементы и партии');
  lines.push('');
  lines.push('Файл собран скриптом `node scripts/kit_status.mjs --write` из `docs/ui-kit/kit.json`.');
  lines.push('Руками не править: меняем `kit.json`, потом пересобираем.');
  lines.push('');
  lines.push(`**По новому стандарту (v2): нарисовано ${v2done.length} из ${v2.length}**, `
    + `осталось ${v2.length - v2done.length} — это ${Math.ceil((v2.length - v2done.length) / BATCH)} партий `
    + `по ${BATCH}.`);
  lines.push('');
  lines.push(`Старый кит (v1, нарисован до реестра): ${legacy.length} элементов. Они стоят на экранах, `
    + `поэтому их замена идёт ПЕРВОЙ — пока в партии есть \`v1 · заменить\`, новые элементы не начинаем.`);
  lines.push('');
  lines.push('Стандарт генерации и пайплайн — `docs/ui-kit/README.md`.');
  lines.push('');
  for (const [i, b] of batches.entries()) {
    const left = b.filter(needsWork).length;
    lines.push(`## Партия ${i + 1}${left ? '' : ' — готова'} (${b.length - left}/${b.length})`);
    lines.push('');
    lines.push('| элемент | название | группа | что генерируем | 9-slice | куда | статус |');
    lines.push('|---|---|---|---|---|---|---|');
    for (const it of b) {
      const status = it.v === 1 && it.exists
        ? 'заменить'
        : (it.exists ? (it.wired ? 'подключён' : 'в запасе') : 'нужно');
      const ver = it.v === 2 ? 'v2' : 'v1';
      lines.push(`| \`${it.id}\` | ${it.title} | ${it.group} | ${it.subject} | ${it.slice || '—'} `
        + `| ${it.use || 'в запас'} | ${ver} · ${status} |`);
    }
    lines.push('');
  }
  const out = path.join(ROOT, 'docs/ui-kit-plan.md');
  fs.writeFileSync(out, lines.join('\n'), 'utf8');
  console.log(`Записано: docs/ui-kit-plan.md (${batches.length} партий, ${items.length} элементов)`);
}
