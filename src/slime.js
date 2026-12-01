import * as THREE from 'three';

// Живой слизень-медуза: мягкое тело с бахромой внизу, ритмичная пульсация,
// толчки при движении, плоские глаза на поверхности и оружие в «руке».

const PALETTE = {
  green: { body: 0x4fae6a, core: 0xd9f7d0, glow: 0x9be8a0 },
  amber: { body: 0xc7893a, core: 0xfff0c2, glow: 0xffc765 },
  violet: { body: 0x7e5bb8, core: 0xefe1ff, glow: 0xc49bff },
};

function makeBlobTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(10,20,10,0.6)');
  grad.addColorStop(0.6, 'rgba(10,20,10,0.25)');
  grad.addColorStop(1, 'rgba(10,20,10,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Плоский глаз: белый диск с зрачком, лежит на поверхности тела
function makeFlatEye(color) {
  const eye = new THREE.Group();
  const white = new THREE.Mesh(
    new THREE.CircleGeometry(0.17, 24),
    new THREE.MeshBasicMaterial({ color: 0xf2efe0 })
  );
  const pupil = new THREE.Mesh(
    new THREE.CircleGeometry(0.085, 20),
    new THREE.MeshBasicMaterial({ color })
  );
  pupil.position.z = 0.002;
  eye.add(white, pupil);
  return eye;
}

export function createSlime({ highQuality, color = 'green' }) {
  const pal = PALETTE[color] || PALETTE.green;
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

  // Внутреннее ядро и пузыри: тусклое свечение, без связи с глазами
  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.26, 3),
    new THREE.MeshStandardMaterial({ color: pal.core, emissive: pal.glow, emissiveIntensity: 0.9, roughness: 0.4 })
  );
  core.position.set(0, 0.9, 0);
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
    const eye = makeFlatEye(0x1a1f14);
    eye.renderOrder = 5;
    pivot.add(eye);
    eyes.push(eye);
  }

  // Рука со оружием. rig — центр тела, его поворот задаёт направление атаки (+z — вперёд).
  // hand — точка хвата у бока тела; weapon — меш оружия, ось +y = от рукояти к острию.
  const rig = new THREE.Group();
  rig.position.set(0, 1, 0);
  pivot.add(rig);
  const hand = new THREE.Group();
  hand.rotation.order = 'YXZ';
  rig.add(hand);
  const weapon = new THREE.Group();
  hand.add(weapon);

  const blob = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 3.2),
    new THREE.MeshBasicMaterial({ map: makeBlobTexture(), transparent: true, depthWrite: false })
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.03;
  root.add(blob);

  return {
    root, pivot, body, geo, base, mat, core, bubbles, eyes, eyeDirs, blob, rig, hand, weapon,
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
      pose: [0.95, -0.3, 0.3, 1.2, 0, 0],  // сглаженная поза руки
    },
  };
}

// ---------- оружие: меши, хват и комбинации ударов ----------
// Оружие держится в руке сбоку. Поза руки — ключевые кадры [t, px, py, pz, rx, ry, rz],
// в системе rig (лицом слизень смотрит в +z). Порядок углов YXZ.

const sMat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.2, ...o });
const WOOD = sMat(0x7a4f2b, { roughness: 0.85 });
const DARK_WOOD = sMat(0x4a2e19, { roughness: 0.8 });
const STEEL = sMat(0xc9d1d8, { roughness: 0.25, metalness: 0.85 });
const GOLD = sMat(0xd4a93a, { roughness: 0.35, metalness: 0.7 });
const CLOTH = sMat(0x9c2b22, { roughness: 0.7 });

function addPart(group, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  group.add(m);
  return m;
}

