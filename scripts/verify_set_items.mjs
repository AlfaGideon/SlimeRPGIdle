// Проверка шоколадного сета на теле: предметы — объёмные вещи, которые НАДЕВАЮТСЯ на слизня
// и ничего не проваливают. node scripts/verify_set_items.mjs
//
// Часть проверок — чистая геометрия на аналитическом теле (эллипсоид): профиль «радиус по
// высоте», обхват куполом и подолом, очки на осях глаз. Часть — настоящая модель
// public/models/blue_slime.glb: ни одна вершина тела выше края шлема не должна оказаться
// снаружи купола (та самая «задница вылезает за шлем»), а подол — внутри воротника.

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
const { newState } = await import('../src/state.js');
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
const ellipsoidPts = () => ellipsoidPoints(GEO);
const ellipsoidFit = () => SET.makeRadialFit(ellipsoidPts(), { binsT: 128, binsP: 64, blur: 1 });
const ellipsoidProfile = () => SET.makeBodyProfile(ellipsoidPts(), { bins: 72 });

// радиус эллипсоида в направлении из центра
function ellipsoidRadius(dir) {
  const a = dir.x / GEO.rx;
  const b = dir.y / GEO.ry;
  const c = dir.z / GEO.rz;
  return 1 / Math.sqrt(a * a + b * b + c * c);
}
// максимальный горизонтальный радиус эллипсоида на высоте y
function ellipsoidRAt(y) {
  const k = 1 - Math.pow((y - GEO.cy) / GEO.ry, 2);
  return k <= 0 ? 0 : GEO.rx * Math.sqrt(k);
}

const vertsOf = (geo) => {
  const pos = geo.attributes.position;
  const out = [];
  for (let i = 0; i < pos.count; i += 1) out.push([pos.getX(i), pos.getY(i), pos.getZ(i)]);
  return out;
};

// самая «утопленная» вершина: насколько вершина ближе к центру, чем поверхность тела
function worstSink(fit, geo) {
  let worst = Infinity;
  let at = null;
  const d = new THREE.Vector3();
  for (const [x, y, z] of vertsOf(geo)) {
    d.set(x - fit.center.x, y - fit.center.y, z - fit.center.z);
    const r = d.length();
    if (r < 1e-6) continue;
    const gap = r - fit.radiusDir(d.clone().normalize());
    if (gap < worst) { worst = gap; at = [x, y, z]; }
  }
  return { worst, at };
}

// 1. Поле поверхности и профиль «радиус по высоте»
check('профиль тела: радиус по высоте и поле направлений', () => {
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

  const prof = ellipsoidProfile();
  assert.ok(Math.abs(prof.h - GEO.ry * 2) < 0.05, 'высота тела посчитана');
  let profErr = 0;
  for (let i = 1; i < 12; i += 1) {
    const y = prof.yMin + (prof.h * i) / 13;
    profErr = Math.max(profErr, Math.abs(prof.rAt(y) - ellipsoidRAt(y)));
  }
  assert.ok(profErr < 0.08, `радиус по высоте сходится с телом (ошибка ${profErr.toFixed(3)})`);
  // профиль не занижает: он берёт максимум по углам — снаружи тела
  assert.ok(prof.rAt(prof.yMin + prof.h * 0.5) >= ellipsoidRAt(prof.yMin + prof.h * 0.5) - 0.02,
    'радиус на высоте не меньше настоящего');
});

