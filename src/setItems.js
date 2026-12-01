// Шоколадный сет на слизне: шлем-купол, трюфельные очки, какао-браслет и подол-воротник.
//
// Главное правило: это НАСТОЯЩИЕ объёмные вещи, а не плёнка по поверхности тела.
// Шлем — купол вращения с толстым завёрнутым краем, он шире головы в любом месте выше
// своего края, поэтому макушка не вылезает ни сзади, ни сбоку. Подол — воротник вращения:
// рваный верх, развал к земле, толстый низ. Очки — две толстые линзы в шоколадных ободках,
// стоят на осях глаз и торчат наружу. Браслет — кольцо вокруг руки-псевдоподии.
//
// Размеры берутся из настоящего тела: из его вершин строится профиль «радиус по высоте»
// (makeBodyProfile). По нему же и проверяем: ни одна вершина тела не должна оказаться
// снаружи шлема и подола (scripts/verify_set_items.mjs).
//
// Модуль разделён по той же логике, что и src/coreItem.js:
//  • makeRadialFit / makeBodyProfile / revolveClosed / capSolid / skirtSolid / glassesSolid —
//    чистые функции над числами и THREE.BufferGeometry, их проверяют в node без WebGL;
//  • create/update/dispose-функции — привязка к слизню и материалы.

import * as THREE from 'three';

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

// ---------- профиль тела: радиус по высоте ----------
// Тело слизня — лужа с буграми: на одной высоте радиус разный по углу. Шлем и подол —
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

// ---------- шлем-купол ----------
// Купол вращения: макушка выше головы, край сзади и с боков опускается на голову, спереди
// поднят над глазами. По краю — толстый завёрнутый валик, из него свисают потёки с каплями.
// Радиус купола в любом сечении не меньше тела + зазор, поэтому голова не вылезает наружу.
export function capSolid({
  profile,
  rimY = null,         // высота края спереди (над глазами)
  rimBack = null,      // высота края на затылке — ниже, шлем обхватывает голову
  gap = 0.018,         // зазор до тела (доля высоты тела)
  topPad = 0.06,       // насколько купол выше макушки
  flare = 0.045,       // насколько край отходит наружу
  thickness = 0.045,   // толщина купола у края
  segT = 168,
  lobes = [0.55, 1.8, 3.05, 4.3, 5.5],
  dripDrop = 0.1,      // длина потёков (доля высоты тела)
  wave = 0.012,
  phase = 0.8,
} = {}) {
  const { yMin, yMax, h, cx, cz } = profile;
  const rimF = rimY == null ? yMin + h * 0.62 : rimY;
  const rimB = rimBack == null ? yMin + h * 0.4 : rimBack;
  const apex = yMax + h * topPad;
  const thick = h * thickness;

  // край: спереди выше, к затылку опускается — шлем «надевается» на голову
  const rimAt = (theta) => {
    const back = Math.pow(0.5 - 0.5 * Math.cos(theta), 1.1);   // 0 спереди .. 1 на затылке
    return rimF + (rimB - rimF) * back;
  };

  // радиус купола на высоте y для угла theta: полная шапка у края, скруглённая к макушке
  const radiusAt = (y, theta) => {
    const rim = rimAt(theta);
    const Hc = Math.max(h * 0.1, apex - rim);
    const u = clamp((y - rim) / Hc, 0, 1);
    const R0 = profile.rAt(rim) + h * gap * 1.5 + h * flare;
    const dome = R0 * Math.pow(Math.max(0, 1 - Math.pow(u, 2.8)), 0.45);
    const lip = u < 0.2 ? h * flare * Math.pow(1 - u / 0.2, 1.7) : 0;
    return Math.max(dome + lip, profile.rAt(y) + h * gap);
  };
  // нижняя граница снаружи: по ней тест проверяет, что тело внутри шлема
  const outerAt = (y) => {
    let min = Infinity;
    for (let i = 0; i < 32; i += 1) min = Math.min(min, radiusAt(y, (i / 32) * TAU));
    return min;
  };

  // сколько этот угол свисает ниже края
  const dipAt = (theta) => {
    let d = h * wave * (0.5 + 0.5 * Math.sin(theta * 6 + phase));
    for (const a of lobes) {
      const diff = Math.abs((((theta - a + Math.PI) % TAU) + TAU) % TAU - Math.PI);
      d += h * dripDrop * Math.exp(-Math.pow(diff / 0.24, 2));
    }
    return d;
  };
  // потёк тянет только низ купола, макушка остаётся на месте
  const weight = (u) => clamp((u - 0.5) / 0.5, 0, 1);

  const NO = 26;   // внешняя дуга
  const NL = 9;    // завёрнутый валик края
  const NI = 20;   // изнанка
  const loop = (theta) => {
    const dip = dipAt(theta);
    const rim = rimAt(theta);
    const Hc = Math.max(h * 0.1, apex - rim);
    const rR = radiusAt(rim, theta);
    const pts = [];
    for (let i = 0; i < NO; i += 1) {
      const u = i / (NO - 1);
      const y = apex - Hc * u;
      pts.push([radiusAt(y, theta), y - dip * weight(u)]);
    }
    const mid = rR - thick / 2;
    const cy = rim - dip;
    for (let i = 1; i <= NL; i += 1) {
      const a = (i / (NL + 1)) * Math.PI;
      pts.push([mid + (thick / 2) * Math.cos(a), cy - (thick / 2) * Math.sin(a) * 1.3]);
    }
    for (let i = 0; i < NI; i += 1) {
      const u = 1 - i / (NI - 1);
      const y = apex - Hc * u;
      pts.push([Math.max(0.004, radiusAt(y, theta) - thick * (1 - 0.3 * (1 - u))), y - dip * weight(u)]);
    }
    return pts;
  };

  const geo = revolveClosed(loop, { segT, cx, cz });

  // капли на концах длинных потёков
  const drops = [];
  for (const a of lobes) {
    const r = radiusAt(rimAt(a), a) - thick * 0.5;
    drops.push({
      pos: [cx + r * Math.sin(a), rimAt(a) - dipAt(a) - h * 0.012, cz + r * Math.cos(a)],
      size: [h * 0.032, h * 0.046, h * 0.032],
    });
  }

  // крошка соли/миндаля по куполу — как на картинке предмета
  const flakes = [];
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 26; i += 1) {
    const a = rnd() * TAU;
    const u = 0.1 + rnd() * 0.62;
    const rim = rimAt(a);
    const y = rim + Math.max(h * 0.1, apex - rim) * u;
    const r = radiusAt(y, a) * 1.004;
    const nx = Math.sin(a) * (1 - u * 0.45);
    const nz = Math.cos(a) * (1 - u * 0.45);
    const nl = Math.hypot(nx, 0.9, nz);
    flakes.push({
      pos: [cx + r * Math.sin(a), y, cz + r * Math.cos(a)],
      normal: [nx / nl, 0.9 / nl, nz / nl],
      size: h * (0.015 + rnd() * 0.011),
      spin: rnd() * TAU,
    });
  }

  return { geo, rimY: rimF, rimBack: rimB, apexY: apex, rimAt, radiusAt, outerAt, dipAt, drops, flakes, segT };
}

