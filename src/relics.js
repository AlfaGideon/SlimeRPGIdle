// Реликвии: пять ячеек-осколков, которые летают вокруг слизня.
//
// Это не одежда на теле, а отдельные кристаллы: их не надо подгонять под форму купола,
// поэтому они одинаково хорошо смотрятся и в бою, и на подиуме инвентаря.
// Каждая реликвия — свой цвет и своя форма, чтобы отличать их краем глаза.

import * as THREE from 'three';

export const RELIC_LOOK = {
  amulet: { color: 0x9fe8ff, emissive: 0x2f8fb0, shape: 'octa', size: 0.17, angle: -0.55, height: 1.15 },
  ring: { color: 0xffd97a, emissive: 0x8a5a10, shape: 'torus', size: 0.15, angle: 0.6, height: 1.05 },
  talisman: { color: 0xff9ad2, emissive: 0x8a2b63, shape: 'tetra', size: 0.16, angle: 1.75, height: 0.85 },
  totem: { color: 0x9ee07a, emissive: 0x2f6d24, shape: 'box', size: 0.15, angle: 2.9, height: 0.95 },
  shard: { color: 0x8fb2ff, emissive: 0x2b3f8a, shape: 'icosa', size: 0.14, angle: 4.0, height: 0.7 },
};

const geos = {};
function geoFor(shape) {
  if (geos[shape]) return geos[shape];
  if (shape === 'octa') geos[shape] = new THREE.OctahedronGeometry(1, 0);
  else if (shape === 'tetra') geos[shape] = new THREE.TetrahedronGeometry(1, 0);
  else if (shape === 'icosa') geos[shape] = new THREE.IcosahedronGeometry(1, 0);
  else if (shape === 'box') geos[shape] = new THREE.BoxGeometry(1, 1.35, 1);
  else geos[shape] = new THREE.TorusGeometry(0.75, 0.28, 10, 20);
  return geos[shape];
}

const mats = {};
function matFor(id, look) {
  if (mats[id]) return mats[id];
  mats[id] = new THREE.MeshStandardMaterial({
    color: look.color,
    emissive: look.emissive,
    emissiveIntensity: 0.75,
    metalness: 0.45,
    roughness: 0.25,
    flatShading: true,
  });
  return mats[id];
}

// Собрать осколки вокруг слизня. ids — список id ячеек (amulet, ring, ...), порядок любой.
export function setSlimeRelics(sl, ids = []) {
  if (!sl || !sl.root) return null;
  const want = ids.filter((id) => RELIC_LOOK[id]);
  if (!want.length) {
    // ни одной открытой ячейки — осколков нет вовсе
    disposeSlimeRelics(sl);
    return null;
  }
  if (sl.relics && sl.relics.key === want.join('|')) return sl.relics;
  disposeSlimeRelics(sl);
  const group = new THREE.Group();
  group.name = 'slimeRelics';
  const list = [];
  for (const id of want) {
    const look = RELIC_LOOK[id];
    const mesh = new THREE.Mesh(geoFor(look.shape), matFor(id, look));
    mesh.scale.setScalar(look.size);
    const r = 1.45;
    mesh.position.set(Math.cos(look.angle) * r, look.height, Math.sin(look.angle) * r);
    group.add(mesh);
    list.push({ id, mesh, base: look.height, phase: look.angle });
  }
  sl.root.add(group);
  sl.relics = { key: want.join('|'), group, list, t: 0 };
  return sl.relics;
}

export function updateSlimeRelics(sl, dt) {
  const rel = sl && sl.relics;
  if (!rel) return;
  rel.t += dt;
  for (const r of rel.list) {
    r.mesh.rotation.y += dt * (0.8 + r.phase * 0.05);
    r.mesh.rotation.x += dt * 0.35;
    r.mesh.position.y = r.base + Math.sin(rel.t * 1.6 + r.phase) * 0.08;
  }
}

export function disposeSlimeRelics(sl) {
  if (!sl || !sl.relics) return;
  if (sl.relics.group.parent) sl.relics.group.parent.remove(sl.relics.group);
  sl.relics = null;
}

// Какие реликвии висят на слизне: ячейка выкована И предмет надет.
// Сняли реликвию — осколка тоже нет, иначе на слизне остаётся «пустой» камень.
export function activeRelicIds(state) {
  if (!state || !state.slots) return [];
  return Object.keys(RELIC_LOOK).filter((id) => (state.slots[id] || 0) >= 1
    && !!(state.equipped && state.equipped[id]));
}
