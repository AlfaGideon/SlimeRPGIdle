// Ядро внутри слизня: объёмный предмет, а не наклейка.
//
// Форма ядра одна и та же всегда — неровный шар (сфера с мягкими вмятинами), как сгусток
// внутри желе. Меняется только скин: картинка предмета натягивается на этот шар сферической
// проекцией. Поэтому ядро и «постоянное», и видно с любой стороны, а не как плоская наклейка.
//
// Модуль нарочно разделён: `coreBallGeometry` и `coreLumps` — чистые функции над числами,
// их можно проверить в node без WebGL; загрузка текстуры — в браузере.

import * as THREE from 'three';

// Неровность шара: три медленные волны, поэтому вмятины крупные и мягкие,
// как у настоящего сгустка, а не шум по всей поверхности.
export function coreLumps(x, y, z, seed = 0) {
  const s = seed * 1.7;
  return 1
    + 0.075 * Math.sin(3.1 * x + 1.7 + s) * Math.cos(2.7 * y + 0.4)
    + 0.055 * Math.sin(4.3 * z + 2.1) * Math.cos(3.7 * x + s)
    + 0.040 * Math.cos(5.1 * y + 0.2 + s) * Math.sin(2.3 * z + 1.1);
}

// Неровный шар с готовыми сферическими UV: картинка предмета ложится на него как скин.
// SphereGeometry берём потому, что у него уже есть UV и шов продублирован —
// текстура заворачивается без разрыва, а нормали после сглаживания гладкие.
export function coreBallGeometry({ radius = 0.25, seg = 44, rings = 30, seed = 0 } = {}) {
  const geo = new THREE.SphereGeometry(1, seg, rings);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  let minR = Infinity;
  let maxR = -Infinity;
  for (let i = 0; i < pos.count; i += 1) {
    v.fromBufferAttribute(pos, i);
    if (v.lengthSq() < 1e-9) continue;                       // полюса
    v.normalize();
    const k = coreLumps(v.x, v.y, v.z, seed) * radius;
    minR = Math.min(minR, k);
    maxR = Math.max(maxR, k);
    pos.setXYZ(i, v.x * k, v.y * k, v.z * k);
  }
  // разворачиваем UV так, чтобы центр картинки смотрел вперёд (+Z), к камере
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i += 1) uv.setX(i, uv.getX(i) + 0.25);
  uv.needsUpdate = true;
  pos.needsUpdate = true;
  geo.userData.minRadius = minR;
  geo.userData.maxRadius = maxR;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

// Скин по умолчанию — цвет ядра из палитры класса, без картинки
const DEFAULT_SKIN = { color: 0x2b4f8f, glow: 0x7af0ff, map: null };

// Ядро: один меш, который есть у слизня всегда. Картинка предмета — его скин.
export function createCoreItem({ art = '', radius = 0.25, seed = 0, color, glow } = {}) {
  const group = new THREE.Group();
  group.name = 'coreItem';

  const material = new THREE.MeshPhysicalMaterial({
    color: color === undefined ? DEFAULT_SKIN.color : color,
    emissive: new THREE.Color(glow === undefined ? DEFAULT_SKIN.glow : glow),
    emissiveIntensity: 0.3,
    roughness: 0.5,
    metalness: 0.05,
    clearcoat: 0.55,
    clearcoatRoughness: 0.3,
  });

  const mesh = new THREE.Mesh(coreBallGeometry({ radius, seed }), material);
  group.add(mesh);

  const item = {
    group,
    mesh,
    material,
    art: '',
    radius,
    seed,
    color: color === undefined ? DEFAULT_SKIN.color : color,
    glow: glow === undefined ? DEFAULT_SKIN.glow : glow,
    texture: null,
  };
  group.userData.coreItem = item;
  group.visible = true;

  if (art) setCoreArt(group, art);
  return group;
}