// Лук стоит вертикально: тетива со стороны слизня (z≈0), изгиб наружу вперёд (+z)
function buildBow(group, sl) {
  const limbCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0, 0.9, 0), new THREE.Vector3(0, 0, 0.62), new THREE.Vector3(0, -0.9, 0)
  );
  const limb = new THREE.Mesh(new THREE.TubeGeometry(limbCurve, 32, 0.035, 8), DARK_WOOD);
  limb.castShadow = true;
  group.add(limb);
  addPart(group, new THREE.CylinderGeometry(0.06, 0.06, 0.4, 10), WOOD, 0, 0, 0.3);
  // тетива: три точки, средняя оттягивается при натяжении
  const strGeo = new THREE.BufferGeometry();
  strGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.9, 0, 0, 0, 0, 0, -0.9, 0], 3));
  const string = new THREE.Line(strGeo, new THREE.LineBasicMaterial({ color: 0xf1e8cf }));
  group.add(string);
  // стрела на тетиве: появляется перед выстрелом
  const arrow = new THREE.Group();
  addPart(arrow, new THREE.CylinderGeometry(0.018, 0.018, 1.2, 6), WOOD, 0, 0, 0.35, Math.PI / 2, 0, 0);
  addPart(arrow, new THREE.ConeGeometry(0.05, 0.16, 6), STEEL, 0, 0, 0.98, Math.PI / 2, 0, 0);
  arrow.visible = false;
  group.add(arrow);
  sl.bowString = strGeo;
  sl.bowArrow = arrow;
}

function buildSword(group) {
  addPart(group, new THREE.SphereGeometry(0.07, 10, 8), GOLD, 0, -0.2, 0);
  addPart(group, new THREE.CylinderGeometry(0.045, 0.05, 0.42, 10), DARK_WOOD, 0, 0, 0);
  addPart(group, new THREE.BoxGeometry(0.42, 0.07, 0.1), GOLD, 0, 0.22, 0);
  addPart(group, new THREE.BoxGeometry(0.11, 1.2, 0.03), STEEL, 0, 0.9, 0);
  addPart(group, new THREE.ConeGeometry(0.055, 0.14, 4), STEEL, 0, 1.56, 0);
}

function buildSpear(group) {
  addPart(group, new THREE.CylinderGeometry(0.05, 0.055, 2.7, 10), WOOD, 0, 0.55, 0);
  addPart(group, new THREE.ConeGeometry(0.15, 0.5, 6), STEEL, 0, 2.05, 0);
  addPart(group, new THREE.BoxGeometry(0.1, 0.16, 0.02), CLOTH, 0, -0.55, 0);
  addPart(group, new THREE.SphereGeometry(0.05, 8, 6), GOLD, 0, -0.85, 0);
}

function buildStaff(group, sl) {
  addPart(group, new THREE.CylinderGeometry(0.04, 0.05, 2.6, 8), WOOD, 0, 0.5, 0);
  addPart(group, new THREE.TorusGeometry(0.13, 0.025, 6, 16), GOLD, 0, 1.75, 0, Math.PI / 2, 0, 0);
  const orb = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.2, 2),
    new THREE.MeshStandardMaterial({ color: sl.pal.glow, emissive: sl.pal.glow, emissiveIntensity: 1.6, roughness: 0.3 })
  );
  orb.position.set(0, 1.95, 0);
  group.add(orb);
  sl.orb = orb;
}

// Направление меча/копья горизонтально, по кругу вокруг тела (φ — угол в системе rig)
const SWEEP_R = 1.2;
const sw = (t, phi, y) => [t, SWEEP_R * Math.sin(phi), y, SWEEP_R * Math.cos(phi), Math.PI / 2, phi, 0];

