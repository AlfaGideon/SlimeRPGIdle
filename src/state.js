// Прогресс игры: персонаж, уровни, золото, улучшения, сохранение и офлайн-доход.

import { BIOMES, BIOME_IDS, MONSTER_SLOTS } from './biomes.js';
import {
  SLOTS, SLOT_IDS, SLOT_MAX, slotCost, slotStats, getSlot, slotItems, getItem, affixStats,
  itemById, isOwned, setStats, allItems, missingItems, itemRoll, bagItems, slotOfItem, slotTier,
  ownedInstances, instanceByUid, equippedInstance,
} from './equipment.js';
import { migrateMaterials } from './materials.js';
import { instanceRarity } from './affixes.js';
import { RARITY_IDS } from './rarity.js';
import { SKIN_IDS, DEFAULT_SKIN } from './skins.js';

export const SAVE_KEY = 'slime3d-idle-save-v1';
export const MAX_OFFLINE_SEC = 4 * 3600; // офлайн-доход считается максимум за 4 часа

// Классы слизня: задают стартовый облик и множители характеристик
export const CLASSES = {
  guard: { title: 'Страж', desc: 'Тяжёлое желе. +30% HP, −10% урона, 8% блока.', color: 'blue', hp: 1.3, dmg: 0.9, speed: 0.95, crit: 0, block: 0.08, dodge: 0 },
  hunter: { title: 'Охотник', desc: 'Проворный. +20% скорости, +6% крита, 6% уклонения.', color: 'amber', hp: 1, dmg: 1, speed: 1.2, crit: 0.06, block: 0, dodge: 0.06 },
  mage: { title: 'Чародей', desc: 'Хрупкий, но сильный. +20% урона, −10% HP, 3% блока и уклонения.', color: 'violet', hp: 0.9, dmg: 1.2, speed: 1, crit: 0, block: 0.03, dodge: 0.03 },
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
    slots: Object.fromEntries(SLOT_IDS.map((id) => [id, 0])),      // уровни ячеек снаряжения
    equipped: Object.fromEntries(SLOT_IDS.map((id) => [id, null])), // что надето
    lastDaily: 0,     // номер дня (UTC), за который уже забрали дневную добычу
    dailyStreak: 0,   // сколько дней подряд заходили
    rarityKills: {},  // id класса редкости -> сколько монстров этого класса убито
    sinceBoss: 0,     // сколько монстров убито с прошлого босса
    bossKills: 0,     // сколько боссов повержено
    gems: 0,          // самоцветы: за них покупаются скины сета
    owned: [],        // собранные предметы: id предметов, надевать можно только свои
  };
}

// ---------- боссы: раз в столько убийств выходит сильный монстр ----------
export const BOSS_EVERY = 25;      // убийств между боссами
export const BOSS_HP = 5;          // во сколько раз больше здоровья
export const BOSS_DMG = 1.5;       // и урона
export const BOSS_XP = 6;          // опыта с босса
export const BOSS_GEMS = 3;        // самоцветов за победу
export const BOSS_MATS = 4;        // трофеев вместо одного

// Сколько ещё убить до босса (для подсказки в интерфейсе)
export function killsToBoss(state) {
  const left = BOSS_EVERY - ((state && state.sinceBoss) || 0);
  return Math.max(0, Math.min(BOSS_EVERY, left));
}

// ---------- монстры: слоты, усиление, опыт ----------
// Сколько видов монстров можно тащить в бой (4 — с «Липкими лапами»)
export function monsterSlots(state) {
  return Math.min(4, MONSTER_SLOTS + (state.levels && state.levels.pack ? 1 : 0));
}

// Все виды монстров, которые встречаются хоть в одном биоме.
export const KNOWN_MONSTERS = new Set(BIOME_IDS.flatMap((id) => BIOMES[id].monsters));

// Выбранные виды — один список на всю игру, в порядке выбора.
// В нём могут быть монстры прошлых биомов: они держат место, пока их не вытеснят.
export function selectedMonsters(state) {
  return Array.isArray(state.monsters) ? state.monsters : [];
}

// Что выбрано в конкретном биоме: охотимся только на местных, чужие ждут своей очереди.
export function chosenInBiome(state, biomeId) {
  const biome = BIOMES[biomeId || (state && state.biome)] || BIOMES[BIOME_IDS[0]];
  const local = selectedMonsters(state).filter((kind) => biome.monsters.includes(kind));
  return local;
}

