// Наборы предметов («скины»). Набор — это десять вещей одного вида: пять частей тела
// и пять реликвий. Предметы выпадают с разными наборами, и чем больше частей одного
// набора надето, тем выше бонус набора (3 / 5 / 8 / 10 частей).
//
// Скин задаёт family и палитру материалов — их берёт setItems.js, когда облекает слизня.
//   family: 'chocolate' — текучая глазурь с каплями и посыпкой;
//           'neon'      — матовая карбоновая броня с лентой подсветки и антеннами.
// Палитра — обычные числа, поэтому файл не тянет three.js: его спокойно импортируют
// state.js и equipment.js без циклических зависимостей.
//
// Покупать скины больше нельзя: набор приходит вместе с предметом. У набора есть флаг
// drawn — нарисованы ли картинки его предметов. Наборы рисуем партиями: пока флага нет,
// предметы этого набора просто не существуют, и он не мешает игроку.

export const SKIN_FAMILIES = ['chocolate', 'neon'];
export const DEFAULT_SKIN = 'chocolate';

// Значения: color, rough, metal, coat (глянец), coatRough, opacity, transparent,
// emissive + emissiveIntensity (свечение). Семейство берёт только «свои» поля.
export const SKINS = {
  chocolate: {
    drawn: true,
    bonus: [
      { need: 3, text: '+4% здоровья', mods: { hpMax: 1.04 } },
      { need: 5, text: '+4% брони', mods: { armor: 0.04 } },
      { need: 8, text: '+6% урона', mods: { dmg: 1.06 } },
      { need: 10, text: 'весь набор: +12% золота и +2% крита', mods: { gold: 1.12, crit: 0.02 } },
    ],
    id: 'chocolate',
    title: 'Шоколад',
    desc: 'Густая глазурь, соль и капли. Базовый сет слизня.',
    family: 'chocolate',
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
    drawn: true,
    bonus: [
      { need: 3, text: '+5% крита', mods: { crit: 0.05 } },
      { need: 5, text: '+6% скорости и +4% уклонения', mods: { speed: 1.06, dodge: 0.04 } },
      { need: 8, text: '+7% урона', mods: { dmg: 1.07 } },
      { need: 10, text: 'весь набор: +3% крита и +8% урона', mods: { crit: 0.03, dmg: 1.08 } },
    ],
    id: 'neon',
    title: 'Неон',
    desc: 'Матовый сплав, лента подсветки по кромке и антенны на затылке.',
    family: 'neon',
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
    drawn: true,
    bonus: [
      { need: 3, text: '+5% брони и +5% блока', mods: { armor: 0.05, block: 0.05 } },
      { need: 5, text: '+6% здоровья', mods: { hpMax: 1.06 } },
      { need: 8, text: '+5% скорости', mods: { speed: 1.05 } },
      { need: 10, text: 'весь набор: +8% брони и +6% здоровья', mods: { armor: 0.08, hpMax: 1.06 } },
    ],
    id: 'frost',
    title: 'Иней',
    desc: 'Студёный металл и льдистое свечение вместо неонового.',
    family: 'neon',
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
    drawn: true,
    bonus: [
      { need: 3, text: '+6% золота', mods: { gold: 1.06 } },
      { need: 5, text: '+5% здоровья', mods: { hpMax: 1.05 } },
      { need: 8, text: '+5% урона', mods: { dmg: 1.05 } },
      { need: 10, text: 'весь набор: +15% золота и +4% урона', mods: { gold: 1.15, dmg: 1.04 } },
    ],
    id: 'honey',
    title: 'Мёд',
    desc: 'Тягучая карамель с янтарным глянцем и сахарной посыпкой.',
    family: 'chocolate',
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

// Наборы, у которых уже нарисованы предметы: только они и попадают в игру
export const SET_IDS = SKIN_IDS.filter((id) => SKINS[id].drawn);

// Сколько вещей в полном наборе: пять частей тела и пять реликвий
export const SET_PIECES = 10;

export const isSkin = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(SKINS, id);
export const isSet = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(SKINS, id);

// Ступени бонуса набора: что даёт каждый порог
export function setTiers(id) {
  const s = SKINS[id];
  return (s && Array.isArray(s.bonus) ? s.bonus : []).slice().sort((a, b) => a.need - b.need);
}

// id скина -> семейство геометрии; неизвестный скин считаем базовым
export function skinFamily(id) {
  const s = SKINS[id];
  return s ? s.family : SKINS[DEFAULT_SKIN].family;
}

export function skinTitle(id) {
  return (SKINS[id] || SKINS[DEFAULT_SKIN]).title;
}



// Сколько самоцветов даёт новый уровень: один за уровень и ещё один каждый десятый
export function levelGems(level) {
  const lvl = Math.max(1, Math.floor(Number(level) || 1));
  return 1 + Math.floor(lvl / 10);
}
