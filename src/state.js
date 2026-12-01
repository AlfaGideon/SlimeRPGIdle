// Прогресс игры: персонаж, уровни, золото, улучшения, сохранение и офлайн-доход.

import { BIOMES, BIOME_IDS, MONSTER_SLOTS } from './biomes.js';
import { SLOTS, SLOT_IDS, SLOT_MAX, slotCost, slotStats, getSlot, slotItems, getItem } from './equipment.js';
import { migrateMaterials } from './materials.js';

export const SAVE_KEY = 'slime3d-idle-save-v1';
export const MAX_OFFLINE_SEC = 4 * 3600; // офлайн-доход считается максимум за 4 часа

// Классы слизня: задают стартовый облик и множители характеристик
export const CLASSES = {
  guard: { title: 'Страж', desc: 'Тяжёлое желе. +30% HP, −10% урона.', color: 'blue', hp: 1.3, dmg: 0.9, speed: 0.95, crit: 0 },
  hunter: { title: 'Охотник', desc: 'Проворный. +20% скорости, +6% крита.', color: 'amber', hp: 1, dmg: 1, speed: 1.2, crit: 0.06 },
  mage: { title: 'Чародей', desc: 'Хрупкий, но сильный. +20% урона, −10% HP.', color: 'violet', hp: 0.9, dmg: 1.2, speed: 1, crit: 0 },
};

// Оружие: задаёт стиль атаки, темп и дальность
export const WEAPONS = {
  sword: { title: 'Меч', desc: 'Ближний бой, быстрые удары.', interval: 0.9, range: 3.4, mult: 1.0, style: 'melee' },
  spear: { title: 'Копьё', desc: 'Колет всех врагов на линии перед собой.', interval: 1.1, range: 4.5, mult: 0.9, style: 'pierce' },
  bow: { title: 'Лук', desc: 'Стрелы с дальней дистанции.', interval: 1.2, range: 10, mult: 0.8, style: 'arrow' },
  staff: { title: 'Посох', desc: 'Магический взрыв по области.', interval: 1.4, range: 8, mult: 1.15, style: 'aoe' },
};

// Глаза слизня: выбираются на создании, видны на подиуме и в игре
export const EYES = {
  forest: { title: 'Лесные', desc: 'Тёплый зелёный взгляд.' },
  amber: { title: 'Янтарные', desc: 'Золотистая радужка с тёплым отблеском.' },
  amethyst: { title: 'Аметистовые', desc: 'Глубокий фиолетовый, загадочный.' },
};

// Категории улучшений для интерфейса
export const UPGRADE_GROUPS = {
  attack: 'Атака',
  defense: 'Защита',
  mobility: 'Движение',
  economy: 'Добыча',
};

export const UPGRADES = [
  { id: 'dmg', group: 'attack', icon: '⚔', title: 'Острая сталь', desc: '+4 урона за уровень', base: 20, growth: 1.5 },
  { id: 'rate', group: 'attack', icon: '➶', title: 'Бодрость', desc: 'Атака быстрее на 8%', base: 35, growth: 1.55 },
  { id: 'crit', group: 'attack', icon: '✶', title: 'Меткий глаз', desc: '+3% шанс крит. удара', base: 50, growth: 1.6 },
  { id: 'critDmg', group: 'attack', icon: '✹', title: 'Смертельный удар', desc: '+25% к урону крита', base: 70, growth: 1.6 },
  { id: 'range', group: 'attack', icon: '↦', title: 'Длинный язык', desc: '+0.4 к дальности атаки', base: 60, growth: 1.55 },
  { id: 'hp', group: 'defense', icon: '♥', title: 'Желе-броня', desc: '+25 к максимуму HP', base: 25, growth: 1.5 },
  { id: 'regen', group: 'defense', icon: '✚', title: 'Целебная слизь', desc: '+0.5% HP в секунду', base: 45, growth: 1.5 },
  { id: 'armor', group: 'defense', icon: '⛨', title: 'Костяной панцирь', desc: '−4% получаемого урона', base: 80, growth: 1.6 },
  { id: 'speed', group: 'mobility', icon: '»', title: 'Быстрые ножки', desc: '+0.6 к скорости движения', base: 30, growth: 1.45 },
  { id: 'dash', group: 'mobility', icon: '⚡', title: 'Порыв ветра', desc: 'Рывок перезаряжается на 0.4 с быстрее', base: 90, growth: 1.6 },
  { id: 'gold', group: 'economy', icon: '⚜', title: 'Жадный слизень', desc: '+20% золота с монет', base: 60, growth: 1.6 },
  { id: 'magnet', group: 'economy', icon: '◎', title: 'Притяжение', desc: 'Монеты летят с дальше на 1.5', base: 40, growth: 1.5 },
  { id: 'pack', group: 'economy', icon: '☍', title: 'Липкие лапы', desc: '+1 вид монстров в бой', base: 120, growth: 2, max: 1 },
];

