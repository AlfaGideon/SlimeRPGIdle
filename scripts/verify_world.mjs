// Вид мира: дальний слой горизонта и две камеры.
// node scripts/verify_world.mjs
//
// Было: камера смотрела вниз с высоты 16 при дистанции 11 — в кадр попадала
// полоска земли в 5–23 шага, поэтому живописные панорамы биомов (они же карточки
// выбора) не были видны никогда, а туман и декорации в глубине — тоже. Мир
// выглядел зелёной стеной. Здесь проверяется, что в кадре есть горизонт,
// что за декорациями стоит размытая панорама биома и что туман совпадает
// с её нижней кромкой.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BIOMES, BIOME_IDS } from '../src/biomes.js';

const world = fs.readFileSync('src/world.js', 'utf8');
const main = fs.readFileSync('src/main.js', 'utf8');
const state = fs.readFileSync('src/state.js', 'utf8');

const ok = [];
const check = (name, fn) => { fn(); ok.push(name); };

check('у каждого биома есть дальняя панорама и где в ней горизонт', () => {
  assert.equal(BIOME_IDS.length, 4, 'биомов четыре');
  for (const id of BIOME_IDS) {
    const b = BIOMES[id];
    assert.ok(b.far, `${id}: нет блока far`);
    assert.ok(b.far.horizon > 0.2 && b.far.horizon < 0.8, `${id}: горизонт ${b.far.horizon} вне разумных границ`);
    assert.ok(Number.isInteger(b.far.fog), `${id}: цвет тумана задан числом`);
    const file = `src/ui/biomes/${id}_far.jpg`;
    assert.ok(fs.existsSync(file), `${id}: нет файла ${file}`);
    const size = fs.statSync(file).size;
    assert.ok(size < 130 * 1024, `${id}: панорама ${(size / 1024) | 0} КБ — тяжелее 130 КБ`);
  }
});

check('размер холста совпадает с пропорцией картинок', () => {
  const w = Number(/const FAR_W = (\d+)/.exec(world)?.[1]);
  const h = Number(/const FAR_H = (\d+)/.exec(world)?.[1]);
  assert.ok(w > 0 && h > 0, 'FAR_W и FAR_H заданы');
  // файлы дальнего слоя — 1280×720, холст обязан быть той же пропорции, иначе картинку растянет
  assert.ok(Math.abs(w / h - 16 / 9) < 0.02, `пропорция холста ${(w / h).toFixed(2)}, а картинки 1.78`);
});

check('дальний слой стоит за декорациями и не ловит туман', () => {
  assert.match(world, /farPlane/, 'есть меш дальнего слоя');
  assert.match(world, /MeshBasicMaterial\(\{[^}]*fog: false/, 'свет и туман на него не действуют');
  assert.match(world, /depthWrite: false/, 'не пишет глубину');
  assert.match(world, /renderOrder = -1/, 'рисуется до всего остального');
  assert.match(world, /frustumCulled = false/, 'не отсекается, хотя ходит за слизнем');
  const z = Number(/const FAR_Z = (\d+)/.exec(world)?.[1]);
  const far = Number(/const FAR_FAR|fog: \[(\d+)/.exec(world)?.[1] || 0);
  assert.ok(z > 90, `холст дальше тумана, а не в нём: FAR_Z=${z}`);
});

check('горизонт картинки стоит на высоте глаз', () => {
  assert.match(world, /setEyeHeight\(y\)/, 'высота глаз передаётся извне');
  assert.match(world, /farPlane\.position\.y = eyeY \+ FAR_H \* \(farHorizon - 0\.5\)/,
    'холст смещается так, чтобы линия горизонта картинки легла в уровень глаз');
  assert.match(main, /world\.setEyeHeight\(v\.eye\)/, 'камера сообщает свою высоту');
});

check('туман и фон берутся из панорамы биома', () => {
  const part = world.slice(world.indexOf('function applyBiome'), world.indexOf('return b;'));
  assert.match(part, /scene\.fog\.color\.setHex\(far\.fog\)/, 'туман — цвета у линии горизонта панорамы');
  assert.match(part, /scene\.background = new THREE\.Color\(far\.fog\)/, 'фон — того же цвета');
  assert.match(part, /farHorizon = far\.horizon/, 'линия горизонта берётся из данных биома');
  assert.match(part, /farTexture\(b\.id\)/, 'картинка своего биома');
});

check('пока панорама грузится, холст цвета тумана, а не белый', () => {
  assert.match(world, /farMat\.color\.setHex\(tex \? 0xffffff : far\.fog\)/,
    'без картинки — цвет тумана');
  assert.match(world, /farMat\.color\.setHex\(0xffffff\)/, 'с картинкой — чистая текстура');
});

check('камера «пейзаж» ниже и дальше, чем «сверху»', () => {
  const wide = /wide: \{ eye: ([\d.]+), back: ([\d.]+), followY: ([\d.]+), offPortrait: ([\d.]+)/.exec(main);
  const top = /top: \{ eye: ([\d.]+), back: ([\d.]+), followY: ([\d.]+)/.exec(main);
  assert.ok(wide && top, 'оба вида описаны');
  const [, eyeW, backW, followW] = wide.map(Number);
  const [, eyeT, backT, followT] = top.map(Number);
  assert.ok(eyeW < 6, `низкая камера: eye=${eyeW}`);
  assert.ok(backW > backT, `«пейзаж» дальше от слизня: ${backW} > ${backT}`);
  assert.ok(followW < followT, 'высота камеры меньше скачет за прыжками слизня');
  // горизонт должен попасть в кадр: наклон меньше половины угла обзора
  const pitch = (Math.atan2(eyeW - 1, backW) * 180) / Math.PI;
  assert.ok(pitch < 11, `наклон камеры ${pitch.toFixed(1)}° — горизонт в кадре`);
});

check('вид переключается в настройках и не требует перезапуска', () => {
  assert.match(state, /view: 'wide',/, 'по умолчанию «пейзаж»');
  assert.match(state, /raw\.view === 'top' \|\| raw\.view === 'wide'/, 'чужие значения не проходят');
  assert.match(main, /if \(viewChanged\) applyView\(settings\.view\)/, 'переключается на месте');
  const html = fs.readFileSync('index.html', 'utf8');
  assert.match(html, /id="setView"/, 'в настройках есть переключатель вида');
  assert.match(html, /data-v="wide"/, 'кнопка «Пейзаж»');
  assert.match(html, /data-v="top"/, 'кнопка «Сверху»');
  const ui = fs.readFileSync('src/ui.js', 'utf8');
  assert.match(ui, /onSettings\(\{ view: b\.dataset\.v \}\)/, 'кнопки пишут настройку');
});

check('дальние панорамы греются на заставке', () => {
  assert.match(world, /farUrls: \(\) => Object\.values\(FAR_IMAGES\)/, 'мир отдаёт адреса панорам');
  assert.match(main, /\.\.\.world\.farUrls\(\)/, 'предзагрузка их забирает');
});

check('скрипт сборки панорам на месте', () => {
  const py = fs.readFileSync('scripts/make_skies.py', 'utf8');
  assert.match(py, /GaussianBlur/, 'панорамы размываются: дальний слой не спорит с ближним');
  assert.match(py, /HORIZON/, 'линия горизонта задаётся таблицей');
  for (const id of BIOME_IDS) assert.match(py, new RegExp(`"${id}"`), `${id} есть в таблице`);
});

console.log(ok.map((n) => 'ok: ' + n).join('\n'));
console.log(`OK: вид мира и горизонт — ${ok.length} проверок пройдено`);
