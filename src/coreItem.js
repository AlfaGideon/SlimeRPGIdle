// Предмет внутри слизня как объёмная вещь, а не картинка.
//
// Берём PNG предмета (прозрачный фон), по его альфа-маске строим сетку-«подушку»:
// высота точки = насколько она внутри силуэта. Передняя и задняя оболочки сходятся
// на краю силуэта, поэтому предмет объёмный со всех сторон — его видно сквозь желе
// и он честно крутится вместе с телом, а не поворачивается лицом к камере.
//
// Модуль нарочно разделён: `puffGeometry` — чистая функция над числовым полем,
// её можно проверить в node без WebGL; загрузка текстуры и картинки — в браузере.

import * as THREE from 'three';

// Сколько точек по стороне у сетки ядра. 64 — хватает на силуэт и не грузит телефон.
export const CORE_SEG = 64;

// Мягкое размытие поля по сетке: без него у силуэта вертикальные стенки,
// а с ним предмет выглядит надутым, как шоколадная конфета.
function blurField(field, seg, passes = 2) {
  const n = seg + 1;
  let src = Float32Array.from(field);
  let dst = new Float32Array(src.length);
  for (let p = 0; p < passes; p += 1) {
    for (let j = 0; j < n; j += 1) {
      for (let i = 0; i < n; i += 1) {
        let sum = 0;
        let cnt = 0;
        for (let dj = -1; dj <= 1; dj += 1) {
          for (let di = -1; di <= 1; di += 1) {
            const x = i + di;
            const y = j + dj;
            if (x < 0 || y < 0 || x >= n || y >= n) continue;
            sum += src[y * n + x];
            cnt += 1;
          }
        }
        dst[j * n + i] = sum / cnt;
      }
    }
    const t = src; src = dst; dst = t;
  }
  return src;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0 || 1)));
  return t * t * (3 - 2 * t);
}

// Геометрия «подушки» из поля прозрачности: field — массив (seg+1)², 0..1.
// Возвращает BufferGeometry в плоскости XY, толщина по Z.
export function puffGeometry(field, { seg = CORE_SEG, size = 1, depth = 0.3, minAlpha = 0.08 } = {}) {
  const n = seg + 1;
  const soft = blurField(field, seg, 2);
  const half = size / 2;
  const pos = [];
  const uv = [];
  const profile = new Float32Array(n * n);

  for (let j = 0; j < n; j += 1) {
    for (let i = 0; i < n; i += 1) {
      const k = j * n + i;
      const x = (i / seg * 2 - 1) * half;
      const y = (1 - j / seg * 2) * half;
      const inside = smoothstep(minAlpha, minAlpha + 0.45, field[k]);
      // профиль: у края ноль, в глубине силуэта — максимум
      const h = depth * Math.pow(Math.max(0, soft[k]), 0.55) * inside;
      profile[k] = h;
      uv.push(i / seg, 1 - j / seg);
      // передняя оболочка
      pos.push(x, y, h);
    }
  }
  const count = n * n;
  // задняя оболочка — те же точки с отрицательной высотой
  for (let k = 0; k < count; k += 1) {
    pos.push(pos[k * 3], pos[k * 3 + 1], -profile[k]);
  }

  const idx = [];
  const solid = (k) => profile[k] > 0.0005 || field[k] > minAlpha;
  for (let j = 0; j < seg; j += 1) {
    for (let i = 0; i < seg; i += 1) {
      const a = j * n + i;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      if (!solid(a) && !solid(b) && !solid(c) && !solid(d)) continue;
      // перед: по часовой стрелке наружу (+Z)
      idx.push(a, c, b, b, c, d);
      // зад: обратный обход, наружу (−Z)
      idx.push(count + a, count + b, count + c, count + b, count + d, count + c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

// Поле прозрачности из картинки (только в браузере: нужен canvas)
export function alphaFieldFromImage(img, seg = CORE_SEG) {
  const n = seg + 1;
  const canvas = document.createElement('canvas');
  canvas.width = n;
  canvas.height = n;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const field = new Float32Array(n * n);
  if (!ctx) return field;
  ctx.clearRect(0, 0, n, n);
  ctx.drawImage(img, 0, 0, n, n);
  const data = ctx.getImageData(0, 0, n, n).data;
  for (let k = 0; k < n * n; k += 1) field[k] = data[k * 4 + 3] / 255;
  return field;
}

const DEFAULT_ITEM = { size: 0.72, depth: 0.16, seg: CORE_SEG };

// Ядро-предмет: группа, внутрь которой кладётся «подушка» с текстурой предмета.
export function createCoreItem({ art = '', size = DEFAULT_ITEM.size, depth = DEFAULT_ITEM.depth, seg = DEFAULT_ITEM.seg } = {}) {
  const group = new THREE.Group();
  group.name = 'coreItem';

  const material = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.38,
    metalness: 0.04,
    clearcoat: 0.9,
    clearcoatRoughness: 0.22,
    emissive: new THREE.Color(0x2a1508),
    emissiveIntensity: 0.32,
    transparent: false,
  });
  // грубая заготовка, пока не приехала картинка: маленькая сфера-капля
  const placeholder = new THREE.Mesh(new THREE.IcosahedronGeometry(size * 0.22, 2), material);
  group.add(placeholder);

  const item = {
    group,
    mesh: placeholder,
    material,
    art: '',
    size,
    depth,
    seg,
    ready: false,
  };

  group.userData.coreItem = item;
  group.visible = false;
  if (art) setCoreArt(group, art);
  return group;
}

// Сменить предмет внутри ядра: перезагружаем картинку и пересобираем сетку.
export function setCoreArt(group, art) {
  const item = group && group.userData && group.userData.coreItem;
  if (!item) return null;
  if (item.art === art) return item;
  item.art = art;
  if (!art) {
    group.visible = false;
    return item;
  }

  const loader = new THREE.TextureLoader();
  loader.load(art, (tex) => {
    if (item.art !== art) return; // пока грузилось, выбрали другой предмет
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const img = tex.image;
    let geo;
    if (img && img.width) {
      geo = puffGeometry(alphaFieldFromImage(img, item.seg), {
        seg: item.seg, size: item.size, depth: item.depth,
      });
    } else {
      geo = new THREE.IcosahedronGeometry(item.size * 0.24, 3);
    }
    item.material.map = tex;
    item.material.needsUpdate = true;
    item.mesh.geometry.dispose();
    item.mesh.geometry = geo;
    item.ready = true;
    group.visible = true;
  });
  return item;
}

// Плавает и медленно поворачивается: видно, что это объёмная вещь, а не наклейка.
export function updateCoreItem(group, dt, t) {
  const item = group && group.userData && group.userData.coreItem;
  if (!item || !group.visible) return;
  item.mesh.rotation.y += dt * 0.55;
  item.mesh.rotation.z = Math.sin(t * 0.9) * 0.08;
}

// Ядро живёт в жидкости: оно не висит в одной точке, а отстаёт при разгоне,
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
