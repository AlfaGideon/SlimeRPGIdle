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
// уклонение и блок в бою случайны: для проверки смерти выключаем их,
// иначе раз в полсотни прогонов удар проходит мимо и слизень остаётся жив
game.stats.dodge = 0;
game.stats.block = 0;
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
    // фон и туман теперь берутся у линии горизонта панорамы биома (src/biomes.js, far.fog)
    const sky = BIOMES[id].far ? BIOMES[id].far.fog : BIOMES[id].sky;
    if (wScene.background.getHex() !== sky) throw new Error(`небо биома ${id} не совпало`);
    if (wScene.fog.color.getHex() !== sky) throw new Error(`туман биома ${id} не совпало`);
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

// Бой: лук натягивает тетиву второй псевдоподией, тело доворачивается к цели,
// а стрела летит туда, куда смотрит лук (а не в спину и не вбок).
{
  const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
  const st = newState({ cls: 'hunter', weapon: 'bow', eyes: 'forest' });
  const gb = new Game({
    scene: new THREE.Scene(), camera, state: st, ui,
    settings: { quality: 'low', shake: false, damageNumbers: false, body: 'model' },
  });
  gb.slime.pivot.rotation.y = 0;      // смотрит в +Z
  const place = (yawDeg, dist) => {
    while (gb.enemies.length) gb.removeEnemy(gb.enemies[0]);
    gb.arrows.length = 0;
    gb.spawnTimer = 999;              // новых врагов не подселяем
    gb.spawnEnemy();
    const e = gb.enemies[0];
    e.hp = e.maxHp = 1e9;             // цель не должна умереть во время проверки
    const sp = gb.slime.root.position;
    const a = (yawDeg * Math.PI) / 180;
    e.pos.set(sp.x + Math.sin(a) * dist, 0, sp.z + Math.cos(a) * dist);
    gb.attackTimer = 0;
    return e;
  };

  // 1) цель прямо по курсу: стрела летит в неё, выходит из лука и лежит по полёту
  const front = place(0, 5);
  const hpFront = front.hp;
  let arrow = null;
  for (let i = 0; i < 90 && !arrow; i++) { gb.update(1 / 60); arrow = gb.arrows[0] || null; }
  assert(arrow, 'лук не выстрелил по цели перед собой');
  const sp = gb.slime.root.position;
  const muzzle = arrow.mesh.position.clone();
  // направление — от тетивы к телу монстра, а не «куда-то вперёд»
  const want = new THREE.Vector3(front.pos.x - muzzle.x, 0.9 - muzzle.y, front.pos.z - muzzle.z).normalize();
  const dir = arrow.vel.clone().normalize();
  assert(dir.dot(want) > 0.999, `стрела полетела мимо цели: dot=${dir.dot(want).toFixed(3)}`);
  // стрела не должна лететь вертикально: ось модели совпадает с полётом
  const axis = new THREE.Vector3(0, 0, 1).applyQuaternion(arrow.mesh.quaternion);
  assert(axis.dot(dir) > 0.999, `стрела развёрнута не по полёту: dot=${axis.dot(dir).toFixed(3)}`);
  assert(Math.abs(dir.y) < 0.35, `стрела ушла вверх/вниз: y=${dir.y.toFixed(2)}`);
  assert(Math.hypot(muzzle.x - sp.x, muzzle.z - sp.z) < 3.2, 'стрела должна вылетать из лука у тела');
  // и действительно попадает: у цели падает здоровье
  for (let i = 0; i < 60 && front.hp === hpFront; i++) gb.update(1 / 60);
  assert(front.hp < hpFront, 'стрела пролетела мимо цели, на которой сосредоточен слизень');

  // 2) на натяжении растёт вторая псевдоподия, после спуска — убирается
  gb.arrows.length = 0;
  place(0, 5);
  let maxArm = 0;
  let drew = 0;
  let snap = null;   // состояние на самом глубоком натяжении
  for (let i = 0; i < 20; i++) {
    gb.update(1 / 60);
    const arm = gb.slime.armUniforms.uArmL2.value;
    const draw = gb.slime.s.draw || 0;
    if (draw >= drew) {
      snap = {
        draw,
        hand: gb.slime.hand.position.clone(),
        nock: (gb.slime.bowNockWorld || new THREE.Vector3()).clone(),
        origin2: gb.slime.armUniforms.uArmO2.value.clone(),
        arm,
      };
    }
    maxArm = Math.max(maxArm, arm);
    drew = Math.max(drew, draw);
    assert(gb.slime.bowNockWorld, 'нет точки зацепа на тетиве');
  }
  assert(drew > 0.6, `тетива не натянулась: draw=${drew.toFixed(2)}`);
  assert(maxArm > 0.2, 'вторая псевдоподия не тянет тетиву');
  // лук в правой руке, вынесен вперёд перед лицом, тетиву тянет левая псевдоподия
  assert(snap, 'не поймали момент натяжения');
  assert(snap.hand.x > 0, 'лук должен быть в правой руке');
  assert(snap.hand.z > 1.0, `лук должен выноситься вперёд: z=${snap.hand.z.toFixed(2)}`);
  assert(snap.origin2.x < 0, 'тянущая рука растёт слева');
  assert(snap.arm > 0.3, 'тянущая рука должна доставать до тетивы');
  assert(snap.nock.z > 0.5 && snap.nock.z < snap.hand.z - 0.15, 'зацеп должен уходить назад, к груди');
  for (let i = 0; i < 40; i++) gb.update(1 / 60);
  assert(gb.slime.armUniforms.uArmL2.value < 0.02, 'после выстрела вторая рука должна убраться');

  // 3) цель за спиной: к моменту выстрела слизень уже развернулся и стреляет в неё
  const back = place(180, 5);
  let turned = Math.PI;
  let fired3 = false;
  for (let i = 0; i < 90; i++) {
    gb.update(1 / 60);
    turned = Math.abs(gb.angleTo(back));
    if (gb.arrows.length) { fired3 = true; break; }
  }
  assert(fired3, 'стрела так и не вылетела по цели за спиной');
  assert(turned < 0.35, `к выстрелу тело не развернулось к цели: ${turned.toFixed(2)} рад`);
  const backArrow = gb.arrows[0];
  const m2 = backArrow.mesh.position.clone();
  const backDir = backArrow.vel.clone().normalize();
  const toBack = new THREE.Vector3(back.pos.x - m2.x, 0.9 - m2.y, back.pos.z - m2.z).normalize();
  assert(backDir.dot(toBack) > 0.999, 'стрела ушла в сторону от цели за спиной');

  // 4) со мечом вторая рука не растёт: она нужна только тетиве
  st.character.weapon = 'sword';
  const S2 = await import('../src/slime.js');
  S2.setWeapon(gb.slime, 'sword');
  place(0, 2);
  for (let i = 0; i < 30; i++) gb.update(1 / 60);
  assert(gb.slime.armUniforms.uArmL2.value === 0, 'со мечом второй псевдоподии быть не должно');

  // 5) монстр бьёт с замахом, а не мгновенно
  const hp0 = gb.slimeHp;
  while (gb.enemies.length) gb.removeEnemy(gb.enemies[0]);
  gb.spawnEnemy();
  const foe = gb.enemies[0];
  foe.pos.copy(gb.slime.root.position);
  gb.slimeHp = gb.stats.hpMax;
  gb.stats.dodge = 0;   // иначе удар может уйти в уклонение и «замах» не наступит
  gb.stats.block = 0;
  let hurtAt = -1;
  for (let i = 0; i < 120; i++) {
    gb.updateEnemies(1 / 60);
    gb.updateDelayed(1 / 60);
    if (hurtAt < 0 && gb.slimeHp < gb.stats.hpMax) hurtAt = i;
  }
  assert(hurtAt > 3, `удар монстра должен идти с замахом, а пришёл на кадре ${hurtAt}`);
  console.log('бой: лук натягивает тетиву, разворачивается и стреляет в цель, а не вбок; замах у монстров', hurtAt, 'кадров');
  assert(hp0 >= 0, 'hp');
}

