// Классы редкости монстров: серый → зелёный → жёлтый → синий → розовый → красный.
// Чем реже класс, тем крепче враг и щедрее награда: серых на поле больше всех, красных — единицы.
// frame — рамка кита вокруг ячейки с вещью этого класса: шесть классов делят четыре
// нарисованные рамки (slot_rarity_common / rare / epic / legendary).
//
// Веса заданы в процентах выпадения: обычные монстры и боссы бросают их по отдельным таблицам
// (босс серым не бывает — иначе «босс» перестаёт быть событием).

export const RARITY = [
  { id: 'grey',   title: 'Серый',   color: 0xb4bcc9, weight: 58,  bossWeight: 0,  hp: 1,    dmg: 1,    gold: 1,   xp: 1,   mats: 1, gems: 0, ring: false, frame: 'common' },
  { id: 'green',  title: 'Зелёный', color: 0x62e05a, weight: 25,  bossWeight: 42, hp: 1.25, dmg: 1.08, gold: 1.35, xp: 1.3, mats: 1, gems: 0, ring: false, frame: 'common' },
  { id: 'yellow', title: 'Жёлтый',  color: 0xffd24a, weight: 10,  bossWeight: 30, hp: 1.6,  dmg: 1.18, gold: 1.9,  xp: 1.7, mats: 2, gems: 0, ring: true, frame: 'rare' },
  { id: 'blue',   title: 'Синий',   color: 0x5aa9ff, weight: 5,   bossWeight: 17, hp: 2.1,  dmg: 1.3,  gold: 2.8,  xp: 2.2, mats: 2, gems: 0, ring: true, frame: 'rare' },
  { id: 'pink',   title: 'Розовый', color: 0xff7fd0, weight: 1.7, bossWeight: 8,  hp: 3,    dmg: 1.45, gold: 4.2,  xp: 3,   mats: 3, gems: 1, ring: true, frame: 'epic' },
  { id: 'red',    title: 'Красный', color: 0xff4d4d, weight: 0.3, bossWeight: 3,  hp: 4.5,  dmg: 1.65, gold: 7,    xp: 4.5, mats: 4, gems: 2, ring: true, frame: 'legendary' },
];

export const RARITY_IDS = RARITY.map((r) => r.id);
export const RARITY_BY_ID = Object.fromEntries(RARITY.map((r) => [r.id, r]));
export const RARITY_INDEX = Object.fromEntries(RARITY.map((r, i) => [r.id, i]));

// Бросок класса редкости. rnd подменяется в тестах, чтобы распределение было проверяемым.
export function rollRarity({ boss = false, rnd = Math.random } = {}) {
  const table = RARITY.filter((r) => (boss ? r.bossWeight > 0 : r.weight > 0));
  const weightOf = (r) => (boss ? r.bossWeight : r.weight);
  const total = table.reduce((sum, r) => sum + weightOf(r), 0);
  let roll = rnd() * total;
  for (const r of table) {
    roll -= weightOf(r);
    if (roll < 0) return r;
  }
  return table[table.length - 1];
}

// Насколько класс крупнее серого: 0 для серого, 1 для зелёного и так далее.
export function rarityStep(rar) {
  return rar ? RARITY_INDEX[rar.id] || 0 : 0;
}

// Рамка кита для класса: у серого и зелёного — каменная, у жёлтого и синего — кристальная,
// у розового — самоцветная, у красного — с шипами.
export const rarityFrame = (rar) => (rar && RARITY_BY_ID[rar.id] ? RARITY_BY_ID[rar.id].frame : 'common');

export const rarityTitle = (id) => (RARITY_BY_ID[id] ? RARITY_BY_ID[id].title : id);