// Переключение вида. Новый встаёт в конец списка, а самый старый уходит первым:
// так выбор всегда ровно N видов, без запретов «сначала снимите кого-то».
export function toggleMonster(state, kind) {
  const slots = monsterSlots(state);
  const list = selectedMonsters(state);
  if (list.includes(kind)) {
    const next = list.filter((m) => m !== kind);
    if (!next.length) return { ok: false, reason: 'last', monsters: list, dropped: [] };
    state.monsters = next;
    return { ok: true, monsters: next, dropped: [] };
  }
  const next = [...list, kind];
  const dropped = [];
  while (next.length > slots) dropped.push(next.shift());
  state.monsters = next;
  return { ok: true, monsters: next, dropped };
}

// Враги крепнут от уровня монстров; в обмен на это падает темп убийств
export const monsterHpScale = (lvl) => 1 + (Math.max(1, lvl) - 1) * 0.18;
export const monsterDmgScale = (lvl) => 1 + (Math.max(1, lvl) - 1) * 0.09;

// Сколько «убийств» нужно на следующий уровень монстров
export function monsterXpNeeded(lvl) {
  return Math.floor(10 * Math.pow(Math.max(1, lvl), 1.55));
}

// Слои характеристик: база → прокачка → снаряжение (плоско) → класс и оружие
// (адаптивно) → аффиксы вещей (проценты) → бонусы наборов (множители) → затухание.
// Порядок слоёв — не украшение: плоские прибавки складываются ДО процентов, иначе
// предмет с процентом усиливал бы и прокачку тоже.
//
// Затухание (мягкий потолок) включается только выше порога. До него цифры те же,
// что были, поэтому ранняя игра не меняется, а в поздней шанс крита не упирается
// в сотню процентов, а скорость не разгоняется до бесконечности.
export const SOFT_CAPS = {
  crit: { from: 0.5, weight: 0.5, max: 1 },      // до 50 % как есть, выше — вдвое слабее, предел 100 %
  speed: { from: 14, weight: 0.6, max: 20 },
  dodge: { from: 0.6, weight: 0.5, max: 0.99 },  // пределы избегания: уклонение 99 %, блок 90 %
  block: { from: 0.6, weight: 0.5, max: 0.9 },
};

// 1 % удара всегда проходит — и сквозь уклонение, и сквозь блок. Пределы ниже 100 %
// держат правило сами, но оно записано явно, чтобы его нельзя было «оптимизировать».
export const HIT_GUARANTEE = 0.01;

// Один удар монстра может быть полностью избежан: сначала уклонение, потом блок.
// Возвращает 'dodge' | 'block' | ''. rnd подменяется в проверках, в бою — Math.random.
export function avoidHit(stats, rnd = Math.random) {
  const dodge = Math.min(SOFT_CAPS.dodge.max, Math.max(0, (stats && stats.dodge) || 0));
  const block = Math.min(SOFT_CAPS.block.max, Math.max(0, (stats && stats.block) || 0));
  const roll = rnd();
  if (roll < dodge) return rnd() < 1 - HIT_GUARANTEE ? 'dodge' : '';
  if (rnd() < block) return rnd() < 1 - HIT_GUARANTEE ? 'block' : '';
  return '';
}

function softCap(raw, cap) {
  if (raw <= cap.from) return raw;
  return Math.min(cap.max, cap.from + (raw - cap.from) * cap.weight);
}

const K = {
  base: 'база',
  level: 'прокачка',
  gear: 'снаряжение',
  cls: 'класс',
  weapon: 'оружие',
  affix: 'аффиксы',
  set: 'набор',
  cap: 'затухание',
};

// Значение и его слои считаются в одном месте: панель характеристик не может
// разойтись с боевой математикой, потому что берёт те же числа.
// Слой — это один шаг счёта, и у шага есть число. Панель показывает ровно эти
// числа, поэтому игрок может пересчитать итог на бумаге, а не догадываться.
// op: 'base' — с чего начинаем, 'add' — плоская прибавка (бывает отрицательной),
// 'mul' — множитель, 'cap' — потолок или пол, когда он реально сработал.
function chain(base, baseKind, adds, mults, cap) {
  const layers = [{ kind: baseKind, op: 'base', value: base, after: base }];
  let cur = base;
  for (const a of adds) {
    if (!Number.isFinite(a.value)) continue;
    cur += a.value;
    layers.push({ kind: a.kind, op: 'add', value: a.value, after: cur });
  }
  for (const m of mults) {
    if (!Number.isFinite(m.value)) continue;
    cur *= m.value;
    layers.push({ kind: m.kind, op: 'mul', value: m.value, after: cur });
  }
  const capped = cap ? cap(cur) : cur;
  if (cap && capped !== cur) {
    // value — что получилось после потолка (по нему идёт пересчёт), delta — насколько
    // потолок срезал или поднял число: игроку нужен именно этот шаг
    layers.push({ kind: K.cap, op: 'cap', value: capped, delta: capped - cur, after: capped });
  }
  return { v: capped, raw: cur, layers };
}

