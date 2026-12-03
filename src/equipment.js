// Ячейки снаряжения на фигуре слизня.
//
// Прокачивается не предмет, а ЯЧЕЙКА: предмет в ней становится сильнее вместе с её уровнем.
// На каждый уровень нужно золото и материалы, причём набор материалов меняется по тиру:
// тир 1 — материалы Изумрудных лугов, тир 2 — Студёных пустошей, тир 3 — Огненных разломов,
// тир 4 — Гнилых топей. Пять уровней ячейки = один тир, с каждым уровнем материалов нужно больше.

import { BIOMES, BIOME_IDS } from './biomes.js';
import { MONSTERS } from './monsters.js';
import { matKey, tierNumeral } from './materials.js';
import { itemAffixes, affixMods, instanceRarity } from './affixes.js';
import { RARITY_INDEX } from './rarity.js';
import { SKINS, SET_IDS, DEFAULT_SKIN, SET_PIECES, setTiers, skinTitle } from './skins.js';

export const TIER_STEP = 5;   // уровней ячейки на тир
export const SLOT_MAX = 20;   // 4 тира по 5 уровней

export const SLOTS = [
  {
    id: 'cap', title: 'Шапка', stat: 'Броня', icon: '⛨',
    item: 'Шоколадная глазурь', art: 'items/cap.png', itemDesc: 'Густая глазурь стекает по своду и застывает коркой', rarity: 'green',
    perLevel: '+2.5% брони, +0.4% блока', x: 50, y: 14, unlock: 1,
    goldBase: 30, growth: 1.5,
  },
  {
    id: 'eyes', title: 'Взгляд', stat: 'Крит', icon: '✶',
    item: 'Трюфельные глазки', art: 'items/eyes.png', itemDesc: 'Два трюфеля в карамельной оправе: видят удар раньше удара', rarity: 'blue',
    perLevel: '+1.5% шанс крита', x: 50, y: 39, unlock: 2,
    goldBase: 45, growth: 1.55,
  },
  {
    id: 'core', title: 'Ядро', stat: 'Здоровье', icon: '♥',
    item: 'Пралине-ядро', art: 'items/core.png', itemDesc: 'Плотная начинка из пралине: держит форму и не вытекает', rarity: 'yellow',
    perLevel: '+18 HP', x: 21, y: 55, unlock: 4,
    goldBase: 40, growth: 1.5,
  },
  {
    id: 'hand', title: 'Хватка', stat: 'Урон', icon: '⚔',
    item: 'Какао-хватка', art: 'items/hand.png', itemDesc: 'Молочный шоколад с какао-крошкой: липнет к добыче', rarity: 'red',
    perLevel: '+4.5 урона', x: 79, y: 55, unlock: 6,
    goldBase: 55, growth: 1.55,
  },
  {
    id: 'skirt', title: 'Пояс', stat: 'Скорость', icon: '»',
    item: 'Шоколадный пояс', art: 'items/skirt.png', itemDesc: 'Глазурь стекает по бокам выше щупалец и застывает на бегу', rarity: 'green',
    perLevel: '+0.25 скорости, +0.4% уклонения', x: 50, y: 84, unlock: 8,
    goldBase: 50, growth: 1.45,
  },
];

