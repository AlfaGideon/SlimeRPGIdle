import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createWorld } from './world.js';
import { getBiome } from './biomes.js';
import { loadAssets } from './assets.js';
import { createPodium } from './podium.js';
import { createInventory } from './inventory.js';
import { checkForUpdate, downloadApk, reloadGame } from './updater.js';
import { Game } from './game.js';
import { createUI } from './ui.js';
import { createMusic } from './music.js';
import {
  SAVE_KEY, buy, buySlot, equipItem, loadState, newState, offlineGold, saveState, loadSettings,
  saveSettings,
  claimDaily,
  DAILY_MAX_STREAK,
  buySkin,
  setSkin,
  skinOwned,
} from './state.js';
import { getSlot, getItem } from './equipment.js';
import { SKINS, skinPrice } from './skins.js';

const settings = loadSettings();
const highQuality = settings.quality === 'high';

// музыка: своя тема зацикливается и играет всё время, трек и громкость — из настроек
const music = createMusic({
  track: settings.music,
  volume: settings.musicVolume,
  enabled: settings.musicOn !== false,
});

// ---------- рендер ----------
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: highQuality });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, highQuality ? 2 : 1.25));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = highQuality ? THREE.PCFSoftShadowMap : THREE.BasicShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.8;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;

const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 400);
const world = createWorld(scene);

let composer = null;
if (highQuality) {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.18, 0.4, 0.9));
  composer.addPass(new OutputPass());
}

// ---------- интерфейс ----------
let game = null;
let state = null;
let resetting = false; // при сбросе не сохраняем состояние обратно

const podium = createPodium(canvas, renderer, { body: settings.body || 'model' });
if (location.search.includes('debug')) window.__podium = podium; // для тестов

const ui = createUI({
  onPick: (p) => podium.setLook(p.cls, p.weapon, p.eyes),
  onStart: (character) => {
    state = newState(character);
    saveState(state);
    startGame({ intro: true }); // новый слизень начинает с того, что вытягивает оружие из камня
  },
  onBuy: (id) => {
    if (!game) return;
    if (buy(state, id)) saveState(state);
    ui.refresh(state, game.stats, game.slimeHp, game.dashProgress());
  },
  onSlotBuy: (id) => {
    if (!game) return;
    const slot = getSlot(id);
    if (buySlot(state, id)) {
      saveState(state);
      ui.toast(slot ? `${slot.title}: уровень ${state.slots[id]}` : 'Ячейка улучшена');
      game.syncEquipment?.();
    } else {
      const lock = slot && (state.level || 1) < slot.unlock;
      ui.toast(lock ? `Ячейка откроется на ${slot.unlock} уровне` : 'Не хватает золота или материалов');
    }
    ui.refresh(state, game.stats, game.slimeHp, game.dashProgress());
  },
  // надеть/снять предмет из инвентаря: он тут же появляется на слизне
  onEquip: (slotId, itemId) => {
    if (!game) return;
    if (equipItem(state, slotId, itemId)) {
      saveState(state);
      game.syncEquipment?.();
      const item = itemId ? getItem(slotId, itemId) : null;
      ui.toast(item ? `Надето: ${item.title}` : 'Предмет снят');
      ui.refresh(state, game.stats, game.slimeHp, game.dashProgress());
    }
  },
  // скин сета: не куплен — покупаем за самоцветы, куплен — просто надеваем
  onSkin: (id) => {
    if (!game || !SKINS[id]) return;
    const skin = SKINS[id];
    if (skinOwned(state, id)) {
      if (state.skin === id) return;
      setSkin(state, id);
      ui.toast(`Скин сета: ${skin.title}`);
    } else if (buySkin(state, id)) {
      ui.toast(`Куплен скин «${skin.title}» — ${skinPrice(id)} ◆. Уже надет`);
    } else {
      ui.toast(`Не хватает самоцветов: нужно ${skinPrice(id)} ◆, у слизня ${state.gems || 0}`);
      return;
    }
    saveState(state);
    game.syncEquipment?.();
    ui.refresh(state, game.stats, game.slimeHp, game.dashProgress());
  },
  onReset: () => {
    resetting = true;
    localStorage.removeItem(SAVE_KEY);
    location.reload();
  },
  onDash: () => game && game.dash(),
  // биом меняет и погоду вокруг, и набор монстров
  onBiome: (id) => {
    if (!game) return;
    game.setBiome(id);
    world.setBiome(id);
    saveState(state);
    ui.refresh(state, game.stats, game.slimeHp, game.dashProgress());
    ui.toast(`Биом: ${getBiome(id).title}`);
  },
  onDiary: () => saveState(state),
  onMonsters: (ids) => {
    if (!game) return;
    game.setMonsters(ids);
    saveState(state);
  },
  onSettings: (patch) => {
    const qualityChanged = patch.quality !== undefined && patch.quality !== settings.quality;
    const bodyChanged = patch.body !== undefined && patch.body !== settings.body;
    Object.assign(settings, patch);
    saveSettings(settings);
    ui.syncSettings(settings);
    music.apply(settings);
    // качество и тело слизня собираются при старте: проще перезапустить страницу
    if (qualityChanged || bodyChanged) location.reload();
  },
});
ui.syncSettings(settings);

