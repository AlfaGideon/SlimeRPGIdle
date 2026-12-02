import * as THREE from 'three';

// Оружие слизня: меши меча/копья/лука/посоха, «жидкая» рука-трубка, хват и комбинации ударов.
// Модуль общий для обоих тел слизня: процедурного желе (src/slime.js) и модели
// blue_slime.glb (src/slimeModel.js). Всё, что зависит от тела, берётся из sl:
//   sl.handReach   — насколько кисть вынесена от тела (0.4 у желе)
//   sl.anchors     — точки плеч и свободной руки в системе rig
//   sl.mat         — материал тела (из него делается рука-псевдоподия)

const sMat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.2, ...o });

// Процедурные текстуры оружия: дерево с волокнами, полированный металл, кожа, золото
function canvasTex(size, draw, repeatX = 1, repeatY = 1) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  return t;
}
function woodTex() {
  return canvasTex(256, (g, n) => {
    g.fillStyle = '#7a4f2b';
    g.fillRect(0, 0, n, n);
    for (let i = 0; i < 90; i++) {
      g.strokeStyle = `rgba(${40 + Math.random() * 40},${20 + Math.random() * 15},10,${0.15 + Math.random() * 0.25})`;
      g.lineWidth = 0.6 + Math.random() * 2.2;
      const y = Math.random() * n;
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= n; x += 16) g.lineTo(x, y + Math.sin(x * 0.04 + i) * 4 + (Math.random() - 0.5) * 2);
      g.stroke();
    }
  }, 1, 2);
}
function metalTex() {
  return canvasTex(128, (g, n) => {
    const grad = g.createLinearGradient(0, 0, n, 0);
    grad.addColorStop(0, '#8e989f');
    grad.addColorStop(0.45, '#eef3f6');
    grad.addColorStop(0.55, '#c3ccd3');
    grad.addColorStop(1, '#6f7a82');
    g.fillStyle = grad;
    g.fillRect(0, 0, n, n);
    for (let i = 0; i < 40; i++) {
      g.strokeStyle = `rgba(255,255,255,${Math.random() * 0.12})`;
      g.beginPath();
      g.moveTo(0, Math.random() * n);
      g.lineTo(n, Math.random() * n);
      g.stroke();
    }
  });
}
function leatherTex() {
  return canvasTex(128, (g, n) => {
    g.fillStyle = '#3d2716';
    g.fillRect(0, 0, n, n);
    g.strokeStyle = 'rgba(190,140,80,0.35)';
    g.lineWidth = 3;
    for (let x = 0; x <= n; x += 16) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + 10, n);
      g.stroke();
    }
  }, 1, 6);
}
function goldTex() {
  return canvasTex(128, (g, n) => {
    const grad = g.createLinearGradient(0, 0, 0, n);
    grad.addColorStop(0, '#f6dc8a');
    grad.addColorStop(0.5, '#c9962f');
    grad.addColorStop(1, '#8a5f1a');
    g.fillStyle = grad;
    g.fillRect(0, 0, n, n);
  });
}
let WOOD_MAT, DARK_MAT, STEEL_MAT, GOLD_MAT, CLOTH_MAT, LEATHER_MAT;
function materials() {
  if (WOOD_MAT) return;
  WOOD_MAT = new THREE.MeshStandardMaterial({ map: woodTex(), roughness: 0.75, metalness: 0 });
  DARK_MAT = new THREE.MeshStandardMaterial({ map: woodTex(), color: 0x9a7a5a, roughness: 0.7 });
  STEEL_MAT = new THREE.MeshStandardMaterial({ map: metalTex(), roughness: 0.28, metalness: 0.9 });
  GOLD_MAT = new THREE.MeshStandardMaterial({ map: goldTex(), roughness: 0.32, metalness: 0.85 });
  CLOTH_MAT = new THREE.MeshStandardMaterial({ color: 0x9c2b22, roughness: 0.8 });
  LEATHER_MAT = new THREE.MeshStandardMaterial({ map: leatherTex(), roughness: 0.9 });
}
// Ленивые материалы: создаются при первом обращении, когда WebGL уже готов
const WOOD = { get m() { materials(); return WOOD_MAT; } };
const DARK_WOOD = { get m() { materials(); return DARK_MAT; } };
const STEEL = { get m() { materials(); return STEEL_MAT; } };
const GOLD = { get m() { materials(); return GOLD_MAT; } };
const CLOTH = { get m() { materials(); return CLOTH_MAT; } };
const LEATHER = { get m() { materials(); return LEATHER_MAT; } };