// Реликвии: пять ячеек-осколков, которые висят вокруг слизня. Они не «надеваются на тело»,
// а летают рядом, поэтому у них нет общей формы с шлемом и поясом — только свой кристалл.
SLOTS.push(
  {
    id: 'amulet', title: 'Амулет', stat: 'Здоровье', icon: '◈', relic: true,
    item: 'Амулет слизи', art: 'items/amulet.png', itemDesc: 'Капля застывшего желе на жиле: держит тело в форме', rarity: 'grey',
    perLevel: '+12 HP', x: 8, y: 18, unlock: 5,
    goldBase: 60, growth: 1.5,
  },
  {
    id: 'ring', title: 'Кольцо', stat: 'Крит', icon: '◉', relic: true,
    item: 'Кольцо капли', art: 'items/ring.png', itemDesc: 'Тонкий ободок из застывшей глазури: подсказывает момент удара', rarity: 'yellow',
    perLevel: '+0.8% шанс крита', x: 92, y: 18, unlock: 9,
    goldBase: 75, growth: 1.55,
  },
  {
    id: 'talisman', title: 'Талисман', stat: 'Урон', icon: '✦', relic: true,
    item: 'Талисман охоты', art: 'items/talisman.png', itemDesc: 'Зуб первого монстра, оправленный в карамель', rarity: 'pink',
    perLevel: '+3 урона', x: 4, y: 50, unlock: 13,
    goldBase: 90, growth: 1.55,
  },
  {
    id: 'totem', title: 'Тотем', stat: 'Броня', icon: '⛨', relic: true,
    item: 'Тотем болот', art: 'items/totem.png', itemDesc: 'Спрессованный торф с прожилками слизи: гасит удар', rarity: 'green',
    perLevel: '+2% брони', x: 96, y: 50, unlock: 17,
    goldBase: 105, growth: 1.5,
  },
  {
    id: 'shard', title: 'Осколок', stat: 'Скорость', icon: '❖', relic: true,
    item: 'Осколок разлома', art: 'items/shard.png', itemDesc: 'Кусок остывшей породы, который всё ещё дрожит', rarity: 'blue',
    perLevel: '+0.18 скорости', x: 50, y: 92, unlock: 21,
    goldBase: 120, growth: 1.5,
  },
);

export const SLOT_IDS = SLOTS.map((s) => s.id);
export const RELIC_SLOTS = SLOTS.filter((s) => s.relic).map((s) => s.id);
export const getSlot = (id) => SLOTS.find((s) => s.id === id) || null;

// Очки снаряжения (GS): один номер прогресса вместо десятка цифр.
// Считаются уровни ячеек (по 10 за уровень) и класс надетых вещей (0–5 класс → +0–25).
// Полоса — чтобы игрок видел, за что именно выросло число.
export function gearScore(state) {
  let slots = 0;
  let items = 0;
  for (const slot of SLOTS) {
    const level = Math.max(0, (state && state.slots && state.slots[slot.id]) || 0);
    slots += level * 10;
    if (level < 1) continue;
    const inst = equippedInstance(state, slot.id);
    if (!inst) continue;
    items += (RARITY_INDEX[instanceRarity(inst.seed).id] || 0) * 5;
  }
  return { value: slots + items, slots, items };
}

// Тир ячейки: 0–4 уровни — тир 1, 5–9 — тир 2 и так далее, дальше четвёртого не растёт
export function slotTier(level) {
  return Math.min(BIOME_IDS.length, 1 + Math.floor(Math.max(0, level) / TIER_STEP));
}

// Материалы, которые падают в биоме (по видам монстров этого биома)
export function biomeMaterials(biome) {
  const b = typeof biome === 'string' ? BIOMES[biome] : biome;
  const out = [];
  if (!b || !b.monsters) return out;
  for (const kind of b.monsters) {
    const m = MONSTERS[kind];
    if (m && m.mat && !out.includes(m.mat)) out.push(m.mat);
  }
  return out;
}

// Материалы тира: по три штуки из пула своего биома, со сдвигом на тир — чтобы
// у пустошей, разломов и топей наборы не сливались с луговыми.
export function tierMaterials(tier) {
  const t = Math.min(BIOME_IDS.length, Math.max(1, tier));
  const pool = biomeMaterials(BIOME_IDS[t - 1]);
  if (pool.length <= 3) return pool;
  const off = (t - 1) * 2;
  return [0, 1, 2].map((i) => pool[(off + i) % pool.length]);
}

// Что нужно, чтобы поднять ячейку с уровня level до level+1.
// Набор материалов зависит от слота и уровня, поэтому «разнообразие» меняется каждый уровень,
// а тир задаёт биом: с 5 уровня ячейки нужны материалы пустошей, с 10 — разломов.
export function slotCost(slot, level) {
  const tier = slotTier(level);
  const biome = BIOMES[BIOME_IDS[tier - 1]];
  const mats = tierMaterials(tier);
  const need = 2 + level;                     // с каждым уровнем материалов нужно больше
  const index = SLOTS.indexOf(slot);
  const a = mats[(index + level) % mats.length];
  const b = mats[(index + level + 2) % mats.length];
  const gold = Math.round(slot.goldBase * Math.pow(slot.growth, level));
  // материалы тира: тот же трофей из другого биома не подойдёт — ключ «id#тир»
  const recipe = [{ id: a, tier, key: matKey(a, tier), need }];
  if (b !== a) recipe.push({ id: b, tier, key: matKey(b, tier), need: Math.max(1, Math.round(need * 0.6)) });
  return { gold, tier, tierNumeral: tierNumeral(tier), biome: biome.id, mats: recipe };
}

