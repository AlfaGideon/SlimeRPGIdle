import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  derive, xpNeeded, CLASSES, monsterHpScale, monsterDmgScale, monsterSlots, monsterXpNeeded, chosenInBiome,
  BOSS_EVERY, BOSS_HP, BOSS_DMG, BOSS_XP, BOSS_GEMS, BOSS_MATS, rollDrop, avoidHit,
} from './state.js';
import { MONSTERS } from './monsters.js';
import { BIOMES, BIOME_IDS, getBiome } from './biomes.js';
import { createSlime, updateSlime, slimeSquash, slimeFlash, setWeapon, slimeAttackAnim, impactDelay, weaponMuzzle, slimeMood, setSlimeCore, setSlimeItems } from './slime.js';
import { getModel, normalizeModel } from './assets.js';
import { equippedCoreArt, equippedCoreSkin, equippedSet, dominantSet, itemSetTitle } from './equipment.js';
import { biomeTier, matKey } from './materials.js';
import { rollRarity, rarityStep, RARITY } from './rarity.js';
import { setSlimeRelics, updateSlimeRelics, activeRelicIds } from './relics.js';
import { levelGems } from './skins.js';

const DEATH_TIME = 6; // секунд до возрождения
// Предмет с монстра: обычный шанс маленький, босс отдаёт вещь всегда.
// Дубли не выпадают — аффиксы у предмета постоянные, копия была бы бесполезной.
const ITEM_DROP_CHANCE = 0.02;

const AGGRO_RANGE = 40;
const MAX_PARTICLES = 260;
const DESPAWN_RANGE = 80;
const DASH_TIME = 0.22;
const DASH_SPEED = 26;
const DASH_RADIUS = 3.6;

// Враги описаны в src/monsters.js: там же модели, анимации и материал с дропом.
const ENEMY_TYPES = MONSTERS;

// ---------- пролог: оружие в камне ----------
const INTRO_TIME = 3.8;      // сколько длится вступление
const INTRO_STONE_R = 0.62;  // радиус валуна
const STONE_X = 1.7;         // валун стоит справа-спереди от слизня
const STONE_Z = 0.8;
const STONE_Y = 0.42;        // центр валуна на земле
const HILT_Y = STONE_Y + 0.55; // рукоять торчит над камнем
let stoneGeoShared = null;
const stoneMatShared = new THREE.MeshStandardMaterial({
  color: 0x6f7480, roughness: 0.95, metalness: 0.08, flatShading: true,
});

// Валун: икосаэдр, у которого вершины сдвинуты по гладкой функции от координаты.
// Функция зависит только от позиции, поэтому совпадающие вершины едут одинаково
// и грани не расходятся (геометрия у икосаэдра неиндексированная).
function stoneGeometry() {
  if (stoneGeoShared) return stoneGeoShared;
  const g = new THREE.IcosahedronGeometry(INTRO_STONE_R, 1);
  const pos = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = 1 + (Math.sin(v.x * 7.3 + v.z * 3.1) * 0.5 + Math.sin(v.y * 5.7 + 1.3) * 0.5) * 0.16;
    v.multiplyScalar(n);
    pos.setXYZ(i, v.x, v.y * 0.82, v.z);
  }
  g.computeVertexNormals();
  stoneGeoShared = g;
  return g;
}

const coinGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.08, 20);
const coinMat = new THREE.MeshStandardMaterial({
  color: 0xffd23f, metalness: 0.8, roughness: 0.25, emissive: 0xffa800, emissiveIntensity: 0.45,
});
const particleGeo = new THREE.SphereGeometry(0.13, 6, 5);
const ringGeo = new THREE.RingGeometry(0.85, 1, 40);
ringGeo.rotateX(-Math.PI / 2);

// Стрела: ось геометрии — +Z. Тогда lookAt разворачивает её ровно по полёту; раньше
// цилиндр смотрел поперёк вектора скорости, и стрела «летела» боком/вертикально.
const arrowShaftGeo = new THREE.CylinderGeometry(0.028, 0.028, 1.0, 6);
arrowShaftGeo.rotateX(Math.PI / 2);
const arrowTipGeo = new THREE.ConeGeometry(0.05, 0.16, 6);
arrowTipGeo.rotateX(Math.PI / 2);
const arrowFinGeo = new THREE.BoxGeometry(0.014, 0.13, 0.2);
const arrowShaftMat = new THREE.MeshStandardMaterial({ color: 0x8a6231, roughness: 0.75 });
const arrowTipMat = new THREE.MeshStandardMaterial({ color: 0xb9c0c8, roughness: 0.35, metalness: 0.7 });
const arrowFinMat = new THREE.MeshStandardMaterial({ color: 0xe7dcc4, roughness: 0.8 });
const _arrowAxis = new THREE.Vector3();

function makeArrowMesh() {
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(arrowShaftGeo, arrowShaftMat);
  const tip = new THREE.Mesh(arrowTipGeo, arrowTipMat);
  tip.position.z = 0.56;
  const finA = new THREE.Mesh(arrowFinGeo, arrowFinMat);
  finA.position.z = -0.42;
  const finB = new THREE.Mesh(arrowFinGeo, arrowFinMat);
  finB.position.z = -0.42;
  finB.rotation.z = Math.PI / 2;
  g.add(shaft, tip, finA, finB);
  return g;
}

const barBgMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false });
const barFgMat = new THREE.MeshBasicMaterial({ color: 0x6dff7a });
const barGeo = new THREE.PlaneGeometry(1.2, 0.14);
// Полоса здоровья и аура красятся в цвет класса редкости; материалы общие, по одному на класс.
const rarityBarMat = {};
const rarityAuraMat = {};
function barMatFor(rar) {
  const id = rar ? rar.id : 'grey';
  if (!rarityBarMat[id]) rarityBarMat[id] = new THREE.MeshBasicMaterial({ color: rar ? rar.color : 0x6dff7a });
  return rarityBarMat[id];
}
function auraMatFor(rar) {
  const id = rar ? rar.id : 'grey';
  if (!rarityAuraMat[id]) {
    rarityAuraMat[id] = new THREE.MeshBasicMaterial({
      color: rar ? rar.color : 0xffffff,
      transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide,
    });
  }
  return rarityAuraMat[id];
}
const focusGeo = new THREE.RingGeometry(0.62, 0.78, 36);
const focusMat = new THREE.MeshBasicMaterial({
  color: 0xffe07a, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide,
});
const auraGeo = new THREE.RingGeometry(0.92, 1.08, 40);

function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

