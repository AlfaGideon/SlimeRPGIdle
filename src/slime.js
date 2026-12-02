import * as THREE from 'three';
import { makeBlobShadow } from './blob.js';
import { createWeaponRig, setWeapon, idlePose, startAttack, updateWeaponRig } from './weapons.js';
import { createModelSlime, updateModelSlime, modelAttack, modelMood, modelPoke } from './slimeModel.js';
import { setSlimeSet, updateSlimeSet } from './setItems.js';
import { PALETTE, EYE_STYLES } from './looks.js';
import { createCoreItem, setCoreArt, updateCoreItem, updateCoreDrift } from './coreItem.js';

// Слизень игрока. Два тела за одним интерфейсом:
//  • 'model' — готовая модель public/models/blue_slime.glb (основной вариант, src/slimeModel.js):
//    клипы idle/happy/eat/sleep/sad/angry/pull/fly/fire, лица, squash и подскок;
//  • 'jelly' — процедурное желе на массе-пружинах (этот файл): мягкое тело с бахромой внизу,
//    ритмичная пульсация, толчки при движении, плоские глаза на поверхности.
// Общий интерфейс: root, pivot, pal, s, kind, hand/weapon/rig; оружие живёт в src/weapons.js.

// Палитры и стили глаз — общие для модели и желе (src/looks.js)
export { PALETTE, EYE_STYLES };
const eyeTexCache = {};
function eyeCanvas(draw) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  draw(g);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
// три слоя глаза: белок с контуром, радужка с бликами (двигается), верхнее веко
function eyeLayers(id) {
  if (eyeTexCache[id]) return eyeTexCache[id];
  const st = EYE_STYLES[id] || EYE_STYLES.forest;
  const sclera = eyeCanvas((g) => {
    g.fillStyle = '#ffffff';
    g.beginPath(); g.ellipse(128, 128, 112, 116, 0, 0, Math.PI * 2); g.fill();
    g.lineWidth = 12; g.strokeStyle = '#120c08'; g.stroke();
  });
  const iris = eyeCanvas((g) => {
    const grad = g.createRadialGradient(128, 128, 14, 128, 128, 96);
    grad.addColorStop(0, st.glow); grad.addColorStop(0.35, st.iris); grad.addColorStop(1, st.deep);
    g.fillStyle = grad;
    g.beginPath(); g.ellipse(128, 128, 96, 98, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#0b0d10';
    g.beginPath(); g.ellipse(128, 130, 30, 46, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath(); g.ellipse(100, 104, 22, 26, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(152, 160, 10, 11, 0, 0, Math.PI * 2); g.fill();
  });
  const lid = eyeCanvas((g) => {
    g.fillStyle = 'rgba(12, 8, 6, 0.95)';
    g.beginPath();
    // лёгкое верхнее веко: только верхний край, без «сердитой» полосы
    g.moveTo(0, 0); g.lineTo(256, 0); g.lineTo(256, 58);
    g.quadraticCurveTo(128, 30, 0, 60); g.closePath(); g.fill();
    // ресница на внешнем краю
    g.strokeStyle = '#120c08'; g.lineWidth = 9; g.lineCap = 'round';
    g.beginPath(); g.moveTo(236, 56); g.quadraticCurveTo(250, 74, 244, 92); g.stroke();
  });
  eyeTexCache[id] = { sclera, iris, lid };
  return eyeTexCache[id];
}

function makeAnimeEye(id) {
  const t = eyeLayers(id);
  const group = new THREE.Group();
  const size = 0.36;
  const mk = (tex, z, scale = 1) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(size * scale, size * scale),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
    );
    m.position.z = z;
    m.renderOrder = 5;
    return m;
  };
  const sclera = mk(t.sclera, 0);
  const iris = mk(t.iris, 0.004, 0.62);
  const lid = mk(t.lid, 0.008);
  group.add(sclera, iris, lid);
  group.userData.iris = iris;
  return group;
}

// Единая точка входа: тело-модель (blue_slime.glb) или процедурное желе.
// Если модель ещё не загрузилась или её нет — молча падаем на желе, игра не ломается.
export function createSlime({ highQuality, color = 'blue', eyeStyle = 'forest', body = 'model' }) {
  if (body === 'model') {
    const model = createModelSlime({ highQuality, color, eyeStyle });
    if (model) return model;
  }
  return createJellySlime({ highQuality, color, eyeStyle });
}

function createJellySlime({ highQuality, color = 'green', eyeStyle = 'forest' }) {
  const pal = PALETTE[color] || PALETTE.green;
  const sl = {};
  const root = new THREE.Group();
  const pivot = new THREE.Group();
  root.add(pivot);

  // Тело: сфера с основанием на земле (центр тела на y=1)
  const geo = new THREE.SphereGeometry(1, 60, 44);
  geo.translate(0, 1, 0);
  const base = Float32Array.from(geo.attributes.position.array);

  const mat = new THREE.MeshPhysicalMaterial({
    color: pal.body,
    roughness: 0.25,
    metalness: 0,
    transmission: highQuality ? 0.65 : 0,
    thickness: 1.2,
    ior: 1.33,
    attenuationColor: new THREE.Color(pal.body).multiplyScalar(0.6),
    attenuationDistance: 0.9,
    clearcoat: 0.8,
    clearcoatRoughness: 0.15,
    specularIntensity: 0.6,
    transparent: !highQuality,
    opacity: highQuality ? 1 : 0.9,
    emissive: pal.body,
    emissiveIntensity: 0.12,
  });
  const body = new THREE.Mesh(geo, mat);
  body.castShadow = true;
  pivot.add(body);

  // юбка: нижний край-лужица, как у аниме-слизней; сидит на поверхности, колышется
  const skirtGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0.8, 0.42), new THREE.Vector2(0.9, 0.22), new THREE.Vector2(1.0, 0.08),
    new THREE.Vector2(1.08, 0.02), new THREE.Vector2(1.1, 0.0),
  ], 56);
  const skirtMat = new THREE.MeshPhysicalMaterial({
    color: pal.body, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.2,
    side: THREE.DoubleSide, transparent: true, opacity: 0.94, emissive: pal.body, emissiveIntensity: 0.1,
  });
  const skirt = new THREE.Mesh(skirtGeo, skirtMat);
  pivot.add(skirt);

  // Внутреннее ядро: неровный шар, который есть всегда (src/coreItem.js).
  // Пока ячейка пустая — это цвет ядра из палитры, с уровнем на шар ложится скин предмета.
  const core = new THREE.Group();
  const coreItem = createCoreItem({ art: '', radius: 0.25, color: pal.core, glow: pal.glow });
  core.add(coreItem);
  core.position.set(0, 0.9, 0);
  // ядро плавает в желе: база и предел, дальше которого не уходит
  core.userData.basePos = { x: 0, y: 0.9, z: 0 };
  core.userData.driftRadius = 0.2;
  pivot.add(core);

  const bubbleGeo = new THREE.SphereGeometry(1, 10, 8);
  const bubbleMat = new THREE.MeshStandardMaterial({
    color: pal.core, emissive: pal.glow, emissiveIntensity: 0.3,
    transparent: true, opacity: 0.4, roughness: 0.2,
  });
  const bubbles = [];
  for (let i = 0; i < 5; i++) {
    const m = new THREE.Mesh(bubbleGeo, bubbleMat);
    m.scale.setScalar(0.06 + Math.random() * 0.06);
    pivot.add(m);
    bubbles.push({ m, a: Math.random() * Math.PI * 2, r: 0.3 + Math.random() * 0.3, y: 0.5 + Math.random() * 0.8, spd: 0.4 + Math.random() * 0.5 });
  }

  // Глаза: плоские диски на поверхности тела, прикреплены к телу (pivot)
  const eyes = [];
  const eyeDirs = [new THREE.Vector3(-0.38, 0.28, 0.88).normalize(), new THREE.Vector3(0.38, 0.28, 0.88).normalize()];
  for (let i = 0; i < eyeDirs.length; i++) {
    const eye = makeAnimeEye(eyeStyle);
    eye.renderOrder = 5;
    pivot.add(eye);
    eyes.push(eye);
  }

  // Рука со оружием: общий риг из src/weapons.js (rig → hand → weapon + трубки-руки).
  // Материал рук — материал тела, поэтому отростки выглядят как часть желе.
  createWeaponRig(sl, pivot, mat, { rigY: 1, reach: 0.4, anchor: 0.45, anchorY: 0.25, anchorZ: 0.05 });
  const blob = makeBlobShadow(3.2);
  root.add(blob);

  Object.assign(sl, {
    isModel: false,
    root, pivot, body, geo, base, mat, core, coreItem, coreArt: '', bubbles, eyes, eyeDirs, blob, skirt,
    pal,
    s: {
      phase: Math.random() * Math.PI * 2, // фаза пульсации
      thrust: 0,                          // 0..1: сила толчка (пиковое сжатие)
      ox: 0, oz: 0, vx: 0, vz: 0,         // запаздывание желе
      squash: 0,                          // удар
      flash: 0,                           // вспышка урона
      attackT: 0,                         // анимация взмаха
      blinkT: 0, nextBlink: 2 + Math.random() * 3,
      speed: 0,
      aim: 0,
      style: 'melee',
      combo: 0,
      draw: 0,                             // натяжение тетивы (лук)
      yaw: 0,                              // текущий поворот руки к цели
      pose: idlePose('sword'),             // сглаженная поза руки
    },
  });
  return sl;
}

