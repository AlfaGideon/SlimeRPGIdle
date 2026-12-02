// Пакет для ревью свежим контекстом: что изменилось, где могли забыть проверку и что спросить у диффа.
// node scripts/review_packet.mjs [--base main] [--out .tmp/review.md] [--print]
//
// Скрипт ничего не меняет в репозитории и не требует сети: только git и чтение файлов.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const flag = (name, fallback = '') => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const has = (name) => argv.includes(`--${name}`);
const maxDiffLines = Number(flag('diff-lines', '1600')) || 1600;

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}
function gitOk(...args) {
  try { git(...args); return true; } catch { return false; }
}

const root = git('rev-parse', '--show-toplevel').trim();
process.chdir(root);

let base = flag('base', '');
if (!base) base = gitOk('rev-parse', '--verify', 'origin/main') ? 'origin/main' : 'main';
if (!gitOk('rev-parse', '--verify', base)) {
  console.error(`Не нашёл базовую ветку «${base}». Укажите её: --base main`);
  process.exit(2);
}
const mergeBase = git('merge-base', base, 'HEAD').trim();
const branch = git('rev-parse', '--abbrev-ref', 'HEAD').trim();
const headSha = git('rev-parse', '--short', 'HEAD').trim();
const baseSha = git('rev-parse', '--short', mergeBase).trim();

const nameStatus = git('diff', '--name-status', `${mergeBase}`, 'HEAD')
  .split('\n').map((l) => l.trim()).filter(Boolean)
  .map((line) => {
    const [status, ...rest] = line.split('\t');
    return { status, file: rest.join('\t') };
  });

const numstat = new Map();
for (const line of git('diff', '--numstat', mergeBase, 'HEAD').split('\n')) {
  const m = line.match(/^(\d+|-)\t(\d+|-)\t(.+)$/);
  if (m) numstat.set(m[3], { add: m[1] === '-' ? 0 : Number(m[1]), del: m[2] === '-' ? 0 : Number(m[2]) });
}

const dirty = git('status', '--porcelain').split('\n').filter(Boolean);
const diff = git('diff', `${mergeBase}`, 'HEAD', '--', '.', ':!package-lock.json');
const diffLines = diff.split('\n');
const totalAdd = [...numstat.values()].reduce((a, b) => a + b.add, 0);
const totalDel = [...numstat.values()].reduce((a, b) => a + b.del, 0);

// ---------- эвристики: где проверка могла отстать от кода ----------
const warns = [];
const srcChanged = nameStatus.filter((f) => f.file.startsWith('src/') && f.file.endsWith('.js')).map((f) => f.file);
const testChanged = nameStatus.filter((f) => f.file.startsWith('scripts/verify_')).map((f) => f.file);
const readmeChanged = nameStatus.some((f) => f.file === 'README.md');

if (srcChanged.length && !testChanged.length) {
  warns.push('в `src/` есть изменения, но ни один `scripts/verify_*.mjs` не тронут — проверка могла отстать от кода');
}
if (srcChanged.some((f) => f.endsWith('state.js')) && !testChanged.some((f) => f.endsWith('verify_safety.mjs'))) {
  warns.push('менялся `state.js` без правки `verify_safety.mjs` — проверьте новые поля сейва и `sanitizeState`');
}
if (srcChanged.some((f) => /(game|weapons|slimeModel|slime)\.js$/.test(f)) && !testChanged.some((f) => f.endsWith('verify_game.mjs'))) {
  warns.push('бой/оружие/тело менялись без правки `verify_game.mjs`');
}
if (srcChanged.length && !readmeChanged) {
  warns.push('README не обновлён, а механика менялась — в этом проекте README идёт вместе с кодом');
}
if (nameStatus.length > 12) {
  warns.push(`крупный дифф: ${nameStatus.length} файлов — раунд стоит разбить или объяснить в PR`);
}
if (dirty.length) {
  warns.push(`в рабочем дереве ${dirty.length} несохранённых изменений — они не попадут в пакет и в PR`);
}

// файлы, которые уже расползлись: дальше правки лучше выносить в модуль
const bigFiles = [];
for (const f of srcChanged) {
  const p = path.join(root, f);
  if (!fs.existsSync(p)) continue;
  const lines = fs.readFileSync(p, 'utf8').split('\n').length;
  if (lines > 900) bigFiles.push(`${f} — ${lines} строк`);
}
if (bigFiles.length) warns.push(`крупные файлы в диффе: ${bigFiles.join(', ')} — новую тему лучше выносить в модуль`);

// ---------- сам пакет ----------
const fileRows = nameStatus.map(({ status, file }) => {
  const n = numstat.get(file);
  const stat = n ? `+${n.add}/−${n.del}` : '—';
  return `| ${status} | \`${file}\` | ${stat} |`;
}).join('\n');

const questions = [
  '**Регрессии.** Не сломались ли бой, рывок, смерть, возрождение, офлайн-доход, смена биома?',
  '**Сейв.** Новые поля прошли `sanitizeState`? Старый сейв читается? Что будет с `null`/`NaN`?',
  '**Проверка.** Есть ли строка в `scripts/verify_*.mjs`, которая падала бы на старом коде?',
  '**Сцена.** Не появилось ли объектов/материалов, которые не удаляются вместе с монстром или эффектом?',
  '**Кадр.** Нет ли аллокаций (`new THREE.Vector3()`) и лишних обходов сцены внутри `update`?',
  '**Интерфейс.** Текст не обрезается на узком экране? Тосты не спамят?',
  '**Стиль.** Нет `console.log`, мёртвого кода и магических чисел, продублированных в двух местах?',
  '**README.** Механика описана там же, где изменилась?',
];

const truncated = diffLines.length > maxDiffLines;
const shownDiff = truncated ? diffLines.slice(0, maxDiffLines).join('\n') : diff;

const md = `# Пакет ревью: ${branch}

- база: \`${base}\` @ \`${baseSha}\` (merge-base)
- вершина: \`${headSha}\`
- файлов: **${nameStatus.length}**, строк: **+${totalAdd}/−${totalDel}**
- собрано: \`npm run review\`

## Что изменилось

| Статус | Файл | Строки |
|---|---|---|
${fileRows || '| — | изменений нет | — |'}

## На что смотреть в первую очередь

${warns.length ? warns.map((w) => `- ⚠️ ${w}`).join('\n') : '- ⚠️ формальных замечаний нет; всё равно пройдите вопросы ниже'}

## Вопросы к диффу

${questions.map((q) => `- [ ] ${q}`).join('\n')}

## Формат находок

\`[проверено]\` — посмотрел, всё в порядке · \`[правка]\` — чиню в этой ветке · \`[вопрос]\` — нужен ответ автора.

## Дифф

${truncated ? `Показаны первые ${maxDiffLines} строк из ${diffLines.length}. Полный дифф: \`git diff ${base}...HEAD\`.\n\n` : ''}\`\`\`diff
${shownDiff || '# изменений нет'}
\`\`\`

## Перед merge

\`\`\`bash
npm run check
npm run build
npm run audit
\`\`\`
`;

const out = flag('out', path.join('.tmp', 'review.md'));
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
fs.writeFileSync(out, md, 'utf8');

console.log(`Пакет ревью: ${out}`);
console.log(`  ветка ${branch} · база ${base}@${baseSha} · файлов ${nameStatus.length} · +${totalAdd}/−${totalDel}`);
if (warns.length) {
  console.log('  замечания:');
  for (const w of warns) console.log(`   ⚠️  ${w}`);
} else {
  console.log('  замечаний нет');
}
if (has('print')) console.log(`\n${md}`);
