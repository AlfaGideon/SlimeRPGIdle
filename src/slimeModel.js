import * as THREE from 'three';
import { getModel } from './assets.js';
import { makeBlobShadow } from './blob.js';
import { PALETTE, EYE_STYLES } from './looks.js';
import { createWeaponRig, updateWeaponRig, idlePose } from './weapons.js';

// Тело слизня из готовой модели public/models/blue_slime.glb.
// В модели:
//  • BodyMesh — тело (цвет в COLOR_0), глянец и румянец отдельными примитивами;
//  • группы face_* — лица: idle/happy/closed/strain, брови, слёзы, рты. В клипах они
//    включаются через scale (0 — спрятано, 1 — показано), поэтому лицо мы выставляем сами:
//    так смена выражения не «мигает» при кроссфейде клипов;
//  • клипы idle, happy, eat, sleep, sad, angry, pull, fly, fire двигают только тело:
//    squash тела (Body.scale) и подскок/наклон (Slime_slime_blue.position).
// Всё остальное — как у желе: root/pivot, оружие из src/weapons.js, тень, классная палитра.

const ONE_SHOT = new Set(['happy', 'eat', 'angry', 'sad', 'pull', 'fire', 'fly']);
const MODEL_HEIGHT = 1.45;   // высота слизня в игре (единицы мира)
const GROUND_SINK = 0.03;    // слегка утапливаем тело в землю: слизень «расплывается»

// Цвет радужки у модели подкрашивается стилем глаз из выбора персонажа.
const isIrisGray = (c) => {
  const max = Math.max(c.r, c.g, c.b);
  const min = Math.min(c.r, c.g, c.b);
  return max - min < 0.06 && c.r > 0.08 && c.r < 0.45;
};

// Перекраска тела под палитру класса: берём яркость исходных вершинных цветов
// и растягиваем её на градиент класса — затенение модели сохраняется.
function recolorBody(geo, pal) {
  const attr = geo.attributes.color;
  if (!attr) return;
  const dark = new THREE.Color(pal.body).multiplyScalar(0.5);
  const mid = new THREE.Color(pal.body);
  const light = new THREE.Color(pal.body).lerp(new THREE.Color(0xffffff), 0.8);
  const tmp = new THREE.Color();
  for (let i = 0; i < attr.count; i++) {
    const r = attr.getX(i), g = attr.getY(i), b = attr.getZ(i);
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const t = THREE.MathUtils.clamp((luma - 0.45) / 0.5, 0, 1);
    if (t < 0.6) tmp.copy(dark).lerp(mid, t / 0.6);
    else tmp.copy(mid).lerp(light, (t - 0.6) / 0.4);
    attr.setXYZ(i, tmp.r, tmp.g, tmp.b);
  }
  attr.needsUpdate = true;
}

