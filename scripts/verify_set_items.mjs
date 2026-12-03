// Проверка шоколадного сета на теле: предметы — объёмные вещи, которые НАДЕВАЮТСЯ на слизня
// и ничего не проваливают. node scripts/verify_set_items.mjs
//
// Часть проверок — чистая геометрия на аналитическом теле (эллипсоид): профиль «радиус по
// высоте», обхват куполом и поясом, очки на осях глаз. Часть — настоящая модель
// public/models/blue_slime.glb: ни одна вершина тела выше края шлема не должна оказаться
// снаружи купола (та самая «задница вылезает за шлем»), а пояс — на теле выше выступов.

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
const SK = await import('../src/skins.js');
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

// телесная геометрия для корки: эллипсоид с индексами, как у настоящего меша
function ellipsoidGeometry(segW = 96, segH = 64) {
  const g = new THREE.SphereGeometry(1, segW, segH);
  const pos = g.attributes.position;
  const nrm = g.attributes.normal;
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 1) {
    v.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nrm, i);
    pos.setXYZ(i, v.x * GEO.rx, GEO.cy + v.y * GEO.ry, v.z * GEO.rz);
    // нормаль эллипсоида
    const nx = v.x / (GEO.rx * GEO.rx);
    const ny = v.y / (GEO.ry * GEO.ry);
    const nz = v.z / (GEO.rz * GEO.rz);
    const l = Math.hypot(nx, ny, nz) || 1;
    nrm.setXYZ(i, nx / l, ny / l, nz / l);
  }
  const idx = [];
  for (let i = 0; i < g.index.count; i += 1) idx.push(g.index.getX(i));
  return {
    positions: Float32Array.from(pos.array),
    normals: Float32Array.from(nrm.array),
    indices: idx,
  };
}

// 2. Шлем: шапка по голове, обхватывает макушку, спереди козырёк и край выше
check('шлем-шапка обхватывает голову и не проваливается', () => {
  const prof = ellipsoidProfile();
  const cap = SET.capSolid({ profile: prof, rimY: prof.yMin + prof.h * 0.66, rimBack: prof.yMin + prof.h * 0.46 });
  const vs = vertsOf(cap.geo);
  assert.ok(vs.length > 2000, 'сетка шлема плотная');

  // обхват: любая точка тела выше края — внутри шлема
  const pts = ellipsoidPts();
  let worst = Infinity;
  for (let i = 0; i < pts.length; i += 3) {
    const x = pts[i]; const y = pts[i + 1]; const z = pts[i + 2];
    const theta = Math.atan2(x - prof.cx, z - prof.cz);
    if (y <= cap.rimAt(theta)) continue;
    const slack = cap.radiusAt(y, theta) - Math.hypot(x - prof.cx, z - prof.cz);
    if (slack < worst) worst = slack;
  }
  assert.ok(worst > 0.005, `голова целиком внутри шлема (минимум ${worst.toFixed(3)})`);

  const ys = vs.map((v) => v[1]);
  assert.ok(Math.max(...ys) > prof.yMax + prof.h * 0.01, 'купол выше макушки');
  assert.ok(Math.min(...ys) > prof.yMin + prof.h * 0.35, 'шлем не сползает к основанию');
  // сверху шлем закрыт: нет вершин-«дырки» на оси
  const topRing = vs.filter((v) => v[1] > cap.apexY - 1e-4).map((v) => Math.hypot(v[0] - prof.cx, v[2] - prof.cz));
  assert.ok(topRing.length > 0, 'на макушке есть полюс');
  assert.ok(Math.min(...topRing) < prof.h * 0.02, `макушка закрыта полюсом (радиус ${Math.min(...topRing).toFixed(3)})`);
  const above = vs.filter((v) => v[1] > cap.apexY + 1e-4);
  assert.equal(above.length, 0, 'над полюсом ничего не торчит');

  // спереди край выше, чем на затылке
  assert.ok(cap.rimY > cap.rimBack + prof.h * 0.1, 'спереди шапка поднята над глазами');
  // козырёк: спереди шлем шире, чем на затылке
  const rimY = cap.rimY - prof.h * 0.02;
  const front = cap.radiusAt(rimY, 0);
  const back = cap.radiusAt(rimY, Math.PI);
  assert.ok(front > back * 1.06, `спереди есть козырёк (${front.toFixed(2)} против ${back.toFixed(2)})`);
  // потёки по краю
  const rimHeights = [];
  for (let i = 0; i < 24; i += 1) {
    const a = (i / 24) * Math.PI * 2;
    rimHeights.push(cap.rimAt(a) - cap.dipAt(a));
  }
  assert.ok(Math.max(...rimHeights) - Math.min(...rimHeights) > prof.h * 0.04,
    `по краю свисают потёки (перепад ${(Math.max(...rimHeights) - Math.min(...rimHeights)).toFixed(3)})`);
});