// Прибавка к характеристикам от ячейки
export function slotBonus(id, level) {
  const lvl = Math.max(0, level || 0);
  switch (id) {
    case 'cap': return { armor: lvl * 0.025, block: lvl * 0.004 };
    case 'eyes': return { crit: lvl * 0.015 };
    case 'core': return { hpMax: lvl * 18 };
    case 'hand': return { dmg: lvl * 4.5 };
    case 'skirt': return { speed: lvl * 0.25, dodge: lvl * 0.004 };
    case 'amulet': return { hpMax: lvl * 12 };
    case 'ring': return { crit: lvl * 0.008 };
    case 'talisman': return { dmg: lvl * 3 };
    case 'totem': return { armor: lvl * 0.02 };
    case 'shard': return { speed: lvl * 0.18 };
    default: return {};
  }
}

// Суммарные прибавки со всех ячеек
export function slotStats(slots) {
  const out = { armor: 0, crit: 0, hpMax: 0, dmg: 0, speed: 0, dodge: 0, block: 0 };
  for (const slot of SLOTS) {
    const b = slotBonus(slot.id, (slots && slots[slot.id]) || 0);
    for (const [k, v] of Object.entries(b)) out[k] = (out[k] || 0) + v;
  }
  return out;
}

// Аффиксы надетых предметов. Учитываются только те ячейки, где предмет вообще есть (уровень ≥ 1).
export function affixStats(state) {
  const out = { dmg: 1, hpMax: 1, speed: 1, gold: 1, critDmg: 1, armor: 0, crit: 0, dodge: 0, block: 0 };
  if (!state || !state.slots || !state.equipped) return out;
  for (const slot of SLOTS) {
    if (((state.slots[slot.id] || 0)) < 1) continue;
    const inst = equippedInstance(state, slot.id);
    if (!inst) continue;
    const item = getItem(slot.id, inst.id);
    if (!item) continue;
    const mods = affixMods(itemAffixes(slot.id, inst.id, null, inst.seed));
    out.dmg *= mods.dmg;
    out.hpMax *= mods.hpMax;
    out.speed *= mods.speed;
    out.gold *= mods.gold;
    out.critDmg *= mods.critDmg;
    out.armor += mods.armor;
    out.crit += mods.crit;
    out.dodge += mods.dodge || 0;
    out.block += mods.block || 0;
  }
  return out;
}

// ---------- Сумка ----------
// Сумка — это не отдельное хранилище, а «всё выкованное, что сейчас не надето».
// Так «снять» и «положить в сумку» — одно и то же действие, и предмет не может
// случайно оказаться в двух местах сразу или пропасть.
export const BAG_COLS = 5;
export const BAG_ROWS = 5;
export const BAG_PAGE = BAG_COLS * BAG_ROWS;   // 25 ячеек на страницу

// Страница сумки: ровно 25 мест — предметы + пустые ячейки (их рисует интерфейс).
export function bagPageItems(state, page = 0) {
  const all = bagItems(state);
  const pages = Math.max(1, Math.ceil(all.length / BAG_PAGE));
  const p = Math.min(pages - 1, Math.max(0, Math.floor(page) || 0));
  return { items: all.slice(p * BAG_PAGE, (p + 1) * BAG_PAGE), page: p, pages, total: all.length };
}

// Надет ли предмет в этой ячейке прямо сейчас (уровень ≥ 1 и выбор игрока не пустой)
export function isEquipped(state, slotId) {
  if (!state || !state.equipped) return false;
  if ((((state.slots || {})[slotId]) || 0) < 1) return false;
  return !!state.equipped[slotId];
}