export function statLayers(s) {
  const L = s.levels || {};
  const cls = CLASSES[s.character.cls] || CLASSES.guard;
  const wpn = WEAPONS[s.character.weapon] || WEAPONS.sword;
  const eq = slotStats(s.slots); // снаряжение: ячейки на фигуре слизня
  const aff = affixStats(s);     // аффиксы надетых предметов: множители и добавки
  const setb = setStats(s);      // бонусы наборов: чем больше частей одного скина, тем сильнее
  const add = (kind, value) => ({ kind, value: value || 0 });
  const mul = (kind, value) => ({ kind, value: value === undefined ? 1 : value });

  return {
    // Урон: плоское (база, прокачка, хватка) → множители класса, оружия, аффиксов, набора
    dmg: chain(10, K.base, [
      add(K.level, (L.dmg || 0) * 4),
      add(K.level, (s.level - 1) * 2),
      add(K.gear, eq.dmg),
    ], [mul(K.cls, cls.dmg), mul(K.weapon, wpn.mult), mul(K.affix, aff.dmg), mul(K.set, setb.dmg)]),

    // Темп ударов: 1 с, которую делят на скорость оружия и вложенные очки
    attackInterval: chain(1, K.base, [], [
      mul(K.weapon, wpn.interval),
      mul(K.level, Math.pow(0.92, L.rate || 0)),
    ], (x) => Math.max(0.25, x)),

    range: chain(wpn.range, K.weapon, [add(K.level, (L.range || 0) * 0.4)], []),

    style: { v: wpn.style, raw: 0, layers: [{ kind: K.weapon, op: 'base', value: 0, after: 0 }] },

    critMult: chain(2, K.base, [add(K.level, (L.critDmg || 0) * 0.25)], [
      mul(K.affix, aff.critDmg), mul(K.set, setb.critDmg),
    ]),

    dashCooldown: chain(4, K.base, [add(K.level, -(L.dash || 0) * 0.4)], [], (x) => Math.max(1.5, x)),

    armor: chain(0, K.base, [
      add(K.level, (L.armor || 0) * 0.04),
      add(K.gear, eq.armor),
      add(K.affix, aff.armor),
      add(K.set, setb.armor),
    ], [], (x) => Math.min(0.6, x)),

    magnet: chain(7, K.base, [add(K.level, (L.magnet || 0) * 1.5)], []),

    speed: chain(6, K.base, [
      add(K.level, (L.speed || 0) * 0.6),
      add(K.gear, eq.speed),
    ], [mul(K.cls, cls.speed), mul(K.affix, aff.speed), mul(K.set, setb.speed)],
    (x) => softCap(x, SOFT_CAPS.speed)),

    hpMax: chain(100, K.base, [
      add(K.level, (L.hp || 0) * 25),
      add(K.level, (s.level - 1) * 10),
      add(K.gear, eq.hpMax),
    ], [mul(K.cls, cls.hp), mul(K.affix, aff.hpMax), mul(K.set, setb.hpMax)]),

    regen: chain(0.015, K.base, [add(K.level, (L.regen || 0) * 0.005)], []),

    crit: chain(0.1, K.base, [
      add(K.cls, cls.crit),
      add(K.level, (L.crit || 0) * 0.03),
      add(K.gear, eq.crit),
      add(K.affix, aff.crit),
      add(K.set, setb.crit),
    ], [], (x) => softCap(x, SOFT_CAPS.crit)),

    goldMult: chain(1, K.base, [add(K.level, (L.gold || 0) * 0.2)], [
      mul(K.affix, aff.gold), mul(K.set, setb.gold),
    ]),

    // Уклонение и блок — плоские проценты из породы, ячеек, аффиксов и наборов,
    // сверху мягкий потолок: 99 % у уклонения и 90 % у блока.
    dodge: chain(0.02, K.base, [
      add(K.cls, cls.dodge),
      add(K.gear, eq.dodge),
      add(K.affix, aff.dodge),
      add(K.set, setb.dodge),
    ], [], (x) => softCap(x, SOFT_CAPS.dodge)),

    block: chain(0.03, K.base, [
      add(K.cls, cls.block),
      add(K.gear, eq.block),
      add(K.affix, aff.block),
      add(K.set, setb.block),
    ], [], (x) => softCap(x, SOFT_CAPS.block)),
  };
}

// Все боевые характеристики считаются из уровней, класса и оружия.
export function derive(s) {
  const out = {};
  for (const [key, st] of Object.entries(statLayers(s))) out[key] = st.v;
  return out;
}