// 3. Пояс: выше выступов основания, толстая корка по телу
check('пояс сидит выше выступов и охватывает тело', () => {
  const prof = ellipsoidProfile();
  const ring = SET.beltRing({ profile: prof });
  const ys = vertsOf(ring.geo).map((v) => v[1]);
  assert.ok(Math.min(...ys) > prof.yMin + prof.h * 0.2,
    `пояс не лежит на земле (низ ${Math.min(...ys).toFixed(2)} при высоте ${prof.h.toFixed(2)})`);
  assert.ok(Math.max(...ys) < prof.yMin + prof.h * 0.62, 'пояс не залезает на голову');
  // языкá шоколада свисают ниже пояса
  const lows = [];
  for (let i = 0; i < 24; i += 1) lows.push(ring.lowAt((i / 24) * Math.PI * 2));
  assert.ok(Math.max(...lows) - Math.min(...lows) > prof.h * 0.04, 'у пояса рваный низ с потёками');
  // корка по телу: повторяет поверхность, а не висит вокруг
  const shell = SET.beltShell({ geometry: ellipsoidGeometry(), profile: prof });
  assert.ok(shell && shell.geo, 'корка по телу построилась');
  const sv = vertsOf(shell.geo);
  assert.ok(sv.length > 400, `корка плотная (${sv.length} вершин)`);
  const fit = ellipsoidFit();
  let worst = Infinity;
  for (const [x, y, z] of sv) {
    const d = new THREE.Vector3(x - fit.center.x, y - fit.center.y, z - fit.center.z);
    worst = Math.min(worst, d.length() - fit.radiusDir(d.clone().normalize()));
  }
  assert.ok(worst > -0.02 && worst < prof.h * 0.12,
    `пояс лежит на теле, а не вокруг (зазор ${worst.toFixed(3)})`);
  // толщина: пояс не плёнка
  const byAngle = new Map();
  for (const [x, y, z] of sv) {
    const k = Math.round(Math.atan2(x - prof.cx, z - prof.cz) * 6);
    const r = Math.hypot(x - prof.cx, z - prof.cz);
    const cur = byAngle.get(k);
    if (!cur || r > cur) byAngle.set(k, r);
  }
  assert.ok(byAngle.size > 8, 'пояс идёт по кругу');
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
    const out = c.distanceTo(fit.center) - fit.radiusDir(dir);
    assert.ok(out > gl.radius * 0.15, `линза ${i}: торчит от тела (${out.toFixed(3)})`);
  });
  for (const g of [...gl.lens, ...gl.rim]) {
    const { worst } = worstSink(fit, g);
    assert.ok(worst > -0.01, `очки не тонут (${worst.toFixed(3)})`);
  }
});