function addPart(group, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat && mat.m ? mat.m : mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  group.add(m);
  return m;
}

// Лук стоит вертикально: тетива со стороны слизня (z≈0), изгиб наружу вперёд (+z)
function buildBow(group, sl) {
  const limbCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0, 0.95, 0), new THREE.Vector3(0, 0, 0.7), new THREE.Vector3(0, -0.95, 0)
  );
  const limb = new THREE.Mesh(new THREE.TubeGeometry(limbCurve, 40, 0.045, 10), DARK_WOOD.m);
  limb.castShadow = true;
  group.add(limb);
  addPart(group, new THREE.CylinderGeometry(0.07, 0.07, 0.42, 12), LEATHER, 0, 0, 0.3);
  addPart(group, new THREE.TorusGeometry(0.072, 0.012, 6, 14), GOLD, 0, 0.21, 0.3, Math.PI / 2, 0, 0);
  addPart(group, new THREE.TorusGeometry(0.072, 0.012, 6, 14), GOLD, 0, -0.21, 0.3, Math.PI / 2, 0, 0);
  addPart(group, new THREE.SphereGeometry(0.05, 8, 6), GOLD, 0, 0.95, 0);
  addPart(group, new THREE.SphereGeometry(0.05, 8, 6), GOLD, 0, -0.95, 0);
  // Тетива — два тонких стержня от кончиков плеч к точке зацепа: линию в 1 пиксель
  // на телефоне не видно, а натяжение без видимой тетивы не читается.
  const strMat = new THREE.MeshBasicMaterial({ color: 0xf1e8cf });
  const strGeo = new THREE.CylinderGeometry(0.013, 0.013, 1, 6, 1);
  const strTop = new THREE.Mesh(strGeo, strMat);
  const strBot = new THREE.Mesh(strGeo, strMat);
  strTop.frustumCulled = false;
  strBot.frustumCulled = false;
  group.add(strTop, strBot);
  const arrow = new THREE.Group();
  addPart(arrow, new THREE.CylinderGeometry(0.018, 0.018, 1.2, 6), WOOD, 0, 0, 0.35, Math.PI / 2, 0, 0);
  addPart(arrow, new THREE.ConeGeometry(0.05, 0.16, 6), STEEL, 0, 0, 0.98, Math.PI / 2, 0, 0);
  addPart(arrow, new THREE.BoxGeometry(0.1, 0.08, 0.01), CLOTH, 0, 0, -0.2);
  arrow.visible = false;
  group.add(arrow);
  sl.bowString = { top: strTop, bottom: strBot, tips: [0.95, -0.95] };
  sl.bowArrow = arrow;
}

// Тетива из двух стержней: каждый тянется от кончика плеча к точке зацепа.
const _vStrA = new THREE.Vector3();
const _vStrB = new THREE.Vector3();
const _vStrMid = new THREE.Vector3();
const _vStrDir = new THREE.Vector3();
const _yUp = new THREE.Vector3(0, 1, 0);
function stretchSeg(mesh, ay, by, nockZ) {
  _vStrA.set(0, ay, 0);
  _vStrB.set(0, by, nockZ);
  _vStrMid.copy(_vStrA).add(_vStrB).multiplyScalar(0.5);
  _vStrDir.copy(_vStrB).sub(_vStrA);
  const len = _vStrDir.length();
  mesh.position.copy(_vStrMid);
  mesh.scale.set(1, Math.max(0.001, len), 1);
  mesh.quaternion.setFromUnitVectors(_yUp, _vStrDir.divideScalar(len || 1));
}

function stretchBowString(sl, nockZ) {
  const st = sl.bowString;
  if (!st || !st.top) return;
  stretchSeg(st.top, st.tips[0], 0, nockZ);
  stretchSeg(st.bottom, st.tips[1], 0, nockZ);
}

