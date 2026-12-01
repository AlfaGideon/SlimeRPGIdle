// Проверка шоколадного сета на теле: предметы облегают поверхность и не проваливаются.
// node scripts/verify_set_items.mjs
//
// Часть проверок — чистая геометрия на аналитическом теле (эллипсоид), часть — настоящая
// модель public/models/blue_slime.glb: строим сет на живом слизне и смотрим, что каждая
// вершина предмета лежит ВНЕ поверхности тела и над землёй.

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

// --- заглушки DOM: оружие и скины создают canvas-текстуры ---
const ctxStub = () => new Proxy({
  createRadialGradient: () => ({ addColorStop() {} }),
  createLinearGradient: () => ({ addColorStop() {} }),
}, { get: (t, k) => (k in t ? t[k] : () => {}), set: () => true });
globalThis.document = {
  createElement: () => ({ width: 0, height: 0, getContext: () => ctxStub() }),
};
globalThis.fetch = async (req) => {
  const url = typeof req === 'string' ? req : req.url;
  const rel = decodeURIComponent(url.replace(/^https?:\/\/[^/]+\//, '')).replace(/^\.\//, '');
  const file = path.join('public', rel);
  if (!fs.existsSync(file)) {
    return { status: 404, url, arrayBuffer: async () => { throw new Error(`404 ${file}`); } };
  }
  const buf = fs.readFileSync(file);
  return {
    status: 200,
    url,
    arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
  };
};

const THREE = await import('three');
const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
const { registerModel } = await import('../src/assets.js');
const S = await import('../src/slime.js');
const SET = await import('../src/setItems.js');
const { newState, buySlot } = await import('../src/state.js');
const { equippedSet, equippedSkinOf, SLOTS } = await import('../src/equipment.js');

const ok = [];
const check = (name, fn) => {
  if (process.env.SET_DEBUG) console.error('…', name);
  fn();
  ok.push(name);
};

// ---------- тело-эллипсоид: точки по аналитической формуле ----------
function ellipsoidPoints({ rx = 1.4, ry = 0.9, rz = 1.0, cy = 0.9, seg = 90, rings = 60 } = {}) {
  const pts = [];
  for (let i = 0; i <= rings; i += 1) {
    const phi = (i / rings) * Math.PI;
    for (let j = 0; j < seg; j += 1) {
      const theta = (j / seg) * Math.PI * 2;
      pts.push(
        rx * Math.sin(phi) * Math.sin(theta),
        cy + ry * Math.cos(phi),
        rz * Math.sin(phi) * Math.cos(theta),
      );
    }
  }
  return new Float32Array(pts);
}

const GEO = { rx: 1.4, ry: 0.9, rz: 1.0, cy: 0.9 };
const ellipsoidFit = () => SET.makeRadialFit(ellipsoidPoints(GEO), { binsT: 128, binsP: 64, blur: 1 });

// радиус эллипсоида в направлении из центра
function ellipsoidRadius(dir) {
  const a = dir.x / GEO.rx;
  const b = dir.y / GEO.ry;
  const c = dir.z / GEO.rz;
  return 1 / Math.sqrt(a * a + b * b + c * c);
}

const vertsOf = (geo) => {
  const pos = geo.attributes.position;
  const out = [];
  for (let i = 0; i < pos.count; i += 1) out.push([pos.getX(i), pos.getY(i), pos.getZ(i)]);
  return out;
};

// самая «утопленная» вершина: насколько вершина ближе к центру, чем поверхность тела
function worstSink(fit, geo, radiusOf) {
  let worst = Infinity;
  let at = null;
  for (const [x, y, z] of vertsOf(geo)) {
    const d = new THREE.Vector3(x - fit.center.x, y - fit.center.y, z - fit.center.z);
    const r = d.length();
    if (r < 1e-6) continue;
    const gap = r - radiusOf(d.clone().normalize());
    if (gap < worst) { worst = gap; at = [x, y, z]; }
  }
  return { worst, at };
}

// 1. Поле поверхности: по вершинам тела восстанавливается его форма
check('радиальное поле тела восстанавливает поверхность', () => {
  const fit = ellipsoidFit();
  assert.ok(fit, 'поле построилось');
  let maxErr = 0;
  for (let i = 0; i < 200; i += 1) {
    const u = (i * 0.618) % 1;
    const v = (i * 0.377) % 1;
    const dir = SET.bodyDir(u * Math.PI * 2, Math.acos(1 - 2 * v * 0.98) + 0.02).normalize();
    const err = Math.abs(fit.radiusDir(dir) - ellipsoidRadius(dir));
    if (err > maxErr) maxErr = err;
  }
  assert.ok(maxErr < 0.03, `радиус по направлению точен (ошибка ${maxErr.toFixed(3)})`);
  assert.ok(Math.abs(fit.height - GEO.ry * 2) < 0.06, 'высота тела посчитана');
  assert.ok(Math.abs(fit.box.max.y - (GEO.cy + GEO.ry)) < 0.05, 'верх тела на месте');
});

// 2. Купол: сверху, облегает, не проваливается, край рваный (потёки)
check('купол глазури облегает верх и не проваливается', () => {
  const fit = ellipsoidFit();
  const geo = SET.capGeometry({ fit });
  assert.ok(geo.attributes.position.count > 2000, 'сетка купола плотная');
  const { worst } = worstSink(fit, geo, ellipsoidRadius);
  assert.ok(worst > 0, `ни одна вершина не утонула в теле (минимум ${worst.toFixed(4)})`);
  const ys = vertsOf(geo).map((v) => v[1]);
  const top = Math.max(...ys);
  const bottom = Math.min(...ys);
  assert.ok(top > fit.box.max.y - 0.05, 'купол достаёт до макушки');
  assert.ok(bottom > fit.box.min.y + fit.height * 0.3, 'купол не сползает к самому основанию');

  // край рваный: на разных углах купол кончается на разной высоте — это потёки
  const rimByTheta = new Map();
  for (const [x, y, z] of vertsOf(geo)) {
    const dx = x - fit.center.x;
    const dz = z - fit.center.z;
    const theta = Math.atan2(dx, dz);
    const bucket = Math.round(theta * 8) / 8;
    const prev = rimByTheta.get(bucket);
    if (prev === undefined || y < prev) rimByTheta.set(bucket, y);
  }
  const rim = [...rimByTheta.values()];
  const spread = Math.max(...rim) - Math.min(...rim);
  assert.ok(spread > fit.height * 0.06, `край купола рваный потёками (перепад ${spread.toFixed(3)})`);

  // спереди купол выше: лицо слизня остаётся открытым
  const rimAt = (theta) => {
    let best = Infinity;
    for (const [x, y, z] of vertsOf(geo)) {
      const t = Math.atan2(x - fit.center.x, z - fit.center.z);
      let d = Math.abs(((t - theta + Math.PI) % (Math.PI * 2)) - Math.PI);
      if (d < 0.35 && y < best) best = y;
    }
    return best;
  };
  const frontRim = rimAt(0);
  const backRim = rimAt(Math.PI);
  assert.ok(frontRim > backRim + fit.height * 0.1,
    `спереди глазурь поднята выше, чем сзади (${frontRim.toFixed(2)} против ${backRim.toFixed(2)})`);
});

// 3. Подол: полоса у основания, облегает, не проваливается и не уходит под землю
check('подол облегает основание и не уходит под землю', () => {
  const fit = ellipsoidFit();
  const geo = SET.skirtGeometry({ fit });
  const { worst } = worstSink(fit, geo, ellipsoidRadius);
  assert.ok(worst > 0, `подол не тонет в теле (минимум ${worst.toFixed(4)})`);
  const ys = vertsOf(geo).map((v) => v[1]);
  assert.ok(Math.min(...ys) >= fit.box.min.y - 0.02, 'подол не проваливается под землю');
  assert.ok(Math.max(...ys) < fit.center.y, 'подол сидит ниже середины тела');
  // полоса охватывает тело по кругу: у каждого угла она есть
  for (let i = 0; i < 12; i += 1) {
    const theta = (i / 12) * Math.PI * 2;
    const p0 = SET.phiAtHeight(fit, theta, fit.box.max.y - fit.height * 0.6, { phiHi: Math.PI * 0.72 });
    const p1 = SET.phiAtHeight(fit, theta, fit.box.min.y + fit.height * 0.03, { phiHi: Math.PI * 0.86 });
    assert.ok(p1 > p0, `на угле ${i}: полоса имеет высоту`);
  }
});

// 4. Очки: пятна и лямка вокруг направлений глаз, тоже снаружи поверхности
check('трюфельные очки садятся на глаза и лямку между ними', () => {
  const fit = ellipsoidFit();
  const dirs = [new THREE.Vector3(-0.36, 0.1, 0.92).normalize(), new THREE.Vector3(0.36, 0.1, 0.92).normalize()];
  for (const d of dirs) {
    const lens = SET.patchGeometry({ fit, axis: d, angle: 0.17, offset: 0.055, thickness: 0.008 });
    const { worst } = worstSink(fit, lens, ellipsoidRadius);
    assert.ok(worst > 0, `линза не тонет (минимум ${worst.toFixed(3)})`);
    // линза действительно вокруг глаза: средняя точка близка к оси
    const vs = vertsOf(lens);
    const mean = vs.reduce((a, v) => [a[0] + v[0] / vs.length, a[1] + v[1] / vs.length, a[2] + v[2] / vs.length], [0, 0, 0]);
    const dirToMean = new THREE.Vector3(mean[0] - fit.center.x, mean[1] - fit.center.y, mean[2] - fit.center.z).normalize();
    assert.ok(dirToMean.dot(d) > 0.97, 'линза стоит на оси глаза');
  }
  const strap = SET.strapGeometry({ fit, dirs, width: 0.06 });
  const { worst } = worstSink(fit, strap, ellipsoidRadius);
  assert.ok(worst > 0, `лямка не тонет (минимум ${worst.toFixed(3)})`);
  const ys = vertsOf(strap).map((v) => v[1]);
  assert.ok(Math.max(...ys) - Math.min(...ys) < fit.height, 'лямка лежит в узкой полосе');
});

// 5. Хватка: колпак больше кисти и открыт в сторону запястья
check('какао-хватка — колпак на кисть с валиком', () => {
  const radius = 0.17;
  const geo = SET.mittGeometry({ radius });
  const vs = vertsOf(geo);
  const maxR = Math.max(...vs.map((v) => Math.hypot(v[0], v[1], v[2])));
  assert.ok(maxR <= radius * 1.08, `колпак не больше заданного радиуса (${maxR.toFixed(3)})`);
  const topY = Math.max(...vs.map((v) => v[1]));
  assert.ok(topY > radius * 0.95, 'колпак тянется от кисти наружу (+Y)');
  const openEdge = Math.max(...vs.filter((v) => v[1] < 0).map((v) => Math.hypot(v[0], v[2])));
  assert.ok(openEdge > radius * 0.6, 'у колпака есть широкий край у запястья');
});

// ---------- настоящая модель ----------
const gltf = await new GLTFLoader().loadAsync('http://local/models/blue_slime.glb');
registerModel('blueSlime', { scene: gltf.scene, animations: gltf.animations });

const LOADOUT = {
  cap: 'items/cap-skin.png',
  eyes: 'items/eyes-skin.png',
  hand: 'items/hand-skin.png',
  skirt: 'items/skirt-skin.png',
};

// 6. Сет на модели: все четыре предмета на месте и снаружи тела
check('сет надевается на модель слизня и не проваливается', () => {
  const sl = S.createSlime({ highQuality: true, color: 'blue', eyeStyle: 'amethyst', body: 'model' });
  assert.equal(sl.isModel, true, 'собралась модель');
  S.setWeapon(sl, 'sword');
  const t0 = Date.now();
  const set = S.setSlimeItems(sl, LOADOUT);
  const ms = Date.now() - t0;
  assert.ok(ms < 1500, `сборка сета быстрая (${ms} мс)`);
  assert.ok(set && set.fit, 'поле тела построено');
  for (const key of ['cap', 'eyes', 'hand', 'skirt']) {
    assert.ok(set.parts[key], `${key}: предмет надет`);
  }
  assert.ok(set.parts.cap.parent, 'купол добавлен в тело');
  assert.equal(set.group.parent, sl.skinMesh, 'сет висит на самом теле — едет вместе с ним и его сквошем');
  assert.equal(set.parts.cap.parent, set.group, 'купол — в группе сета');

  const fit = set.fit;
  const radiusOf = (dir) => fit.radiusDir(dir);
  for (const key of ['cap', 'skirt']) {
    const { worst, at } = worstSink(fit, set.parts[key].geometry, radiusOf);
    assert.ok(worst > 0, `${key}: ни одна вершина не утонула (минимум ${worst.toFixed(4)} у ${at.map((v) => v.toFixed(2))})`);
    const ys = vertsOf(set.parts[key].geometry).map((v) => v[1]);
    assert.ok(Math.min(...ys) > -0.02, `${key}: не уходит под землю`);
  }
  // купол выше подола, между ними — тело
  const capYs = vertsOf(set.parts.cap.geometry).map((v) => v[1]);
  const skirtYs = vertsOf(set.parts.skirt.geometry).map((v) => v[1]);
  assert.ok(Math.min(...capYs) > Math.max(...skirtYs) - 0.35, 'купол и подол не спорят за одно место');
  // очки: две линзы и ободки, лямка между ними
  const eyeMeshes = set.parts.eyes.children.filter((o) => o.isMesh);
  assert.equal(eyeMeshes.length, 5, 'очки = 2 ободка + 2 линзы + лямка');
  // хватка висит на руке и смотрит от тела наружу
  assert.equal(set.parts.hand.parent, sl.hand, 'хватка на руке');
  S.updateSlime(sl, 1 / 60, 0.5, { x: 0, z: 0 });
  sl.hand.updateWorldMatrix(true, false);
  const mittAxis = new THREE.Vector3(0, 1, 0).applyQuaternion(set.parts.hand.getWorldQuaternion(new THREE.Quaternion()));
  const handPos = new THREE.Vector3().setFromMatrixPosition(sl.hand.matrixWorld);
  const bodyPos = new THREE.Vector3().setFromMatrixPosition(sl.skinMesh.matrixWorld);
  const outward = handPos.clone().sub(bodyPos).normalize();
  assert.ok(mittAxis.dot(outward) > 0.9, `колпак смотрит от тела к кисти (${mittAxis.dot(outward).toFixed(2)})`);

  // снятие: предметов больше нет, повторная сборка того же набора — не пересобирает
  const again = S.setSlimeItems(sl, LOADOUT);
  assert.equal(again, set, 'тот же набор не пересобирается');
  S.setSlimeItems(sl, {});
  assert.equal(sl.setItems, null, 'пустой набор снимает всё');
  assert.equal(sl.skinMesh.children.filter((c) => c.name === 'slimeSet').length, 0, 'в теле не осталось группы сета');
});

// 7. Сет на теле-желе: те же четыре предмета
check('сет надевается и на желе-тело', () => {
  const sl = S.createSlime({ highQuality: false, color: 'green', eyeStyle: 'forest', body: 'jelly' });
  assert.equal(sl.isModel, false, 'собралось желе');
  const set = S.setSlimeItems(sl, LOADOUT);
  assert.ok(set && set.fit, 'поле тела построено');
  for (const key of ['cap', 'eyes', 'hand', 'skirt']) assert.ok(set.parts[key], `${key}: надет`);
  const radiusOf = (dir) => set.fit.radiusDir(dir);
  for (const key of ['cap', 'skirt']) {
    const { worst } = worstSink(set.fit, set.parts[key].geometry, radiusOf);
    assert.ok(worst > 0, `${key}: не тонет в желе (минимум ${worst.toFixed(4)})`);
  }
  S.updateSlime(sl, 1 / 60, 0.5, { x: 1, z: 0 });
});

// 8. Что надето в сохранении — то и на слизне
check('надетое из сохранения превращается в пути скинов', () => {
  const st = newState();
  st.level = 20;
  st.slots = { cap: 0, eyes: 0, core: 0, hand: 0, skirt: 0 };
  st.equipped = { cap: null, eyes: null, core: null, hand: null, skirt: null };
  assert.deepEqual(equippedSet(st), { cap: '', eyes: '', hand: '', skirt: '' }, 'пустые ячейки — без предметов');
  for (const slot of SLOTS) st.slots[slot.id] = 1;
  for (const slot of SLOTS) st.equipped[slot.id] = slot.id;
  const set = equippedSet(st);
  assert.deepEqual(Object.keys(set).sort(), ['cap', 'eyes', 'hand', 'skirt'], 'ядро не входит в сет — у него свой шар');
  for (const key of Object.keys(set)) {
    assert.equal(set[key], `./items/${key}-skin.png`, `${key}: скин предмета`);
  }
  assert.equal(equippedSkinOf(st, 'core'), './items/core-skin.png', 'у ядра свой скин');
  st.equipped.eyes = null;
  assert.equal(equippedSet(st).eyes, '', 'снятый предмет не надет');
  // смена снаряжения доходит до слизня через game.syncEquipment
  const game = fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  assert.ok(/equippedSet\(this\.state\)/.test(game), 'игра берёт сет из состояния');
  assert.ok(/setSlimeItems\(this\.slime/.test(game), 'и надевает его на слизня');
  const ui = fs.readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  assert.ok(/\.\.\.equippedSet\(cur\.state\)/.test(ui), 'подиум получает весь сет');
  const podium = fs.readFileSync(new URL('../src/podium.js', import.meta.url), 'utf8');
  assert.ok(/setSlimeItems\(podium\.sl/.test(podium), 'подиум надевает сет');
});

// 9. Скины предметов существуют рядом с иконками
check('у каждого предмета сета есть непрозрачный скин', () => {
  for (const slot of SLOTS) {
    if (slot.id === 'core') continue;
    const file = new URL(`../public/items/${slot.id}-skin.png`, import.meta.url);
    assert.ok(fs.existsSync(file), `${slot.id}: скин на месте`);
    assert.ok(fs.statSync(file).size > 8000, `${slot.id}: скин не пустой`);
  }
});

for (const name of ok) console.log(`ok: ${name}`);
console.log(`OK: шоколадный сет — ${ok.length} проверок пройдено`);
