import { UPGRADES, UPGRADE_GROUPS, CLASSES, WEAPONS, EYES, upgradeCost, xpNeeded, monsterSlots, monsterXpNeeded, monsterHpScale } from './state.js';
import { BIOMES, BIOME_IDS, MONSTER_SLOTS } from './biomes.js';
import { MONSTERS, MATERIALS } from './monsters.js';
import {
  SLOTS, SLOT_MAX, slotCost, slotTier, slotBonusText, canAfford, itemArt,
} from './equipment.js';
import { PALETTE } from './looks.js';
import { deathLine, collect, diarySummary, diaryEntries, KINDS, KIND_IDS, RARITY, DIARY_TOTAL } from './diary.js';
import { createDeathJelly } from './deathJelly.js';
import { matTitle, ownedByTier, tierNumeral, biomeTier } from './materials.js';

const COLOR_HEX = { blue: '#3b7ae8', green: '#4fae6a', amber: '#c7893a', violet: '#7e5bb8' };

// DOM-интерфейс: создание слизня, верхняя панель, настройки, нижнее меню, рывок, всплывающие числа.
export function createUI({ onBuy, onReset, onDash, onSettings, onStart, onPick = () => {}, onBiome = () => {}, onMonsters = () => {}, onDiary = () => {}, onSlotBuy = () => {} }) {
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

  // ----- снаряжение: фигура слизня и ячейки на ней -----
  // Качается не предмет, а ячейка: чем выше её уровень, тем сильнее предмет внутри.
  const dollEl = $('doll');
  const slotCardEl = $('slotCard');
  let pickedSlot = SLOTS[0].id;
  let dollSig = '';
  let cardSig = '';
  let pressing = false;

  // силуэт слизня: тот же облик, что у героя, цвет берём из палитры класса
  function dollFigure(color) {
    return `<svg class="doll-figure" viewBox="0 0 120 120" aria-hidden="true">
      <defs>
        <radialGradient id="dollBody" cx="38%" cy="26%" r="78%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.95" />
          <stop offset="35%" stop-color="${color}" stop-opacity="0.95" />
          <stop offset="100%" stop-color="#12233a" stop-opacity="0.95" />
        </radialGradient>
      </defs>
      <path d="M60 12c22 0 40 20 41 44 1 17-8 27-20 31 12 4 21 11 21 19 0 8-14 12-42 12s-42-4-42-12c0-8 9-15 21-19-12-4-21-14-20-31C20 32 38 12 60 12z"
        fill="url(#dollBody)" stroke="#1d2a3a" stroke-width="2" stroke-opacity="0.6" />
      <ellipse cx="43" cy="36" rx="13" ry="9" fill="#ffffff" opacity="0.35" transform="rotate(-24 43 36)" />
      <ellipse cx="51" cy="47" rx="4.2" ry="5.6" fill="#12233a" opacity="0.85" />
      <ellipse cx="72" cy="47" rx="4.2" ry="5.6" fill="#12233a" opacity="0.85" />
    </svg>`;
  }

  function renderDoll() {
    const st = cur.state;
    if (!st) return;
    st.slots = st.slots || {};
    const lvl = st.level || 1;
    const pal = PALETTE[(CLASSES[st.character.cls] || {}).color] || PALETTE.blue;
    const hex = `#${(pal.body & 0xffffff).toString(16).padStart(6, '0')}`;
    const sig = pickedSlot + '|' + SLOTS.map((s) => `${s.id}:${st.slots[s.id] || 0}:${canAfford(st, s) ? 1 : 0}:${lvl >= s.unlock ? 1 : 0}`).join(',');
    if (sig === dollSig) return;
    dollSig = sig;
    const slots = SLOTS.map((s) => {
      const level = st.slots[s.id] || 0;
      const locked = lvl < s.unlock;
      const ready = !locked && canAfford(st, s);
      // картинка предмета: у пустой ячейки она бледная, у закрытой — замок
      const face = locked
        ? '<span class="slot-ico">🔒</span>'
        : `<img class="slot-art${level ? '' : ' ghost'}" src="${itemArt(s)}" alt="${s.title}" draggable="false" />`;
      return `<button class="slot${s.id === pickedSlot ? ' on' : ''}${locked ? ' locked' : ''}${ready ? ' ready' : ''}"`
        + ` data-slot="${s.id}" style="--x:${s.x}%;--y:${s.y}%" aria-label="${s.title}">`
        + `${face}`
        + `<span class="slot-lvl">${locked ? s.unlock : (level || '—')}</span></button>`;
    }).join('');
    dollEl.innerHTML = dollFigure(hex) + slots;
  }

  function renderSlotCard() {
    const st = cur.state;
    if (!st || pressing) return;
    const slot = SLOTS.find((s) => s.id === pickedSlot) || SLOTS[0];
    st.slots = st.slots || {};
    st.materials = st.materials || {};
    const level = st.slots[slot.id] || 0;
    const locked = (st.level || 1) < slot.unlock;
    const maxed = level >= SLOT_MAX;
    const afford = !locked && !maxed && canAfford(st, slot);
    const cost = slotCost(slot, level);
    const sig = [pickedSlot, level, locked ? 1 : 0, maxed ? 1 : 0, afford ? 1 : 0, cost.gold,
      cost.mats.map((r) => `${r.key}${r.need}:${st.materials[r.key] || 0}`).join(','), st.gold >= cost.gold ? 1 : 0].join('|');
    if (sig === cardSig) return;
    cardSig = sig;

    const mats = cost.mats.map((r) => {
      const have = st.materials[r.key] || 0;
      // тир прямо в названии: «Лягушачья икра II» — из лугов икра не подойдёт под пустоши
      return `<span class="sc-mat${have >= r.need ? '' : ' short'}">${matTitle(r.key)} <b>${have}/${r.need}</b></span>`;
    }).join('');
    const biomeTitle = (BIOMES[cost.biome] || {}).title || '';
    const btn = locked
      ? `откроется на ${slot.unlock} уровне`
      : maxed ? 'максимум'
        : level === 0 ? 'выковать' : 'улучшить';

    slotCardEl.innerHTML = `
      <div class="sc-head">
        <img class="sc-art${level ? '' : ' ghost'}" src="${itemArt(slot)}" alt="${slot.title}" draggable="false" />
        <span class="sc-titles">
          <b>${slot.title}</b>
          <span>${level ? `${slot.item} · ур. ${level}` : 'пустая ячейка'}</span>
        </span>
        <span class="sc-tier">тир ${slotTier(level)}</span>
      </div>
      <div class="sc-desc">${level ? slot.itemDesc : 'Надень первый предмет — дальше качается сама ячейка.'}</div>
      <div class="sc-bonus">${slot.perLevel} за уровень${level ? ` · сейчас <b>${slotBonusText(slot, level)}</b>` : ''}</div>
      ${locked || maxed ? '' : `
        <div class="sc-cost">
          <span class="sc-mat${st.gold >= cost.gold ? '' : ' short'}">Золото <b>${fmt(st.gold)}/${fmt(cost.gold)}</b></span>
          ${mats}
        </div>
        <div class="sc-from">материалы ${biomeTitle ? `· ${biomeTitle}` : ''}</div>`}
      <button class="sc-buy" data-slot-buy="${slot.id}" ${afford ? '' : 'disabled'}>${btn}</button>`;
  }

  dollEl.addEventListener('click', (e) => {
    const b = e.target.closest('.slot');
    if (!b) return;
    pickedSlot = b.dataset.slot;
    dollSig = '';
    cardSig = '';
    renderDoll();
    renderSlotCard();
  });
  // кнопка живёт внутри перерисовываемой карточки, поэтому ловим клик на контейнере
  slotCardEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-slot-buy]');
    if (!b || b.disabled) return;
    onSlotBuy(b.dataset.slotBuy);
    cardSig = '';
    renderSlotCard();
  });
  for (const el of [dollEl, slotCardEl]) {
    el.addEventListener('pointerdown', () => { pressing = true; });
  }
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) {
    window.addEventListener(ev, () => {
      if (!pressing) return;
      pressing = false;
      cardSig = '';
      renderSlotCard();
    });
  }

  // ----- биомы: выбор места охоты и монстров, на которых слизень идёт -----
  // Разметку строим один раз, дальше только правим классы и тексты: если пересобирать
  // карточки на каждом refresh, их фоновые картины перезагружаются и раздел мерцает.
  const biomeListEl = $('biomeList');
  const monsterPickEl = $('monsterPick');
  const slotsEl = $('monsterSlots');
  const materialsEl = $('materials');
  const biomeLvlEl = $('biomeLvl');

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
        if ((st.level || 1) < b.unlock) return toast(`Биом откроется на ${b.unlock} уровне слизня`);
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
        const chosen = (st.monsters || []).filter((x) => biome.monsters.includes(x));
        const on = chosen.includes(kind);
        const next = on ? chosen.filter((x) => x !== kind) : [...chosen, kind];
        if (next.length === 0) return toast('Нужен хотя бы один вид — иначе некого бить');
        if (next.length > monsterSlots(st)) return toast(`Одновременно можно выбрать не больше ${monsterSlots(st)}`);
        onMonsters(next);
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
    const chosen = (st.monsters || []).filter((m) => biome.monsters.includes(m));
    const slotsText = `Выбрано <b>${chosen.length}</b> из <b>${slots}</b>`
      + (slots > MONSTER_SLOTS ? ' · за «Липкие лапы»' : ' · четвёртый слот даёт «Липкие лапы»');
    if (slotsText !== slotsSig) {
      slotsSig = slotsText;
      slotsEl.innerHTML = slotsText;
    }

    if (chipsStage !== stage) buildMonsterChips(stage);
    const chipsKey = `${stage}|${chosen.join(',')}`;
    if (chipsKey !== chipsSig) {
      chipsSig = chipsKey;
      for (const [kind, chip] of biomeChips) chip.classList.toggle('on', chosen.includes(kind));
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
      if (tab === 'biomes') renderBiomes();
      if (tab === 'diary') renderDiary();
      if (tab === 'profile' && cur.state && cur.stats) renderStats(cur.state, cur.stats);
      if (tab === 'upgrades') { dollSig = ''; cardSig = ''; renderDoll(); renderSlotCard(); }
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

    if (activeTab === 'profile') renderStats(state, stats);
    if (activeTab === 'upgrades') { renderDoll(); renderSlotCard(); }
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

  return { refresh, popup, updatePopups, toast, syncSettings, showCreate, showDeath, setDeathLeft, setDashProgress, renderBiomes, renderDiary, renderDoll, renderSlotCard };
}
