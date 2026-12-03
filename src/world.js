import * as THREE from 'three';
import { getBiome, BIOME_IDS } from './biomes.js';

// Бесконечный мир: земля следует за слизнем, декорации генерируются чанками.
const CHUNK = 40;          // размер чанка по X/Z
const LOAD_RADIUS = 2;     // сколько чанков вокруг слизня загружено (5x5)
const UNLOAD_RADIUS = 3;
const GROUND_SIZE = 600;   // ground-плоскость, ближний туман прячет край
const GROUND_TILE = 20;    // размер одного тайла текстуры в мире
const FAR_W = 281;         // холст дальнего слоя: ширина в мире
const FAR_H = 158;         // и высота — та же пропорция 16:9, что у файла
const FAR_Z = 156;         // насколько холст позади слизня (камера ещё дальше)
const FAR_DEFAULT_EYE = 16; // высота глаз до первого кадра (как у верхней камеры)

// Дальние панорамы: размытые копии картинок биомов из scripts/make_skies.py.
// Адреса собираются через new URL(..., import.meta.url): Vite подставит хешированный
// файл, а в проверках из node модуль остаётся обычным (import.meta.glob там нет).
const farUrl = (name) => new URL(`./ui/biomes/${name}_far.jpg`, import.meta.url).href;
const FAR_IMAGES = {
  meadow: farUrl('meadow'),
  winter: farUrl('winter'),
  lava: farUrl('lava'),
  swamp: farUrl('swamp'),
};

