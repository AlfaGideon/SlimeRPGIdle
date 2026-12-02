// Экран «Инвентарь»: слизень на подиуме посередине, десять ячеек вокруг него.
//
// Слева — части тела (шапка, взгляд, ядро, хватка, пояс), справа — реликвии-осколки.
// Ячейки стоят двумя дугами-скобками по краям, поэтому фигурка всегда целиком видна.
// Внизу — пауза вращения (как на экране создания персонажа) и действия с выбранным предметом.

import { SLOTS, RELIC_SLOTS, getSlot, slotItems, slotCost, canAfford, itemArt, slotItemRoll } from './equipment.js';
import { affixLines, affixTitle } from './affixes.js';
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

  let open = false;
  let selected = null;
  let spin = true;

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
  function cellHtml(id, index, side) {
    const slot = slotOf(id);
    const st = getState();
    if (!slot || !st) return '';
    const level = (st.slots && st.slots[id]) || 0;
    const item = itemOf(id);
    const roll = rollOf(id);
    const equipped = level > 0 && st.equipped && st.equipped[id] === (item && item.id);
    const art = itemArt(slot);
    const icon = art
      ? `<img src="${art}" alt="" loading="lazy" />`
      : `<span class="inv-glyph">${slot.icon || '◈'}</span>`;
    const cls = [
      'inv-cell',
      level ? 'open' : 'locked',
      equipped ? 'on' : '',
      selected === id ? 'sel' : '',
      side === 'right' ? 'right' : 'left',
    ].filter(Boolean).join(' ');
    const color = roll ? `#${roll.rarity.color.toString(16).padStart(6, '0')}` : '#8a93a5';
    const pos = (side === 'right' ? ARC_RIGHT : ARC_LEFT)[index] || { x: 50, y: 50 };
    return `<button class="${cls}" data-slot="${id}" style="--c:${color};left:${pos.x}%;top:${pos.y}%" aria-label="${slot.title}">`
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

  // ---------- карточка предмета ----------
  function renderCard() {
    const st = getState();
    const slot = selected ? slotOf(selected) : null;
    if (!slot || !st) {
      cardEl.classList.add('hidden');
      actionBtn.classList.add('hidden');
      upgradeBtn.classList.add('hidden');
      root.classList.remove('picked');
      if (hintEl) hintEl.classList.remove('hidden');
      return;
    }
    const level = (st.slots && st.slots[slot.id]) || 0;
    const item = itemOf(slot.id);
    const roll = rollOf(slot.id);
    const locked = level < 1;
    const equipped = !locked && st.equipped && st.equipped[slot.id] === (item && item.id);
    const lines = affixLines(roll);
    const cost = slotCost(slot, level);
    const afford = canAfford(st, slot);
    const unlockLeft = Math.max(0, (slot.unlock || 1) - (st.level || 1));
    const title = affixTitle(item ? item.title : slot.title, roll);
    const color = roll ? `#${roll.rarity.color.toString(16).padStart(6, '0')}` : '#8a93a5';

    // материалы в цене — кнопки-ссылки: ведут в биом, где этот трофей падает
    const mats = cost && cost.mats && cost.mats.length
      ? cost.mats.map((r) => `<button class="sc-mat link" data-mat="${r.key}">${r.need} × ${matTitle(r.id)}</button>`).join(' + ')
      : '';

    cardEl.innerHTML = `
      <div class="inv-card-top">
        <span class="inv-chip" style="--c:${color}"><i class="inv-glyph">${slot.icon || '◈'}</i></span>
        <div class="inv-card-head">
          <b class="inv-name">${title}</b>
          <span class="inv-sub">${slot.title} · ур. ${level}${roll ? ` · ${roll.rarity.title}` : ''}</span>
        </div>
      </div>
      ${lines.length
    ? `<ul class="inv-affixes">${lines.map((l) => `<li class="${l.good ? 'good' : 'bad'}">${l.text}</li>`).join('')}</ul>`
    : '<p class="inv-note">Без аффиксов: серому классу они не положены.</p>'}
      <p class="inv-desc">${item ? item.desc : ''}</p>
      ${locked
    ? `<p class="inv-lock">Ячейка откроется на ${slot.unlock} уровне${unlockLeft ? ` (осталось ${unlockLeft})` : ''}.</p>`
    : `<p class="inv-next">Следующий уровень: <b>${fmt(cost.gold)} ⚜</b>${mats ? ` и ${mats}` : ''}</p>`}
    `;
    cardEl.classList.remove('hidden');
    root.classList.add('picked');
    if (hintEl) hintEl.classList.add('hidden');

    actionBtn.classList.remove('hidden');
    actionBtn.textContent = equipped ? 'Снять' : 'Надеть';
    actionBtn.disabled = locked;
    upgradeBtn.classList.remove('hidden');
    upgradeBtn.textContent = level >= 1 ? `Улучшить · ${fmt(cost.gold)} ⚜` : `Открыть · ${fmt(cost.gold)} ⚜`;
    upgradeBtn.disabled = !afford || unlockLeft > 0;
    upgradeBtn.title = unlockLeft > 0
      ? `Нужен ${slot.unlock} уровень слизня`
      : (afford ? 'Улучшить ячейку' : 'Не хватает золота или материалов');
  }

  function render() {
    renderStageBg();
    renderRing();
    renderCard();
  }

  // ---------- события ----------
  cardEl.addEventListener('click', (e) => {
    const mat = e.target.closest('[data-mat]');
    if (!mat) return;
    e.stopPropagation();
    onMaterial(mat.dataset.mat);   // «где добыть этот материал»
  });

  ring.addEventListener('click', (e) => {
    const cell = e.target.closest('.inv-cell');
    if (!cell) return;
    selected = selected === cell.dataset.slot ? null : cell.dataset.slot;
    render();
  });

  actionBtn.addEventListener('click', () => {
    if (!selected) return;
    const st = getState();
    const slot = slotOf(selected);
    const item = itemOf(selected);
    if (!st || !slot || !item) return;
    const equipped = st.equipped && st.equipped[selected] === item.id;
    onEquip?.(selected, equipped ? null : item.id);
    render();
  });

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

  function setOpen(value) {
    open = !!value;
    root.classList.toggle('hidden', !open);
    root.setAttribute('aria-hidden', open ? 'false' : 'true');
    if (open) {
      footOpen?.();
      api.setActive?.(true);
      api.resize?.();
      selected = null;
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
      if (e.key === 'Escape' && open) setOpen(false);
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
        return st.slots && st.slots[id] > 0 && st.equipped && st.equipped[id] === (item && item.id)
          ? (id === 'core' ? '' : item.id)
          : '';
      };
      const out = { cap: on('cap'), eyes: on('eyes'), hand: on('hand'), skirt: on('skirt') };
      out.coreSkin = (st.slots && st.slots.core > 0 && st.equipped && st.equipped.core) ? itemArt(slotOf('core')) : '';
      out.relics = RELIC_SLOTS.filter((id) => (st.slots[id] || 0) >= 1);
      out.skin = st.skin || 'chocolate';
      return out;
    },
    markChanged() { render(); },
    notify,
  };
}