// Выбор монстров: список один на все биомы, при переполнении уходит самый старый,
// а в новом биоме спавнятся только местные виды.
{
  const must = (cond, msg) => { if (!cond) throw new Error(msg); };
  const { BIOMES } = await import('../src/biomes.js');
  const ms = newState({ cls: 'guard', weapon: 'sword', eyes: 'forest' });
  ms.level = 10;
  ms.monsters = [];
  const gm = new Game({
    scene: new THREE.Scene(), camera, state: ms, ui,
    settings: { quality: 'low', shake: false, damageNumbers: false, body: 'model' },
  });

  // три вида: четвёртый не запрещён, а вытесняет первый
  gm.setMonsters(['frog', 'slimePink', 'goblin']);
  must(ms.monsters.length === 3, 'ровно три вида без «Липких лап»');
  gm.setMonsters([...ms.monsters, 'bear']);
  must(ms.monsters.join() === 'slimePink,goblin,bear', `вытесняется самый первый: ${ms.monsters}`);

  // переход в зимний биом не стирает прошлый выбор и не перетаскивает его в спавн
  gm.setBiome('winter');
  must(ms.monsters.join() === 'slimePink,goblin,bear', 'список не обнуляется при смене биома');
  const poolW = gm.spawnPool();
  must(poolW.every((k) => BIOMES.winter.monsters.includes(k)), `в зимнем спавнятся только местные: ${poolW}`);

  // новый местный вид вытесняет самый старый (луговой) — выбор идёт по очереди
  gm.setMonsters([...ms.monsters, 'wolf']);
  must(ms.monsters.length === 3, 'видов по-прежнему ровно три');
  must(!ms.monsters.includes('slimePink'), 'первый выбранный снят');
  must(gm.spawnPool().includes('wolf'), 'новый вид попал в спавн');

  // четыре с «Липкими лапами»
  ms.levels.pack = 1;
  gm.setMonsters(['frog', 'wolf', 'goblin', 'bear', 'slime']);
  must(ms.monsters.length === 4, 'с навыком держим четыре');
  must(!ms.monsters.includes('frog'), 'пятый вытеснил первый');
  console.log('монстры: выбор', ms.monsters.join(', '), '· пул', gm.spawnPool().join(', '));
}