// Предмет вместе с его аффиксами — для карточек интерфейса.
export function itemRoll(slotId, itemId, seed = null) {
  const item = getItem(slotId, itemId);
  if (!item) return null;
  return { item, roll: itemAffixes(slotId, item.id, seed == null ? item.rarity : null, seed) };
}

// Первый (базовый) предмет ячейки с аффиксами — короткий путь для старых мест
export function slotItemRoll(slotId) {
  const slot = getSlot(slotId);
  if (!slot) return null;
  const item = slotItems(slot)[0] || null;
  if (!item) return null;
  return itemRoll(slotId, item.id);
}

// Хватает ли золота и материалов на следующий уровень
export function canAfford(state, slot) {
  const level = (state.slots && state.slots[slot.id]) || 0;
  if (level >= SLOT_MAX) return false;
  const cost = slotCost(slot, level);
  if (state.gold < cost.gold) return false;
  const mats = state.materials || {};
  return cost.mats.every((r) => (mats[r.key] || 0) >= r.need);
}

// Картинка предмета: лежит в public/items, путь относительный — игра работает и в подпапке
export function itemArt(slot) {
  return slot && slot.art ? `./${slot.art}` : '';
}

// Скин для ядра-шара: та же картинка, но без прозрачных углов (scripts/make_item_skins.py),
// иначе на сфере получились бы чёрные дыры от пустого фона.
export function itemSkin(slot) {
  if (!slot || !slot.art) return '';
  return `./${slot.art.replace(/\.png$/, '-skin.png')}`;
}

// ---------- Наборы на предметах ----------
// У каждой ячейки по предмету на каждый нарисованный набор: шоколадная шапка, неоновая шапка
// и так далее. Базовый набор сохраняет старые id и картинки (cap, items/cap.png), поэтому
// сейвы прошлых версий читаются как есть, а варианты живут рядом: cap-neon, items/cap-neon.png.
const ITEM_CACHE = new Map();

// Картинки, которые ещё не нарисованы (генерация идёт партиями по десять).
// Пока своего PNG нет, предмет показывает значок ячейки — так же, как раньше реликвии,
// только вместо битой картинки. Как только арт нарисован, id убирается отсюда.
// Сейчас очередь пуста: осколок мёда дорисован, и все 40 предметов с картинками.
export const ART_PENDING = new Set();

export function slotItems(slot) {
  if (!slot) return [];
  if (Array.isArray(slot.items) && slot.items.length) return slot.items;
  if (ITEM_CACHE.has(slot.id)) return ITEM_CACHE.get(slot.id);
  const list = SET_IDS.map((set) => {
    const base = set === DEFAULT_SKIN;
    const id = base ? slot.id : `${slot.id}-${set}`;
    const art = slot.art && !ART_PENDING.has(id)
      ? (base ? slot.art : slot.art.replace(/\.png$/, `-${set}.png`))
      : '';
    return {
      id,
      set,
      title: slot.item,
      desc: slot.itemDesc,
      art,
      icon: slot.icon,
      // у базового предмета класс задан руками, у вариантов считается из id — так у
      // одного и того же слота разные наборы выпадают разными классами редкости
      rarity: base ? slot.rarity : null,
    };
  });
  ITEM_CACHE.set(slot.id, list);
  return list;
}

// Все предметы игры — для дропа, сумки и проверок
export function allItems() {
  const out = [];
  for (const slot of SLOTS) for (const item of slotItems(slot)) out.push({ slot, item });
  return out;
}

export function itemById(itemId) {
  if (typeof itemId !== 'string') return null;
  for (const slot of SLOTS) {
    const item = slotItems(slot).find((it) => it.id === itemId);
    if (item) return item;
  }
  return null;
}

// Ячейка, к которой относится предмет
export function slotOfItem(itemId) {
  for (const slot of SLOTS) if (slotItems(slot).some((it) => it.id === itemId)) return slot;
  return null;
}

// Набор предмета и его подпись
export const itemSet = (item) => (item && SKINS[item.set] ? item.set : DEFAULT_SKIN);
export const itemSetTitle = (item) => skinTitle(itemSet(item));

