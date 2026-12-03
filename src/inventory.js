// Экран «Инвентарь»: слизень на подиуме посередине, десять ячеек вокруг него.
//
// Слева — части тела (шапка, взгляд, ядро, хватка, пояс), справа — реликвии-осколки.
// Ячейки стоят двумя дугами-скобками по краям, поэтому фигурка всегда целиком видна.
// Внизу — пауза вращения (как на экране создания персонажа) и действия с выбранным предметом.
//
// Слева сверху — маленькая ячейка-сумка. В ней лежит всё, что выковано, но не надето:
// сетка пять на пять со страницами, поэтому вещи не сваливаются в одну кучу.

import {
  RELIC_SLOTS, getSlot, slotItems, slotCost, canAfford,
  itemArtOf, itemRoll, equippedItem, equippedRoll, equippedInstance, bagItems, bagPageItems,
  BAG_PAGE, isEquipped, instanceByUid,
  itemSet, itemSetTitle, setProgress, setLines, dominantSet, getItem,
} from './equipment.js';
import { SET_IDS } from './skins.js';
import { rarityFrame } from './rarity.js';
import { collectionInfo, dismantleGems, SELL_GEMS } from './state.js';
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

export function createInventory({
  getState, onEquip, onUpgrade, onMaterial = () => {}, onDismantle = () => {}, onSell = () => {},
  api = {}, notify = () => {},
} = {}) {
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
  const bagLimit = document.getElementById('bagLimit');
  const bagCardEl = document.getElementById('bagCard');
  const bagActionBtn = document.getElementById('bagAction');
  const bagDismantleBtn = document.getElementById('bagDismantle');
  const bagSellBtn = document.getElementById('bagSell');
  const bagCloseBtn = document.getElementById('bagClose');

  let open = false;
  // что выбрано: { slot, item } — предмет важен, потому что у ячейки несколько скинов
  let selected = null;
  let spin = true;
  let bagOpen = false;
  let bagPage = 0;
  // сколько вещей игрок уже видел: по этой разнице на кнопке «Инвентарь» горит точка
  let seenOwned = null;
  const openButtons = () => document.querySelectorAll('[data-open-inventory]');

  const slotOf = (id) => getSlot(id);
  // Что надето в ячейке прямо сейчас: у предмета свой набор, своя картинка и свои аффиксы
  const wornItem = (id) => equippedItem(getState(), id);
  // Надет ли именно этот предмет: вещь из сумки сверяем по uid, а не по основе —
  // иначе вторая «шоколадная глазурь» в сумке считалась бы надетой.
  const isSelectedWorn = (sel, slotId, item) => {
    const wornInst = equippedInstance(getState(), slotId);
    if (!wornInst || !item || wornInst.id !== item.id) return false;
    return !sel.uid || sel.uid === wornInst.uid;
  };
  // аффиксы надетого предмета (у снятой ячейки их нет — предмет лежит в сумке)
  const rollOf = (id) => equippedRoll(getState(), id);

  // ---------- ячейки вокруг фигурки ----------
  // Внутри ячейки виден предмет, только если он надет. Сняли — ячейка пустая:
  // в ней остаётся тусклый значок слота, а сам предмет лежит в сумке.
  function cellHtml(id, index, side) {
    const slot = slotOf(id);
    const st = getState();
    if (!slot || !st) return '';
    const level = (st.slots && st.slots[id]) || 0;
    const item = wornItem(id);
    const roll = rollOf(id);
    const equipped = isEquipped(st, id) && !!item;
    const art = equipped ? itemArtOf(item) : '';
    const icon = art
      ? `<img src="${art}" alt="" loading="lazy" />`
      : `<span class="inv-glyph">${slot.icon || '◈'}</span>`;
    const cls = [
      'inv-cell',
      level ? 'open' : 'locked',
      level && !equipped ? 'empty' : '',
      equipped ? 'on' : '',
      // рамка ячейки по классу вещи: каменная, кристальная, самоцветная, с шипами
      equipped && roll ? `r-${rarityFrame(roll.rarity)}` : '',
      selected && selected.slot === id ? 'sel' : '',
      side === 'right' ? 'right' : 'left',
    ].filter(Boolean).join(' ');
    const color = roll ? hex(roll.rarity.color) : '#8a93a5';
    const pos = (side === 'right' ? ARC_RIGHT : ARC_LEFT)[index] || { x: 50, y: 50 };
    return `<button class="${cls}" data-slot="${id}" style="--c:${color};left:${pos.x}%;top:${pos.y}%"`
      + ` aria-label="${slot.title}${equipped ? ` — ${itemSetTitle(item)}` : ' — пусто'}">`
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
    const seed = entry.inst ? entry.inst.seed : null;
    const wrap = itemRoll(entry.slotId, entry.item.id, seed);
    const color = `--c:${hex(wrap ? wrap.roll.rarity.color : 0x8a93a5)}`;
    const art = itemArtOf(entry.item);
    const icon = art
      ? `<img src="${art}" alt="" loading="lazy" />`
      : `<i class="inv-glyph">${entry.item.icon || '◈'}</i>`;
    const uid = entry.inst ? entry.inst.uid : entry.item.id;
    const frame = entry.inst && wrap ? rarityFrame(wrap.roll.rarity) : null;
    const cls = ['bag-cell', 'has', frame ? `r-${frame}` : '',
      selected && selected.uid === uid ? 'sel' : ''].filter(Boolean).join(' ');
    return `<button class="${cls}" data-bag-slot="${entry.slotId}" data-bag-item="${entry.item.id}" data-bag-uid="${uid}"`
      + ` style="${color}" aria-label="${itemSetTitle(entry.item)} ${entry.item.title}">${icon}</button>`;
  }

  function renderBag() {
    const st = getState();
    if (!bagBtn) return;
    const all = bagItems(st);
    if (bagN) bagN.textContent = String(all.length);
    if (bagCount) bagCount.textContent = all.length ? plural(all.length) : 'пусто';
    // коллекция: сколько собрано из возможного и сколько ещё влезет
    const info = collectionInfo(st);
    if (seenOwned === null) seenOwned = info.owned;
    for (const btn of openButtons()) btn.classList.toggle('has-new', info.owned > seenOwned);
    if (bagLimit) {
      bagLimit.textContent = info.full
        ? `Сумка полна: ${info.limit} из ${info.limit} — новые вещи продаются за ◆`
        : `Собрано ${info.owned} из ${info.total} · в сумке ${info.bag} из ${info.limit}, свободно ${info.free}`;
    }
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
  function cardHtml(sel) {
    const st = getState();
    const slot = sel ? slotOf(sel.slot) : null;
    if (!slot || !st) return '';
    const level = (st.slots && st.slots[slot.id]) || 0;
    const worn = wornItem(slot.id);
    const item = (sel.item && getItem(slot.id, sel.item)) || worn || null;
    const locked = level < 1;
    const equipped = isSelectedWorn(sel, slot.id, item);
    // аффиксы — у конкретного экземпляра: в сумке по uid, на слизне — по надетому
    const inst = sel.uid ? instanceByUid(st, sel.uid) : null;
    const seed = inst ? inst.seed : (equipped ? (equippedInstance(st, slot.id) || {}).seed : null);
    const roll = item ? itemRoll(slot.id, item.id, seed).roll : null;
    // сравниваем с тем, что надето в эту же ячейку: игрок должен видеть, станет ли
    // лучше, не надевая вещь. У надетого предмета сравнивать не с чем.
    const wornRoll = !equipped && worn ? equippedRoll(st, slot.id) : null;
    const lines = affixLines(roll, wornRoll);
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

    // набор: сколько частей собрано и что даёт следующая ступень
    let setBlock = '';
    if (item) {
      const prog = setLines(st, itemSet(item));
      const shown = prog.lines.slice(0, 3).map((l) => `<li class="${l.on ? 'good' : ''}">`
        + `${l.on ? '✔' : `${l.need} частей:`} ${l.text}</li>`).join('');
      setBlock = `<div class="inv-set-card">
        <b>Набор «${itemSetTitle(item)}» · ${prog.count} из ${prog.pieces}</b>
        <ul class="inv-affixes">${shown}</ul>
      </div>`;
    }

    return `
      <div class="inv-card-top">
        <span class="inv-chip" style="--c:${color}"><i class="inv-glyph">${slot.icon || '◈'}</i></span>
        <div class="inv-card-head">
          <b class="inv-name">${title}</b>
          <span class="inv-sub">${slot.title} · ур. ${level}${item ? ` · ${itemSetTitle(item)}` : ''}${roll ? ` · ${roll.rarity.title}` : ''}${equipped ? '' : level ? ' · в сумке' : ''}</span>
        </div>
      </div>
      ${lines.length
    ? `<ul class="inv-affixes">${lines.map((l) => {
      // цвет строки: при сравнении — по выгоде относительно надетого, иначе по знаку аффикса
      const cls = l.cmp ? l.cmp.sign : (l.good ? 'good' : 'bad');
      const chip = l.cmp ? `<span class="aff-cmp ${l.cmp.sign}">${l.cmp.text}</span>` : '';
      return `<li class="${cls}"><span class="aff-text">${l.text}</span>${chip}</li>`;
    }).join('')}</ul>`
    : '<p class="inv-note">Без аффиксов: серому классу они не положены.</p>'}
      ${wornRoll && lines.length ? '<p class="inv-note">Справа — выгода по сравнению с надетым.</p>' : ''}
      <p class="inv-desc">${item ? item.desc : ''}</p>
      ${setBlock}
      ${state}
    `;
  }

  function renderCard() {
    const st = getState();
    const slot = selected ? slotOf(selected.slot) : null;
    for (const el of [cardEl, bagCardEl]) if (el) el.classList.add('hidden');
    for (const el of [actionBtn, bagActionBtn, upgradeBtn, bagDismantleBtn, bagSellBtn]) {
      if (el) el.classList.add('hidden');
    }
    if (!slot || !st) {
      root.classList.remove('picked');
      if (hintEl) hintEl.classList.remove('hidden');
      return;
    }
    const level = (st.slots && st.slots[slot.id]) || 0;
    const worn = wornItem(slot.id);
    const item = (selected.item && getItem(slot.id, selected.item)) || worn || null;
    const equipped = isSelectedWorn(selected, slot.id, item);
    const view = bagOpen ? 'bag' : 'ring';
    const host = view === 'bag' ? bagCardEl : cardEl;
    const action = view === 'bag' ? bagActionBtn : actionBtn;
    const upgrade = view === 'bag' ? null : upgradeBtn;

    if (host) {
      host.innerHTML = cardHtml(selected);
      host.classList.remove('hidden');
    }
    root.classList.add('picked');
    if (hintEl) hintEl.classList.add('hidden');

    if (action) {
      action.classList.remove('hidden');
      action.textContent = equipped ? 'Снять' : 'Надеть';
      action.disabled = level < 1 || !item;
    }
    // разбор и продажа — только для вещей из сумки: надетое сначала снимают
    if (view === 'bag' && item && !equipped) {
      if (bagDismantleBtn) {
        bagDismantleBtn.classList.remove('hidden');
        bagDismantleBtn.textContent = `Разобрать: +${dismantleGems(st, item.id)} ◆`;
        bagDismantleBtn.title = 'Предмет из сумки: рубины по тиру ячейки';
      }
      if (bagSellBtn) {
        bagSellBtn.classList.remove('hidden');
        bagSellBtn.textContent = `Продать за ${SELL_GEMS} ◆`;
      }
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

  // ---------- панель наборов ----------
  // Скин больше не покупается: он у предмета. Здесь только видно, сколько частей
  // каждого набора надето и что даёт следующая ступень.
  function renderSets() {
    const list = document.getElementById('invSetList');
    if (!list) return;
    const st = getState();
    if (!st) { list.innerHTML = ''; return; }
    list.innerHTML = SET_IDS.map((setId) => {
      const prog = setProgress(st, setId);
      const next = prog.next;
      const tail = next ? `дальше ${next.need}: ${next.text}` : 'набор собран целиком';
      const cls = ['set-row', prog.count >= prog.pieces ? 'full' : ''].filter(Boolean).join(' ');
      return `<div class="${cls}">
        <span class="skin-sw skin-sw-${setId}" aria-hidden="true"></span>
        <span class="set-body"><b>${itemSetTitle({ set: setId })}</b><span>${tail}</span></span>
        <span class="set-count">${prog.count}/${prog.pieces}</span>
      </div>`;
    }).join('');
  }

  function render() {
    renderStageBg();
    renderRing();
    renderBag();
    renderSets();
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

  // в кольце показываем надетый предмет, а если ячейка пустая — тот, что лежит в сумке
  function itemForSlot(id) {
    const st = getState();
    const worn = wornItem(id);
    if (worn) return worn;
    const inBag = bagItems(st).find((e) => e.slotId === id);
    if (inBag) return inBag.item;
    const slot = slotOf(id);
    return slot ? slotItems(slot)[0] || null : null;
  }

  ring.addEventListener('click', (e) => {
    const cell = e.target.closest('.inv-cell');
    if (!cell) return;
    const id = cell.dataset.slot;
    const same = selected && selected.slot === id && !selected.from;
    selected = same ? null : { slot: id, item: itemForSlot(id)?.id || null };
    render();
  });

  bagGrid?.addEventListener('click', (e) => {
    const cell = e.target.closest('[data-bag-slot]');
    if (!cell) return;
    const slotId = cell.dataset.bagSlot;
    const uid = cell.dataset.bagUid || '';
    const entry = bagItems(getState()).find((x) => (x.inst ? x.inst.uid : x.item.id) === uid);
    const itemId = entry ? entry.item.id : (cell.dataset.bagItem || null);
    const same = selected && selected.uid === uid && selected.from === 'bag';
    selected = same ? null : { slot: slotId, item: itemId, uid, from: 'bag' };
    render();
  });

  function doEquip() {
    if (!selected) return;
    const st = getState();
    const slot = slotOf(selected.slot);
    if (!st || !slot) return;
    const item = (selected.item && getItem(slot.id, selected.item)) || wornItem(slot.id);
    if (!item) return;
    const worn = wornItem(slot.id);
    // этот предмет уже надет — кнопка значит «снять»; иначе надеваем именно его
    // из сумки вещь по определению не надета: там лежит другая копия того же предмета,
    // поэтому «снять» бывает только у ячейки на фигуре
    const isWorn = selected.from !== 'bag' && !!worn && worn.id === item.id;
    const ref = isWorn ? null : (selected.uid || item.id);
    onEquip?.(slot.id, ref);
    render();
  }
  actionBtn.addEventListener('click', doEquip);
  if (bagActionBtn) bagActionBtn.addEventListener('click', doEquip);

  // разбор и продажа выбранной вещи из сумки
  const bagSelectedId = () => (selected && selected.from === 'bag' ? (selected.uid || selected.item) : null);
  if (bagDismantleBtn) {
    bagDismantleBtn.addEventListener('click', () => {
      const id = bagSelectedId();
      if (!id) return;
      const gems = onDismantle?.(id);
      if (gems) selected = null;
      render();
    });
  }
  if (bagSellBtn) {
    bagSellBtn.addEventListener('click', () => {
      const id = bagSelectedId();
      if (!id) return;
      const gems = onSell?.(id);
      if (gems) selected = null;
      render();
    });
  }

  upgradeBtn.addEventListener('click', () => {
    if (!selected) return;
    onUpgrade?.(selected.slot);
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
      // открыли инвентарь — «новое» больше не новое
      seenOwned = collectionInfo(getState()).owned;
      for (const btn of openButtons()) btn.classList.remove('has-new');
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
        const item = wornItem(id);
        return isEquipped(st, id) && item ? (id === 'core' ? '' : item.id) : '';
      };
      const out = { cap: on('cap'), eyes: on('eyes'), hand: on('hand'), skirt: on('skirt') };
      out.coreSkin = isEquipped(st, 'core') ? itemArtOf(wornItem('core')) : '';
      out.relics = RELIC_SLOTS.filter((id) => isEquipped(st, id));
      out.skin = dominantSet(st);   // палитра самого многочисленного набора
      return out;
    },
    markChanged() { render(); },
    notify,
  };
}
