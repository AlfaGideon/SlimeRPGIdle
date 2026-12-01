import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { createWorld } from './world.js';
import { Game } from './game.js';
import { createUI } from './ui.js';
import { SAVE_KEY, buy, loadState, newState, offlineGold, saveState } from './state.js';

// ---------- рендер ----------
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 400);
const world = createWorld(scene);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.35, 0.5, 0.85);
composer.addPass(bloom);
composer.addPass(new OutputPass());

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
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

// ---------- интерфейс и игра ----------
let game = null;
const ui = createUI({
  onBuy: (id) => {
    if (buy(state, id)) saveState(state);
    ui.refresh(state, game.stats, game.slimeHp);
  },
  onReset: () => {
    localStorage.removeItem(SAVE_KEY);
    location.reload();
  },
});

game = new Game({ scene, camera, state, ui, keys });

const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const ndc = new THREE.Vector2();
const hitPoint = new THREE.Vector3();
canvas.addEventListener('pointerdown', (e) => {
  ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  if (raycaster.ray.intersectPlane(groundPlane, hitPoint)) game.setTarget(hitPoint);
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

// ---------- камера ----------
const focus = new THREE.Vector3();
const camOffset = new THREE.Vector3(0, 22, 15); // сверху и немного сзади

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

  composer.render();
  ui.updatePopups(camera, dt);

  uiTimer += dt;
  if (uiTimer > 0.2) {
    uiTimer = 0;
    ui.refresh(state, game.stats, game.slimeHp);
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
ui.refresh(state, game.stats, game.slimeHp);
requestAnimationFrame((t) => {
  last = t;
  frame(t);
});
