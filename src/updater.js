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
  try {
    const [installed, latest] = await Promise.all([installedBuild(), latestBuild()]);
    if (installed == null) return { status: 'error' };
    return { status: latest > installed ? 'available' : 'current', installed, latest };
  } catch {
    return { status: 'error' };
  }
}

// Скачивание новой APK внутри игры: нативный плагин ApkUpdater качает файл и открывает установщик.
// Возвращает текст для статуса в настройках.
export async function downloadApk() {
  const plugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.ApkUpdater;
  if (isNative() && plugin) {
    try {
      await plugin.install({ url: APK_URL });
      return 'Установщик открыт. Подтвердите установку.';
    } catch (e) {
      const msg = String((e && (e.message || e.errorMessage)) || e);
      if (msg.includes('NEED_PERMISSION')) {
        return 'Разрешите установку из этого приложения в открывшемся окне и нажмите кнопку ещё раз.';
      }
      return msg;
    }
  }
  // Запасной вариант: веб-версия или старая сборка без плагина
  try {
    const { Browser } = await import('@capacitor/browser');
    await Browser.open({ url: APK_URL });
    return 'Открыта ссылка на APK.';
  } catch {
    window.open(APK_URL, '_blank');
    return 'Открыта ссылка на APK.';
  }
}

// Обновление игры: перезагрузка без кэша (новые файлы с Pages)
export function reloadGame() {
  const url = new URL(location.href);
  url.searchParams.set('v', Date.now().toString());
  location.replace(url.toString());
}