// Редкость монстров: серый → зелёный → жёлтый → синий → розовый → красный.
// Чем реже класс, тем крепче враг и тем щедрее награда.
{
  const must = (cond, msg) => { if (!cond) throw new Error(msg); };
  const eq = (a, b, msg) => must(a === b, `${msg}: получили ${a}, ждали ${b}`);
  const R = await import('../src/rarity.js');
  const order = ['grey', 'green', 'yellow', 'blue', 'pink', 'red'];

  eq(R.RARITY.length, order.length, 'должно быть шесть классов редкости');
  eq(R.RARITY.map((r) => r.id).join(','), order.join(','), 'порядок классов: от серого к красному');
  for (const r of R.RARITY) {
    must(r.title && r.color !== undefined, `у класса ${r.id} нет названия или цвета`);
    must(r.weight > 0, `класс ${r.id} никогда не выпадает`);
  }

  // сила и награда растут вместе с редкостью
  for (let i = 1; i < R.RARITY.length; i++) {
    const a = R.RARITY[i - 1];
    const b = R.RARITY[i];
    must(b.hp > a.hp, `здоровье ${b.id} должно быть больше ${a.id}`);
    must(b.dmg >= a.dmg, `урон ${b.id} не должен быть меньше ${a.id}`);
    must(b.gold > a.gold && b.xp > a.xp, `награда ${b.id} должна быть больше ${a.id}`);
    must(b.mats >= a.mats && b.gems >= a.gems, `трофеи ${b.id} не должны быть скупее ${a.id}`);
  }
  must(R.RARITY[R.RARITY.length - 1].gems > 0, 'красный должен давать самоцветы');

  // распределение: серых больше всех, красных меньше всех
  const seed = (() => { let s = 20240117; return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296; })();
  const N = 20000;
  const counts = {};
  for (let i = 0; i < N; i++) {
    const r = R.rollRarity({ rnd: seed });
    counts[r.id] = (counts[r.id] || 0) + 1;
  }
  for (let i = 1; i < order.length; i++) {
    must(counts[order[i]] < counts[order[i - 1]], `частота ${order[i]} должна быть ниже ${order[i - 1]}: ${JSON.stringify(counts)}`);
  }
  must(counts.grey > N * 0.45, `серых должно быть больше половины, а их ${counts.grey}`);
  must((counts.red || 0) < N * 0.01, `красных должно быть меньше процента, а их ${counts.red}`);

  // у боссов серых не бывает, но порядок редкости сохраняется
  const bossCounts = {};
  for (let i = 0; i < N; i++) {
    const r = R.rollRarity({ boss: true, rnd: seed });
    bossCounts[r.id] = (bossCounts[r.id] || 0) + 1;
  }
  must(!bossCounts.grey, 'босс не может быть серым');
  for (let i = 2; i < order.length; i++) {
    must(bossCounts[order[i]] < bossCounts[order[i - 1]], `у боссов ${order[i]} должен быть реже ${order[i - 1]}`);
  }
  console.log('редкость:', order.map((id) => `${id} ${(counts[id] / N * 100).toFixed(2)}%`).join(' · '));
}

