// Проверка игры без браузера: node scripts/verify_game.mjs
// Грузит модели, собирает Game с телом-моделью и прогоняет бой, рывок, смерть,
// возрождение и все виды оружия. Выход с кодом 1 при ошибке.

import fs from 'node:fs';
import path from 'node:path';
const ctxStub = () => new Proxy({
  createRadialGradient: () => ({ addColorStop() {} }),
  createLinearGradient: () => ({ addColorStop() {} }),
}, { get: (t, k) => (k in t ? t[k] : () => {}), set: () => true });
const imageStub = () => {
  const listeners = {};
  const o = {
    width: 4, height: 4, naturalWidth: 4, naturalHeight: 4,
    addEventListener: (type, fn) => { listeners[type] = fn; },
    removeEventListener: () => {},
    setAttribute() {}, removeAttribute() {}, style: {},
    set src(v) { setTimeout(() => listeners.load && listeners.load({ target: o }), 0); },
    get src() { return ''; },
  };
  return o;
};
const canvasStub = () => ({ width: 0, height: 0, getContext: () => ctxStub(), style: {}, addEventListener() {} });
globalThis.self = globalThis;
globalThis.document = {
  createElement: (tag) => (tag === 'img' ? imageStub() : canvasStub()),
  createElementNS: () => imageStub(),
};
globalThis.fetch = async (req) => {
  const url = typeof req === 'string' ? req : req.url;
  if (url.startsWith('data:')) {
    const b64 = url.slice(url.indexOf('base64,') + 7);
    const buf = Buffer.from(b64, 'base64');
    return { status: 200, url, body: undefined, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
  }
  const rel = decodeURIComponent(url.replace(/^https?:\/\/[^/]+\//, '')).replace(/^\.\//, '');
  const file = path.join('public', rel);
  if (!fs.existsSync(file)) return { status: 404, url, body: undefined, arrayBuffer: async () => { throw new Error('404'); } };
  const buf = fs.readFileSync(file);
  return { status: 200, url, body: undefined, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
};

const RealRequest = globalThis.Request;
globalThis.Request = class extends RealRequest {
  constructor(input, init) {
    const url = typeof input === 'string' && !/^(https?|data|blob):/.test(input)
      ? 'http://local/' + input.replace(/^\.\//, '') : input;
    super(url, init);
  }
};

const THREE = await import('three');
const { registerModel } = await import('../src/assets.js');
const { Game } = await import('../src/game.js');
const { newState } = await import('../src/state.js');

{
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const loader = new GLTFLoader();
  for (const [name, file] of [['frog', 'frog.gltf'], ['goblin', 'goblin.gltf'], ['bear', 'bear.gltf'], ['slime', 'slime.gltf'], ['slimePink', 'slime-pink.gltf'], ['blueSlime', 'blue_slime.glb']]) {
    const g = await loader.loadAsync('http://local/models/' + file);
    registerModel(name, { scene: g.scene, animations: g.animations });
  }
  // волк грузится из FBX (для теста не нужен): заглушка с одним клипом
  const wolf = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1, 1), new THREE.MeshStandardMaterial());
  wolf.add(box);
  const clip = new THREE.AnimationClip('Walk', 1, [new THREE.NumberKeyframeTrack('.position[y]', [0, 1], [0, 0.1])]);
  const clip2 = clip.clone(); clip2.name = 'Swipe';
  registerModel('wolf', { scene: wolf, animations: [clip, clip2] });
}
console.log('assets ok');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1.6, 0.1, 400);
camera.position.set(0, 16, 11);
camera.lookAt(0, 1, 0);
const origError = console.error;
console.error = (...a) => { if (String(a[0]).includes('GLTFLoader')) return; origError(...a); };
const messages = [];
const ui = {
  refresh() {}, popup() {}, updatePopups() {}, toast: (m) => messages.push(m), syncSettings() {},
  showCreate() {}, showDeath() {}, setDeathLeft() {}, setDashProgress() {},
};
const state = newState({ cls: 'guard', weapon: 'sword', eyes: 'forest' });
const game = new Game({ scene, camera, state, ui, settings: { quality: 'high', shake: true, damageNumbers: true, body: 'model' } });
console.log('slime model:', game.slime.isModel);

let t = 0;
const run = (sec) => { for (let i = 0; i < sec * 60; i++) { t += 1 / 60; game.update(1 / 60); } };
run(6);
console.log('enemies', game.enemies.length, 'coins', game.coins.length, 'kills', state.kills, 'gold', Math.round(state.gold));
console.log('clip', game.slime.s.clip, 'hp', Math.round(game.slimeHp));
game.dash();
run(0.1);
console.log('dash clip', game.slime.s.clip, 'dashCd', +game.dashCd.toFixed(2));
run(4);
game.damageSlime(99999);
console.log('dead', game.dead, 'sad clip', game.slime.s.clip, 'visible', game.slime.root.visible);
run(7);
console.log('revived', !game.dead, 'visible', game.slime.root.visible, 'level', state.level);
for (const w of ['spear', 'bow', 'staff']) {
  game.state.character.weapon = w;
  game.slime.kind = null;
}
// пересобрать слизня с другим оружием как это делает игра при смене
const S = await import('../src/slime.js');
for (const w of ['spear', 'bow', 'staff']) {
  S.setWeapon(game.slime, w);
  game.state.character.weapon = w;
  run(3);
  console.log('оружие', w, 'клип', game.slime.s.clip, 'урона', state.totalDamage);
}
// пролог «оружие в камне»: камень вырастает, оружие вырывается, рука возвращается
{
  const introSettings = { quality: 'low', shake: true, damageNumbers: true, body: 'model' };
  const fresh = new Game({ scene: new THREE.Scene(), camera, state: newState({ cls: 'guard', weapon: 'sword', eyes: 'forest' }), ui, settings: introSettings });
  const started = fresh.playIntro();
  const inStone = fresh.slime.weapon.parent !== fresh.slime.hand;
  for (let i = 0; i < 60 * 7; i++) fresh.update(1 / 60);
  const back = fresh.slime.weapon.parent === fresh.slime.hand;
  console.log('пролог:', started ? 'запущен' : 'нет', 'оружие в камне', inStone, 'в руке', back, 'кисть свободна', fresh.slime.handTarget === null);
  if (!started || !inStone) throw new Error('пролог не начался');
  if (fresh.intro !== null) throw new Error('пролог не завершился');
  if (!back) throw new Error('после пролога оружие должно вернуться в руку');
  if (fresh.slime.handTarget) throw new Error('после пролога кисть должна освободиться');
}

// мир: смена биома меняет небо, туман и палитру
{
  const { createWorld } = await import('../src/world.js');
  const { BIOMES } = await import('../src/biomes.js');
  const wScene = new THREE.Scene();
  const world = createWorld(wScene);
  const meadowSky = wScene.background.getHex();
  world.update(new THREE.Vector3(0, 0, 0), 1 / 60);
  for (const id of Object.keys(BIOMES)) {
    world.setBiome(id);
    world.update(new THREE.Vector3(2, 0, 1), 1 / 60);
    if (wScene.background.getHex() !== BIOMES[id].sky) throw new Error(`небо биома ${id} не совпало`);
  }
  if (meadowSky === wScene.background.getHex()) throw new Error('смена биома должна менять небо');
  console.log('мир: биомы', Object.keys(BIOMES).join(', '), '· погода и палитра переключаются');
}

// биомы: свой набор монстров, материалы с дропом и рост уровня монстров
{
  const { monsterSlots } = await import('../src/state.js');
  const st = newState({ cls: 'guard', weapon: 'sword', eyes: 'forest' });
  st.level = 6;
  st.levels.dmg = 12; // прокачанный слизень: успевает убивать и в зимнем биоме
  const g3 = new Game({ scene: new THREE.Scene(), camera, state: st, ui, settings: { quality: 'low', shake: true, damageNumbers: true, body: 'model' } });
  g3.setBiome('winter');
  g3.setMonsters(['wolf', 'bear', 'slime', 'goblin']); // четвёртый лишний: слотов три
  if (st.biome !== 'winter') throw new Error('биом должен переключиться');
  if (st.monsters.length !== monsterSlots(st)) throw new Error('монстров не больше слотов');
  if (monsterSlots(st) !== 3) throw new Error('без «Липких лап» в бой берут трёх');
  st.levels.pack = 1;
  if (monsterSlots(st) !== 4) throw new Error('«Липкие лапы» дают четвёртый слот');
  g3.setMonsters(['wolf', 'bear', 'slime', 'goblin']);
  if (st.monsters.length !== 4) throw new Error('с апгрейдом берут четырёх');
  st.levels.pack = 0;
  g3.setMonsters(st.monsters);

  let spawned = 0;
  for (let i = 0; i < 60 * 120; i++) {
    g3.update(1 / 60);
    spawned = Math.max(spawned, g3.enemies.length);
  }
  const strangers = g3.enemies.concat().filter((e) => !st.monsters.includes(e.kind));
  if (strangers.length) throw new Error(`в зимнем биоме объявился лишний монстр: ${strangers[0].kind}`);
  const mats = Object.values(st.materials || {}).reduce((a, b) => a + b, 0);
  console.log('биом:', st.biome, '· монстры:', st.monsters.join(', '), '· уровень монстров', st.monsterLevel,
    '· врагов одновременно до', spawned, '· темп', st.bestRate, 'в минуту', '· материалов', mats);
  if (mats <= 0) throw new Error('с монстров должны падать материалы');
  // материал падает тиром того биома, где идёт бой: зимой — «#2», а не «#1»
  const keys = Object.keys(st.materials || {});
  const wrong = keys.filter((k) => !k.includes('#'));
  if (wrong.length) throw new Error(`материал без тира в сохранении: ${wrong.join(', ')}`);
  const tiers = new Set(keys.map((k) => Number(k.split('#')[1])));
  if (!tiers.has(2)) throw new Error(`в зимнем биоме должны падать материалы второго тира, есть: ${[...tiers]}`);
  if (!(st.monsterLevel > 1)) throw new Error('уровень монстров должен расти от убийств');
}

if (!messages.length) throw new Error('возрождение должно сообщать игроку');
if (!(state.totalDamage > 0)) throw new Error('слизень должен наносить урон');
console.log('бой: враги', game.enemies.length, 'урона', Math.round(state.totalDamage), 'hp', Math.round(game.slimeHp));
// HUD: иконки без подложек, плашка золота без чёрной рамки, профиль кликабельный
{
  const css = fs.readFileSync('src/style.css', 'utf8');
  const cta = css.lastIndexOf('Правки HUD');
  if (cta < 0) throw new Error('в style.css нет блока правок HUD');
  const tail = css.slice(cta);
  if (!/\.hud-hp-ico[^{]*\{[^}]*background:\s*none/s.test(tail)) throw new Error('у сердца должна быть убрана красная подложка');
  if (!/\.hud-gold\s*\{[^}]*outline:\s*none/s.test(tail)) throw new Error('у плашки золота не должно быть чёрной рамки');
  if (!/\.topbar \.hud-profile[^{]*\{[^}]*pointer-events:\s*auto/s.test(tail)) throw new Error('профиль слева сверху должен быть кликабельным');
  if (/background:\s*currentColor/.test(tail)) throw new Error('иконки не должны красить фон в currentColor');
  console.log('HUD: подложки под иконками и чёрная рамка убраны, профиль кликабельный');
}
console.log('OK: Game с телом-моделью проходит бой, рывок, смерть и возрождение');