// Меч: клинок с долом, фигурная гарда, кожаная рукоять, самоцвет в навершии
function buildSword(group) {
  const shape = new THREE.Shape();
  shape.moveTo(-0.06, 0);
  shape.lineTo(0.06, 0);
  shape.lineTo(0.06, 0.95);
  shape.lineTo(0, 1.2);
  shape.lineTo(-0.06, 0.95);
  shape.closePath();
  const bladeGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 });
  bladeGeo.translate(0, 0.26, -0.01);
  const blade = new THREE.Mesh(bladeGeo, STEEL.m);
  blade.castShadow = true;
  group.add(blade);
  addPart(group, new THREE.BoxGeometry(0.018, 0.9, 0.03), DARK_WOOD, 0, 0.7, 0);
  addPart(group, new THREE.BoxGeometry(0.5, 0.07, 0.09), GOLD, 0, 0.23, 0);
  addPart(group, new THREE.SphereGeometry(0.05, 8, 6), GOLD, -0.26, 0.23, 0);
  addPart(group, new THREE.SphereGeometry(0.05, 8, 6), GOLD, 0.26, 0.23, 0);
  addPart(group, new THREE.CylinderGeometry(0.04, 0.045, 0.42, 10), LEATHER, 0, 0, 0);
  addPart(group, new THREE.SphereGeometry(0.075, 10, 8), GOLD, 0, -0.24, 0);
  const gem = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.06, 0),
    new THREE.MeshStandardMaterial({ color: 0x7ad7ff, emissive: 0x7ad7ff, emissiveIntensity: 1.2, roughness: 0.15, flatShading: true })
  );
  gem.position.set(0, -0.24, 0);
  group.add(gem);
}

// Копьё: древко с кожаной обмоткой, листовидный наконечник и кисть
function buildSpear(group) {
  addPart(group, new THREE.CylinderGeometry(0.045, 0.05, 2.8, 10), WOOD, 0, 0.5, 0);
  addPart(group, new THREE.CylinderGeometry(0.06, 0.06, 0.42, 12), LEATHER, 0, 0, 0);
  const prof = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    prof.push(new THREE.Vector2(Math.sin(t * Math.PI) * 0.11 * (1 - t * 0.2), t * 0.55));
  }
  const bladeGeo = new THREE.LatheGeometry(prof, 12);
  bladeGeo.scale(1, 1, 0.45);
  const blade = new THREE.Mesh(bladeGeo, STEEL.m);
  blade.position.set(0, 1.9, 0);
  blade.castShadow = true;
  group.add(blade);
  addPart(group, new THREE.CylinderGeometry(0.07, 0.06, 0.14, 10), GOLD, 0, 1.88, 0);
  addPart(group, new THREE.CylinderGeometry(0.05, 0.05, 0.22, 8), CLOTH, 0, -0.55, 0);
  addPart(group, new THREE.BoxGeometry(0.07, 0.3, 0.012), CLOTH, 0, -0.75, 0);
  addPart(group, new THREE.SphereGeometry(0.05, 8, 6), GOLD, 0, -0.9, 0);
}

// Посох: витой ствол, кольца, корона из ветвей и светящийся кристалл
function buildStaff(group, sl) {
  const helix = [];
  for (let i = 0; i <= 60; i++) {
    const t = i / 60;
    const a = t * Math.PI * 10;
    helix.push(new THREE.Vector3(Math.cos(a) * 0.075, -0.7 + t * 2.1, Math.sin(a) * 0.075));
  }
  group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helix), 120, 0.02, 6), GOLD.m));
  addPart(group, new THREE.CylinderGeometry(0.045, 0.055, 2.9, 10), WOOD, 0, 0.6, 0);
  addPart(group, new THREE.TorusGeometry(0.07, 0.018, 8, 16), GOLD, 0, -0.2, 0, Math.PI / 2, 0, 0);
  addPart(group, new THREE.TorusGeometry(0.07, 0.018, 8, 16), GOLD, 0, 1.2, 0, Math.PI / 2, 0, 0);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(Math.cos(a) * 0.06, 2.0, Math.sin(a) * 0.06),
      new THREE.Vector3(Math.cos(a) * 0.3, 2.25, Math.sin(a) * 0.3),
      new THREE.Vector3(0, 2.38, 0)
    );
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.022, 6), GOLD.m));
  }
  const orb = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.2, 1),
    new THREE.MeshStandardMaterial({ color: sl.pal.glow, emissive: sl.pal.glow, emissiveIntensity: 1.6, roughness: 0.2, flatShading: true })
  );
  orb.position.set(0, 2.2, 0);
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
  // лук: рука выносит его вперёд на натяжении и чуть отдаёт назад после выстрела
  // Лук держит правая рука. На замахе она выносит его вперёд, перед лицом, и слегка
  // разворачивает — тетиву тянет левая псевдоподия через грудь, как у лучника.
  bow: [{
    dur: 0.5,
    keys: [
      // покой: лук в правой руке, отведён вбок
      [0.0, 1.0, -0.25, 0.35, 0, 0, 0, 1],
      // натяжение: кисть прижимается к телу и выносит лук вперёд, перед лицом
      [0.2, 0.3, 0.3, 1.45, 0.08, 0, 0, 0.25],
      // спуск: лук чуть отдаёт назад
      [0.27, 0.36, 0.24, 1.32, 0.02, 0, 0, 0.25],
      [0.5, 1.0, -0.25, 0.35, 0, 0, 0, 1],
    ],
  }],
};

