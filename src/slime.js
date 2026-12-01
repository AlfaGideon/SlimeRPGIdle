import * as THREE from 'three';

// Живой слизень-медуза: мягкое тело с бахромой внизу, ритмичная пульсация,
// толчки при движении, плоские глаза на поверхности и оружие в «руке».

const PALETTE = {
  green: { body: 0x4fae6a, core: 0xd9f7d0, glow: 0x9be8a0 },
  amber: { body: 0xc7893a, core: 0xfff0c2, glow: 0xffc765 },
  violet: { body: 0x7e5bb8, core: 0xefe1ff, glow: 0xc49bff },
};

function makeBlobTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(10,20,10,0.6)');
  grad.addColorStop(0.6, 'rgba(10,20,10,0.25)');
  grad.addColorStop(1, 'rgba(10,20,10,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Плоский глаз: белый диск с зрачком, лежит на поверхности тела
function makeFlatEye(color) {
  const eye = new THREE.Group();
  const white = new THREE.Mesh(
    new THREE.CircleGeometry(0.17, 24),
    new THREE.MeshBasicMaterial({ color: 0xf2efe0 })
  );
  const pupil = new THREE.Mesh(
    new THREE.CircleGeometry(0.085, 20),
    new THREE.MeshBasicMaterial({ color })
  );
  pupil.position.z = 0.002;
  eye.add(white, pupil);
  return eye;
}

export function createSlime({ highQuality, color = 'green' }) {
  const pal = PALETTE[color] || PALETTE.green;
  const root = new THREE.Group();
  const pivot = new THREE.Group();
  root.add(pivot);

  // Тело: сфера с основанием на земле (центр тела на y=1)
  const geo = new THREE.SphereGeometry(1, 60, 44);
  geo.translate(0, 1, 0);
  const base = Float32Array.from(geo.attributes.position.array);

  const mat = new THREE.MeshPhysicalMaterial({
    color: pal.body,
    roughness: 0.25,
    metalness: 0,
    transmission: highQuality ? 0.65 : 0,
    thickness: 1.2,
    ior: 1.33,
    attenuationColor: new THREE.Color(pal.body).multiplyScalar(0.6),
    attenuationDistance: 0.9,
    clearcoat: 0.8,
    clearcoatRoughness: 0.15,
    specularIntensity: 0.6,
    transparent: !highQuality,
    opacity: highQuality ? 1 : 0.9,
    emissive: pal.body,
    emissiveIntensity: 0.12,
  });
  const body = new THREE.Mesh(geo, mat);
  body.castShadow = true;
  pivot.add(body);

  // Внутреннее ядро и пузыри: тусклое свечение, без связи с глазами
  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.26, 3),
    new THREE.MeshStandardMaterial({ color: pal.core, emissive: pal.glow, emissiveIntensity: 0.9, roughness: 0.4 })
  );
  core.position.set(0, 0.9, 0);
  pivot.add(core);

  const bubbleGeo = new THREE.SphereGeometry(1, 10, 8);
  const bubbleMat = new THREE.MeshStandardMaterial({
    color: pal.core, emissive: pal.glow, emissiveIntensity: 0.3,
    transparent: true, opacity: 0.4, roughness: 0.2,
  });
  const bubbles = [];
  for (let i = 0; i < 5; i++) {
    const m = new THREE.Mesh(bubbleGeo, bubbleMat);
    m.scale.setScalar(0.06 + Math.random() * 0.06);
    pivot.add(m);
    bubbles.push({ m, a: Math.random() * Math.PI * 2, r: 0.3 + Math.random() * 0.3, y: 0.5 + Math.random() * 0.8, spd: 0.4 + Math.random() * 0.5 });
  }

  // Глаза: плоские диски на поверхности тела, прикреплены к телу (pivot)
  const eyes = [];
  const eyeDirs = [new THREE.Vector3(-0.38, 0.28, 0.88).normalize(), new THREE.Vector3(0.38, 0.28, 0.88).normalize()];
  for (let i = 0; i < eyeDirs.length; i++) {
    const eye = makeFlatEye(0x1a1f14);
    eye.renderOrder = 5;
    pivot.add(eye);
    eyes.push(eye);
  }

  // Оружие в «руке»: создаётся снаружи через setWeapon
  // рука с оружием: вращается вокруг центра тела, оружие смотрит вперёд (+z)
  const weaponArm = new THREE.Group();
  weaponArm.position.set(0, 1.0, 0);
  pivot.add(weaponArm);
  const weaponBody = new THREE.Group();
  weaponBody.rotation.x = Math.PI / 2; // ось оружия из +y в +z
  weaponBody.position.z = 0.9;         // рукоять на краю тела
  weaponArm.add(weaponBody);

  const blob = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 3.2),
    new THREE.MeshBasicMaterial({ map: makeBlobTexture(), transparent: true, depthWrite: false })
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.03;
  root.add(blob);

  return {
    root, pivot, body, geo, base, mat, core, bubbles, eyes, eyeDirs, blob, weaponArm, weaponBody,
    pal,
    s: {
      phase: Math.random() * Math.PI * 2, // фаза пульсации
      thrust: 0,                          // 0..1: сила толчка (пиковое сжатие)
      ox: 0, oz: 0, vx: 0, vz: 0,         // запаздывание желе
      squash: 0,                          // удар
      flash: 0,                           // вспышка урона
      attackT: 0,                         // анимация взмаха
      blinkT: 0, nextBlink: 2 + Math.random() * 3,
      speed: 0,
      aim: 0,
      style: 'melee',
    },
  };
}

