import * as THREE from 'three';

// Живой слизень: прозрачное желе с ядром внутри, пузырями, пружинной физикой и мягкой тенью.

function makeBlobTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(0,40,20,0.55)');
  grad.addColorStop(0.6, 'rgba(0,40,20,0.25)');
  grad.addColorStop(1, 'rgba(0,40,20,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSlime({ highQuality }) {
  const root = new THREE.Group();
  const pivot = new THREE.Group();
  root.add(pivot);

  // Тело: сфера с основанием на земле (центр тела на y=1)
  const geo = new THREE.SphereGeometry(1, 56, 40);
  geo.translate(0, 1, 0);
  const base = Float32Array.from(geo.attributes.position.array);

  const mat = new THREE.MeshPhysicalMaterial({
    color: 0x35e88f,
    roughness: 0.08,
    metalness: 0,
    transmission: highQuality ? 0.8 : 0,
    thickness: 1.4,
    ior: 1.33,
    attenuationColor: new THREE.Color(0x0b9a5c),
    attenuationDistance: 1.1,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    specularIntensity: 1,
    transparent: !highQuality,
    opacity: highQuality ? 1 : 0.88,
    emissive: 0x0f6b40,
    emissiveIntensity: 0.25,
  });
  const body = new THREE.Mesh(geo, mat);
  body.castShadow = true;
  pivot.add(body);

  // Ядро внутри: светящийся кристалл, который медленно плывёт за движением
  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.3, 3),
    new THREE.MeshStandardMaterial({ color: 0xd8ffe8, emissive: 0x7dffb0, emissiveIntensity: 1.6, roughness: 0.3 })
  );
  core.position.set(0, 1, 0);
  pivot.add(core);

  // Пузыри внутри желе
  const bubbleGeo = new THREE.SphereGeometry(1, 12, 8);
  const bubbleMat = new THREE.MeshStandardMaterial({
    color: 0xbaffdc, emissive: 0x4cffa0, emissiveIntensity: 0.5,
    transparent: true, opacity: 0.55, roughness: 0.2,
  });
  const bubbles = [];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(bubbleGeo, bubbleMat);
    const s = 0.07 + Math.random() * 0.08;
    m.scale.setScalar(s);
    pivot.add(m);
    bubbles.push({ m, a: Math.random() * Math.PI * 2, r: 0.3 + Math.random() * 0.35, y: 0.5 + Math.random() * 0.9, spd: 0.5 + Math.random() * 0.6 });
  }

  // Глаза с веками
  const eyes = [];
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 });
  const black = new THREE.MeshStandardMaterial({ color: 0x111417, roughness: 0.3 });
  for (const s of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(s * 0.34, 1.12, 0.86);
    const w = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 14), white);
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), black);
    p.position.z = 0.16;
    eye.add(w, p);
    pivot.add(eye);
    eyes.push(eye);
  }

  // Мягкая контактная тень под слизнем
  const blob = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 3.2),
    new THREE.MeshBasicMaterial({ map: makeBlobTexture(), transparent: true, depthWrite: false })
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.03;
  root.add(blob);

  return {
    root, pivot, body, geo, base, mat, core, bubbles, eyes, blob,
    s: {
      ox: 0, oz: 0,          // смещение желе (пружина)
      vx: 0, vz: 0,          // скорость пружины
      squash: 0,             // удар: сплющивание
      flash: 0,              // вспышка урона
      blinkT: 0, nextBlink: 2 + Math.random() * 2,
      speed: 0,
    },
  };
}