const IDLE_POSE = {
  // меч в покое: рукоять у бока, лезвие вертикально вверх (как в аниме), плоская сторона к зрителю
  sword: [0.95, -0.2, 0.35, 0, 0, -0.08],
  spear: [0.9, -0.35, 0.3, 1.25, 0, 0],
  staff: [0.95, -0.4, 0.3, 0.12, 0, 0],
  // лук всегда в правой руке: левая нужна тетиве, её тянет вторая псевдоподия
  bow: [1.0, -0.25, 0.35, 0, 0, 0],
};

// Позы покоя: оружие не висит в одном положении. Слизень его покачивает,
// перекладывает и время от времени перехватывает другой рукой.
// Отрицательный x — оружие в левой руке: псевдоподия растёт с другого бока.
// Перехват из руки в руку разрешён только мечу: у копья и посоха длинное древко,
// и по дороге через центр оно режет собственное тело.
const IDLE_VARIANTS = {
  sword: [
    [0.95, -0.2, 0.35, 0, 0, -0.08],    // у бока, лезвие вверх
    [0.9, 0.22, 0.12, 0.8, 0, -0.28],   // перед собой, остриём вперёд
    [0.74, -0.55, 0.48, -0.5, 0, 0.3],  // опущен к земле
    [-0.95, -0.2, 0.35, 0, 0, 0.08],    // переложил в другую руку
    [-0.88, 0.2, 0.16, 0.7, 0, 0.26],   // другая рука, остриём вперёд
  ],
  spear: [
    [0.9, -0.35, 0.3, 1.25, 0, 0],      // древко под наклоном, остриё вперёд
    [0.84, 0.05, 0.16, 1.45, 0, -0.18], // взял выше, копьё ровнее
    [0.8, -0.45, 0.6, 1.1, 0, 0.14],    // опустил к земле и вынес вперёд
  ],
  staff: [
    [0.95, -0.4, 0.3, 0.12, 0, 0],      // посох вертикально
    [0.95, -0.1, 0.42, -0.1, 0, 0.1],   // поднял и наклонил, орб ближе к лицу
    [0.92, -0.55, 0.36, -0.05, 0, 0.08],// опёрся о землю
  ],
  // лук всегда в правой руке: кисть выносит его то выше, то вперёд, но не перехватывает
  bow: [
    [1.0, -0.25, 0.35, 0, 0, 0],
    [0.98, -0.05, 0.45, 0.15, 0, 0.06],
    [1.0, -0.45, 0.4, -0.15, 0, -0.06],
  ],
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

// Скелет оружия в теле слизня: rig (поворот к цели) → hand (хват) → weapon (меш).
// arm/arm2 — трубки-псевдоподии из материала тела, обновляются каждый кадр.
export function createWeaponRig(sl, root, armMaterial, opts = {}) {
  const rig = new THREE.Group();
  rig.position.set(0, opts.rigY ?? 1, 0);
  if (opts.rigScale) rig.scale.setScalar(opts.rigScale);
  root.add(rig);

  const hand = new THREE.Group();
  hand.rotation.order = 'YXZ';
  rig.add(hand);

  const weapon = new THREE.Group();
  hand.add(weapon);

  // arms: false — тело само тянет псевдоподии из своих вершин (модель blue_slime),
  // трубки-руки и шарики-кисти тогда не нужны.
  let arm = null;
  let arm2 = null;
  let hand2 = null;
  let glove = null;
  if (opts.arms !== false) {
    arm = new THREE.Mesh(new THREE.BufferGeometry(), armMaterial);
    arm.frustumCulled = false;
    rig.add(arm);
    // вторая рука: тянет тетиву у лука, в покое висит у другого бока
    arm2 = new THREE.Mesh(new THREE.BufferGeometry(), armMaterial);
    arm2.frustumCulled = false;
    rig.add(arm2);
    hand2 = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), armMaterial);
    rig.add(hand2);
    glove = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), armMaterial);
    hand.add(glove);
  }

  const a = opts.anchor ?? 0.45;   // насколько плечо вынесено от центра тела
  const ay = opts.anchorY ?? 0.25; // высота плеча в системе rig
  sl.rig = rig;
  sl.hand = hand;
  sl.weapon = weapon;
  sl.arm = arm;
  sl.arm2 = arm2;
  sl.hand2 = hand2;
  sl.glove = glove;
  sl.handReach = opts.reach ?? 0.4;
  // под модель тело ниже и шире: позы руки можно приплюснуть/поднять
  sl.poseScale = opts.poseScale ? new THREE.Vector3(...opts.poseScale) : null;
  sl.handYOffset = opts.handYOffset ?? 0;
  const idle2 = opts.idle2 || [-a * 1.6, ay + 0.17, 0.15];
  sl.anchors = {
    shoulder: new THREE.Vector3(a, ay, opts.anchorZ ?? 0.05),
    shoulder2: new THREE.Vector3(-a, ay, opts.anchorZ ?? 0.05),
    idle2: new THREE.Vector3(idle2[0], idle2[1], idle2[2]),
  };
  return rig;
}

