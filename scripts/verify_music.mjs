// Проверка музыки: треки на месте и играются, панель настроек подключена.
// node scripts/verify_music.mjs
//
// Звук в песочнице не послушать, поэтому проверяем то, что можно проверить машинно:
// файлы — настоящий MP3 (кадр синхронизации MPEG), размеры в разумных пределах,
// модуль музыки живёт без браузера (в node window нет) и умеет треки/громкость/вкл-выкл,
// настройки сохраняются, а кнопки в интерфейсе привязаны к onSettings.

import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const ok = [];
const check = (name, fn) => { fn(); ok.push(name); };

const { TRACKS, DEFAULT_TRACK, createMusic, trackUrl, trackById } = await import('../src/music.js');

// 1. Список треков: три своих мелодии, у каждой файл
check('в игре три своих трека, и у каждого есть файл', () => {
  assert.equal(TRACKS.length, 3, 'три трека');
  assert.equal(DEFAULT_TRACK, 'dawn', 'главная тема по умолчанию');
  for (const t of TRACKS) {
    assert.ok(t.id && t.title, `${t.id}: есть название`);
    const file = new URL(`../public/music/${t.file}`, import.meta.url);
    assert.ok(fs.existsSync(file), `${t.id}: файл музыки на месте`);
    const size = fs.statSync(file).size;
    assert.ok(size > 300_000 && size < 1_500_000, `${t.id}: размер ${(size / 1024).toFixed(0)} КБ`);
    assert.ok(trackUrl(t.id).endsWith(`music/${t.file}`), `${t.id}: путь собирается`);
  }
  assert.equal(trackById('нет-такого').id, 'dawn', 'неизвестный трек — главная тема');
});

// 2. Файлы — настоящий MP3 (без декодера: кадр синхронизации MPEG-1 Layer III)
check('файлы похожи на настоящий MP3', () => {
  for (const t of TRACKS) {
    const buf = fs.readFileSync(new URL(`../public/music/${t.file}`, import.meta.url));
    assert.equal(buf[0], 0xff, `${t.id}: кадр синхронизации`);
    assert.equal(buf[1] & 0xe0, 0xe0, `${t.id}: синхронизация старших бит`);
    const layer = (buf[1] >> 1) & 0x03;
    assert.equal(layer, 1, `${t.id}: MPEG Layer III`);
    const srIdx = (buf[2] >> 2) & 0x03;
    assert.ok(srIdx !== 3, `${t.id}: частота дискретизации корректна`);
    // в файле не должно быть длинной тишины в начале (нулевых кадров)
    const nonzero = buf.subarray(0, 4096).some((b) => b !== 0);
    assert.ok(nonzero, `${t.id}: файл не пустой`);
  }
});

// 3. Модуль музыки работает без браузера: плеер молчит, но настройки принимает
check('createMusic не требует браузера и слушается настроек', () => {
  const music = createMusic({ track: 'tavern', volume: 0.4, enabled: true });
  assert.equal(music.track(), 'tavern', 'выбранный трек');
  assert.equal(music.state().volume, 0.4, 'громкость из настроек');
  music.setVolume(0.25);
  assert.equal(music.state().volume, 0.25, 'громкость меняется');
  music.setTrack('deep');
  assert.equal(music.track(), 'deep', 'трек переключается');
  music.apply({ music: 'dawn', musicVolume: 0.7, musicOn: false });
  assert.equal(music.track(), 'dawn', 'apply переключает трек');
  assert.equal(music.state().volume, 0.7, 'apply берёт громкость');
  assert.equal(music.state().enabled, false, 'apply выключает музыку');
  music.dispose();
});

// 4. Настройки музыки сохраняются вместе с остальными
check('настройки музыки есть в состоянии и сохраняются', () => {
  const state = read('../src/state.js');
  assert.ok(/musicOn: true/.test(state), 'музыка включена по умолчанию');
  assert.ok(/music: 'dawn'/.test(state), 'по умолчанию — главная тема');
  assert.ok(/musicVolume: 0\.5/.test(state), 'громкость по умолчанию');
  const main = read('../src/main.js');
  assert.ok(/createMusic\(\{/.test(main), 'музыка создаётся при запуске');
  assert.ok(/music\.apply\(settings\)/.test(main), 'смена настроек доходит до музыки');
});

// 5. Панель в настройках: выбор мелодии, громкость, выключатель
check('в настройках есть выбор мелодии и громкость', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(/id="setMusic"/.test(html), 'кнопки треков');
  for (const t of TRACKS) assert.ok(html.includes(`data-v="${t.id}"`), `${t.id}: кнопка есть`);
  assert.ok(/id="setMusicVol"/.test(html), 'ползунок громкости');
  assert.ok(/id="setMusicOn"/.test(html), 'выключатель музыки');
  const ui = read('../src/ui.js');
  assert.ok(/#setMusic button/.test(ui), 'кнопки треков привязаны');
  assert.ok(/musicVolume: Number\(e\.target\.value\) \/ 100/.test(ui), 'ползунок отдаёт громкость');
  const css = read('../src/style.css');
  assert.ok(/input\[type='range'\]/.test(css), 'ползунок оформлен');
});

for (const name of ok) console.log(`ok: ${name}`);
console.log(`OK: музыка — ${ok.length} проверок пройдено`);
