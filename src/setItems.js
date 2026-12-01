// Шоколадный сет на слизне: шлем, трюфельные очки, какао-рукав и пояс.
//
// Правила сета:
//  • шлем — отдельная модель-шапка: сидит по голове, край над глазами, спереди выше;
//    у него честные UV (u — вокруг, v — по куполу), поэтому на эту же геометрию потом
//    лягут спортивные, хеллоуинские и прочие скины;
//  • пояс и рукав — не кольца в воздухе, а корка по участку тела: берём треугольники
//    самого тела, поднимаем их над поверхностью и делаем толстую корку. Она повторяет
//    все бугры, а материал получает те же шейдеры, что и тело (рука-псевдоподия и
//    течение), поэтому шоколад едет вместе со слизнем, а не висит рядом;
//  • очки — две толстые линзы в ободках на осях глаз.
//
// Модуль разделён по той же логике, что и src/coreItem.js:
//  • makeRadialFit / makeBodyProfile / revolveClosed / capSolid / beltRing /
//    skinShellGeometry / sleeveShell / glassesSolid — чистые функции над числами и геометрией,
//    их проверяют в node без WebGL (scripts/verify_set_items.mjs);
//  • create/update/dispose-функции — привязка к слизню и материалы.

import * as THREE from 'three';
import { attachSkinShader } from './slimeModel.js';

const TAU = Math.PI * 2;
const Y_UP = new THREE.Vector3(0, 1, 0);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---------- радиальное поле поверхности тела ----------
// Для каждого направления храним максимальный радиус поверхности. Нужно для точек на
// поверхности (глаза) и для высот. Пустые ячейки добираются у соседей, потом поле чуть
// размывается: поверхность гладкая, ступенек быть не должно.

export function makeRadialFit(points, { center = null, binsT = 128, binsP = 64, blur = 1 } = {}) {
  const n = points.length / 3;
  if (!n) return null;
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
    radiusDir(dir) {
      const phi = Math.acos(Math.max(-1, Math.min(1, dir.y)));
      return radiusAt(Math.atan2(dir.x, dir.z), phi);
    },
    surface(dir, out = new THREE.Vector3()) {
      return out.copy(dir).multiplyScalar(this.radiusDir(tmp.copy(dir))).add(centerV);
    },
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
  let invReady = false;
  for (const mesh of list) {
    if (!mesh || !mesh.geometry) continue;
    const pos = mesh.geometry.attributes.position;
    if (!pos) continue;
    mesh.updateWorldMatrix(true, false);
    if (target) {
      if (!invReady) { target.updateWorldMatrix(true, false); inv.copy(target.matrixWorld).invert(); invReady = true; }
      toTarget.multiplyMatrices(inv, mesh.matrixWorld);
    }
    for (let i = 0; i < pos.count; i += 1) {
      v.fromBufferAttribute(pos, i);
      if (target) v.applyMatrix4(toTarget);
      out.push(v.x, v.y, v.z);
    }
  }
  return new Float32Array(out);
}

// Геометрия тела в системе родителя: позиции, нормали и индексы. Нужна, чтобы строить
// на теле корку — пояс и рукав делаются из настоящих треугольников самого слизня.
export function collectGeometry(meshes, target = null) {
  const list = Array.isArray(meshes) ? meshes : [meshes];
  const pos = [];
  const nrm = [];
  const idx = [];
  const toTarget = new THREE.Matrix4();
  const inv = new THREE.Matrix4();
  const nm = new THREE.Matrix3();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  let invReady = false;
  let base = 0;
  for (const mesh of list) {
    if (!mesh || !mesh.geometry) continue;
    const geo = mesh.geometry;
    if (!geo.attributes.position) continue;
    mesh.updateWorldMatrix(true, false);
    if (target) {
      if (!invReady) { target.updateWorldMatrix(true, false); inv.copy(target.matrixWorld).invert(); invReady = true; }
      toTarget.multiplyMatrices(inv, mesh.matrixWorld);
      nm.getNormalMatrix(toTarget);
    }
    const p = geo.attributes.position;
    const nn = geo.attributes.normal;
    for (let i = 0; i < p.count; i += 1) {
      v.fromBufferAttribute(p, i);
      if (target) v.applyMatrix4(toTarget);
      pos.push(v.x, v.y, v.z);
      if (nn) {
        n.fromBufferAttribute(nn, i);
        if (target) n.applyMatrix3(nm);
        n.normalize();
        nrm.push(n.x, n.y, n.z);
      } else {
        nrm.push(0, 1, 0);
      }
    }
    const ind = geo.index;
    const count = ind ? ind.count : p.count;
    for (let i = 0; i < count; i += 1) idx.push((ind ? ind.getX(i) : i) + base);
    base += p.count;
  }
  return { positions: new Float32Array(pos), normals: new Float32Array(nrm), indices: idx };
}