// Шаблоны врагов строятся один раз; экземпляры получают SkeletonUtils.clone() со своим скелетом.
const enemyTemplates = {};
function enemyTemplate(kind) {
  if (enemyTemplates[kind]) return enemyTemplates[kind];
  const t = ENEMY_TYPES[kind];
  const src = getModel(t.model);
  const scene = normalizeModel(src.scene, t.height);
  const bar = new THREE.Group();
  const barBg = new THREE.Mesh(barGeo, barBgMat);
  const barFg = new THREE.Mesh(barGeo, barFgMat);
  barFg.position.z = 0.02; // зелёная часть ближе к камере, тёмный фон не перекрывает её
  bar.add(barBg, barFg);
  enemyTemplates[kind] = { scene, clips: src.animations, bar };
  return enemyTemplates[kind];
}

export class Game {
  constructor({ scene, camera, state, ui, settings }) {
    this.scene = scene;
    this.camera = camera;
    this.state = state;
    this.ui = ui;
    this.settings = settings;

    this.stats = derive(state);
    const cls = CLASSES[state.character.cls] || CLASSES.guard;
    this.slime = createSlime({
      highQuality: settings.quality === 'high',
      color: cls.color,
      eyeStyle: this.state.character.eyes || 'forest',
      body: settings.body || 'model',
    });
    setWeapon(this.slime, state.character.weapon);
    this.syncEquipment();
    scene.add(this.slime.root);
    this.arrows = [];
    this.slimeHp = this.stats.hpMax;
    this.slimeMoving = false;
    this.prevPos = this.slime.root.position.clone();
    this.vel = new THREE.Vector3();

    this.enemies = [];
    this.coins = [];
    this.particles = [];
    this.rings = [];

    this.target = null;
    this.dir = new THREE.Vector3();
    this.time = 0;
    this.spawnTimer = 0.5;
    this.attackTimer = 0;
    this.shake = 0;
    this.dashCd = 0;
    this.dashT = 0;
    // куда доворачиваться в бою: угол на цель и сколько секунд его держим
    this.aimYaw = 0;
    this.aimT = 0;
    // кольцо под монстром, на котором сосредоточен слизень
    this.focus = null;
    this.focusRing = new THREE.Mesh(focusGeo, focusMat);
    this.focusRing.rotation.x = -Math.PI / 2;
    this.focusRing.visible = false;
    this.scene.add(this.focusRing);
    this.dashDir = new THREE.Vector3();
    this.dropTimer = 0;
    this.dead = false;
    this.deathLeft = 0;
    this.intro = null; // пролог «оружие в камне» (см. playIntro)
    // биом и монстры: кого слизень выбрал, того и зовёт биом
    this.biome = BIOMES[state.biome] ? state.biome : BIOME_IDS[0];
    this.killLog = [];   // времена убийств за последнюю минуту
    this.slashes = [];
    this.delayed = [];
    this.bolts = [];
  }

  setTarget(p) {
    if (this.intro) return; // во время пролога слизень занят камнем
    this.target = p.clone();
  }

  // Сменить биом: старые враги расходятся, новые приходят из нового набора
  setBiome(id) {
    const biome = BIOMES[id];
    if (!biome) return false;
    this.biome = id;
    this.state.biome = id;
    // Метки прошлого биома не переезжают: здесь выбрано ноль, пока игрок не ткнёт местного.
    // Сам список не чистим — старые виды уйдут по одному, когда их вытеснят новые.
    const slots = monsterSlots(this.state);
    if (!(this.state.monsters || []).length) this.state.monsters = biome.monsters.slice(0, slots);
    for (const e of [...this.enemies]) this.removeEnemy(e);
    this.spawnTimer = 0.9;
    return true;
  }

  // Каких монстров брать в бой (не больше слотов)
  // Выбор монстров живёт одним списком: в нём могут быть виды прошлых биомов.
  // Держим последние выбранные — они и есть актуальные.
  setMonsters(ids) {
    const slots = monsterSlots(this.state);
    const list = [...new Set((ids || []).filter((m) => ENEMY_TYPES[m]))].slice(-slots);
    this.state.monsters = list.length ? list : getBiome(this.biome).monsters.slice(0, slots);
    return this.state.monsters;
  }

  // Рывок: короткий бросок вперёд, который бьёт врагов по пути.
  dash() {
    if (this.dashCd > 0 || this.dead || this.intro) return false;
    const sp = this.slime.root.position;
    if (this.slimeMoving) {
      this.dashDir.copy(this.dir);
    } else {
      const near = this.nearestEnemy(sp, 12);
      if (near) this.dashDir.set(near.pos.x - sp.x, 0, near.pos.z - sp.z).normalize();
      else this.dashDir.set(Math.sin(this.slime.pivot.rotation.y), 0, Math.cos(this.slime.pivot.rotation.y));
    }
    this.target = null;
    this.dashT = DASH_TIME;
    this.dashCd = this.stats.dashCooldown;
    slimeSquash(this.slime, 1.2);
    slimeMood(this.slime, 'fly');
    this.spawnRing(sp, 0xffd23f, 1, DASH_RADIUS + 1, 0.35);

    const dmg = Math.round(this.stats.dmg * 2);
    for (const e of [...this.enemies]) {
      const d = Math.hypot(e.pos.x - sp.x, e.pos.z - sp.z);
      if (d < DASH_RADIUS + 1) this.hitEnemy(e, dmg, true);
    }
    return true;
  }

  dashProgress() {
    return this.dashCd > 0 ? this.dashCd / this.stats.dashCooldown : 0;
  }