// 2. Шлем: объёмный купол, обхватывает голову, край толстый, спереди поднят
check('шлем-купол обхватывает голову и не проваливается', () => {
  const prof = ellipsoidProfile();
  const cap = SET.capSolid({ profile: prof, rimY: prof.yMin + prof.h * 0.62, rimBack: prof.yMin + prof.h * 0.42 });
  const vs = vertsOf(cap.geo);
  assert.ok(vs.length > 2000, 'сетка шлема плотная');

  // обхват: любая точка тела выше края — внутри купола
  let worst = Infinity;
  for (const [x, y, z] of ellipsoidPts().reduce((acc, _v, i, arr) => (i % 3 ? acc : acc.concat([[arr[i], arr[i + 1], arr[i + 2]]])), [])) {
    const theta = Math.atan2(x - prof.cx, z - prof.cz);
    if (y <= cap.rimAt(theta)) continue;
    const slack = cap.radiusAt(y, theta) - Math.hypot(x - prof.cx, z - prof.cz);
    if (slack < worst) worst = slack;
  }
  assert.ok(worst > 0.01, `голова целиком внутри шлема (минимум ${worst.toFixed(3)})`);
  // и сам шлем не проваливается в тело
  const { worst: sink } = worstSink(ellipsoidFit(), cap.geo);
  assert.ok(sink > -0.01, `шлем не тонет в теле (${sink.toFixed(3)})`);

  const ys = vs.map((v) => v[1]);
  assert.ok(Math.max(...ys) > prof.yMax + prof.h * 0.02, 'купол выше макушки');
  assert.ok(Math.min(...ys) > prof.yMin + prof.h * 0.2, 'купол не сползает к земле');

  // толщина: у края купол — не плёнка
  const rAtRim = vs.filter((v) => Math.abs(v[1] - (prof.yMin + prof.h * 0.62)) < prof.h * 0.05)
    .map((v) => Math.hypot(v[0] - prof.cx, v[2] - prof.cz));
  assert.ok(rAtRim.length > 4, 'у края шлема есть вершины');
  assert.ok(Math.max(...rAtRim) - Math.min(...rAtRim) > prof.h * 0.03,
    `у края видимая толщина (${(Math.max(...rAtRim) - Math.min(...rAtRim)).toFixed(3)})`);

  // спереди край выше, чем на затылке: лицо открыто
  assert.ok(cap.rimY > cap.rimBack + prof.h * 0.1, 'спереди купол поднят выше затылка');
  // потёки: край гуляет по высоте
  const rimHeights = [];
  for (let i = 0; i < 24; i += 1) rimHeights.push(cap.rimAt((i / 24) * Math.PI * 2) - cap.dipAt((i / 24) * Math.PI * 2));
  assert.ok(Math.max(...rimHeights) - Math.min(...rimHeights) > prof.h * 0.05,
    `по краю свисают потёки (перепад ${(Math.max(...rimHeights) - Math.min(...rimHeights)).toFixed(3)})`);
  assert.ok(cap.drops.length >= 3, 'на потёках висят капли');
});

// 3. Подол: воротник вокруг основания, не тонет, не уходит под землю
check('подол-воротник обхватывает основание', () => {
  const prof = ellipsoidProfile();
  const skirt = SET.skirtSolid({ profile: prof });
  const vs = vertsOf(skirt.geo);
  // каждая вершина тела ниже верха воротника — внутри него
  let worst = Infinity;
  const pts = ellipsoidPts();
  for (let i = 0; i < pts.length; i += 3) {
    const x = pts[i]; const y = pts[i + 1]; const z = pts[i + 2];
    const theta = Math.atan2(x - prof.cx, z - prof.cz);
    if (y > skirt.topAt(theta)) continue;
    const slack = skirt.rIn(y) - Math.hypot(x - prof.cx, z - prof.cz);
    if (slack < worst) worst = slack;
  }
  assert.ok(worst > 0, `низ тела внутри воротника (минимум ${worst.toFixed(3)})`);
  const { worst: sink } = worstSink(ellipsoidFit(), skirt.geo);
  assert.ok(sink > -0.01, `воротник не тонет в теле (${sink.toFixed(3)})`);

  const ys = vs.map((v) => v[1]);
  assert.ok(Math.min(...ys) >= prof.yMin - 0.01, 'воротник стоит на земле, а не под ней');
  assert.ok(Math.max(...ys) < prof.yMin + prof.h * 0.45, 'воротник сидит у основания');
  // воротник шире тела у земли — это пышный подол
  const lowR = vs.filter((v) => v[1] < prof.yMin + prof.h * 0.1).map((v) => Math.hypot(v[0], v[2]));
  assert.ok(Math.max(...lowR) > prof.rAt(prof.yMin + prof.h * 0.05) + prof.h * 0.02, 'подол выступает за тело');
});