// ---------- профиль тела: радиус по высоте ----------
// Тело слизня — лужа с буграми: на одной высоте радиус разный по углу. Шлем и пояс —
// тела вращения, поэтому им нужен максимальный радиус на высоте: тогда везде, где есть
// предмет, тело гарантированно внутри, и ничего не вылезает наружу.
export function makeBodyProfile(points, { bins = 72 } = {}) {
  const n = points.length / 3;
  if (!n) return null;
  let minX = Infinity; let minY = Infinity; let minZ = Infinity;
  let maxX = -Infinity; let maxY = -Infinity; let maxZ = -Infinity;
  for (let i = 0; i < n; i += 1) {
    const x = points[i * 3]; const y = points[i * 3 + 1]; const z = points[i * 3 + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  const h = Math.max(1e-3, maxY - minY);
  const raw = new Float32Array(bins);
  const band = h / bins;
  for (let i = 0; i < n; i += 1) {
    const b = clamp(Math.floor((points[i * 3 + 1] - minY) / band), 0, bins - 1);
    const r = Math.hypot(points[i * 3] - cx, points[i * 3 + 2] - cz);
    if (r > raw[b]) raw[b] = r;
  }
  // пустые полосы — у соседей
  for (let pass = 0; pass < 2; pass += 1) {
    for (let b = 0; b < bins; b += 1) {
      if (raw[b] > 0) continue;
      raw[b] = Math.max(b - 1 >= 0 ? raw[b - 1] : 0, b + 1 < bins ? raw[b + 1] : 0);
    }
  }
  // «максимум с соседями»: интерполяция не нырнёт внутрь тела между полосами
  const wide = new Float32Array(bins);
  for (let b = 0; b < bins; b += 1) {
    wide[b] = Math.max(raw[Math.max(0, b - 1)], raw[b], raw[Math.min(bins - 1, b + 1)]);
  }
  const rAt = (y) => {
    if (y >= maxY) return 0;
    if (y <= minY) return raw[0];
    const f = (y - minY) / band - 0.5;
    const b0 = clamp(Math.floor(f), 0, bins - 1);
    const b1 = Math.min(bins - 1, b0 + 1);
    const t = clamp(f - b0, 0, 1);
    return wide[b0] * (1 - t) + wide[b1] * t;
  };
  return { cx, cz, yMin: minY, yMax: maxY, h, bins, rAt, box: new THREE.Box3(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(maxX, maxY, maxZ)) };
}

// ---------- тело вращения по замкнутому сечению ----------
// profile(theta) возвращает замкнутый контур [[r, y], ...] — сечение в плоскости оси.
// Так получается настоящее «тело» с толщиной: внешняя сторона, завёрнутый край, изнанка.
export function revolveClosed(profile, { segT = 160, cx = 0, cz = 0 } = {}) {
  const first = profile(0);
  const K = first.length;
  const pos = new Float32Array(segT * K * 3);
  const uvs = new Float32Array(segT * K * 2);
  const idx = [];
  for (let i = 0; i < segT; i += 1) {
    const theta = (i / segT) * TAU;
    const loop = profile(theta);
    const s = Math.sin(theta); const c = Math.cos(theta);
    for (let k = 0; k < K; k += 1) {
      const at = i * K + k;
      const r = loop[k][0]; const y = loop[k][1];
      pos[at * 3] = cx + r * s;
      pos[at * 3 + 1] = y;
      pos[at * 3 + 2] = cz + r * c;
      uvs[at * 2] = i / segT;
      uvs[at * 2 + 1] = k / Math.max(1, K - 1);
    }
  }
  const id = (i, k) => (((i % segT) + segT) % segT) * K + (((k % K) + K) % K);
  for (let i = 0; i < segT; i += 1) {
    for (let k = 0; k < K; k += 1) {
      const a = id(i, k); const b = id(i + 1, k);
      const c = id(i, k + 1); const d = id(i + 1, k + 1);
      idx.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  orientOutward(geo);
  geo.computeBoundingSphere();
  return geo;
}

// Нормали наружу: у замкнутой оболочки знак объёма говорит о намотке треугольников.
function orientOutward(geo) {
  const pos = geo.attributes.position.array;
  const idx = geo.index.array;
  let vol = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3; const b = idx[i + 1] * 3; const c = idx[i + 2] * 3;
    vol += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1])
      - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c])
      + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]);
  }
  if (vol < 0) {
    for (let i = 0; i < idx.length; i += 3) {
      const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t;
    }
    geo.index.needsUpdate = true;
  }
  geo.computeVertexNormals();
  return geo;
}

// ---------- направление и точки ----------
export function bodyDir(theta, phi, out = new THREE.Vector3()) {
  const sp = Math.sin(phi);
  return out.set(sp * Math.sin(theta), Math.cos(phi), sp * Math.cos(theta));
}

// ---------- шлем ----------
// Шапка-шлем по голове: купол повторяет макушку с небольшим зазором, край спереди идёт над
// глазами, к затылку опускается. По краю — завёрнутый валик и несколько потёков-языков.
// Это базовая модель: UV развёрнуты (u — вокруг, v — от края к макушке), поэтому свои скины
// (спорт, Хэллоуин и т.д.) лягут на ту же геометрию.
export function capSolid({
  profile,
  rimY = null,           // высота края спереди (над глазами)
  rimBack = null,        // высота края на затылке — ниже
  gap = 0.016,           // зазор до тела (доля высоты тела)
  topPad = 0.032,        // насколько шлем выше макушки
  lip = 0.025,           // насколько край отходит наружу
  thickness = 0.028,     // толщина шлема у края
  segT = 160,
  drips = [1.15, 2.7, 4.35],
  dripDrop = 0.045,
  visor = 0.13,         // козырёк спереди — шлем, а не шапочка
  segRows = [26, 7, 20],
} = {}) {
  const { yMin, yMax, h, cx, cz } = profile;
  const rimF = rimY == null ? yMin + h * 0.64 : rimY;
  const rimB = rimBack == null ? yMin + h * 0.46 : rimBack;
  const apex = yMax + h * topPad;
  const thick = h * thickness;

  // край: спереди выше, к затылку опускается — шапка сидит по голове
  const rimAt = (theta) => {
    const back = Math.pow(0.5 - 0.5 * Math.cos(theta), 1.05);
    return rimF + (rimB - rimF) * back;
  };

  // радиус купола на высоте y для угла theta: идёт по голове, у края отходит наружу,
  // к макушке плавно сходится в точку (иначе наверху остаётся дырка)
  // Макушка: профиль в самой верхней полосе обрывается в ноль, и купол над головой
  // получался бы с провалом. Достраиваем гладкий свод по дуге — до самого полюса.
  const domeY0 = yMax - h * 0.03;
  const domeSpan = h * 0.06;
  const domeR = (y) => {
    const t = (y - domeY0) / domeSpan;
    if (t <= -1 || t >= 1) return 0;
    return profile.rAt(domeY0) * Math.sqrt(Math.max(0, 1 - t * t));
  };
  const radiusAt = (y, theta) => {
    const rim = rimAt(theta);
    const Hc = Math.max(h * 0.08, apex - rim);
    const u = clamp((y - rim) / Hc, 0, 1);                 // 0 у края, 1 у макушки
    const along = profile.rAt(y) + h * gap;
    const lipOut = u < 0.14 ? h * lip * Math.pow(1 - u / 0.14, 1.6) : 0;
    // козырёк: только спереди, только у края
    const front = Math.pow(Math.max(0, Math.cos(theta)), 4.5);
    const visorOut = u < 0.18 ? h * visor * front * Math.pow(1 - u / 0.18, 0.75) : 0;
    // над головой купол достраивается дугой и сходится в полюс; ниже — идёт по телу плюс зазор
    return Math.max(h * gap * 0.25, Math.max(along, domeR(y)) + lipOut + visorOut);
  };
  const outerAt = (y) => {
    let min = Infinity;
    for (let i = 0; i < 32; i += 1) min = Math.min(min, radiusAt(y, (i / 32) * TAU));
    return min;
  };

  // потёки: язык шоколада свисает ниже края
  const dipAt = (theta) => {
    let d = h * 0.01 * (0.5 + 0.5 * Math.sin(theta * 5 + 0.7));
    for (const a of drips) {
      const diff = Math.abs((((theta - a + Math.PI) % TAU) + TAU) % TAU - Math.PI);
      d += h * dripDrop * Math.exp(-Math.pow(diff / 0.3, 2));
    }
    return d;
  };
  const weight = (u) => clamp((u - 0.55) / 0.45, 0, 1);

  const [NO, NL] = segRows;
  // Сечение строится по внешней линии, а изнанка отступает ВДОЛЬ НОРМАЛИ: если отступать
  // просто по радиусу, на крутом склоне купола изнанка вылезает сквозь лицо.
  const loop = (theta) => {
    const dip = dipAt(theta);
    const rim = rimAt(theta);
    const Hc = Math.max(h * 0.08, apex - rim);
    const outer = [];
    for (let i = 0; i < NO; i += 1) {
      const u = i / (NO - 1);
      const y = apex - Hc * u;
      outer.push([radiusAt(y, theta), y - dip * weight(u)]);
    }
    const inner = [];
    for (let i = 0; i < NO; i += 1) {
      const p0 = outer[Math.max(0, i - 1)];
      const p1 = outer[Math.min(NO - 1, i + 1)];
      let dr = p1[0] - p0[0];
      let dy = p1[1] - p0[1];
      const len = Math.hypot(dr, dy) || 1;
      dr /= len; dy /= len;
      // нормаль наружу в плоскости (r, y)
      const nr = -dy; const ny = dr;
      inner.push([Math.max(0.001, outer[i][0] - nr * thick), outer[i][1] - ny * thick]);
    }
    // полюс: обе линии сходятся в точку на оси, иначе на макушке остаётся бугор-складка
    outer[0] = [0, apex];
    inner[0] = [0, apex - thick];
    const pts = outer.slice();
    // завёрнутый край: полукруг от торца лица к торцу изнанки
    const O = outer[NO - 1];
    const I = inner[NO - 1];
    const mx = (O[0] + I[0]) / 2; const my = (O[1] + I[1]) / 2;
    const rad = Math.max(h * 0.006, Math.hypot(O[0] - I[0], O[1] - I[1]) / 2);
    const a0 = Math.atan2(O[1] - my, O[0] - mx);
    const a1 = Math.atan2(I[1] - my, I[0] - mx);
    let sweep = a1 - a0;
    while (sweep > 0) sweep -= TAU;
    while (sweep < -TAU) sweep += TAU;
    for (let i = 1; i <= NL; i += 1) {
      const a = a0 + sweep * (i / (NL + 1));
      pts.push([mx + rad * Math.cos(a), my + rad * Math.sin(a) * 1.15]);
    }
    for (let i = NO - 1; i >= 0; i -= 1) pts.push(inner[i]);
    return pts;
  };

  const geo = revolveClosed(loop, { segT, cx, cz });

  // капли на концах потёков
  const drops = [];
  for (const a of drips) {
    const r = radiusAt(rimAt(a), a) - thick * 0.4;
    drops.push({
      pos: [cx + r * Math.sin(a), rimAt(a) - dipAt(a) - h * 0.008, cz + r * Math.cos(a)],
      size: [h * 0.026, h * 0.036, h * 0.026],
    });
  }

  // крошка соли/миндаля по куполу — как на картинке предмета
  const flakes = [];
  let seed = 11;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 22; i += 1) {
    const a = rnd() * TAU;
    const u = 0.12 + rnd() * 0.6;
    const rim = rimAt(a);
    const y = rim + Math.max(h * 0.08, apex - rim) * u;
    const r = radiusAt(y, a) * 1.004;
    const nx = Math.sin(a) * (1 - u * 0.45);
    const nz = Math.cos(a) * (1 - u * 0.45);
    const nl = Math.hypot(nx, 0.9, nz);
    flakes.push({
      pos: [cx + r * Math.sin(a), y, cz + r * Math.cos(a)],
      normal: [nx / nl, 0.9 / nl, nz / nl],
      size: h * (0.013 + rnd() * 0.01),
      spin: rnd() * TAU,
    });
  }

  return { geo, rimY: rimF, rimBack: rimB, apexY: apex, rimAt, radiusAt, outerAt, dipAt, drops, flakes, segT };
}

