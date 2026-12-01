// Шоколадный сет на теле слизня: глазурный купол, трюфельные очки, какао-хватка и подол.
//
// Главное правило сета — предметы НЕ проваливаются и не висят в воздухе: каждый предмет
// строится как оболочка вокруг настоящей поверхности тела. Тело слизня — звездообразный
// блоб (любой луч из центра пересекает поверхность один раз), поэтому хватает радиального
// поля «радиус по направлению», собранного из вершин меша: оно считается один раз при
// сборке (27k вершин → биннинг сферы) и дальше любые запросы — O(1).
//
// Модуль разделён по той же логике, что и src/coreItem.js:
//  • makeRadialFit / capGeometry / skirtGeometry / patchGeometry / strapGeometry / mittGeometry —
//    чистые функции над числами и THREE.BufferGeometry, их проверяют в node без WebGL;
//  • create/update/dispose-функции — привязка к слизню, материалы и картинки предметов.

import * as THREE from 'three';

const TAU = Math.PI * 2;
const Y_UP = new THREE.Vector3(0, 1, 0);

// ---------- радиальное поле поверхности тела ----------
// Для каждого направления храним максимальный радиус поверхности. Пустые ячейки
// добираются у соседей, потом поле чуть размывается: глазурь гладкая, ступенек быть не должно.