// 4. Очки: две толстые линзы на осях глаз + перемычка
check('трюфельные очки — две линзы с ободками', () => {
  const fit = ellipsoidFit();
  const dirs = [new THREE.Vector3(-0.36, 0.1, 0.92).normalize(), new THREE.Vector3(0.36, 0.1, 0.92).normalize()];
  const gl = SET.glassesSolid({ fit, dirs });
  assert.equal(gl.lens.length, 2, 'две линзы');
  assert.equal(gl.rim.length, 2, 'два ободка');
  assert.ok(gl.bridge, 'есть перемычка между линзами');
  const sep = gl.centers[0].distanceTo(gl.centers[1]);
  assert.ok(sep > gl.radius, `линзы разнесены (${sep.toFixed(2)} против радиуса ${gl.radius.toFixed(2)})`);
  gl.centers.forEach((c, i) => {
    const dir = c.clone().sub(fit.center).normalize();
    assert.ok(dir.dot(dirs[i]) > 0.97, `линза ${i}: стоит на оси глаза`);
    // линза вынесена от поверхности: не плёнка
    const out = c.distanceTo(fit.center) - fit.radiusDir(dir);
    assert.ok(out > gl.radius * 0.15, `линза ${i}: торчит от тела (${out.toFixed(3)})`);
  });
  for (const g of [...gl.lens, ...gl.rim]) {
    const { worst } = worstSink(fit, g);
    assert.ok(worst > -0.01, `очки не тонут (${worst.toFixed(3)})`);
  }
});