// ---------- экземпляры предметов ----------
// В коллекции лежат не строки, а конкретные вещи: { uid, id, seed }. uid различает две
// одинаковые на вид вещи с разными аффиксами, seed из них и выводит.
// Старые сейвы (массив строк) читаются как экземпляры с детерминированным seed.
export function ownedInstances(state) {
  const list = state && Array.isArray(state.owned) ? state.owned : [];
  const out = [];
  for (const entry of list) {
    if (typeof entry === 'string') {
      if (itemById(entry)) out.push({ uid: `${entry}#0`, id: entry, seed: null });
      continue;
    }
    if (entry && typeof entry === 'object' && itemById(entry.id)) {
      out.push({
        uid: String(entry.uid || `${entry.id}#0`),
        id: String(entry.id),
        seed: entry.seed == null ? null : (Number(entry.seed) >>> 0),
      });
    }
  }
  return out;
}

export function instanceByUid(state, uid) {
  return ownedInstances(state).find((e) => e.uid === uid) || null;
}

// Надетый экземпляр: в сейве лежит uid, но старый сейв мог сохранить id — понимаем оба
export function equippedInstance(state, slotId) {
  if (!state || !state.equipped) return null;
  const ref = state.equipped[slotId];
  if (!ref) return null;
  const list = ownedInstances(state);
  const hit = list.find((e) => e.uid === ref) || list.find((e) => e.id === ref);
  if (hit) return hit;
  // сейв мог хранить просто id, не заводя экземпляр: считаем такую вещь старой
  // с детерминированными аффиксами (seed = null)
  const direct = getItem(slotId, ref);
  return direct ? { uid: ref, id: ref, seed: null } : null;
}

// Владеет ли игрок предметом: выковал ячейку или подобрал с монстра
export function isOwned(state, itemId) {
  return ownedInstances(state).some((e) => e.id === itemId);
}

// Экземпляры конкретного предмета (в сумке и на слизне)
export function instancesOf(state, itemId) {
  return ownedInstances(state).filter((e) => e.id === itemId);
}

// Все выпавшие, но не надетые вещи — каждая со своим экземпляром
export function bagItems(state) {
  const out = [];
  if (!state) return [];
  const worn = new Set(SLOT_IDS
    .map((id) => (equippedInstance(state, id) || {}).uid)
    .filter(Boolean));
  for (const inst of ownedInstances(state)) {
    if (worn.has(inst.uid)) continue;                        // эта вещь на слизне
    const slot = slotOfItem(inst.id);
    const item = inst.id ? getItem(slot ? slot.id : '', inst.id) : null;
    if (!slot || !item) continue;
    out.push({ slotId: slot.id, slot, item, inst });
  }
  return out;
}

// Предметы, которых у игрока ещё нет, — из них выбирается добыча
export function missingItems(state, { forgedOnly = true } = {}) {
  const out = [];
  for (const slot of SLOTS) {
    if (forgedOnly && ((((state && state.slots) || {})[slot.id]) || 0) < 1) continue;
    for (const item of slotItems(slot)) if (!isOwned(state, item.id)) out.push({ slot, item });
  }
  return out;
}

// ---------- Бонус набора ----------
// Считаем, сколько вещей каждого набора надето (из десяти возможных), и складываем
// ступени: 3 / 5 / 8 / 10 частей дают всё больший бонус.
export function setPieces(state) {
  const out = {};
  if (!state) return out;
  for (const slot of SLOTS) {
    const item = equippedItem(state, slot.id);
    if (!item) continue;
    const set = itemSet(item);
    out[set] = (out[set] || 0) + 1;
  }
  return out;
}

export function setProgress(state, setId) {
  const count = setPieces(state)[setId] || 0;
  const tiers = setTiers(setId);
  return {
    count,
    pieces: SET_PIECES,
    tiers,
    reached: tiers.filter((t) => count >= t.need),
    next: tiers.find((t) => count < t.need) || null,
  };
}