// Меш оружия. kind: sword | spear | bow | staff
export function setWeapon(sl, kind) {
  sl.weaponBody.clear();
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2a, roughness: 0.8 });
  const steel = new THREE.MeshStandardMaterial({ color: 0xbfc7cf, roughness: 0.3, metalness: 0.8 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.4, metalness: 0.6 });
  const add = (geo, m, x, y, z, rz = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.z = rz;
    mesh.castShadow = true;
    sl.weaponBody.add(mesh);
    return mesh;
  };
  if (kind === 'sword') {
    add(new THREE.BoxGeometry(0.1, 1.1, 0.06), steel, 0, 0.55, 0);
    add(new THREE.BoxGeometry(0.34, 0.07, 0.08), gold, 0, 0.02, 0);
    add(new THREE.CylinderGeometry(0.04, 0.04, 0.3, 8), wood, 0, -0.14, 0);
  } else if (kind === 'spear') {
    add(new THREE.CylinderGeometry(0.035, 0.035, 2.0, 8), wood, 0, 0.9, 0);
    add(new THREE.ConeGeometry(0.09, 0.3, 6), steel, 0, 2.05, 0);
  } else if (kind === 'bow') {
    const arc = add(new THREE.TorusGeometry(0.55, 0.035, 8, 24, Math.PI), wood, 0, 0.5, 0, Math.PI / 2);
    arc.rotation.z = -Math.PI / 2;
    add(new THREE.CylinderGeometry(0.01, 0.01, 1.0, 4), steel, 0, 0.5, 0.0);
  } else if (kind === 'staff') {
    add(new THREE.CylinderGeometry(0.04, 0.05, 1.8, 8), wood, 0, 0.8, 0);
    const orb = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.16, 2),
      new THREE.MeshStandardMaterial({ color: sl.pal.glow, emissive: sl.pal.glow, emissiveIntensity: 1.4, roughness: 0.3 })
    );
    orb.position.set(0, 1.8, 0);
    sl.weaponBody.add(orb);
  }
}


// ---------- мягкое тело: масса-пружина ----------
// Каждая вершина — частица. Соседние связаны пружинами, есть возврат к форме (актуатор
// пульсации), сглаживание изгиба и инерция от ускорения. Пульсация — сила, которая
// распространяется по телу с запаздыванием, поэтому выглядит как живая жидкость, а не надувание.

const SEG_W = 60;
const SEG_H = 44;
const HALF_STEP = 1 / 120;

function buildSoftBody(sl) {
  const N = sl.geo.attributes.position.count;
  const rest = sl.base;
  const pos = Float32Array.from(rest);
  const vel = new Float32Array(N * 3);
  const W1 = SEG_W + 1;
  const nb = [];
  for (let iy = 0; iy <= SEG_H; iy++) {
    for (let ix = 0; ix <= SEG_W; ix++) {
      const idx = iy * W1 + ix;
      const list = [];
      const left = iy * W1 + ((ix - 1 + SEG_W) % SEG_W);
      const right = iy * W1 + ((ix + 1) % SEG_W);
      list.push(left, right);
      if (iy > 0) list.push((iy - 1) * W1 + ix);
      if (iy < SEG_H) list.push((iy + 1) * W1 + ix);
      nb.push(list);
      void idx;
    }
  }
  // связи для пружин: исходная длина (rest-разность) считается в шаге
  sl.sb = { pos, vel, nb, N, lastVel: new THREE.Vector3() };

  // глаза приклеиваются к конкретным вершинам поверхности
  const center = new THREE.Vector3(0, 1, 0);
  sl.eyeVerts = sl.eyeDirs.map((d) => {
    let best = 0;
    let bestDot = -2;
    for (let i = 0; i < N; i++) {
      const v = new THREE.Vector3(rest[i * 3] - center.x, rest[i * 3 + 1] - center.y, rest[i * 3 + 2] - center.z).normalize();
      const dot = v.dot(d);
      if (dot > bestDot) {
        bestDot = dot;
        best = i;
      }
    }
    return best;
  });
}