// 5. Браслет: кольцо, рука проходит в дырку
check('какао-браслет — кольцо вокруг руки', () => {
  const geo = SET.cuffSolid({ radius: 0.24, tube: 0.07 });
  geo.computeBoundingBox();
  const b = geo.boundingBox;
  assert.ok(Math.abs(b.max.y - b.min.y - 0.14) < 0.01, 'кольцо толстое, но плоское по оси');
  const vs = vertsOf(geo);
  const rMin = Math.min(...vs.map((v) => Math.hypot(v[0], v[2])));
  assert.ok(rMin > 0.15, `в кольце есть дырка для руки (${rMin.toFixed(2)})`);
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

// 6. Сет на модели: шлем обхватывает голову, подол — основание
check('на модели: шлем обхватывает голову, ничего не вылезает', () => {
  const sl = S.createSlime({ highQuality: true, color: 'blue', eyeStyle: 'amethyst', body: 'model' });
  assert.equal(sl.isModel, true, 'собралась модель');
  S.setWeapon(sl, 'sword');
  const t0 = Date.now();
  const set = S.setSlimeItems(sl, LOADOUT);
  const ms = Date.now() - t0;
  assert.ok(ms < 1500, `сборка сета быстрая (${ms} мс)`);
  assert.ok(set && set.fit && set.profile, 'профиль и поле тела построены');
  for (const key of ['cap', 'eyes', 'hand', 'skirt']) assert.ok(set.parts[key], `${key}: предмет надет`);
  assert.equal(set.group.parent, sl.skinMesh, 'сет висит на самом теле — едет вместе с ним и его сквошем');
  assert.equal(set.parts.cap.parent, set.group, 'шлем — в группе сета');

  const prof = set.profile;
  const cap = set.cap;
  const skirt = set.skirt;
  const pts = SET.collectPoints([sl.skinMesh], sl.skinMesh);

  // ГЛАВНОЕ: всё, что выше края шлема, спрятано внутри купола
  let worst = Infinity; let at = null;
  for (let i = 0; i < pts.length; i += 3) {
    const x = pts[i]; const y = pts[i + 1]; const z = pts[i + 2];
    const theta = Math.atan2(x - prof.cx, z - prof.cz);
    if (y <= cap.rimAt(theta)) continue;
    const slack = cap.radiusAt(y, theta) - Math.hypot(x - prof.cx, z - prof.cz);
    if (slack < worst) { worst = slack; at = [x, y, z]; }
  }
  assert.ok(worst > 0.01, `макушка целиком в шлеме (минимум ${worst.toFixed(3)} у ${at && at.map((v) => v.toFixed(2))})`);

  // и низ — внутри воротника
  let worstS = Infinity;
  for (let i = 0; i < pts.length; i += 3) {
    const x = pts[i]; const y = pts[i + 1]; const z = pts[i + 2];
    const theta = Math.atan2(x - prof.cx, z - prof.cz);
    if (y > skirt.topAt(theta)) continue;
    const slack = skirt.rIn(y) - Math.hypot(x - prof.cx, z - prof.cz);
    if (slack < worstS) worstS = slack;
  }
  assert.ok(worstS > 0, `основание внутри воротника (минимум ${worstS.toFixed(3)})`);

  // ничего не уходит под землю
  for (const key of ['cap', 'skirt']) {
    const ys = vertsOf(set[key].geo).map((v) => v[1]);
    assert.ok(Math.min(...ys) > prof.yMin - 0.01, `${key}: не уходит под землю`);
  }
  // шлем не наезжает на очки: его передний край выше линз
  const eyeTop = Math.max(...set.glasses.centers.map((c) => c.y));
  assert.ok(cap.rimY > eyeTop, `передний край шлема выше линз (${cap.rimY.toFixed(2)} > ${eyeTop.toFixed(2)})`);
  // очки — две отдельные линзы, а не размазанное пятно
  assert.equal(set.glasses.lens.length, 2, 'две линзы');
  assert.ok(set.glasses.radius > prof.h * 0.1, `линзы крупные (R=${set.glasses.radius.toFixed(2)})`);

  // расстановка предметов по телу
  const capY = vertsOf(set.cap.geo).map((v) => v[1]);
  const skirtY = vertsOf(set.skirt.geo).map((v) => v[1]);
  assert.ok(Math.min(...capY) > Math.max(...skirtY), 'шлем и воротник не спорят за одно место');

  // браслет сидит на руке
  S.updateSlime(sl, 1 / 60, 0.5, { x: 0, z: 0 });
  const ring = set.parts.hand;
  const handLocal = sl.skinMesh.worldToLocal(sl.hand.getWorldPosition(new THREE.Vector3()));
  const ringPos = ring.position;
  const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(ring.quaternion);
  const toHand = handLocal.clone().sub(ringPos);
  assert.ok(toHand.length() > 0.1, 'браслет не в самой кисти, а на руке');
  assert.ok(Math.abs(axis.dot(toHand.normalize())) > 0.95, 'кольцо смотрит вдоль руки');

  // снятие и повторная сборка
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
  assert.ok(set && set.profile, 'профиль тела построен');
  for (const key of ['cap', 'eyes', 'hand', 'skirt']) assert.ok(set.parts[key], `${key}: надет`);
  const prof = set.profile;
  const pts = SET.collectPoints([sl.skinMesh || sl.body], sl.skinMesh || sl.body);
  let worst = Infinity;
  for (let i = 0; i < pts.length; i += 3) {
    const x = pts[i]; const y = pts[i + 1]; const z = pts[i + 2];
    const theta = Math.atan2(x - prof.cx, z - prof.cz);
    if (y <= set.cap.rimAt(theta)) continue;
    worst = Math.min(worst, set.cap.radiusAt(y, theta) - Math.hypot(x - prof.cx, z - prof.cz));
  }
  assert.ok(worst > 0.005, `желе целиком в шлеме (минимум ${worst.toFixed(3)})`);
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
  const game = fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  assert.ok(/equippedSet\(this\.state\)/.test(game), 'игра берёт сет из состояния');
  assert.ok(/setSlimeItems\(this\.slime/.test(game), 'и надевает его на слизня');
  const ui = fs.readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  assert.ok(/\.\.\.equippedSet\(cur\.state\)/.test(ui), 'подиум получает весь сет');
  const podium = fs.readFileSync(new URL('../src/podium.js', import.meta.url), 'utf8');
  assert.ok(/setSlimeItems\(podium\.sl/.test(podium), 'подиум надевает сет');
});

// 9. Скины предметов остаются иконками в инвентаре
check('у каждого предмета сета есть картинка-иконка и скин', () => {
  for (const slot of SLOTS) {
    if (slot.id === 'core') continue;
    for (const name of [`${slot.id}.png`, `${slot.id}-skin.png`]) {
      const file = new URL(`../public/items/${name}`, import.meta.url);
      assert.ok(fs.existsSync(file), `${slot.id}: ${name} на месте`);
      assert.ok(fs.statSync(file).size > 8000, `${slot.id}: ${name} не пустой`);
    }
  }
});

for (const name of ok) console.log(`ok: ${name}`);
console.log(`OK: шоколадный сет — ${ok.length} проверок пройдено`);
