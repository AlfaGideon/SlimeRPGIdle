import { UPGRADES, UPGRADE_GROUPS, CLASSES, WEAPONS, EYES, upgradeCost, xpNeeded, monsterSlots, monsterXpNeeded, monsterHpScale, killsToBoss, BOSS_EVERY, toggleMonster, chosenInBiome, selectedMonsters, explainStats } from './state.js';
import { BIOMES, BIOME_IDS, MONSTER_SLOTS } from './biomes.js';
import { MONSTERS, MATERIALS } from './monsters.js';
import { PALETTE } from './looks.js';

import { deathLine, collect, diarySummary, diaryEntries, KINDS, KIND_IDS, RARITY, DIARY_TOTAL } from './diary.js';
import { createDeathJelly } from './deathJelly.js';
import { matTitle, matIcon, matKey, parseMatKey, tierBiome, ownedByTier, tierNumeral, biomeTier } from './materials.js';

const COLOR_HEX = { blue: '#3b7ae8', green: '#4fae6a', amber: '#c7893a', violet: '#7e5bb8' };

// DOM-интерфейс: создание слизня, верхняя панель, настройки, нижнее меню, рывок, всплывающие числа.
export function createUI({ onBuy, onReset, onDash, onSettings, onStart, onPick = () => {}, onBiome = () => {}, onMonsters = () => {}, onDiary = () => {}, onSlotBuy = () => {}, onEquip = () => {} }) {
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
  // Одна строка на смерть: сразу записываем её в дневник и показываем, что открылось
  function paintDeathSub() {
    const st = cur.state;
    const store = st ? (st.diary = st.diary || {}) : null;
    const line = deathLine({ collected: store });
    const isNew = store ? collect(store, line.id) : line.isNew;
    onDiary(line, isNew); // сохраняем сразу: дневник не должен теряться при перезагрузке
    const kind = KINDS[line.kind] || KINDS.phrase;
    deathSub.innerHTML = `<span class="tip-n">${kind.one}</span> · ${line.text}`
      + (isNew ? '<span class="d-new">новое</span>' : '');
    deathSub.classList.remove('swap');
    return line;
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

  // ----- снаряжение: слизень на подиуме и инвентарь под ним -----
  // На самом слизне никаких ячеек нет — только надетые предметы. Коснулся части тела
  // (или чипа категории) — открылся инвентарь именно этой категории, там же прокачка.
  // ----- биомы: выбор места охоты и монстров, на которых слизень идёт -----
  // Разметку строим один раз, дальше только правим классы и тексты: если пересобирать
  // карточки на каждом refresh, их фоновые картины перезагружаются и раздел мерцает.
  const biomeListEl = $('biomeList');
  const monsterPickEl = $('monsterPick');
  const slotsEl = $('monsterSlots');
  const materialsEl = $('materials');
  const biomeLvlEl = $('biomeLvl');

  // Материал из инвентаря — ссылка сюда: показываем тир, кто его роняет, и даём «Ловить».
  const matFocusEl = $('matFocus');
  const matFocusBody = $('matFocusBody');
  let matFocus = null;      // ключ материала, к которому пришли тапом по ссылке
  let focusSig = '';
  let focusTimer = 0;

  // Кто в этом биоме роняет этот материал: у вида свой трофей, тир — от биома
  function dropMonsters(biomeId, key) {
    const { id, tier } = parseMatKey(key);
    const b = BIOMES[biomeId];
    if (!b || biomeTier(biomeId) !== tier) return [];
    return b.monsters.filter((kind) => MONSTERS[kind] && MONSTERS[kind].mat === id);
  }

  // Подсветить карточку биома и подкрутить к ней список
  function focusBiomeCard(biomeId) {
    const parts = biomeCards.get(biomeId);
    if (!parts) return;
    parts.el.classList.add('focus');
    clearTimeout(focusTimer);
    focusTimer = setTimeout(() => parts.el.classList.remove('focus'), 2600);
    if (typeof parts.el.scrollIntoView === 'function') {
      try { parts.el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      catch { parts.el.scrollIntoView(); }
    }
  }

  // Тап по материалу в инвентаре: уводим в биом его тира, к монстру, с которого он падает
  function openMaterial(key) {
    const st = cur.state;
    if (!st || !key) return;
    const { tier } = parseMatKey(key);
    const biomeId = tierBiome(tier);
    const b = BIOMES[biomeId];
    if (!b) return;
    const locked = (st.level || 1) < b.unlock;
    matFocus = key;
    focusSig = '';
    // биом открыт и это не текущее место охоты — сразу переходим туда, откуда трофей
    if (!locked && st.biome !== biomeId) onBiome(biomeId);
    setTab('biomes', true);   // уже открытые биомы не закрываем повторным тапом
    buildBiomeCards();
    focusBiomeCard(biomeId);
    const who = dropMonsters(biomeId, key).map((k) => MONSTERS[k].title);
    if (locked) toast(`${b.title} откроется на ${b.unlock} уровне слизня`, 'warn');
    else toast(`${matTitle(key)}: падает с ${who.join(', ') || 'монстров этого биома'}`);
  }

  matFocusEl.addEventListener('click', (e) => {
    if (e.target.closest('#matFocusBack')) {
      setTab('upgrades');
      return;
    }
    if (e.target.closest('[data-focus-clear]')) {
      matFocus = null;
      focusSig = '';
      renderBiomes();
      return;
    }
    const farm = e.target.closest('[data-farm]');
    if (!farm) return;
    const st = cur.state;
    if (!st) return;
    const stage = st.biome || BIOME_IDS[0];
    const biome = BIOMES[stage];
    const kind = farm.dataset.farm;
    const res = toggleMonster(st, kind);
    if (!res.ok) return toast(`Уже ловим: ${MONSTERS[kind] ? MONSTERS[kind].title : kind}`, 'warn');
    onMonsters(res.monsters);
    if (res.dropped.length) toast(`Вытеснен ${titleOf(res.dropped[0])} — выбор идёт по очереди`, 'warn');
    renderBiomes();
  });

  // подпись вида монстра для тостов: id → русское название
  const titleOf = (kind) => (MONSTERS[kind] ? MONSTERS[kind].title : kind);

  const LOCK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.2" fill="currentColor" /><path d="M8.4 10.5V8a3.6 3.6 0 0 1 7.2 0v2.5" fill="none" stroke="currentColor" stroke-width="1.9" /></svg>';
  const CHECK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12.6l4.6 4.6L19.6 6.7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" /></svg>';

  const biomeCards = new Map();
  const biomeChips = new Map();
  let biomeCardsBuilt = false;
  let chipsStage = '';
  const biomeSig = new Map();   // id -> последняя сигнатура карточки
  let lvlSig = '';
  let slotsSig = '';
  let chipsSig = '';
  let matSig = '';

  function buildBiomeCards() {
    if (biomeCardsBuilt) return;
    biomeCardsBuilt = true;
    biomeListEl.innerHTML = '';
    biomeCards.clear();
    for (const id of BIOME_IDS) {
      const b = BIOMES[id];
      const card = document.createElement('button');
      card.className = `biome-card art-${id}`;
      card.innerHTML = `
        <span class="bc-badge badge-${id}"></span>
        <span class="bc-body">
          <b class="bc-title">${b.title}</b>
          <span class="bc-weather">${b.icon} ${b.weatherTitle}</span>
          <span class="bc-mobs">${b.monsters.map((m) => (MONSTERS[m] ? MONSTERS[m].title : m)).join(' · ')}</span>
          <span class="bc-lock" style="display:none"></span>
        </span>
        <span class="bc-state"></span>`;
      const parts = {
        el: card,
        lock: card.querySelector('.bc-lock'),
        state: card.querySelector('.bc-state'),
      };
      card.addEventListener('click', () => {
        const st = cur.state;
        if (!st) return;
        if ((st.level || 1) < b.unlock) return toast(`Биом откроется на ${b.unlock} уровне слизня`, 'warn');
        if (st.biome === id) return;
        onBiome(id);
        renderBiomes();
      });
      biomeListEl.appendChild(card);
      biomeCards.set(id, parts);
    }
  }

  function buildMonsterChips(stage) {
    const biome = BIOMES[stage] || BIOMES[BIOME_IDS[0]];
    chipsStage = stage;
    biomeChips.clear();
    chipsSig = '';
    monsterPickEl.innerHTML = '';
    const tier = biomeTier(stage);
    for (const kind of biome.monsters) {
      const m = MONSTERS[kind];
      if (!m) continue;
      const mat = MATERIALS[m.mat] ? MATERIALS[m.mat].title : 'материал';
      const chip = document.createElement('button');
      chip.className = 'mob-chip';
      chip.innerHTML = `<span class="mc-ico" style="color:#${m.color.toString(16).padStart(6, '0')}">◉</span>`
        + `<span class="mc-body"><b>${m.title}</b><span>${mat} ${tierNumeral(tier)}</span></span>`;
      chip.addEventListener('click', () => {
        const st = cur.state;
        if (!st) return;
        const res = toggleMonster(st, kind);
        if (!res.ok) return toast('Нужен хотя бы один вид — иначе некого бить');
        onMonsters(res.monsters);
        if (res.dropped.length) toast(`Вытеснен ${titleOf(res.dropped[0])} — выбор идёт по очереди`);
        renderBiomes();
      });
      monsterPickEl.appendChild(chip);
      biomeChips.set(kind, chip);
    }
  }

  function renderBiomes() {
    const st = cur.state;
    if (!st) return;
    const stage = st.biome || BIOME_IDS[0];
    const slots = monsterSlots(st);
    const mLvl = st.monsterLevel || 1;

    // шапка: уровень монстров и сколько до следующего — только когда цифры меняются
    const need = monsterXpNeeded(mLvl);
    const have = Math.floor(st.monsterXp || 0);
    const lvl = `${mLvl}|${have}|${need}`;
    if (lvl !== lvlSig) {
      lvlSig = lvl;
      biomeLvlEl.innerHTML = `<b>Монстры ${mLvl}</b>`
        + `<span>крепче ×${monsterHpScale(mLvl).toFixed(2)}</span>`
        + `<span class="bl-bar"><i style="width:${Math.min(100, (have / need) * 100).toFixed(0)}%"></i></span>`
        + `<span>${have}/${need}</span>`;
    }

    // карточки биомов: выбираем классом, содержимое не пересобираем
    buildBiomeCards();
    for (const id of BIOME_IDS) {
      const b = BIOMES[id];
      const parts = biomeCards.get(id);
      if (!parts) continue;
      const locked = (st.level || 1) < b.unlock;
      const chosen = id === stage;
      const sig = `${locked ? 1 : 0}${chosen ? 1 : 0}`;
      if (biomeSig.get(id) === sig) continue;
      biomeSig.set(id, sig);
      parts.el.className = `biome-card art-${id}${chosen ? ' on' : ''}${locked ? ' locked' : ''}`;
      parts.lock.style.display = locked ? '' : 'none';
      parts.lock.textContent = locked ? `замок откроется на ${b.unlock} уровне слизня` : '';
      const glyph = locked ? LOCK_SVG : chosen ? CHECK_SVG : '';
      if (parts.state.dataset.glyph !== glyph) {
        parts.state.dataset.glyph = glyph;
        parts.state.innerHTML = glyph;
      }
    }

    // выбранные виды
    const biome = BIOMES[stage] || BIOMES[BIOME_IDS[0]];
    const chosen = chosenInBiome(st, stage);
    const all = selectedMonsters(st);
    const elsewhere = all.length - chosen.length;
    const slotsText = `Выбрано <b>${chosen.length}</b> из <b>${slots}</b>`
      + (elsewhere > 0 ? ` · ещё ${elsewhere} из прошлых биомов — новые вытеснят их по очереди` : '')
      + (slots > MONSTER_SLOTS ? ' · за «Липкие лапы»' : ' · четвёртый слот даёт «Липкие лапы»');
    if (slotsText !== slotsSig) {
      slotsSig = slotsText;
      slotsEl.innerHTML = slotsText;
    }

    if (chipsStage !== stage) buildMonsterChips(stage);

    // ссылка «материал → где добыть»: кто его роняет тут и кнопки «ловить»
    const dropKinds = matFocus ? dropMonsters(stage, matFocus) : [];
    const chipsKey = `${stage}|${chosen.join(',')}|${dropKinds.join(',')}|${matFocus || ''}`;
    if (chipsKey !== chipsSig) {
      chipsSig = chipsKey;
      const drops = new Set(dropKinds);
      for (const [kind, chip] of biomeChips) {
        chip.classList.toggle('on', chosen.includes(kind));
        chip.classList.toggle('drops', drops.has(kind));
      }
    }

    const fSig = `${matFocus || ''}|${stage}|${chosen.join(',')}`;
    if (fSig !== focusSig) {
      focusSig = fSig;
      matFocusEl.classList.toggle('hidden', !matFocus);
      if (matFocus) {
        const tier = parseMatKey(matFocus).tier;
        const fbId = tierBiome(tier);
        const fb = BIOMES[fbId] || biome;
        const locked = (st.level || 1) < fb.unlock;
        const kinds = dropMonsters(fbId, matFocus);
        const who = kinds.length ? kinds.map((k) => MONSTERS[k].title).join(', ') : 'монстры этого биома';
        matFocusBody.innerHTML = `<span class="mf-line"><b>${matTitle(matFocus)}</b>`
          + `<span>${locked ? `тир ${tierNumeral(tier)} · ${fb.title} (откроется на ${fb.unlock} уровне)` : `падает с ${who} · ${fb.title}`}</span></span>`
          + `<span class="mf-actions">`
          + (locked ? '' : kinds.map((k) => `<button class="mf-farm${chosen.includes(k) ? ' on' : ''}" type="button" data-farm="${k}">`
            + `${chosen.includes(k) ? 'ловится' : 'ловить'} · ${MONSTERS[k].title}</button>`).join(''))
          + '<button class="mf-clear" type="button" data-focus-clear aria-label="Скрыть подсказку">✕</button>'
          + '</span>';
      }
    }

    // склад материалов: разложен по тирам, пересобираем только при изменении содержимого
    const groups = ownedByTier(st.materials);
    const matKeySig = groups.map((g) => `${g.tier}:${g.rows.map((r) => `${r.key}=${r.n}`).join(',')}`).join('|');
    if (matKeySig !== matSig) {
      matSig = matKeySig;
      materialsEl.innerHTML = groups.length
        ? groups.map((g) => `<div class="mat-tier"><span class="mt-num">${g.numeral}</span>`
          + `<span class="mt-title">${g.title}</span>`
          + `<span class="mt-sub">материалы тира</span></div>`
          + g.rows.map((r) => `<div class="mat-row"><span class="mat-ico">${r.icon}</span>`
            + `<span>${r.title}</span><b>${fmt(r.n)}</b></div>`).join('')).join('')
        : '<div class="mat-empty">Пока пусто — материалы падают с монстров того биома, где идёт бой.</div>';
    }
  }

  // ----- дневник: коллекция строк со экрана смерти -----
  const diaryListEl = $('diaryList');
  const diaryKindsEl = $('diaryKinds');
  const diaryCountEl = $('diaryCount');
  const diaryFillEl = $('diaryFill');
  let diaryKind = 'tip';
  let diarySeen = -1;

  function renderDiary() {
    const st = cur.state;
    if (!st) return;
    const collected = st.diary || {};
    diarySeen = Object.keys(collected).length;
    const sum = diarySummary(collected);
    diaryCountEl.innerHTML = `<b>${sum.found}</b><span>из ${sum.total}</span>`; // две строки, см. .diary-total
    diaryFillEl.style.width = `${((sum.found / (sum.total || 1)) * 100).toFixed(1)}%`;

    diaryKindsEl.innerHTML = '';
    for (const kind of KIND_IDS) {
      const k = sum.byKind[kind];
      const chip = document.createElement('button');
      chip.className = `dk-chip${kind === diaryKind ? ' on' : ''}`;
      chip.innerHTML = `<b>${KINDS[kind].title}</b><span>${k.found}/${k.total}</span>`;
      chip.addEventListener('click', () => {
        diaryKind = kind;
        renderDiary();
      });
      diaryKindsEl.appendChild(chip);
    }

    const rows = diaryEntries(diaryKind).map((e) => {
      const n = collected[e.id] || 0;
      if (!n) {
        const hint = e.rarity === 'legend' ? 'легендарная строка' : e.rarity === 'rare' ? 'редкая строка' : 'ещё не открыто';
        return `<div class="diary-row locked r-${e.rarity}"><span class="d-mark">?</span><span class="d-text">${hint}</span></div>`;
      }
      const mark = e.rarity === 'legend' ? '★' : e.rarity === 'rare' ? '◆' : '·';
      return `<div class="diary-row r-${e.rarity}"><span class="d-mark">${mark}</span>`
        + `<span class="d-text">${e.text}</span>${n > 1 ? `<span class="d-n">×${n}</span>` : ''}</div>`;
    });
    diaryListEl.innerHTML = rows.join('');
  }

  // ----- вкладки и лист -----
  const sheet = $('sheet');
  const panes = { profile: $('sheetProfile'), upgrades: $('sheetUpgrades'), biomes: $('sheetBiomes'), diary: $('sheetDiary'), settings: $('sheetSettings') };
  const titles = { profile: 'Профиль слизня', upgrades: 'Улучшения', biomes: 'Биомы и монстры', diary: 'Дневник слизи', settings: 'Настройки' };
  let activeTab = 'fight';

  // каждый раздел — отдельная страница на весь экран
  function setTab(tab, force = false) {
    if (!force && (tab === 'fight' || tab === activeTab)) {
      activeTab = 'fight';
      sheet.classList.add('hidden');
      sheet.classList.remove('page');
    } else {
      activeTab = tab;
      sheet.classList.remove('hidden');
      sheet.classList.add('page');
      $('pageTitle').textContent = titles[tab] || '';
      if (tab === 'biomes') renderBiomes();
      if (tab === 'diary') renderDiary();
      if (tab === 'profile' && cur.state && cur.stats) renderStats(cur.state, cur.stats);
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
  const profileBtn = $('profileBtn');
  profileBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setTab('profile');
  });
  // профиль — не <button>, поэтому Enter и пробел обрабатываем сами
  profileBtn.addEventListener('keydown', (e) => {
    if (e.target.closest('#statsBtn')) return;   // Enter на кнопке характеристик — не «профиль»
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      setTab('profile');
    }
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
  for (const b of document.querySelectorAll('#setMusic button')) {
    b.addEventListener('click', () => onSettings({ music: b.dataset.v }));
  }
  const volEl = $('setMusicVol');
  if (volEl) {
    volEl.addEventListener('input', (e) => onSettings({ musicVolume: Number(e.target.value) / 100 }));
  }
  const musicOnEl = $('setMusicOn');
  if (musicOnEl) {
    musicOnEl.addEventListener('change', (e) => onSettings({ musicOn: e.target.checked }));
  }

  function syncSettings(s) {
    for (const b of document.querySelectorAll('#setQuality button')) {
      b.classList.toggle('on', b.dataset.v === s.quality);
    }
    for (const b of document.querySelectorAll('#setBody button')) {
      b.classList.toggle('on', b.dataset.v === (s.body || 'model'));
    }
    $('setShake').checked = s.shake;
    $('setNumbers').checked = s.damageNumbers;
    for (const b of document.querySelectorAll('#setMusic button')) {
      b.classList.toggle('on', b.dataset.v === (s.music || 'dawn'));
    }
    const volEl = $('setMusicVol');
    if (volEl) volEl.value = String(Math.round((s.musicVolume === undefined ? 0.5 : s.musicVolume) * 100));
    const musicOnEl = $('setMusicOn');
    if (musicOnEl) musicOnEl.checked = s.musicOn !== false;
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
    if (statsOpen) renderStats();
    const gemsEl = $('gems');
    if (gemsEl) gemsEl.textContent = fmt(state.gems || 0);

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

    if (activeTab === 'profile') renderStats(state, stats);
    // снаряжение: чипы, инвентарь и что надето на подиуме
    if (activeTab === 'biomes') renderBiomes();
    if (activeTab === 'diary' && Object.keys(state.diary || {}).length !== diarySeen) renderDiary();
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
      ['Урон крита', `×${stats.critMult.toFixed(2)}`],
      ['Максимум HP', Math.round(stats.hpMax)],
      ['Скорость', stats.speed.toFixed(1)],
      ['Бонус золота', `×${stats.goldMult.toFixed(2)}`],
      ['Биом', (BIOMES[state.biome] || BIOMES[BIOME_IDS[0]]).title],
      ['Уровень монстров', state.monsterLevel || 1],
      ['Лучший темп', `${state.bestRate || 0} монстров/мин`],
      ['До босса', `${killsToBoss(state)} из ${BOSS_EVERY} побед`],
      ['Боссов повержено', state.bossKills || 0],
      ['Редких (синие и выше)', ['blue', 'pink', 'red'].reduce((sum, id) => sum + ((state.rarityKills || {})[id] || 0), 0)],
      ['Красных монстров', (state.rarityKills || {}).red || 0],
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

  // Значок тоста: удача и предупреждение — два медальона из кита. Обычные сообщения
  // идут без значка, иначе галочка мозолит глаз на каждой мелочи.
  // ---------- панель характеристик ----------
  // Кнопка под профилем открывает список: значение, рядом «?» — и словами, из каких
  // слоёв это сложилось (плоские прибавки, адаптивные множители, проценты, набор,
  // затухание). Формул на экране нет: только слои, чтобы понять, что усиливать.
  const statsBtn = $('statsBtn');
  const statsPanel = $('statsPanel');
  const statsList = $('statsList');
  const statsClose = $('statsClose');
  let statsOpen = false;
  let statsSig = '';
  const whyOpen = new Set();   // какие строки раскрыты по «?»

  const STAT_GROUPS = {
    attack: 'Атака', defense: 'Защита', mobility: 'Движение', economy: 'Добыча',
  };

  // Числа показываем в тех же единицах, что и итог: % , ×, секунды, штуки.
  // Задача панели — чтобы игрок мог пересчитать итог на бумаге и получить то же.
  const num = (v, d = 1) => {
    const x = Math.abs(v) < 5e-7 ? 0 : v;
    const str = x.toFixed(d);
    return (str.includes('.') ? str.replace(/\.?0+$/, '') : str).replace('.', ',');
  };
  function unitVal(v, fmt) {
    if (fmt === 'pct') return `${num(v * 100, 1)}%`;
    if (fmt === 'x') return `×${num(v, 2)}`;
    if (fmt === 'sec') return `${num(v, 2)} с`;
    return num(v, v >= 100 ? 0 : 1);
  }
  function deltaVal(v, fmt) {
    if (fmt === 'pct') return `${num(v * 100, 1)}%`;
    if (fmt === 'sec') return `${num(v, 2)} с`;
    return num(v, fmt === 'x' ? 2 : (Math.abs(v) >= 100 ? 0 : 1));
  }
  // Плоская прибавка — со знаком, множитель — с «×», потолок — просто результат.
  function stepVal(step, fmt) {
    if (step.op === 'mul') return `×${num(step.value, 2)}`;
    // потолок показывает, насколько он срезал (или поднял) число — это и есть шаг счёта
    if (step.op === 'cap') {
      const d = step.delta === undefined ? 0 : step.delta;
      return `${d < 0 ? '−' : '+'}${deltaVal(Math.abs(d), fmt)}`;
    }
    const sign = step.op === 'add' ? (step.value < 0 ? '−' : '+') : '';
    return `${sign}${deltaVal(Math.abs(step.value), fmt)}`;
  }
  const neutral = (step) => (step.op === 'mul'
    ? Math.abs(step.value - 1) < 1e-9
    : Math.abs(step.value) < 1e-9);

  function renderStats() {
    if (!statsList || !cur.state) return;
    const rows = explainStats(cur.state);
    const sig = rows.map((r) => `${r.key}:${r.value.toFixed(4)}:${r.layers.map((l) => l.after.toFixed(4)).join(',')}`).join('|')
      + `#${[...whyOpen].join(',')}`;
    if (sig === statsSig) return;
    statsSig = sig;

    const byGroup = new Map();
    for (const row of rows) {
      if (!byGroup.has(row.group)) byGroup.set(row.group, []);
      byGroup.get(row.group).push(row);
    }

    statsList.innerHTML = [...byGroup].map(([group, list]) => `
      <div class="stat-group">
        <div class="stat-group-title">${STAT_GROUPS[group] || group}</div>
        ${list.map((row) => {
    const open = whyOpen.has(row.key);
    return `
          <div class="stat-row${open ? ' open' : ''}" data-stat="${row.key}">
            <span class="stat-name">${row.title}</span>
            <b class="stat-val">${unitVal(row.value, row.fmt)}</b>
            <button class="stat-q" data-why="${row.key}" aria-expanded="${open}"
                    aria-label="Как считается: ${row.title}">
              <img src="./ui/kit/icon_help.png" alt="" />
            </button>
            <div class="stat-why"${open ? '' : ' hidden'}>
              <p class="stat-why-main">${row.why}</p>
              <div class="stat-calc">
                <div class="stat-step head"><i>слой</i><b>вклад</b><span>итого</span></div>
                ${row.layers.map((step) => `<div class="stat-step${step.op === 'cap' ? ' cap' : ''}${neutral(step) ? ' dim' : ''}">
                  <i>${step.kind}</i><b>${step.op === 'base' ? '—' : stepVal(step, row.fmt)}</b><span>${unitVal(step.after, row.fmt)}</span>
                </div>`).join('')}
              </div>
              <p class="stat-sum">Итого: <b>${unitVal(row.value, row.fmt)}</b></p>
              ${row.capNote ? `<p class="stat-cap">${row.capNote}</p>` : ''}
            </div>
          </div>`;
  }).join('')}
      </div>`).join('');
  }

  function setStatsOpen(on) {
    statsOpen = on;
    if (!statsPanel || !statsBtn) return;
    statsPanel.classList.toggle('hidden', !on);
    statsBtn.setAttribute('aria-expanded', String(on));
    if (on) {
      statsSig = '';
      renderStats();
    } else {
      whyOpen.clear();
    }
  }

  if (statsBtn) {
    statsBtn.addEventListener('click', (e) => {
      e.stopPropagation();   // кнопка живёт внутри профиля: не открывать профиль
      setStatsOpen(!statsOpen);
    });
  }
  if (statsClose) statsClose.addEventListener('click', () => setStatsOpen(false));
  if (statsList) {
    statsList.addEventListener('click', (e) => {
      const q = e.target.closest('[data-why]');
      if (!q) return;
      e.stopPropagation();
      const key = q.dataset.why;
      if (whyOpen.has(key)) whyOpen.delete(key); else whyOpen.add(key);
      statsSig = '';
      renderStats();
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && statsOpen) setStatsOpen(false);
  });
  document.addEventListener('click', (e) => {
    if (!statsOpen) return;
    if (e.target.closest('#statsPanel') || e.target.closest('#statsBtn')) return;
    setStatsOpen(false);
  });

  const TOAST_ICON = { ok: './ui/kit/toast_ok.png', warn: './ui/kit/toast_warn.png' };
  const escText = (v) => String(v).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  function toast(msg, kind = '') {
    const ico = TOAST_ICON[kind];
    toastEl.dataset.kind = ico ? kind : '';
    toastEl.innerHTML = ico
      ? `<img class="toast-ico" src="${ico}" alt="" aria-hidden="true"><span>${escText(msg)}</span>`
      : `<span>${escText(msg)}</span>`;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 3200);
  }

  function setDashProgress(p) {
    dashBtn.classList.toggle('ready', p <= 0);
    dashBtn.style.setProperty('--p', String(p));
  }

  return { refresh, popup, updatePopups, toast, syncSettings, showCreate, showDeath, setDeathLeft, setDashProgress, renderBiomes, renderDiary, setTab, openMaterial, setStatsOpen };
}
