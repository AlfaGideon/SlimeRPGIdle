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

// Аниме-глаза: текстура с радужкой, бликами и верхним веком; лежит на поверхности
export const EYE_STYLES = {
  forest: { iris: '#49c47a', deep: '#1b4a2c', glow: '#d8ffe4' },
  amber: { iris: '#f0b243', deep: '#5a3307', glow: '#fff3c4' },
  amethyst: { iris: '#a477ff', deep: '#2c1758', glow: '#f1e6ff' },
};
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

export function createSlime({ highQuality, color = 'green', eyeStyle = 'forest' }) {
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
    const eye = makeAnimeEye(eyeStyle);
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
  // рука: кисть в точке хвата и предплечье от плеча (обновляется в updateWeaponPose)
  // стальной наруч и латная перчатка: читаются и на теле, и на тёмном фоне
  // рука — отросток самого тела: тот же материал, сужается к кисти (как псевдоподия)
  // жидкая рука: цепочка мягких шариков того же материала, позиции задаются в updateWeaponPose
  // рука — непрерывная трубка из того же материала, что и тело: перестраивается в updateWeaponPose
  const arm = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  arm.frustumCulled = false;
  rig.add(arm);
  // вторая рука: тянет тетиву у лука, в покое висит у другого бока
  const arm2 = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  arm2.frustumCulled = false;
  rig.add(arm2);
  const hand2 = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), mat);
  rig.add(hand2);
  const glove = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), mat);
  hand.add(glove);

  const blob = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 3.2),
    new THREE.MeshBasicMaterial({ map: makeBlobTexture(), transparent: true, depthWrite: false })
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.03;
  root.add(blob);

  return {
    root, pivot, body, geo, base, mat, core, bubbles, eyes, eyeDirs, blob, rig, hand, weapon, arm, arm2, hand2, skirt,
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
  const strGeo = new THREE.BufferGeometry();
  strGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.95, 0, 0, 0, 0, 0, -0.95, 0], 3));
  group.add(new THREE.Line(strGeo, new THREE.LineBasicMaterial({ color: 0xf1e8cf })));
  const arrow = new THREE.Group();
  addPart(arrow, new THREE.CylinderGeometry(0.018, 0.018, 1.2, 6), WOOD, 0, 0, 0.35, Math.PI / 2, 0, 0);
  addPart(arrow, new THREE.ConeGeometry(0.05, 0.16, 6), STEEL, 0, 0, 0.98, Math.PI / 2, 0, 0);
  addPart(arrow, new THREE.BoxGeometry(0.1, 0.08, 0.01), CLOTH, 0, 0, -0.2);
  arrow.visible = false;
  group.add(arrow);
  sl.bowString = strGeo;
  sl.bowArrow = arrow;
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
  bow: [{ dur: 0.5, keys: [[0.0, -0.95, -0.25, 0.35, 0, 0, 0], [0.5, -0.95, -0.25, 0.35, 0, 0, 0]] }],
};

const IDLE_POSE = {
  // меч в покое: рукоять у бока, лезвие вертикально вверх (как в аниме), плоская сторона к зрителю
  sword: [0.95, -0.2, 0.35, 0, 0, -0.08],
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
  // кисть вынесена от тела на 0.4: рука видна целиком
  const reach = px >= 0 ? 0.4 : -0.4;
  sl.hand.position.set(px + reach, py, pz);
  sl.hand.rotation.set(rx, ry, rz);
  // рука: плечо на боку тела, предплечье тянется к кисти
  // рука: трубка от плеча внутри тела до кисти, середина провисает
  if (sl.arm) {
    const side = px >= 0 ? 1 : -1;
    const S = new THREE.Vector3(side * 0.45, 0.25, 0.05);
    const H = new THREE.Vector3(px + reach, py, pz);
    const M = new THREE.Vector3((S.x + H.x) / 2 + side * 0.08, (S.y + H.y) / 2 - 0.22, (S.z + H.z) / 2);
    const curve = new THREE.CatmullRomCurve3([S, M, H]);
    sl.arm.geometry.dispose();
    sl.arm.geometry = new THREE.TubeGeometry(curve, 14, 0.14, 10, false);
  }
  if (sl.arm2) {
    const side = px >= 0 ? 1 : -1;
    const S2 = new THREE.Vector3(-side * 0.45, 0.25, 0.05);
    let H2;
    if (kind === 'bow') {
      // лук: правая рука тянет тетиву к себе, поднимается с натяжением
      const draw = s.draw || 0;
      H2 = new THREE.Vector3(px * 0.3, py + 0.12, pz - 0.2 - 0.35 * draw);
    } else {
      // остальное оружие: вторая рука висит у бока и чуть покачивается
      H2 = new THREE.Vector3(-side * 0.72, 0.42 + Math.sin(t * 2.2 + 1) * 0.03, 0.15);
    }
    const M2 = new THREE.Vector3((S2.x + H2.x) / 2 - side * 0.05, (S2.y + H2.y) / 2 - 0.2, (S2.z + H2.z) / 2);
    sl.arm2.geometry.dispose();
    sl.arm2.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([S2, M2, H2]), 14, 0.14, 10, false);
    sl.hand2.position.copy(H2);
  }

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

// Захват мягкого тела пальцем (как в jelly-ghost): ближайший узел тянется за пальцем
export function slimeGrab(sl, worldPoint) {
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
  if (!sl.grab) return;
  const lp = sl.pivot.worldToLocal(worldPoint.clone());
  sl.grab.x = lp.x; sl.grab.y = lp.y; sl.grab.z = lp.z;
}

export function slimeRelease(sl) {
  sl.grab = null;
}
