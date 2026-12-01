// Надпись «Вы погибли» ведёт себя как слизь: её можно оттянуть и растянуть пальцем
// или мышью, а отпустишь — буквы дрожат и сползают на место.
// Каждая буква — пружина: держим одну, соседние тянутся за ней с затуханием.

const STIFF = 210;      // жёсткость пружины (чем больше, тем быстрее возвращается)
const DAMP = 11;        // затухание: меньше — дольше дрожит
const SPREAD = 1.7;     // как далеко тянутся соседние буквы (в буквах)
const PULL_MAX = 240;   // предел оттягивания, px
const TILT = 0.05;      // наклон буквы от смещения, град/px

export function createDeathJelly(el) {
  const letters = [...el.querySelectorAll('.cw')].map((node) => ({
    node, x: 0, y: 0, vx: 0, vy: 0,
  }));
  if (!letters.length) return { start() {}, stop() {}, reset() {} };

  let raf = 0;
  let running = false;
  let last = 0;
  let grab = null;       // { idx, x0, y0, dx, dy, pointerId }

  const clampPull = (v) => {
    const m = Math.hypot(v.x, v.y);
    if (m <= PULL_MAX) return v;
    const k = PULL_MAX / m;
    return { x: v.x * k, y: v.y * k };
  };

  function nearestIndex(clientX) {
    let best = 0;
    let bestD = Infinity;
    letters.forEach((l, i) => {
      const r = l.node.getBoundingClientRect();
      const d = Math.abs(r.left + r.width / 2 - clientX);
      if (d < bestD) { bestD = d; best = i; }
    });
    return best;
  }

  function onDown(e) {
    if (!running) return;
    el.setPointerCapture?.(e.pointerId);
    grab = { idx: nearestIndex(e.clientX), x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, pointerId: e.pointerId };
    el.classList.add('grabbed');
    e.preventDefault();
  }

  function onMove(e) {
    if (!grab || e.pointerId !== grab.pointerId) return;
    const raw = { x: e.clientX - grab.x0, y: e.clientY - grab.y0 };
    // резинка: чем дальше тянешь, тем сильнее сопротивление
    const len = Math.hypot(raw.x, raw.y);
    const soft = len > 1 ? Math.min(1, PULL_MAX / (len + PULL_MAX * 0.45)) : 1;
    const pulled = clampPull({ x: raw.x * soft, y: raw.y * soft });
    grab.dx = pulled.x;
    grab.dy = pulled.y;
    e.preventDefault();
  }

  function onUp(e) {
    if (!grab || (e.pointerId !== undefined && e.pointerId !== grab.pointerId)) return;
    grab = null;
    el.classList.remove('grabbed');
  }

  // куда тянется буква i: схваченную держим, соседние — с затуханием по расстоянию
  function targetFor(i) {
    if (!grab) return { x: 0, y: 0 };
    const d = Math.abs(i - grab.idx);
    if (d === 0) return { x: grab.dx, y: grab.dy };
    const k = Math.exp(-d / SPREAD);
    return { x: grab.dx * k, y: grab.dy * k };
  }

  function step(dt) {
    const h = Math.min(dt, 1 / 30);
    for (let i = 0; i < letters.length; i++) {
      const L = letters[i];
      const t = targetFor(i);
      const ax = (t.x - L.x) * STIFF - L.vx * DAMP;
      const ay = (t.y - L.y) * STIFF - L.vy * DAMP;
      L.vx += ax * h;
      L.vy += ay * h;
      L.x += L.vx * h;
      L.y += L.vy * h;
      const dx = Math.abs(L.x) < 0.05 ? 0 : L.x;
      const dy = Math.abs(L.y) < 0.05 ? 0 : L.y;
      L.node.style.transform = dx || dy
        ? `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) rotate(${(dx * TILT).toFixed(2)}deg)`
        : '';
    }
  }

  function loop(now) {
    if (!running) return;
    const dt = last ? (now - last) / 1000 : 1 / 60;
    last = now;
    step(dt);
    raf = requestAnimationFrame(loop);
  }

  el.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove, { passive: false });
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);

  return {
    start() {
      if (running) return;
      running = true;
      last = 0;
      raf = requestAnimationFrame(loop);
    },
    stop() {
      running = false;
      grab = null;
      el.classList.remove('grabbed');
      cancelAnimationFrame(raf);
      // надпись пересобирается на каждую смерть: снимаем слушатели, чтобы не копились
      el.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      this.reset();
    },
    // буквы на место (при следующей смерти надпись снова ровная)
    reset() {
      for (const L of letters) {
        L.x = L.y = L.vx = L.vy = 0;
        L.node.style.transform = '';
      }
    },
  };
}
