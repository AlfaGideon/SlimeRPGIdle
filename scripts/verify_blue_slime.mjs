// Проверка тела-модели без браузера: node scripts/verify_blue_slime.mjs
// Грузит public/models/blue_slime.glb тем же GLTFLoader, что и игра, собирает слизня
// через createSlime({ body: 'model' }) и прогоняет состояния: покой, бег, атака,
// грусть, тычок, сон, моргание, все виды оружия. Выход с кодом 1 при ошибке.

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

// --- заглушки DOM: модули создают canvas-текстуры при сборке оружия ---
const ctxStub = () => new Proxy({
  createRadialGradient: () => ({ addColorStop() {} }),
  createLinearGradient: () => ({ addColorStop() {} }),
}, { get: (t, k) => (k in t ? t[k] : () => {}), set: () => true });
globalThis.document = {
  createElement: () => ({ width: 0, height: 0, getContext: () => ctxStub() }),
};
// --- fetch из файловой системы: как браузер читает public/ ---
globalThis.fetch = async (req) => {
  const url = typeof req === 'string' ? req : req.url;
  const rel = decodeURIComponent(url.replace(/^https?:\/\/[^/]+\//, '')).replace(/^\.\//, '');
  const file = path.join('public', rel);
  if (!fs.existsSync(file)) {
    return { status: 404, url, body: undefined, arrayBuffer: async () => { throw new Error('404 ' + file); } };
  }
  const buf = fs.readFileSync(file);
  return {
    status: 200,
    url,
    body: undefined,
    arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
  };
};

const THREE = await import('three');
const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
const { registerModel } = await import('../src/assets.js');
const S = await import('../src/slime.js');

const gltf = await new GLTFLoader().loadAsync('http://local/models/blue_slime.glb');
registerModel('blueSlime', { scene: gltf.scene, animations: gltf.animations });

const sl = S.createSlime({ highQuality: true, color: 'blue', eyeStyle: 'amethyst', body: 'model' });
assert.equal(sl.isModel, true, 'должна собраться модель, а не желе');
S.setWeapon(sl, 'sword');

let t = 0;
const step = (sec, vel = { x: 0, z: 0 }) => {
  for (let i = 0; i < Math.round(sec * 60); i++) {
    t += 1 / 60;
    S.updateSlime(sl, 1 / 60, t, vel);
    for (const v of [sl.holder.position, sl.hand.position, sl.rig.position]) {
      assert.ok(Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z), 'NaN в трансформах');
    }
  }
};
const faces = () => sl.faceParts.filter((f) => f.obj.visible).map((f) => f.key).sort().join('+');

step(0.5);
assert.equal(sl.s.clip, 'idle');
assert.equal(faces(), 'eyes_normal+mouth_normal');
assert.ok(sl.hand.getWorldPosition(new THREE.Vector3()).x > 1.5, 'кисть должна быть снаружи тела');

step(1, { x: 5, z: 0 });
assert.ok(sl.holder.position.y > 0, 'на бегу слизень подпрыгивает');

S.slimeAttackAnim(sl, 0.4, 'melee');
step(0.15);
assert.equal(sl.s.clip, 'pull');
assert.equal(faces(), 'eyes_strain+mouth_angry');

step(1);
S.slimeMood(sl, 'sad');
step(0.3);
assert.equal(sl.s.clip, 'sad');
assert.ok(faces().includes('tears'));

step(3);
S.slimePoke(sl, new THREE.Vector3(0, 0.6, 1.2), 1);
step(0.2);
assert.ok(['happy', 'angry'].includes(sl.s.clip), 'тычок вызывает реакцию');

step(25);
assert.equal(sl.s.clip, 'sleep', 'долгое бездействие — сон');
assert.ok(faces().includes('eyes_closed'));

// моргание: за 12 секунд покоя глаз закрывается хотя бы раз
sl.s.moodT = 0;
sl.s.idleT = 0;
sl.s.nextBlink = 0.2;
let blinked = false;
for (let i = 0; i < 12 * 60; i++) {
  S.updateSlime(sl, 1 / 60, (t += 1 / 60), { x: 0, z: 0 });
  if (faces().includes('eyes_closed')) blinked = true;
}
assert.ok(blinked, 'слизень должен моргать');

// оружие в покое не застывает: позы меняются, меч переходит из руки в руку
S.setWeapon(sl, 'sword');
const seenPoses = new Set();
let swapped = false;
let handSide = sl.s.pose[0] >= 0 ? 1 : -1;
for (let i = 0; i < 60 * 45; i++) {
  S.updateSlime(sl, 1 / 60, (t += 1 / 60), { x: 0, z: 0 });
  seenPoses.add(sl.s.idleIdx);
  const px = sl.s.pose[0];
  if (Math.abs(px) > 0.3) {
    const side = px >= 0 ? 1 : -1;
    if (side !== handSide) { swapped = true; handSide = side; }
  }
}
assert.ok(seenPoses.size >= 3, 'слизень должен менять позу покоя оружия');
assert.ok(swapped, 'меч должен переходить из руки в руку');

// дневник слизи: большая коллекция строк, у каждой свой вид и редкость
const diary = await import('../src/diary.js');
assert.ok(diary.DIARY_TOTAL >= 400, `строк дневника должно быть много, а их ${diary.DIARY_TOTAL}`);
assert.equal(new Set(diary.DIARY.map((e) => e.id)).size, diary.DIARY_TOTAL, 'id строк не повторяются');
assert.equal(new Set(diary.DIARY.map((e) => e.text)).size, diary.DIARY_TOTAL, 'тексты строк не повторяются');
for (const kind of diary.KIND_IDS) {
  const list = diary.diaryEntries(kind);
  assert.ok(list.length >= 40, `вид ${kind} должен быть объёмным`);
  assert.ok(list.some((e) => e.rarity === 'rare') && list.some((e) => e.rarity === 'legend'), 'есть редкие строки');
}
// советы приходят примерно в 30 % смертей, остальное — фразы и речь
let tips = 0;
const picked = new Set();
for (let i = 0; i < 3000; i++) {
  const line = diary.deathLine();
  if (line.kind === 'tip') tips++;
  picked.add(line.id);
}
const share = tips / 3000;
assert.ok(share > 0.24 && share < 0.36, `советов должно быть около 30 %, вышло ${(share * 100).toFixed(0)} %`);
assert.ok(picked.size > 40, 'строки на экране смерти должны различаться');
// открытые строки копятся в state.diary
const store = {};
let fresh = 0;
for (let i = 0; i < 80; i++) {
  const line = diary.deathLine({ collected: store });
  if (diary.collect(store, line.id)) fresh++;
}
assert.ok(fresh >= 60, `новые строки должны открываться, открылось ${fresh} из 80`);
assert.equal(diary.diarySummary(store).found, Object.keys(store).length, 'сводка считает открытые строки');

// все виды оружия дают конечную точку выстрела
for (const w of ['sword', 'spear', 'bow', 'staff']) {
  S.setWeapon(sl, w);
  step(0.2);
  const m = S.weaponMuzzle(sl);
  assert.ok(Number.isFinite(m.x) && Number.isFinite(m.y) && Number.isFinite(m.z), `точка выстрела ${w}`);
}

// желе остаётся рабочим вариантом
const jelly = S.createSlime({ highQuality: true, color: 'green', eyeStyle: 'forest', body: 'jelly' });
S.setWeapon(jelly, 'staff');
for (let i = 0; i < 60; i++) S.updateSlime(jelly, 1 / 60, i / 60, { x: 1, z: 0 });
assert.equal(jelly.isModel, false);

console.log('blue_slime.glb: клипы', gltf.animations.map((s) => s.name).join(', '));
console.log('OK: модель, лица, настроения, оружие и желе проверены');