export function createModelSlime({ highQuality = true, color = 'blue', eyeStyle = 'forest' } = {}) {
  const src = getModel('blueSlime');
  if (!src || !src.scene) return null;
  const pal = PALETTE[color] || PALETTE.blue;

  const root = new THREE.Group();
  const pivot = new THREE.Group();
  root.add(pivot);
  const holder = new THREE.Group(); // squash/подскок поверх анимаций клипов
  pivot.add(holder);

  const model = src.scene.clone(true);
  holder.add(model);

  const faceParts = []; // { obj, key }
  const ownedGeos = []; // геометрия, склонированная под перекраску: её освобождаем при dispose
  const tint = (mat, hex) => {
    mat.color = new THREE.Color(hex);
    mat.needsUpdate = true;
  };
  const iris = new THREE.Color((EYE_STYLES[eyeStyle] || EYE_STYLES.forest).iris);
  let bodyMat = null;

  model.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = false;
    o.material = o.material.clone();
    const isFace = o.name.startsWith('face_') || (o.parent && o.parent.name && o.parent.name.startsWith('face_'));
    o.castShadow = !isFace;
    o.receiveShadow = false;

    if (isFace) {
      // лица — наклейки на поверхности: смещаем их к камере, чтобы не спорили с телом
      const m = o.material;
      m.polygonOffset = true;
      m.polygonOffsetFactor = -1;
      m.polygonOffsetUnits = -1;
      if (isIrisGray(m.color)) tint(m, iris);
      return;
    }
    if (o.material.name === 'body' || o.material.vertexColors) {
      // своя копия геометрии, иначе перекрасится и общий шаблон
      o.geometry = o.geometry.clone();
      ownedGeos.push(o.geometry);
      if (color !== 'blue') recolorBody(o.geometry, pal);
      bodyMat = o.material;
      bodyMat.emissive = new THREE.Color(pal.body);
      bodyMat.emissiveIntensity = highQuality ? 0.07 : 0.04;
      bodyMat.envMapIntensity = 0.8;
    }
  });

  // группы лиц: показываем только нужные
  model.traverse((o) => {
    const name = o.name || '';
    let key = null;
    if (name.startsWith('face_')) key = name.slice(5);
    else if (o.parent && o.parent.name && o.parent.name.startsWith('face_')) return; // меш внутри группы
    if (!key) return;
    o.visible = false;
    faceParts.push({ obj: o, key });
  });

  // клипы: тело отдельно, лица — картой видимости
  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  const faceMask = {};
  for (const clip of src.animations) {
    const bodyTracks = [];
    const visible = new Set();
    for (const track of clip.tracks) {
      if (track.name.includes('face_')) {
        const key = track.name.split('.')[0].slice(5);
        if (track.values && track.values.some((v) => v > 0.5)) visible.add(key);
      } else {
        bodyTracks.push(track);
      }
    }
    const bodyClip = new THREE.AnimationClip(clip.name, clip.duration, bodyTracks);
    actions[clip.name] = mixer.clipAction(bodyClip);
    faceMask[clip.name] = visible;
  }
  // в клипе fire генератор включил все глаза сразу — оставляем напряжение и открытый рот
  if (faceMask.fire) faceMask.fire = new Set(['eyes_strain', 'brows_angry', 'mouth_open']);

  // масштаб под игру и опора на землю
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const k = MODEL_HEIGHT / Math.max(0.001, box.max.y - box.min.y);
  model.scale.setScalar(k);
  model.updateMatrixWorld(true);
  const box2 = new THREE.Box3().setFromObject(model);
  model.position.y -= box2.min.y + GROUND_SINK;

  const blob = makeBlobShadow(3.6);
  root.add(blob);

  // руки-псевдоподии и оружие: тот же риг, что у желе, но посажен под размер модели
  const armMat = new THREE.MeshPhysicalMaterial({
    color: pal.body,
    roughness: 0.26,
    metalness: 0,
    clearcoat: 0.8,
    clearcoatRoughness: 0.18,
    emissive: new THREE.Color(pal.body),
    emissiveIntensity: highQuality ? 0.06 : 0.03,
  });

  const sl = {
    isModel: true,
    eyeStyle,
    pal,
    root,
    pivot,
    holder,
    model,
    body: model,     // по нему подиум считает высоту и ловит касания
    skirt: null,
    blob,
    mat: bodyMat || armMat,
    mixer,
    actions,
    faceMask,
    faceParts,
    s: {
      phase: Math.random() * Math.PI * 2,
      thrust: 0,
      squash: 0,
      flash: 0,
      attackT: 0,
      attackDur: 0.42,
      blinkT: 0,
      nextBlink: 2 + Math.random() * 3,
      speed: 0,
      aim: 0,
      style: 'melee',
      combo: 0,
      draw: 0,
      yaw: 0,
      pose: idlePose('sword'),
      clip: null,
      mood: null,
      moodT: 0,
      idleT: 0,
      wob: 0,
      wobV: 0,
    },
  };
  sl._bodyColor = new THREE.Color(pal.body);
  sl._flashColor = new THREE.Color(0xff6a5a);
  // модель шире желе: кисть и вторая рука вынесены за край тела (радиус ~1.45)
  // освобождение своих ресурсов: тело пересобирается при смене облика/глаз
  sl.dispose = () => {
    for (const g of ownedGeos) g.dispose();
    model.traverse((o) => {
      if (o.isMesh && o.material && o.material.dispose) o.material.dispose();
    });
    armMat.dispose();
  };
  createWeaponRig(sl, pivot, armMat, {
    rigY: 0.55,
    rigScale: 0.9,
    reach: 1.0,
    anchor: 0.5,
    anchorY: 0.15,
    anchorZ: 0.04,
    idle2: [-2.0, 0.4, 0.2],
  });
  return sl;
}

// ---------- анимация: клип по состоянию игры ----------

function playClip(sl, name) {
  const s = sl.s;
  if (s.clip === name) return;
  const next = sl.actions[name];
  if (!next) return;
  const prev = s.clip ? sl.actions[s.clip] : null;
  const once = ONE_SHOT.has(name);
  next.reset();
  next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
  next.clampWhenFinished = once;
  next.setEffectiveTimeScale(name === 'idle' && s.speed > 0.3 ? 1.7 : 1);
  next.setEffectiveWeight(1).fadeIn(0.14).play();
  if (prev && prev !== next) prev.fadeOut(0.14);
  s.clip = name;
}

function applyFace(sl, blink) {
  const s = sl.s;
  let mask = sl.faceMask[s.clip] || sl.faceMask.idle;
  if (blink && mask.has('eyes_normal')) {
    mask = new Set(mask);
    mask.delete('eyes_normal');
    mask.add('eyes_closed');
  }
  for (const f of sl.faceParts) {
    const on = mask.has(f.key);
    if (f.obj.visible !== on) f.obj.visible = on;
  }
}