function stepSoftBody(sl, h, t, beat, squash, accel) {
  const { pos, vel, nb, N } = sl.sb;
  const rest = sl.base;
  const K_SHAPE = 46;   // возврат к форме (актуатор)
  const K_EDGE = 26;    // упругость связей
  const K_BEND = 22;    // сглаживание изгиба (без складок)
  const DAMP = 4.5;     // вязкость
  const INERTIA = 0.9;  // запаздывание от ускорения

  for (let i = 0; i < N; i++) {
    const i3 = i * 3;
    const bx = rest[i3];
    const by = rest[i3 + 1];
    const bz = rest[i3 + 2];
    const py = by - 1;
    const ang = Math.atan2(bz, bx);
    const top = Math.max(0, py);     // верх тела
    const low = Math.max(0, -py);    // низ тела

    // цель актуатора: верх раздувается при расслаблении, низ сжимается и толкает
    // волна бежит вверх по куполу с запаздыванием
    const wave = Math.sin(ang * 3 + t * 6 - py * 4) * 0.035 * (1 - low);
    const ty = 1 + py * (1 + 0.2 * beat - 0.25 * squash) + low * 0.12 * Math.max(0, -beat);
    const rxz = 1 - 0.1 * beat - 0.12 * squash + wave;
    const tx = bx * rxz;
    const tz = bz * rxz;

    let fx = -K_SHAPE * (pos[i3] - tx) - DAMP * vel[i3] - INERTIA * accel.x;
    let fy = -K_SHAPE * (pos[i3 + 1] - ty) - DAMP * vel[i3 + 1] - INERTIA * accel.y;
    let fz = -K_SHAPE * (pos[i3 + 2] - tz) - DAMP * vel[i3 + 2] - INERTIA * accel.z;

    // связи и изгиб с соседями
    const list = nb[i];
    let ax = 0, ay = 0, az = 0;
    for (const j of list) {
      const j3 = j * 3;
      ax += pos[j3]; ay += pos[j3 + 1]; az += pos[j3 + 2];
      const dxr = rest[j3] - bx;
      const dyr = rest[j3 + 1] - by;
      const dzr = rest[j3 + 2] - bz;
      fx += K_EDGE * (pos[j3] - pos[i3] - dxr);
      fy += K_EDGE * (pos[j3 + 1] - pos[i3 + 1] - dyr);
      fz += K_EDGE * (pos[j3 + 2] - pos[i3 + 2] - dzr);
    }
    const inv = 1 / list.length;
    fx += K_BEND * (ax * inv - pos[i3]);
    fy += K_BEND * (ay * inv - pos[i3 + 1]);
    fz += K_BEND * (az * inv - pos[i3 + 2]);

    vel[i3] += fx * h;
    vel[i3 + 1] += fy * h;
    vel[i3 + 2] += fz * h;
  }

  // интеграция и опора о землю
  for (let i = 0; i < N; i++) {
    const i3 = i * 3;
    pos[i3] += vel[i3] * h;
    pos[i3 + 1] += vel[i3 + 1] * h;
    pos[i3 + 2] += vel[i3 + 2] * h;
    if (pos[i3 + 1] < 0) {
      pos[i3 + 1] = 0;
      vel[i3 + 1] = Math.max(0, vel[i3 + 1]) * 0.2;
      vel[i3] *= 0.85;
      vel[i3 + 2] *= 0.85;
    }
  }
}

