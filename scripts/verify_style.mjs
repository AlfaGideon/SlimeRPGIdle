// Единый визуальный стиль интерфейса: палитра, радиусы и «пергамент» заданы токенами.
// node scripts/verify_style.mjs
//
// Панели, чипы и тосты рисовались каждый своей копией градиента и своими литералами —
// из-за этого блоки «плыли» по оттенку и скруглению. Тест держит стиль в одном месте.

import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync('src/style.css', 'utf8');
const rootEnd = css.indexOf('}', css.indexOf(':root {'));
const root = css.slice(0, rootEnd + 1);
const body = css.slice(rootEnd + 1);
const ok = [];
const check = (name, fn) => { fn(); ok.push(name); };

const tokens = new Map();
for (const m of root.matchAll(/--([a-z-]+):\s*([^;]+);/g)) tokens.set(m[1], m[2].trim());

check('палитра задана токенами, а не литералами по файлу', () => {
  assert.ok(tokens.size >= 15, `токенов в :root: ${tokens.size}`);
  const colorTokens = [...tokens.entries()].filter(([, v]) => /^#[0-9a-f]{3,8}$/i.test(v));
  assert.ok(colorTokens.length >= 8, 'основные цвета вынесены в переменные');
  for (const [name, value] of colorTokens) {
    const inBody = body.match(new RegExp(value, 'ig'));
    assert.equal(inBody, null, `цвет ${value} (${name}) не должен встречаться литералом ниже :root`);
  }
});

check('пергамент у всех блоков один', () => {
  assert.ok(tokens.has('parch-grad'), 'градиент пергамента — токен --parch-grad');
  const uses = (body.match(/var\(--parch-grad\)/g) || []).length;
  assert.ok(uses >= 5, `градиент переиспользуется в ${uses} блоках`);
  assert.equal(/linear-gradient\(180deg,\s*var\(--parch\),\s*var\(--parch-dark\)\)/.test(body), false,
    'нигде не осталось копии градиента');
});

check('скругления берутся из токенов', () => {
  for (const name of ['r-sm', 'r-md', 'r-lg', 'r-xl']) assert.ok(tokens.has(name), `есть токен --${name}`);
  const hard = [...body.matchAll(/border-radius:\s*(\d+)px/g)].map((m) => m[1]);
  assert.deepEqual(hard, [], `жёсткие радиусы остались: ${hard.join(', ')}`);
});

check('один шрифт на весь интерфейс', () => {
  const families = new Set([...body.matchAll(/font-family:\s*([^;]+);/g)].map((m) => m[1].trim()));
  assert.deepEqual([...families], ['var(--font)'], `разные шрифты: ${[...families].join(' | ')}`);
});

check('панели собраны одним набором классов', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  // ни одного инлайнового цвета/фона в разметке — всё через классы
  assert.equal(/style="[^"]*(color|background|border)\s*:/i.test(html), false, 'в разметке нет инлайновых цветов');
  const sheets = (html.match(/class="sheet[^"]*"/g) || []).length;
  assert.ok(sheets >= 1, 'нижние листы на месте');
});

console.log(ok.map((n) => 'ok: ' + n).join('\n'));
console.log(`OK: визуальный стиль — ${ok.length} проверок пройдено`);
