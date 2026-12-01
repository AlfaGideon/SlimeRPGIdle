// Музыка в игре. Мелодии свои (public/music): зацикленные треки, плавный переход между
// ними, громкость из настроек. Никаких чужих опенингов — весь материал сгенерирован
// для игры скриптом (синтез струнных, флейты, колокольчиков и подушки).
//
// Браузер не даёт играть звук до первого касания, поэтому:
//  • трек создаётся лениво, по требованию;
//  • если play() отклонили — ждём первый жест (тап/клавиша) и включаемся сами;
//  • на скрытой вкладке музыка затихает, при возврате — продолжается.

const BASE = (() => {
  try {
    return import.meta.env && import.meta.env.BASE_URL ? import.meta.env.BASE_URL : './';
  } catch {
    return './';
  }
})();

export const TRACKS = [
  { id: 'dawn', title: 'Слизень на рассвете', note: 'главная тема', file: 'slime-dawn.mp3' },
  { id: 'tavern', title: 'Таверна у болота', note: 'вальс', file: 'tavern.mp3' },
  { id: 'deep', title: 'Глубина биома', note: 'колокольчики', file: 'deep-biome.mp3' },
];

export const DEFAULT_TRACK = 'dawn';

export const trackById = (id) => TRACKS.find((t) => t.id === id) || TRACKS.find((t) => t.id === DEFAULT_TRACK);
export const trackUrl = (id) => `${BASE}music/${trackById(id).file}`;

const clamp01 = (v) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

export function createMusic({ track = DEFAULT_TRACK, volume = 0.5, enabled = true } = {}) {
  const canPlay = typeof window !== 'undefined' && typeof window.Audio === 'function';
  const cache = new Map();
  let current = trackById(track).id;
  let vol = clamp01(volume);
  let on = !!enabled;
  let timer = null;
  let started = false;      // музыка хоть раз пошла (после жеста)
  let armed = false;        // ждём первый жест

  const level = () => (on ? vol * vol * 0.9 : 0);   // квадрат — так тихие шаги громкости слышнее

  function element(id) {
    if (!canPlay) return null;
    if (cache.has(id)) return cache.get(id);
    const a = new window.Audio(trackUrl(id));
    a.loop = true;
    a.preload = 'auto';
    a.volume = 0;
    a.setAttribute && a.setAttribute('playsinline', '');
    cache.set(id, a);
    return a;
  }

  function fade(a, to, ms = 800, done = null) {
    if (!a) return;
    const from = a.volume;
    const t0 = Date.now();
    const step = () => {
      const k = Math.min(1, (Date.now() - t0) / ms);
      a.volume = clamp01(from + (to - from) * k);
      if (k < 1) return;
      if (done) done();
    };
    step();
    const id = setInterval(() => {
      step();
      if (a.volume === to) clearInterval(id);
    }, 40);
  }

  function armGesture() {
    if (armed || !canPlay || typeof window === 'undefined') return;
    armed = true;
    const retry = () => {
      for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.removeEventListener(ev, retry, true);
      armed = false;
      start(current);
    };
    for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, retry, true);
  }

  function start(id) {
    if (!canPlay || !on) return;
    current = trackById(id).id;
    const a = element(current);
    if (!a) return;
    // остальные треки гасим
    for (const [key, other] of cache) {
      if (key === current || !other) continue;
      fade(other, 0, 600, () => { try { other.pause(); } catch { /* уже стоит */ } });
    }
    const go = () => {
      const p = a.play();
      if (p && typeof p.catch === 'function') {
        p.then(() => { started = true; fade(a, level(), 900); })
          .catch(() => armGesture());
      } else {
        started = true;
        fade(a, level(), 900);
      }
    };
    if (a.readyState >= 0 && !a.paused) {
      fade(a, level(), 300);
    } else {
      go();
    }
  }

  function pauseAll() {
    for (const a of cache.values()) {
      if (!a) continue;
      fade(a, 0, 400, () => { try { a.pause(); } catch { /* уже стоит */ } });
    }
  }

  // скрытая вкладка — тишина (и экономия батареи на телефоне)
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) pauseAll();
      else if (on && started) start(current);
    });
  }

  const api = {
    // сменить трек (с плавным переходом)
    setTrack(id) {
      const next = trackById(id).id;
      if (next === current && started) return;
      current = next;            // выбор запоминаем даже без браузера (тесты, предзагрузка)
      if (on) start(next);
    },
    setVolume(v) {
      vol = clamp01(v);
      const a = cache.get(current);
      if (a && started) a.volume = level();
    },
    setEnabled(yes) {
      on = !!yes;
      if (on) start(current);
      else pauseAll();
    },
    // применить настройки целиком
    apply(s = {}) {
      if (s.musicVolume !== undefined) vol = clamp01(s.musicVolume);
      if (s.musicOn !== undefined) on = !!s.musicOn;
      const id = trackById(s.music || current).id;
      if (id !== current) { current = id; if (on) start(id); }
      const a = cache.get(current);
      if (a) a.volume = started ? level() : 0;
      if (!on) pauseAll();
    },
    track: () => current,
    state: () => ({ track: current, volume: vol, enabled: on, started }),
    dispose() {
      if (timer) clearInterval(timer);
      for (const a of cache.values()) {
        if (!a) continue;
        try { a.pause(); a.src = ''; } catch { /* уже выгружен */ }
      }
      cache.clear();
    },
  };

  // запускаем сразу: если браузер разрешит автоплей — играем без касаний,
  // если нет — включимся на первом же тапе (см. armGesture)
  if (on) start(current);
  return api;
}