// ---------- мягкое тело: масса-пружина ----------
// Каждая вершина — частица. Соседние связаны пружинами, есть возврат к форме (актуатор
// пульсации), сглаживание изгиба и инерция от ускорения. Пульсация — сила, которая
// распространяется по телу с запаздыванием, поэтому выглядит как живая жидкость, а не надувание.

const SEG_W = 60;
const SEG_H = 44;
const HALF_STEP = 1 / 120;

function buildSoftBody(sl) {
  const N = sl.geo.attributes.position.count;
  const rest = sl.base;
  const pos = Float32Array.from(rest);
  const vel = new Float32Array(N * 3);
  const W1 = SEG_W + 1;
  const nb = [];
  for (let iy = 0; iy <= SEG_H; iy++) {
    for (let ix = 0; ix <= SEG_W; ix++) {
      const idx = iy * W1 + ix;
      const list = [];
      const left = iy * W1 + ((ix - 1 + SEG_W) % SEG_W);
      const right = iy * W1 + ((ix + 1) % SEG_W);
      list.push(left, right);
      if (iy > 0) list.push((iy - 1) * W1 + ix);
      if (iy < SEG_H) list.push((iy + 1) * W1 + ix);
      nb.push(list);
      void idx;
    }
  }
  // связи для пружин: исходная длина (rest-разность) считается в шаге
  sl.sb = { pos, vel, nb, N, lastVel: new THREE.Vector3() };

  // глаза приклеиваются к конкретным вершинам поверхности
  const center = new THREE.Vector3(0, 1, 0);
  sl.eyeVerts = sl.eyeDirs.map((d) => {
    let best = 0;
    let bestDot = -2;
    for (let i = 0; i < N; i++) {
      const v = new THREE.Vector3(rest[i * 3] - center.x, rest[i * 3 + 1] - center.y, rest[i * 3 + 2] - center.z).normalize();
      const dot = v.dot(d);
      if (dot > bestDot) {
        bestDot = dot;
        best = i;
      }
    }
    return best;
  });
}

