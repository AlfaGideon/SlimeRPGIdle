// Биомы: погода, палитра мира и свой набор монстров.
// В одном биоме водится пять видов, но одновременно драться можно только с теми,
// кого выбрал игрок (3 вида, с «Липкими лапами» — 4).
// Палитра уходит в src/world.js, список монстров — в src/game.js.

export const BIOMES = {
  meadow: {
    id: 'meadow',
    title: 'Изумрудные луга',
    sub: 'Трава, цветы и тёплый ветер',
    weatherTitle: 'ясно',
    desc: 'Спокойное начало: жабы, сородичи-слизни и мелкие гоблины.',
    unlock: 1,
    icon: '🌿',
    monsters: ['frog', 'slime', 'slimePink', 'goblin', 'wolf'],
    sky: 0x6d7f9e,
    fog: [45, 130],
    // дальний слой: размытая панорама (scripts/make_skies.py). horizon — где в ней
    // проходит линия горизонта, fog — цвет у этой линии: им же красится туман сцены,
    // поэтому земля уходит в картинку без шва.
    far: { horizon: 0.45, fog: 0x616548 },
    ground: {
      base: '#5aa846',
      tint: 0x8e9c7a,
      specks: ['rgba(160,226,96,0.20)', 'rgba(34,104,40,0.20)'],
      flowers: ['#ffd6e7', '#fff3a3', '#ffffff', '#c9b6ff'],
    },
    trees: { trunk: 0x4f3620, crowns: [0x2a5a33, 0x335f3a, 0x23492c, 0x3d6b43] },
    bush: 0x2b7d3c,
    rock: 0x8c9097,
    cloud: 0x9aa2a8,
    light: { hemiSky: 0xb5c4d2, hemiGround: 0x2f4a25, sun: 0xf2d9a8, sunPower: 1.6 },
    weather: { color: 0xfff0b8, size: 0.22, count: 180, vy: -0.7, drift: 1.8, opacity: 0.85, additive: false },
  },

  winter: {
    id: 'winter',
    title: 'Студёные пустоши',
    sub: 'Снег, наст и волчий вой',
    weatherTitle: 'снегопад',
    desc: 'Здесь холодно даже слизи: волки быстрее, медведи злее.',
    unlock: 3,
    icon: '❄',
    monsters: ['slime', 'slimePink', 'wolf', 'goblin', 'bear'],
    sky: 0xa9c2d8,
    fog: [26, 92],
    // дальний слой: размытая панорама (scripts/make_skies.py). horizon — где в ней
    // проходит линия горизонта, fog — цвет у этой линии: им же красится туман сцены,
    // поэтому земля уходит в картинку без шва.
    far: { horizon: 0.45, fog: 0x557180 },
    ground: {
      base: '#dfe9f2',
      tint: 0xb9cfe0,
      specks: ['rgba(255,255,255,0.35)', 'rgba(140,175,205,0.25)'],
      flowers: ['#ffffff', '#dff0ff', '#c9e2f5'],
    },
    trees: { trunk: 0x4a4038, crowns: [0x2a4a3c, 0x33564a, 0x21403a, 0x3d6455] },
    bush: 0x3c6a5a,
    rock: 0x9fb0bd,
    cloud: 0xd6e2ec,
    light: { hemiSky: 0xdcebf7, hemiGround: 0x4a5a63, sun: 0xdce9f5, sunPower: 1.15 },
    weather: { color: 0xffffff, size: 0.26, count: 420, vy: -2.4, drift: 0.9, opacity: 0.95, additive: false },
  },

  lava: {
    id: 'lava',
    title: 'Огненные разломы',
    sub: 'Пепел, искры и раскалённый камень',
    weatherTitle: 'искры и пепел',
    desc: 'Тут живут самые крепкие: медведи, волки и гоблины с обожжённой кожей.',
    unlock: 6,
    icon: '🔥',
    monsters: ['goblin', 'wolf', 'bear', 'frog', 'slimePink'],
    sky: 0x3a1a16,
    fog: [22, 80],
    // дальний слой: размытая панорама (scripts/make_skies.py). horizon — где в ней
    // проходит линия горизонта, fog — цвет у этой линии: им же красится туман сцены,
    // поэтому земля уходит в картинку без шва.
    far: { horizon: 0.42, fog: 0x391f19 },
    ground: {
      base: '#4a2b25',
      tint: 0x6a3a2c,
      specks: ['rgba(255,132,52,0.25)', 'rgba(28,16,14,0.35)'],
      flowers: ['#ff7a2a', '#ffb347', '#ff3b1f'],
    },
    trees: { trunk: 0x2e1c16, crowns: [0x2a1a18, 0x3a201a, 0x201312, 0x4a2a1e] },
    bush: 0x5a2a1c,
    rock: 0x5b4a4a,
    cloud: 0x6a4a42,
    light: { hemiSky: 0xffb489, hemiGround: 0x40160c, sun: 0xff9a5a, sunPower: 1.5 },
    weather: { color: 0xff9a3c, size: 0.19, count: 260, vy: 1.9, drift: 0.7, opacity: 0.9, additive: true },
  },

  swamp: {
    id: 'swamp',
    title: 'Гнилые топи',
    sub: 'Дождь, туман и кваканье из камыша',
    weatherTitle: 'дождь',
    desc: 'Сыро и темно: жабы с сородичами вылезают из каждой лужи.',
    unlock: 10,
    icon: '🌫',
    monsters: ['frog', 'slime', 'slimePink', 'goblin', 'bear'],
    sky: 0x2f3b45,
    fog: [16, 68],
    // дальний слой: размытая панорама (scripts/make_skies.py). horizon — где в ней
    // проходит линия горизонта, fog — цвет у этой линии: им же красится туман сцены,
    // поэтому земля уходит в картинку без шва.
    far: { horizon: 0.55, fog: 0x34433d },
    ground: {
      base: '#3d4b3a',
      tint: 0x51604a,
      specks: ['rgba(120,150,110,0.20)', 'rgba(14,24,16,0.35)'],
      flowers: ['#8fae7a', '#5f7f5a', '#a9c48f'],
    },
    trees: { trunk: 0x3a2e22, crowns: [0x243b30, 0x2c4636, 0x1c3228, 0x33513e] },
    bush: 0x2f4a33,
    rock: 0x6d7a6a,
    cloud: 0x54636a,
    light: { hemiSky: 0x9fb4c0, hemiGround: 0x1e2a1c, sun: 0xc9d6c0, sunPower: 0.85 },
    weather: { color: 0xa8c8e0, size: 0.14, count: 520, vy: -6.5, drift: 0.5, opacity: 0.7, additive: false },
  },
};

export const BIOME_IDS = Object.keys(BIOMES);

export function getBiome(id) {
  return BIOMES[id] || BIOMES[BIOME_IDS[0]];
}

// Сколько видов монстров можно взять в бой одновременно
export const MONSTER_SLOTS = 3;
