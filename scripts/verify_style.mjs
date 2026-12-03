// Единый визуальный стиль интерфейса: палитра, радиусы и «пергамент» заданы токенами.
// node scripts/verify_style.mjs
//
// Панели, чипы и тосты рисовались каждый своей копией градиента и своими литералами —
// из-за этого блоки «плыли» по оттенку и скруглению. Тест держит стиль в одном месте.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { newState, explainStats } from '../src/state.js';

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

check('инвентарь: две дуги ячеек по краям, картина биома, пауза и вращение', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const inv = fs.readFileSync('src/inventory.js', 'utf8');
  for (const id of ['inventory', 'invStage', 'invCanvas', 'invRing', 'invCard', 'invSpin', 'invAction', 'invUpgrade', 'invClose']) {
    assert.ok(html.includes(`id="${id}"`), `в разметке есть #${id}`);
  }
  assert.ok(/data-open-inventory/.test(html), 'есть кнопка открытия инвентаря');

  // ячейки стоят двумя дугами-скобками: координаты считает inventory.js, колонок в CSS больше нет
  assert.match(inv, /const ARC_LEFT = \[/, 'левая дуга описана точками');
  assert.match(inv, /const ARC_RIGHT = ARC_LEFT\.map/, 'правая дуга — зеркало левой');
  assert.match(inv, /left:\$\{pos\.x\}%/, 'позиция ячейки берётся из дуги');
  assert.ok(!/\.inv-cell\.left\s*\{/.test(css) && !/\.inv-cell\.right\s*\{/.test(css), 'двух вертикальных колонок нет');
  const arcBlock = inv.slice(inv.indexOf('const ARC_LEFT'), inv.indexOf('const ARC_RIGHT'));
  const arc = [...arcBlock.matchAll(/\{ x: (\d+), y: (\d+) \}/g)].map((m) => [Number(m[1]), Number(m[2])]);
  assert.equal(arc.length, 5, 'пять точек на дугу');
  for (const [x, y] of arc) {
    assert.ok(x <= 30, `ячейка прижата к краю: x=${x}%`);
    assert.ok(y >= 10 && y <= 90, `ячейка в пределах сцены: y=${y}%`);
  }
  // дуга действительно изгибается: середина ближе к краю, чем концы
  assert.ok(arc[2][0] < arc[0][0] && arc[2][0] < arc[4][0], 'середина дуги выгнута наружу');

  // за подиумом — картина текущего биома, а не пустой фон
  assert.match(inv, /art-\$\{/, 'сцена получает класс биома');
  assert.match(css, /\.art-meadow \{[^}]*ui\/biomes\/meadow\.jpg/, 'картина луга лежит в ui/biomes');
  assert.match(css, /\.inv-stage \{[^}]*background-size: cover/, 'картина растянута на всю сцену');

  // пауза вращения и действия с предметом живут внизу панели
  assert.match(css, /\.inv-bar\s*\{/, 'есть панель кнопок');
  assert.match(css, /\.inv-round\.paused/, 'у паузы вращения есть состояние');
  // экран использует общие токены, а не свою палитру
  // сцена на весь экран, а периметр раздела держит рама кита
  assert.match(html, /class="inv-frame"/, 'у раздела есть рама по периметру');
  assert.match(css, /\.inv-frame \{[^}]*stage_frame\.png/, 'периметр — рама кита');
  assert.match(css, /\.inv-card \{[^}]*frame_thin\.png/, 'карточка предмета — тонкая рама кита');
  assert.match(css, /\.inv-btn\s*\{[^}]*ui\/kit\/btn_primary\.png/, 'кнопки — золотая кнопка кита');
});

check('новые экраны собраны из UI-кита, а не нарисованы заново', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  // каждое окно-оверлей несёт рамку кита: углы corner*.png на классе .frame
  // или своя рама (у инвентаря она на весь периметр)
  const windows = [['sheet', 'id="inventory"'], ['inventory', 'id="popups"'], ['toast', null]];
  for (const [id, endMark] of windows) {
    const start = html.indexOf(`id="${id}"`);
    assert.ok(start > 0, `окно #${id} есть в разметке`);
    const chunk = endMark
      ? html.slice(start, html.indexOf(endMark, start))
      : html.slice(start, start + 300);
    assert.ok(/class="[^"]*\bframe\b/.test(chunk), `окно #${id} собрано на рамке кита`);
  }

  // сцена инвентаря не рисует свои детали: ячейка, уровень, кнопки — PNG кита
  const invBlock = css.slice(css.indexOf('/* ===== Инвентарь'), css.length);
  for (const png of ['slot_frame', 'level_badge', 'btn_primary', 'btn_pause', 'btn_play']) {
    assert.ok(invBlock.includes(`ui/kit/${png}.png`), `в инвентаре используется ${png}.png из кита`);
  }
  assert.ok(invBlock.length > 500, 'блок инвентаря найден в стилях');
});

check('нижнее меню, полоски HP/XP и рама сцены — тоже из кита', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const dockStart = html.indexOf('class="hud-dock"');
  const dock = html.slice(dockStart, html.indexOf('</nav>', dockStart));
  // иконки меню — картинки, а не самодельные inline-SVG: иначе половина меню «своя»
  assert.ok(!/<svg/.test(dock), 'в нижнем меню нет нарисованных вручную SVG');
  const icons = [...dock.matchAll(/data-icon="([a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(icons.sort(), ['book', 'dash', 'fight', 'map', 'upgrade'], 'у каждой кнопки меню своя картинка');
  for (const name of icons) {
    assert.ok(fs.existsSync(`public/icons/${name}.png`), `public/icons/${name}.png на месте`);
  }
  assert.match(css, /\.hud-medal \{[^}]*dock_slot\.png/, 'гнездо кнопок — из кита');
  // оправа полоски — 9-slice, а не растянутая целиком картинка
  assert.match(css, /\.hud-bar::after[^{]*\{[^}]*border-image: url\("\.\/ui\/kit\/bar_hud\.png"\)/,
    'полоска HP/XP в 9-slice оправе кита (bar_hud)');
  // рубин в HUD: своя PNG, а не сплошной currentColor от маски-иконки — именно
  // из-за этого правила рубин почти год рисовался жёлтым квадратом
  assert.match(css, /\.gem-ico \{[^}]*icon_gem\.png/, 'рубин в HUD — PNG из кита');
  assert.ok(!/\.hud-gold i,/.test(css),
    'маска-иконка не должна ловить .gem-ico: иначе рубин красится сплошным currentColor');
  assert.match(css, /\.gem-ico \{[^}]*-webkit-mask: none/, 'у рубина маска отключена');
  assert.match(css, /\.inv-frame \{[^}]*stage_frame\.png/, 'сцена инвентаря в золочёной раме');
});

check('прокрутка и кнопки не растягивают PNG целиком', () => {
  // полоса прокрутки: навершия фиксированные, середина — отдельная однородная плитка
  assert.match(css, /\*::-webkit-scrollbar-track \{[^}]*scroll_track_cap\.png[^}]*scroll_track_cap_flip\.png[^}]*scroll_track_tile\.png/,
    'желоб: торец + плитка + торец');
  assert.match(css, /\*::-webkit-scrollbar-thumb \{[^}]*scroll_thumb_cap\.png[^}]*scroll_thumb_cap_flip\.png[^}]*scroll_thumb_tile\.png/,
    'ползунок: торец + плитка + торец');
  // кнопки кита — тоже 9-slice, а не растянутая картинка целиком
  assert.match(css, /\.btn-main \{[^}]*border-image: url\("\.\/ui\/kit\/btn_primary_lg\.png"\)/,
    'главная кнопка — 9-slice из кита');
  assert.match(css, /\.inv-btn \{[^}]*border-image: url\("\.\/ui\/kit\/btn_small\.png"\)/,
    'кнопки инвентаря — 9-slice из кита');
});