// Реакция на удар/тычок: пружина объёма + выражение
export function modelPoke(sl, worldPoint, strength = 1) {
  const s = sl.s;
  s.wobV += 3.2 * strength;
  s.mood = Math.random() < 0.55 ? 'happy' : 'angry';
  s.moodT = 0.75;
  void worldPoint;
}

// Слизень замахивается: у модели есть клип pull (напряжение + злой рот)
export function modelAttack(sl) {
  const s = sl.s;
  s.attackDur = Math.max(0.2, s.attackT);
  s.wobV += 0.5;
}

const MOOD_TIME = { happy: 1.2, angry: 0.85, sad: 2.6, eat: 1.6, fly: 0.45 };
export function modelMood(sl, mood) {
  const s = sl.s;
  if (!MOOD_TIME[mood]) return;
  s.mood = mood;
  s.moodT = MOOD_TIME[mood];
}

export function updateModelSlime(sl, dt, t, vel) {
  const s = sl.s;
  s.attackT = Math.max(0, s.attackT - dt);
  s.squash *= Math.exp(-dt * 9);
  s.flash = Math.max(0, s.flash - dt * 3);
  s.moodT = Math.max(0, s.moodT - dt);
  s.speed = Math.hypot(vel.x, vel.z);
  const moving = s.speed > 0.3;

  // idle-таймер: долго без дела — слизень засыпает
  if (moving || s.attackT > 0 || s.moodT > 0) s.idleT = 0;
  else s.idleT += dt;

  // пульсация тела (в такт движению чаще)
  s.phase += dt * (moving ? 5.0 : 2.8);
  const beat = Math.sin(s.phase);
  s.thrust = THREE.MathUtils.lerp(s.thrust, Math.max(0, -beat), 0.25);

  // пружина объёма: сжали — колышется и возвращается
  s.wobV += (-46 * s.wob - 8 * s.wobV) * dt;
  s.wob = THREE.MathUtils.clamp(s.wob + s.wobV * dt, -1.2, 1.2);

  // клип по состоянию
  let want = 'idle';
  if (s.attackT > 0) want = 'pull';
  else if (s.moodT > 0 && s.mood) want = s.mood;
  else if (s.idleT > 20) want = 'sleep';
  playClip(sl, want);
  // атака: клип pull растягиваем на длину замаха, чтобы попадание совпало с анимацией
  if (want === 'pull') {
    const a = sl.actions.pull;
    if (a) a.setEffectiveTimeScale(0.6 / s.attackDur);
  }
  sl.mixer.update(dt);

  // моргание только в покое, когда лицо обычное
  let blink = false;
  if (want === 'idle') {
    s.nextBlink -= dt;
    if (s.nextBlink <= 0) {
      s.blinkT = 0.12;
      s.nextBlink = 2.5 + Math.random() * 3.5;
    }
    s.blinkT = Math.max(0, s.blinkT - dt);
    blink = s.blinkT > 0;
  }
  applyFace(sl, blink);

  // squash: пульс, удар (squash) и пружина (wob)
  const w = s.wob;
  const pulse = s.thrust * 0.5 + s.squash * 0.45;
  sl.holder.scale.set(
    1 + w * 0.35 + pulse * 0.12,
    1 - w * 0.42 - pulse * 0.16,
    1 + w * 0.35 + pulse * 0.12
  );
  // подскок при движении + дрожь при ударе
  const hop = moving ? Math.abs(Math.sin(s.phase)) * 0.16 * Math.min(1, s.speed / 6) : 0;
  sl.holder.position.y = hop - Math.abs(w) * 0.05;

  // наклон при движении: тело подаётся вперёд
  const lean = Math.min(s.speed, 8) / 8;
  sl.pivot.rotation.x = THREE.MathUtils.lerp(sl.pivot.rotation.x, lean * 0.1 * (vel.z > 0 ? -1 : 1), 0.15);
  sl.pivot.rotation.z = THREE.MathUtils.lerp(sl.pivot.rotation.z, -lean * 0.07 * Math.sign(vel.x || 0), 0.15);

  // тень
  sl.blob.scale.setScalar(1 + Math.min(s.speed, 8) * 0.03 - hop * 0.6);
  sl.blob.material.opacity = 0.7 - s.squash * 0.12;

  // оружие: покачивание в покое, дуга/выпад в атаке
  updateWeaponRig(sl, dt, t);

  // вспышка урона: подсвечиваем тело
  if (sl.mat && sl.mat.emissive) {
    sl.mat.emissive.copy(sl._bodyColor).lerp(sl._flashColor, s.flash);
    sl.mat.emissiveIntensity = 0.07 + s.flash * 1.1;
  }
}
