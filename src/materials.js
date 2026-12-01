// Материалы по тирам.
//
// Один и тот же монстр водится в нескольких биомах, но трофей с него — разного тира:
// икра из Изумрудных лугов (тир I) не годится вместо икры из Студёных пустошей (тир II).
// Поэтому в сохранении материалы лежат под ключом «id#тир», а не просто по id.

import { BIOMES, BIOME_IDS } from './biomes.js';
import { MATERIALS } from './monsters.js';

export const TIER_MAX = BIOME_IDS.length;
export const TIER_NUMERALS = ['I', 'II', 'III', 'IV', 'V'];

export function clampTier(tier) {
  const t = Math.floor(Number(tier)) || 1;
  return Math.min(TIER_MAX, Math.max(1, t));
}

// Тир биома — его место в списке: луга = I, пустоши = II, разломы = III, топи = IV
export function biomeTier(biome) {
  const i = BIOME_IDS.indexOf(biome);
  return i < 0 ? 1 : i + 1;
}

export function tierBiome(tier) {
  return BIOME_IDS[clampTier(tier) - 1];
}

export function tierTitle(tier) {
  return (BIOMES[tierBiome(tier)] || {}).title || '';
}

export function tierNumeral(tier) {
  return TIER_NUMERALS[clampTier(tier) - 1] || String(clampTier(tier));
}

export function matKey(id, tier = 1) {
  return `${id}#${clampTier(tier)}`;
}

export function parseMatKey(key) {
  const raw = String(key == null ? '' : key);
  const cut = raw.lastIndexOf('#');
  if (cut < 0) return { id: raw, tier: 1 };          // старый формат — считаем первым тиром
  return { id: raw.slice(0, cut), tier: clampTier(raw.slice(cut + 1)) };
}

export function matTitle(key) {
  const { id, tier } = parseMatKey(key);
  const m = MATERIALS[id];
  return `${m ? m.title : id} ${tierNumeral(tier)}`;
}

export function matIcon(key) {
  const { id } = parseMatKey(key);
  return (MATERIALS[id] || {}).icon || '◆';
}

export function matCount(materials, id, tier = 1) {
  if (!materials) return 0;
  return materials[matKey(id, tier)] || 0;
}

// Склад, разложенный по тирам: [{ tier, title, numeral, rows: [{ key, title, icon, n }] }]
export function ownedByTier(materials) {
  // старые ключи без тира сливаются с «id#1», чтобы на складе не было двух одинаковых строк
  const merged = migrateMaterials(materials);
  const buckets = new Map();
  for (const [key, n] of Object.entries(merged)) {
    if (!n || n <= 0) continue;
    const { id, tier } = parseMatKey(key);
    if (!buckets.has(tier)) buckets.set(tier, []);
    buckets.get(tier).push({ key, id, title: matTitle(key), icon: matIcon(key), n });
  }
  return [...buckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([tier, rows]) => ({
      tier,
      numeral: tierNumeral(tier),
      title: tierTitle(tier),
      rows: rows.sort((a, b) => b.n - a.n),
    }));
}

// Старые сохранения: ключи без тира — это первый тир
export function migrateMaterials(materials) {
  const out = {};
  for (const [key, n] of Object.entries(materials || {})) {
    const count = Math.max(0, Math.floor(Number(n)) || 0);
    if (!count) continue;
    const { id, tier } = parseMatKey(key);
    const k = matKey(id, tier);
    out[k] = (out[k] || 0) + count;
  }
  return out;
}