// Суммарные бонусы всех наборов — входят в характеристики рядом с аффиксами
export function setStats(state) {
  const out = { dmg: 1, hpMax: 1, speed: 1, gold: 1, critDmg: 1, armor: 0, crit: 0, dodge: 0, block: 0 };
  const pieces = setPieces(state);
  for (const [setId, count] of Object.entries(pieces)) {
    for (const tier of setTiers(setId)) {
      if (count < tier.need) continue;
      for (const [k, v] of Object.entries(tier.mods || {})) {
        if (k === 'armor' || k === 'crit' || k === 'dodge' || k === 'block') out[k] += v;
        else out[k] *= v;
      }
    }
  }
  return out;
}

// Какой набор «главный» — его палитру и надевает слизень. При равенстве остаётся базовый.
export function dominantSet(state) {
  const pieces = setPieces(state);
  let best = DEFAULT_SKIN;
  let bestN = pieces[DEFAULT_SKIN] || 0;
  for (const [setId, count] of Object.entries(pieces)) {
    if (count > bestN) { best = setId; bestN = count; }
  }
  return best;
}

// Строки бонуса набора для карточки: что уже работает и что даст следующая ступень
export function setLines(state, setId) {
  const p = setProgress(state, setId);
  const lines = p.reached.map((t) => ({ need: t.need, text: t.text, on: true }));
  if (p.next) lines.push({ need: p.next.need, text: p.next.text, on: false });
  return { ...p, lines };
}

export function getItem(slotId, itemId) {
  const slot = getSlot(slotId);
  if (!slot) return null;
  return slotItems(slot).find((it) => it.id === itemId) || null;
}

// Надетый предмет ячейки: нужен и уровень (предмет вообще есть), и выбор игрока.
export function equippedItem(state, slotId) {
  if (!state) return null;
  const level = (state.slots && state.slots[slotId]) || 0;
  if (level < 1) return null;
  const inst = equippedInstance(state, slotId);
  return inst ? getItem(slotId, inst.id) : null;
}

// Класс и аффиксы надетой вещи — по seed конкретного экземпляра
export function equippedRoll(state, slotId) {
  const inst = equippedInstance(state, slotId);
  if (!inst) return null;
  return itemAffixes(slotId, inst.id, null, inst.seed);
}

export function itemArtOf(item) {
  return item && item.art ? `./${item.art}` : '';
}

export function itemSkinOf(item) {
  if (!item || !item.art) return '';
  return `./${item.art.replace(/\.png$/, '-skin.png')}`;
}

// Что показывать внутри слизня: пусто — ядро в своём цвете, иначе скин надетого предмета.
export function equippedCoreArt(state) {
  const item = equippedItem(state, 'core');
  return item ? item.art : '';
}

export function equippedCoreSkin(state) {
  const item = equippedItem(state, 'core');
  return item ? itemSkinOf(item) : '';
}

// Скин надетого предмета любой ячейки: '' — предмета нет (или ячейка не выкована)
export function equippedSkinOf(state, slotId) {
  const item = equippedItem(state, slotId);
  return item ? itemSkinOf(item) : '';
}

// Что надето на слизня целиком: пути скинов по ячейкам (без «ядра» — у него свой шар).
// Именно это уходит в setSlimeSet: пустая строка — предмет снят.
export function equippedSet(state) {
  const out = {};
  for (const slot of SLOTS) {
    // ядро живёт внутри шара, реликвии — отдельными осколками вокруг слизня
    if (slot.id === 'core' || slot.relic) continue;
    out[slot.id] = equippedSkinOf(state, slot.id);
  }
  return out;
}

// Подпись прибавки: «+7.5% брони», «+54 HP» и так далее
export function slotBonusText(slot, level) {
  const lvl = Math.max(0, level || 0);
  switch (slot.id) {
    case 'cap': return `+${(lvl * 2.5).toFixed(1)}% брони, +${(lvl * 0.4).toFixed(1)}% блока`;
    case 'eyes': return `+${(lvl * 1.5).toFixed(1)}% крита`;
    case 'core': return `+${Math.round(lvl * 18)} HP`;
    case 'hand': return `+${(lvl * 4.5).toFixed(1)} урона`;
    case 'skirt': return `+${(lvl * 0.25).toFixed(2)} скорости, +${(lvl * 0.4).toFixed(1)}% уклонения`;
    default: return '';
  }
}