// Комбинации: у каждого оружия несколько ударов, слизень выбирает следующий по кругу
const COMBOS = {
  sword: [
    { dur: 0.42, keys: [sw(0, 1.7, -0.2), sw(0.15, 0.3, -0.2), sw(0.3, -1.5, -0.2), sw(0.42, -1.0, -0.1)] },
    {
      dur: 0.46,
      keys: [
        [0.0, 0.55, 0.3, -0.5, -0.05, 0, -0.25],
        [0.16, 0.6, 1.25, -0.6, -0.1, 0, -0.2],
        [0.3, 0.55, -0.15, 1.05, 2.1, 0, 0],
        [0.46, 0.85, 0.0, 0.5, 0.6, 0, 0.1],
      ],
    },
    {
      dur: 0.44,
      keys: [
        [0.0, -0.7, -0.4, 0.95, 1.2, -0.8, 0],
        [0.18, 0.1, 0.25, 1.15, 0.9, 0.2, 0],
        [0.34, 1.0, 1.05, 0.1, 0.5, 0.9, 0],
        [0.44, 0.9, 0.3, 0.4, 0.6, 0.6, 0],
      ],
    },
  ],
  spear: [
    {
      dur: 0.5, // выпад вперёд: отвод, укол, возврат
      keys: [
        [0.0, 0.9, -0.35, -0.25, 1.25, 0, 0],
        [0.14, 0.9, -0.35, 0.2, 1.25, 0, 0],
        [0.24, 0.9, -0.35, 1.7, 1.25, 0, 0],
        [0.5, 0.9, -0.35, 0.3, 1.25, 0, 0],
      ],
    },
    { dur: 0.46, keys: [sw(0, 1.5, -0.3), sw(0.18, 0.3, -0.3), sw(0.34, -1.4, -0.3), sw(0.46, -1.0, -0.2)] },
    {
      dur: 0.5, // удар сверху древком
      keys: [
        [0.0, 0.7, 1.35, -0.35, -0.1, 0, 0],
        [0.16, 0.7, 1.35, -0.2, -0.1, 0, 0],
        [0.3, 0.7, -0.2, 1.2, 1.95, 0, 0],
        [0.5, 0.9, -0.3, 0.3, 1.25, 0, 0],
      ],
    },
  ],
  staff: [
    {
      dur: 0.5, // замах посохом, каст
      keys: [
        [0.0, 0.95, -0.4, 0.3, 0.12, 0, 0],
        [0.16, 0.95, 0.15, 0.05, -0.35, 0, 0],
        [0.3, 0.95, -0.2, 0.7, 0.25, 0, 0],
        [0.5, 0.95, -0.4, 0.3, 0.12, 0, 0],
      ],
    },
  ],
  bow: [{ dur: 0.5, keys: [[0.0, -0.95, -0.25, 0.35, 0, 0, 0], [0.5, -0.95, -0.25, 0.35, 0, 0, 0]] }],
};

const IDLE_POSE = {
  sword: [0.95, -0.2, 0.35, 0.6, 0, -0.15],
  spear: [0.9, -0.35, 0.3, 1.25, 0, 0],
  staff: [0.95, -0.4, 0.3, 0.12, 0, 0],
  bow: [-0.95, -0.25, 0.35, 0, 0, 0],
};

// Момент удара/выстрела внутри каждой комбинации (сек от начала атаки)
const IMPACT = {
  sword: [0.2, 0.3, 0.34],
  spear: [0.24, 0.3, 0.3],
  bow: [0.25],
  staff: [0.3],
};
// Задержка до попадания для текущей комбинации слизня
export function impactDelay(sl) {
  const list = IMPACT[sl.kind || 'sword'];
  return list[sl.s.combo % list.length];
}

export function setWeapon(sl, kind) {
  sl.weapon.clear();
  sl.kind = kind;
  if (kind === 'sword') buildSword(sl.weapon);
  else if (kind === 'spear') buildSpear(sl.weapon);
  else if (kind === 'bow') buildBow(sl.weapon, sl);
  else if (kind === 'staff') buildStaff(sl.weapon, sl);
  sl.s.pose = [...(IDLE_POSE[kind] || IDLE_POSE.sword)];
}

// Интерполяция по ключевым кадрам (плавная, без рывков)
function samplePose(keys, t) {
  if (t <= keys[0][0]) return keys[0].slice(1);
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (t <= b[0]) {
      const u0 = (t - a[0]) / Math.max(1e-4, b[0] - a[0]);
      const u = u0 * u0 * (3 - 2 * u0);
      return a.slice(1).map((v, k) => v + (b[k + 1] - v) * u);
    }
  }
  return keys[keys.length - 1].slice(1);
}