  // Насколько монстр «впереди» слизня: 0 — прямо по курсу, pi — за спиной
  angleTo(e) {
    const sp = this.slime.root.position;
    const want = Math.atan2(e.pos.x - sp.x, e.pos.z - sp.z);
    let d = want - this.slime.pivot.rotation.y;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  nearestEnemy(from, maxD) {
    let best = null;
    let bestD = maxD;
    for (const e of this.enemies) {
      const d = Math.hypot(e.pos.x - from.x, e.pos.z - from.z);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  update(dt) {
    this.time += dt;
    if (this.intro) {
      // пролог: враги ещё не вышли, слизень вытягивает оружие из камня
      this.updateIntro(dt);
      this.updateSlimeVisual(dt);
      this.updateEffects(dt);
      this.shake = Math.max(0, this.shake - dt * 2);
      return;
    }
    if (this.dead) {
      this.deathLeft -= dt;
      if (this.deathLeft <= 0) this.revive();
      this.updateSlimeVisual(dt);
      this.updateEffects(dt);
      this.shake = Math.max(0, this.shake - dt * 2);
      return;
    }
    this.state.playTime += dt;
    this.stats = derive(this.state);
    this.syncEquipment();
    if (this.slimeHp > this.stats.hpMax) this.slimeHp = this.stats.hpMax;
    this.dashCd = Math.max(0, this.dashCd - dt);

    this.updateMovement(dt);
    this.regen(dt);
    this.updateSpawn(dt);
    this.updateEnemies(dt);
    this.updateDelayed(dt);
    this.updateAttack(dt);
    this.updateBolts(dt);
    this.updateCoins(dt);
    this.updateEffects(dt);
    this.updateSlimeVisual(dt);
    updateSlimeRelics(this.slime, dt);
    this.shake = Math.max(0, this.shake - dt * 2);
  }

  // ---------- движение ----------

  updateMovement(dt) {
    const pos = this.slime.root.position;
    this.dir.set(0, 0, 0);

    if (this.dashT > 0) {
      this.dashT -= dt;
      this.dir.copy(this.dashDir);
    } else if (this.target) {
      const dx = this.target.x - pos.x;
      const dz = this.target.z - pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.3) this.target = null;
      else this.dir.set(dx / d, 0, dz / d);
    } else if (this.enemies.length > 0) {
      // автоохота: без касаний слизень идёт к ближайшему врагу
      const near = this.nearestEnemy(pos, Infinity);
      if (near) {
        const d = Math.hypot(near.pos.x - pos.x, near.pos.z - pos.z);
        if (d > this.stats.range * 0.7) this.dir.set((near.pos.x - pos.x) / d, 0, (near.pos.z - pos.z) / d);
      }
    }

    this.slimeMoving = this.dir.lengthSq() > 0;
    if (this.slimeMoving) {
      // движение рывками: толчок медузы даёт основную скорость, между толчками слизень скользит
      const pulse = this.dashT > 0 ? 1 : 0.3 + 0.7 * this.slime.s.thrust;
      const speed = this.dashT > 0 ? DASH_SPEED : this.stats.speed * pulse;
      pos.addScaledVector(this.dir, speed * dt);
      this.slime.pivot.rotation.y = lerpAngle(
        this.slime.pivot.rotation.y, Math.atan2(this.dir.x, this.dir.z), Math.min(1, dt * 10)
      );
    }

    // Разворот к цели: раньше слизень оставался смотреть туда, куда шёл последний раз,
    // и бил/стрелял вбок от собственного лица. Во время замаха доворачиваемся быстро,
    // в паузе между атаками — спокойно и только когда стоим.
    if (this.aimT > 0) {
      this.aimT -= dt;
      const swinging = (this.slime.s.attackT || 0) > 0;
      if (swinging || !this.slimeMoving) {
        const k = Math.min(1, dt * (swinging ? 22 : 9));
        this.slime.pivot.rotation.y = lerpAngle(this.slime.pivot.rotation.y, this.aimYaw, k);
      }
    }

    const inv = dt > 0 ? 1 / dt : 0;
    this.vel.set((pos.x - this.prevPos.x) * inv, 0, (pos.z - this.prevPos.z) * inv);
    this.prevPos.copy(pos);
  }

  regen(dt) {
    if (!this.dead && this.slimeHp > 0 && this.slimeHp < this.stats.hpMax) {
      this.slimeHp = Math.min(this.stats.hpMax, this.slimeHp + this.stats.hpMax * this.stats.regen * dt);
    }
  }

  // ---------- враги ----------

  // Кого зовёт биом: выбранные игроком виды (не больше слотов), иначе весь набор биома
  spawnPool() {
    const biome = getBiome(this.biome);
    // охотимся только на местных: виды прошлых биомов держат место, но не спавнятся здесь
    const chosen = chosenInBiome(this.state, this.biome);
    const slots = monsterSlots(this.state);
    const pool = (chosen.length ? chosen : biome.monsters).filter((m) => ENEMY_TYPES[m]).slice(0, slots);
    return pool.length ? pool : ['frog'];
  }

  updateSpawn(dt) {
    if (this.dead) return;
    this.spawnTimer -= dt;
    const maxAlive = 3 + this.state.level;
    // босс выходит вместо обычной волны, как только набралось достаточно побед
    if ((this.state.sinceBoss || 0) >= BOSS_EVERY && !this.enemies.some((e) => e.boss)) {
      this.state.sinceBoss = 0;
      this.spawnEnemy({ boss: true });
      this.spawnTimer = 1.2;
      return;
    }
    if (this.spawnTimer <= 0 && this.enemies.length < maxAlive) {
      this.spawnEnemy();
      // иногда монстры приходят вдвоём
      if (Math.random() < 0.3 && this.enemies.length < maxAlive) this.spawnEnemy();
      this.spawnTimer = 1.0;
    }
  }

  spawnEnemy({ boss = false, rarity = null } = {}) {
    const pool = this.spawnPool();
    // босс — самый сильный монстр из разрешённых в этом биоме
    const kind = boss ? pool[pool.length - 1] : pool[Math.floor(Math.random() * pool.length)];
    const t = ENEMY_TYPES[kind];
    // класс редкости: серые выходят чаще всех, красные — единицы
    const rar = rarity || rollRarity({ boss });
    const step = rarityStep(rar);
    const tpl = enemyTemplate(kind);

    const group = new THREE.Group();
    const model = SkeletonUtils.clone(tpl.scene);
    group.add(model);
    const bar = tpl.bar.clone();
    const mixer = new THREE.AnimationMixer(model);
    const actions = {};
    for (const c of tpl.clips) actions[c.name] = mixer.clipAction(c);
    const sp = this.slime.root.position;
    const a = Math.random() * Math.PI * 2;
    // босс выходит ближе и на виду, обычные монстры — из тумана
    const r = boss ? 12 + Math.random() * 3 : 18 + Math.random() * 8;
    group.position.set(sp.x + Math.cos(a) * r, 0, sp.z + Math.sin(a) * r);
    group.rotation.y = Math.random() * Math.PI * 2;
    // редкие крупнее: красный заметно больше серого, босс — больше всех
    const baseScale = (boss ? 1.55 : 1) * (1 + step * 0.05);
    group.scale.setScalar(baseScale);

    // враги крепнут от уровня игрока, уровня монстров и класса редкости
    const mLvl = this.state.monsterLevel || 1;
    const hpScale = (boss ? BOSS_HP : 1) * rar.hp;
    const maxHp = Math.round(t.hp * (1 + (this.state.level - 1) * 0.15) * monsterHpScale(mLvl) * hpScale);
    const dmg = t.dmg * monsterDmgScale(mLvl) * (boss ? BOSS_DMG : 1) * rar.dmg;
    const enemy = {
      kind, t, group, bar, fg: bar.children[1],
      pos: group.position,
      hp: maxHp, maxHp,
      dmg,
      boss,
      rar,
      baseScale,
      cd: 0.6,
      hitT: 0,
      phase: Math.random() * 6,
      mixer, actions, cur: null, atkT: 0,
    };
    // полоса здоровья — в цвет класса редкости, у босса шире
    enemy.fg.material = barMatFor(rar);
    if (boss) bar.scale.setScalar(1.7);
    else if (step >= 2) bar.scale.setScalar(1.25);
    // аура под ногами: у босса всегда, у обычных — с жёлтого класса и выше
    if (boss || rar.ring) {
      const aura = new THREE.Mesh(auraGeo, auraMatFor(rar));
      aura.rotation.x = -Math.PI / 2;
      aura.position.y = 0.04;
      aura.scale.setScalar(t.height * (boss ? 0.85 : 0.55));
      group.add(aura);
      enemy.aura = aura;
    }
    if (boss) {
      this.ui.toast(`Босс: ${t.title} (${rar.title.toLowerCase()})!`, 'warn');
    } else if (rar.id === 'pink' || rar.id === 'red') {
      this.ui.toast(`Редкий враг: ${t.title} (${rar.title.toLowerCase()})`, 'warn');
    }
    this.playEnemyAnim(enemy, t.anim.idle);
    this.scene.add(group, bar);
    this.enemies.push(enemy);
  }

  // переключение анимации с плавным переходом; name — имя клипа из модели
  playEnemyAnim(e, name, once = false) {
    if (!name || (e.cur === name && !once)) return;
    const next = e.actions[name];
    if (!next) return;
    if (once) {
      next.setLoop(THREE.LoopOnce, 1);
      next.clampWhenFinished = true;
    } else {
      next.setLoop(THREE.LoopRepeat, Infinity);
      next.clampWhenFinished = false;
    }
    const prev = e.cur ? e.actions[e.cur] : null;
    next.reset().setEffectiveWeight(1).fadeIn(0.18).play();
    if (prev && prev !== next) prev.fadeOut(0.18);
    e.cur = name;
  }

  updateEnemies(dt) {
    const sp = this.slime.root.position;
    for (const e of [...this.enemies]) {
      const dx = sp.x - e.pos.x;
      const dz = sp.z - e.pos.z;
      const d = Math.hypot(dx, dz);

      // далеко ушедших врагов убираем, чтобы мир не копился (босс остаётся: за ним возвращаются)
      if (d > DESPAWN_RANGE && !e.boss) {
        this.removeEnemy(e);
        continue;
      }

      let moved = false;
      if (d < AGGRO_RANGE && d > e.t.range * 0.8) {
        const s = e.t.speed * (e.boss ? 0.75 : 1) * dt;
        e.pos.x += (dx / d) * s;
        e.pos.z += (dz / d) * s;
        moved = true;
      }
      if (d > 0.01) {
        e.group.rotation.y = lerpAngle(e.group.rotation.y, Math.atan2(dx, dz), Math.min(1, dt * 8));
      }

      e.cd -= dt;
      if (d <= e.t.range && e.cd <= 0 && this.slimeHp > 0) {
        e.cd = 1.2;
        e.atkT = 0.7;
        e.hitT = 0.15;
        this.playEnemyAnim(e, e.t.anim.attack, true);
        // урон приходит в момент удара, а не в начале замаха: без этого монстр бил
        // «из ниоткуда», ещё только поднимая лапу
        this.later(0.22, () => {
          if (this.dead || this.slimeHp <= 0) return;
          const sx = this.slime.root.position.x - e.pos.x;
          const sz = this.slime.root.position.z - e.pos.z;
          if (Math.hypot(sx, sz) > e.t.range * 1.4) return; // слизень успел отойти
          this.damageSlime(e.dmg ?? e.t.dmg);
        });
      }
      e.atkT = Math.max(0, e.atkT - dt);
      if (e.atkT <= 0) this.playEnemyAnim(e, moved ? e.t.anim.walk : e.t.anim.idle);
      e.mixer.update(dt);

      e.hitT = Math.max(0, e.hitT - dt);
      e.group.position.y = 0;
      const squash = e.hitT > 0 ? 1 + e.hitT * 2 : 1;
      const base = e.baseScale || 1; // база своя: босс и редкие крупнее обычных
      e.group.scale.set(base * (1 + (squash - 1) * 0.5), base * (1 - (squash - 1) * 0.6), base * (1 + (squash - 1) * 0.5));

      const ratio = Math.max(0, e.hp / e.maxHp);
      const bob = 0;
      e.bar.position.set(e.pos.x, e.t.height * (e.baseScale || 1) + 0.5 + bob, e.pos.z);
      e.bar.visible = e.hp < e.maxHp;
      e.fg.scale.x = Math.max(0.001, ratio);
      e.fg.position.x = -0.6 * (1 - ratio);
      e.bar.quaternion.copy(this.camera.quaternion);
    }
    this.separateEnemies();
    this.updateFocusRing(dt);
  }

  // Кольцо под целью: видно, на ком сосредоточен слизень (стрелы летят именно в него)
  updateFocusRing(dt) {
    const f = this.focus;
    const alive = f && this.enemies.includes(f);
    if (!alive) {
      this.focus = null;
      this.focusRing.visible = false;
      return;
    }
    this.focusT = (this.focusT || 0) + dt;
    const pulse = 0.85 + Math.sin(this.focusT * 6) * 0.12;
    this.focusRing.visible = true;
    this.focusRing.position.set(f.pos.x, 0.05, f.pos.z);
    this.focusRing.scale.setScalar((f.boss ? 2.4 : 1.5) * pulse);
    focusMat.opacity = 0.45 + Math.sin(this.focusT * 6) * 0.15;
  }

  // Монстры не должны собираться в одну точку: пара в одном месте выглядит как один монстр,
  // по ней бьют оба, а игрок не понимает, откуда двойной урон. Мягко расталкиваем пары.
  separateEnemies() {
    const list = this.enemies;
    for (let i = 0; i < list.length; i += 1) {
      const a = list[i];
      for (let j = i + 1; j < list.length; j += 1) {
        const b = list[j];
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const d = Math.hypot(dx, dz);
        const min = (a.boss ? 2.2 : 1.1) + (b.boss ? 2.2 : 1.1);
        if (d < 1e-3) {
          // ровно совпали — разводим в стороны детерминированно
          a.pos.x -= 0.05;
          b.pos.x += 0.05;
          continue;
        }
        if (d < min) {
          const push = (min - d) * 0.5;
          const nx = (dx / d) * push;
          const nz = (dz / d) * push;
          a.pos.x -= nx; a.pos.z -= nz;
          b.pos.x += nx; b.pos.z += nz;
        }
      }
    }
  }

  popup(pos, text, cls) {
    if (this.settings.damageNumbers || cls === 'levelup' || cls === 'gold') this.ui.popup(pos, text, cls);
  }

  hitEnemy(e, dmg, crit) {
    e.hp -= dmg;
    this.state.totalDamage += dmg;
    e.hitT = 0.15;
    this.popup(e.pos.clone().setY(e.t.height + 1), String(dmg), crit ? 'crit' : 'hit');
    this.spawnBurst(e.pos.clone().setY(0.6), e.t.color, 3, 2.5);
    if (e.hp <= 0) this.killEnemy(e);
  }

  // Темп убийств за последнюю минуту — от него растёт уровень монстров
  killsPerMinute() {
    const now = this.time;
    this.killLog = this.killLog.filter((t) => now - t <= 60);
    return this.killLog.length;
  }

  // Опыт уровня монстров: чем чаще убиваешь, тем быстрее он растёт
  addMonsterXp(rate) {
    const st = this.state;
    st.monsterXp = (st.monsterXp || 0) + 1 + Math.min(3, rate / 30);
    while (st.monsterXp >= monsterXpNeeded(st.monsterLevel || 1)) {
      st.monsterXp -= monsterXpNeeded(st.monsterLevel || 1);
      st.monsterLevel = (st.monsterLevel || 1) + 1;
      this.popup(this.slime.root.position.clone().setY(2.8), `Монстры ${st.monsterLevel}`, 'levelup');
      this.ui.toast(`Уровень монстров ${st.monsterLevel}: враги стали крепче`, 'warn');
      slimeMood(this.slime, 'angry');
    }
  }

  killEnemy(e) {
    this.removeEnemy(e);
    const rar = e.rar || RARITY[0];
    this.state.kills++;
    this.state.xp += Math.round(e.t.xp * (e.boss ? BOSS_XP : 1) * rar.xp);
    // счётчик побед по классам — для статистики
    this.state.rarityKills = this.state.rarityKills || {};
    this.state.rarityKills[rar.id] = (this.state.rarityKills[rar.id] || 0) + 1;
    const gems = (e.boss ? BOSS_GEMS : 0) + rar.gems;
    if (gems > 0) {
      this.state.gems = (this.state.gems || 0) + gems;
      this.popup(e.pos.clone().setY(e.t.height + 1.4), `+${gems} ◆`, 'levelup');
      this.spawnRing(e.pos.clone().setY(0.2), rar.color, 1, 4, 0.6);
    }
    if (e.boss) {
      this.state.bossKills = (this.state.bossKills || 0) + 1;
      this.ui.toast(`Босс ${e.t.title} (${rar.title.toLowerCase()}) повержен: +${gems} ◆`, 'ok');
    } else {
      this.state.sinceBoss = Math.min(BOSS_EVERY, (this.state.sinceBoss || 0) + 1);
    }
    // материал с монстра — задел под будущие предметы и их улучшение
    this.state.materials = this.state.materials || {};
    // трофей идёт тиром того биома, где убили: икра из лугов ≠ икра из пустошей
    if (e.t.mat) {
      const key = matKey(e.t.mat, biomeTier(this.state.biome));
      this.state.materials[key] = (this.state.materials[key] || 0) + (e.boss ? BOSS_MATS : 1) * rar.mats;
    }
    this.dropItem(e);
    this.killLog.push(this.time);
    const rate = this.killsPerMinute();
    this.state.bestRate = Math.max(this.state.bestRate || 0, rate);
    this.addMonsterXp(rate);
    const count = Math.max(1, Math.min(5, Math.round(e.t.gold / 4))) * (e.boss ? 3 : 1);
    const goldValue = e.t.gold * rar.gold * (e.boss ? 3 : 1);
    for (let i = 0; i < count; i++) this.spawnCoin(e.pos.x, e.pos.z, goldValue / count);
    this.spawnBurst(e.pos.clone().setY(0.6), e.t.color, 14, 6);
    this.checkLevel();
  }

  // Добыча: с монстра может упасть предмет с чужим скином. Он ложится в сумку,
  // а надев несколько вещей одного набора, игрок получает бонус набора.
  dropItem(e) {
    const st = this.state;
    if (!st) return null;
    if (!e.boss && Math.random() > ITEM_DROP_CHANCE) return null;
    const drop = rollDrop(st, Math.random);
    if (!drop) return null;
    const title = `${itemSetTitle(drop.item)} · ${drop.item.title}`;
    if (drop.fresh) {
      this.ui.toast(`Добыча: ${title} — в сумке`, 'ok');
      this.popup(e.pos.clone().setY(e.t.height + 2.2), '★', 'levelup');
      this.spawnRing(e.pos.clone().setY(0.2), 0xffd36b, 1, 5, 0.7);
    } else {
      // повтор или коллекция полна: вещь выкупают за самоцветы, а не копят бесконечно
      const why = drop.reason === 'full' ? 'Коллекция полна' : 'Повтор';
      this.ui.toast(`${why}: ${title} — продано за ${drop.gems} ◆`, 'warn');
      this.popup(e.pos.clone().setY(e.t.height + 2.2), `+${drop.gems} ◆`, 'levelup');
    }
    return drop;
  }

  removeEnemy(e) {
    this.scene.remove(e.group, e.bar);
    this.enemies = this.enemies.filter((x) => x !== e);
  }

  damageSlime(dmg) {
    if (this.dead) return;
    // Уклонение и блок — два шанса полностью уйти от удара. Оба предела ниже 100 %,
    // поэтому 1 % удара проходит всегда: без этого на высоких уровнях слизень
    // становился неуязвимым и бой терял смысл.
    const avoided = avoidHit(this.stats);
    if (avoided) {
      const pos = this.slime.root.position.clone().setY(2.4);
      this.popup(pos, avoided === 'dodge' ? 'уклонение' : 'блок', avoided);
      slimeMood(this.slime, 'happy');
      return;
    }
    slimeMood(this.slime, 'angry');
    dmg *= 1 - this.stats.armor;
    this.slimeHp -= dmg;
    slimeFlash(this.slime);
    if (this.settings.shake) this.shake = 0.35;
    this.popup(this.slime.root.position.clone().setY(2.4), `-${Math.round(dmg)}`, 'hurt');
    if (this.slimeHp <= 0) this.die();
  }

  // ---------- пролог: оружие в камне ----------

  // Рядом с местом старта вырастает валун, оружие торчит из него клинком вниз.
  // Слизень упирается и выдёргивает его, а камень уходит обратно в землю.
  playIntro() {
    if (this.intro || this.introDone) return false;
    const sl = this.slime;
    if (!sl || !sl.weapon || !sl.hand) return false;

    const stone = new THREE.Group();
    const rock = new THREE.Mesh(stoneGeometry(), stoneMatShared);
    rock.castShadow = true;
    rock.receiveShadow = true;
    stone.add(rock);
    stone.position.set(STONE_X, -1.3, STONE_Z); // лежит под землёй, поднимается по ходу пролога
    stone.rotation.y = 0.6;
    this.scene.add(stone);

    // оружие переезжает в камень: рукоять сверху, клинок в породе
    sl.weapon.removeFromParent();
    stone.add(sl.weapon);
    sl.weapon.position.set(0, 0.55, 0);
    sl.weapon.rotation.set(0, 0, Math.PI);

    // слизень поворачивается к камню и тянется к рукояти
    sl.pivot.rotation.y = 1.1;
    this.hilt = new THREE.Vector3(STONE_X, HILT_Y, STONE_Z);
    sl.handTarget = this.hilt.clone();
    sl.handTargetRot = null;

    this.intro = {
      t: 0,
      stone,
      rock,
      rise: 0,        // насколько оружие уже вышло из камня
      jerk: 0,        // номер рывка
      next: 0.6,      // время следующего рывка
      popped: false,
      fetch: 0,       // короткий перелёт оружия из камня в кисть
    };
    slimeMood(sl, 'pull');
    return true;
  }

  updateIntro(dt) {
    const I = this.intro;
    const sl = this.slime;
    I.t += dt;
    const t = I.t;

    // 1) камень выбирается из земли
    if (t < 0.55) {
      const u = t / 0.55;
      const e = 1 - Math.pow(1 - u, 3);
      I.stone.position.y = -1.3 + (STONE_Y + 1.3) * e;
      if (u > 0.25 && u < 0.3) this.spawnBurst(new THREE.Vector3(STONE_X, 0.15, STONE_Z), 0x6f7480, 8, 3);
    } else if (!I.popped) {
      // 2) натуга: рывки через равные промежутки, камень дрожит, оружие поддаётся
      if (t >= I.next) {
        I.jerk++;
        I.next = t + 0.62;
        I.rise = Math.min(0.4, I.rise + 0.11);
        slimeMood(sl, I.jerk % 2 ? 'pull' : 'angry');
        if (this.settings.shake) this.shake = 0.18;
        this.spawnBurst(new THREE.Vector3(STONE_X, 0.55, STONE_Z), 0x9aa0b4, 3, 2.2);
        if (I.jerk >= 4) {
          // 3) оружие вырвано: кисть возвращается к риге, камень уходит в землю
          I.popped = true;
          I.popT = t;
          // оружие не телепортируется: цепляем к кисти, но с прежним смещением
          // и за пару кадров подтягиваем в ладонь
          const fromWorld = sl.weapon.getWorldPosition(new THREE.Vector3());
          sl.weapon.removeFromParent();
          sl.hand.add(sl.weapon);
          sl.hand.updateWorldMatrix(true, false);
          I.fetchFrom = sl.hand.worldToLocal(fromWorld);
          I.fetch = 0.2;
          sl.weapon.position.copy(I.fetchFrom);
          sl.weapon.rotation.set(0, 0, Math.PI);
          sl.handTarget = null;
          sl.handTargetRot = null;
          slimeMood(sl, 'happy');
          if (this.settings.shake) this.shake = 0.5;
          const at = new THREE.Vector3(STONE_X, 0.9, STONE_Z);
          this.spawnBurst(at, 0xffd23f, 16, 6);
          this.spawnRing(at, 0xffd23f, 0.6, 3.2, 0.45);
          this.ui.toast('Оружие вырвано из камня!', 'ok');
        }
      }
      if (!I.popped) {
        // рукоять поднимается вместе с рывками, камень подрагивает
        sl.weapon.position.y = 0.55 + I.rise;
        this.hilt.y = HILT_Y + I.rise;
        sl.handTarget.copy(this.hilt);
        const wob = t > 0.6 ? Math.sin(t * 34) * 0.012 : 0;
        I.rock.rotation.z = wob;
        I.stone.position.y = STONE_Y + wob * 0.5;
      }
    } else {
      // оружие догоняет кисть
      if (I.fetch > 0) {
        I.fetch = Math.max(0, I.fetch - dt);
        const k = I.fetch / 0.2;
        sl.weapon.position.copy(I.fetchFrom).multiplyScalar(k);
        sl.weapon.rotation.set(0, 0, Math.PI * k);
      }
      // 4) валун медленно уходит в землю
      const u = Math.min(1, (t - I.popT) / 1.0);
      I.stone.position.y = STONE_Y - 1.9 * u * u;
      if (u >= 1) {
        this.scene.remove(I.stone);
        this.spawnBurst(new THREE.Vector3(STONE_X, 0.1, STONE_Z), 0x6f7480, 10, 3);
        this.intro = null;
        this.introDone = true;
        this.spawnTimer = 1.2; // враги появляются не сразу, а когда слизень готов
        return;
      }
    }
    if (t > INTRO_TIME + 1.2) {
      // страховка: пролог не должен застрять ни при каких обстоятельствах
      this.scene.remove(I.stone);
      if (sl.weapon.parent !== sl.hand) { sl.hand.add(sl.weapon); sl.weapon.position.set(0, 0, 0); }
      sl.handTarget = null;
      sl.handTargetRot = null;
      this.intro = null;
      this.introDone = true;
    }
  }

  // Смерть: слизень исчезает, враги расходятся, начинается отсчёт возрождения
  die() {
    this.dead = true;
    this.deathLeft = DEATH_TIME;
    this.slimeHp = 0;
    this.target = null;
    this.dashT = 0;
    this.delayed = [];
    for (const b of this.bolts) this.scene.remove(b.mesh);
    this.bolts = [];
    for (const e of [...this.enemies]) this.removeEnemy(e);
    slimeMood(this.slime, 'sad');
    this.slime.root.visible = false;
    this.ui.showDeath(true, DEATH_TIME);
    this.spawnBurst(this.slime.root.position.clone().setY(0.6), 0x4fae6a, 22, 7);
  }

  revive() {
    this.dead = false;
    this.slimeHp = this.stats.hpMax;
    this.slime.root.position.set(0, 0, 0);
    this.prevPos.set(0, 0, 0);
    this.slime.root.visible = true;
    slimeMood(this.slime, 'happy');
    this.ui.showDeath(false);
    this.ui.toast('Слизень собрался снова. Будь осторожнее!');
  }

  // Снаряжение на слизне: пока следим только за ячейкой ядра — если в ней есть
  // предмет, внутри тела плавает его объёмная версия (src/coreItem.js).
  syncEquipment() {
    if (!this.slime || !this.state) return;
    const art = equippedCoreArt(this.state);
    if (art !== this.coreArt) {
      this.coreArt = art;
      // на шар натягивается непрозрачный скин предмета, а не иконка с прозрачным фоном
      setSlimeCore(this.slime, equippedCoreSkin(this.state));
    }
    // остальные предметы сета: шлем, очки, рукав, пояс
    const set = equippedSet(this.state);
    // «скин» набора теперь не покупка: его задаёт самый многочисленный набор из надетого
    const skin = dominantSet(this.state);
    const key = `${set.cap}|${set.eyes}|${set.hand}|${set.skirt}#${skin}`;
    if (key !== this.setKey) {
      this.setKey = key;
      // скин сета — это его материал и форма шлема, поэтому он идёт вместе с нагрузкой
      setSlimeItems(this.slime, set, { theme: skin });
    }
    // реликвии: осколки вокруг слизня зависят только от того, какие ячейки открыты
    const relics = activeRelicIds(this.state);
    const relicKey = relics.join('|');
    if (relicKey !== this.relicKey) {
      this.relicKey = relicKey;
      setSlimeRelics(this.slime, relics);
    }
  }

  checkLevel() {
    let leveled = false;
    let gems = 0;
    while (this.state.xp >= xpNeeded(this.state.level)) {
      this.state.xp -= xpNeeded(this.state.level);
      this.state.level++;
      gems += levelGems(this.state.level);   // самоцветы за уровни — на скины сета
      leveled = true;
    }
    if (gems) this.state.gems = (this.state.gems || 0) + gems;
    if (leveled) {
      this.stats = derive(this.state);
      this.slimeHp = this.stats.hpMax;
      this.spawnRing(this.slime.root.position, 0x7af0ff, 1, 8, 0.6);
      this.popup(this.slime.root.position.clone().setY(3.5), 'LEVEL UP!', 'levelup');
      slimeMood(this.slime, 'happy');
      this.ui.toast(gems
        ? `Уровень ${this.state.level}! HP восстановлено, +${gems} ◆ самоцвет`
        : `Уровень ${this.state.level}! HP восстановлено`, 'ok');
    }
  }

  // ---------- атака слизня: стиль зависит от оружия ----------

  // отложенное действие: удар и выстрел происходят в нужный кадр анимации
  later(delay, fn) {
    this.delayed.push({ t: delay, fn });
  }

  updateDelayed(dt) {
    for (const d of this.delayed) d.t -= dt;
    const due = this.delayed.filter((d) => d.t <= 0);
    this.delayed = this.delayed.filter((d) => d.t > 0);
    for (const d of due) d.fn();
  }

  updateAttack(dt) {
    this.attackTimer -= dt;
    this.updateArrows(dt);
    if (this.attackTimer > 0 || this.dead) return;

    const sp = this.slime.root.position;
    const target = this.nearestEnemy(sp, this.stats.range);
    if (!target) {
      this.focus = null;
      return;
    }
    this.focus = target;

    // направление на цель: в мире и относительно тела слизня
    const worldAngle = Math.atan2(target.pos.x - sp.x, target.pos.z - sp.z);
    const aimLocal = worldAngle - this.slime.pivot.rotation.y;
    // Разворот к цели: удар начнётся сразу (темп боя не падает), а тело успеет
    // довернуться за время замаха — стрела и клинок уходят туда, куда смотрит слизень.
    this.aimYaw = worldAngle;
    this.aimT = Math.max(0.8, this.stats.attackInterval + 0.2);

    this.attackTimer = this.stats.attackInterval;
    slimeSquash(this.slime, 1);
    slimeAttackAnim(this.slime, worldAngle, this.stats.style, { world: true });

    const style = this.stats.style;
    const delay = impactDelay(this.slime);
    if (style === 'melee') {
      this.later(delay, () => {
        this.spawnSlash(sp, worldAngle, 0xf2e6c0, 2.4);
        this.strike(target);
      });
    } else if (style === 'pierce') {
      // копьё: бьёт всех врагов в узком коридоре перед слизнем
      this.later(delay, () => {
        const fx = Math.sin(worldAngle);
        const fz = Math.cos(worldAngle);
        this.spawnSlash(sp, worldAngle, 0xe8dcb0, 4.2);
        for (const e of [...this.enemies]) {
          const ex = e.pos.x - sp.x;
          const ez = e.pos.z - sp.z;
          const along = ex * fx + ez * fz;
          const across = Math.abs(-ex * fz + ez * fx);
          if (along > 0 && along < this.stats.range && across < 1.0) this.strike(e);
        }
      });
    } else if (style === 'arrow') {
      // стрела летит из лука туда, куда он смотрит в момент выстрела
      this.later(delay, () => {
        // цель могла умереть за время замаха — тогда берём ближайшую на этот момент
        const aimTarget = this.enemies.includes(target)
          ? target
          : this.nearestEnemy(this.slime.root.position, this.stats.range);
        if (!aimTarget) return;
        this.fireArrow(weaponMuzzle(this.slime), aimTarget);
      });
    } else if (style === 'aoe') {
      // посох: магический снаряд из орба, взрывается по области у цели
      this.later(delay, () => {
        const muzzle = weaponMuzzle(this.slime);
        this.fireBolt(muzzle, target);
      });
    }
  }

  // магический снаряд: летит за целью, взрывается и бьёт по области
  fireBolt(from, target) {
    const mesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.22, 2),
      new THREE.MeshBasicMaterial({ color: this.slime.pal.glow })
    );
    mesh.position.copy(from);
    this.scene.add(mesh);
    this.bolts.push({ mesh, target, life: 2.5, trail: 0 });
  }

