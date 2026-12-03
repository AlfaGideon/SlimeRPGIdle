// Аффиксы предметов: префикс (баф), суффикс (баф или дебаф) и проклятие.
//
// Предметы не генерируются случайно при каждом открытии инвентаря: набор аффиксов считается
// из пары «ячейка + id предмета» и всегда одинаков. Это важно для сохранений и проверок —
// вещь «Пылающая глазурь силы» остаётся собой, пока её не перекуют.

import { RARITY, RARITY_BY_ID, RARITY_INDEX } from './rarity.js';

// Префиксы: заметный плюс, чаще всего к урону или здоровью.
export const PREFIXES = [
  { id: 'flaming', title: 'Пылающий', stat: 'dmg', value: 0.09 },
  { id: 'stout', title: 'Крепкий', stat: 'hpMax', value: 0.08 },
  { id: 'swift', title: 'Стремительный', stat: 'speed', value: 0.1 },
  { id: 'keen', title: 'Зоркий', stat: 'crit', value: 0.02 },
  { id: 'greedy', title: 'Жадный', stat: 'gold', value: 0.12 },
  { id: 'plated', title: 'Клёпаный', stat: 'armor', value: 0.04 },
];

// Суффиксы: слабее префикса, зато их видно в названии («… силы»).
export const SUFFIXES = [
  { id: 'of_power', title: 'силы', stat: 'dmg', value: 0.05 },
  { id: 'of_ward', title: 'защиты', stat: 'armor', value: 0.03 },
  { id: 'of_haste', title: 'спешки', stat: 'speed', value: 0.06 },
  { id: 'of_fortune', title: 'удачи', stat: 'gold', value: 0.09 },
  { id: 'of_blood', title: 'крови', stat: 'hpMax', value: 0.05 },
  { id: 'of_eye', title: 'глаза', stat: 'crit', value: 0.012 },
];

// Проклятия: минус к одному параметру в обмен на то, что предмет выше классом.
export const CURSES = [
  { id: 'curse_weak', title: 'Хрупкий', stat: 'hpMax', value: -0.08 },
  { id: 'curse_slow', title: 'Тяжёлый', stat: 'speed', value: -0.07 },
  { id: 'curse_rust', title: 'Ржавый', stat: 'dmg', value: -0.05 },
  { id: 'curse_blind', title: 'Слепой', stat: 'crit', value: -0.015 },
];

export const STAT_TITLES = {
  dmg: 'урон', hpMax: 'здоровье', speed: 'скорость', crit: 'крит', gold: 'золото', armor: 'броня',
};