// 5. Рукав: корка вокруг плеча псевдоподии, едет с шейдерами руки
check('какао-рукав обхватывает руку и живёт в шейдерах тела', () => {
  const prof = ellipsoidProfile();
  const shoulder = new THREE.Vector3(GEO.rx * 0.93, GEO.cy - 0.05, 0.1);
  const geo = SET.sleeveShell({ geometry: ellipsoidGeometry(192, 128), profile: prof, shoulder });
  assert.ok(geo, 'рукав построился');
  const vs = vertsOf(geo);
  assert.ok(vs.length > 120, `рукав плотный (${vs.length})`);
  // все вершины — рядом с плечом, в кольце вокруг руки
  let minD = Infinity; let maxD = 0;
  for (const [x, y, z] of vs) {
    const d = Math.hypot(x - shoulder.x, y - shoulder.y, z - shoulder.z);
    minD = Math.min(minD, d); maxD = Math.max(maxD, d);
  }
  assert.ok(maxD < prof.h * 0.2, `рукав не расползается по телу (${maxD.toFixed(3)})`);
  assert.ok(minD < maxD * 0.7, 'рукав идёт кольцом вокруг руки');
  // у корки два слоя: внутри и снаружи
  const radii = vs.map((v) => Math.hypot(v[0] - shoulder.x, v[1] - shoulder.y, v[2] - shoulder.z));
  const uniq = new Set(radii.map((r) => r.toFixed(3)));
  assert.ok(uniq.size > 20, 'у рукава настоящая толщина, а не плёнка');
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

// 6. Сет на модели: шлем обхватывает голову, пояс сидит выше выступов, рукав на руке
check('на модели: шлем обхватывает голову, пояс выше выступов', () => {
  const sl = S.createSlime({ highQuality: true, color: 'blue', eyeStyle: 'amethyst', body: 'model' });
  assert.equal(sl.isModel, true, 'собралась модель');
  S.setWeapon(sl, 'sword');
  const t0 = Date.now();
  const set = S.setSlimeItems(sl, LOADOUT);
  const ms = Date.now() - t0;
  assert.ok(ms < 2000, `сборка сета быстрая (${ms} мс)`);
  assert.ok(set && set.fit && set.profile, 'профиль и поле тела построены');
  for (const key of ['cap', 'eyes', 'hand', 'skirt']) assert.ok(set.parts[key], `${key}: предмет надет`);
  assert.equal(set.group.parent, sl.skinMesh, 'сет висит на самом теле — едет вместе с ним и его сквошем');

  const prof = set.profile;
  const cap = set.cap;
  const belt = set.skirt;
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
  assert.ok(worst > 0.008, `макушка целиком в шлеме (минимум ${worst.toFixed(3)} у ${at && at.map((v) => v.toFixed(2))})`);

  // пояс: корка по телу, сидит выше выступов основания
  const beltYs = vertsOf(belt.geo).map((v) => v[1]);
  assert.ok(Math.min(...beltYs) > prof.yMin + prof.h * 0.18,
    `пояс не лежит на земле (низ ${Math.min(...beltYs).toFixed(2)})`);
  assert.ok(Math.max(...beltYs) < prof.yMin + prof.h * 0.62, 'пояс не залезает на голову');
  // пояс действительно на теле: его вершины рядом с поверхностью
  const fit = set.fit;
  let near = 0; let far = 0;
  for (const [x, y, z] of vertsOf(belt.geo)) {
    const d = new THREE.Vector3(x - fit.center.x, y - fit.center.y, z - fit.center.z);
    const gap = d.length() - fit.radiusDir(d.clone().normalize());
    if (gap < prof.h * 0.04) near += 1; else if (gap > prof.h * 0.1) far += 1;
  }
  assert.ok(near > far * 2, `пояс лежит на теле, а не висит вокруг (${near} против ${far})`);

  // шлем не наезжает на очки
  const eyeTop = Math.max(...set.glasses.centers.map((c) => c.y));
  assert.ok(cap.rimY > eyeTop, `передний край шлема выше линз (${cap.rimY.toFixed(2)} > ${eyeTop.toFixed(2)})`);

  // рукав: корка на руке и с шейдерами тела
  const sleeve = set.parts.hand;
  assert.equal(sleeve.name, 'set_hand', 'рукав на месте');
  assert.ok(sleeve.geometry.attributes.position.count > 200, 'рукав плотный');
  assert.equal(typeof sleeve.material.onBeforeCompile, 'function',
    'рукав получает шейдеры тела (едут с рукой и течением)');
  const shoulder = set.sleeve && set.sleeve.shoulder;
  assert.ok(shoulder, 'плечо псевдоподии известно');
  let maxD = 0;
  for (const [x, y, z] of vertsOf(sleeve.geometry)) {
    maxD = Math.max(maxD, Math.hypot(x - shoulder.x, y - shoulder.y, z - shoulder.z));
  }
  assert.ok(maxD < 0.42, `рукав сидит на руке, а не по всему телу (${maxD.toFixed(2)})`);

  // снятие и повторная сборка
  const again = S.setSlimeItems(sl, LOADOUT);
  assert.equal(again, set, 'тот же набор не пересобирается');
  S.setSlimeItems(sl, {});
  assert.equal(sl.setItems, null, 'пустой набор снимает всё');
  assert.equal(sl.skinMesh.children.filter((c) => c.name === 'slimeSet').length, 0, 'в теле не осталось группы сета');
});

// 7. Сет на теле-желе: те же четыре предмета, пояс — кольцом
check('сет надевается и на желе-тело', () => {
  const sl = S.createSlime({ highQuality: false, color: 'green', eyeStyle: 'forest', body: 'jelly' });
  assert.equal(sl.isModel, false, 'собралось желе');
  const set = S.setSlimeItems(sl, LOADOUT);
  assert.ok(set && set.profile, 'профиль тела построен');
  for (const key of ['cap', 'eyes', 'hand', 'skirt']) assert.ok(set.parts[key], `${key}: надет`);
  const prof = set.profile;
  const body = sl.skinMesh || sl.body;
  const pts = SET.collectPoints([body], body);
  let worst = Infinity;
  for (let i = 0; i < pts.length; i += 3) {
    const x = pts[i]; const y = pts[i + 1]; const z = pts[i + 2];
    const theta = Math.atan2(x - prof.cx, z - prof.cz);
    if (y <= set.cap.rimAt(theta)) continue;
    worst = Math.min(worst, set.cap.radiusAt(y, theta) - Math.hypot(x - prof.cx, z - prof.cz));
  }
  assert.ok(worst > 0.005, `желе целиком в шлеме (минимум ${worst.toFixed(3)})`);
  // на желе рукав — кольцо на кисти
  assert.ok(set.parts.hand.isMesh, 'на желе рукав — кольцо');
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
  const inv = fs.readFileSync(new URL('../src/inventory.js', import.meta.url), 'utf8');
  assert.ok(/currentLoadout\(\)/.test(inv) && /cap: on\('cap'\)/.test(inv), 'подиум получает весь сет');
  const podium = fs.readFileSync(new URL('../src/podium.js', import.meta.url), 'utf8');
  assert.ok(/setSlimeItems\(podium\.sl/.test(podium), 'подиум надевает сет');
});

// 9. Скины предметов остаются иконками в инвентаре
check('у каждого предмета сета есть картинка-иконка и скин', () => {
  for (const slot of SLOTS) {
    // ядро живёт в шаре, реликвии — кристаллы без картинок: у них нет иконки и скина
    if (slot.id === 'core' || slot.relic) continue;
    for (const name of [`${slot.id}.png`, `${slot.id}-skin.png`]) {
      const file = new URL(`../public/items/${name}`, import.meta.url);
      assert.ok(fs.existsSync(file), `${slot.id}: ${name} на месте`);
      assert.ok(fs.statSync(file).size > 8000, `${slot.id}: ${name} не пустой`);
    }
  }
});

// 10. Скин сета: каждый скин собирается на том же теле, у предметов свой материал
check('каждый скин сета собирается и перекрашивает предметы', () => {
  const sl = S.createSlime({ highQuality: false, color: 'blue', eyeStyle: 'forest', body: 'model' });
  let prev = null;
  const counts = {};
  // модель грузится асинхронно в других проверках — здесь берём тело, которое уже есть
  for (const id of SK.SKIN_IDS) {
    const set = S.setSlimeItems(sl, LOADOUT, { theme: id });
    assert.ok(set && set.profile, `${id}: сет собран`);
    assert.equal(set.theme, id, `${id}: скин записан в набор`);
    for (const key of ['cap', 'eyes', 'hand', 'skirt']) assert.ok(set.parts[key], `${id}: ${key} надет`);
    // материал каждого предмета знает свой скин
    const themes = new Set();
    set.group.traverse((o) => {
      if (o.isMesh && o.material && o.material.userData) themes.add(o.material.userData.theme);
    });
    assert.ok(themes.has(id), `${id}: материалы помечены скином`);
    counts[id] = set.group.children.length;
    if (prev) S.setSlimeItems(sl, {});
    prev = set;
  }
  // семейство «неон» добавляет к шлему ленту, козырёк и антенны — деталей больше
  const fam = (id) => SK.skinFamily(id);
  const choco = SK.SKIN_IDS.filter((id) => fam(id) === 'chocolate').map((id) => counts[id]);
  const neon = SK.SKIN_IDS.filter((id) => fam(id) === 'neon').map((id) => counts[id]);
  assert.ok(Math.max(...neon) > Math.max(...choco), 'у неонового семейства больше деталей шлема');
  // один и тот же скин не пересобирает набор, другой — пересобирает
  const a = S.setSlimeItems(sl, LOADOUT, { theme: 'neon' });
  assert.equal(S.setSlimeItems(sl, LOADOUT, { theme: 'neon' }), a, 'тот же скин — та же сборка');
  const b = S.setSlimeItems(sl, LOADOUT, { theme: 'frost' });
  assert.notEqual(b, a, 'смена скина пересобирает сет');
  assert.equal(b.theme, 'frost');
  S.setSlimeItems(sl, {});
  // игра и подиум передают скин вместе с нагрузкой
  const game = fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  // скин теперь не покупка, а самый многочисленный набор из надетого
  assert.ok(/theme: skin/.test(game) && /dominantSet\(this\.state\)/.test(game),
    'игра надевает набор по надетым предметам');
  const podium = fs.readFileSync(new URL('../src/podium.js', import.meta.url), 'utf8');
  assert.ok(/theme: loadout\.skin/.test(podium), 'подиум надевает выбранный скин');
});

for (const name of ok) console.log(`ok: ${name}`);
console.log(`OK: шоколадный сет — ${ok.length} проверок пройдено`);