// ---------- корка по участку тела ----------
// Берём треугольники тела, попадающие в участок (пояс, рукав), поднимаем их над поверхностью
// и строим толстую корку: изнанка, лицо и бортик по краю. Корка повторяет все бугры тела,
// а с шейдерами тела — ещё и течёт вместе с ним.
export function skinShellGeometry({
  positions,
  normals,
  indices,
  weightAt,
  thicknessAt,
  uvAt = null,
  lift = 0.005,
  minWeight = 0.02,
}) {
  const n = positions.length / 3;
  if (!n || !indices || !indices.length) return null;
  const w = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    w[i] = clamp(weightAt(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]) || 0, 0, 1);
  }
  const tri = [];
  const used = new Set();
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t]; const b = indices[t + 1]; const c = indices[t + 2];
    if (w[a] <= minWeight || w[b] <= minWeight || w[c] <= minWeight) continue;
    tri.push(a, b, c);
    used.add(a); used.add(b); used.add(c);
  }
  if (tri.length < 3) return null;

  const map = new Map();
  const order = [];
  for (const v of used) { map.set(v, order.length); order.push(v); }
  const V = order.length;
  const pos = new Float32Array(V * 2 * 3);
  const nrm = new Float32Array(V * 2 * 3);
  const uv = new Float32Array(V * 2 * 2);
  const cx = 0; const cz = 0;
  for (let k = 0; k < V; k += 1) {
    const v = order[k];
    const x = positions[v * 3]; const y = positions[v * 3 + 1]; const z = positions[v * 3 + 2];
    let nx = normals[v * 3]; let ny = normals[v * 3 + 1]; let nz = normals[v * 3 + 2];
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const th = Math.max(0, thicknessAt(x, y, z, w[v]));
    const inX = x + nx * lift; const inY = y + ny * lift; const inZ = z + nz * lift;
    const outX = x + nx * (lift + th); const outY = y + ny * (lift + th); const outZ = z + nz * (lift + th);
    pos[k * 3] = inX; pos[k * 3 + 1] = inY; pos[k * 3 + 2] = inZ;
    pos[(V + k) * 3] = outX; pos[(V + k) * 3 + 1] = outY; pos[(V + k) * 3 + 2] = outZ;
    nrm[k * 3] = nx; nrm[k * 3 + 1] = ny; nrm[k * 3 + 2] = nz;
    nrm[(V + k) * 3] = nx; nrm[(V + k) * 3 + 1] = ny; nrm[(V + k) * 3 + 2] = nz;
    const u = uvAt ? uvAt(x, y, z) : [0.5 + 0.5 * Math.atan2(x - cx, z - cz) / Math.PI, y];
    uv[k * 2] = u[0]; uv[k * 2 + 1] = u[1];
    uv[(V + k) * 2] = u[0]; uv[(V + k) * 2 + 1] = u[1];
  }

  const idx = [];
  // У тела обход треугольников «изнутри» (нормали при этом смотрят наружу), поэтому у корки
  // лицо — обратный обход, иначе в игре его срезает отсечение задних граней и видно изнанку.
  for (let t = 0; t < tri.length; t += 3) {
    const a = map.get(tri[t]); const b = map.get(tri[t + 1]); const c = map.get(tri[t + 2]);
    idx.push(a, c, b);
    idx.push(V + a, V + b, V + c);
  }
  // бортик по краю: рёбра, которые встречаются один раз
  const ek = (a, b) => (a < b ? a * 131072 + b : b * 131072 + a);
  const edges = new Map();
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t]; const b = tri[t + 1]; const c = tri[t + 2];
    for (const [p1, p2] of [[a, b], [b, c], [c, a]]) edges.set(ek(p1, p2), (edges.get(ek(p1, p2)) || 0) + 1);
  }
  const cen = new THREE.Vector3();
  for (let k = 0; k < V; k += 1) cen.add(new THREE.Vector3(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]));
  cen.multiplyScalar(1 / Math.max(1, V));
  const A = new THREE.Vector3(); const B = new THREE.Vector3(); const C = new THREE.Vector3();
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t]; const b = tri[t + 1]; const c = tri[t + 2];
    for (const [p1, p2] of [[a, b], [b, c], [c, a]]) {
      if (edges.get(ek(p1, p2)) !== 1) continue;
      const i1 = map.get(p1); const i2 = map.get(p2);
      const quad = [i1, i1 + V, i2 + V, i1, i2 + V, i2];
      // наружу от корки — знак проверяем по направлению от центра участка
      A.set(pos[quad[0] * 3], pos[quad[0] * 3 + 1], pos[quad[0] * 3 + 2]);
      B.set(pos[quad[1] * 3], pos[quad[1] * 3 + 1], pos[quad[1] * 3 + 2]);
      C.set(pos[quad[2] * 3], pos[quad[2] * 3 + 1], pos[quad[2] * 3 + 2]);
      const fn = new THREE.Vector3().subVectors(B, A).cross(new THREE.Vector3().subVectors(C, A));
      const mid = A.clone().add(C).multiplyScalar(0.5).sub(cen);
      if (fn.dot(mid) < 0) { idx.push(...quad.slice(0, 3), ...quad.slice(3, 6).reverse()); } else idx.push(...quad);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

// smoothstep по значению
const sstep = (a, b, x) => {
  const t = clamp((x - a) / Math.max(1e-6, b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---------- пояс ----------
// Пояс — корка по телу на талии, выше «щупалец» основания, с языка́ми шоколада, которые
// свисают на выступы. Он сидит на слизне как настоящий ремень: повторяет все бугры и
// едет вместе с течением тела (материалу достаются те же шейдеры).
export function beltShell({
  geometry,
  profile,
  bottom = 0.28,       // низ пояса (доля высоты) — уже выше выступов
  top = 0.32,          // верх пояса
  thickness = 0.06,
  fade = 0.04,
  drips = [0.4, 2.0, 3.4, 4.9],
  dripDrop = 0.045,
  lift = 0.004,
} = {}) {
  const { yMin, h, cx, cz } = profile;
  const topY = yMin + h * top;
  const dripAt = (theta) => {
    let d = 0;
    for (const a of drips) {
      const diff = Math.abs((((theta - a + Math.PI) % TAU) + TAU) % TAU - Math.PI);
      d = Math.max(d, h * dripDrop * Math.exp(-Math.pow(diff / 0.3, 2)));
    }
    return d + h * 0.018 * (0.5 + 0.5 * Math.sin(theta * 4 + 1.3));
  };
  const lowY = (theta) => yMin + h * bottom - dripAt(theta);
  const weightAt = (x, y, z) => {
    const theta = Math.atan2(x - cx, z - cz);
    const lo = lowY(theta);
    if (y < lo || y > topY) return 0;
    return Math.min(sstep(lo, lo + h * fade, y), 1 - sstep(topY - h * fade, topY, y)) + 0.01;
  };
  const thicknessAt = (x, y, z, w) => h * thickness * clamp(w, 0, 1);
  const uvAt = (x, y, z) => {
    const theta = Math.atan2(x - cx, z - cz);
    return [(theta + Math.PI) / TAU, (y - yMin) / h];
  };
  const geo = skinShellGeometry({ ...geometry, weightAt, thicknessAt, uvAt, lift });
  if (!geo) return null;
  const drops = [];
  for (const a of drips) {
    const lo = lowY(a);
    const r = profile.rAt(lo) + h * 0.015;
    drops.push({ pos: [cx + r * Math.sin(a), lo - h * 0.012, cz + r * Math.cos(a)], size: [h * 0.022, h * 0.032, h * 0.022] });
  }
  return { geo, topY, lowY, bottomY: lowY(0), drops };
}

// Пояс для желе: там тело гнётся на CPU, поэтому корка за ним не поедет — берём кольцо
// вращения по тому же профилю (желе почти сфера, пояс садится плотно).
export function beltRing({
  profile,
  bottom = 0.28,
  top = 0.36,
  gap = 0.008,
  thickness = 0.035,
  segT = 150,
  drips = [0.4, 2.0, 3.4, 4.9],
  dripDrop = 0.045,
  fade = 0.04,
} = {}) {
  const { yMin, h, cx, cz } = profile;
  const topAt = (theta) => yMin + h * top + h * 0.012 * Math.sin(theta * 4 + 1.3);
  const lowAt = (theta) => {
    let d = 0;
    for (const a of drips) {
      const diff = Math.abs((((theta - a + Math.PI) % TAU) + TAU) % TAU - Math.PI);
      d = Math.max(d, h * dripDrop * Math.exp(-Math.pow(diff / 0.3, 2)));
    }
    return yMin + h * bottom - d - h * 0.018 * (0.5 + 0.5 * Math.sin(theta * 4 + 1.3));
  };
  const NO = 18;
  const loop = (theta) => {
    const yt = topAt(theta);
    const yb = Math.min(yt - h * 0.04, lowAt(theta));
    const pts = [];
    for (let i = 0; i < NO; i += 1) {
      const y = yt + (yb - yt) * (i / (NO - 1));
      const e = sstep(yt, yt - h * fade, y) * sstep(yb, yb + h * fade, y);
      const hug = profile.rAt(y) + h * gap;
      pts.push([hug + h * thickness * e, y]);
    }
    // изнанка — по нормали, как у шлема
    const inner = [];
    for (let i = 0; i < pts.length; i += 1) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[Math.min(pts.length - 1, i + 1)];
      let dr = p1[0] - p0[0]; let dy = p1[1] - p0[1];
      const len = Math.hypot(dr, dy) || 1;
      dr /= len; dy /= len;
      inner.push([Math.max(0.002, pts[i][0] + dy * h * 0.006), pts[i][1] - dr * h * 0.006]);
    }
    const out = pts.slice();
    for (let i = inner.length - 1; i >= 0; i -= 1) out.push(inner[i]);
    return out;
  };
  const geo = revolveClosed(loop, { segT, cx, cz });
  return { geo, topAt, lowAt, drops: [] };
}

// ---------- какао-рукав ----------
// Рукав — корка по участку тела вокруг плеча псевдоподии. Тело тянет руку вершинным
// шейдером, и рукав получает ровно те же uniform'ы, поэтому шоколад едет по руке вместе
// с ней: где рука изогнулась — там и рукав.
export function sleeveShell({
  geometry,
  profile,
  shoulder,
  radius = 0.42,        // радиус участка тела, который тянется в руку (ARM_R)
  from = 0.12,          // ближний к кисти край (доля радиуса)
  to = 0.34,            // дальний край
  thickness = 0.06,
  fade = 0.06,
  drips = 3,
  lift = 0.005,
} = {}) {
  const { h, cx, cz } = profile;
  const S = shoulder;
  const dOf = (x, y, z) => {
    const dx = x - S.x; const dy = y - S.y; const dz = z - S.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  };
  // языкá шоколада ползут по руке к плечу
  const thetaOf = (x, z) => Math.atan2(x - S.x, z - S.z);
  const tail = (x, z) => {
    let t = 0;
    for (let i = 0; i < drips; i += 1) {
      const a = (i / drips) * TAU + 0.7;
      const diff = Math.abs((((thetaOf(x, z) - a + Math.PI) % TAU) + TAU) % TAU - Math.PI);
      t = Math.max(t, Math.exp(-Math.pow(diff / 0.35, 2)));
    }
    return t;
  };
  const weightAt = (x, y, z) => {
    const u = dOf(x, y, z) / radius;
    const outer = sstep(from - h * fade / radius, from + h * fade / radius, u);
    const far = to + 0.12 * tail(x, z);
    const inner = 1 - sstep(far - h * fade / radius, far, u);
    return outer * inner;
  };
  const thicknessAt = (x, y, z, w) => h * thickness * (0.75 + 0.25 * Math.sin(Math.PI * clamp(w, 0, 1)));
  const uvAt = (x, y, z) => [(thetaOf(x, z) + Math.PI) / TAU, clamp(dOf(x, y, z) / radius, 0, 1)];
  return skinShellGeometry({ ...geometry, weightAt, thicknessAt, uvAt, lift });
}

// ---------- трюфельные очки ----------
// Две толстые линзы в шоколадных ободках + перемычка. Стоят на осях глаз и торчат наружу:
// центр линзы вынесен от поверхности на треть её радиуса, поэтому глаз не «размазан» по телу.
export function glassesSolid({ fit, dirs, lensScale = 1, segU = 32, segV = 18 } = {}) {
  const n = Math.min(2, dirs.length);
  const pts = dirs.slice(0, n).map((d) => fit.surface(d.clone().normalize(), new THREE.Vector3()));
  const chord = n === 2 ? pts[0].distanceTo(pts[1]) : fit.height * 0.5;
  const R = Math.max(fit.height * 0.07, chord * 0.34 * lensScale);
  const dirsN = dirs.slice(0, n).map((d) => d.clone().normalize());
  // центр линзы вынесен от поверхности: её задняя сторона не проваливается в лицо
  const centers = pts.map((p, i) => p.addScaledVector(dirsN[i], R * 0.56));
  const lens = centers.map((c, i) => {
    const g = new THREE.SphereGeometry(R, segU, segV);
    g.scale(1, 0.5, 1);                        // сплющиваем по оси линзы (ось Y до поворота)
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(
      new THREE.Quaternion().setFromUnitVectors(Y_UP, dirsN[i]),
    ));
    g.translate(c.x, c.y, c.z);
    return g;
  });
  const rim = centers.map((c, i) => {
    const g = new THREE.TorusGeometry(R * 0.99, R * 0.3, 14, 40);
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dirsN[i]),
    ));
    g.translate(c.x, c.y, c.z);
    return g;
  });
  let bridge = null;
  if (n === 2) {
    const axis = centers[1].clone().sub(centers[0]);
    const len = axis.length() - R * 1.55;
    if (len > fit.height * 0.01) {
      const mid = centers[0].clone().add(centers[1]).multiplyScalar(0.5);
      const out = dirsN[0].clone().add(dirsN[1]).normalize();
      mid.addScaledVector(out, R * 0.1);
      const g = new THREE.CylinderGeometry(R * 0.17, R * 0.17, len, 12, 1);
      g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(
        new THREE.Quaternion().setFromUnitVectors(Y_UP, axis.normalize()),
      ));
      g.translate(mid.x, mid.y, mid.z);
      bridge = g;
    }
  }
  return { lens, rim, bridge, centers, radius: R, dirs: dirsN };
}

