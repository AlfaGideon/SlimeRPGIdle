import { UPGRADES, UPGRADE_GROUPS, CLASSES, WEAPONS, EYES, upgradeCost, xpNeeded } from './state.js';
import { deathLines, pickTipSet, tipNumber } from './tips.js';
import { createDeathJelly } from './deathJelly.js';

const COLOR_HEX = { blue: '#3b7ae8', green: '#4fae6a', amber: '#c7893a', violet: '#7e5bb8' };

// DOM-интерфейс: создание слизня, верхняя панель, настройки, нижнее меню, рывок, всплывающие числа.
export function createUI({ onBuy, onReset, onDash, onSettings, onStart, onPick = () => {} }) {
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
  let subTimer = 0;
  let subSwap = 0;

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

  // подпись под надписью: первая строка своя, дальше — советы из книги
  function paintDeathSub(lines, i) {
    const line = lines[i];
    if (i === 0) {
      deathSub.textContent = line;
      return;
    }
    const [head, ...rest] = line.split(' · ');
    deathSub.innerHTML = `<span class="tip-n">${head}</span> · ${rest.join(' · ')}`;
  }

  function startDeathSub() {
    const lines = deathLines(3);
    let i = 0;
    paintDeathSub(lines, i);
    clearInterval(subTimer);
    clearTimeout(subSwap);
    subTimer = setInterval(() => {
      if (!deathOn) return;
      deathSub.classList.add('swap');
      subSwap = setTimeout(() => {
        if (!deathOn) return;
        i = (i + 1) % lines.length;
        paintDeathSub(lines, i);
        deathSub.classList.remove('swap');
      }, 200);
    }, 1700);
  }

  function showDeath(on, total) {
    if (total) deathTotal = total;
    deathOn = on;
    deathEl.classList.toggle('hidden', !on);
    if (on) {
      buildDeathTitle();
      jelly?.start();
      startDeathSub();
    } else {
      jelly?.stop();
      clearInterval(subTimer);
      clearTimeout(subSwap);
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
    tipBook.innerHTML = pickTipSet(4)
      .map((t) => `<li><span class="tip-n">№${tipNumber(t)}</span>${t.text}</li>`)
      .join('');
  }
  fillTipBook();

  // ----- вкладки и лист -----
  const sheet = $('sheet');
  const panes = { profile: $('sheetProfile'), upgrades: $('sheetUpgrades'), stats: $('sheetStats'), help: $('sheetHelp'), settings: $('sheetSettings') };
  const titles = { profile: 'Профиль слизня', upgrades: 'Улучшения', stats: 'Летопись слизня', help: 'Помощь', settings: 'Настройки' };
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

  function refresh(state, stats, hp, dashProgress) {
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
      ['Убито врагов', fmt(state.kills || 0)],
      ['Всего урона', fmt(state.totalDamage || 0)],
    ];
    $('profileInfo').innerHTML = profRows.map(([k, v]) => `<div class="prof-row"><span>${k}</span><b>${v}</b></div>`).join('');

    for (const u of UPGRADES) {
      const level = state.levels[u.id] || 0;
      const cost = upgradeCost(u, level);
      const card = rows[u.id];
      card.querySelector('.u-lvl').textContent = `ур. ${level}`;
      const btn = card.querySelector('.u-buy');
      btn.textContent = `${fmt(cost)} ⚜`;
      btn.disabled = state.gold < cost;
    }

    if (activeTab === 'stats') renderStats(state, stats);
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

  return { refresh, popup, updatePopups, toast, syncSettings, showCreate, showDeath, setDeathLeft, setDashProgress };
}
