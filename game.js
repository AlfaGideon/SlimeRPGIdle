// Slime RPG Idle — простой idle-RPG про слизней.
// Без зависимостей: откройте index.html в браузере или запустите любой статический сервер.

const SAVE_KEY = "slime-rpg-idle-save-v1";
const MAX_OFFLINE_SECONDS = 8 * 60 * 60; // максимум 8 часов офлайн-прогресса
const TICK_MS = 100;

// Зоны: у каждой свои враги. Переход на следующую зону — каждые 10 побеждённых врагов.
const ZONES = [
  { name: "Болото", enemies: ["Лягушка", "Пиявка", "Тритон"] },
  { name: "Лес", enemies: ["Волк-переросток", "Лесной гриб", "Медведь"] },
  { name: "Пещеры", enemies: ["Летучая мышь", "Гоблин", "Каменный голем"] },
  { name: "Вулкан", enemies: ["Саламандра", "Огненный элементаль", "Лавовый дракон"] },
];
const KILLS_PER_ZONE = 10;

// Улучшения. cost растёт с каждым уровнем: cost * growth^level.
const UPGRADES = [
  {
    id: "sword",
    title: "Острый язык",
    desc: "+1 урон за клик",
    baseCost: 10,
    growth: 1.45,
    apply: (s, lvl) => { s.clickDamage = 1 + lvl; },
  },
  {
    id: "pet",
    title: "Слизневый питомец",
    desc: "+0.5 авто-урона в секунду",
    baseCost: 40,
    growth: 1.5,
    apply: (s, lvl) => { s.autoDps = lvl * 0.5; },
  },
  {
    id: "armor",
    title: "Желеобразная броня",
    desc: "+15% золота за убийство",
    baseCost: 150,
    growth: 1.6,
    apply: (s, lvl) => { s.goldBonus = 1 + lvl * 0.15; },
  },
];

function freshState() {
  const state = {
    zone: 0,
    kills: 0,         // убийств в текущей зоне
    totalKills: 0,
    level: 1,         // уровень слизня (растёт с убийствами)
    xp: 0,
    gold: 0,
    enemyIndex: 0,
    enemyMaxHp: 0,
    enemyHp: 0,
    upgrades: {},     // id -> уровень
    clickDamage: 1,
    autoDps: 0,
    goldBonus: 1,
    lastSaved: Date.now(),
  };
  applyUpgrades(state);
  spawnEnemy(state);
  return state;
}

function applyUpgrades(state) {
  for (const up of UPGRADES) {
    up.apply(state, state.upgrades[up.id] || 0);
  }
}

function enemyHpFor(state) {
  // HP растёт с зоной и номером убийства в зоне.
  return Math.round((10 + state.zone * 25 + state.kills * 3) * Math.pow(1.05, state.zone));
}

function goldFor(state) {
  return Math.max(1, Math.round((2 + state.zone * 3) * state.goldBonus));
}

function spawnEnemy(state) {
  const names = ZONES[state.zone].enemies;
  state.enemyIndex = Math.floor(Math.random() * names.length);
  state.enemyMaxHp = enemyHpFor(state);
  state.enemyHp = state.enemyMaxHp;
}

function xpNeeded(level) {
  return Math.round(20 * Math.pow(1.3, level - 1));
}

// Наносит урон врагу, возвращает true если враг умер.
function dealDamage(state, amount) {
  state.enemyHp -= amount;
  if (state.enemyHp > 0) return false;
  onKill(state);
  return true;
}

function onKill(state) {
  state.gold += goldFor(state);
  state.xp += 5 + state.zone * 2;
  while (state.xp >= xpNeeded(state.level)) {
    state.xp -= xpNeeded(state.level);
    state.level++;
  }
  state.kills++;
  state.totalKills++;
  if (state.kills >= KILLS_PER_ZONE && state.zone < ZONES.length - 1) {
    state.zone++;
    state.kills = 0;
  }
  spawnEnemy(state);
}