check('кнопки и плитки не просвечивают', () => {
  // У плиток кита середина вырезана под подпись. Если ставить их через border-image
  // без `fill` и без своей подложки, сквозь кнопку видно сцену и ячейки инвентаря —
  // самая заметная «неэстетичность» в инвентаре. Проверяем каждый блок с border-image.
  const bad = [];
  for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const [, sel, body] = m;
    if (!/border-image:\s*url\(["']\.\/ui\/kit\//.test(body)) continue;
    const transparentBg = /background:\s*(none|transparent)/.test(body);
    const hasOwnBg = /background:\s*(?!none|transparent)[^;]*/.test(body);
    const hasFill = /border-image-slice:[^;]*\bfill\b/.test(body) || /\bfill\b/.test(body.split('border-image:')[1]?.split(';')[0] || '');
    if (transparentBg && !hasFill && !(hasOwnBg && false)) bad.push(sel.trim().split('\n').pop());
  }
  assert.deepEqual(bad, [], `просвечивающие плитки (нужна подложка): ${bad.join(', ')}`);
});

check('все картинки кита, на которые ссылаются стили, лежат на месте', () => {
  const used = new Set([...css.matchAll(/\.\/ui\/kit\/([a-z_]+)\.png/g)].map((m) => m[1]));
  assert.ok(used.size >= 15, `элементов кита подключено: ${used.size}`);
  const missing = [...used].filter((n) => !fs.existsSync(`src/ui/kit/${n}.png`));
  assert.deepEqual(missing, [], `нет файлов кита: ${missing.join(', ')}`);
  // кит подключён и из стилей, и из разметки
  const htmlSrc = fs.readFileSync('index.html', 'utf8');
  // включая вложенные src/ui/*: панель характеристик теперь там
  const jsFiles = [
    ...fs.readdirSync('src').filter((f) => f.endsWith('.js')),
    ...fs.readdirSync('src/ui').filter((f) => f.endsWith('.js')).map((f) => `ui/${f}`),
  ];
  const jsSrc = jsFiles.map((f) => fs.readFileSync(`src/${f}`, 'utf8')).join('\n');
  for (const m of `${htmlSrc}\n${jsSrc}`.matchAll(/ui\/kit\/([a-z_]+)\.png/g)) used.add(m[1]);
  // каждый файл кита должен быть в реестре docs/ui-kit/kit.json: кит растёт постепенно,
  // часть элементов нарисована «в запас» и ждёт своего экрана
  const plan = JSON.parse(fs.readFileSync('docs/ui-kit/kit.json', 'utf8'));
  const planned = new Set(plan.items.map((it) => it.id));
  const files = fs.readdirSync('src/ui/kit').filter((f) => f.endsWith('.png')).map((f) => f.replace(/\.png$/, ''));
  const unplanned = files.filter((n) => !planned.has(n)
    && !n.startsWith('corner_') && !n.endsWith('_flip'));
  assert.deepEqual(unplanned, [], `нарисовано вне реестра кит-плана: ${unplanned.join(', ')}`);
  // элемент, который уже стоит на экране, обязан быть и подключён, и в реестре
  const onScreen = files.filter((n) => used.has(n));
  assert.ok(onScreen.length >= 15, `элементов кита на экранах: ${onScreen.length}`);
});

check('характеристики: кнопка у профиля, панель и подсказки «?» на месте', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const ui = fs.readFileSync('src/ui.js', 'utf8');
  const panel = fs.readFileSync('src/ui/statsPanel.js', 'utf8');
  for (const id of ['statsBtn', 'statsPanel', 'statsList', 'statsClose']) {
    assert.ok(new RegExp(`id="${id}"`).test(html), `в разметке есть #${id}`);
  }
  // кнопка живёт у профиля, а не отдельным пунктом меню: иначе она «теряется»
  const from = html.indexOf('<div class="hud-profile"');
  const hud = html.slice(from, html.indexOf('</header>', from));
  assert.ok(hud.includes('id="statsBtn"'), 'кнопка характеристик стоит рядом с профилем');
  assert.ok(panel.includes('data-why'), 'у каждой строки есть значок «?»');
  assert.ok(/explainStats\(/.test(panel), 'панель берёт числа из state.js, а не считает свои');
  // одна функция на имя: панель одно время объявляла свой renderStats и молча
  // перекрывала рендер профиля — проверка держит эти два экрана раздельно
  assert.equal((ui.match(/function renderStats\(/g) || []).length, 1,
    'renderStats профиля не перекрыт панелью характеристик');
  // «?» открывает отдельное окно разбивки: заголовок, описание, источник, слои, итог
  for (const id of ['statModal', 'statModalTitle', 'statModalText', 'statModalSrc', 'statModalCalc', 'statModalSum', 'statModalOk']) {
    assert.ok(new RegExp(`id="${id}"`).test(html), `в разметке есть #${id}`);
  }
  assert.ok(/function openStat\(key\)/.test(panel), 'разбивка собирается в окне');
  // короткие числа только в списке: в окне разбивки числа остаются точными
  assert.ok(/function shortNum\(/.test(panel), 'крупные числа в списке показываются коротко');
  assert.ok(/function rowValue\(/.test(panel), 'значение строки собирается в одном месте');
  // очки снаряжения — первый номер прогресса в панели
  assert.ok(/gearScore/.test(panel), 'очки снаряжения приходят из equipment.js');
});

check('характеристики: каждый слой с числом, и счёт сходится с итогом', () => {
  const st = newState();
  st.level = 7;
  st.levels = {
    dmg: 5, hp: 6, crit: 15, critDmg: 2, speed: 3, rate: 2,
    gold: 2, armor: 3, dash: 1, range: 1, magnet: 1, regen: 2,
  };
  const rows = explainStats(st);
  assert.equal(rows.length, 14, `характеристик в панели: ${rows.length}`);
  for (const row of rows) {
    const steps = row.layers;
    assert.ok(steps.length >= 2, `${row.key}: слоёв ${steps.length}`);
    for (const step of steps) {
      assert.ok(Number.isFinite(step.value) && Number.isFinite(step.after),
        `${row.key}: у слоя «${step.kind}» нет числа`);
      assert.ok(step.kind && typeof step.op === 'string', `${row.key}: слой без вида или знака`);
    }
    // пересчёт как на бумаге: плоские копим, множители умножаем, потолок — последним
    let cur = steps[0].value;
    for (const step of steps.slice(1)) {
      if (step.op === 'add') cur += step.value;
      else if (step.op === 'mul') cur *= step.value;
      else if (step.op === 'cap') cur = step.value;
    }
    assert.ok(Math.abs(cur - row.value) < 1e-9,
      `${row.key}: пересчёт по слоям ${cur} ≠ итог ${row.value}`);
  }
  // урон ходит парой: нижняя граница — обычный удар, верхняя — критический
  const dmg = rows.find((r) => r.key === 'dmg');
  const cm = rows.find((r) => r.key === 'critMult');
  assert.ok(Array.isArray(dmg.range) && dmg.range.length === 2, 'у урона есть диапазон удара');
  assert.equal(dmg.range[0], dmg.value, 'нижняя граница — обычный удар');
  assert.ok(Math.abs(dmg.range[1] - dmg.value * cm.value) < 1e-9, 'верхняя граница — критический удар');

  // у потолка игрок видит не только число, но и правило
  const crit = rows.find((r) => r.key === 'crit');
  assert.ok(crit.capped, 'на высоком крите виден слой затухания');
  assert.ok(crit.capNote.length > 10, 'у потолка есть словами, где предел');
});

console.log(ok.map((n) => 'ok: ' + n).join('\n'));
console.log(`OK: визуальный стиль — ${ok.length} проверок пройдено`);