export function upgradeCost(u, level) {
  return Math.floor(u.base * Math.pow(u.growth, level));
}

export function xpNeeded(level) {
  return Math.floor(30 * Math.pow(level, 1.4));
}

export function newState(character = null) {
  return {
    character: character || { cls: 'guard', weapon: 'sword', eyes: 'forest' },
    gold: 0,
    xp: 0,
    level: 1,
    kills: 0,
    totalDamage: 0,
    playTime: 0,
    levels: { dmg: 0, rate: 0, speed: 0, hp: 0, regen: 0, crit: 0, critDmg: 0, range: 0, armor: 0, dash: 0, magnet: 0, gold: 0, pack: 0 },
    lastSeen: Date.now(),
    // биомы: где охотится слизень и каких монстров берёт в бой
    biome: BIOME_IDS[0],
    monsters: BIOMES[BIOME_IDS[0]].monsters.slice(0, MONSTER_SLOTS),
    // уровень монстров растёт от темпа убийств и усиливает врагов
    monsterLevel: 1,
    monsterXp: 0,
    bestRate: 0,      // лучший темп убийств, монстров в минуту
    materials: {},    // id материала -> сколько выпало
    diary: {},        // открытые строки дневника: id -> сколько раз попадалась
    slots: { cap: 0, eyes: 0, core: 0, hand: 0, skirt: 0 }, // уровни ячеек снаряжения
    equipped: { cap: null, eyes: null, core: null, hand: null, skirt: null }, // что надето
  };
}

// ---------- монстры: слоты, усиление, опыт ----------
// Сколько видов монстров можно тащить в бой (4 — с «Липкими лапами»)
export function monsterSlots(state) {
  return Math.min(4, MONSTER_SLOTS + (state.levels && state.levels.pack ? 1 : 0));
}

// Враги крепнут от уровня монстров; в обмен на это падает темп убийств
export const monsterHpScale = (lvl) => 1 + (Math.max(1, lvl) - 1) * 0.18;
export const monsterDmgScale = (lvl) => 1 + (Math.max(1, lvl) - 1) * 0.09;

// Сколько «убийств» нужно на следующий уровень монстров
export function monsterXpNeeded(lvl) {
  return Math.floor(10 * Math.pow(Math.max(1, lvl), 1.55));
}

// Все боевые характеристики считаются из уровней, класса и оружия.
export function derive(s) {
  const L = s.levels;
  const cls = CLASSES[s.character.cls] || CLASSES.guard;
  const wpn = WEAPONS[s.character.weapon] || WEAPONS.sword;
  const eq = slotStats(s.slots); // снаряжение: ячейки на фигуре слизня
  return {
    dmg: (10 + L.dmg * 4 + (s.level - 1) * 2 + eq.dmg) * cls.dmg * wpn.mult,
    attackInterval: Math.max(0.25, wpn.interval * Math.pow(0.92, L.rate)),
    range: wpn.range + L.range * 0.4,
    style: wpn.style,
    critMult: 2 + L.critDmg * 0.25,
    dashCooldown: Math.max(1.5, 4 - L.dash * 0.4),
    armor: Math.min(0.6, L.armor * 0.04 + eq.armor),
    magnet: 7 + L.magnet * 1.5,
    speed: (6 + L.speed * 0.6 + eq.speed) * cls.speed,
    hpMax: (100 + L.hp * 25 + (s.level - 1) * 10 + eq.hpMax) * cls.hp,
    regen: 0.015 + L.regen * 0.005,
    crit: 0.1 + cls.crit + L.crit * 0.03 + eq.crit,
    goldMult: 1 + L.gold * 0.2,
  };
}

// Прокачка ячейки снаряжения: платим золотом и материалами по тиру
export function buySlot(state, id) {
  const slot = getSlot(id);
  if (!slot) return false;
  if ((state.level || 1) < slot.unlock) return false;
  state.slots = state.slots || {};
  const level = state.slots[id] || 0;
  if (level >= SLOT_MAX) return false;
  const cost = slotCost(slot, level);
  if (state.gold < cost.gold) return false;
  state.materials = state.materials || {};
  for (const r of cost.mats) if ((state.materials[r.key || r.id] || 0) < r.need) return false;
  state.gold -= cost.gold;
  for (const r of cost.mats) state.materials[r.key || r.id] -= r.need;
  state.slots[id] = level + 1;
  // первый уровень — предмет появился: сразу надеваем, чтобы его было видно на слизне
  if (level === 0) {
    state.equipped = state.equipped || {};
    const first = slotItems(slot)[0];
    if (first) state.equipped[id] = first.id;
  }
  return true;
}