// Подписи «у потолка»: панель показывает числа, но игрок должен понимать,
// почему последний шаг не равен простому произведению.
const CAP_NOTE = {
  crit: 'До 50 % крит растёт как есть, выше — вдвое слабее. Предел — 100 %.',
  speed: 'Выше 14 каждая следующая единица даёт 0,6. Предел — 20.',
  armor: 'Броня не поднимается выше 60 %: остальное урона всё равно проходит.',
  attackInterval: 'Быстрее 0,25 с бить нельзя — это предел игры.',
  dashCooldown: 'Ждать меньше 1,5 с не получится даже на максимальной прокачке.',
  dodge: 'Выше 60 % уклонение растёт вдвое слабее. Предел — 99 %: 1 % удара всегда проходит.',
  block: 'Выше 60 % блок растёт вдвое слабее. Предел — 90 %: 1 % удара всегда проходит.',
};

const STAT_INFO = [
  { key: 'dmg', title: 'Урон', group: 'attack', fmt: 'num',
    why: 'Сколько урона проходит за один удар.' },
  { key: 'attackInterval', title: 'Темп ударов', group: 'attack', fmt: 'sec',
    why: 'Как часто слизень бьёт: меньше — быстрее.' },
  { key: 'crit', title: 'Шанс крита', group: 'attack', fmt: 'pct',
    why: 'Как часто удар становится критическим.' },
  { key: 'critMult', title: 'Сила крита', group: 'attack', fmt: 'x',
    why: 'Во сколько раз критический удар сильнее обычного.' },
  { key: 'range', title: 'Дальность', group: 'attack', fmt: 'num',
    why: 'Насколько далеко достаёт атака.' },
  { key: 'hpMax', title: 'Здоровье', group: 'defense', fmt: 'num',
    why: 'Запас прочности, который держит слизня в бою.' },
  { key: 'armor', title: 'Броня', group: 'defense', fmt: 'pct',
    why: 'Доля урона, которую слизень не получает. У высоких значений прибавки слабеют.' },
  { key: 'dodge', title: 'Уклонение', group: 'defense', fmt: 'pct',
    why: 'Шанс полностью уйти от удара монстра. Часть атак всё равно проходит: 1 % — всегда.' },
  { key: 'block', title: 'Блок', group: 'defense', fmt: 'pct',
    why: 'Шанс погасить удар монстра полностью. Как и у уклонения, 1 % удара проходит всегда.' },
  { key: 'regen', title: 'Регенерация', group: 'defense', fmt: 'pct',
    why: 'Как быстро здоровье возвращается само, долей в секунду.' },
  { key: 'speed', title: 'Скорость', group: 'mobility', fmt: 'num',
    why: 'Скорость передвижения по арене. У высоких значений прибавки слабеют.' },
  { key: 'dashCooldown', title: 'Перезарядка рывка', group: 'mobility', fmt: 'sec',
    why: 'Сколько ждать, пока рывок снова станет доступен.' },
  { key: 'magnet', title: 'Притяжение', group: 'economy', fmt: 'num',
    why: 'Радиус, с которого монеты сами летят к слизню.' },
  { key: 'goldMult', title: 'Золото', group: 'economy', fmt: 'x',
    why: 'Во сколько раз больше золота падает с каждой монеты.' },
];

// Соседние плоские прибавки одного вида (очки улучшений дают и свою долю, и долю
// за уровень) склеиваем в один шаг: игроку нужен счёт, а не две строки «прокачка».
function foldLayers(layers) {
  const out = [];
  for (const l of layers) {
    const prev = out[out.length - 1];
    if (l.op === 'add' && prev && prev.op === 'add' && prev.kind === l.kind) {
      out[out.length - 1] = { ...prev, value: prev.value + l.value, after: l.after };
    } else out.push({ ...l });
  }
  return out;
}

// Полное описание характеристик для панели: итог и каждый шаг счёта с числом.
// Шаг: { kind, op, value, after } — игрок может пересчитать всё сам.
export function explainStats(s) {
  const st = statLayers(s);
  const rows = STAT_INFO.map((info) => {
    const row = st[info.key] || { v: 0, raw: 0, layers: [] };
    return {
      ...info,
      value: row.v,
      raw: row.raw,
      layers: foldLayers(row.layers),
      capped: row.layers.some((l) => l.op === 'cap'),
      capNote: CAP_NOTE[info.key] || '',
    };
  });
  // Урон ходит парой: обычный удар и критический. Игроку нужен диапазон,
  // а не одно число — иначе непонятно, что даёт сила крита.
  const dmg = rows.find((r) => r.key === 'dmg');
  const critMult = rows.find((r) => r.key === 'critMult');
  if (dmg && critMult) dmg.range = [dmg.value, dmg.value * critMult.value];
  return rows;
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
  // первый уровень — предмет появился: попадает в коллекцию и сразу надевается,
  // чтобы его было видно на слизне
  if (level === 0) {
    state.equipped = state.equipped || {};
    const first = slotItems(slot)[0];
    if (first) {
      grantItem(state, first.id);
      state.equipped[id] = first.id;
    }
  }
  return true;
}