function stepSoftBody(sl, h, t, beat, squash, accel) {
  const { pos, vel, nb, N } = sl.sb;
  const rest = sl.base;
  const K_SHAPE = 46;   // возврат к форме (актуатор)
  const K_EDGE = 26;    // упругость связей
  const K_BEND = 22;    // сглаживание изгиба (без складок)
  const DAMP = 4.5;     // вязкость
  const INERTIA = 0.9;  // запаздывание от ускорения
  const K_GRAB = 140;   // сила захвата пальцем

  for (let i = 0; i < N; i++) {
    const i3 = i * 3;
    const bx = rest[i3];
    const by = rest[i3 + 1];
    const bz = rest[i3 + 2];
    const py = by - 1;
    const ang = Math.atan2(bz, bx);
    const top = Math.max(0, py);     // верх тела
    const low = Math.max(0, -py);    // низ тела

    // цель актуатора: верх раздувается при расслаблении, низ сжимается и толкает
    // волна бежит вверх по куполу с запаздыванием
    const wave = Math.sin(ang * 3 + t * 6 - py * 4) * 0.035 * (1 - low);
    const ty = 1 + py * (1 + 0.2 * beat - 0.25 * squash) + low * 0.12 * Math.max(0, -beat);
    const rxz = 1 - 0.1 * beat - 0.12 * squash + wave;
    const tx = bx * rxz;
    const tz = bz * rxz;

    // захват пальцем: ближайший узел тянется к точке под пальцем (пружина)
    const g = sl.grab;
    let gx = 0, gy = 0, gz = 0;
    if (g && g.i === i) {
      gx = K_GRAB * (g.x - pos[i3]) - 6 * vel[i3];
      gy = K_GRAB * (g.y - pos[i3 + 1]) - 6 * vel[i3 + 1];
      gz = K_GRAB * (g.z - pos[i3 + 2]) - 6 * vel[i3 + 2];
    }
    let fx = -K_SHAPE * (pos[i3] - tx) - DAMP * vel[i3] - INERTIA * accel.x;
    let fy = -K_SHAPE * (pos[i3 + 1] - ty) - DAMP * vel[i3 + 1] - INERTIA * accel.y;
    let fz = -K_SHAPE * (pos[i3 + 2] - tz) - DAMP * vel[i3 + 2] - INERTIA * accel.z;

    // связи и изгиб с соседями
    const list = nb[i];
    let ax = 0, ay = 0, az = 0;
    for (const j of list) {
      const j3 = j * 3;
      ax += pos[j3]; ay += pos[j3 + 1]; az += pos[j3 + 2];
      const dxr = rest[j3] - bx;
      const dyr = rest[j3 + 1] - by;
      const dzr = rest[j3 + 2] - bz;
      fx += K_EDGE * (pos[j3] - pos[i3] - dxr);
      fy += K_EDGE * (pos[j3 + 1] - pos[i3 + 1] - dyr);
      fz += K_EDGE * (pos[j3 + 2] - pos[i3 + 2] - dzr);
    }
    const inv = 1 / list.length;
    fx += K_BEND * (ax * inv - pos[i3]);
    fy += K_BEND * (ay * inv - pos[i3 + 1]);
    fz += K_BEND * (az * inv - pos[i3 + 2]);

    fx += gx; fy += gy; fz += gz;
    vel[i3] += fx * h;
    vel[i3 + 1] += fy * h;
    vel[i3 + 2] += fz * h;
  }

  // интеграция и опора о землю
  for (let i = 0; i < N; i++) {
    const i3 = i * 3;
    pos[i3] += vel[i3] * h;
    pos[i3 + 1] += vel[i3 + 1] * h;
    pos[i3 + 2] += vel[i3 + 2] * h;
    if (pos[i3 + 1] < 0) {
      pos[i3 + 1] = 0;
      vel[i3 + 1] = Math.max(0, vel[i3 + 1]) * 0.2;
      vel[i3] *= 0.85;
      vel[i3 + 2] *= 0.85;
    }
  }
}