export function setWeapon(sl, kind) {
  if (!sl.weapon) return;
  sl.weapon.clear();
  sl.kind = kind;
  if (kind === 'sword') buildSword(sl.weapon);
  else if (kind === 'spear') buildSpear(sl.weapon);
  else if (kind === 'bow') buildBow(sl.weapon, sl);
  else if (kind === 'staff') buildStaff(sl.weapon, sl);
  sl.s.pose = [...(IDLE_POSE[kind] || IDLE_POSE.sword)];
  // с новым оружием — с чистого листа: первая поза покоя без перехвата
  sl.s.idleIdx = 0;
  sl.s.idleWait = 1.2 + Math.random() * 2;
  sl.s.idleMove = 0;
  sl.s.side = sl.s.pose[0] >= 0 ? 1 : -1;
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

const _vHandTarget = new THREE.Vector3();
const _vNock = new THREE.Vector3();
const _vNock2 = new THREE.Vector3();
const _qRig = new THREE.Quaternion();

// угол в диапазон [-pi, pi]: без этого оружие при развороте тела крутится «длинным путём»
function wrapPi(a) {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
}

// Куда смотрит оружие в мире: им стреляют стрелы и снаряды, поэтому направление берём
// у самой риги, а не у вектора «от слизня к цели» — иначе лук смотрит в одну сторону,
// а стрела летит в другую.
export function weaponAimDir(sl, out = new THREE.Vector3()) {
  if (!sl || !sl.rig) return out.set(0, 0, 1);
  sl.rig.updateWorldMatrix(true, false);
  sl.rig.getWorldQuaternion(_qRig);
  return out.set(0, 0, 1).applyQuaternion(_qRig).setY(0).normalize();
}

export function updateWeaponRig(sl, dt, t) {
  if (!sl.rig) return;
  const s = sl.s;
  const kind = sl.kind || 'sword';
  const attacking = s.attackT > 0;
  const combo = COMBOS[kind][s.combo % COMBOS[kind].length];
  const elapsed = attacking ? combo.dur - s.attackT : 0;

  // выбор позы покоя: раз в несколько секунд слизень меняет хватку
  if (s.idleIdx === undefined) {
    s.idleIdx = 0;
    s.idleWait = 1.4 + Math.random() * 2.2;
    s.idleMove = 0;
    s.side = s.pose[0] >= 0 ? 1 : -1;
  }

  // цель позы: в покое — своя поза с покачиванием, в атаке — ключевые кадры
  let target;
  let reachGoal = 1;
  if (attacking) {
    const raw = samplePose(combo.keys, elapsed);
    // 7-е число позы — прижатие кисти к телу, остальное — сама поза
    reachGoal = raw.length > 6 ? raw[6] : 1;
    target = raw.slice(0, 6);
    s.idleWait = Math.max(s.idleWait, 0.7); // сразу после удара рука не перехватывает оружие
  } else {
    const variants = IDLE_VARIANTS[kind] || [IDLE_POSE[kind] || IDLE_POSE.sword];
    s.idleWait -= dt;
    if (s.idleWait <= 0) {
      let next = s.idleIdx;
      if (variants.length > 1) {
        do { next = Math.floor(Math.random() * variants.length); } while (next === s.idleIdx);
      }
      s.idleIdx = next;
      s.idleWait = 2.6 + Math.random() * 3.2;
      s.idleMove = 0.9; // секунды, за которые рука переводит оружие в новую позу
    }
    target = [...(variants[s.idleIdx % variants.length] || variants[0])].slice(0, 6);
    target[1] += Math.sin(t * 2.2) * 0.03;                 // дыхание
    target[3] += Math.sin(t * 1.9) * 0.05;                 // оружие покачивается
    target[4] += Math.sin(t * 1.35 + 1) * 0.07;            // и слегка гуляет в сторону
    // перехват: пока кисть идёт через центр, ведём клинок вертикально вверх,
    // иначе лезвие по дороге проходит сквозь собственное тело
    const swapNow = 1 - Math.abs(THREE.MathUtils.clamp(s.pose[0] / 0.5, -1, 1));
    if (swapNow > 0.01) {
      const upright = swapNow * 0.92;
      target[3] += (0 - target[3]) * upright;
      target[4] += (0 - target[4]) * upright;
      target[5] += (0 - target[5]) * upright;
    }
  }
  // сглаживание перехода между позами: в атаке быстро, при смене позы — нарочито медленно
  if (s.idleMove > 0) s.idleMove = Math.max(0, s.idleMove - dt);
  const tau = attacking ? 0.055 : (s.idleMove > 0 ? 0.3 : 0.14);
  const k = 1 - Math.exp(-dt / tau);
  for (let i = 0; i < 6; i++) s.pose[i] += (target[i] - s.pose[i]) * k;
  s.reach = s.reach == null ? reachGoal : s.reach + (reachGoal - s.reach) * k;

  // Поворот всего оружия к цели. Цель хранится мировым углом: тело доворачивается
  // к монстру само, и оружие должно остаться наведённым, а не уехать вместе с телом.
  const pivotYaw = sl.pivot ? sl.pivot.rotation.y : 0;
  let yawGoal = 0;
  if (attacking) {
    const worldAim = s.aimWorld == null ? s.aim + pivotYaw : s.aimWorld;
    // больше ~100° рука не заводится: за спину лук не уходит, тело успевает довернуться
    yawGoal = THREE.MathUtils.clamp(wrapPi(worldAim - pivotYaw), -1.75, 1.75);
  }
  s.yaw += wrapPi(yawGoal - s.yaw) * (1 - Math.exp(-dt * 10));
  sl.rig.rotation.y = s.yaw;

  const [px, py, pz, rx, ry, rz] = s.pose;
  const sc = sl.poseScale;
  const hx = px * (sc ? sc.x : 1);
  const hy = py * (sc ? sc.y : 1) + sl.handYOffset;
  const hz = pz * (sc ? sc.z : 1);
  // кисть вынесена от тела: рука видна целиком.
  // При перехвате другой рукой кисть плавно переезжает через центр и чуть приподнимается,
  // чтобы оружие обошло тело, а не прошло сквозь него.
  // бок считаем прямо из позы: она уже сглажена, поэтому кисть и рука переезжают синхронно
  s.side = THREE.MathUtils.clamp(px / 0.5, -1, 1);
  const swap = 1 - Math.abs(s.side); // 1 — оружие ровно посередине перехвата
  // 7-е число в позе — во сколько раз кисть прижата к телу (у лука на замахе — вплотную,
  // чтобы он оказался перед лицом, а не сбоку)
  const reachK = s.reach == null ? 1 : s.reach;
  const reach = sl.handReach * reachK;
  const handPos = new THREE.Vector3(hx + s.side * reach, hy + swap * 0.6, hz + swap * 1.2);
  sl.hand.position.copy(handPos);
  sl.hand.rotation.set(rx, ry, rz);
  // пролог «оружие в камне»: игра сама ведёт кисть к рукояти
  if (sl.handTarget) {
    sl.root.updateMatrixWorld(true);
    sl.hand.position.copy(sl.rig.worldToLocal(_vHandTarget.copy(sl.handTarget)));
    if (sl.handTargetRot) sl.hand.rotation.set(sl.handTargetRot.x, sl.handTargetRot.y, sl.handTargetRot.z);
  }

  const A = sl.anchors;
  // рука: трубка от плеча внутри тела до кисти, середина провисает
  if (sl.arm) {
    const side = px >= 0 ? 1 : -1;
    const S = new THREE.Vector3(A.shoulder.x * side, A.shoulder.y, A.shoulder.z);
    const M = new THREE.Vector3((S.x + handPos.x) / 2 + side * 0.08, (S.y + handPos.y) / 2 - 0.22, (S.z + handPos.z) / 2);
    sl.arm.geometry.dispose();
    sl.arm.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([S, M, handPos]), 14, 0.14, 10, false);
  }
  // вторая кисть: у лука тянет тетиву, у остального оружия висит у бока
  const side2 = px >= 0 ? 1 : -1;
  let H2;
  if (kind === 'bow' && sl.bowNockWorld) {
    // вторая рука идёт ровно к точке зацепа на тетиве — куда бы её ни увели позой
    sl.rig.updateWorldMatrix(true, false);
    H2 = sl.rig.worldToLocal(_vNock2.copy(sl.bowNockWorld));
  } else {
    H2 = new THREE.Vector3(A.idle2.x * side2, A.idle2.y + Math.sin(t * 2.2 + 1) * 0.03, A.idle2.z);
  }
  sl.secondHand = H2.clone(); // кисть второй руки в системе rig: ею тянется вторая псевдоподия
  if (sl.arm2) {
    const S2 = new THREE.Vector3(A.shoulder2.x * side2, A.shoulder2.y, A.shoulder2.z);
    const M2 = new THREE.Vector3((S2.x + H2.x) / 2 - side2 * 0.05, (S2.y + H2.y) / 2 - 0.2, (S2.z + H2.z) / 2);
    sl.arm2.geometry.dispose();
    sl.arm2.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([S2, M2, H2]), 14, 0.14, 10, false);
    if (sl.hand2) sl.hand2.position.copy(H2);
  }

  // лук: натяжение тетивы, точка зацепа и стрела на ней
  if (kind === 'bow' && sl.bowString) {
    const tt = elapsed;
    const release = attacking && tt > 0.25;
    const pull = attacking ? Math.min(1, Math.max(0, (tt - 0.02) / 0.2)) : 0;
    s.draw = release ? 0 : pull;
    let nockZ = -s.draw * 0.4;
    if (release) {
      // после спуска тетива бьёт вперёд и успокаивается
      nockZ = 0.05 * Math.sin(Math.min(1, (tt - 0.25) / 0.25) * Math.PI);
    }
    stretchBowString(sl, nockZ);
    sl.weapon.updateWorldMatrix(true, false);
    sl.bowNockWorld = sl.weapon.localToWorld(_vNock.set(0, 0, nockZ));
    s.drawPoint = [sl.bowNockWorld.x, sl.bowNockWorld.y, sl.bowNockWorld.z];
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
  else if (sl.kind === 'bow' && sl.weapon) {
    // стрела вылетает из лука, а не из кисти: иначе она появляется за телом
    sl.weapon.updateWorldMatrix(true, false);
    v.set(0, 0, 0.32).applyMatrix4(sl.weapon.matrixWorld);
  } else sl.hand.getWorldPosition(v);
  return v;
}

// Старт замаха: выбрать следующую комбинацию и включить анимацию атаки
// aim — куда целится оружие. world: true — угол в мировых координатах (так зовёт игра),
// иначе угол локальный для тела (подиум, пролог).
export function startAttack(sl, aim, style, { world = false } = {}) {
  const s = sl.s;
  const list = COMBOS[sl.kind || 'sword'];
  s.combo = (s.combo + 1) % list.length;
  s.attackT = list[s.combo].dur;
  const pivotYaw = sl.pivot ? sl.pivot.rotation.y : 0;
  s.aimWorld = world ? aim : aim + pivotYaw;
  s.aim = aim;
  s.style = style;
}

// Поза покоя для конкретного оружия (нужна при сборке тела)
export function idlePose(kind) {
  return [...(IDLE_POSE[kind] || IDLE_POSE.sword)];
}