// Детерминированный генератор по координатам чанка: мир одинаков при каждом заходе.
function rngFor(cx, cz) {
  let h = (cx * 374761393 + cz * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  let s = (h ^ (h >>> 16)) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

// Текстура земли под биом: базовый цвет, пятна и мелкие вкрапления
function groundTexture(palette) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = palette.base;
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 1600; i++) {
    const r = 2 + Math.random() * 12;
    g.fillStyle = palette.specks[Math.random() < 0.5 ? 0 : 1] || palette.specks[0];
    g.beginPath();
    g.arc(Math.random() * size, Math.random() * size, r, 0, Math.PI * 2);
    g.fill();
  }
  const flowers = palette.flowers || ['#ffffff'];
  for (let i = 0; i < 260; i++) {
    g.fillStyle = flowers[i % flowers.length];
    g.beginPath();
    g.arc(Math.random() * size, Math.random() * size, 2 + Math.random() * 1.5, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(GROUND_SIZE / GROUND_TILE, GROUND_SIZE / GROUND_TILE);
  tex.anisotropy = 8;
  return tex;
}

// Текстуры кэшируем: возвращаться в биом можно сколько угодно раз
const groundTexCache = {};
function biomeTexture(biome) {
  if (!groundTexCache[biome.id]) groundTexCache[biome.id] = groundTexture(biome.ground);
  return groundTexCache[biome.id];
}

export function createWorld(scene) {
  const skyColor = 0x5d6e7a; // сумрачное небо
  scene.background = new THREE.Color(skyColor);
  scene.fog = new THREE.Fog(skyColor, 45, 130);

  const hemi = new THREE.HemisphereLight(0xb5c4d2, 0x2f4a25, 0.75);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xf2d9a8, 1.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 140 });
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);
  scene.add(sun.target);

  // ---------- дальний слой: живописный горизонт ----------
  // Панорамы биомов (те же картинки, что на карточках выбора биома) выносятся
  // в мир отдельным холстом за декорациями. Они размыты и растворены книзу
  // в цвете тумана (scripts/make_skies.py), поэтому дальняя земля переходит
  // в картинку без шва, а кадр перестаёт быть «зелёной стеной» вплотную.
  const farGeo = new THREE.PlaneGeometry(FAR_W, FAR_H);
  const farMat = new THREE.MeshBasicMaterial({ map: null, depthWrite: false, fog: false });
  const farPlane = new THREE.Mesh(farGeo, farMat);
  farPlane.name = 'farBackdrop';
  farPlane.renderOrder = -1;      // рисуем первым: он дальше всех
  farPlane.frustumCulled = false; // холст огромный и ходит за слизнем
  scene.add(farPlane);

  // Текстуры дальнего слоя: грузятся по одной на биом и живут до конца игры
  const farTexCache = {};
  function farTexture(id) {
    if (farTexCache[id] !== undefined) return farTexCache[id];
    const url = FAR_IMAGES[id];
    farTexCache[id] = null;
    if (!url) return null;
    new THREE.TextureLoader().load(url, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      farTexCache[id] = tex;
      if (farPlane.userData.biome === id) {
        farMat.map = tex;
        farMat.color.setHex(0xffffff);
        farMat.needsUpdate = true;
      }
    }, undefined, () => { /* нет картинки — остаётся цвет тумана */ });
    return null;
  }

  // Горизонт картинки должен стоять ровно на высоте глаз: тогда её земля
  // совпадает с нашей, и шва не видно
  let eyeY = FAR_DEFAULT_EYE;
  let farHorizon = 0.5;
  function placeFar() {
    farPlane.position.y = eyeY + FAR_H * (farHorizon - 0.5);
  }
  placeFar();

  // Земля: большая плоскость, которая перецентровывается кратно размеру тайла
  const groundMat = new THREE.MeshStandardMaterial({ map: null, color: 0x8e9c7a, roughness: 0.95 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // Общие геометрии и материалы декораций
  const trunkGeo = new THREE.CylinderGeometry(0.25, 0.38, 2.2, 7);
  trunkGeo.translate(0, 1.1, 0);
  const crownGeo = new THREE.IcosahedronGeometry(1.5, 1);
  crownGeo.translate(0, 2.7, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4f3620, roughness: 0.9 });
  const crownMats = [0x2a5a33, 0x335f3a, 0x23492c, 0x3d6b43].map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, flatShading: true })
  );
  const rockGeo = new THREE.DodecahedronGeometry(0.6, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8c9097, roughness: 0.9, flatShading: true });
  const bushGeo = new THREE.IcosahedronGeometry(0.7, 0);
  const bushMat = new THREE.MeshStandardMaterial({ color: 0x2b7d3c, roughness: 0.8, flatShading: true });
  const cloudGeo = new THREE.SphereGeometry(1, 10, 8);
  const cloudMat = new THREE.MeshStandardMaterial({ color: 0x9aa2a8, roughness: 1, flatShading: true });

  // Генерация одного чанка: список мешей, которые потом удаляются вместе с ним
  function buildChunk(cx, cz) {
    const rand = rngFor(cx, cz);
    const r = (a, b) => a + rand() * (b - a);
    const group = new THREE.Group();
    const ox = cx * CHUNK;
    const oz = cz * CHUNK;

    const trees = 2 + Math.floor(rand() * 3);
    for (let i = 0; i < trees; i++) {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.castShadow = true;
      tree.add(trunk);
      const crown = new THREE.Mesh(crownGeo, crownMats[Math.floor(rand() * crownMats.length)]);
      crown.castShadow = true;
      tree.add(crown);
      tree.scale.setScalar(r(0.8, 1.5));
      tree.rotation.y = rand() * Math.PI * 2;
      tree.position.set(ox + r(0, CHUNK), 0, oz + r(0, CHUNK));
      group.add(tree);
    }
    const rocks = 2 + Math.floor(rand() * 4);
    for (let i = 0; i < rocks; i++) {
      const rock = new THREE.Mesh(rockGeo, rockMat);
      rock.castShadow = true;
      rock.scale.set(r(0.7, 1.4), r(0.5, 0.9), r(0.7, 1.4));
      rock.rotation.set(rand() * 3, rand() * 3, 0);
      rock.position.set(ox + r(0, CHUNK), 0.2, oz + r(0, CHUNK));
      group.add(rock);
    }
    const bushes = 2 + Math.floor(rand() * 4);
    for (let i = 0; i < bushes; i++) {
      const bush = new THREE.Mesh(bushGeo, bushMat);
      bush.castShadow = true;
      bush.scale.setScalar(r(0.8, 1.4));
      bush.position.set(ox + r(0, CHUNK), 0.45, oz + r(0, CHUNK));
      group.add(bush);
    }
    if (rand() < 0.5) {
      const cloud = new THREE.Group();
      const parts = 3 + Math.floor(rand() * 3);
      for (let p = 0; p < parts; p++) {
        const puff = new THREE.Mesh(cloudGeo, cloudMat);
        puff.position.set(r(-3, 3), r(-0.5, 0.8), r(-1.5, 1.5));
        puff.scale.set(r(2, 3.5), r(1.2, 1.8), r(2, 3));
        cloud.add(puff);
      }
      cloud.position.set(ox + r(0, CHUNK), r(38, 50), oz + r(0, CHUNK));
      group.add(cloud);
    }
    scene.add(group);
    return group;
  }

  const chunks = new Map(); // "cx,cz" -> group

  // ---------- погода: снег, искры, дождь или лепестки ----------
  const WEATHER_MAX = 560;
  const weatherGeo = new THREE.BufferGeometry();
  const wpos = new Float32Array(WEATHER_MAX * 3);
  weatherGeo.setAttribute('position', new THREE.BufferAttribute(wpos, 3));
  const weatherMat = new THREE.PointsMaterial({
    color: 0xffffff, size: 0.22, transparent: true, opacity: 0.9,
    depthWrite: false, sizeAttenuation: true,
  });
  const weather = new THREE.Points(weatherGeo, weatherMat);
  weather.frustumCulled = false;
  scene.add(weather);
  const WEATHER_BOX = 46;   // половина стороны области погоды
  const WEATHER_TOP = 30;
  let weatherCfg = { vy: -1, drift: 1, count: 180 };
  let weatherLive = 0;
  let weatherT = 0;

  function scatterWeather(n) {
    for (let i = 0; i < n; i++) {
      wpos[i * 3] = (Math.random() * 2 - 1) * WEATHER_BOX;
      wpos[i * 3 + 1] = Math.random() * WEATHER_TOP;
      wpos[i * 3 + 2] = (Math.random() * 2 - 1) * WEATHER_BOX;
    }
    weatherGeo.setDrawRange(0, n);
    weatherGeo.attributes.position.needsUpdate = true;
  }

  function stepWeather(dt) {
    if (!weatherLive) return;
    weatherT += dt;
    const vy = weatherCfg.vy || 0;
    const drift = weatherCfg.drift || 0;
    for (let i = 0; i < weatherLive; i++) {
      const i3 = i * 3;
      wpos[i3] += Math.sin(weatherT * 0.9 + i) * drift * dt;
      wpos[i3 + 2] += Math.cos(weatherT * 0.7 + i * 1.7) * drift * dt * 0.6;
      wpos[i3 + 1] += vy * dt;
      if (wpos[i3 + 1] < 0) wpos[i3 + 1] += WEATHER_TOP;
      if (wpos[i3 + 1] > WEATHER_TOP) wpos[i3 + 1] -= WEATHER_TOP;
      if (wpos[i3] > WEATHER_BOX) wpos[i3] -= WEATHER_BOX * 2;
      if (wpos[i3] < -WEATHER_BOX) wpos[i3] += WEATHER_BOX * 2;
      if (wpos[i3 + 2] > WEATHER_BOX) wpos[i3 + 2] -= WEATHER_BOX * 2;
      if (wpos[i3 + 2] < -WEATHER_BOX) wpos[i3 + 2] += WEATHER_BOX * 2;
    }
    weatherGeo.attributes.position.needsUpdate = true;
  }

  // ---------- биом: палитра мира и погода ----------
  function applyBiome(id) {
    const b = getBiome(id);
    // цвет у линии горизонта панорамы — им же красим туман: земля растворяется
    // в картинке, а не обрывается о неё
    const far = b.far || { horizon: 0.5, fog: b.sky };
    scene.background = new THREE.Color(far.fog);
    scene.fog.color.setHex(far.fog);
    farPlane.userData.biome = b.id;
    farHorizon = far.horizon;
    placeFar();
    const tex = farTexture(b.id);
    farMat.map = tex || null;
    // пока картинка не пришла, холст красится цветом тумана: белая стена на горизонте
    // выглядела бы хуже, чем просто дымка
    farMat.color.setHex(tex ? 0xffffff : far.fog);
    farMat.needsUpdate = true;
    scene.fog.near = b.fog[0];
    scene.fog.far = b.fog[1];
    hemi.color.setHex(b.light.hemiSky);
    hemi.groundColor.setHex(b.light.hemiGround);
    sun.color.setHex(b.light.sun);
    sun.intensity = b.light.sunPower;
    groundMat.map = biomeTexture(b);
    groundMat.color.setHex(b.ground.tint);
    groundMat.needsUpdate = true;
    trunkMat.color.setHex(b.trees.trunk);
    crownMats.forEach((m, i) => m.color.setHex(b.trees.crowns[i % b.trees.crowns.length]));
    bushMat.color.setHex(b.bush);
    rockMat.color.setHex(b.rock);
    cloudMat.color.setHex(b.cloud);

    const w = b.weather;
    weatherCfg = w;
    weatherMat.color.setHex(w.color);
    weatherMat.size = w.size;
    weatherMat.opacity = w.opacity;
    weatherMat.blending = w.additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    weatherMat.needsUpdate = true;
    weatherLive = Math.min(WEATHER_MAX, w.count || 0);
    scatterWeather(weatherLive);
    return b;
  }
  applyBiome(BIOME_IDS[0]);

  function streamChunks(target) {
    const pcx = Math.floor(target.x / CHUNK);
    const pcz = Math.floor(target.z / CHUNK);
    let built = 0;
    for (let dx = -LOAD_RADIUS; dx <= LOAD_RADIUS; dx++) {
      for (let dz = -LOAD_RADIUS; dz <= LOAD_RADIUS; dz++) {
        const cx = pcx + dx;
        const cz = pcz + dz;
        const key = `${cx},${cz}`;
        if (!chunks.has(key) && built < 2) { // не больше двух чанков за кадр
          chunks.set(key, buildChunk(cx, cz));
          built++;
        }
      }
    }
    for (const [key, group] of chunks) {
      const [cx, cz] = key.split(',').map(Number);
      if (Math.abs(cx - pcx) > UNLOAD_RADIUS || Math.abs(cz - pcz) > UNLOAD_RADIUS) {
        scene.remove(group);
        group.traverse((o) => {
          if (o.isMesh && o.material && o.material.isMaterial && !sharedMats.has(o.material)) o.material.dispose();
        });
        chunks.delete(key);
      }
    }
  }
  const sharedMats = new Set([trunkMat, rockMat, bushMat, cloudMat, groundMat, ...crownMats]);

  return {
    // Смена биома: палитра, туман, свет и погода
    setBiome(id) {
      return applyBiome(id);
    },
    // Адреса дальних панорам: их греет предзагрузка, чтобы смена биома была мгновенной
    farUrls: () => Object.values(FAR_IMAGES),
    // Высота глаз камеры: горизонт панорамы встаёт ровно на неё
    setEyeHeight(y) {
      if (Math.abs(y - eyeY) < 0.001) return;
      eyeY = y;
      placeFar();
    },
    update(target, dt = 0) {
      // холст дальнего слоя ходит за слизнем, но не вращается: камера не вращается тоже
      farPlane.position.x = target.x;
      farPlane.position.z = target.z - FAR_Z;
      // земля следует за слизнем, перецентровка кратна тайлу — текстура не «плывёт»
      ground.position.x = Math.round(target.x / GROUND_TILE) * GROUND_TILE;
      ground.position.z = Math.round(target.z / GROUND_TILE) * GROUND_TILE;
      ground.position.y = 0;
      streamChunks(target);

      sun.position.set(target.x - 12, 26, target.z + 10);
      sun.target.position.set(target.x, 0, target.z);
      sun.target.updateMatrixWorld();

      // погода летит вокруг слизня
      weather.position.set(target.x, 0, target.z);
      if (dt > 0) stepWeather(dt);
    },
  };
}