// Надеть предмет из инвентаря (null — снять). Надеть можно только то, что уже выковано.
export function equipItem(state, slotId, itemId) {
  const slot = getSlot(slotId);
  if (!slot) return false;
  const level = (state.slots && state.slots[slotId]) || 0;
  if (level < 1) return false;
  state.equipped = state.equipped || {};
  if (itemId == null) {
    state.equipped[slotId] = null;
    return true;
  }
  if (!getItem(slotId, itemId)) return false;
  state.equipped[slotId] = itemId;
  return true;
}

export function buy(state, id) {
  const u = UPGRADES.find((x) => x.id === id);
  if (!u) return false;
  const level = state.levels[id] || 0;
  if (u.max && level >= u.max) return false; // у некоторых улучшений есть потолок
  const cost = upgradeCost(u, level);
  if (state.gold < cost) return false;
  state.gold -= cost;
  state.levels[id] = level + 1;
  return true;
}

export function loadState() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    const base = newState();
    const st = {
      ...base,
      ...data,
      character: data.character || base.character,
      levels: { ...base.levels, ...(data.levels || {}) },
    };
    // сохранение могло быть сделано до появления биомов или в удалённом биоме
    if (!BIOMES[st.biome]) st.biome = BIOME_IDS[0];
    const allowed = BIOMES[st.biome].monsters;
    st.monsters = (Array.isArray(st.monsters) ? st.monsters : []).filter((m) => allowed.includes(m));
    if (!st.monsters.length) st.monsters = allowed.slice(0, MONSTER_SLOTS);
    // материалы разложены по тирам: старые ключи без тира переезжают в первый
    st.materials = migrateMaterials(st.materials && typeof st.materials === 'object' ? st.materials : {});
    st.monsterLevel = Math.max(1, Math.floor(st.monsterLevel) || 1);
    st.monsterXp = Math.max(0, Number(st.monsterXp) || 0);
    st.bestRate = Math.max(0, Number(st.bestRate) || 0);
    st.diary = st.diary && typeof st.diary === 'object' ? st.diary : {};
    st.slots = st.slots && typeof st.slots === 'object' ? st.slots : {};
    for (const id of SLOT_IDS) st.slots[id] = Math.max(0, Math.min(SLOT_MAX, Math.floor(st.slots[id]) || 0));
    // надетое: старые сейвы знали только уровни, поэтому выкованное надеваем по умолчанию
    const eq = st.equipped && typeof st.equipped === 'object' ? st.equipped : {};
    st.equipped = {};
    for (const id of SLOT_IDS) {
      const first = slotItems(getSlot(id))[0];
      const wanted = eq[id];
      if (st.slots[id] < 1 || !first) st.equipped[id] = null;
      else st.equipped[id] = wanted && getItem(id, wanted) ? wanted : first.id;
    }
    return st;
  } catch {
    return null;
  }
}

export function saveState(state) {
  state.lastSeen = Date.now();
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    /* хранилище недоступно — играем без сохранения */
  }
}

// Офлайн-доход: слизень охотится и без вас, но медленнее, чем в активной игре.
export function offlineGold(state, seconds) {
  const sec = Math.min(seconds, MAX_OFFLINE_SEC);
  const rate = 0.1 * derive(state).goldMult * (1 + (state.level - 1) * 0.05);
  return Math.floor(sec * rate);
}

// ---------- настройки (хранятся отдельно от прогресса) ----------

export const SETTINGS_KEY = 'slime3d-idle-settings-v1';

export function defaultSettings() {
  const weak = typeof navigator !== 'undefined' && navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4;
  // body: 'model' — тело из public/models/blue_slime.glb, 'jelly' — процедурное желе
  // music — какой из треков играет (public/music), musicVolume 0..1, musicOn — включена ли музыка
  return {
    quality: weak ? 'low' : 'high',
    shake: true,
    damageNumbers: true,
    body: 'model',
    musicOn: true,
    music: 'dawn',
    musicVolume: 0.5,
  };
}

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return { ...defaultSettings(), ...(raw ? JSON.parse(raw) : {}) };
  } catch {
    return defaultSettings();
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* без хранилища настройки работают до перезагрузки */
  }
}
