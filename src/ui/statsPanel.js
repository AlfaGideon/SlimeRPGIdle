// Панель характеристик и окно разбивки.
//
// Модуль вынесен из ui.js: строк много, а логика своя — список значений, окно
// счёта по слоям и закрытие по Escape/мимо. Числа приходят из state.js
// (explainStats), своих формул здесь нет: панель показывает то же, что и бой.

import { explainStats } from '../state.js';
import { gearScore } from '../equipment.js';
import helpIcon from './kit/icon_help.png';

// Контейнеры разметки: список, окно, подложка окна
const $ = (id) => document.getElementById(id);

export function createStatsPanel({ getState }) {
  // Кнопка под профилем открывает список значений. «?» у строки открывает окно
  // с разбивкой: сколько даёт база, какие бонусы складываются, какие множители
  // применяются по очереди и где срабатывает потолок. Всё — в числах.
  const statsBtn = $('statsBtn');
  const statsPanel = $('statsPanel');
  const statsList = $('statsList');
  const statsClose = $('statsClose');
  const statBackdrop = $('statBackdrop');
  const statModal = $('statModal');
  const statTitle = $('statModalTitle');
  const statText = $('statModalText');
  const statSrc = $('statModalSrc');
  const statCalc = $('statModalCalc');
  const statSum = $('statModalSum');
  const statCap = $('statModalCap');
  const statOk = $('statModalOk');
  let open = false;
  let statsSig = '';

  const STAT_GROUPS = {
    attack: 'Атака', defense: 'Защита', mobility: 'Движение', economy: 'Добыча',
  };

  // Откуда берётся слой — словами, для строки «Источник».
  const LAYER_SRC = {
    'база': 'стартовое значение',
    'прокачка': 'очки улучшений',
    'снаряжение': 'уровни ячеек на слизне',
    'класс': 'порода слизня',
    'оружие': 'оружие в руке',
    'аффиксы': 'аффиксы надетых вещей',
    'набор': 'бонусы набора',
    'затухание': 'мягкий потолок',
    'ячейки': 'уровни ячеек на слизне',
    'предметы': 'класс надетых вещей',
  };

  // Числа показываем в тех же единицах, что и итог: % , ×, секунды, штуки.
  // Задача панели — чтобы игрок мог пересчитать итог на бумаге и получить то же.
  const num = (v, d = 1) => {
    const x = Math.abs(v) < 5e-7 ? 0 : v;
    const str = x.toFixed(d);
    return (str.includes('.') ? str.replace(/\.?0+$/, '') : str).replace('.', ',');
  };
  // Крупные числа в списке показываем коротко: 12.4K, 2.91M, 3.97B.
  // В окне разбивки числа остаются точными — там по ним считают.
  function shortNum(v) {
    const abs = Math.abs(v);
    if (abs >= 1e9) return `${num(v / 1e9, 2)}B`;
    if (abs >= 1e6) return `${num(v / 1e6, 2)}M`;
    if (abs >= 1e4) return `${num(v / 1e3, 2)}K`;
    return num(v, abs >= 100 ? 0 : 1);
  }
  function unitShort(v, fmt) {
    if (fmt === 'pct') return `${num(v * 100, 1)}%`;
    if (fmt === 'x') return `×${num(v, 2)}`;
    if (fmt === 'sec') return `${num(v, 2)} с`;
    return shortNum(v);
  }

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
  // Плоская прибавка — со знаком, множитель — с «×», потолок — насколько срезал.
  function stepVal(step, fmt) {
    if (step.op === 'mul') return `×${num(step.value, 2)}`;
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

  // Очки снаряжения — не боевая характеристика, но один номер прогресса:
  // показываем первой строкой, по «?» — из чего сложились.
  function gearRow() {
    const g = gearScore(getState());
    return {
      key: 'gear',
      title: 'Очки снаряжения',
      fmt: 'num',
      why: 'Один номер прогресса: уровни ячеек и класс надетых вещей.',
      value: g.value,
      raw: g.value,
      capped: false,
      capNote: '',
      layers: [
        { kind: 'ячейки', op: 'add', value: g.slots, after: g.slots },
        { kind: 'предметы', op: 'add', value: g.items, after: g.slots + g.items },
      ],
    };
  }

  // Значение в списке: у урона — диапазон, у срезанного потолком — сырое в скобках
  function rowValue(row) {
    if (row.range) return `${unitShort(row.range[0], row.fmt)} – ${unitShort(row.range[1], row.fmt)}`;
    const shown = unitShort(row.value, row.fmt);
    if (!row.capped) return shown;
    return `${shown} <span class="stat-cap-mark">(${unitShort(row.raw, row.fmt)})</span>`;
  }

  function renderList() {
    if (!statsList || !getState()) return;
    const rows = explainStats(getState());
    const gear = gearRow();
    const sig = `${gear.value}|` + rows.map((r) => `${r.key}:${r.value.toFixed(4)}`).join('|');
    if (sig === statsSig) return;
    statsSig = sig;

    const byGroup = new Map();
    for (const row of rows) {
      if (!byGroup.has(row.group)) byGroup.set(row.group, []);
      byGroup.get(row.group).push(row);
    }

    statsList.innerHTML = `
      <div class="stat-group stat-gear">
        <div class="stat-row" data-stat="gear">
          <span class="stat-name">${gear.title}</span>
          <b class="stat-val">${rowValue(gear)}</b>
          <button class="stat-q" data-why="gear" aria-label="Разбивка: ${gear.title}">
            <img src="${helpIcon}" alt="" />
          </button>
        </div>
      </div>` + [...byGroup].map(([group, list]) => `
      <div class="stat-group">
        <div class="stat-group-title">${STAT_GROUPS[group] || group}</div>
        ${list.map((row) => `
          <div class="stat-row" data-stat="${row.key}">
            <span class="stat-name">${row.title}</span>
            <b class="stat-val">${rowValue(row)}</b>
            <button class="stat-q" data-why="${row.key}" aria-label="Разбивка: ${row.title}">
              <img src="${helpIcon}" alt="" />
            </button>
          </div>`).join('')}
      </div>`).join('');
  }

  // Строка разбивки: слой, вклад, что стало после шага
  function stepRow(step, fmt) {
    return `<div class="stat-step${step.op === 'cap' ? ' cap' : ''}${neutral(step) ? ' dim' : ''}">
      <i>${step.kind}</i><b>${step.op === 'base' ? '—' : stepVal(step, fmt)}</b><span>${unitVal(step.after, fmt)}</span>
    </div>`;
  }

  function openStat(key) {
    if (!statModal || !getState()) return;
    const row = key === 'gear'
      ? gearRow()
      : explainStats(getState()).find((r) => r.key === key);
    if (!row) return;
    const steps = row.layers;
    const adds = steps.filter((st) => st.op === 'add');
    const muls = steps.filter((st) => st.op === 'mul');
    const caps = steps.filter((st) => st.op === 'cap');
    const kinds = [...new Set(steps.map((st) => st.kind))];
    const sum = adds.reduce((acc, st) => acc + st.value, 0);
    const product = muls.reduce((acc, st) => acc * st.value, 1);

    statTitle.textContent = row.title;
    statText.textContent = row.why;
    statSrc.textContent = `Источник: ${kinds.map((k) => LAYER_SRC[k] || k).join(', ')}.`;

    const block = (title, body) => (body
      ? `<div class="stat-block"><div class="stat-block-title">${title}</div>${body}</div>`
      : '');

    statCalc.innerHTML = [
      block('С чего начинаем', steps.filter((st) => st.op === 'base').map((st) => stepRow(st, row.fmt)).join('')),
      block(`Плоские бонусы (складываются: ${sum >= 0 ? '+' : '−'}${deltaVal(Math.abs(sum), row.fmt)})`,
        adds.map((st) => stepRow(st, row.fmt)).join('')),
      block(`Множители (по очереди: ×${num(product, 2)})`,
        muls.map((st) => stepRow(st, row.fmt)).join('')),
      block('Потолок', caps.map((st) => stepRow(st, row.fmt)).join('')),
    ].join('');

    statSum.innerHTML = row.range
      ? `Итого: <b>${unitVal(row.value, row.fmt)}</b> · удар <b>${unitVal(row.range[0], row.fmt)} – ${unitVal(row.range[1], row.fmt)}</b>`
      : `Итого: <b>${unitVal(row.value, row.fmt)}</b>`;
    statCap.textContent = row.capNote;
    statCap.classList.toggle('hidden', !row.capNote);

    statModal.classList.remove('hidden');
    if (statBackdrop) statBackdrop.classList.remove('hidden');
  }

  function closeStat() {
    if (statModal) statModal.classList.add('hidden');
    if (statBackdrop) statBackdrop.classList.add('hidden');
  }

  function setOpen(on) {
    open = on;
    if (!statsPanel || !statsBtn) return;
    statsPanel.classList.toggle('hidden', !on);
    statsBtn.setAttribute('aria-expanded', String(on));
    if (on) {
      statsSig = '';
      renderList();
    } else {
      closeStat();
    }
  }

  if (statsBtn) {
    statsBtn.addEventListener('click', (e) => {
      e.stopPropagation();   // кнопка живёт внутри профиля: не открывать профиль
      setOpen(!open);
    });
  }
  if (statsClose) statsClose.addEventListener('click', () => setOpen(false));
  if (statsList) {
    statsList.addEventListener('click', (e) => {
      const q = e.target.closest('[data-why]');
      if (!q) return;
      e.stopPropagation();
      openStat(q.dataset.why);
    });
  }
  if (statOk) statOk.addEventListener('click', closeStat);
  if (statBackdrop) statBackdrop.addEventListener('click', closeStat);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (statModal && !statModal.classList.contains('hidden')) closeStat();
    else if (open) setOpen(false);
  });
  document.addEventListener('click', (e) => {
    if (!open) return;
    if (e.target.closest('#statsPanel') || e.target.closest('#statsBtn') || e.target.closest('#statModal')) return;
    setOpen(false);
  });

  return {
    setOpen,
    refresh: () => { if (open) renderList(); },
    isOpen: () => open,
    close: closeStat,
  };
}