// Симуляция офлайн-прогресса: авто-урон за прошедшее время.
function simulateOffline(state, seconds) {
  if (state.autoDps <= 0 || seconds <= 0) return 0;
  let remaining = Math.min(seconds, MAX_OFFLINE_SECONDS) * state.autoDps;
  let kills = 0;
  // Ограничиваем количество итераций, чтобы не зависнуть на больших значениях.
  for (let i = 0; i < 100000 && remaining > 0; i++) {
    if (remaining >= state.enemyHp) {
      remaining -= state.enemyHp;
      onKill(state);
      kills++;
    } else {
      state.enemyHp -= remaining;
      remaining = 0;
    }
  }
  return kills;
}

function upgradeCost(up, level) {
  return Math.round(up.baseCost * Math.pow(up.growth, level));
}

function buyUpgrade(state, id) {
  const up = UPGRADES.find((u) => u.id === id);
  if (!up) return;
  const level = state.upgrades[id] || 0;
  const cost = upgradeCost(up, level);
  if (state.gold < cost) return;
  state.gold -= cost;
  state.upgrades[id] = level + 1;
  applyUpgrades(state);
  render();
}

// ---------- Сохранение ----------

function save(state) {
  state.lastSaved = Date.now();
  localStorage.setItem(SAVE_KEY, JSON.stringify(state));
}

function load() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return { ...freshState(), ...data };
  } catch {
    return null;
  }
}

// ---------- Интерфейс ----------

const el = (id) => document.getElementById(id);
let state;

function render() {
  const zone = ZONES[state.zone];
  el("zone").textContent = `${state.zone + 1}. ${zone.name} (${state.kills}/${KILLS_PER_ZONE})`;
  el("level").textContent = `${state.level} (опыт ${state.xp}/${xpNeeded(state.level)})`;
  el("gold").textContent = Math.floor(state.gold);
  el("enemyName").textContent = zone.enemies[state.enemyIndex];
  el("hpFill").style.width = `${Math.max(0, (state.enemyHp / state.enemyMaxHp) * 100)}%`;
  el("hpText").textContent = `${Math.ceil(Math.max(0, state.enemyHp))} / ${state.enemyMaxHp} HP`;
  el("dps").textContent = state.autoDps.toFixed(1);

  const upgradesEl = el("upgrades");
  upgradesEl.innerHTML = "";
  for (const up of UPGRADES) {
    const level = state.upgrades[up.id] || 0;
    const cost = upgradeCost(up, level);
    const div = document.createElement("div");
    div.className = "upgrade";
    div.innerHTML = `
      <div class="upgrade-title"><span>${up.title}</span><span>ур. ${level}</span></div>
      <div class="upgrade-desc">${up.desc}</div>
      <button ${state.gold < cost ? "disabled" : ""}>Купить за ${cost} 🪙</button>`;
    div.querySelector("button").addEventListener("click", () => buyUpgrade(state, up.id));
    upgradesEl.appendChild(div);
  }
}

function showPop(amount) {
  const log = el("log");
  const pop = document.createElement("div");
  pop.className = "pop";
  pop.textContent = `-${amount}`;
  pop.style.left = `${45 + Math.random() * 10}%`;
  log.appendChild(pop);
  setTimeout(() => pop.remove(), 800);
}

function onClick() {
  const dmg = state.clickDamage;
  dealDamage(state, dmg);
  showPop(dmg);
  const btn = el("slime");
  btn.classList.remove("hit");
  void btn.offsetWidth; // перезапуск анимации
  btn.classList.add("hit");
  render();
}

let lastTick = Date.now();
function tick() {
  const now = Date.now();
  const dt = (now - lastTick) / 1000;
  lastTick = now;
  if (state.autoDps > 0) {
    dealDamage(state, state.autoDps * dt);
  }
  render();
}

function init() {
  const saved = load();
  state = saved || freshState();

  // Офлайн-прогресс
  const offlineSeconds = (Date.now() - (state.lastSaved || Date.now())) / 1000;
  const offlineKills = simulateOffline(state, offlineSeconds);
  if (offlineKills > 0) {
    alert(`Пока тебя не было, слизень победил врагов: ${offlineKills}. Золото: ${Math.floor(state.gold)}`);
  }

  el("slime").addEventListener("click", onClick);
  el("reset").addEventListener("click", () => {
    if (confirm("Точно начать заново? Весь прогресс будет потерян.")) {
      state = freshState();
      save(state);
      render();
    }
  });

  render();
  setInterval(tick, TICK_MS);
  setInterval(() => save(state), 2000);
  window.addEventListener("beforeunload", () => save(state));
}

init();