// Обновление слизня. vel — скорость слизня в мире (x, z).
// Тело-модель живёт в src/slimeModel.js, желе — здесь, ниже.
// Вставленный в ячейку предмет: пусто — светится ячейка, есть предмет — плавает он.
export function setSlimeCore(sl, art) {
  if (!sl || !sl.coreItem) return;
  const next = art || '';
  if (sl.coreArt === next) return;
  sl.coreArt = next;
  // форма ядра не меняется — меняется только скин на нём
  setCoreArt(sl.coreItem, next);
}

export function slimeCoreArt(sl) { return sl ? sl.coreArt || '' : ''; }

// Шоколадный сет на теле: шлем, очки, рукав, пояс. loadout — пути скинов по ячейкам,
// пустая строка снимает предмет. Сами предметы облегают поверхность тела (src/setItems.js).
export function setSlimeItems(sl, loadout, options = {}) {
  return setSlimeSet(sl, loadout || {}, options);
}

export function updateSlime(sl, dt, t, vel) {
  updateSlimeBody(sl, dt, t, vel);
  // сет обновляем последним: кисть уже в новой позе, и колпак сразу смотрит как надо
  if (sl.setItems) updateSlimeSet(sl, dt, t);
}

function updateSlimeBody(sl, dt, t, vel) {
  if (sl.coreItem) updateCoreItem(sl.coreItem, dt, t);
  if (sl.core) updateCoreDrift(sl.core, dt, t, vel || { x: 0, z: 0 });
  if (sl.isModel) {
    updateModelSlime(sl, dt, t, vel);
    return;
  }
  const s = sl.s;
  if (!sl.sb) buildSoftBody(sl);
  const moving = Math.hypot(vel.x, vel.z) > 0.3;

  // ритм пульсации: быстрее при движении
  s.phase += dt * (moving ? 5.0 : 2.8);
  const beat = Math.sin(s.phase);
  s.thrust = THREE.MathUtils.lerp(s.thrust, Math.max(0, -beat), 0.25);

  s.speed = Math.hypot(vel.x, vel.z);
  s.squash *= Math.exp(-dt * 9);
  s.flash = Math.max(0, s.flash - dt * 3);
  s.attackT = Math.max(0, s.attackT - dt);

  // ускорение слизня (для инерции желе)
  const accel = new THREE.Vector3(
    (vel.x - sl.sb.lastVel.x) / Math.max(dt, 1e-4),
    0,
    (vel.z - sl.sb.lastVel.z) / Math.max(dt, 1e-4)
  );
  sl.sb.lastVel.set(vel.x, 0, vel.z);
  accel.clampLength(0, 60);

  // физика: несколько подшагов для устойчивости
  const steps = Math.min(4, Math.max(1, Math.ceil(dt / HALF_STEP)));
  const h = dt / steps;
  for (let k = 0; k < steps; k++) stepSoftBody(sl, h, t, beat, s.squash, accel);

  // обновляем вершины меша
  const attr = sl.geo.attributes.position;
  const { pos } = sl.sb;
  for (let i = 0; i < attr.count; i++) {
    attr.setXYZ(i, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  }
  attr.needsUpdate = true;
  sl.geo.computeVertexNormals();
  sl.root.position.y = 0;

  // глаза: лежат на поверхности в выбранной вершине, плоские по нормали
  const normals = sl.geo.attributes.normal;
  const Z = new THREE.Vector3(0, 0, 1);
  const nrm = new THREE.Vector3();
  const blinkNow = s.blinkT > 0 ? 0.1 : 1;
  sl.eyes.forEach((e, i) => {
    const v = sl.eyeVerts[i];
    nrm.set(normals.getX(v), normals.getY(v), normals.getZ(v)).normalize();
    e.position.set(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]).addScaledVector(nrm, 0.05);
    e.quaternion.setFromUnitVectors(Z, nrm);
    e.scale.set(1, blinkNow, 1);
    // радужка смотрит по сторонам: мягкие блуждания взгляда и пульс зрачка
    const ir = e.userData.iris;
    if (ir) {
      const lx = Math.sin(t * 0.7 + i * 0.4) * 0.5 + Math.sin(t * 2.3 + i) * 0.12;
      const ly = Math.sin(t * 0.45 + i) * 0.3;
      ir.position.set(lx * 0.07, ly * 0.06 - 0.01, 0.004);
      const dil = 1 + Math.sin(t * 0.9 + i) * 0.06;
      ir.scale.set(dil, dil, 1);
    }
  });

  // юбка дышит и колышется вокруг основания
  if (sl.skirt) {
    const w = Math.sin(t * 3.1 + sl.s.phase) * 0.03 + sl.s.thrust * 0.05;
    sl.skirt.scale.set(1 + w, 1 - w * 0.6, 1 + w);
    sl.skirt.rotation.y = Math.sin(t * 0.7) * 0.06;
  }

  // ядро и пузыри внутри, с запаздыванием
  // ядро живёт по своей физике (updateCoreDrift в начале кадра): здесь только поджимаем
  // его базу вместе с телом, чтобы оно не отставало от самой фигуры
  for (const b of sl.bubbles) {
    b.a += dt * b.spd;
    b.m.position.set(
      -s.ox * 0.3 + Math.cos(b.a) * b.r,
      b.y + Math.sin(t * 1.3 + b.a) * 0.08,
      -s.oz * 0.3 + Math.sin(b.a) * b.r
    );
  }

  // моргание
  s.nextBlink -= dt;
  if (s.nextBlink <= 0) {
    s.blinkT = 0.14;
    s.nextBlink = 2 + Math.random() * 3;
  }
  s.blinkT = Math.max(0, s.blinkT - dt);

  // оружие: покачивание и взмах при атаке (общий риг, src/weapons.js)
  updateWeaponRig(sl, dt, t);

  // наклон при движении: тело подаётся вперёд
  const lean = Math.min(s.speed, 8) / 8;
  sl.pivot.rotation.x = THREE.MathUtils.lerp(sl.pivot.rotation.x, lean * 0.08 * (vel.z > 0 ? -1 : 1), 0.15);
  sl.pivot.rotation.z = THREE.MathUtils.lerp(sl.pivot.rotation.z, -lean * 0.06 * Math.sign(vel.x || 0), 0.15);

  // тень: растёт при движении
  sl.blob.scale.setScalar(1 + Math.min(s.speed, 8) * 0.03 - s.thrust * 0.1);
  sl.blob.material.opacity = 0.7 - s.squash * 0.15;

  // вспышка урона
  sl.mat.emissive.setRGB(0.1 + s.flash * 0.7, 0.12 * (1 - s.flash), 0.1 * (1 - s.flash));
}