// Надеть предмет из инвентаря (null — снять). Надеть можно только то, что уже выковано.
// Снятый предмет уходит в сумку, а в ячейке остаётся пустая строка: это осознанный выбор
// игрока, и при следующей загрузке предмет сам собой обратно не надевается.
export function equipItem(state, slotId, itemId) {
  const slot = getSlot(slotId);
  if (!slot) return false;
  const level = (state.slots && state.slots[slotId]) || 0;
  if (level < 1) return false;
  state.equipped = state.equipped || {};
  if (itemId == null) {
    state.equipped[slotId] = '';
    return true;
  }
  // ссылка — uid экземпляра; если передали просто id (старые вызовы), берём первую такую вещь
  const inst = instanceByUid(state, itemId) || ownedInstances(state).find((e) => e.id === itemId);
  if (!inst) return false;                          // чужой предмет надеть нельзя
  if (!getItem(slotId, inst.id)) return false;
  state.equipped[slotId] = inst.uid;
  return true;
}

// ---------- коллекция предметов ----------
// Скины больше не покупаются: набор приходит вместе с предметом. Предмет либо выкован
// вместе с ячейкой, либо выпал с монстра — и лежит в сумке, пока его не наденут.
// Каждая выданная вещь — отдельный экземпляр: свой seed, свои аффиксы.
// uid уникален внутри сейва, поэтому две «глазури» различаются и обе живут в сумке.
export function grantItem(state, itemId, { seed = null, uid = null } = {}) {
  if (!state || !itemById(itemId)) return null;
  state.owned = Array.isArray(state.owned) ? state.owned : [];
  const taken = new Set(ownedInstances(state).map((e) => e.uid));
  let finalUid = uid || '';
  if (!finalUid) {
    let n = 0;
    do { finalUid = `${itemId}#${n}`; n += 1; } while (taken.has(finalUid));
  }
  const inst = {
    uid: finalUid,
    id: itemId,
    seed: seed == null ? Math.floor(Math.random() * 0x7fffffff) : (Number(seed) >>> 0),
  };
  state.owned.push(inst);
  return inst;
}

// ---------- добыча ----------
// Шансы по классу вещи: чем реже класс, тем меньше вес. Красный почти не выпадает —
// поэтому «бесконечного» потока лучших вещей не бывает, а редкие вещи остаются событием.
export const DROP_WEIGHTS = {
  grey: 100, green: 45, yellow: 16, blue: 5, pink: 1.2, red: 0.25,
};
// Дубли как класс исчезли: у каждой вещи свой seed и свои аффиксы, поэтому одинаковая
// на вид вещь — это другая вещь. Выкуп идёт только за полную сумку, по тиру.
// Потолок коллекции: дальше вещи не падают, а сразу уходят в продажу
export const COLLECTION_LIMIT = 100;

// Пул добычи: все вещи выкованных ячеек со своим весом по классу
export function dropPool(state) {
  const out = [];
  if (!state) return out;
  for (const slot of SLOTS) {
    if ((((state.slots || {})[slot.id]) || 0) < 1) continue;   // нечего носить — нечего и ронять
    for (const item of slotItems(slot)) {
      const wrap = itemRoll(slot.id, item.id);
      if (!wrap) continue;
      const weight = DROP_WEIGHTS[wrap.roll.rarity.id] || 0;
      if (weight <= 0) continue;
      out.push({ slotId: slot.id, slot, item, rarity: wrap.roll.rarity, weight });
    }
  }
  return out;
}

// Одна попытка добычи. Возвращает вещь и то, что с ней стало: fresh — легла в коллекцию,
// иначе её выкупили за gems самоцветов (повтор или коллекция уже полна).
// rnd — подставляемый генератор, чтобы проверки были детерминированными.
export function rollDrop(state, rnd = Math.random) {
  const pool = dropPool(state);
  if (!pool.length) return null;
  const total = pool.reduce((sum, e) => sum + e.weight, 0);
  let r = Math.max(0, Math.min(0.9999999, Number(rnd()) || 0)) * total;
  let picked = pool[pool.length - 1];
  for (const entry of pool) {
    r -= entry.weight;
    if (r < 0) { picked = entry; break; }
  }
  // Потолок считается по сумке: надетое лежит на слизне, а не в инвентаре,
  // поэтому десять надетых вещей не должны съедать десять слотов
  const full = bagItems(state).length >= COLLECTION_LIMIT;
  if (full) {
    // место кончилось — вещь не пропадает, её сразу выкупают по тиру
    const gems = dismantleGems(state, picked.item.id);
    state.gems = (state.gems || 0) + gems;
    return { ...picked, fresh: false, gems, reason: 'full' };
  }
  // каждая добыча — новый экземпляр: свой seed, свои аффиксы, своя вещь в сумке
  const seed = Math.floor(Math.max(0, Math.min(0.9999999, Number(rnd()) || 0)) * 0x7fffffff);
  const inst = grantItem(state, picked.item.id, { seed });
  return { ...picked, fresh: true, gems: 0, reason: 'new', inst };
}

