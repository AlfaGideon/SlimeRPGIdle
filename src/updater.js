// Обновления в приложении.
// Игра грузится с GitHub Pages, поэтому обновление игры = перезагрузка страницы без кэша.
// Новая APK (нативная часть) ставится поверх старой, если она подписана тем же ключом.

const REPO = 'AlfaGideon/SlimeRPGIdle';
const APK_URL = `https://github.com/${REPO}/releases/latest/download/SlimeRPG.apk`;
const RELEASES_API = `https://api.github.com/repos/${REPO}/releases/latest`;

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

// Номер последнего релиза APK (тег apk-N)
export async function latestBuild() {
  const res = await fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
  if (!res.ok) throw new Error('GitHub ' + res.status);
  const data = await res.json();
  const n = parseInt(String(data.tag_name || '').replace(/^apk-/, ''), 10);
  if (!Number.isFinite(n)) throw new Error('нет версии');
  return n;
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
    window.open(APK_URL, '_blank');
  }
}

// Обновление игры: перезагрузка без кэша (новые файлы с Pages)
export function reloadGame() {
  const url = new URL(location.href);
  url.searchParams.set('v', Date.now().toString());
  location.replace(url.toString());
}
