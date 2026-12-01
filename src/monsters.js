// Виды монстров: характеристики, модели, анимации и материал, который с них падает.
// В каком биоме кто водится — в src/biomes.js, усиление по уровню монстров — в game.js.
// material — id материала из MATERIALS: из них потом будут крафтиться улучшения предметов.

export const MATERIALS = {
  roe:   { title: 'Лягушачья икра', icon: '◍' },
  goo:   { title: 'Слизевой гель', icon: '◉' },
  pink:  { title: 'Розовая слизь', icon: '◓' },
  tooth: { title: 'Гоблинский зуб', icon: '▲' },
  fang:  { title: 'Волчий клык', icon: '◭' },
  pelt:  { title: 'Медвежья шкура', icon: '◆' },
};

export const MONSTERS = {
  frog:      { title: 'Болотная жаба', hp: 30,  speed: 2.6, dmg: 6,  range: 1.3, gold: 3,  xp: 6,  color: 0x5fd34c, weight: 6, height: 1.2, model: 'frog',      anim: { idle: 'Idle', walk: 'Walk', attack: 'Punch' },      mat: 'roe' },
  slime:     { title: 'Слизень-сородич', hp: 22, speed: 2.2, dmg: 5, range: 1.2, gold: 2,  xp: 5,  color: 0x6fd08a, weight: 5, height: 1.0, model: 'slime',     anim: { idle: 'Idle', walk: 'Walk', attack: 'Bite_Front' },  mat: 'goo' },
  slimePink: { title: 'Розовый слизень', hp: 36, speed: 2.4, dmg: 7, range: 1.3, gold: 4, xp: 8,  color: 0xff8fc8, weight: 4, height: 1.1, model: 'slimePink', anim: { idle: 'Idle', walk: 'Walk', attack: 'Bite_Front' },  mat: 'pink' },
  goblin:    { title: 'Гоблин-падальщик', hp: 50, speed: 3.0, dmg: 8, range: 1.4, gold: 5, xp: 9, color: 0x8fb04a, weight: 4, height: 1.5, model: 'goblin',    anim: { idle: 'Idle', walk: 'Walk', attack: 'Punch' },      mat: 'tooth' },
  wolf:      { title: 'Сумрачный волк', hp: 70, speed: 4.0, dmg: 10, range: 1.6, gold: 7, xp: 12, color: 0x9aa0b4, weight: 3, height: 1.6, model: 'wolf',      anim: { idle: 'Walk', walk: 'Walk', attack: 'Swipe' },      mat: 'fang' },
  bear:      { title: 'Пещерный медведь', hp: 240, speed: 1.7, dmg: 20, range: 2.2, gold: 20, xp: 35, color: 0xb9895a, weight: 1, height: 2.4, model: 'bear',     anim: { idle: 'Idle', walk: 'Walk', attack: 'Punch' },      mat: 'pelt' },
};

export const monsterTitle = (id) => (MONSTERS[id] ? MONSTERS[id].title : id);
export const materialTitle = (id) => (MATERIALS[id] ? MATERIALS[id].title : id);