// ---------- разбор и продажа ----------
// Цену задаёт ТИР предмета (уровень его ячейки), а не класс редкости: жёлтая шапка
// первого тира и серая шапка первого тира стоят одинаково.
export const DISMANTLE_GEMS = { 1: 2, 2: 2, 3: 3, 4: 3 };
export const SELL_GEMS = 1;

// Тир предмета — тир его ячейки: уровни 0–4 дают первый, 5–9 второй и так далее
export function itemTier(state, itemId) {
  const slot = slotOfItem(itemId);
  if (!slot) return 1;
  return slotTier(((state && state.slots) || {})[slot.id] || 0);
}

export function dismantleGems(state, itemId) {
  return DISMANTLE_GEMS[itemTier(state, itemId)] || DISMANTLE_GEMS[1];
}

// Убирает вещь из коллекции и платит самоцветами. Надетое не разбирается — сначала снять.
// Ссылка — uid экземпляра; для старых вызовов принимаем и id (тогда уходит первая такая вещь).
function takeFromBag(state, ref) {
  const inst = instanceByUid(state, ref) || ownedInstances(state).find((e) => e.id === ref);
  if (!inst) return null;
  const slot = slotOfItem(inst.id);
  const wornUid = slot ? (state.equipped || {})[slot.id] : null;
  if (wornUid && (wornUid === inst.uid || wornUid === inst.id)) return null;   // она на слизне
  state.owned = (Array.isArray(state.owned) ? state.owned : [])
    .filter((e) => (typeof e === 'string' ? `${e}#0` : e.uid) !== inst.uid);
  return { slot, inst };
}

// Возвращает число самоцветов или false, если разобрать нельзя
export function dismantleItem(state, itemId) {
  const taken = takeFromBag(state, itemId);
  if (!taken) return false;
  const gems = DISMANTLE_GEMS[itemTier(state, taken.inst.id)] || DISMANTLE_GEMS[1];
  state.gems = (state.gems || 0) + gems;
  return gems;
}

export function sellItem(state, itemId) {
  if (!takeFromBag(state, itemId)) return false;
  state.gems = (state.gems || 0) + SELL_GEMS;
  return SELL_GEMS;
}