// модели грузятся один раз до старта игры
const assetsReady = loadAssets();

// заставка: путь считаем от страницы (в CSS путь уходит в assets/)
const bootEl = document.getElementById('boot');
// иконки интерфейса: путь от BASE_URL (работает и на Pages, и в APK)
for (const el of document.querySelectorAll('img[data-icon]')) {
  el.src = `${import.meta.env.BASE_URL}icons/${el.dataset.icon}.png`;
}
if (bootEl) bootEl.style.backgroundImage = `url(${import.meta.env.BASE_URL}splash.jpg)`;

// загрузочный экран скрывается, когда модели готовы
assetsReady.then(() => {
  // подиум создаётся до загрузки моделей: пересобираем тело, когда blue_slime.glb готов
  if (podium.active) podium.rebuild();
  const boot = document.getElementById('boot');
  boot.querySelector('.boot-tip').textContent = 'Готово';
  setTimeout(() => boot.classList.add('done'), 250);
  setTimeout(() => boot.remove(), 1000);
});

// play/pause вращения подиума
{
  const spinBtn = document.getElementById('spinBtn');
  spinBtn.addEventListener('click', () => {
    const spinning = !podium.spin;      // новое состояние: вращается или стоит
    podium.setSpin(spinning);
    spinBtn.classList.toggle('paused', !spinning);
    spinBtn.setAttribute('aria-label', spinning ? 'Пауза вращения' : 'Запустить вращение');
    spinBtn.title = spinBtn.getAttribute('aria-label');
  });
}

// кнопки обновлений в настройках
{
  const state = document.getElementById('updState');
  const check = document.getElementById('checkUpd');
  const dl = document.getElementById('dlApk');
  const setText = (t) => { state.textContent = t; };
  // версия видна сразу в настройках, без нажатия кнопки проверки
  import('./updater.js').then((m) => m.appVersionText()).then((v) => {
    document.getElementById('appVer').textContent = v;
  });
  const runCheck = async () => {
    dl.classList.add('hidden');
    setText('Проверка…');
    const r = await checkForUpdate();
    if (r.status === 'web') setText('Обновление APK доступно в приложении. Игра обновляется кнопкой «Обновить игру».');
    else if (r.status === 'current') setText(`Установлена последняя версия (сборка ${r.installed}).`);
    else if (r.status === 'available') {
      setText(`Доступна новая версия: сборка ${r.latest} (у вас ${r.installed}).`);
      dl.classList.remove('hidden');
    } else setText('Не удалось проверить: ' + (r.message || 'нет ответа') + '. Нажмите «Проверить обновления» ещё раз.');
  };
  check.addEventListener('click', runCheck);
  dl.addEventListener('click', downloadApk);
  document.getElementById('reloadGame').addEventListener('click', reloadGame);
}

async function startGame({ intro = false } = {}) {
  await assetsReady;
  podium.setActive(false);
  ui.showCreate(false);
  const offlineSeconds = (Date.now() - state.lastSeen) / 1000;
  if (offlineSeconds > 60) {
    const gain = offlineGold(state, offlineSeconds);
    if (gain > 0) {
      state.gold += gain;
      const hours = Math.min(4, offlineSeconds / 3600).toFixed(1);
      ui.toast(`Слизень охотился ${hours} ч без тебя: +${gain.toLocaleString('ru-RU')} ⚜`);
    }
  }
  // дневная добыча: раз в сутки, серия до недели подряд
  const daily = claimDaily(state);
  if (daily) {
    const tail = daily.streak >= DAILY_MAX_STREAK ? ' · неделя подряд!' : ` · серия ${daily.streak} из ${DAILY_MAX_STREAK}`;
    const gems = daily.gems ? ` и +${daily.gems} ◆` : '';
    ui.toast(`Слизень принёс дневную добычу: +${daily.gold.toLocaleString('ru-RU')} ⚜${gems}${tail}`);
  }
  game = new Game({ scene, camera, state, ui, settings });
  if (location.search.includes("debug")) window.__game = game; // для тестов
  world.setBiome(state.biome || 'meadow');
  if (intro) game.playIntro();
  ui.refresh(state, game.stats, game.slimeHp, game.dashProgress());
}

