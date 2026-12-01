// Прогресс игры: уровни, золото, улучшения, сохранение и офлайн-доход.

export const SAVE_KEY = 'slime3d-idle-save-v1';
export const MAX_OFFLINE_SEC = 4 * 3600; // офлайн-доход считается максимум за 4 часа

export const UPGRADES = [
  { id: 'dmg',   title: 'Острый язык',    desc: '+4 урона за уровень',        base: 20, growth: 1.5 },
  { id: 'rate',  title: 'Бодрость',       desc: 'Атака быстрее на 8%',         base: 35, growth: 1.55 },
  { id: 'speed', title: 'Быстрые ножки',  desc: '+0.6 к скорости движения',    base: 30, growth: 1.45 },
  { id: 'hp',    title: 'Желе-броня',     desc: '+25 к максимуму HP',          base: 25, growth: 1.5 },
  { id: 'gold',  title: 'Жадный слизень', desc: '+20% золота с монет',         base: 60, growth: 1.6 },
];

export function upgradeCost(u, level) {
  return Math.floor(u.base * Math.pow(u.growth, level));
}

export function xpNeeded(level) {
  return Math.floor(30 * Math.pow(level, 1.4));
}

export function newState() {
  return {
    gold: 0,
    xp: 0,
    level: 1,
    kills: 0,
    totalDamage: 0,
    playTime: 0,
    levels: { dmg: 0, rate: 0, speed: 0, hp: 0, gold: 0 },
    lastSeen: Date.now(),
  };
}

// Все боевые характеристики считаются из уровней и прокачки.
export function derive(s) {
  const L = s.levels;
  return {
    dmg: 10 + L.dmg * 4 + (s.level - 1) * 2,
    attackInterval: Math.max(0.2, Math.pow(0.92, L.rate)),
    speed: 6 + L.speed * 0.6,
    hpMax: 100 + L.hp * 25 + (s.level - 1) * 10,
    goldMult: 1 + L.gold * 0.2,
  };
}

export function buy(state, id) {
  const u = UPGRADES.find((x) => x.id === id);
  if (!u) return false;
  const level = state.levels[id] || 0;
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
    return { ...base, ...data, levels: { ...base.levels, ...(data.levels || {}) } };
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
  // на слабых устройствах можно переключить на «низкое» в настройках
  const weak = typeof navigator !== 'undefined' && navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4;
  return { quality: weak ? 'low' : 'high', shake: true, damageNumbers: true };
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
