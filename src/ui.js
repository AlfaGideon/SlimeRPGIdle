import { UPGRADES, upgradeCost, xpNeeded } from './state.js';

// DOM-интерфейс: верхняя панель, панель улучшений, всплывающие числа и уведомления.
export function createUI({ onBuy, onReset }) {
  const $ = (id) => document.getElementById(id);
  const upgradesEl = $('upgrades');
  const rows = {};

  for (const u of UPGRADES) {
    const row = document.createElement('div');
    row.className = 'upgrade';
    row.innerHTML = `
      <div class="u-head"><span>${u.title}</span><span class="u-lvl"></span></div>
      <div class="u-desc">${u.desc}</div>
      <button class="u-buy"></button>`;
    row.querySelector('.u-buy').addEventListener('click', () => onBuy(u.id));
    upgradesEl.appendChild(row);
    rows[u.id] = row;
  }

  $('reset').addEventListener('click', () => {
    if (confirm('Точно начать заново? Прогресс будет потерян.')) onReset();
  });

  const popups = [];
  const popLayer = $('popups');
  const toastEl = $('toast');
  let toastTimer = null;

  function refresh(state, stats, hp) {
    $('lvl').textContent = state.level;
    const need = xpNeeded(state.level);
    $('xpText').textContent = `Опыт ${state.xp} / ${need}`;
    $('xpFill').style.width = `${Math.min(100, (state.xp / need) * 100)}%`;
    $('hpText').textContent = `${Math.ceil(hp)} / ${stats.hpMax}`;
    $('hpFill').style.width = `${Math.max(0, (hp / stats.hpMax) * 100)}%`;
    $('gold').textContent = Math.floor(state.gold).toLocaleString('ru-RU');
    $('kills').textContent = `побед: ${state.kills}`;

    for (const u of UPGRADES) {
      const level = state.levels[u.id] || 0;
      const cost = upgradeCost(u, level);
      const row = rows[u.id];
      row.querySelector('.u-lvl').textContent = `ур. ${level}`;
      const btn = row.querySelector('.u-buy');
      btn.textContent = `Купить за ${cost.toLocaleString('ru-RU')} 🪙`;
      btn.disabled = state.gold < cost;
    }
  }

  // pos — THREE.Vector3 в мировых координатах; элемент следует за ним на экране.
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

  return { refresh, popup, updatePopups, toast };
}
