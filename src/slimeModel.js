import * as THREE from 'three';
import { createCoreItem, updateCoreItem } from './coreItem.js';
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


// ---------- руки-псевдоподии из вершин самой модели ----------
// Тело тянет участок своей поверхности к кисти: вершинный шейдер смещает точки
// в радиусе R вокруг «плеча» вдоль направления на кисть. Так рука — продолжение
// той же геометрии и того же материала, без отдельных трубок и шариков.
// Те же uniforms получает depth-материал, поэтому тень повторяет форму руки.

const ARM_R = 0.42;         // радиус участка поверхности, который вытягивается
const ARM_POW = 1.8;        // насколько узко сходится псевдоподия к кончику

const ARM_PARS = `
uniform vec3 uArmO1; uniform vec3 uArmD1; uniform float uArmL1; uniform float uArmB1;
uniform vec3 uArmO2; uniform vec3 uArmD2; uniform float uArmL2; uniform float uArmB2;
uniform float uArmR; uniform float uArmP;
float armWeight(vec3 p, vec3 o) {
  return pow(1.0 - smoothstep(0.0, uArmR, distance(p, o)), uArmP);
}
vec3 armShift(vec3 p) {
  vec3 q = p + uArmD1 * (uArmL1 * clamp(armWeight(p, uArmO1) * uArmB1, 0.0, 1.15));
  q += uArmD2 * (uArmL2 * clamp(armWeight(p, uArmO2) * uArmB2, 0.0, 1.15));
  return q;
}
`;

function makeArmUniforms() {
  return {
    uArmO1: { value: new THREE.Vector3() },
    uArmD1: { value: new THREE.Vector3(1, 0, 0) },
    uArmL1: { value: 0 },
    uArmB1: { value: 1 },
    uArmO2: { value: new THREE.Vector3() },
    uArmD2: { value: new THREE.Vector3(-1, 0, 0) },
    uArmL2: { value: 0 },
    uArmB2: { value: 1 },
    uArmR: { value: ARM_R },
    uArmP: { value: ARM_POW },
  };
}

// ---------- течение тела: слизень ползёт накатами ----------
// Верх тела уходит вперёд раньше, низ оттягивается назад и догоняет — как у слизня
// или осьминога. Делаем это в вершинном шейдере: смещение зависит от высоты вершины,
// поэтому «рёбрышки» идут быстрее основания, а не вся модель целиком.
// p — координаты в локальном пространстве модели (поза привязки), до скелета.

const FLOW_PARS = `
uniform vec3 uFlowDir;   // направление движения в локальных координатах
uniform float uFlowAmp;  // 0..1: насколько сильно тело течёт
uniform float uFlowPh;   // фаза волны, радианы
uniform float uFlowLag;  // предельная оттяжка низа назад (локальные единицы)
uniform float uFlowH;    // высота тела
uniform float uFlowY0;   // низ тела

// высота вершины: 0 — основание, 1 — макушка
float flowH(vec3 p) {
  return clamp((p.y - uFlowY0) / max(uFlowH, 0.0001), 0.0, 1.0);
}

vec3 flowShift(vec3 p) {
  if (uFlowAmp < 0.002) return p;
  // возле кисти тело не течёт: кончик псевдоподии держится за рукоять
  float grip = clamp(armWeight(position, uArmO1) * uArmB1 + armWeight(position, uArmO2) * uArmB2, 0.0, 1.0);
  float amp = uFlowAmp * (1.0 - grip);
  if (amp < 0.002) return p;
  float h = flowH(p);
  float along = dot(p.xz, uFlowDir.xz);
  // волна бежит по телу снизу вверх: макушка приходит раньше, основание догоняет
  float wave = sin(uFlowPh - h * 2.7 + along * 1.1);
  // низ оттягивается назад, причём рывками: 0.24..1 от предела
  float lag = amp * uFlowLag * (1.0 - h) * (0.62 + 0.38 * wave);
  vec3 q = p - uFlowDir * lag;
  // перед вытягивается вперёд, зад подтягивается — тело «перетекает»
  float front = max(along, 0.0);
  float back = min(along, 0.0);
  q += uFlowDir * front * (amp * 0.16 * (0.4 + h));
  q += uFlowDir * back * (amp * 0.1);
  // основание расплющивается, по поверхности бежит мелкая рябь
  q.y *= 1.0 - amp * 0.12 * (1.0 - h);
  q.y += sin(uFlowPh * 1.7 + p.x * 3.1 + p.z * 2.3) * amp * 0.018 * (1.0 - h);
  // по телу снизу вверх поднимается кольцо-вздутие: «рёбрышки» бегут впереди низа
  float ringPos = fract(uFlowPh * 0.13);
  float ringD = (h - ringPos) / 0.17;
  float ring = exp(-ringD * ringD);
  vec2 radial = vec2(p.x, p.z);
  float rl = length(radial);
  q.xz += (radial / max(rl, 0.0001)) * (ring * amp * 0.075);
  return q;
}
`;

