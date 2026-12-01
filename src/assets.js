import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';

// Загрузка готовых моделей (CC0, см. public/models/CREDITS.txt).
// Все модели грузятся один раз; в игре используются клоны.
const gltfLoader = new GLTFLoader();
const fbxLoader = new FBXLoader();
const cache = {};

// BASE_URL учитывает подпапку (GitHub Pages: /SlimeRPGIdle/)
const base = (import.meta.env && import.meta.env.BASE_URL) || './';

function loadGLTF(url) {
  return gltfLoader.loadAsync(base + url).then((g) => ({ scene: g.scene, animations: g.animations }));
}

function loadFBX(url) {
  return fbxLoader.loadAsync(base + url).then((obj) => ({ scene: obj, animations: obj.animations || [] }));
}

export async function loadAssets() {
  const [frog, goblin, bear, slime, slimePink, wolfWalk, wolfSwipe, blueSlime] = await Promise.all([
    loadGLTF('models/frog.gltf'),
    loadGLTF('models/goblin.gltf'),
    loadGLTF('models/bear.gltf'),
    loadGLTF('models/slime.gltf'),
    loadGLTF('models/slime-pink.gltf'),
    loadFBX('models/wolf-walk.fbx'),
    loadFBX('models/wolf-swipe.fbx'),
    // тело игрока: если файла нет или он битый — не роняем игру, останется процедурное желе
    loadGLTF('models/blue_slime.glb').catch((e) => {
      console.warn('blue_slime.glb не загрузился, используется желе:', e);
      return null;
    }),
  ]);
  // у волка анимация атаки лежит в отдельном файле с тем же скелетом: переносим клип
  const swipeClip = wolfSwipe.animations[0];
  if (swipeClip) swipeClip.name = 'Swipe';
  const walkClip = wolfWalk.animations[0];
  if (walkClip) walkClip.name = 'Walk';
  cache.frog = frog;
  cache.goblin = goblin;
  cache.bear = bear;
  cache.slime = slime;
  cache.slimePink = slimePink;
  cache.wolf = { scene: wolfWalk.scene, animations: [walkClip, swipeClip].filter(Boolean) };
  if (blueSlime) cache.blueSlime = blueSlime;
  return cache;
}

export function getModel(name) {
  return cache[name];
}

// Ручная регистрация модели: используется тестами и превью без полной загрузки ассетов
export function registerModel(name, data) {
  cache[name] = data;
  return data;
}

// Подготовка модели к игре: ставим ноги на землю и масштабируем под нужную высоту
export function normalizeModel(scene, height) {
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const size = box.getSize(new THREE.Vector3());
  const s = height / Math.max(0.001, size.y);
  scene.scale.setScalar(s);
  scene.updateMatrixWorld(true);
  const box2 = new THREE.Box3().setFromObject(scene);
  scene.position.y -= box2.min.y;
  scene.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.frustumCulled = false;
    }
  });
  return scene;
}
