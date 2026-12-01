// Общие облики слизня: палитры классов и стили глаз.
// Вынесено отдельно, чтобы модель (src/slimeModel.js) и желе (src/slime.js)
// не зависели друг от друга по кругу.

export const PALETTE = {
  blue: { body: 0x3b7ae8, core: 0xdfeaff, glow: 0x9cc8ff },
  green: { body: 0x4fae6a, core: 0xd9f7d0, glow: 0x9be8a0 },
  amber: { body: 0xc7893a, core: 0xfff0c2, glow: 0xffc765 },
  violet: { body: 0x7e5bb8, core: 0xefe1ff, glow: 0xc49bff },
};

// Аниме-глаза (желе): радужка, глубина и блик. У модели этим цветом подкрашивается радужка.
export const EYE_STYLES = {
  forest: { iris: '#49c47a', deep: '#1b4a2c', glow: '#d8ffe4' },
  amber: { iris: '#f0b243', deep: '#5a3307', glow: '#fff3c4' },
  amethyst: { iris: '#a477ff', deep: '#2c1758', glow: '#f1e6ff' },
};