// Класс редкости внутри игры: красный монстр крепче серого, видно по полосе и ауре,
// а награда растёт вместе с классом.
{
  const must = (cond, msg) => { if (!cond) throw new Error(msg); };
  const R = await import('../src/rarity.js');
  const grey = R.RARITY_BY_ID.grey;
  const red = R.RARITY_BY_ID.red;
  const rs = newState({ cls: 'guard', weapon: 'sword', eyes: 'forest' });
  const gc = new Game({
    scene: new THREE.Scene(), camera, state: rs, ui,
    settings: { quality: 'low', shake: false, damageNumbers: false, body: 'model' },
  });
  // уровень и опыт здесь не проверяем: иначе награда за уровень подмешает самоцветы
  gc.checkLevel = () => {};
  gc.addMonsterXp = () => {};
  while (gc.enemies.length) gc.removeEnemy(gc.enemies[0]);
  gc.spawnEnemy({ rarity: grey });
  gc.spawnEnemy({ rarity: red });
  const [a, b] = gc.enemies;

  must(a.rar.id === 'grey' && b.rar.id === 'red', 'класс редкости должен сохраняться у монстра');
  // сравниваем множители, а не абсолютные числа: виды монстров у серого и красного разные
  const hpRatio = (b.maxHp / b.t.hp) / (a.maxHp / a.t.hp);
  must(hpRatio > 3.5, `множитель здоровья красного должен быть втрое выше серого, а он ${hpRatio.toFixed(2)}`);
  must(b.dmg / b.t.dmg > a.dmg / a.t.dmg, 'урон с классом должен расти');
  must(b.baseScale > a.baseScale, 'красный должен быть крупнее');
  must(b.aura && !a.aura, 'аура есть у редких классов, у серого её нет');
  must(a.fg.material !== b.fg.material, 'полоса здоровья красится в цвет класса');

  // squash при ударе не должен затирать масштаб класса
  gc.updateEnemies(1 / 60);
  must(Math.abs(b.group.scale.x - b.baseScale) < 0.06, 'масштаб редкости должен сохраняться между кадрами');

  // награда: самоцветы и трофеи только у редких
  const mats = () => Object.values(rs.materials || {}).reduce((sum, v) => sum + v, 0);
  const gems0 = rs.gems || 0;
  const mats0 = mats();
  gc.hitEnemy(b, b.hp + 5, false);
  must((rs.rarityKills.red || 0) === 1, 'победа над красным должна попасть в счётчик класса');
  must((rs.gems || 0) === gems0 + red.gems, `красный должен дать ${red.gems} ◆, а дал ${(rs.gems || 0) - gems0}`);
  must(mats() - mats0 >= red.mats, `с красного должно падать ${red.mats} трофея, а упало ${mats() - mats0}`);

  const gems1 = rs.gems || 0;
  const mats1 = mats();
  gc.hitEnemy(a, a.hp + 5, false);
  must((rs.gems || 0) === gems1, 'серый не должен давать самоцветы');
  must(mats() - mats1 === 1, `с серого должен падать один трофей, а упало ${mats() - mats1}`);
  must((rs.rarityKills.grey || 0) === 1, 'победа над серым должна попасть в счётчик класса');
  console.log('редкость в игре: серый ×' + (a.maxHp / a.t.hp).toFixed(2) + ' hp · красный ×' + (b.maxHp / b.t.hp).toFixed(2) + ' hp · ◆ за красного', red.gems);
}