export function makeRadialFit(points, { center = null, binsT = 128, binsP = 64, blur = 1 } = {}) {
  const n = points.length / 3;
  if (!n) return null;
  // центр: середина габарита — от него лучи и пускаем
  let minX = Infinity; let minY = Infinity; let minZ = Infinity;
  let maxX = -Infinity; let maxY = -Infinity; let maxZ = -Infinity;
  for (let i = 0; i < n; i += 1) {
    const x = points[i * 3]; const y = points[i * 3 + 1]; const z = points[i * 3 + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const c = center
    ? { x: center.x, y: center.y, z: center.z }
    : { x: (minX + maxX) / 2, y: (minY + maxY) / 2, z: (minZ + maxZ) / 2 };

  const field = new Float32Array(binsT * binsP);
  const bin = (it, ip) => ip * binsT + ((it % binsT) + binsT) % binsT;
  for (let i = 0; i < n; i += 1) {
    const dx = points[i * 3] - c.x;
    const dy = points[i * 3 + 1] - c.y;
    const dz = points[i * 3 + 2] - c.z;
    const r = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (r < 1e-6) continue;
    const theta = Math.atan2(dx, dz);                    // 0 → +Z
    const phi = Math.acos(Math.max(-1, Math.min(1, dy / r))); // 0 → +Y
    const it = Math.min(binsT - 1, Math.max(0, Math.floor(((theta + Math.PI) / TAU) * binsT)));
    const ip = Math.min(binsP - 1, Math.max(0, Math.floor((phi / Math.PI) * binsP)));
    const k = bin(it, ip);
    if (r > field[k]) field[k] = r;
  }

  // пустые ячейки — у соседей (3 прохода достаточно для 128×64)
  for (let pass = 0; pass < 3; pass += 1) {
    const copy = field.slice();
    let filled = 0;
    for (let ip = 0; ip < binsP; ip += 1) {
      for (let it = 0; it < binsT; it += 1) {
        const k = bin(it, ip);
        if (copy[k] > 0) continue;
        let best = 0;
        for (let dp = -1; dp <= 1; dp += 1) {
          const jp = ip + dp;
          if (jp < 0 || jp >= binsP) continue;
          for (let dt = -1; dt <= 1; dt += 1) {
            const v = copy[bin(it + dt, jp)];
            if (v > best) best = v;
          }
        }
        if (best > 0) { field[k] = best; filled += 1; }
      }
    }
    if (!filled) break;
  }

  // размытие по сфере: сглаживает ступеньки между ячейками
  for (let pass = 0; pass < blur; pass += 1) {
    const copy = field.slice();
    for (let ip = 0; ip < binsP; ip += 1) {
      for (let it = 0; it < binsT; it += 1) {
        let sum = 0;
        let w = 0;
        for (let dp = -1; dp <= 1; dp += 1) {
          const jp = ip + dp;
          if (jp < 0 || jp >= binsP) continue;
          for (let dt = -1; dt <= 1; dt += 1) {
            const weight = dt === 0 && dp === 0 ? 4 : (dt === 0 || dp === 0 ? 2 : 1);
            sum += copy[bin(it + dt, jp)] * weight;
            w += weight;
          }
        }
        field[bin(it, ip)] = sum / Math.max(1, w);
      }
    }
  }

  const centerV = new THREE.Vector3(c.x, c.y, c.z);
  const box = new THREE.Box3(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(maxX, maxY, maxZ));

  // билинейная выборка по (θ, φ), по θ — по кругу
  function radiusAt(thetaRaw, phiRaw) {
    const theta = ((thetaRaw % TAU) + TAU) % TAU;
    const fu = (theta / TAU) * binsT - 0.5;
    const fv = Math.min(binsP - 1.001, Math.max(0, (phiRaw / Math.PI) * binsP - 0.5));
    const i0 = Math.floor(fu); const tv = fu - i0;
    const j0 = Math.floor(fv); const tv2 = fv - j0;
    const r00 = field[bin(i0, j0)];
    const r10 = field[bin(i0 + 1, j0)];
    const r01 = field[bin(i0, j0 + 1)];
    const r11 = field[bin(i0 + 1, j0 + 1)];
    return (r00 * (1 - tv) + r10 * tv) * (1 - tv2) + (r01 * (1 - tv) + r11 * tv) * tv2;
  }

  const tmp = new THREE.Vector3();
  return {
    center: centerV,
    box,
    height: Math.max(1e-3, box.max.y - box.min.y),
    radiusAt,
    // радиус тела вдоль единичного направления
    radiusDir(dir) {
      const phi = Math.acos(Math.max(-1, Math.min(1, dir.y)));
      return radiusAt(Math.atan2(dir.x, dir.z), phi);
    },
    // точка на поверхности вдоль направления
    surface(dir, out = new THREE.Vector3()) {
      return out.copy(dir).multiplyScalar(this.radiusDir(tmp.copy(dir))).add(centerV);
    },
    // высота поверхности вдоль направления
    surfaceY(dir) {
      return c.y + dir.y * this.radiusDir(dir);
    },
  };
}

// Собрать точки тела для поля: вершины мешей, переведённые в систему родителя.
export function collectPoints(meshes, target = null) {
  const list = Array.isArray(meshes) ? meshes : [meshes];
  const out = [];
  const toTarget = new THREE.Matrix4();
  const inv = new THREE.Matrix4();
  const v = new THREE.Vector3();
  if (target) {
    target.updateWorldMatrix(true, false);
    inv.copy(target.matrixWorld).invert();
  }
  for (const mesh of list) {
    if (!mesh || !mesh.geometry) continue;
    const pos = mesh.geometry.attributes.position;
    if (!pos) continue;
    mesh.updateWorldMatrix(true, false);
    if (target) toTarget.multiplyMatrices(inv, mesh.matrixWorld);
    for (let i = 0; i < pos.count; i += 1) {
      v.fromBufferAttribute(pos, i);
      if (target) v.applyMatrix4(toTarget);
      out.push(v.x, v.y, v.z);
    }
  }
  return new Float32Array(out);
}

// ---------- направления ----------
// θ вокруг вертикали (0 → +Z), φ от +Y
export function bodyDir(theta, phi, out = new THREE.Vector3()) {
  const sp = Math.sin(phi);
  return out.set(sp * Math.sin(theta), Math.cos(phi), sp * Math.cos(theta));
}

// φ, на котором поверхность опускается до высоты yCut — по нему строится край купола
export function phiAtHeight(fit, theta, yCut, { phiLo = 0, phiHi = Math.PI * 0.62, steps = 18 } = {}) {
  const dir = new THREE.Vector3();
  const yAt = (phi) => fit.surfaceY(bodyDir(theta, phi, dir));
  if (yAt(phiLo) <= yCut) return phiLo;
  if (yAt(phiHi) > yCut) return phiHi;
  let lo = phiLo;
  let hi = phiHi;
  for (let i = 0; i < steps; i += 1) {
    const mid = (lo + hi) / 2;
    if (yAt(mid) > yCut) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

// ---------- оболочка ----------
// Строит «толстую» оболочку по сетке направлений: внешний слой, внутренний слой и бортик
// по открытым краям. Так у глазури есть видимая толщина, и с любого угла она выглядит телом,
// а не листом бумаги.
export function shellGeometry({
  fit,
  dirFn,
  theta0 = 0,
  thetaSpan = TAU,
  segT = 120,
  segP = 16,
  phiStart = 0,
  phiEnd = Math.PI * 0.5,
  offset = 0.02,
  thickness = 0.012,
  rimBottom = true,
  rimTop = false,
} = {}) {
  const cols = segT + 1;
  const rows = segP + 1;
  const positions = new Float32Array(cols * rows * 2 * 3);
  const uvs = new Float32Array(cols * rows * 2 * 2);
  const idx = [];
  const dir = new THREE.Vector3();
  const p = new THREE.Vector3();
  const put = (at, x, y, z, u, v) => {
    positions[at * 3] = x; positions[at * 3 + 1] = y; positions[at * 3 + 2] = z;
    uvs[at * 2] = u; uvs[at * 2 + 1] = v;
  };
  const at = (i, j, layer) => ((j * cols + i) * 2) + layer;

  for (let i = 0; i < cols; i += 1) {
    const theta = theta0 + (i / segT) * thetaSpan;
    const p0 = typeof phiStart === 'function' ? phiStart(theta) : phiStart;
    const p1 = typeof phiEnd === 'function' ? phiEnd(theta) : phiEnd;
    for (let j = 0; j < rows; j += 1) {
      const t = j / segP;
      const phi = p0 + (p1 - p0) * t;
      dirFn(theta, phi, dir);
      const r = fit.radiusDir(dir);
      const u = i / segT;
      const v = 1 - t;
      p.copy(dir).multiplyScalar(r + offset).add(fit.center);
      put(at(i, j, 0), p.x, p.y, p.z, u, v);
      p.copy(dir).multiplyScalar(Math.max(0.0001, r + offset - thickness)).add(fit.center);
      put(at(i, j, 1), p.x, p.y, p.z, u, v);
    }
  }

  for (let i = 0; i < segT; i += 1) {
    for (let j = 0; j < segP; j += 1) {
      const a = at(i, j, 0); const b = at(i + 1, j, 0);
      const c = at(i, j + 1, 0); const d = at(i + 1, j + 1, 0);
      idx.push(a, c, b, b, c, d);                          // внешний слой — наружу
      const ai = at(i, j, 1); const bi = at(i + 1, j, 1);
      const ci = at(i, j + 1, 1); const di = at(i + 1, j + 1, 1);
      idx.push(ai, bi, ci, bi, di, ci);                    // внутренний — внутрь
    }
    // бортик по нижнему краю: торец оболочки
    if (rimBottom) {
      const o1 = at(i, segP, 0); const o2 = at(i + 1, segP, 0);
      const i1 = at(i, segP, 1); const i2 = at(i + 1, segP, 1);
      idx.push(o1, o2, i2, o1, i2, i1);
    }
    if (rimTop) {
      const o1 = at(i, 0, 0); const o2 = at(i + 1, 0, 0);
      const i1 = at(i, 0, 1); const i2 = at(i + 1, 0, 1);
      idx.push(o1, i2, o2, o1, i1, i2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

// ---------- предметы ----------

// Купол: глазурь набегает сверху и стекает вниз волнами-потёками.
export function capGeometry({
  fit,
  segT = 132,
  segP = 18,
  offset = 0.034,
  thickness = 0.018,
  cover = 0.36,        // до какой доли высоты тела достаёт купол
  drips = 8,           // сколько потёков свисает ниже
  dripDepth = 0.17,    // насколько глубоко свисает потёк (доля высоты тела)
  faceGap = 0.26,      // спереди купол выше: морда слизня остаётся открытой
  phase = 0.6,
  twist = 0.4,
} = {}) {
  const top = fit.box.max.y;
  const h = fit.height;
  const cutY = (theta) => {
    const wave = Math.sin(theta * drips + phase) * 0.5 + 0.5;         // 0..1
    const wave2 = Math.sin(theta * (drips * 2.3) + phase * 1.7) * 0.5 + 0.5;
    const drop = cover + dripDepth * (wave * 0.75 + wave2 * 0.25);
    // спереди (θ≈0 — это +Z, морда) край поднимается, чтобы глазурь не закрывала лицо
    const front = Math.pow(Math.max(0, Math.cos(theta)), 3);
    return top - h * (drop + twist * 0.02 * Math.sin(theta * 3 + phase)) + h * faceGap * front;
  };
  const phiEnd = (theta) => phiAtHeight(fit, theta, cutY(theta));
  return shellGeometry({
    fit,
    dirFn: bodyDir,
    phiStart: 0.0001,
    phiEnd,
    segT,
    segP,
    offset,
    thickness,
    rimBottom: true,
  });
}

// Подол: полоса глазури у основания, верхний край рваный — тоже потёки.
export function skirtGeometry({
  fit,
  segT = 132,
  segP = 10,
  offset = 0.032,
  thickness = 0.016,
  top = 0.60,          // доля высоты тела (сверху), где начинается подол
  bottom = 0.03,       // до какой доли (снизу) доходит низ
  drips = 10,
  dripDepth = 0.13,
  phase = 1.7,
} = {}) {
  const topY = fit.box.max.y; // отсчёт сверху, как у купола
  const h = fit.height;
  const topCut = (theta) => {
    const wave = Math.sin(theta * drips + phase) * 0.5 + 0.5;
    return topY - h * (top + dripDepth * wave);
  };
  const bottomCut = fit.box.min.y + h * bottom;
  return shellGeometry({
    fit,
    dirFn: bodyDir,
    phiStart: (theta) => phiAtHeight(fit, theta, topCut(theta), { phiHi: Math.PI * 0.72 }),
    phiEnd: (theta) => phiAtHeight(fit, theta, bottomCut, { phiHi: Math.PI * 0.86 }),
    segT,
    segP,
    offset,
    thickness,
    rimBottom: true,
    rimTop: true,
  });
}

// Пятно вокруг произвольного направления: линза глаза, ободок, блямба глазури.
// Ось задаётся направлением, пятно строится в её системе координат.
export function patchGeometry({
  fit,
  axis,
  angle = 0.3,          // угловой радиус пятна
  from = 0,             // с какой доли угла начинать: 0 — пятно, 0.7 — кольцо-ободок
  offset = 0.02,
  thickness = 0.01,
  segT = 40,
  segP = 8,
  rimBottom = true,
  rimTop = false,
  squash = 1,           // 1 — круг, <1 — овал поперёк оси
} = {}) {
  const q = new THREE.Quaternion().setFromUnitVectors(Y_UP, axis.clone().normalize());
  const dir = new THREE.Vector3();
  const dirFn = (theta, phi, out) => bodyDir(theta, phi * squash, out).applyQuaternion(q);
  const edge = Math.min(Math.PI * 0.9, angle);
  return shellGeometry({
    fit,
    dirFn,
    phiStart: Math.max(0.0001, edge * Math.max(0, Math.min(1, from))),
    phiEnd: edge,
    segT,
    segP,
    offset,
    thickness,
    rimBottom,
    rimTop,
  });
}

// Лямка-обруч через два глаза: полоса по большому кругу, лежащему в плоскости обоих глаз.
export function strapGeometry({
  fit,
  dirs,
  width = 0.055,        // угловая полуширина полосы
  offset = 0.05,
  thickness = 0.01,
  segT = 96,
  rowT = 2,
} = {}) {
  const a = dirs[0].clone().normalize();
  const b = dirs[1].clone().normalize();
  const n = new THREE.Vector3().crossVectors(a, b);
  if (n.lengthSq() < 1e-8) n.set(0, 1, 0);
  n.normalize();
  const u = a.clone();
  const v = new THREE.Vector3().crossVectors(n, u).normalize();
  const dir = new THREE.Vector3();
  const dirFn = (theta, phi, out) => {
    // theta — вдоль круга, phi — поперёк (в пределах ±width)
    const along = Math.cos(theta) * 0 + theta;      // просто для ясности
    const t = along - Math.PI;                       // 0..2π по кругу
    out.copy(u).multiplyScalar(Math.cos(t)).addScaledVector(v, Math.sin(t));
    // сдвиг поперёк полосы: поворот вокруг n на (phi - width)
    const shift = phi - width;                       // phi идёт 0..2*width
    return out.multiplyScalar(Math.cos(shift)).addScaledVector(n, Math.sin(shift)).normalize();
  };
  return shellGeometry({
    fit,
    dirFn,
    theta0: 0,
    thetaSpan: TAU,
    segT,
    segP: rowT,
    phiStart: 0,
    phiEnd: width * 2,
    offset,
    thickness,
    rimBottom: true,
    rimTop: true,
  });
}

// Какао-хватка: колпак на кисть с валиком у запястья. Ось +Y смотрит от тела наружу,
// поэтому колпак закрывает кисть с внешней стороны, а валик ложится на запястье.
export function mittGeometry({ radius = 0.17, segT = 28, segP = 10, rim = 0.42 } = {}) {
  const positions = [];
  const uvs = [];
  const idx = [];
  const cols = segT + 1;
  const rows = segP + 1;
  const phiMax = Math.PI * 0.62;
  const at = (i, j) => (j * cols + i);
  for (let i = 0; i < cols; i += 1) {
    const theta = (i / segT) * TAU;
    for (let j = 0; j < rows; j += 1) {
      const t = j / segP;
      let phi = t * phiMax;
      // у края колпак чуть заворачивается внутрь — валик запястья
      const roll = j === segP ? 1 - rim * 0.35 : 1;
      const r = radius * (j === segP ? 1 : 1 + 0.06 * Math.sin(t * Math.PI));
      const sp = Math.sin(phi);
      positions.push(sp * Math.sin(theta) * r * roll, Math.cos(phi) * r * (j === segP ? 0.92 : 1), sp * Math.cos(theta) * r * roll);
      uvs.push(i / segT, 1 - t);
    }
  }
  for (let i = 0; i < segT; i += 1) {
    for (let j = 0; j < segP; j += 1) {
      const a = at(i, j); const b = at(i + 1, j);
      const c = at(i, j + 1); const d = at(i + 1, j + 1);
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

// ---------- материалы ----------
const CHOCOLATE = {
  cap: { color: 0xfff2e2, rough: 0.28, coat: 0.9 },
  skirt: { color: 0xfff2e2, rough: 0.3, coat: 0.85 },
  strap: { color: 0xd8a05a, rough: 0.42, coat: 0.5 },
  rim: { color: 0x4a2a16, rough: 0.34, coat: 0.7 },
  lens: { color: 0xc9741e, rough: 0.12, coat: 1, transparent: true, opacity: 0.5 },
  mitt: { color: 0xfff2e2, rough: 0.3, coat: 0.85 },
  cuff: { color: 0xd8a05a, rough: 0.4, coat: 0.5 },
};

function glazeMaterial(kind, map = null) {
  const cfg = CHOCOLATE[kind] || CHOCOLATE.cap;
  const mat = new THREE.MeshPhysicalMaterial({
    color: map ? 0xffffff : cfg.color,
    map,
    roughness: cfg.rough,
    metalness: 0.02,
    clearcoat: cfg.coat,
    clearcoatRoughness: 0.18,
    transparent: !!cfg.transparent,
    opacity: cfg.transparent ? cfg.opacity : 1,
    side: THREE.FrontSide,
    // глазурь лежит прямо на теле: сдвигаем по глубине, чтобы не спорить с его поверхностью
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  if (cfg.transparent) mat.depthWrite = false;
  return mat;
}

const skinCache = new Map();
function loadSkin(url) {
  if (!skinCache.has(url)) {
    skinCache.set(url, new Promise((resolve) => {
      if (typeof THREE.TextureLoader !== 'function') return resolve(null);
      try {
        new THREE.TextureLoader().load(url, (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.anisotropy = 4;
          resolve(tex);
        }, undefined, () => resolve(null));
      } catch { resolve(null); }
    }));
  }
  return skinCache.get(url);
}

// ---------- привязка к слизню ----------
// Тело, к которому крепим: у модели — меш тела, у желе — сфера тела. Предметы становятся
// его детьми, поэтому наследуют и масштаб, и сквош от клипов анимации.

function bodyOf(sl) {
  return sl.skinMesh || sl.body || null;
}

function bodyMeshes(sl) {
  const body = bodyOf(sl);
  if (!body) return [];
  // у модели лицо и глянец — отдельные меши: для поля поверхности хватит самого тела
  return [body];
}

// Направления глаз в системе тела: у модели — по мешам глаз, у желе — по eyeDirs.
export function eyeDirections(sl, fit) {
  const parent = bodyOf(sl);
  const out = [];
  if (!parent) return out;
  const v = new THREE.Vector3();
  if (sl.isModel) {
    const eyes = [];
    sl.model.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      const nm = o.name || '';
      const pnm = o.parent && o.parent.name ? o.parent.name : '';
      if (!/^eyes_/.test(nm) && !/^face_eyes_/.test(pnm) && !/^eyes_/.test(pnm)) return;
      eyes.push(o);
    });
    const pts = collectPoints(eyes, parent);
    if (pts.length > 3) {
      // два глаза: делим вершины по стороне и берём середину каждой половины
      let n = 0;
      const left = { x: 0, y: 0, z: 0, n: 0 };
      const right = { x: 0, y: 0, z: 0, n: 0 };
      for (let i = 0; i < pts.length; i += 3) {
        const side = pts[i] >= 0 ? right : left;
        side.x += pts[i]; side.y += pts[i + 1]; side.z += pts[i + 2]; side.n += 1;
        n += 1;
      }
      for (const side of [left, right]) {
        if (!side.n) continue;
        v.set(side.x / side.n, side.y / side.n, side.z / side.n).sub(fit.center);
        if (v.lengthSq() > 1e-6) out.push(v.clone().normalize());
      }
    }
  }
  if (!out.length && Array.isArray(sl.eyeDirs)) {
    parent.updateWorldMatrix(true, false);
    const inv = new THREE.Matrix4().copy(parent.matrixWorld).invert();
    for (const eye of sl.eyes || []) {
      eye.updateWorldMatrix(true, false);
      v.setFromMatrixPosition(eye.matrixWorld).applyMatrix4(inv).sub(fit.center);
      if (v.lengthSq() > 1e-6) out.push(v.clone().normalize());
    }
    for (const d of sl.eyeDirs) out.push(d.clone().normalize());
  }
  // страховка: без глаз крепим пятна по бокам от морды
  if (!out.length) {
    out.push(new THREE.Vector3(-0.34, 0.34, 0.88).normalize());
    out.push(new THREE.Vector3(0.34, 0.34, 0.88).normalize());
  }
  return out.slice(0, 2);
}

const SET_SLOTS = ['cap', 'eyes', 'hand', 'skirt'];

function emptySet() {
  return { group: null, parts: {}, parent: null, fit: null, loadout: {} };
}

// Собрать сет на слизне. loadout: { cap, eyes, hand, skirt } — пути скинов ('' или false — снять).
export function setSlimeSet(sl, loadout = {}) {
  if (!sl) return null;
  const key = SET_SLOTS.map((s) => loadout[s] || '').join('|');
  if (sl.setItems && sl.setItems.key === key) return sl.setItems;

  disposeSlimeSet(sl);
  if (!key.replace(/\|/g, '')) return null;   // всё снято — сета нет совсем
  const set = emptySet();
  set.key = key;
  set.loadout = { ...loadout };
  sl.setItems = set;

  const parent = bodyOf(sl);
  if (!parent) return set;
  set.parent = parent;

  const points = collectPoints(bodyMeshes(sl), parent);
  const fit = makeRadialFit(points, { gray: false });
  if (!fit) return set;
  set.fit = fit;

  const group = new THREE.Group();
  group.name = 'slimeSet';
  parent.add(group);
  set.group = group;

  // 1. Купол-глазурь
  if (loadout.cap) {
    const mesh = new THREE.Mesh(capGeometry({ fit }), glazeMaterial('cap'));
    mesh.name = 'set_cap';
    group.add(mesh);
    set.parts.cap = mesh;
    applySkin(mesh.material, loadout.cap);
  }

  // 2. Трюфельные очки: ободки, карамельные линзы и лямка через оба глаза
  if (loadout.eyes) {
    const dirs = eyeDirections(sl, fit);
    const tris = new THREE.Group();
    tris.name = 'set_eyes';
    for (const d of dirs) {
      // ободок — кольцо из шоколада, внутри него карамельная линза: глаз слизня видно сквозь неё
      const rim = new THREE.Mesh(patchGeometry({ fit, axis: d, angle: 0.225, from: 0.66, offset: 0.05, thickness: 0.02 }),
        glazeMaterial('rim'));
      tris.add(rim);
      const lens = new THREE.Mesh(patchGeometry({ fit, axis: d, angle: 0.17, offset: 0.056, thickness: 0.008 }),
        glazeMaterial('lens'));
      lens.renderOrder = 4;
      tris.add(lens);
    }
    if (dirs.length === 2) {
      const strap = new THREE.Mesh(strapGeometry({ fit, dirs, width: 0.06 }), glazeMaterial('strap'));
      tris.add(strap);
    }
    group.add(tris);
    set.parts.eyes = tris;
    applySkin(tris.children[0].material, loadout.eyes);
  }

  // 3. Какао-хватка: колпак на кисть (живёт на руке, ориентируется по ней в update)
  if (loadout.hand && sl.hand) {
    const radius = Math.max(0.12, fit.height * 0.11);
    const mitt = new THREE.Group();
    mitt.name = 'set_hand';
    const dome = new THREE.Mesh(mittGeometry({ radius }), glazeMaterial('mitt'));
    dome.frustumCulled = false;
    mitt.add(dome);
    // валик у запястья: карамельная окантовка, из-за неё колпак не смотрится обрубком
    const cuff = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 0.72, radius * 0.17, 10, 26),
      glazeMaterial('cuff'),
    );
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = radius * 0.58;
    mitt.add(cuff);
    sl.hand.add(mitt);          // хватка живёт на руке: едет за кистью
    set.parts.hand = mitt;
    applySkin(dome.material, loadout.hand);
  }

  // 4. Подол
  if (loadout.skirt) {
    const mesh = new THREE.Mesh(skirtGeometry({ fit }), glazeMaterial('skirt'));
    mesh.name = 'set_skirt';
    group.add(mesh);
    set.parts.skirt = mesh;
    applySkin(mesh.material, loadout.skirt);
  }

  return set;
}

function applySkin(material, url) {
  if (!material || !url) return;
  material.userData.skin = url;
  loadSkin(url).then((tex) => {
    if (!tex || material.userData.skin !== url) return;
    material.map = tex;
    material.color.set(0xffffff);
    material.needsUpdate = true;
  });
}

// Карта «слот → путь скина» из сохранения: 'items/cap-skin.png' и т.д.
export function loadoutKey(loadout = {}) {
  return SET_SLOTS.map((s) => loadout[s] || '').join('|');
}

// Кадровое обновление: хватка смотрит наружу от тела, купол чуть дышит вместе с телом.
const _handPos = new THREE.Vector3();
const _bodyPos = new THREE.Vector3();
const _q = new THREE.Quaternion();
export function updateSlimeSet(sl, dt, t) {
  const set = sl && sl.setItems;
  if (!set || !set.group) return;
  const mitt = set.parts.hand;
  if (mitt && sl.hand && mitt.parent) {
    sl.hand.updateWorldMatrix(true, false);
    mitt.parent.updateWorldMatrix(true, false);
    _handPos.setFromMatrixPosition(sl.hand.matrixWorld);
    const body = bodyOf(sl);
    if (body) {
      body.updateWorldMatrix(true, false);
      _bodyPos.setFromMatrixPosition(body.matrixWorld);
      // ось колпака — от тела к кисти: колпак закрывает кисть с внешней стороны.
      // Направление считаем в мире, а кватернион ставим в системе руки (она сама крутится).
      const axis = _handPos.clone().sub(_bodyPos);
      if (axis.lengthSq() > 1e-8) {
        axis.normalize();
        sl.hand.getWorldQuaternion(_q).invert();
        axis.applyQuaternion(_q).normalize();
        mitt.quaternion.setFromUnitVectors(Y_UP, axis);
      }
    }
  }
}

export function disposeSlimeSet(sl) {
  const set = sl && sl.setItems;
  if (!set) return;
  if (set.parts.hand) {
    set.parts.hand.traverse((o) => {
      if (o.isMesh) { o.geometry.dispose(); if (o.material) o.material.dispose(); }
    });
    if (set.parts.hand.parent) set.parts.hand.parent.remove(set.parts.hand);
  }
  if (set.parts.eyes) {
    set.parts.eyes.traverse((o) => {
      if (o.isMesh) { o.geometry.dispose(); if (o.material) o.material.dispose(); }
    });
  }
  for (const key of ['cap', 'skirt']) {
    const m = set.parts[key];
    if (!m) continue;
    if (m.parent) m.parent.remove(m);
    m.geometry.dispose();
    if (m.material) m.material.dispose();
  }
  if (set.group && set.group.parent) set.group.parent.remove(set.group);
  sl.setItems = null;
}
