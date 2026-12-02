// Скины сета: чем «одет» весь набор предметов — шлем, очки, рукав и пояс.
//
// Скин задаёт две вещи: семейство (family) и палитру материалов.
//   family: 'chocolate' — текучая глазурь с каплями и посыпкой;
//           'neon'      — матовый сплав с лентой подсветки и антеннами.
// Палитра — обычные числа, поэтому файл не тянет three.js: его спокойно импортируют
// state.js (цены, покупка) и setItems.js (материалы на слизне) без циклических зависимостей.

export const SKIN_FAMILIES = ['chocolate', 'neon'];
export const DEFAULT_SKIN = 'chocolate';

// Значения: color, rough, metal, coat (глянец), coatRough, opacity, transparent,
// emissive + emissiveIntensity (свечение). Семейство берёт только «свои» поля.
export const SKINS = {
  chocolate: {
    id: 'chocolate',
    title: 'Шоколад',
    desc: 'Густая глазурь, соль и капли. Базовый сет слизня.',
    family: 'chocolate',
    price: 0,
    palette: {
      cap: { color: 0x4a2412, rough: 0.22, coat: 1, coatRough: 0.05 },
      skirt: { color: 0x41200f, rough: 0.24, coat: 1, coatRough: 0.06 },
      drop: { color: 0x532a15, rough: 0.2, coat: 1, coatRough: 0.05 },
      rim: { color: 0x361a0c, rough: 0.2, coat: 1, coatRough: 0.05 },
      lens: { color: 0x2a1208, rough: 0.06, coat: 1, coatRough: 0.02, opacity: 0.9, transparent: true },
      cuff: { color: 0x4a2412, rough: 0.22, coat: 1, coatRough: 0.05 },
      salt: { color: 0xf6ead6, rough: 0.5, coat: 0.2, coatRough: 0.3 },
    },
  },
  neon: {
    id: 'neon',
    title: 'Неон',
    desc: 'Матовый сплав, лента подсветки по кромке и антенны на затылке.',
    family: 'neon',
    price: 24,
    palette: {
      cap: { color: 0x6a7d93, rough: 0.45, metal: 0.45 },
      rim: { color: 0x8496aa, rough: 0.3, metal: 0.85 },
      lens: { color: 0x2b5f74, rough: 0.06, metal: 0.25, opacity: 0.72, transparent: true },
      cuff: { color: 0x7b8da2, rough: 0.3, metal: 0.88 },
      skirt: { color: 0x6d8199, rough: 0.38, metal: 0.7 },
      drop: { color: 0x6d8199, rough: 0.45, metal: 0.5 },
      salt: { color: 0xa8fbff, rough: 0.2, emissive: 0x35f0ff, emissiveIntensity: 1.2 },
      glow: { color: 0x08262c, rough: 0.2, metal: 0.1, emissive: 0x2ff2ff, emissiveIntensity: 2.2 },
    },
  },
  frost: {
    id: 'frost',
    title: 'Иней',
    desc: 'Студёный металл и льдистое свечение вместо неонового.',
    family: 'neon',
    price: 45,
    palette: {
      cap: { color: 0xc8d8e6, rough: 0.34, metal: 0.3 },
      rim: { color: 0xe8f2fb, rough: 0.2, metal: 0.9 },
      lens: { color: 0x8ec9e6, rough: 0.05, metal: 0.2, opacity: 0.68, transparent: true },
      cuff: { color: 0xdde9f5, rough: 0.22, metal: 0.85 },
      skirt: { color: 0xbfd2e1, rough: 0.3, metal: 0.7 },
      drop: { color: 0xbfd2e1, rough: 0.34, metal: 0.5 },
      salt: { color: 0xffffff, rough: 0.18, emissive: 0xcdf3ff, emissiveIntensity: 1.3 },
      glow: { color: 0x123644, rough: 0.22, metal: 0.1, emissive: 0xb7f0ff, emissiveIntensity: 1.9 },
    },
  },
  honey: {
    id: 'honey',
    title: 'Мёд',
    desc: 'Тягучая карамель с янтарным глянцем и сахарной посыпкой.',
    family: 'chocolate',
    price: 45,
    palette: {
      cap: { color: 0xb3761a, rough: 0.16, coat: 1, coatRough: 0.04, sheen: 0xd8a33c },
      skirt: { color: 0xa26714, rough: 0.18, coat: 1, coatRough: 0.05 },
      drop: { color: 0xc08a24, rough: 0.14, coat: 1, coatRough: 0.04 },
      rim: { color: 0x6b430c, rough: 0.18, coat: 1, coatRough: 0.05 },
      lens: { color: 0x5c3606, rough: 0.08, coat: 1, coatRough: 0.02, opacity: 0.85, transparent: true },
      cuff: { color: 0xb3761a, rough: 0.16, coat: 1, coatRough: 0.04, sheen: 0xd8a33c },
      salt: { color: 0xfff1cc, rough: 0.45, coat: 0.2, coatRough: 0.3 },
    },
  },
};

export const SKIN_IDS = Object.keys(SKINS);

export const isSkin = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(SKINS, id);

// id скина -> семейство геометрии; неизвестный скин считаем базовым
export function skinFamily(id) {
  const s = SKINS[id];
  return s ? s.family : SKINS[DEFAULT_SKIN].family;
}

export function skinTitle(id) {
  return (SKINS[id] || SKINS[DEFAULT_SKIN]).title;
}

export function skinPrice(id) {
  const s = SKINS[id];
  return s ? s.price : 0;
}

// Сколько самоцветов даёт новый уровень: один за уровень и ещё один каждый десятый
export function levelGems(level) {
  const lvl = Math.max(1, Math.floor(Number(level) || 1));
  return 1 + Math.floor(lvl / 10);
}