function updateWeaponPose(sl, dt, t) {
  const s = sl.s;
  const kind = sl.kind || 'sword';
  const attacking = s.attackT > 0;
  const combo = COMBOS[kind][s.combo % COMBOS[kind].length];
  const elapsed = attacking ? combo.dur - s.attackT : 0;

  // цель позы: в покое — рука у бока с лёгким дыханием, в атаке — ключевые кадры
  let target;
  if (attacking) {
    target = samplePose(combo.keys, elapsed);
  } else {
    const base = IDLE_POSE[kind] || IDLE_POSE.sword;
    target = [...base];
    target[1] += Math.sin(t * 2.2) * 0.03;
  }
  // сглаживание перехода между позами
  const k = 1 - Math.exp(-dt * 18);
  for (let i = 0; i < 6; i++) s.pose[i] += (target[i] - s.pose[i]) * k;

  // поворот всего оружия к цели; в покое слизень смотрит вперёд
  const yawGoal = attacking ? s.aim : 0;
  s.yaw += (yawGoal - s.yaw) * (1 - Math.exp(-dt * 10));
  sl.rig.rotation.y = s.yaw;

  const [px, py, pz, rx, ry, rz] = s.pose;
  sl.hand.position.set(px, py, pz);
  sl.hand.rotation.set(rx, ry, rz);

  // лук: натяжение тетивы и стрела
  if (kind === 'bow' && sl.bowString) {
    const tt = elapsed;
    const pull = attacking ? Math.min(1, Math.max(0, (tt - 0.02) / 0.22)) : 0;
    const release = attacking && tt > 0.25;
    s.draw = release ? 0 : pull;
    const nockZ = -s.draw * 0.45;
    const pos = sl.bowString.attributes.position;
    pos.setXYZ(1, 0, 0, nockZ);
    pos.needsUpdate = true;
    sl.bowArrow.visible = attacking && !release && s.draw > 0.02;
    sl.bowArrow.position.set(0, 0, nockZ);
  }
  // посох: свечение орба растёт при касте
  if (kind === 'staff' && sl.orb) {
    const glow = attacking ? Math.sin(Math.min(1, elapsed / 0.3) * Math.PI) : 0;
    sl.orb.material.emissiveIntensity = 1.6 + glow * 2.5;
    sl.orb.scale.setScalar(1 + glow * 0.25);
  }
}

// Мировая точка выстрела лука (тетива) и каста посоха — для снарядов
export function weaponMuzzle(sl) {
  const v = new THREE.Vector3();
  if (sl.kind === 'staff' && sl.orb) sl.orb.getWorldPosition(v);
  else sl.hand.getWorldPosition(v);
  return v;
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

// Ритмичная пульсация медузы + толчки. vel — скорость слизня в мире (x, z).
export function updateSlime(sl, dt, t, vel) {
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
  });

  // ядро и пузыри внутри, с запаздыванием
  sl.core.position.set(-s.ox * 0.5, 0.9 + Math.sin(t * 2) * 0.08, -s.oz * 0.5);
  sl.core.rotation.y += dt * 0.6;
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

  // оружие: покачивание и взмах при атаке
  // оружие: идёт за целью; при ударе делает дугу (меч) или выпад (копьё)
  updateWeaponPose(sl, dt, t);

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
  sl.s.squash = amount;
}

export function slimeFlash(sl) {
  sl.s.flash = 1;
}

export function slimeAttackAnim(sl, aim, style) {
  const s = sl.s;
  const list = COMBOS[sl.kind || 'sword'];
  s.combo = (s.combo + 1) % list.length;
  s.attackT = list[s.combo].dur;
  s.aim = aim;
  s.style = style;
}

// Тык по телу: вмятина в точке касания, желе пружинит обратно. worldPoint — точка на поверхности.
export function slimePoke(sl, worldPoint, strength = 1) {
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