// Детерминированный хеш (FNV-1a): одинаковый предмет — одинаковый набор аффиксов.
export function hash32(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

// Класс предмета: у именных вещей он задан в таблице, у остальных считается из id.
export function itemRarity(slotId, itemId, fixed = null) {
  if (fixed && RARITY_BY_ID[fixed]) return RARITY_BY_ID[fixed];
  const h = hash32(`${slotId}:${itemId}`);
  const roll = h % 100;
  // 55% серых, 25% зелёных, 10% жёлтых, 6% синих, 3% розовых, 1% красных
  const table = [
    [55, 'grey'], [80, 'green'], [90, 'yellow'], [96, 'blue'], [99, 'pink'], [100, 'red'],
  ];
  const hit = table.find(([limit]) => roll < limit);
  return RARITY_BY_ID[hit ? hit[1] : 'grey'];
}

// Сколько аффиксов даёт класс: серый — ни одного, красный — префикс, суффикс и проклятие.
export function affixCount(rar) {
  return Math.min(3, Math.max(0, RARITY_INDEX[rar.id] || 0));
}

// ---------- экземпляры ----------
// Предмет — не шаблон, а конкретная вещь: у каждого экземпляра свой seed, из которого
// выводятся класс и сила аффиксов. Поэтому две «шоколадные глазури» — разные вещи:
// одна с +1.8% урона, другая с +1.1% и минусом к здоровью.
//
// Диапазон силы — свой у КАЖДОГО параметра: 1.7% урона и 1.7% крита весят по-разному,
// поэтому один общий диапазон на класс давал бы бессмысленные «+1.4% крита».
// Значения — проценты на ЗЕЛЁНОМ классе; дальше класс умножается на RARITY_GROWTH.
export const AFFIX_BASE = {
  dmg: [1.0, 2.0],     // урон — самая весомая прибавка, полоса широкая
  hpMax: [1.2, 2.4],   // здоровье чуть щедрее урона: оно не даёт темпа
  speed: [0.8, 1.6],   // скорость ускоряет всё сразу, поэтому скромнее
  gold: [1.0, 2.2],    // золото — экономика, не бой
  armor: [0.5, 1.0],   // броня складывается с плоской прибавкой ячейки и упирается в потолок
  crit: [0.3, 0.6],    // крит решает исход боя — ему достаётся меньше всех
};

// Ступени классов: во сколько раз верхняя граница выше зелёной.
// Диапазоны стыкуются — следующий класс начинается там, где кончился предыдущий,
// поэтому «хороший зелёный» не перебивает «плохой жёлтый».
export const RARITY_STEPS = {
  grey: 0, green: 1, yellow: 1.7, blue: 2.7, pink: 4, red: 5.5,
};
export const RARITY_ORDER = ['grey', 'green', 'yellow', 'blue', 'pink', 'red'];
// для старого кода и сводок: рост от класса к классу
export const RARITY_GROWTH = RARITY_STEPS;

// Полоса параметра для класса, в процентах — по ней считаются броски и проверки
export function affixRange(stat, rarityId) {
  const base = AFFIX_BASE[stat] || AFFIX_BASE.dmg;
  const i = RARITY_ORDER.indexOf(rarityId);
  if (i <= 0) return [0, 0];                       // серому аффиксы не положены
  const hi = base[1] * RARITY_STEPS[rarityId];
  const lo = i === 1 ? base[0] : base[1] * RARITY_STEPS[RARITY_ORDER[i - 1]];
  return [lo, hi];
}

// Шансы классов экземпляра: серых больше всех, красных почти нет.
export const INSTANCE_WEIGHTS = [
  ['grey', 55], ['green', 25], ['yellow', 10], ['blue', 6], ['pink', 3], ['red', 1],
];

// Общая полоса класса — от самого узкого параметра до самого широкого.
// Нужна для сводок в документации; бросок считается по affixRange конкретного параметра.
export function affixBand(rarityId) {
  const ranges = Object.keys(AFFIX_BASE).map((stat) => affixRange(stat, rarityId));
  return [Math.min(...ranges.map(([a]) => a)), Math.max(...ranges.map(([, b]) => b))];
}

// Маленький детерминированный генератор из seed (mulberry32): один и тот же seed
// всегда даёт одну и ту же вещь — и в бою, и в карточке, и после перезагрузки.
export function seeded(seed) {
  let a = (Number(seed) || 0) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Класс экземпляра по seed
export function instanceRarity(seed) {
  const rand = seeded(seed);
  const total = INSTANCE_WEIGHTS.reduce((sum, [, w]) => sum + w, 0);
  let roll = rand() * total;
  for (const [id, w] of INSTANCE_WEIGHTS) {
    roll -= w;
    if (roll < 0) return RARITY_BY_ID[id];
  }
  return RARITY_BY_ID.grey;
}

// Сила аффикса в долях (0.017 = 1.7%) из полосы ЕГО параметра и класса вещи
function bandValue(stat, rarityId, rand) {
  const [min, max] = affixRange(stat, rarityId);
  if (max <= 0) return 0;
  return (min + rand() * (max - min)) / 100;
}

// Полный набор аффиксов предмета.
// seed === null — старый детерминированный расчёт из пары «ячейка + id» (совместимость).
export function itemAffixes(slotId, itemId, fixedRarity = null, seed = null) {
  if (seed != null) return seededAffixes(slotId, itemId, seed);
  const rar = itemRarity(slotId, itemId, fixedRarity);
  const h = hash32(`${slotId}#${itemId}`);
  const count = affixCount(rar);
  const pick = (list, salt) => list[(h >>> salt) % list.length];
  const prefix = count >= 1 ? pick(PREFIXES, 2) : null;
  const suffix = count >= 2 ? pick(SUFFIXES, 7) : null;
  const curse = count >= 3 ? pick(CURSES, 11) : null;
  const power = 1 + (RARITY_INDEX[rar.id] || 0) * 0.22; // реже класс — сильнее аффиксы
  return { slotId, itemId, rarity: rar, prefix, suffix, curse, power, count, seed: null };
}

// Аффиксы конкретного экземпляра: класс и сила — из seed, power не нужен (сила уже в value)
function seededAffixes(slotId, itemId, seed) {
  const rand = seeded(seed);
  const rar = instanceRarity(seed);
  const count = affixCount(rar);
  const pick = (list) => list[Math.floor(rand() * list.length) % list.length];
  const withValue = (base, sign) => {
    if (!base) return null;
    const value = bandValue(base.stat, rar.id, rand) * sign;
    return { ...base, value };
  };
  // на одной вещи параметры не повторяются: иначе «+3.3% золота» и «+3.2% золота»
  // складывались в один жирный плюс и выглядели как одна строка
  const used = new Set();
  const pickStat = (list) => {
    const free = list.filter((a) => !used.has(a.stat));
    const chosen = free.length ? free[Math.floor(rand() * free.length) % free.length] : pick(list);
    used.add(chosen.stat);
    return chosen;
  };
  const prefix = count >= 1 ? withValue(pickStat(PREFIXES), 1) : null;
  const suffix = count >= 2 ? withValue(pickStat(SUFFIXES), 1) : null;
  // проклятие слабее плюса: 60% полосы класса
  const curse = count >= 3 ? withValue(pickStat(CURSES), 0.6) : null;
  return { slotId, itemId, rarity: rar, prefix, suffix, curse, power: 1, count, seed };
}

// Название с префиксом и суффиксом: «Пылающая Шоколадная глазурь силы».
export function affixTitle(baseTitle, roll) {
  if (!roll) return baseTitle;
  const pre = roll.prefix ? `${roll.prefix.title} ` : '';
  const suf = roll.suffix ? ` ${roll.suffix.title}` : '';
  return `${pre}${baseTitle}${suf}`.replace(/^./, (c) => c.toUpperCase());
}

// Вклад аффиксов в характеристики: множители для урона/HP/скорости/золота и плоские броня/крит.
export function affixMods(roll) {
  const out = { dmg: 1, hpMax: 1, speed: 1, gold: 1, armor: 0, crit: 0 };
  if (!roll) return out;
  for (const a of [roll.prefix, roll.suffix, roll.curse]) {
    if (!a) continue;
    const value = a.value * (a === roll.curse ? 1 : roll.power);
    if (a.stat === 'armor' || a.stat === 'crit') out[a.stat] += value;
    else out[a.stat] *= 1 + value;
  }
  return out;
}

// Строки для карточки: что даёт предмет и чем расплачивается.
export function affixLines(roll) {
  if (!roll) return [];
  const lines = [];
  // мелкие аффиксы показываем с десятой долей: у экземпляров разброс 1.0–2.0%,
  // и «+2%» вместо «+1.7%» скрывает разницу между двумя вещами
  const pct = (v) => {
    const abs = Math.abs(v * 100);
    const text = abs < 10 ? abs.toFixed(1) : String(Math.round(abs));
    return `${v >= 0 ? '+' : '\u2212'}${text}%`;
  };
  const crit = (v) => `${v >= 0 ? '+' : '\u2212'}${Math.abs(v * 100).toFixed(1)}%`;
  const show = (a, curse) => {
    const value = a.value * (curse ? 1 : roll.power);
    const text = a.stat === 'crit' ? crit(value) : pct(value);
    return {
      title: a.title,
      stat: STAT_TITLES[a.stat],
      text: `${a.title}: ${text} к параметру «${STAT_TITLES[a.stat]}»`,
      good: value > 0,
    };
  };
  if (roll.prefix) lines.push(show(roll.prefix, false));
  if (roll.suffix) lines.push(show(roll.suffix, false));
  if (roll.curse) lines.push(show(roll.curse, true));
  return lines;
}

export const RARITY_LIST = RARITY;