// Обновление визуала. vel — скорость слизня в мире (x, z).
export function updateSlime(sl, dt, t, vel) {
  const s = sl.s;

  // пружинный «хвост» желе: отстаёт от движения и возвращается
  const tx = THREE.MathUtils.clamp(vel.x * 0.05, -0.5, 0.5);
  const tz = THREE.MathUtils.clamp(vel.z * 0.05, -0.5, 0.5);
  const k = 46, c = 6.5;
  s.vx += ((tx - s.ox) * k - s.vx * c) * dt;
  s.vz += ((tz - s.oz) * k - s.vz * c) * dt;
  s.ox += s.vx * dt;
  s.oz += s.vz * dt;

  s.speed = Math.hypot(vel.x, vel.z);
  s.squash *= Math.exp(-dt * 9);
  s.flash = Math.max(0, s.flash - dt * 3);

  // вершины: дыхание, рябь и растяжение вдоль движения
  const attr = sl.geo.attributes.position;
  const sp = Math.hypot(s.ox, s.oz);
  const dx = sp > 1e-4 ? s.ox / sp : 0;
  const dz = sp > 1e-4 ? s.oz / sp : 0;
  for (let i = 0; i < attr.count; i++) {
    const i3 = i * 3;
    const px = sl.base[i3];
    const py = sl.base[i3 + 1] - 1; // относительно центра тела
    const pz = sl.base[i3 + 2];
    const ripple = Math.sin(t * 3.2 + py * 3.0 + px * 2.0) * 0.03 + Math.sin(t * 5.1 + pz * 4.0) * 0.02;
    let x = px * (1 + ripple);
    let y = sl.base[i3 + 1] * (1 + ripple * 0.6);
    let z = pz * (1 + ripple);

    if (sp > 1e-4) {
      // растяжение вперёд: вершины, смотрящие по движению, вытягиваются
      const dot = x * dx + z * dz;
      const stretch = dot * sp * 1.6;
      x += dx * stretch;
      z += dz * stretch;
      // нижняя часть отстаёт, верх сдвигается назад
      x -= dx * sp * 0.4 * (1 - sl.base[i3 + 1] / 2);
      z -= dz * sp * 0.4 * (1 - sl.base[i3 + 1] / 2);
    }
    if (y < 0) y = 0;
    attr.setXYZ(i, x, y, z);
  }
  attr.needsUpdate = true;
  sl.geo.computeVertexNormals();

  // масштаб: дыхание, пульс при ходьбе, сжатие при ударе
  const breath = Math.sin(t * 2.6) * 0.025;
  const run = Math.min(s.speed, 8) * 0.012 * Math.sin(t * 12);
  const sy = 1 + breath + run - s.squash * 0.28;
  const sxz = 1 - breath * 0.5 - run * 0.5 + s.squash * 0.2;
  sl.pivot.scale.set(sxz, sy, sxz);

  // наклон при ходьбе (желе «валится» вперёд)
  sl.pivot.rotation.x = THREE.MathUtils.lerp(sl.pivot.rotation.x, -tz * 0.02, 0.2);
  sl.pivot.rotation.z = THREE.MathUtils.lerp(sl.pivot.rotation.z, -tx * 0.02, 0.2);

  // ядро и пузыри движутся с запаздыванием
  sl.core.position.set(-s.ox * 0.7, 1 + Math.sin(t * 2) * 0.1, -s.oz * 0.7);
  sl.core.rotation.y += dt * 0.8;
  for (const b of sl.bubbles) {
    b.a += dt * b.spd;
    b.m.position.set(
      -s.ox * 0.4 + Math.cos(b.a) * b.r,
      b.y + Math.sin(t * 1.5 + b.a) * 0.1,
      -s.oz * 0.4 + Math.sin(b.a) * b.r
    );
  }

  // моргание
  s.nextBlink -= dt;
  if (s.nextBlink <= 0) {
    s.blinkT = 0.14;
    s.nextBlink = 2 + Math.random() * 3;
  }
  s.blinkT = Math.max(0, s.blinkT - dt);
  const blinkScale = s.blinkT > 0 ? 0.12 : 1;
  for (const e of sl.eyes) e.scale.set(1, blinkScale, 1);

  // тень растёт при ходьбе
  sl.blob.scale.setScalar(1 + Math.min(s.speed, 8) * 0.04 - s.squash * 0.08);
  sl.blob.material.opacity = 0.9 - s.squash * 0.2;

  // вспышка урона
  sl.mat.emissive.setRGB(0.06 + s.flash * 0.8, 0.42 - s.flash * 0.3, 0.25);
}

export function slimeSquash(sl, amount) {
  sl.s.squash = amount;
}

export function slimeFlash(sl) {
  sl.s.flash = 1;
}