// Сменить скин: картинка предмета натягивается на шар. Пусто — возвращается скин ядра.
export function setCoreArt(group, art) {
  const item = group && group.userData && group.userData.coreItem;
  if (!item) return null;
  if (item.art === art) return item;
  item.art = art;

  if (!art) {
    if (item.texture) {
      item.texture.dispose();
      item.texture = null;
    }
    item.material.map = null;
    item.material.color.set(item.color);
    item.material.emissive.set(item.glow);
    item.material.emissiveIntensity = 0.3;
    item.material.needsUpdate = true;
    return item;
  }

  const loader = new THREE.TextureLoader();
  loader.load(art, (tex) => {
    if (item.art !== art) return;      // пока грузилось, выбрали другой скин
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;  // шов сферической проекции
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = 4;
    if (item.texture) item.texture.dispose();
    item.texture = tex;
    item.material.map = tex;
    item.material.color.set(0xffffff);  // цвет берём с картинки, а не из палитры
    item.material.emissive.set(item.glow);
    item.material.emissiveIntensity = 0.16;
    item.material.needsUpdate = true;
  }, undefined, () => {
    // скина нет — ядро остаётся в своём цвете, игра не ломается
    if (item.art === art) item.art = '';
  });
  return item;
}

// Ядро медленно поворачивается: видно, что это объёмная вещь, а не наклейка.
export function updateCoreItem(group, dt, t) {
  const item = group && group.userData && group.userData.coreItem;
  if (!item || !group.visible) return;
  item.mesh.rotation.y += dt * 0.42;
  item.mesh.rotation.z = Math.sin(t * 0.9) * 0.07;
}

// Ядро живёт в жидкости: не висит в одной точке, а отстаёт при разгоне,
// догоняет и покачивается. Движение — пружина с вязким демпфированием,
// поэтому получается «тяжёлый шарик в желе», а не линейное следование за телом.
export function updateCoreDrift(group, dt, t, vel) {
  if (!group) return;
  const ud = group.userData;
  if (!ud.drift) {
    ud.drift = {
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
      ph: Math.random() * Math.PI * 2,
      base: ud.basePos || { x: 0, y: 0, z: 0 },
      radius: ud.driftRadius || 0.2,
    };
  }
  const m = ud.drift;
  const rad = m.radius;
  const vx = vel ? vel.x : 0;
  const vz = vel ? vel.z : 0;
  const speed = Math.hypot(vx, vz);

  // цель: отставание от движения (тело ушло — ядро осталось) + медленное блуждание
  const lagX = THREE.MathUtils.clamp(-vx * 0.085, -rad, rad);
  const lagZ = THREE.MathUtils.clamp(-vz * 0.085, -rad, rad);
  const tx = lagX + Math.sin(t * 0.62 + m.ph) * rad * 0.22;
  const tz = lagZ + Math.cos(t * 0.51 + m.ph * 1.7) * rad * 0.22;
  const ty = Math.sin(t * 1.15 + m.ph * 0.7) * rad * 0.34 + Math.min(speed, 8) * rad * 0.02;

  const stiff = 26;   // пружина: чем больше, тем резче возвращается
  const damp = 7.5;   // вязкость жидкости
  m.vx += ((tx - m.x) * stiff - m.vx * damp) * dt;
  m.vy += ((ty - m.y) * stiff - m.vy * damp) * dt;
  m.vz += ((tz - m.z) * stiff - m.vz * damp) * dt;
  m.x += m.vx * dt;
  m.y += m.vy * dt;
  m.z += m.vz * dt;

  // не вылезаем за пределы тела
  const flat = Math.hypot(m.x, m.z);
  if (flat > rad) {
    m.x = (m.x / flat) * rad;
    m.z = (m.z / flat) * rad;
    m.vx *= 0.4;
    m.vz *= 0.4;
  }
  m.y = THREE.MathUtils.clamp(m.y, -rad * 0.8, rad * 0.8);

  group.position.set(m.base.x + m.x, m.base.y + m.y, m.base.z + m.z);
  // наклон по ходу: при разгоне ядро чуть заваливается назад
  group.rotation.x = m.vz * 0.09;
  group.rotation.z = -m.vx * 0.09;
}

export function disposeCoreItem(group) {
  const item = group && group.userData && group.userData.coreItem;
  if (!item) return;
  if (item.mesh) item.mesh.geometry.dispose();
  if (item.material) {
    if (item.material.map) item.material.map.dispose();
    item.material.dispose();
  }
}