// ---------- подол-воротник ----------
// Широкий шоколадный воротник у основания: рваный верх по телу, развал к земле,
// толстый закруглённый низ. Внутри — тело с зазором, снаружи — глазурь.
export function skirtSolid({
  profile,
  gap = 0.018,
  top = 0.17,          // где начинается верх воротника (доля высоты)
  wave = 0.05,         // насколько верх гуляет волнами
  spread = 0.05,       // насколько воротник разваливается к земле
  thickness = 0.026,
  bottom = 0.012,      // насколько низ поднят над землёй
  segT = 168,
  bumps = 6,
  phase = 2.1,
} = {}) {
  const { yMin, h, cx, cz } = profile;
  const topAt = (theta) => yMin + h * (top + wave * (0.5 + 0.5 * Math.sin(theta * bumps + phase))
    + 0.025 * Math.sin(theta * (bumps * 2 + 1) + 1.3));
  const bottomY = yMin + h * bottom;
  const rOut = (y) => {
    const t = clamp((y - yMin) / (h * 0.6), 0, 1);   // 0 у земли .. 1 выше середины
    return profile.rAt(y) + h * gap * 1.5 + h * spread * Math.pow(1 - t, 2.4);
  };
  const rIn = (y) => profile.rAt(y) + h * gap * 0.4;

  const NR = 20;    // внешняя и внутренняя дуги
  const NB = 5;     // закругления низа и верха
  const loop = (theta) => {
    const topY = Math.max(bottomY + h * 0.03, topAt(theta));
    const pts = [];
    for (let i = 0; i < NR; i += 1) {
      const y = topY + (bottomY - topY) * (i / (NR - 1));
      pts.push([rOut(y), y]);
    }
    // низ: закруглённый торец, чуть поднятый над землёй
    const bulge = h * 0.016;
    pts.push([rOut(bottomY) - bulge * 0.4, bottomY - bulge]);
    pts.push([rIn(bottomY) + bulge * 0.4, bottomY - bulge]);
    for (let i = 0; i < NR; i += 1) {
      const y = bottomY + (topY - bottomY) * (i / (NR - 1));
      pts.push([rIn(y), y]);
    }
    // верх: завёрнутый валик по краю
    const rI = rIn(topY);
    const rO = rOut(topY);
    const mid = (rI + rO) / 2;
    const rad = Math.max(h * 0.008, (rO - rI) / 2);
    for (let i = 1; i <= NB; i += 1) {
      const a = Math.PI * (1 - i / (NB + 1));
      pts.push([mid + rad * Math.cos(a), topY + rad * Math.sin(a) * 0.9]);
    }
    return pts;
  };

  const geo = revolveClosed(loop, { segT, cx, cz });

  // капли глазури на земле вокруг подола
  const droplets = [];
  for (let i = 0; i < 7; i += 1) {
    const a = (i / 7) * TAU + 0.4;
    const r = rOut(bottomY) + h * (0.03 + 0.03 * Math.sin(i * 2.7));
    droplets.push({
      pos: [cx + r * Math.sin(a), yMin + h * 0.012, cz + r * Math.cos(a)],
      size: [h * 0.05, h * 0.03, h * 0.045],
    });
  }

  return { geo, topAt, rOut, rIn, bottomY, droplets, segT };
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

const SET_SLOTS = ['cap', 'eyes', 'hand', 'skirt'];

function emptySet() {
  return { group: null, parts: {}, parent: null, fit: null, profile: null, loadout: {} };
}

// Карта «слот → скин» из сохранения: нужна как ключ набора и для иконок.
export function loadoutKey(loadout = {}) {
  return SET_SLOTS.map((s) => loadout[s] || '').join('|');
}

// Собрать сет на слизне. loadout: { cap, eyes, hand, skirt } — что надето ('' или false — снять).
export function setSlimeSet(sl, loadout = {}) {
  if (!sl) return null;
  const key = loadoutKey(loadout);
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
  const dirs = (loadout.cap || loadout.eyes) ? eyeDirections(sl, fit) : [];
  // край шлема — чуть выше глаз: глазурь не наезжает на лицо, но и не висит на макушке
  const eyeTop = dirs.length ? Math.max(...dirs.map((d) => fit.surfaceY(d))) : profile.yMin + h * 0.55;
  // спереди купол поднят над очками, с боков и на затылке опускается на голову
  const capRim = clamp(eyeTop + h * 0.17, profile.yMin + h * 0.5, profile.yMax - h * 0.1);
  const capBack = clamp(profile.yMin + h * 0.42, profile.yMin + h * 0.3, capRim - h * 0.1);

  // 1. Шлем-купол
  if (loadout.cap) {
    const cap = capSolid({ profile, rimY: capRim, rimBack: capBack });
    const holder = new THREE.Group();
    holder.name = 'set_cap';
    const shell = new THREE.Mesh(cap.geo, glazeMaterial('cap'));
    shell.name = 'set_cap_shell';
    holder.add(shell);
    // капли на потёках
    const dropMat = glazeMaterial('drop');
    const dropGeo = new THREE.SphereGeometry(1, 14, 10);
    for (const d of cap.drops) {
      const m = new THREE.Mesh(dropGeo, dropMat);
      m.position.set(d.pos[0], d.pos[1], d.pos[2]);
      m.scale.set(d.size[0], d.size[1], d.size[2]);
      holder.add(m);
    }
    // крошка соли
    const saltMat = glazeMaterial('salt');
    const saltGeo = new THREE.BoxGeometry(1, 0.28, 0.55);
    const up = new THREE.Vector3();
    for (const f of cap.flakes) {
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
    const gl = glassesSolid({ fit, dirs });
    const holder = new THREE.Group();
    holder.name = 'set_eyes';
    const rimMat = glazeMaterial('rim');
    for (const g of gl.lens) holder.add(new THREE.Mesh(g, glazeMaterial('lens')));
    for (const g of gl.rim) holder.add(new THREE.Mesh(g, rimMat));
    if (gl.bridge) holder.add(new THREE.Mesh(gl.bridge, rimMat));
    holder.traverse((o) => { if (o.isMesh && o.material.userData.kind === 'lens') o.renderOrder = 3; });
    group.add(holder);
    set.parts.eyes = holder;
    set.glasses = gl;
    applySkin(rimMat, loadout.eyes);
  }

  // 3. Какао-браслет на руку: живёт в системе тела и каждый кадр ищет руку
  if (loadout.hand) {
    const ring = new THREE.Mesh(cuffSolid({ radius: h * 0.17, tube: h * 0.05 }), glazeMaterial('cuff'));
    ring.name = 'set_hand';
    ring.frustumCulled = false;
    group.add(ring);
    set.parts.hand = ring;
    applySkin(ring.material, loadout.hand);
    updateCuff(sl);
  }

  // 4. Подол-воротник
  if (loadout.skirt) {
    const skirt = skirtSolid({ profile });
    const holder = new THREE.Group();
    holder.name = 'set_skirt';
    const shell = new THREE.Mesh(skirt.geo, glazeMaterial('skirt'));
    holder.add(shell);
    const dropMat = glazeMaterial('drop');
    const dropGeo = new THREE.SphereGeometry(1, 12, 8);
    for (const d of skirt.droplets) {
      const m = new THREE.Mesh(dropGeo, dropMat);
      m.position.set(d.pos[0], d.pos[1], d.pos[2]);
      m.scale.set(d.size[0], d.size[1], d.size[2]);
      holder.add(m);
    }
    group.add(holder);
    set.parts.skirt = holder;
    set.skirt = skirt;
    applySkin(shell.material, loadout.skirt);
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
