// Экран «Инвентарь»: слизень на подиуме посередине, десять ячеек вокруг него.
//
// Слева — части тела (шапка, взгляд, ядро, хватка, пояс), справа — реликвии-осколки.
// Ячейки стоят двумя дугами-скобками по краям, поэтому фигурка всегда целиком видна.
// Внизу — пауза вращения (как на экране создания персонажа) и действия с выбранным предметом.
//
// Слева сверху — маленькая ячейка-сумка. В ней лежит всё, что выковано, но не надето:
// сетка пять на пять со страницами, поэтому вещи не сваливаются в одну кучу.

import {
  RELIC_SLOTS, getSlot, slotItems, slotCost, canAfford, itemArt, slotItemRoll,
  itemArtOf, bagItems, bagPageItems, BAG_PAGE, isEquipped,
} from './equipment.js';
import { affixLines, affixTitle, itemAffixes } from './affixes.js';
import { matTitle } from './materials.js';
const fmt = (n) => Number(n || 0).toLocaleString('ru-RU');

const LEFT = ['cap', 'eyes', 'core', 'hand', 'skirt'];
const RIGHT = RELIC_SLOTS;

// Две дуги-скобки по краям сцены: концы подгибаются к центру, середина отходит к краю.
// Так ячейки читаются как «(» и «)» вокруг фигурки и не лезут на неё.
// Экран во весь рост: дуга идёт от шапки до нижней карточки, середина прижата к краю,
// концы подгибаются к фигуре — ячейки читаются как «(» и «)» вокруг слизня.
const ARC_LEFT = [
  { x: 26, y: 26 }, { x: 14, y: 38 }, { x: 8, y: 50 }, { x: 14, y: 62 }, { x: 26, y: 74 },
];
const ARC_RIGHT = ARC_LEFT.map(({ x, y }) => ({ x: 100 - x, y }));