// ---------- какао-браслет ----------
// Кольцо-пончик вокруг руки-псевдоподии: ось смотрит вдоль руки, поэтому рука проходит
// сквозь дырку, а не упирается в колпак.
export function cuffSolid({ radius = 0.22, tube = 0.07 } = {}) {
  const g = new THREE.TorusGeometry(radius, tube, 14, 40);
  g.rotateX(Math.PI / 2);          // ось кольца — +Y
  return g;
}

// ---------- материалы ----------
// Скин-картинки предметов остаются в инвентаре иконками, а сам предмет на слизне —
// настоящий шоколад: густой цвет, глянец сверху и мягкий блик по краю.
const CHOCOLATE = {
  cap: { color: 0x4a2412, rough: 0.22, coat: 1, coatRough: 0.05 },
  skirt: { color: 0x41200f, rough: 0.24, coat: 1, coatRough: 0.06 },
  drop: { color: 0x532a15, rough: 0.2, coat: 1, coatRough: 0.05 },
  rim: { color: 0x361a0c, rough: 0.2, coat: 1, coatRough: 0.05 },
  lens: { color: 0x2a1208, rough: 0.06, coat: 1, coatRough: 0.02, opacity: 0.9, transparent: true },
  cuff: { color: 0x4a2412, rough: 0.22, coat: 1, coatRough: 0.05 },
  salt: { color: 0xf6ead6, rough: 0.5, coat: 0.2, coatRough: 0.3 },
};