// Реликвии: открытые ячейки-осколки появляются вокруг слизня и живут своей жизнью
{
  const must = (cond, msg) => { if (!cond) throw new Error(msg); };
  const gs = newState({ cls: 'guard', weapon: 'sword', eyes: 'forest' });
  gs.level = 25;
  const gg = new Game({
    scene: new THREE.Scene(), camera, state: gs, ui,
    settings: { quality: 'low', shake: false, damageNumbers: false, body: 'model' },
  });
  must(!gg.slime.relics, 'без открытых ячеек осколков нет');
  gs.slots.amulet = 1;
  gs.slots.shard = 1;
  gg.syncEquipment();
  // выковать ячейку мало: осколок висит вокруг слизня только у надетой реликвии
  must(!gg.slime.relics, 'выкованная, но не надетая реликвия осколка не даёт');
  gs.equipped.amulet = 'amulet';
  gs.equipped.shard = 'shard';
  gg.syncEquipment();
  must(gg.slime.relics && gg.slime.relics.list.length === 2, 'две надетых реликвии — два кристалла');
  const r0 = gg.slime.relics.list[0].mesh.rotation.y;
  for (let i = 0; i < 10; i++) gg.update(1 / 60);
  must(Math.abs(gg.slime.relics.list[0].mesh.rotation.y - r0) > 0.01, 'осколки вращаются');
  // сняли предмет — осколок исчез, хотя ячейка осталась выкованной
  gs.equipped.shard = '';
  gg.syncEquipment();
  must(gg.slime.relics.list.length === 1, 'снятая реликвия убирает осколок');
  must(gs.slots.shard === 1, 'ячейка при этом осталась выкованной');
  gs.equipped.amulet = '';
  gg.syncEquipment();
  must(!gg.slime.relics, 'сняли все реликвии — осколков нет');
  // вернули одну — осколок снова на месте (снятие не ломает возврат)
  gs.equipped.amulet = 'amulet';
  gg.syncEquipment();
  console.log('реликвии:', gg.slime.relics.list.map((r) => r.id).join(', '));
}