const hex = (color) => `#${Number(color || 0x8a93a5).toString(16).padStart(6, '0')}`;
const plural = (n) => {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} предмет`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return `${n} предмета`;
  return `${n} предметов`;
};

export function createInventory({ getState, onEquip, onUpgrade, onMaterial = () => {}, api = {}, notify = () => {} } = {}) {
  const root = document.getElementById('inventory');
  if (!root) return null;
  const ring = document.getElementById('invRing');
  const cardEl = document.getElementById('invCard');
  const hintEl = document.getElementById('invHint');
  const spinBtn = document.getElementById('invSpin');
  const actionBtn = document.getElementById('invAction');
  const upgradeBtn = document.getElementById('invUpgrade');
  const closeBtn = document.getElementById('invClose');

  // сумка
  const bagBtn = document.getElementById('invBag');
  const bagN = document.getElementById('invBagN');
  const bagPanel = document.getElementById('bagPanel');
  const bagGrid = document.getElementById('bagGrid');
  const bagCount = document.getElementById('bagCount');
  const bagNote = document.getElementById('bagNote');
  const bagPagesEl = document.getElementById('bagPages');
  const bagPrev = document.getElementById('bagPrev');
  const bagNext = document.getElementById('bagNext');
  const bagCardEl = document.getElementById('bagCard');
  const bagActionBtn = document.getElementById('bagAction');
  const bagCloseBtn = document.getElementById('bagClose');

  let open = false;
  let selected = null;
  let spin = true;
  let bagOpen = false;
  let bagPage = 0;

  const slotOf = (id) => getSlot(id);
  const itemOf = (id) => {
    const slot = slotOf(id);
    return slot ? slotItems(slot)[0] : null;
  };
  // slotItemRoll отдаёт пару «предмет + аффиксы»; здесь нужны именно аффиксы
  const rollOf = (id) => {
    const wrap = slotItemRoll(id);
    return wrap ? wrap.roll : null;
  };

  // ---------- ячейки вокруг фигурки ----------
  // Внутри ячейки виден предмет, только если он надет. Сняли — ячейка пустая:
  // в ней остаётся тусклый значок слота, а сам предмет лежит в сумке.
  function cellHtml(id, index, side) {
    const slot = slotOf(id);
    const st = getState();
    if (!slot || !st) return '';
    const level = (st.slots && st.slots[id]) || 0;
    const item = itemOf(id);
    const roll = rollOf(id);
    const equipped = isEquipped(st, id) && !!item;
    const art = equipped ? itemArt(slot) : '';
    const icon = art
      ? `<img src="${art}" alt="" loading="lazy" />`
      : `<span class="inv-glyph">${slot.icon || '◈'}</span>`;
    const cls = [
      'inv-cell',
      level ? 'open' : 'locked',
      level && !equipped ? 'empty' : '',
      equipped ? 'on' : '',
      selected === id ? 'sel' : '',
      side === 'right' ? 'right' : 'left',
    ].filter(Boolean).join(' ');
    const color = roll ? hex(roll.rarity.color) : '#8a93a5';
    const pos = (side === 'right' ? ARC_RIGHT : ARC_LEFT)[index] || { x: 50, y: 50 };
    return `<button class="${cls}" data-slot="${id}" style="--c:${color};left:${pos.x}%;top:${pos.y}%"`
      + ` aria-label="${slot.title}${equipped ? '' : ' — пусто'}">`
      + `${icon}`
      + `<b class="inv-lvl">${level ? level : '·'}</b>`
      + '</button>';
  }

  // Фон сцены — картина текущего биома (те же обои, что на карточках биомов).
  function renderStageBg() {
    const st = getState();
    const biome = (st && st.biome) || 'meadow';
    const stage = document.getElementById('invStage');
    if (!stage) return;
    for (const cls of [...stage.classList]) if (cls.startsWith('art-')) stage.classList.remove(cls);
    stage.classList.add(`art-${biome}`);
  }

  function renderRing() {
    ring.innerHTML = LEFT.map((id, i) => cellHtml(id, i, 'left')).join('')
      + RIGHT.map((id, i) => cellHtml(id, i, 'right')).join('');
  }

  // ---------- сумка: сетка 5×5 ----------
  function bagCellHtml(entry) {
    if (!entry) return '<span class="bag-cell empty" aria-hidden="true"></span>';
    const roll = itemAffixes(entry.slotId, entry.item.id, entry.item.rarity);
    const color = `--c:${hex(roll.rarity.color)}`;
    const art = itemArtOf(entry.item);
    const icon = art
      ? `<img src="${art}" alt="" loading="lazy" />`
      : `<i class="inv-glyph">${entry.item.icon || '◈'}</i>`;
    const cls = ['bag-cell', 'has', selected === entry.slotId && bagOpen ? 'sel' : ''].filter(Boolean).join(' ');
    return `<button class="${cls}" data-bag-slot="${entry.slotId}" style="${color}" aria-label="${entry.item.title}">${icon}</button>`;
  }

  function renderBag() {
    const st = getState();
    if (!bagBtn) return;
    const all = bagItems(st);
    if (bagN) bagN.textContent = String(all.length);
    if (bagCount) bagCount.textContent = all.length ? plural(all.length) : 'пусто';
    if (!bagGrid) return;
    const view = bagPageItems(st, bagPage);
    bagPage = view.page;
    const cells = view.items.slice();
    while (cells.length < BAG_PAGE) cells.push(null);   // сетка всегда 5 × 5
    bagGrid.innerHTML = cells.map((entry) => bagCellHtml(entry)).join('');
    if (bagNote) bagNote.classList.toggle('hidden', view.total > 0);
    if (bagPagesEl) bagPagesEl.textContent = `${view.page + 1} / ${view.pages}`;
    if (bagPrev) bagPrev.disabled = view.page <= 0;
    if (bagNext) bagNext.disabled = view.page >= view.pages - 1;
  }

  // ---------- карточка предмета ----------
  // Одна и та же карточка показывается и над сценой (ячейка на слизне), и в сумке.
  function cardHtml(id) {
    const st = getState();
    const slot = slotOf(id);
    if (!slot || !st) return '';
    const level = (st.slots && st.slots[slot.id]) || 0;
    const item = itemOf(slot.id);
    const roll = rollOf(slot.id);
    const locked = level < 1;
    const equipped = isEquipped(st, slot.id) && !!item;
    const lines = affixLines(roll);
    const cost = slotCost(slot, level);
    const unlockLeft = Math.max(0, (slot.unlock || 1) - (st.level || 1));
    const title = affixTitle(item ? item.title : slot.title, roll);
    const color = roll ? hex(roll.rarity.color) : '#8a93a5';

    // материалы в цене — кнопки-ссылки: ведут в биом, где этот трофей падает
    const mats = cost && cost.mats && cost.mats.length
      ? cost.mats.map((r) => `<button class="sc-mat link" data-mat="${r.key}">${r.need} × ${matTitle(r.id)}</button>`).join(' + ')
      : '';

    const state = locked
      ? `<p class="inv-lock">Ячейка откроется на ${slot.unlock} уровне${unlockLeft ? ` (осталось ${unlockLeft})` : ''}.</p>`
      : `<p class="inv-next">Следующий уровень: <b>${fmt(cost.gold)} ⚜</b>${mats ? ` и ${mats}` : ''}</p>`;

    return `
      <div class="inv-card-top">
        <span class="inv-chip" style="--c:${color}"><i class="inv-glyph">${slot.icon || '◈'}</i></span>
        <div class="inv-card-head">
          <b class="inv-name">${title}</b>
          <span class="inv-sub">${slot.title} · ур. ${level}${roll ? ` · ${roll.rarity.title}` : ''}${equipped ? '' : level ? ' · в сумке' : ''}</span>
        </div>
      </div>
      ${lines.length
    ? `<ul class="inv-affixes">${lines.map((l) => `<li class="${l.good ? 'good' : 'bad'}">${l.text}</li>`).join('')}</ul>`
    : '<p class="inv-note">Без аффиксов: серому классу они не положены.</p>'}
      <p class="inv-desc">${item ? item.desc : ''}</p>
      ${state}
    `;
  }

  function renderCard() {
    const st = getState();
    const slot = selected ? slotOf(selected) : null;
    for (const el of [cardEl, bagCardEl]) if (el) el.classList.add('hidden');
    for (const el of [actionBtn, bagActionBtn, upgradeBtn]) if (el) el.classList.add('hidden');
    if (!slot || !st) {
      root.classList.remove('picked');
      if (hintEl) hintEl.classList.remove('hidden');
      return;
    }
    const level = (st.slots && st.slots[slot.id]) || 0;
    const equipped = isEquipped(st, slot.id);
    const view = bagOpen ? 'bag' : 'ring';
    const host = view === 'bag' ? bagCardEl : cardEl;
    const action = view === 'bag' ? bagActionBtn : actionBtn;
    const upgrade = view === 'bag' ? null : upgradeBtn;

    if (host) {
      host.innerHTML = cardHtml(slot.id);
      host.classList.remove('hidden');
    }
    root.classList.add('picked');
    if (hintEl) hintEl.classList.add('hidden');

    if (action) {
      action.classList.remove('hidden');
      action.textContent = equipped ? 'Снять' : 'Надеть';
      action.disabled = level < 1;
    }
    // улучшают ячейку на фигуре; в сумке кнопки «улучшить» нет — там только «надеть»
    if (upgrade) {
      const cost = slotCost(slot, level);
      const afford = canAfford(st, slot);
      const unlockLeft = Math.max(0, (slot.unlock || 1) - (st.level || 1));
      upgrade.classList.remove('hidden');
      upgrade.textContent = level >= 1 ? `Улучшить · ${fmt(cost.gold)} ⚜` : `Открыть · ${fmt(cost.gold)} ⚜`;
      upgrade.disabled = !afford || unlockLeft > 0;
      upgrade.title = unlockLeft > 0
        ? `Нужен ${slot.unlock} уровень слизня`
        : (afford ? 'Улучшить ячейку' : 'Не хватает золота или материалов');
    }
  }

  function render() {
    renderStageBg();
    renderRing();
    renderBag();
    renderCard();
  }

  // ---------- события ----------
  function onCardClick(e) {
    const mat = e.target.closest('[data-mat]');
    if (!mat) return;
    e.stopPropagation();
    onMaterial(mat.dataset.mat);   // «где добыть этот материал»
  }
  cardEl.addEventListener('click', onCardClick);
  if (bagCardEl) bagCardEl.addEventListener('click', onCardClick);

  ring.addEventListener('click', (e) => {
    const cell = e.target.closest('.inv-cell');
    if (!cell) return;
    selected = selected === cell.dataset.slot ? null : cell.dataset.slot;
    render();
  });

  bagGrid?.addEventListener('click', (e) => {
    const cell = e.target.closest('[data-bag-slot]');
    if (!cell) return;
    selected = selected === cell.dataset.bagSlot ? null : cell.dataset.bagSlot;
    render();
  });

  function doEquip() {
    if (!selected) return;
    const st = getState();
    const slot = slotOf(selected);
    const item = itemOf(selected);
    if (!st || !slot || !item) return;
    const equipped = isEquipped(st, selected);
    onEquip?.(selected, equipped ? null : item.id);
    render();
  }
  actionBtn.addEventListener('click', doEquip);
  if (bagActionBtn) bagActionBtn.addEventListener('click', doEquip);

  upgradeBtn.addEventListener('click', () => {
    if (!selected) return;
    onUpgrade?.(selected);
    render();
  });

  spinBtn.addEventListener('click', () => {
    spin = !spin;
    api.setSpin?.(spin);
    spinBtn.classList.toggle('paused', !spin);   // значок рисует PNG кита
    spinBtn.setAttribute('aria-label', spin ? 'Пауза вращения' : 'Запустить вращение');
  });

  // ---------- открытие сумки ----------
  function setBag(value) {
    bagOpen = !!value;
    if (!bagPanel) return;
    bagPanel.classList.toggle('hidden', !bagOpen);
    bagPanel.setAttribute('aria-hidden', bagOpen ? 'false' : 'true');
    root.classList.toggle('bag-open', bagOpen);
    if (bagOpen) {
      bagPage = 0;
      selected = null;
    }
    render();
  }

  bagBtn?.addEventListener('click', () => setBag(!bagOpen));
  bagCloseBtn?.addEventListener('click', () => setBag(false));
  bagPrev?.addEventListener('click', () => {
    bagPage = Math.max(0, bagPage - 1);
    render();
  });
  bagNext?.addEventListener('click', () => {
    bagPage += 1;
    render();
  });

  function setOpen(value) {
    open = !!value;
    root.classList.toggle('hidden', !open);
    root.setAttribute('aria-hidden', open ? 'false' : 'true');
    if (open) {
      footOpen?.();
      api.setActive?.(true);
      api.resize?.();
      selected = null;
      setBag(false);
      render();
    } else {
      api.setActive?.(false);
    }
  }

  let footOpen = null;

  // кнопка «Инвентарь» на вкладке «Улучшения» открывает этот экран
  function attachOpenButtons() {
    for (const btn of document.querySelectorAll('[data-open-inventory]')) {
      btn.addEventListener('click', () => setOpen(true));
    }
    closeBtn.addEventListener('click', () => setOpen(false));
    root.addEventListener('click', (e) => {
      if (e.target === root) setOpen(false);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !open) return;
      if (bagOpen) setBag(false);
      else setOpen(false);
    });
  }
  attachOpenButtons();

  return {
    open() { setOpen(true); },
    close() { setOpen(false); },
    toggle() { setOpen(!open); },
    get isOpen() { return open; },
    refresh: render,
    onOpen(fn) { footOpen = fn; },
    // что показать на подиуме: облик и надетые предметы
    currentLoadout() {
      const st = getState();
      if (!st) return {};
      const on = (id) => {
        const item = itemOf(id);
        return isEquipped(st, id) && item ? (id === 'core' ? '' : item.id) : '';
      };
      const out = { cap: on('cap'), eyes: on('eyes'), hand: on('hand'), skirt: on('skirt') };
      out.coreSkin = isEquipped(st, 'core') ? itemArt(slotOf('core')) : '';
      out.relics = RELIC_SLOTS.filter((id) => isEquipped(st, id));
      out.skin = st.skin || 'chocolate';
      return out;
    },
    markChanged() { render(); },
    notify,
  };
}