  updateBolts(dt) {
    for (const b of this.bolts) {
      b.life -= dt;
      const dest = this.enemies.includes(b.target) ? b.target.pos : b.mesh.position;
      const dx = dest.x - b.mesh.position.x;
      const dy = 0.9 - b.mesh.position.y;
      const dz = dest.z - b.mesh.position.z;
      const d = Math.hypot(dx, dy, dz);
      const step = 17 * dt;
      if (d < 0.7 || b.life <= 0) {
        b.life = 0;
        const center = new THREE.Vector3(b.mesh.position.x, 0.2, b.mesh.position.z);
        this.spawnRing(center, 0xc49bff, 0.5, 2.8, 0.4);
        this.spawnBurst(center.clone().setY(0.6), 0xc49bff, 10, 5);
        for (const e of [...this.enemies]) {
          if (Math.hypot(e.pos.x - center.x, e.pos.z - center.z) < 2.8) this.strike(e);
        }
        continue;
      }
      b.mesh.position.x += (dx / d) * Math.min(step, d);
      b.mesh.position.y += (dy / d) * Math.min(step, d);
      b.mesh.position.z += (dz / d) * Math.min(step, d);
      b.trail -= dt;
      if (b.trail <= 0) {
        b.trail = 0.03;
        this.spawnBurst(b.mesh.position.clone(), 0xc49bff, 1, 0.8);
      }
      b.mesh.rotation.y += dt * 12;
    }
    for (const b of this.bolts) {
      if (b.life <= 0) this.scene.remove(b.mesh);
    }
    this.bolts = this.bolts.filter((b) => b.life > 0);
  }