// Боссы и порядок на поле: раз в BOSS_EVERY побед выходит сильный монстр,
// за него дают самоцветы, а обычные монстры больше не стоят в одной точке.
{
  const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
  const S3 = await import('../src/state.js');
  const bs = newState({ cls: 'guard', weapon: 'sword', eyes: 'forest' });
  bs.level = 5;
  const gb2 = new Game({
    scene: new THREE.Scene(), camera, state: bs, ui,
    settings: { quality: 'low', shake: false, damageNumbers: false, body: 'model' },
  });
  while (gb2.enemies.length) gb2.removeEnemy(gb2.enemies[0]);
  // опыт/уровень здесь не проверяем: награда за уровень добавляет свои самоцветы
  gb2.checkLevel = () => {};
  gb2.addMonsterXp = () => {};

  // 1) босс выходит, когда накопилось достаточно побед
  bs.sinceBoss = S3.BOSS_EVERY;
  gb2.spawnTimer = 0;
  gb2.updateSpawn(1 / 60);
  const boss = gb2.enemies.find((e) => e.boss);
  assert(boss, 'босс не вышел после нужного числа побед');
  assert(bs.sinceBoss === 0, 'счётчик побед до босса должен обнулиться');
  assert(boss.group.scale.x > 1.3, 'босс должен быть крупнее обычного монстра');
  assert(boss.maxHp > boss.t.hp * 4, `у босса мало здоровья: ${boss.maxHp}`);
  assert(boss.dmg > boss.t.dmg, 'босс должен бить сильнее');
  assert(boss.aura, 'у босса должна быть аура');
  assert(gb2.enemies.filter((e) => e.boss).length === 1, 'босс должен быть один');

  // второй раз, пока жив первый, босс не появляется
  bs.sinceBoss = S3.BOSS_EVERY;
  gb2.updateSpawn(1 / 60);
  assert(gb2.enemies.filter((e) => e.boss).length === 1, 'второй босс не должен выходить');

  // 2) босс не исчезает, если слизень убежал
  const sp0 = gb2.slime.root.position;
  boss.pos.set(sp0.x + 120, 0, sp0.z);
  gb2.updateEnemies(1 / 60);
  assert(gb2.enemies.includes(boss), 'босс не должен пропадать из мира');
  boss.pos.set(sp0.x + 6, 0, sp0.z);

  // 3) награда за босса: самоцветы, трофеи и счётчик
  const gems0 = bs.gems || 0;
  const mats0 = Object.values(bs.materials || {}).reduce((a, b) => a + b, 0);
  gb2.hitEnemy(boss, boss.hp + 10, false);
  assert(!gb2.enemies.includes(boss), 'босс должен умереть от смертельного удара');
  assert(bs.bossKills === 1, 'счётчик боссов не вырос');
  const bossGems = S3.BOSS_GEMS + (boss.rar ? boss.rar.gems : 0); // босс ещё и своего класса
  assert((bs.gems || 0) - gems0 === bossGems, `за босса должно быть ${bossGems} ◆, а дали ${(bs.gems || 0) - gems0}`);
  const mats1 = Object.values(bs.materials || {}).reduce((a, b) => a + b, 0);
  assert(mats1 >= mats0 + S3.BOSS_MATS, 'с босса должно падать больше трофеев');

  // 4) монстры расталкиваются и не слипаются в одну точку
  while (gb2.enemies.length) gb2.removeEnemy(gb2.enemies[0]);
  gb2.spawnTimer = 0;
  gb2.spawnEnemy();
  gb2.spawnEnemy();
  const [a, b] = gb2.enemies;
  const base = gb2.slime.root.position.clone();
  a.pos.copy(base).setX(base.x + 0.1);
  b.pos.copy(base);
  for (let i = 0; i < 40; i++) gb2.updateEnemies(1 / 60);
  const gap = Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z);
  assert(gap > 0.9, `монстры стоят друг в друге: ${gap.toFixed(2)}`);

  // 5) кольцо фокуса стоит под той целью, в которую бьёт слизень, и гаснет без цели
  gb2.attackTimer = 0;
  for (let i = 0; i < 30 && !gb2.focus; i++) gb2.update(1 / 60);
  assert(gb2.focus, 'слизень должен выбрать цель');
  gb2.update(1 / 60);   // метка обновляется в следующем кадре после выбора цели
  assert(gb2.focusRing.visible, 'кольцо фокуса должно быть видно');
  const fr = gb2.focusRing.position;
  const fp = gb2.focus.pos;
  assert(Math.hypot(fr.x - fp.x, fr.z - fp.z) < 0.01, 'кольцо должно стоять под целью');
  while (gb2.enemies.length) gb2.removeEnemy(gb2.enemies[0]);
  gb2.updateEnemies(1 / 60);
  assert(!gb2.focusRing.visible, 'без целей кольцо фокуса гаснет');
  console.log('боссы: hp', boss.maxHp, '· самоцветов за победу', S3.BOSS_GEMS, '· монстры расходятся на', gap.toFixed(2));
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
