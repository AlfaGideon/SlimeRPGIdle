import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createWorld } from './world.js';
import { Game } from './game.js';
import { createUI } from './ui.js';
import {
  SAVE_KEY, buy, loadState, newState, offlineGold, saveState, loadSettings, saveSettings,
} from './state.js';

const settings = loadSettings();
const highQuality = settings.quality === 'high';

// ---------- рендер ----------
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: highQuality });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, highQuality ? 2 : 1.25));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = highQuality ? THREE.PCFSoftShadowMap : THREE.BasicShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
// окружение с отражениями даёт объём желе и блеск металла
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 400);
const world = createWorld(scene);

let composer = null;
let bloom = null;
if (highQuality) {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.3, 0.5, 0.85);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
}

// ---------- состояние и офлайн-доход ----------
const saved = loadState();
const state = saved || newState();
let offlineMsg = null;
if (saved) {
  const seconds = (Date.now() - saved.lastSeen) / 1000;
  if (seconds > 60) {
    const gain = offlineGold(state, seconds);
    if (gain > 0) {
      state.gold += gain;
      const hours = Math.min(4, seconds / 3600).toFixed(1);
      offlineMsg = `Слизень охотился ${hours} ч без тебя: +${gain.toLocaleString('ru-RU')} 🪙`;
    }
  }
}

// ---------- ввод ----------
const keys = new Set();
const MOVE_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
window.addEventListener('keydown', (e) => {
  if (MOVE_CODES.has(e.code)) {
    e.preventDefault();
    keys.add(e.code);
  }
  if (e.code === 'Space' && !e.repeat) {
    e.preventDefault();
    game.dash();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

// ---------- интерфейс и игра ----------
let game = null;
const ui = createUI({
  onBuy: (id) => {
    if (buy(state, id)) saveState(state);
    ui.refresh(state, game.stats, game.slimeHp, game.dashProgress());
  },
  onReset: () => {
    localStorage.removeItem(SAVE_KEY);
    location.reload();
  },
  onDash: () => game.dash(),
  onSettings: (patch) => {
    const qualityChanged = patch.quality !== undefined && patch.quality !== settings.quality;
    Object.assign(settings, patch);
    saveSettings(settings);
    ui.syncSettings(settings);
    // качество влияет на материалы и постобработку: проще перезапустить страницу
    if (qualityChanged) location.reload();
  },
});
ui.syncSettings(settings);

game = new Game({ scene, camera, state, ui, keys, settings });

const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const ndc = new THREE.Vector2();
const hitPoint = new THREE.Vector3();
canvas.addEventListener('pointerdown', (e) => {
  ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  if (raycaster.ray.intersectPlane(groundPlane, hitPoint)) game.setTarget(hitPoint);
});

// ---------- камера и кадр ----------
const focus = new THREE.Vector3();
const camOffset = new THREE.Vector3(0, 22, 15);

function applyFraming() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  if (composer) composer.setSize(w, h);
  // на узком экране нижнее меню закрывает низ кадра: сдвигаем картинку вверх,
  // чтобы слизень оказывался в видимой части
  const portrait = h > w;
  camera.setViewOffset(w, h, 0, portrait ? h * 0.16 : h * 0.06, w, h);
}
window.addEventListener('resize', applyFraming);
applyFraming();

// ---------- цикл ----------
let last = performance.now();
let uiTimer = 0;
let saveTimer = 0;

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  game.update(dt);
  const sp = game.slime.root.position;
  world.update(sp);

  focus.lerp(sp, 1 - Math.exp(-dt * 6));
  const jitter = game.shake * 0.6;
  camera.position.set(
    focus.x + camOffset.x + (Math.random() - 0.5) * jitter,
    focus.y + camOffset.y,
    focus.z + camOffset.z + (Math.random() - 0.5) * jitter
  );
  camera.lookAt(focus.x, focus.y + 1, focus.z);

  if (composer) composer.render();
  else renderer.render(scene, camera);
  ui.updatePopups(camera, dt);

  uiTimer += dt;
  if (uiTimer > 0.2) {
    uiTimer = 0;
    ui.refresh(state, game.stats, game.slimeHp, game.dashProgress());
  }
  saveTimer += dt;
  if (saveTimer > 3) {
    saveTimer = 0;
    saveState(state);
  }
  requestAnimationFrame(frame);
}

window.addEventListener('beforeunload', () => saveState(state));
saveState(state);
if (offlineMsg) ui.toast(offlineMsg);
ui.refresh(state, game.stats, game.slimeHp, game.dashProgress());
requestAnimationFrame((t) => {
  last = t;
  frame(t);
});