export function glazeMaterial(kind, extra = {}) {
  const cfg = CHOCOLATE[kind] || CHOCOLATE.cap;
  const mat = new THREE.MeshPhysicalMaterial({
    color: cfg.color,
    roughness: cfg.rough,
    metalness: 0.0,
    clearcoat: cfg.coat,
    clearcoatRoughness: cfg.coatRough,
    sheen: 0.25,
    sheenRoughness: 0.6,
    sheenColor: new THREE.Color(0x8a4a22),
    transparent: !!cfg.transparent,
    opacity: cfg.transparent ? cfg.opacity : 1,
    side: THREE.FrontSide,
    ...extra,
  });
  if (cfg.transparent) mat.depthWrite = false;
  mat.userData.kind = kind;
  return mat;
}

// ---------- темы сета ----------
// Один и тот же набор слотов собирается в разных материалах. Геометрия отличается только
// у шлема (у неона плоский визор и антенны), остальное держится на треугольниках тела —
// там меняются материал и подсветка.
const NEON = {
  cap: { color: 0x6a7d93, rough: 0.45, metal: 0.45 },
  rim: { color: 0x8496aa, rough: 0.3, metal: 0.85 },
  lens: { color: 0x2b5f74, rough: 0.06, metal: 0.25, transparent: true, opacity: 0.72 },
  cuff: { color: 0x7b8da2, rough: 0.3, metal: 0.88 },
  skirt: { color: 0x6d8199, rough: 0.38, metal: 0.7 },
  drop: { color: 0x6d8199, rough: 0.45, metal: 0.5 },
  salt: { color: 0xa8fbff, rough: 0.2, metal: 0.0, emissive: 0x35f0ff, emissiveIntensity: 1.2 },
  glow: { color: 0x08262c, rough: 0.2, metal: 0.1, emissive: 0x2ff2ff, emissiveIntensity: 2.2 },
};