  // Дуга удара перед слизнем, направленная на цель
  spawnSlash(pos, worldAngle, color, radius) {
    const geo = new THREE.RingGeometry(radius * 0.55, radius, 28, 1, -0.9, 1.8);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, 0.9, pos.z);
    mesh.rotation.y = worldAngle - Math.PI / 2;
    this.scene.add(mesh);
    this.slashes.push({ mesh, life: 0.25, max: 0.25 });
  }

  // Один удар по врагу с учётом крита
  strike(e) {
    if (!this.enemies.includes(e)) return;
    const crit = Math.random() < this.stats.crit;
    this.hitEnemy(e, Math.round(this.stats.dmg * (crit ? this.stats.critMult : 1)), crit);
  }

  // Стрела вылетает из лука и летит в ту цель, на которой слизень сосредоточен.
  // Направление — от тетивы к телу монстра, поэтому попадание не зависит от того,
  // насколько ровно тело успело довернуться.
  fireArrow(from, target) {
    const mesh = makeArrowMesh();
    mesh.position.copy(from);
    this.scene.add(mesh);
    const aim = new THREE.Vector3(target.pos.x - from.x, 0.9 - from.y, target.pos.z - from.z);
    if (aim.lengthSq() < 1e-6) aim.set(0, 0, 1);
    aim.normalize();
    // сразу разворачиваем по полёту, чтобы стрела не появлялась боком на первом кадре
    mesh.lookAt(mesh.position.clone().add(aim));
    this.arrows.push({
      mesh,
      vel: aim.clone().multiplyScalar(22),
      life: 1.5,
    });
  }

  updateArrows(dt) {
    for (const a of this.arrows) {
      a.life -= dt;
      a.mesh.position.addScaledVector(a.vel, dt);
      _arrowAxis.copy(a.mesh.position).add(a.vel);
      a.mesh.lookAt(_arrowAxis);
      // попадание: стрела долетела до цели или до любого врага по пути
      for (const e of this.enemies) {
        const d = Math.hypot(e.pos.x - a.mesh.position.x, e.pos.z - a.mesh.position.z);
        if (d < 0.9) {
          this.strike(e);
          a.life = 0;
          break;
        }
      }
    }
    for (const a of this.arrows) {
      if (a.life <= 0) this.scene.remove(a.mesh);
    }
    this.arrows = this.arrows.filter((a) => a.life > 0);
  }

  // ---------- монеты ----------

  spawnCoin(x, z, value) {
    const mesh = new THREE.Mesh(coinGeo, coinMat);
    mesh.castShadow = true;
    mesh.position.set(x + (Math.random() - 0.5), 0.6, z + (Math.random() - 0.5));
    this.scene.add(mesh);
    this.coins.push({
      mesh,
      value,
      vel: new THREE.Vector3((Math.random() - 0.5) * 4, 6 + Math.random() * 3, (Math.random() - 0.5) * 4),
      t: 0,
      magnet: false,
      done: false,
    });
  }

  updateCoins(dt) {
    const sp = this.slime.root.position;
    let gained = 0;
    for (const c of this.coins) {
      c.t += dt;
      const p = c.mesh.position;
      const d = Math.hypot(sp.x - p.x, sp.z - p.z);
      if (!c.magnet && d < this.stats.magnet && c.t > 0.4) c.magnet = true;

      if (c.magnet) {
        const k = Math.min(1, dt * 10);
        p.x += (sp.x - p.x) * k;
        p.z += (sp.z - p.z) * k;
        p.y += (1.1 - p.y) * k;
        if (Math.hypot(sp.x - p.x, sp.z - p.z) < 0.5 && Math.abs(p.y - 1.1) < 0.6) {
          gained += c.value;
          c.done = true;
          this.scene.remove(c.mesh);
        }
      } else {
        c.vel.y -= 22 * dt;
        p.addScaledVector(c.vel, dt);
        if (p.y < 0.3) {
          p.y = 0.3;
          c.vel.y *= -0.4;
          c.vel.x *= 0.7;
          c.vel.z *= 0.7;
        }
      }
      c.mesh.rotation.x += dt * 5;
    }
    this.coins = this.coins.filter((c) => !c.done);

    if (gained > 0) {
      if (Math.random() < 0.5) slimeMood(this.slime, 'eat');
      const add = gained * this.stats.goldMult;
      this.state.gold += add;
      this.popup(sp.clone().setY(2.6), `+${Math.round(add)}`, 'gold');
    }
  }

  // ---------- эффекты ----------

  spawnBurst(pos, color, count, speed) {
    for (let i = 0; i < count && this.particles.length < MAX_PARTICLES; i++) {
      const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.4, roughness: 0.4 });
      const mesh = new THREE.Mesh(particleGeo, mat);
      mesh.position.copy(pos);
      this.scene.add(mesh);
      const life = 0.5 + Math.random() * 0.4;
      this.particles.push({
        mesh,
        vel: new THREE.Vector3((Math.random() - 0.5) * speed, Math.random() * speed * 0.9 + 2, (Math.random() - 0.5) * speed),
        life,
        max: life,
      });
    }
  }

  spawnRing(pos, color, startR, endR, life) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.position.set(pos.x, 0.08, pos.z);
    mesh.scale.setScalar(startR);
    this.scene.add(mesh);
    this.rings.push({ mesh, startR, endR, life, max: life });
  }

  updateEffects(dt) {
    // капли с желе при быстром движении
    this.dropTimer -= dt;
    if (this.slimeMoving && this.stats && this.vel.lengthSq() > 25 && this.dropTimer <= 0) {
      this.dropTimer = 0.08;
      const p = this.slime.root.position;
      this.spawnBurst(new THREE.Vector3(p.x, 0.15, p.z), 0x3ee58f, 1, 1.2);
    }

    for (const p of this.particles) {
      p.vel.y -= 18 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.mesh.position.y < 0.1) {
        p.mesh.position.y = 0.1;
        p.vel.y *= -0.4;
        p.vel.x *= 0.6;
        p.vel.z *= 0.6;
      }
      p.life -= dt;
      p.mesh.scale.setScalar(Math.max(0.01, p.life / p.max));
    }
    for (const p of this.particles) {
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        p.mesh.material.dispose();
      }
    }
    this.particles = this.particles.filter((p) => p.life > 0);

    for (const sl of this.slashes) {
      sl.life -= dt;
      sl.mesh.material.opacity = Math.max(0, sl.life / sl.max) * 0.85;
    }
    for (const sl of this.slashes) {
      if (sl.life <= 0) {
        this.scene.remove(sl.mesh);
        sl.mesh.geometry.dispose();
        sl.mesh.material.dispose();
      }
    }
    this.slashes = this.slashes.filter((sl) => sl.life > 0);

    for (const r of this.rings) {
      r.life -= dt;
      const t = 1 - Math.max(0, r.life) / r.max;
      r.mesh.scale.setScalar(r.startR + (r.endR - r.startR) * t);
      r.mesh.material.opacity = Math.max(0, r.life / r.max) * 0.9;
    }
    for (const r of this.rings) {
      if (r.life <= 0) {
        this.scene.remove(r.mesh);
        r.mesh.material.dispose();
      }
    }
    this.rings = this.rings.filter((r) => r.life > 0);
  }

  updateSlimeVisual(dt) {
    updateSlime(this.slime, dt, this.time, this.vel);
  }
}
