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

// Полный набор аффиксов предмета.
export function itemAffixes(slotId, itemId, fixedRarity = null) {
  const rar = itemRarity(slotId, itemId, fixedRarity);
  const h = hash32(`${slotId}#${itemId}`);
  const count = affixCount(rar);
  const pick = (list, salt) => list[(h >>> salt) % list.length];
  const prefix = count >= 1 ? pick(PREFIXES, 2) : null;
  const suffix = count >= 2 ? pick(SUFFIXES, 7) : null;
  const curse = count >= 3 ? pick(CURSES, 11) : null;
  const power = 1 + (RARITY_INDEX[rar.id] || 0) * 0.22; // реже класс — сильнее аффиксы
  return { slotId, itemId, rarity: rar, prefix, suffix, curse, power, count };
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
  const pct = (v) => `${v >= 0 ? '+' : '\u2212'}${Math.abs(Math.round(v * 100))}%`;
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