export function slimeSquash(sl, amount) {
  sl.s.squash = Math.max(sl.s.squash, amount);
  // у модели squash — это пружина объёма: даём импульс, тело колышется и успокаивается
  if (sl.isModel) sl.s.wobV = (sl.s.wobV || 0) + amount * 0.5;
}

export function slimeFlash(sl) {
  sl.s.flash = 1;
}

export function slimeAttackAnim(sl, aim, style, options = {}) {
  startAttack(sl, aim, style, options);
  if (sl.isModel) modelAttack(sl);
}

// Настроение: 'happy' | 'angry' | 'sad' | 'eat' | 'idle' — включает нужный клип модели.
// У желе выразительных клипов нет, вызов безопасно игнорируется.
export function slimeMood(sl, mood) {
  if (sl.isModel) modelMood(sl, mood);
}

// Оружие: меши, комбинации, точка выстрела — всё в src/weapons.js, реэкспорт для игры.
export { setWeapon, impactDelay, weaponMuzzle, weaponAimDir, startAttack } from './weapons.js';

// Тык по телу: вмятина в точке касания, желе пружинит обратно. worldPoint — точка на поверхности.
export function slimePoke(sl, worldPoint, strength = 1) {
  if (sl.isModel) {
    modelPoke(sl, worldPoint, strength);
    return;
  }
  if (!sl.sb) buildSoftBody(sl);
  const lp = sl.pivot.worldToLocal(worldPoint.clone());
  const { pos, vel, N } = sl.sb;
  const R = 1.1;
  for (let i = 0; i < N; i++) {
    const i3 = i * 3;
    const dx = lp.x - pos[i3];
    const dy = lp.y - pos[i3 + 1];
    const dz = lp.z - pos[i3 + 2];
    const d = Math.hypot(dx, dy, dz);
    if (d < R) {
      const w = (1 - d / R) ** 2;
      const k = strength * w * 2.5 / Math.max(d, 1e-3);
      vel[i3] += dx * k;
      vel[i3 + 1] += dy * k;
      vel[i3 + 2] += dz * k;
    }
  }
  sl.s.squash = Math.max(sl.s.squash, 0.5 * strength);
}

// Захват мягкого тела пальцем (как в jelly-ghost): ближайший узел тянется за пальцем
export function slimeGrab(sl, worldPoint) {
  if (sl.isModel) return false; // у модели нет мягких вершин: тянуть нечего
  if (!sl.sb) buildSoftBody(sl);
  const lp = sl.pivot.worldToLocal(worldPoint.clone());
  const { pos, N } = sl.sb;
  let best = -1, bestD = Infinity;
  for (let i = 0; i < N; i++) {
    const i3 = i * 3;
    const d = Math.hypot(lp.x - pos[i3], lp.y - pos[i3 + 1], lp.z - pos[i3 + 2]);
    if (d < bestD) { bestD = d; best = i; }
  }
  if (best < 0 || bestD > 0.9) return false; // палец не на теле
  sl.grab = { i: best, x: lp.x, y: lp.y, z: lp.z };
  return true;
}

export function slimeDragTo(sl, worldPoint) {
  if (sl.isModel || !sl.grab) return;
  const lp = sl.pivot.worldToLocal(worldPoint.clone());
  sl.grab.x = lp.x; sl.grab.y = lp.y; sl.grab.z = lp.z;
}

export function slimeRelease(sl) {
  sl.grab = null;
}