// ---------- ввод: только касания и мышь ----------
const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const ndc = new THREE.Vector2();
const hitPoint = new THREE.Vector3();
canvas.addEventListener('pointerdown', (e) => {
  if (!game) return;
  ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  if (raycaster.ray.intersectPlane(groundPlane, hitPoint)) game.setTarget(hitPoint);
});

// ---------- снаряжение: второй подиум под вкладкой «Снаряжение» ----------
// Создаётся лениво — при первом открытии вкладки. Пока вкладка не видна, он не рендерится.
const gearCanvas = document.getElementById('gearCanvas');
let gearPodium = null;
let gearRenderer = null;
let gearVisible = false;
let gearLast = 0;
let gearLoadout = { coreSkin: '' };
let gearLook = null;

function gearSize() {
  if (!gearPodium) return;
  const r = gearCanvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(r.width));
  const h = Math.max(1, Math.round(r.height));
  gearRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  gearRenderer.setSize(w, h, false);
  gearPodium.resize(w, h);
}

function gearBuild() {
  if (gearPodium) return;
  gearRenderer = new THREE.WebGLRenderer({ canvas: gearCanvas, antialias: highQuality });
  gearRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  gearRenderer.toneMappingExposure = 0.95;
  gearRenderer.shadowMap.enabled = highQuality;
  gearPodium = createPodium(gearCanvas, gearRenderer, {
    body: settings.body || 'model',
    equip: true,
    onPart: (part) => ui.gearPickPart(part),
  });
  if (gearLook) gearPodium.setLook(gearLook.cls, gearLook.weapon, gearLook.eyes);
  gearPodium.setLoadout(gearLoadout);
  if (location.search.includes('debug')) window.__gearPodium = gearPodium; // для тестов
}

function gearLoop(now) {
  if (!gearVisible) return;
  const dt = gearLast ? Math.min(0.05, (now - gearLast) / 1000) : 0.016;
  gearLast = now;
  if (gearPodium) gearPodium.update(dt);
  if (gearPodium) gearPodium.render();
  requestAnimationFrame(gearLoop);
}

ui.attachGear({
  setActive(on) {
    if (on) {
      if (state && state.character) gearLook = state.character;
      gearBuild();
      if (gearLook) gearPodium.setLook(gearLook.cls, gearLook.weapon, gearLook.eyes);
      gearPodium.setActive(true);
      gearVisible = true;
      gearSize();
      gearLast = performance.now();
      requestAnimationFrame(gearLoop);
    } else {
      gearVisible = false;
      if (gearPodium) gearPodium.setActive(false);
    }
  },
  resize: gearSize,
  setLoadout(loadout) {
    gearLoadout = loadout || { coreSkin: '' };
    if (gearPodium) gearPodium.setLoadout(gearLoadout);
  },
});

// ---------- инвентарь: свой подиум, десять ячеек, пауза вращения ----------
const invCanvas = document.getElementById('invCanvas');
let invPodium = null;
let invRenderer = null;
let inventoryOpen = false;

function invSize() {
  if (!invPodium || !invCanvas) return;
  const r = invCanvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(r.width));
  const h = Math.max(1, Math.round(r.height));
  invRenderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  invRenderer.setSize(w, h, false);
  invPodium.resize(w, h);
}

function invPodiumReady() {
  if (invPodium) return invPodium;
  invRenderer = new THREE.WebGLRenderer({ canvas: invCanvas, antialias: highQuality, alpha: true });
  invRenderer.setClearColor(0x000000, 0);
  invPodium = createPodium(invCanvas, invRenderer, { body: settings.body || 'model' });
  const look = state && state.character ? state.character : { cls: 'guard', weapon: 'sword', eyes: 'forest' };
  invPodium.setLook(look.cls, look.weapon, look.eyes);
  return invPodium;
}

function invLoop() {
  if (!inventoryOpen) return;
  const now = performance.now();
  const dt = Math.min(0.05, (now - (invLoop.last || now)) / 1000);
  invLoop.last = now;
  invPodium.update(dt);
  invPodium.render();
  requestAnimationFrame(invLoop);
}

