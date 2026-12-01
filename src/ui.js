import { UPGRADES, UPGRADE_GROUPS, CLASSES, WEAPONS, EYES, upgradeCost, xpNeeded, monsterSlots, monsterXpNeeded, monsterHpScale } from './state.js';
import { BIOMES, BIOME_IDS, MONSTER_SLOTS } from './biomes.js';
import { MONSTERS, MATERIALS } from './monsters.js';
import { deathLine, bookPage } from './tips.js';
import { createDeathJelly } from './deathJelly.js';

const COLOR_HEX = { blue: '#3b7ae8', green: '#4fae6a', amber: '#c7893a', violet: '#7e5bb8' };

// DOM-интерфейс: создание слизня, верхняя панель, настройки, нижнее меню, рывок, всплывающие числа.
export function createUI({ onBuy, onReset, onDash, onSettings, onStart, onPick = () => {}, onBiome = () => {}, onMonsters = () => {} }) {
  const $ = (id) => document.getElementById(id);
  const fmt = (n) => Math.floor(n).toLocaleString('ru-RU');

  // ----- создание слизня: два этапа, листание свайпами и стрелками -----
  const createEl = $('create');
  const pick = { cls: 'guard', weapon: 'sword', eyes: 'forest' };
  const LOOKS = Object.keys(CLASSES);
  const WEAPON_IDS = Object.keys(WEAPONS);
  const COLOR_NAME = { blue: 'лазурный облик', green: 'зелёный облик', amber: 'янтарный облик', violet: 'фиолетовый облик' };
  const STAGES = ['Облик', 'Оружие', 'Глаза'];
  const EYE_IDS = Object.keys(EYES);
  let stage = 0;

  const idsFor = (st) => (st === 0 ? LOOKS : st === 1 ? WEAPON_IDS : EYE_IDS);
  const keyFor = (st) => (st === 0 ? 'cls' : st === 1 ? 'weapon' : 'eyes');

  function renderCreate() {
    const ids = idsFor(stage);
    const cur = pick[keyFor(stage)];
    const idx = Math.max(0, ids.indexOf(cur));
    const id = ids[idx];
    if (stage === 0) {
      const c = CLASSES[id];
      $('itemTitle').textContent = c.title;
      $('itemSub').textContent = COLOR_NAME[c.color];
      $('itemDesc').textContent = c.desc;
    } else if (stage === 1) {
      const w = WEAPONS[id];
      $('itemTitle').textContent = w.title;
      $('itemSub').textContent = 'оружие в руке';
      $('itemDesc').textContent = w.desc;
    } else {
      $('itemTitle').textContent = EYES[id].title;
      $('itemSub').textContent = 'взгляд слизня';
      $('itemDesc').textContent = EYES[id].desc;
    }
    $('stageLabel').textContent = `${stage + 1} · ${STAGES[stage]}`;
    $('itemCount').textContent = `${idx + 1} / ${ids.length}`;
    $('dots').innerHTML = ids.map((_, i) => `<i class="${i === idx ? 'on' : ''}"></i>`).join('');
    document.querySelectorAll('.stage-tab').forEach((b) => b.classList.toggle('on', Number(b.dataset.stage) === stage));
    document.querySelectorAll('.stage-tab').forEach((b) => b.setAttribute('aria-selected', String(Number(b.dataset.stage) === stage)));
    $('stageWrap').dataset.stage = String(stage);
    onPick({ ...pick });
  }

  // листание внутри этапа: вправо/влево
  function step(dir) {
    const ids = idsFor(stage);
    const key = keyFor(stage);
    pick[key] = ids[(ids.indexOf(pick[key]) + dir + ids.length) % ids.length];
    renderCreate();
  }

  // переход между этапами: вверх/вниз или вкладки
  function setStage(n) {
    stage = Math.max(0, Math.min(STAGES.length - 1, n));
    renderCreate();
  }

  $('prevItem').addEventListener('click', () => step(-1));
  $('nextItem').addEventListener('click', () => step(1));
  document.querySelectorAll('.stage-tab').forEach((b) =>
    b.addEventListener('click', () => setStage(Number(b.dataset.stage)))
  );

  // свайп по карточке: горизонталь — вариант, вертикаль — этап
  const card = $('podiumCard');
  let sw = null;
  card.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    sw = { x: e.clientX, y: e.clientY };
    card.setPointerCapture(e.pointerId);
  });
  card.addEventListener('pointerup', (e) => {
    if (!sw) return;
    const dx = e.clientX - sw.x;
    const dy = e.clientY - sw.y;
    sw = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
    else if (Math.abs(dy) > 40 && Math.abs(dy) > Math.abs(dx)) setStage(stage + (dy < 0 ? 1 : -1));
  });
  card.addEventListener('pointercancel', () => { sw = null; });

  $('startBtn').addEventListener('click', () => onStart({ ...pick }));
  renderCreate();

  function showCreate(show) {
    createEl.classList.toggle('hidden', !show);
    $('hud').classList.toggle('hidden', show);
  }

  // ----- улучшения: сгруппированная сетка -----
  const upgradesEl = $('upgrades');
  const rows = {};
  for (const [gid, gtitle] of Object.entries(UPGRADE_GROUPS)) {
    const head = document.createElement('div');
    head.className = 'group-title';
    head.textContent = gtitle;
    upgradesEl.appendChild(head);
    const grid = document.createElement('div');
    grid.className = 'grid';
    for (const u of UPGRADES.filter((x) => x.group === gid)) {
      const card = document.createElement('div');
      card.className = 'upgrade frame-thin';
      card.innerHTML = `
        <div class="u-head"><span class="u-ico">${u.icon}</span><span class="u-title">${u.title}</span></div>
        <div class="u-desc">${u.desc}</div>
        <div class="u-foot"><span class="u-lvl"></span><button class="u-buy"></button></div>`;
      card.querySelector('.u-buy').addEventListener('click', () => onBuy(u.id));
      grid.appendChild(card);
      rows[u.id] = card;
    }
    upgradesEl.appendChild(grid);
  }

  // ----- экран смерти: тянущаяся надпись + строки из книги советов -----
  const deathEl = $('death');
  const deathTitle = $('deathTitle');
  const deathSub = $('deathSub');
  const DEATH_TEXT = 'Вы погибли';
  const DEATH_INTRO = 'Слизь медленно стекает по телу…';
  let deathTotal = 1;
  let deathOn = false;
  let jelly = null;

  // надпись собирается заново на каждую смерть: буквы снова падают и снова тянутся
  function buildDeathTitle() {
    deathTitle.innerHTML = [...DEATH_TEXT].map((ch, i) => {
      const delay = (i * 0.09).toFixed(2);
      const len = (0.6 + ((i * 37) % 7) / 10).toFixed(2);
      return `<span class="cw"><span class="drip" style="animation-delay:${delay}s;--len:${len}"></span>`
        + `<span class="ch" style="animation-delay:${delay}s">${ch === ' ' ? '&nbsp;' : ch}</span></span>`;
    }).join('');
    jelly = createDeathJelly(deathTitle);
  }

  // подпись под надписью: на одну смерть одна строка — совет из книги или фраза
  function paintDeathSub() {
    const line = deathLine();
    if (line.kind === 'tip') {
      deathSub.innerHTML = `<span class="tip-n">Совет №${line.n}</span> · ${line.text}`;
    } else {
      deathSub.textContent = line.text;
    }
    deathSub.classList.remove('swap');
  }

  function showDeath(on, total) {
    if (total) deathTotal = total;
    deathOn = on;
    deathEl.classList.toggle('hidden', !on);
    if (on) {
      buildDeathTitle();
      jelly?.start();
      paintDeathSub();
    } else {
      jelly?.stop();
      deathSub.classList.remove('swap');
      deathSub.textContent = DEATH_INTRO;
    }
  }

  function setDeathLeft(left) {
    $('deathSec').textContent = Math.max(0, Math.ceil(left));
    $('deathFill').style.width = `${Math.max(0, Math.min(100, (1 - left / deathTotal) * 100))}%`;
  }

  // ----- книга советов в «Помощи»: из неё же берутся строки на экране смерти -----
  const tipBook = $('tipBook');
  function fillTipBook() {
    if (!tipBook) return;
    tipBook.innerHTML = bookPage(4)
      .map((t) => `<li><span class="tip-n">№${t.n}</span>${t.text}</li>`)
      .join('');
  }
  fillTipBook();

  // ----- биомы: выбор места охоты и монстров, на которых слизень идёт -----
  const biomeListEl = $('biomeList');
  const monsterPickEl = $('monsterPick');
  const slotsEl = $('monsterSlots');
  const materialsEl = $('materials');
  const biomeLvlEl = $('biomeLvl');

  function renderBiomes() {
    const st = cur.state;
    if (!st) return;
    const stage = st.biome || BIOME_IDS[0];
    const slots = monsterSlots(st);
    const mLvl = st.monsterLevel || 1;

    // шапка: уровень монстров и сколько до следующего
    const need = monsterXpNeeded(mLvl);
    const have = Math.floor(st.monsterXp || 0);
    biomeLvlEl.innerHTML = `<b>Монстры ${mLvl}</b>`
      + `<span>крепче ×${monsterHpScale(mLvl).toFixed(2)}</span>`
      + `<span class="bl-bar"><i style="width:${Math.min(100, (have / need) * 100).toFixed(0)}%"></i></span>`
      + `<span>${have}/${need}</span>`;

    // карточки биомов
    biomeListEl.innerHTML = '';
    for (const id of BIOME_IDS) {
      const b = BIOMES[id];
      const locked = (st.level || 1) < b.unlock;
      const card = document.createElement('button');
      card.className = `biome-card${id === stage ? ' on' : ''}${locked ? ' locked' : ''}`;
      card.innerHTML = `
        <span class="bc-ico">${b.icon}</span>
        <span class="bc-body">
          <b class="bc-title">${b.title}</b>
          <span class="bc-sub">${b.sub}</span>
          <span class="bc-mobs">${b.monsters.map((m) => MONSTERS[m] ? MONSTERS[m].title : m).join(' · ')}</span>
          ${locked ? `<span class="bc-lock">откроется на ${b.unlock} уровне</span>` : ''}
        </span>`;
      card.addEventListener('click', () => {
        if (locked) return toast(`Биом откроется на ${b.unlock} уровне слизня`);
        if (id === st.biome) return;
        onBiome(id);
        renderBiomes();
      });
      biomeListEl.appendChild(card);
    }

    // выбранные виды
    const biome = BIOMES[stage] || BIOMES[BIOME_IDS[0]];
    const chosen = (st.monsters || []).filter((m) => biome.monsters.includes(m));
    slotsEl.innerHTML = `Выбрано <b>${chosen.length}</b> из <b>${slots}</b>`
      + (slots > MONSTER_SLOTS ? ' · за «Липкие лапы»' : ' · четвёртый слот даёт «Липкие лапы»');

    monsterPickEl.innerHTML = '';
    for (const kind of biome.monsters) {
      const m = MONSTERS[kind];
      if (!m) continue;
      const on = chosen.includes(kind);
      const chip = document.createElement('button');
      chip.className = `mob-chip${on ? ' on' : ''}`;
      chip.innerHTML = `<span class="mc-ico" style="color:#${m.color.toString(16).padStart(6, '0')}">◉</span>`
        + `<span class="mc-body"><b>${m.title}</b><span>${MATERIALS[m.mat] ? MATERIALS[m.mat].title : 'материал'}</span></span>`;
      chip.addEventListener('click', () => {
        const next = on ? chosen.filter((x) => x !== kind) : [...chosen, kind];
        if (next.length === 0) return toast('Нужен хотя бы один вид — иначе некого бить');
        if (next.length > slots) return toast(`Одновременно можно выбрать не больше ${slots}`);
        onMonsters(next);
        renderBiomes();
      });
      monsterPickEl.appendChild(chip);
    }

    // склад материалов
    const mats = st.materials || {};
    const owned = Object.entries(mats).filter(([, n]) => n > 0);
    materialsEl.innerHTML = owned.length
      ? owned.map(([id, n]) => {
        const m = MATERIALS[id] || { title: id, icon: '◆' };
        return `<div class="mat-row"><span class="mat-ico">${m.icon}</span><span>${m.title}</span><b>${fmt(n)}</b></div>`;
      }).join('')
      : '<div class="mat-empty">Пока пусто — материалы падают с монстров.</div>';
  }

  // ----- вкладки и лист -----
  const sheet = $('sheet');
  const panes = { profile: $('sheetProfile'), upgrades: $('sheetUpgrades'), biomes: $('sheetBiomes'), stats: $('sheetStats'), help: $('sheetHelp'), settings: $('sheetSettings') };
  const titles = { profile: 'Профиль слизня', upgrades: 'Улучшения', biomes: 'Биомы и монстры', stats: 'Летопись слизня', help: 'Помощь', settings: 'Настройки' };
  let activeTab = 'fight';

  // каждый раздел — отдельная страница на весь экран
  function setTab(tab) {
    if (tab === 'fight' || tab === activeTab) {
      activeTab = 'fight';
      sheet.classList.add('hidden');
      sheet.classList.remove('page');
    } else {
      activeTab = tab;
      sheet.classList.remove('hidden');
      sheet.classList.add('page');
      $('pageTitle').textContent = titles[tab] || '';
      if (tab === 'help') fillTipBook();
      if (tab === 'biomes') renderBiomes();
      for (const [k, el] of Object.entries(panes)) el.classList.toggle('hidden', k !== tab);
    }
    for (const b of document.querySelectorAll('.tab')) {
      b.classList.toggle('active', b.dataset.tab === activeTab);
    }
  }
  for (const b of document.querySelectorAll('.tab')) {
    b.addEventListener('click', () => setTab(b.dataset.tab));
  }
  $('pageBack').addEventListener('click', () => setTab('fight'));
  $('profileBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    setTab('profile');
  });
  setTab('fight');

  // ----- рывок -----
  const dashBtn = $('dashBtn');
  dashBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    onDash();
  });

  // ----- настройки (страница) -----
  $('settingsBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    setTab('settings');
  });
  $('reset').addEventListener('click', () => {
    if (confirm('Начать заново? Слизень и прогресс будут потеряны.')) onReset();
  });
  for (const b of document.querySelectorAll('#setQuality button')) {
    b.addEventListener('click', () => onSettings({ quality: b.dataset.v }));
  }
  for (const b of document.querySelectorAll('#setBody button')) {
    b.addEventListener('click', () => onSettings({ body: b.dataset.v }));
  }
  $('setShake').addEventListener('change', (e) => onSettings({ shake: e.target.checked }));
  $('setNumbers').addEventListener('change', (e) => onSettings({ damageNumbers: e.target.checked }));

  function syncSettings(s) {
    for (const b of document.querySelectorAll('#setQuality button')) {
      b.classList.toggle('on', b.dataset.v === s.quality);
    }
    for (const b of document.querySelectorAll('#setBody button')) {
      b.classList.toggle('on', b.dataset.v === (s.body || 'model'));
    }
    $('setShake').checked = s.shake;
    $('setNumbers').checked = s.damageNumbers;
  }

  // ----- обновление -----
  const popups = [];
  const popLayer = $('popups');
  const toastEl = $('toast');
  let toastTimer = null;

  // последние данные прогресса: нужны панели биомов, которая живёт своей жизнью
  let cur = { state: null, stats: null };

  function refresh(state, stats, hp, dashProgress) {
    cur = { state, stats };
    $('lvl').textContent = state.level;
    $('hpText').textContent = `${Math.ceil(hp)}/${Math.round(stats.hpMax)}`;
    $('hpFill').style.width = `${Math.max(0, (hp / stats.hpMax) * 100)}%`;
    $('xpFill').style.width = `${Math.min(100, (state.xp / xpNeeded(state.level)) * 100)}%`;
    $('gold').textContent = fmt(state.gold);

    dashBtn.classList.toggle('ready', dashProgress <= 0);
    dashBtn.style.setProperty('--p', String(dashProgress));

    const c = state.character || {};
    const profRows = [
      ['Облик', (CLASSES[c.cls] || {}).title || '—'],
      ['Оружие', (WEAPONS[c.weapon] || {}).title || '—'],
      ['Глаза', (EYES[c.eyes || 'forest'] || {}).title || '—'],
      ['Уровень', state.level],
      ['Здоровье', `${Math.ceil(hp)} / ${Math.round(stats.hpMax)}`],
      ['Урон за удар', Math.round(stats.dmg)],
      ['Биом', (BIOMES[state.biome] || BIOMES[BIOME_IDS[0]]).title],
      ['Уровень монстров', state.monsterLevel || 1],
      ['Убито врагов', fmt(state.kills || 0)],
      ['Всего урона', fmt(state.totalDamage || 0)],
    ];
    $('profileInfo').innerHTML = profRows.map(([k, v]) => `<div class="prof-row"><span>${k}</span><b>${v}</b></div>`).join('');

    for (const u of UPGRADES) {
      const level = state.levels[u.id] || 0;
      const maxed = !!u.max && level >= u.max;
      const cost = upgradeCost(u, level);
      const card = rows[u.id];
      card.querySelector('.u-lvl').textContent = maxed ? `ур. ${level} · максимум` : `ур. ${level}`;
      const btn = card.querySelector('.u-buy');
      btn.textContent = maxed ? 'готово' : `${fmt(cost)} ⚜`;
      btn.disabled = maxed || state.gold < cost;
    }

    if (activeTab === 'stats') renderStats(state, stats);
    if (activeTab === 'biomes') renderBiomes();
  }

  function renderStats(state, stats) {
    const mins = Math.floor(state.playTime / 60);
    const cls = CLASSES[state.character.cls];
    const wpn = WEAPONS[state.character.weapon];
    const rowsData = [
      ['Облик', cls ? cls.title : '—'],
      ['Оружие', wpn ? wpn.title : '—'],
      ['Уровень', `${state.level} (опыт ${state.xp}/${xpNeeded(state.level)})`],
      ['Урон за удар', Math.round(stats.dmg)],
      ['Скорость атаки', `${(1 / stats.attackInterval).toFixed(2)} в сек`],
      ['Шанс крита', `${Math.round(stats.crit * 100)}%`],
      ['Максимум HP', Math.round(stats.hpMax)],
      ['Скорость', stats.speed.toFixed(1)],
      ['Бонус золота', `×${stats.goldMult.toFixed(2)}`],
      ['Биом', (BIOMES[state.biome] || BIOMES[BIOME_IDS[0]]).title],
      ['Уровень монстров', state.monsterLevel || 1],
      ['Лучший темп', `${state.bestRate || 0} монстров/мин`],
      ['Побед', state.kills],
      ['Нанесено урона', fmt(state.totalDamage)],
      ['Время в игре', `${Math.floor(mins / 60)} ч ${mins % 60} мин`],
    ];
    $('statsList').innerHTML = rowsData
      .map(([k, v]) => `<div class="list-row"><span>${k}</span><span>${v}</span></div>`)
      .join('');
  }

  function popup(pos, text, cls) {
    const el = document.createElement('div');
    el.className = `pop ${cls}`;
    el.textContent = text;
    popLayer.appendChild(el);
    popups.push({ el, pos: pos.clone(), life: 0.9 });
  }

  function updatePopups(camera, dt) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (let i = popups.length - 1; i >= 0; i--) {
      const p = popups[i];
      p.life -= dt;
      p.pos.y += dt * 1.2;
      if (p.life <= 0) {
        p.el.remove();
        popups.splice(i, 1);
        continue;
      }
      const v = p.pos.clone().project(camera);
      p.el.style.left = `${(v.x * 0.5 + 0.5) * w}px`;
      p.el.style.top = `${(-v.y * 0.5 + 0.5) * h}px`;
      p.el.style.opacity = String(Math.min(1, p.life * 2));
    }
  }

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 3200);
  }

  function setDashProgress(p) {
    dashBtn.classList.toggle('ready', p <= 0);
    dashBtn.style.setProperty('--p', String(p));
  }

  return { refresh, popup, updatePopups, toast, syncSettings, showCreate, showDeath, setDeathLeft, setDashProgress, renderBiomes };
}