export const SET_THEMES = ['chocolate', 'neon'];

export function themeMaterial(theme, kind, extra = {}) {
  if (theme !== 'neon') return glazeMaterial(kind, extra);
  const cfg = NEON[kind] || NEON.cap;
  const mat = new THREE.MeshStandardMaterial({
    color: cfg.color,
    roughness: cfg.rough,
    metalness: cfg.metal,
    transparent: !!cfg.transparent,
    opacity: cfg.transparent ? cfg.opacity : 1,
    side: THREE.FrontSide,
    ...extra,
  });
  if (cfg.emissive) {
    mat.emissive = new THREE.Color(cfg.emissive);
    mat.emissiveIntensity = cfg.emissiveIntensity;
  }
  if (cfg.transparent) mat.depthWrite = false;
  mat.userData.kind = kind;
  mat.userData.theme = theme;
  return mat;
}

// Лента вдоль кромки шлема — неоновая подсветка по краю.
function rimRibbon(cap, profile, { above = 0.01, height = 0.016, out = 1.01, segT = 128 } = {}) {
  const { cx, cz, h } = profile;
  const pos = []; const idx = [];
  for (let i = 0; i <= segT; i += 1) {
    const a = (i / segT) * TAU;
    const y0 = cap.rimAt(a) + h * above;
    const y1 = y0 + h * height;
    const r0 = cap.radiusAt(y0, a) * out;
    const r1 = cap.radiusAt(y1, a) * out;
    pos.push(cx + r0 * Math.sin(a), y0, cz + r0 * Math.cos(a));
    pos.push(cx + r1 * Math.sin(a), y1, cz + r1 * Math.cos(a));
  }
  for (let i = 0; i < segT; i += 1) {
    const a0 = i * 2; const b0 = a0 + 2;
    idx.push(a0, b0, b0 + 1, a0, b0 + 1, a0 + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Козырёк: плоская полка, вынесенная вперёд от кромки шлема (как у визора).
export function visorPlate(cap, profile, { reach = 0.2, half = 1.0, segT = 56 } = {}) {
  const { cx, cz, h } = profile;
  const pos = []; const idx = [];
  for (let i = 0; i <= segT; i += 1) {
    const a = -half + 2 * half * (i / segT);
    const rim = cap.rimAt(a);
    const r0 = cap.radiusAt(rim, a) * 0.99;
    const k = Math.pow(Math.cos((a / half) * (Math.PI / 2)), 0.75);
    const r1 = r0 + h * reach * k;
    const y0 = rim + h * 0.012;
    pos.push(cx + r0 * Math.sin(a), y0, cz + r0 * Math.cos(a));
    pos.push(cx + r1 * Math.sin(a), y0 - h * 0.02 * k, cz + r1 * Math.cos(a));
  }
  for (let i = 0; i < segT; i += 1) {
    const a0 = i * 2; const b0 = a0 + 2;
    idx.push(a0, b0, b0 + 1, a0, b0 + 1, a0 + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Антенны на затылке неонового шлема.
function antennaFins(cap, profile, material, h) {
  const { cx, cz } = profile;
  const group = new THREE.Group();
  const geo = new THREE.BoxGeometry(h * 0.022, h * 0.15, h * 0.055);
  for (const side of [-1, 1]) {
    const a = Math.PI + side * 0.42;
    const y = cap.rimAt(a) + h * 0.34;
    const r = cap.radiusAt(y, a) * 0.99;
    const fin = new THREE.Mesh(geo, material);
    fin.position.set(cx + r * Math.sin(a), y, cz + r * Math.cos(a));
    fin.rotation.y = a;
    fin.rotation.x = -side * 0.28;
    fin.rotation.z = side * 0.22;
    group.add(fin);
  }
  return group;
}

const skinCache = new Map();
function loadSkin(url) {
  if (!skinCache.has(url)) {
    skinCache.set(url, new Promise((resolve) => {
      if (typeof THREE.TextureLoader !== 'function') return resolve(null);
      try {
        new THREE.TextureLoader().load(url, (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          resolve(tex);
        }, undefined, () => resolve(null));
      } catch { resolve(null); }
    }));
  }
  return skinCache.get(url);
}

// ---------- привязка к слизню ----------
function bodyOf(sl) {
  return sl.skinMesh || sl.body || null;
}

function bodyMeshes(sl) {
  const body = bodyOf(sl);
  return body ? [body] : [];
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
      const left = { x: 0, y: 0, z: 0, n: 0 };
      const right = { x: 0, y: 0, z: 0, n: 0 };
      for (let i = 0; i < pts.length; i += 3) {
        const side = pts[i] >= 0 ? right : left;
        side.x += pts[i]; side.y += pts[i + 1]; side.z += pts[i + 2]; side.n += 1;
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
  if (!out.length) {
    out.push(new THREE.Vector3(-0.34, 0.34, 0.88).normalize());
    out.push(new THREE.Vector3(0.34, 0.34, 0.88).normalize());
  }
  return out.slice(0, 2);
}

// Кисть в системе тела: по ней рукав находит свою руку.
const _handB = new THREE.Vector3();
export function handInBody(sl, body) {
  if (!sl.hand || !body) return null;
  body.updateWorldMatrix(true, false);
  sl.hand.updateWorldMatrix(true, false);
  _handB.setFromMatrixPosition(sl.hand.matrixWorld);
  body.worldToLocal(_handB);
  return _handB.clone();
}

// Плечо псевдоподии — та же точка, что и в шейдере руки (src/slimeModel.js, setArm):
// на боку тела, чуть в сторону кисти по глубине.
export function shoulderOf(handLocal) {
  const side = handLocal.x >= 0 ? 1 : -1;
  return new THREE.Vector3(0.9 * side, 0.58, clamp(handLocal.z * 0.35, -0.35, 0.35));
}

const SET_SLOTS = ['cap', 'eyes', 'hand', 'skirt'];

function emptySet() {
  return { group: null, parts: {}, parent: null, fit: null, profile: null, loadout: {} };
}

// Карта «слот → скин» из сохранения: нужна как ключ набора и для иконок.
export function loadoutKey(loadout = {}) {
  return SET_SLOTS.map((s) => loadout[s] || '').join('|');
}

// Собрать сет на слизне. loadout: { cap, eyes, hand, skirt } — что надето ('' или false — снять).
export function setSlimeSet(sl, loadout = {}, options = {}) {
  if (!sl) return null;
  const theme = options.theme === 'neon' ? 'neon' : 'chocolate';
  const key = `${loadoutKey(loadout)}#${theme}`;
  if (SET_SLOTS.every((slot) => !loadout[slot])) {
    // всё снято — сета нет совсем
    disposeSlimeSet(sl);
    return null;
  }
  if (sl.setItems && sl.setItems.key === key) return sl.setItems;

  disposeSlimeSet(sl);
  const set = emptySet();
  set.key = key;
  set.theme = theme;
  set.loadout = { ...loadout };
  sl.setItems = set;

  const parent = bodyOf(sl);
  if (!parent) return set;
  set.parent = parent;

  const points = collectPoints(bodyMeshes(sl), parent);
  const fit = makeRadialFit(points);
  const profile = makeBodyProfile(points);
  if (!fit || !profile) return set;
  set.fit = fit;
  set.profile = profile;

  const group = new THREE.Group();
  group.name = 'slimeSet';
  parent.add(group);
  set.group = group;

  const h = profile.h;
  // геометрия тела пригодится поясу и рукаву: они строятся из настоящих треугольников
  let surface = null;
  if (loadout.hand || loadout.skirt) {
    surface = collectGeometry(bodyMeshes(sl), parent);
  }
  // шейдеры тела (рука-псевдоподия + течение): на них едут рукав и пояс
  const shader = sl.armUniforms && sl.flowUniforms
    ? (mat) => attachSkinShader(mat, sl.armUniforms, sl.flowUniforms)
    : null;
  const dirs = (loadout.cap || loadout.eyes) ? eyeDirections(sl, fit) : [];
  // край шлема — чуть выше глаз: глазурь не наезжает на лицо, но и не висит на макушке
  const eyeTop = dirs.length ? Math.max(...dirs.map((d) => fit.surfaceY(d))) : profile.yMin + h * 0.55;
  // спереди купол поднят над очками, с боков и на затылке опускается на голову
  // край уходит выше линз: шлем не наползает на очки
  // у неона кромка идёт почти ровно (шлем-визор), у шоколада затылок ниже
  const capRim = clamp(eyeTop + h * (theme === 'neon' ? 0.17 : 0.21), profile.yMin + h * 0.58, profile.yMax - h * 0.08);
  const capBack = theme === 'neon'
    ? clamp(capRim - h * 0.05, profile.yMin + h * 0.3, capRim - h * 0.03)
    : clamp(profile.yMin + h * 0.48, profile.yMin + h * 0.3, capRim - h * 0.1);

  // 1. Шлем-купол
  if (loadout.cap) {
    const cap = capSolid(theme === 'neon'
      ? {
        profile,
        rimY: capRim,
        rimBack: capBack,
        thickness: 0.015,
        lip: 0.008,
        visor: 0.05,
        drips: [],
        dripDrop: 0,
        topPad: 0.014,
        segRows: [24, 5, 10],
      }
      : { profile, rimY: capRim, rimBack: capBack });
    const holder = new THREE.Group();
    holder.name = 'set_cap';
    const shell = new THREE.Mesh(cap.geo, themeMaterial(theme, 'cap'));
    shell.name = 'set_cap_shell';
    holder.add(shell);
    if (theme === 'neon') {
      // подсветка по кромке и две антенны на затылке — вместо потёков и крошки
      const strip = new THREE.Mesh(rimRibbon(cap, profile), themeMaterial(theme, 'glow'));
      strip.renderOrder = 4;
      holder.add(strip);
      // козырёк — плоская полка вперёд
      const brim = new THREE.Mesh(visorPlate(cap, profile), themeMaterial(theme, 'rim', { side: THREE.DoubleSide }));
      brim.name = 'set_cap_visor';
      holder.add(brim);
      holder.add(antennaFins(cap, profile, themeMaterial(theme, 'rim'), h));
    }
    // капли на потёках
    const dropMat = themeMaterial(theme, 'drop');
    const dropGeo = new THREE.SphereGeometry(1, 14, 10);
    for (const d of (theme === 'neon' ? [] : cap.drops)) {
      const m = new THREE.Mesh(dropGeo, dropMat);
      m.position.set(d.pos[0], d.pos[1], d.pos[2]);
      m.scale.set(d.size[0], d.size[1], d.size[2]);
      holder.add(m);
    }
    // крошка соли
    const saltMat = themeMaterial(theme, 'salt');
    const saltGeo = new THREE.BoxGeometry(1, 0.28, 0.55);
    const up = new THREE.Vector3();
    for (const f of (theme === 'neon' ? [] : cap.flakes)) {
      const m = new THREE.Mesh(saltGeo, saltMat);
      m.position.set(f.pos[0], f.pos[1], f.pos[2]);
      up.set(f.normal[0], f.normal[1], f.normal[2]);
      m.quaternion.setFromUnitVectors(Y_UP, up);
      m.rotateY(f.spin);
      m.scale.set(f.size, f.size, f.size);
      holder.add(m);
    }
    group.add(holder);
    set.parts.cap = holder;
    set.cap = cap;
    applySkin(shell.material, loadout.cap);
  }

  // 2. Трюфельные очки
  if (loadout.eyes) {
    const gl = glassesSolid({ fit, dirs, lensScale: theme === 'neon' ? 0.78 : 1 });
    const holder = new THREE.Group();
    holder.name = 'set_eyes';
    const rimMat = themeMaterial(theme, 'rim');
    for (const g of gl.lens) holder.add(new THREE.Mesh(g, themeMaterial(theme, 'lens')));
    for (const g of gl.rim) holder.add(new THREE.Mesh(g, rimMat));
    if (gl.bridge) holder.add(new THREE.Mesh(gl.bridge, rimMat));
    if (theme === 'neon') {
      // светящееся кольцо внутри каждой линзы
      const glowMat = themeMaterial(theme, 'glow');
      gl.centers.forEach((c, i) => {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(gl.radius * 0.5, gl.radius * 0.68, 40),
          glowMat,
        );
        ring.position.copy(c).addScaledVector(dirs[i], gl.radius * 0.56);
        ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dirs[i]);
        ring.renderOrder = 4;
        holder.add(ring);
      });
    }
    holder.traverse((o) => { if (o.isMesh && o.material.userData.kind === 'lens') o.renderOrder = 3; });
    group.add(holder);
    set.parts.eyes = holder;
    set.glasses = gl;
    applySkin(rimMat, loadout.eyes);
  }

  // 3. Какао-рукав: корка по телу вокруг плеча псевдоподии, едет с шейдерами руки
  if (loadout.hand) {
    let geo = null;
    let shoulder = null;
    if (surface && sl.isModel) {
      const handLocal = handInBody(sl, parent);
      if (handLocal) {
        shoulder = shoulderOf(handLocal);
        geo = sleeveShell({ geometry: surface, profile, shoulder });
      }
    }
    if (geo) {
      const mat = themeMaterial(theme, 'cuff');
      if (shader) shader(mat);
      const sleeve = new THREE.Mesh(geo, mat);
      sleeve.name = 'set_hand';
      sleeve.frustumCulled = false;
      if (theme === 'neon' && shoulder) {
        // светящийся шов посередине манжеты — той же коркой по телу, едет с рукой
        const seamGeo = sleeveShell({ geometry: surface, profile, shoulder, from: 0.2, to: 0.245, thickness: 0.07 });
        if (seamGeo) {
          const seamMat = themeMaterial(theme, 'glow');
          if (shader) shader(seamMat);
          const seam = new THREE.Mesh(seamGeo, seamMat);
          seam.name = 'set_hand_glow';
          seam.frustumCulled = false;
          group.add(seam);
        }
      }
      group.add(sleeve);
      set.parts.hand = sleeve;
      set.sleeve = { shoulder };
      applySkin(mat, loadout.hand);
    } else {
      // желе тянет руку трубками: там рукав — кольцо на кисти, обновляется каждый кадр
      const ring = new THREE.Mesh(cuffSolid({ radius: h * 0.17, tube: h * 0.05 }), themeMaterial(theme, 'cuff'));
      ring.name = 'set_hand';
      ring.frustumCulled = false;
      group.add(ring);
      set.parts.hand = ring;
      applySkin(ring.material, loadout.hand);
      updateCuff(sl);
    }
  }

  // 4. Пояс-подол: выше «щупалец», коркой по телу (у желе — кольцом вращения)
  if (loadout.skirt) {
    let belt = null;
    if (surface) belt = beltShell({ geometry: surface, profile });
    if (!belt) belt = beltRing({ profile });
    const holder = new THREE.Group();
    holder.name = 'set_skirt';
    const mat = themeMaterial(theme, 'skirt');
    if (shader && surface) shader(mat);
    const shell = new THREE.Mesh(belt.geo, mat);
    shell.frustumCulled = false;
    holder.add(shell);
    const dropMat = themeMaterial(theme, 'drop');
    const dropGeo = new THREE.SphereGeometry(1, 12, 8);
    if (shader && surface) shader(dropMat);
    if (theme === 'neon') {
      const yCore = profile.yMin + h * 0.315;
      const rCore = profile.rAt(yCore) + h * 0.055;
      const core = new THREE.Group();
      const plate = new THREE.Mesh(new THREE.BoxGeometry(h * 0.17, h * 0.1, h * 0.035), themeMaterial(theme, 'rim'));
      core.add(plate);
      const diode = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.045, h * 0.045, h * 0.05, 22), themeMaterial(theme, 'glow'));
      diode.rotation.x = Math.PI / 2;
      diode.position.z = h * 0.022;
      core.add(diode);
      core.position.set(profile.cx, yCore, profile.cz + rCore);
      holder.add(core);
    }
    for (const d of (theme === 'neon' ? [] : belt.drops || [])) {
      const m = new THREE.Mesh(dropGeo, dropMat);
      m.position.set(d.pos[0], d.pos[1], d.pos[2]);
      m.scale.set(d.size[0], d.size[1], d.size[2]);
      holder.add(m);
    }
    group.add(holder);
    set.parts.skirt = holder;
    set.skirt = belt;
    applySkin(mat, loadout.skirt);
  }

  return set;
}

// Скин предмета: картинка остаётся иконкой в инвентаре, а на теле держим её только
// как лёгкий оттенок — иначе на объёме получается «расплывшаяся» картинка с фоном.
function applySkin(material, url) {
  if (!material || !url) return;
  material.userData.skin = url;
  loadSkin(url).then((tex) => {
    if (!tex || material.userData.skin !== url) return;
    material.userData.iconTex = tex;
  });
}

// ---------- кадровое обновление ----------
const _handPos = new THREE.Vector3();
const _shoulder = new THREE.Vector3();
const _axis = new THREE.Vector3();

// Браслет: кольцо садится на руку-псевдоподию между плечом и кистью, ось — вдоль руки.
export function updateCuff(sl) {
  const set = sl && sl.setItems;
  const ring = set && set.parts.hand;
  if (!ring || !sl.hand) return null;
  const body = bodyOf(sl);
  if (!body) return null;
  body.updateWorldMatrix(true, false);
  sl.hand.updateWorldMatrix(true, false);
  _handPos.setFromMatrixPosition(sl.hand.matrixWorld);
  body.worldToLocal(_handPos);
  const side = _handPos.x >= 0 ? 1 : -1;
  // плечо псевдоподии — как в шейдере руки (src/slimeModel.js, setArm)
  _shoulder.set(0.9 * side, 0.58, clamp(_handPos.z * 0.35, -0.35, 0.35));
  if (!sl.isModel) _shoulder.set(0.55 * side, 0.42, _handPos.z * 0.4);
  _axis.copy(_handPos).sub(_shoulder);
  const len = _axis.length();
  if (len < 1e-4) return null;
  _axis.divideScalar(len);
  if (sl.isModel) {
    // у модели рукав — корка по треугольникам тела, он УЖЕ в системе тела:
    // двигать его нельзя, вместе с рукой его тянет шейдер тела.
    ring.position.set(0, 0, 0);
    ring.quaternion.identity();
    ring.visible = true;
    return { len, at: _shoulder.clone(), axis: _axis.clone() };
  }
  ring.position.copy(_shoulder).addScaledVector(_axis, len * 0.78);
  ring.quaternion.setFromUnitVectors(Y_UP, _axis);
  ring.visible = len > 0.25;
  return { len, at: ring.position.clone(), axis: _axis.clone() };
}

export function updateSlimeSet(sl, dt, t) {
  const set = sl && sl.setItems;
  if (!set || !set.group) return;
  updateCuff(sl);
}

export function disposeSlimeSet(sl) {
  const set = sl && sl.setItems;
  if (!set) return;
  if (set.group) {
    set.group.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      if (o.material && !o.material.userData.shared) o.material.dispose();
    });
  }
  for (const key of Object.keys(set.parts)) {
    const part = set.parts[key];
    if (part && part.parent) part.parent.remove(part);
  }
  if (set.group && set.group.parent) set.group.parent.remove(set.group);
  sl.setItems = null;
}