const inventory = createInventory({
  getState: () => state,
  onEquip: (slotId, itemId) => {
    if (!state) return;
    if (equipItem(state, slotId, itemId)) {
      saveState(state);
      game?.syncEquipment?.();
      const slot = getSlot(slotId);
      ui.toast(itemId ? `Надето: ${slot ? slot.item : 'предмет'}` : 'Предмет снят');
      ui.refresh(state, game?.stats, game?.slimeHp, game?.dashProgress?.() ?? 0);
    }
  },
  onUpgrade: (slotId) => {
    if (!state) return;
    const slot = getSlot(slotId);
    if (buySlot(state, slotId)) {
      saveState(state);
      game?.syncEquipment?.();
      ui.toast(slot ? `${slot.title}: уровень ${state.slots[slotId]}` : 'Ячейка улучшена');
      ui.refresh(state, game?.stats, game?.slimeHp, game?.dashProgress?.() ?? 0);
    } else {
      const lock = slot && (state.level || 1) < slot.unlock;
      ui.toast(lock ? `Ячейка откроется на ${slot.unlock} уровне` : 'Не хватает золота или материалов');
    }
  },
  api: {
    setActive(on) {
      inventoryOpen = !!on;
      if (on) {
        const p = invPodiumReady();
        const look = state && state.character ? state.character : { cls: 'guard', weapon: 'sword', eyes: 'forest' };
        p.setLook(look.cls, look.weapon, look.eyes);
        p.setLoadout(inventory.currentLoadout());
        p.setActive(true);
        invSize();
        requestAnimationFrame(invLoop);
      } else {
        invLoop.last = 0;
        if (invPodium) invPodium.setActive(false);
      }
    },
    setSpin(on) { invPodium?.setSpin(on); },
    resize: invSize,
  },
});
inventory.onOpen(() => {
  const p = invPodium;
  if (p && state) p.setLoadout(inventory.currentLoadout());
  inventory.refresh();
});
window.addEventListener('resize', () => { if (inventoryOpen) invSize(); });


// ---------- камера и кадр ----------
const focus = new THREE.Vector3();
const camOffset = new THREE.Vector3(0, 16, 11);

function applyFraming() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  if (composer) composer.setSize(w, h);
  // на узком экране нижнее меню закрывает низ кадра: сдвигаем картинку вверх
  const portrait = h > w;
  camera.setViewOffset(w, h, 0, portrait ? h * 0.16 : h * 0.06, w, h);
  podium.resize(w, h);
}
window.addEventListener('resize', () => {
  applyFraming();
  if (gearVisible) gearSize();
});
applyFraming();

// ---------- цикл ----------
let last = performance.now();
let uiTimer = 0;
let saveTimer = 0;

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  // экран выбора облика: отдельная сцена-подиум
  if (podium.active) {
    podium.update(dt);
    podium.render();
    requestAnimationFrame(frame);
    return;
  }

  if (game && !inventoryOpen) {
    game.update(dt);
    const sp = game.slime.root.position;
    world.update(sp, dt);

    focus.lerp(sp, 1 - Math.exp(-dt * 6));
    const jitter = game.shake * 0.6;
    camera.position.set(
      focus.x + camOffset.x + (Math.random() - 0.5) * jitter,
      focus.y + camOffset.y,
      focus.z + camOffset.z + (Math.random() - 0.5) * jitter
    );
    camera.lookAt(focus.x, focus.y + 1, focus.z);
  } else {
    world.update(focus, dt);
  }

  if (composer) composer.render();
  else renderer.render(scene, camera);
  ui.updatePopups(camera, dt);

  if (game) {
    ui.setDashProgress(game.dashProgress());
    if (game.dead) ui.setDeathLeft(game.deathLeft);
    uiTimer += dt;
    if (uiTimer > 0.2) {
      uiTimer = 0;
      ui.refresh(state, game.stats, game.slimeHp, game.dashProgress());
    }
    saveTimer += dt;
    if (saveTimer > 3 && !resetting) {
      saveTimer = 0;
      saveState(state);
    }
  }
  requestAnimationFrame(frame);
}

// ---------- старт ----------
const saved = loadState();
if (saved) {
  state = saved;
  startGame();
} else {
  podium.setActive(true);
  ui.showCreate(true);
}
window.addEventListener('beforeunload', () => {
  if (state && !resetting) saveState(state);
});
requestAnimationFrame((t) => {
  last = t;
  frame(t);
});