// Ритмичная пульсация медузы + толчки. vel — скорость слизня в мире (x, z).
export function updateSlime(sl, dt, t, vel) {
  const s = sl.s;
  if (!sl.sb) buildSoftBody(sl);
  const moving = Math.hypot(vel.x, vel.z) > 0.3;

  // ритм пульсации: быстрее при движении
  s.phase += dt * (moving ? 5.0 : 2.8);
  const beat = Math.sin(s.phase);
  s.thrust = THREE.MathUtils.lerp(s.thrust, Math.max(0, -beat), 0.25);

  s.speed = Math.hypot(vel.x, vel.z);
  s.squash *= Math.exp(-dt * 9);
  s.flash = Math.max(0, s.flash - dt * 3);
  s.attackT = Math.max(0, s.attackT - dt);

  // ускорение слизня (для инерции желе)
  const accel = new THREE.Vector3(
    (vel.x - sl.sb.lastVel.x) / Math.max(dt, 1e-4),
    0,
    (vel.z - sl.sb.lastVel.z) / Math.max(dt, 1e-4)
  );
  sl.sb.lastVel.set(vel.x, 0, vel.z);
  accel.clampLength(0, 60);

  // физика: несколько подшагов для устойчивости
  const steps = Math.min(4, Math.max(1, Math.ceil(dt / HALF_STEP)));
  const h = dt / steps;
  for (let k = 0; k < steps; k++) stepSoftBody(sl, h, t, beat, s.squash, accel);

  // обновляем вершины меша
  const attr = sl.geo.attributes.position;
  const { pos } = sl.sb;
  for (let i = 0; i < attr.count; i++) {
    attr.setXYZ(i, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  }
  attr.needsUpdate = true;
  sl.geo.computeVertexNormals();
  sl.root.position.y = 0;

  // глаза: лежат на поверхности в выбранной вершине, плоские по нормали
  const normals = sl.geo.attributes.normal;
  const Z = new THREE.Vector3(0, 0, 1);
  const nrm = new THREE.Vector3();
  const blinkNow = s.blinkT > 0 ? 0.1 : 1;
  sl.eyes.forEach((e, i) => {
    const v = sl.eyeVerts[i];
    nrm.set(normals.getX(v), normals.getY(v), normals.getZ(v)).normalize();
    e.position.set(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]).addScaledVector(nrm, 0.05);
    e.quaternion.setFromUnitVectors(Z, nrm);
    e.scale.set(1, blinkNow, 1);
  });

  // ядро и пузыри внутри, с запаздыванием
  sl.core.position.set(-s.ox * 0.5, 0.9 + Math.sin(t * 2) * 0.08, -s.oz * 0.5);
  sl.core.rotation.y += dt * 0.6;
  for (const b of sl.bubbles) {
    b.a += dt * b.spd;
    b.m.position.set(
      -s.ox * 0.3 + Math.cos(b.a) * b.r,
      b.y + Math.sin(t * 1.3 + b.a) * 0.08,
      -s.oz * 0.3 + Math.sin(b.a) * b.r
    );
  }

  // моргание
  s.nextBlink -= dt;
  if (s.nextBlink <= 0) {
    s.blinkT = 0.14;
    s.nextBlink = 2 + Math.random() * 3;
  }
  s.blinkT = Math.max(0, s.blinkT - dt);

  // оружие: покачивание и взмах при атаке
  // оружие: идёт за целью; при ударе делает дугу (меч) или выпад (копьё)
  const p = s.attackT > 0 ? 1 - s.attackT / 0.3 : 1;
  let arm = s.aim * 0.9 + Math.sin(t * 1.6) * 0.06;
  let reach = 0.9;
  if (s.attackT > 0) {
    if (s.style === 'melee') arm = s.aim - 1.2 + 2.4 * p;
    if (s.style === 'pierce') reach = 0.9 + Math.sin(p * Math.PI) * 0.9;
    if (s.style === 'arrow') arm = s.aim;
  }
  sl.weaponArm.rotation.y = arm;
  sl.weaponBody.position.z = reach;

  // наклон при движении: тело подаётся вперёд
  const lean = Math.min(s.speed, 8) / 8;
  sl.pivot.rotation.x = THREE.MathUtils.lerp(sl.pivot.rotation.x, lean * 0.08 * (vel.z > 0 ? -1 : 1), 0.15);
  sl.pivot.rotation.z = THREE.MathUtils.lerp(sl.pivot.rotation.z, -lean * 0.06 * Math.sign(vel.x || 0), 0.15);

  // тень: растёт при движении
  sl.blob.scale.setScalar(1 + Math.min(s.speed, 8) * 0.03 - s.thrust * 0.1);
  sl.blob.material.opacity = 0.7 - s.squash * 0.15;

  // вспышка урона
  sl.mat.emissive.setRGB(0.1 + s.flash * 0.7, 0.12 * (1 - s.flash), 0.1 * (1 - s.flash));
}

export function slimeSquash(sl, amount) {
  sl.s.squash = amount;
}

export function slimeFlash(sl) {
  sl.s.flash = 1;
}

export function slimeAttackAnim(sl, aim, style) {
  sl.s.attackT = 0.3;
  sl.s.aim = aim;
  sl.s.style = style;
}