function makeFlowUniforms() {
  return {
    uFlowDir: { value: new THREE.Vector3(0, 0, 1) },
    uFlowAmp: { value: 0 },
    uFlowPh: { value: 0 },
    uFlowLag: { value: 0.3 },
    uFlowH: { value: 1.45 },
    uFlowY0: { value: 0 },
  };
}

// material: тело/глянец/румянец. normals: у depth-материала нормалей нет.
// flow: uniforms течения (у лица их нет — лицо не течёт, иначе поедет по лицу).
function patchArmShader(material, uniforms, normals, flow) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    if (flow) Object.assign(shader.uniforms, flow);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + ARM_PARS + (flow ? FLOW_PARS : ''))
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  transformed = armShift(transformed);'
        + (flow ? '\n  transformed = flowShift(transformed);' : '')
      );
    if (normals) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
  float aw1 = armWeight(position, uArmO1) * step(0.0001, uArmL1);
  float aw2 = armWeight(position, uArmO2) * step(0.0001, uArmL2);
  objectNormal = normalize(objectNormal + uArmD1 * aw1 * 0.9 + uArmD2 * aw2 * 0.9 + vec3(1e-4));`
      );
    }
  };
  material.needsUpdate = true;
}

// Навесить на материал чужих деталей те же шейдеры, что у тела: псевдоподию и течение.
// Так шоколадный рукав и пояс едут вместе с рукой и волной, а не висят рядом.
export function attachSkinShader(material, armUniforms, flowUniforms) {
  patchArmShader(material, armUniforms, true, flowUniforms);
  return material;
}

const _flowM = new THREE.Matrix4();
const _flowDir = new THREE.Vector3();

const _vHand = new THREE.Vector3();
const _vHandB = new THREE.Vector3();
const _vOrigin = new THREE.Vector3();
const _vDir = new THREE.Vector3();

// кисть (мировые координаты) -> локальные координаты тела -> uniforms руки
function setArm(uni, which, mesh, worldHand, boost, origin = null) {
  mesh.updateWorldMatrix(true, false); // кисть — из другой ветки сцены, матрицы держим свежими
  const local = mesh.worldToLocal(_vHand.copy(worldHand));
  const side = local.x >= 0 ? 1 : -1;
  // плечо — на боку тела, чуть в сторону кисти по глубине
  if (origin) _vOrigin.copy(origin);
  else _vOrigin.set(0.9 * side, 0.58, THREE.MathUtils.clamp(local.z * 0.35, -0.35, 0.35));
  _vDir.subVectors(local, _vOrigin);
  const len = _vDir.length();
  const o = uni[`uArmO${which}`].value;
  const d = uni[`uArmD${which}`].value;
  if (len < 0.08) {
    uni[`uArmL${which}`].value = 0;
    return;
  }
  o.copy(_vOrigin);
  d.copy(_vDir).divideScalar(_vDir.length());
  uni[`uArmL${which}`].value = len;
  uni[`uArmB${which}`].value = boost;
}

// кадровое обновление рук: кисти -> вершины тела
function updateArms(sl) {
  const uni = sl.armUniforms;
  const mesh = sl.skinMesh;
  if (!uni || !mesh) return;
  setArm(uni, 1, mesh, sl.hand.getWorldPosition(_vHandB), sl.armBoost);
  // Вторая псевдоподия нужна луку: она тянет тетиву. Постоянной второй руки у тела нет —
  // отросток растёт только на натяжении и сразу убирается после спуска.
  const draw = sl.kind === 'bow' ? (sl.s.draw || 0) : 0;
  if (draw > 0.02 && sl.bowNockWorld) {
    setArm(uni, 2, mesh, sl.bowNockWorld, 0.55 + 0.55 * draw, _vDrawOrigin);
  } else {
    uni.uArmL2.value = 0;
  }
}

// ближайшая к плечу точка поверхности: нужна, чтобы кончик руки дошёл до кисти
function nearestSurface(mesh, x) {
  const pos = mesh.geometry.attributes.position;
  let best = Infinity;
  for (let i = 0; i < pos.count; i++) {
    const dx = pos.getX(i) - x;
    const dy = pos.getY(i) - 0.55;
    const dz = pos.getZ(i) - 0.05;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < best) best = d;
  }
  return best;
}

const armFalloff = (d, r = ARM_R) => 1 - THREE.MathUtils.smoothstep(d, 0, r);
// откуда растёт «рука на тетиве»: спереди справа, у самой груди
const _vDrawOrigin = new THREE.Vector3(-0.72, 0.6, 0.45);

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
  const skinMeshes = [];   // тело без лица: сюда вешается псевдоподия и своя тень
  const armUniforms = makeArmUniforms();
  const flowUniforms = makeFlowUniforms();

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
      // лицо едет вместе с телом, иначе на ходу поверхность уходит из-под глаз
      patchArmShader(m, armUniforms, false, flowUniforms);
      return;
    }
    skinMeshes.push(o);
    patchArmShader(o.material, armUniforms, true, flowUniforms);
    if (o.material.name === 'body' || o.material.vertexColors) {
      // своя копия геометрии, иначе перекрасится и общий шаблон
      o.geometry = o.geometry.clone();
      ownedGeos.push(o.geometry);
      if (color !== 'blue') recolorBody(o.geometry, pal);
      bodyMat = o.material;
      bodyMat.emissive = new THREE.Color(pal.body);
      bodyMat.emissiveIntensity = highQuality ? 0.07 : 0.04;
      bodyMat.envMapIntensity = 0.8;
      // ядро внутри видно только сквозь тело: держим лёгкую прозрачность всегда,
      // иначе оболочка прячет его полностью (лица идут отдельными мешами и не мутнеют)
      bodyMat.transparent = true;
      bodyMat.opacity = 0.86;
      bodyMat.depthWrite = true;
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

  // высота тела в локальных координатах: по ней шейдер понимает, где низ, а где верх
  const bodyGeo = skinMeshes[0] ? skinMeshes[0].geometry : null;
  if (bodyGeo) {
    bodyGeo.computeBoundingBox();
    const bb = bodyGeo.boundingBox;
    flowUniforms.uFlowY0.value = bb.min.y;
    flowUniforms.uFlowH.value = Math.max(0.2, bb.max.y - bb.min.y);
    // оттяжка в мировых единицах не должна зависеть от масштаба модели
    flowUniforms.uFlowLag.value = 0.4;
  }

  // тень повторяет вытянутые руки и течение тела: тот же код в depth-материале
  const armDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  patchArmShader(armDepth, armUniforms, false, flowUniforms);
  for (const m of skinMeshes) m.customDepthMaterial = armDepth;

  // рука выходит за габариты меша: держим запас в boundingSphere, иначе её отсечёт фрустум
  for (const m of skinMeshes) {
    if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
    if (m.geometry.boundingSphere) m.geometry.boundingSphere.radius += 1.2;
  }

  // усиление руки: кончик участка должен дойти ровно до кисти, поэтому делим
  // на вес ближайшей к плечу точки поверхности
  const bodyMesh = skinMeshes.find((m) => m.material === bodyMat) || skinMeshes[0];
  const dNear = bodyMesh ? nearestSurface(bodyMesh, 0.9) : 0.15;
  // ближняя к плечу точка поверхности должна доехать до кисти — с запасом на кончик
  const armBoost = 1.06 / Math.pow(Math.max(0.2, armFalloff(dNear)), ARM_POW);

  // Ядро внутри тела: тот же неровный шар, что и в желе (src/coreItem.js), только меньше.
  // Живёт по физике жидкости, скин берётся из ячейки «Ядро».
  const core = new THREE.Group();
  const coreItem = createCoreItem({ art: '', radius: 0.16, color: pal.core, glow: pal.glow });
  core.add(coreItem);
  core.position.set(0, MODEL_HEIGHT * 0.42, 0.02);
  core.userData.basePos = { x: 0, y: MODEL_HEIGHT * 0.42, z: 0.02 };
  core.userData.driftRadius = 0.13;
  holder.add(core);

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
    core,
    coreItem,
    coreArt: '',
    blob,
    mat: bodyMat || armMat,
    mixer,
    actions,
    faceMask,
    faceParts,
    skinMesh: bodyMesh,
    armUniforms,
    flowUniforms,
    armBoost,
    armDepth,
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
      flowAmp: 0,   // сглаженная сила течения
      flowPh: 0,    // фаза волны ползания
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
    armDepth.dispose();
  };
  createWeaponRig(sl, pivot, armMat, {
    arms: false,                  // руки тянем из вершин тела, а не трубками
    rigY: 0.55,
    rigScale: 0.9,
    reach: 0.95,
    poseScale: [0.85, 0.6, 0.9],
    handYOffset: 0.3,
    anchor: 0.5,
    anchorY: 0.15,
    anchorZ: 0.04,
    idle2: [-1.05, 0.35, 0.15],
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

  // ---- ползание: тело перетекает вперёд накатами ----
  // Сила течения тянется за скоростью, волна бежит по телу снизу вверх.
  // На ходу накат приходится примерно на каждый шаг, в покое тело замирает.
  const flow = sl.flowUniforms;
  const flowTarget = Math.min(1, s.speed / 6.5);
  s.flowAmp = THREE.MathUtils.lerp(s.flowAmp, flowTarget, 1 - Math.exp(-dt * 5));
  s.flowPh += dt * (1.2 + s.flowAmp * 7.5);
  if (flow) {
    flow.uFlowAmp.value = s.flowAmp;
    flow.uFlowPh.value = s.flowPh;
    if (s.flowAmp > 0.02 && sl.skinMesh) {
      // направление движения переводим в локальные координаты тела
      sl.skinMesh.updateWorldMatrix(true, false);
      _flowM.copy(sl.skinMesh.matrixWorld).invert();
      _flowDir.set(vel.x, 0, vel.z).transformDirection(_flowM);
      if (_flowDir.lengthSq() > 1e-6) flow.uFlowDir.value.copy(_flowDir);
    }
  }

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

  // вся модель чуть отстаёт и догоняет: низ тянется за точкой движения
  const surge = Math.sin(s.flowPh - 0.6) * 0.1 * s.flowAmp;
  const dir = flow ? flow.uFlowDir.value : null;
  sl.holder.position.x = dir ? -dir.x * surge : 0;
  sl.holder.position.z = dir ? -dir.z * surge : 0;
  // лёгкое вихляние корпуса: ползёт не по рельсам, а «переваливается»
  sl.holder.rotation.y = Math.sin(s.flowPh * 0.5) * 0.05 * s.flowAmp;
  sl.holder.rotation.x = Math.sin(s.flowPh * 0.5 + 1.2) * 0.035 * s.flowAmp;

  // наклон при движении: тело подаётся вперёд
  const lean = Math.min(s.speed, 8) / 8;
  sl.pivot.rotation.x = THREE.MathUtils.lerp(sl.pivot.rotation.x, lean * 0.1 * (vel.z > 0 ? -1 : 1), 0.15);
  sl.pivot.rotation.z = THREE.MathUtils.lerp(sl.pivot.rotation.z, -lean * 0.07 * Math.sign(vel.x || 0), 0.15);

  // тень
  sl.blob.scale.setScalar(1 + Math.min(s.speed, 8) * 0.03 - hop * 0.6);
  sl.blob.material.opacity = 0.7 - s.squash * 0.12;

  // оружие: покачивание в покое, дуга/выпад в атаке
  updateWeaponRig(sl, dt, t);
  // руки-псевдоподии тянутся из тела к кистям
  updateArms(sl);

  // вспышка урона: подсвечиваем тело
  if (sl.mat && sl.mat.emissive) {
    sl.mat.emissive.copy(sl._bodyColor).lerp(sl._flashColor, s.flash);
    sl.mat.emissiveIntensity = 0.07 + s.flash * 1.1;
  }
}