// Сколько вещей собрано из скольких возможных и есть ли ещё место
export function collectionInfo(state) {
  const total = allItems().length;
  // «собрано» — сколько разных предметов, а не сколько экземпляров
  const owned = new Set(ownedInstances(state).map((e) => e.id)).size;
  // в сумке — только то, что не надето; надетое в лимит не входит
  const bag = bagItems(state).length;
  return {
    owned,
    bag,
    total,
    limit: COLLECTION_LIMIT,
    free: Math.max(0, COLLECTION_LIMIT - bag),
    full: bag >= COLLECTION_LIMIT,
  };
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

// ---------- проверка сохранения ----------
// Сейв лежит в localStorage, то есть его можно править руками (и он же приезжает из старых
// версий игры). Поэтому в состояние попадает только известная форма: числа зажимаются,
// строки сверяются с известными id, лишние ключи выбрасываются. Иначе один битый сейв
// роняет интерфейс (NaN в золоте, длины в несуществующем биоме) или подсовывает чужие ключи.
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const UPGRADE_IDS = UPGRADES.map((u) => u.id);

function num(value, fallback = 0, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

// Только известные ключи из списка, значения — целые >= 0
function counterMap(source, allowed) {
  const out = {};
  if (!source || typeof source !== 'object') return out;
  for (const key of allowed) {
    if (BAD_KEYS.has(key)) continue;
    const n = Math.floor(num(source[key], 0, 0, 1e9));
    if (n > 0) out[key] = n;
  }
  return out;
}

function knownId(value, table, fallback) {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(table, value) && !BAD_KEYS.has(value)
    ? value
    : fallback;
}

export function sanitizeState(data) {
  const base = newState();
  if (!data || typeof data !== 'object') return base;
  const cls = knownId(data.character && data.character.cls, CLASSES, base.character.cls);
  const weapon = knownId(data.character && data.character.weapon, WEAPONS, base.character.weapon);
  const eyes = knownId(data.character && data.character.eyes, EYES, base.character.eyes);
  const level = Math.floor(num(data.level, 1, 1, 1e4));
  const st = {
    ...base,
    character: { cls, weapon, eyes },
    gold: Math.floor(num(data.gold, 0, 0, 1e12)),
    xp: Math.floor(num(data.xp, 0, 0, 1e12)),
    level,
    kills: Math.floor(num(data.kills, 0, 0, 1e12)),
    totalDamage: Math.floor(num(data.totalDamage, 0, 0, 1e15)),
    playTime: num(data.playTime, 0, 0, 1e12),
    lastSeen: Math.floor(num(data.lastSeen, Date.now(), 0, Date.now() + 86400000)),
    levels: {},
    biome: knownId(data.biome, BIOMES, base.biome),
    monsterLevel: Math.floor(num(data.monsterLevel, 1, 1, 1e5)),
    monsterXp: Math.floor(num(data.monsterXp, 0, 0, 1e12)),
    bestRate: num(data.bestRate, 0, 0, 1e6),
    materials: migrateMaterials(data.materials && typeof data.materials === 'object' ? data.materials : {}),
    diary: {},
    slots: {},
    equipped: {},
    lastDaily: Math.floor(num(data.lastDaily, 0, 0, 1e6)),
    dailyStreak: Math.floor(num(data.dailyStreak, 0, 0, 365)),
    sinceBoss: Math.floor(num(data.sinceBoss, 0, 0, BOSS_EVERY)),
    bossKills: Math.floor(num(data.bossKills, 0, 0, 1e6)),
    gems: Math.floor(num(data.gems, 0, 0, 1e9)),
    owned: [],
  };
  // победы по классам редкости: только известные id
  st.rarityKills = {};
  for (const id of RARITY_IDS) st.rarityKills[id] = Math.floor(num(data.rarityKills && data.rarityKills[id], 0, 0, 1e9));
  for (const id of UPGRADE_IDS) st.levels[id] = Math.floor(num(data.levels && data.levels[id], 0, 0, 1e6));
  for (const id of SLOT_IDS) st.slots[id] = Math.floor(num(data.slots && data.slots[id], 0, 0, SLOT_MAX));
  // материалы: только известные id и целые количества
  st.materials = counterMap(st.materials, Object.keys(st.materials));
  // дневник — только известные id
  st.diary = data.diary && typeof data.diary === 'object'
    ? counterMap(data.diary, Object.keys(data.diary).filter((k) => /^[a-z0-9_-]{1,48}$/i.test(k)))
    : {};
  // Выбор монстров живёт одним списком на все биомы: в нём законно бывают виды прошлых
  // биомов (они ждут вытеснения), поэтому фильтруем только по «существует ли такой монстр».
  const allowed = BIOMES[st.biome].monsters;
  const picked = (Array.isArray(data.monsters) ? data.monsters : [])
    .filter((m) => typeof m === 'string' && KNOWN_MONSTERS.has(m));
  st.monsters = picked.length
    ? Array.from(new Set(picked)).slice(-monsterSlots(st))
    : allowed.slice(0, MONSTER_SLOTS);
  const eq = data.equipped && typeof data.equipped === 'object' ? data.equipped : {};
  // Коллекция — экземпляры { uid, id, seed }. Старый сейв хранил просто id:
  // такие вещи получают seed = null (детерминированные аффиксы) и uid «<id>#0»,
  // поэтому вид и характеристики у игрока не меняются.
  const parsed = [];
  const takenUid = new Set();
  const push = (id, seed, uid) => {
    if (!itemById(id)) return null;
    let u = uid || `${id}#${parsed.length}`;
    while (takenUid.has(u)) u = `${u}~`;
    takenUid.add(u);
    const inst = { uid: u, id, seed: seed == null ? null : (Number(seed) >>> 0) };
    parsed.push(inst);
    return inst;
  };
  for (const raw of (Array.isArray(data.owned) ? data.owned : [])) {
    if (typeof raw === 'string') push(raw, null, null);
    else if (raw && typeof raw === 'object') push(String(raw.id || ''), raw.seed, raw.uid ? String(raw.uid) : null);
  }
  // базовый предмет каждой выкованной ячейки и всё, что было надето, — не теряем
  for (const id of SLOT_IDS) {
    if (st.slots[id] < 1) continue;
    const first = slotItems(getSlot(id))[0];
    if (first && !parsed.some((e) => e.id === first.id)) push(first.id, null, null);
  }
  for (const id of SLOT_IDS) {
    const on = eq[id];
    if (typeof on === 'string' && on && itemById(on) && !parsed.some((e) => e.id === on)) push(on, null, null);
  }
  st.owned = parsed;
  for (const id of SLOT_IDS) {
    const first = slotItems(getSlot(id))[0];
    const wanted = eq[id];
    if (st.slots[id] < 1 || !first) { st.equipped[id] = null; continue; }
    if (wanted === '') { st.equipped[id] = ''; continue; }   // игрок снял сам — ячейка пустая
    const match = typeof wanted === 'string'
      ? (parsed.find((e) => e.uid === wanted) || parsed.find((e) => e.id === wanted) || null)
      : null;
    const base = parsed.find((e) => e.id === first.id) || null;
    const chosen = match || base;
    st.equipped[id] = chosen ? chosen.uid : null;
  }
  return st;
}

export function loadState() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    return sanitizeState(JSON.parse(raw));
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

// ---------- дневная добыча ----------
// Слизень охотится и без игрока: раз в сутки он приносит «утреннюю» добычу, и чем дольше
// заходишь подряд, тем она жирнее (до недели). Считается по номеру дня в UTC, поэтому
// перевод часов на телефоне не даёт лишних наград.
export const DAILY_BASE = 60;
export const DAILY_MAX_STREAK = 7;
export const DAILY_GEMS = 3; // за неделю подряд — три самоцвета

export const dayIndex = (ts = Date.now()) => Math.floor(ts / 86400000);

// Что дадут за заход сейчас: { available, streak, gold, nextAt }
export function dailyReward(state, now = Date.now()) {
  const today = dayIndex(now);
  const last = Math.max(0, Math.floor(Number(state && state.lastDaily) || 0));
  const prev = Math.max(0, Math.floor(Number(state && state.dailyStreak) || 0));
  const nextAt = (today + 1) * 86400000;
  if (last >= today) return { available: false, streak: prev, gold: 0, gems: 0, nextAt };
  const streak = last === today - 1 ? Math.min(DAILY_MAX_STREAK, prev + 1) : 1;
  const level = Math.max(1, Math.floor(Number(state && state.level) || 1));
  const gold = Math.round(DAILY_BASE * (1 + (level - 1) * 0.2) * (1 + (streak - 1) * 0.35));
  // седьмой день подряд — ещё и самоцвет: скины покупаются за них
  const gems = streak >= DAILY_MAX_STREAK ? DAILY_GEMS : 0;
  return { available: true, streak, gold, gems, nextAt };
}

// Забрать добычу (меняет состояние) — null, если сегодня уже забирали
export function claimDaily(state, now = Date.now()) {
  const r = dailyReward(state, now);
  if (!r.available) return null;
  state.lastDaily = dayIndex(now);
  state.dailyStreak = r.streak;
  state.gold += r.gold;
  if (r.gems) state.gems = (state.gems || 0) + r.gems;
  return r;
}

// ---------- настройки (хранятся отдельно от прогресса) ----------

export const SETTINGS_KEY = 'slime3d-idle-settings-v1';

export function defaultSettings() {
  const weak = typeof navigator !== 'undefined' && navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4;
  // body: 'model' — тело из public/models/blue_slime.glb, 'jelly' — процедурное желе
  // music — какой из треков играет (public/music), musicVolume 0..1, musicOn — включена ли музыка
  // view: 'wide' — низкая камера с горизонтом и панорамой биома, 'top' — прежний вид сверху
  return {
    quality: weak ? 'low' : 'high',
    view: 'wide',
    shake: true,
    damageNumbers: true,
    body: 'model',
    musicOn: true,
    music: 'dawn',
    musicVolume: 0.5,
  };
}

// Настройки тоже приходят из localStorage: берём только известные ключи и допустимые значения.
export function sanitizeSettings(raw) {
  const base = defaultSettings();
  if (!raw || typeof raw !== 'object') return base;
  const bool = (v, def) => (typeof v === 'boolean' ? v : def);
  const vol = Number(raw.musicVolume);
  return {
    quality: raw.quality === 'low' || raw.quality === 'high' ? raw.quality : base.quality,
    view: raw.view === 'top' || raw.view === 'wide' ? raw.view : base.view,
    shake: bool(raw.shake, base.shake),
    damageNumbers: bool(raw.damageNumbers, base.damageNumbers),
    body: raw.body === 'jelly' || raw.body === 'model' ? raw.body : base.body,
    musicOn: bool(raw.musicOn, base.musicOn),
    music: ['dawn', 'tavern', 'deep-biome'].includes(raw.music) ? raw.music : base.music,
    musicVolume: Number.isFinite(vol) ? Math.min(1, Math.max(0, vol)) : base.musicVolume,
  };
}

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return sanitizeSettings(raw ? JSON.parse(raw) : null);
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
