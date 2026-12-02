// Обновления в приложении.
// Игра грузится с GitHub Pages, поэтому обновление игры = перезагрузка страницы без кэша.
// Новая APK (нативная часть) ставится поверх старой, если она подписана тем же ключом.

const REPO = 'AlfaGideon/SlimeRPGIdle';
const APK_URL = `https://github.com/${REPO}/releases/latest/download/SlimeRPG.apk`;
const RELEASES_API = `https://api.github.com/repos/${REPO}/releases/latest`;
// Свой файл на Pages: тот же источник, что и игра, поэтому нет ни CORS, ни лимита
// запросов GitHub (анонимный api.github.com отдаёт 403 после 60 запросов с IP).
const VERSION_URL = 'version.json';

export function isNative() {
  return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
}

// Версия установленной APK, например "1.0.6" -> 6
export async function installedBuild() {
  if (!isNative()) return null;
  try {
    const { App } = await import('@capacitor/app');
    const info = await App.getInfo();
    const last = String(info.version || '').split('.').pop();
    const n = parseInt(last, 10);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

// Полная версия для строки в настройках, например "1.0.16"; в браузере — «веб-версия»
export async function appVersionText() {
  if (!isNative()) return 'веб-версия';
  try {
    const { App } = await import('@capacitor/app');
    const info = await App.getInfo();
    return info.version || 'неизвестно';
  } catch {
    return 'неизвестно';
  }
}

// Номер последнего релиза APK. Сначала version.json рядом с игрой (надёжно и без лимитов),
// только если его нет — GitHub API.
export async function latestBuild() {
  const local = await localBuild();
  if (local != null) return local;
  const res = await fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
  if (!res.ok) {
    if (res.status === 403 || res.status === 429) throw new Error('GitHub ограничил запросы, попробуйте позже');
    throw new Error('GitHub ' + res.status);
  }
  const data = await res.json();
  const n = parseInt(String(data.tag_name || '').replace(/^apk-/, ''), 10);
  if (!Number.isFinite(n)) throw new Error('нет версии');
  return n;
}

// Номер сборки из version.json рядом с игрой.
async function localBuild() {
  try {
    const res = await fetch(`${VERSION_URL}?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    const n = parseInt(data && data.build, 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

// Проверка: { status: 'web' | 'current' | 'available' | 'error', installed, latest }
export async function checkForUpdate() {
  if (!isNative()) return { status: 'web' };
  let installed = null;
  try {
    installed = await installedBuild();
  } catch (e) {
    return { status: 'error', message: 'Версия приложения: ' + String((e && e.message) || e) };
  }
  if (installed == null) return { status: 'error', message: 'Не удалось узнать версию установленного приложения' };
  try {
    const latest = await latestBuild();
    // version.json может отставать (открыт сразу после релиза) — тогда «последняя»
    return { status: latest > installed ? 'available' : 'current', installed, latest };
  } catch (e) {
    return { status: 'error', message: 'Сервер обновлений: ' + String((e && e.message) || e) };
  }
}

// Скачивание новой APK: открываем ссылку в системном браузере, он качает файл
export async function downloadApk() {
  try {
    const { Browser } = await import('@capacitor/browser');
    await Browser.open({ url: APK_URL });
  } catch {
    // noopener/noreferrer: новая вкладка не получает доступ к window.opener
    window.open(APK_URL, '_blank', 'noopener,noreferrer');
  }
}

// Обновление игры: перезагрузка без кэша (новые файлы с Pages)
export function reloadGame() {
  const url = new URL(location.href);
  url.searchParams.set('v', Date.now().toString());
  location.replace(url.toString());
}
