// Инвентаризация проверок: что реально гоняется, сколько занимает, что забыто.
// node scripts/audit_checks.mjs [--no-run]
//
// Отвечает на три вопроса:
//   1) какие наборы есть в package.json и проходят ли они по отдельности;
//   2) есть ли файлы verify_*.mjs, которые нигде не запускаются («сироты»);
//   3) есть ли модули в src/, о которых не упоминает ни одна проверка.

import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const run = !process.argv.includes('--no-run');

// работаем из корня репозитория: пути в package.json относительные
try {
  process.chdir(execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim());
} catch { /* не git-репозиторий — остаёмся где стоим */ }

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const scripts = pkg.scripts || {};

// наборы проверок: всё, что начинается на "check:" плюс составной "check"
const entries = Object.entries(scripts)
  .filter(([name]) => name.startsWith('check:'))
  .map(([name, cmd]) => {
    const m = cmd.match(/node\s+(\S+)/);
    return { name, cmd, file: m ? m[1] : '' };
  });

const missingScript = entries.filter((e) => !e.file || !fs.existsSync(e.file));

// «сироты»: файлы проверок, которые не запускаются ни одной командой
const checkFiles = fs.readdirSync('scripts').filter((f) => /^verify_.*\.mjs$/.test(f)).sort();
const wired = new Set(entries.map((e) => path.basename(e.file)).filter(Boolean));
const orphans = checkFiles.filter((f) => !wired.has(f));

// покрытие: какие модули src/ вообще упоминаются в проверках
const srcFiles = fs.readdirSync('src').filter((f) => f.endsWith('.js')).sort();
const checkSources = checkFiles.map((f) => ({ f, text: fs.readFileSync(path.join('scripts', f), 'utf8') }));
const uncovered = srcFiles.filter((f) => {
  const stem = f.replace(/\.js$/, '');
  return !checkSources.some(({ text }) => text.includes(stem));
});

// прогон каждого набора отдельно
const results = [];
if (run) {
  for (const e of entries) {
    if (!e.file || !fs.existsSync(e.file)) {
      results.push({ ...e, status: 'нет файла', ms: 0, tail: '' });
      continue;
    }
    const t0 = process.hrtime.bigint();
    const r = spawnSync(process.execPath, [e.file], { encoding: 'utf8', timeout: 180000 });
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    const out = `${r.stdout || ''}${r.stderr || ''}`.trim();
    const tail = out.split('\n').filter(Boolean).slice(-2).join(' · ').slice(0, 160);
    results.push({ ...e, status: r.status === 0 ? 'ok' : `провал (${r.status})`, ms, tail });
  }
}

const pad = (s, n) => String(s).padEnd(n);
const fmtMs = (ms) => (ms < 1000 ? `${Math.round(ms)} мс` : `${(ms / 1000).toFixed(1)} с`);

if (run) {
  console.log('Наборы проверок\n');
  console.log(`${pad('набор', 22)}${pad('время', 9)}статус`);
  console.log('-'.repeat(72));
  let total = 0;
  for (const r of results) {
    total += r.ms;
    console.log(`${pad(r.name, 22)}${pad(fmtMs(r.ms), 9)}${r.status}`);
    if (r.status !== 'ok' && r.tail) console.log(`  ↳ ${r.tail}`);
  }
  console.log('-'.repeat(72));
  console.log(`${pad('итого', 22)}${fmtMs(total)}   ${results.filter((r) => r.status === 'ok').length}/${results.length} зелёных`);
} else {
  console.log('Наборы проверок (без запуска)\n');
  for (const e of entries) console.log(`  ${pad(e.name, 22)}${e.file || '—'}`);
}

const problems = [];
const hints = [];
const failed = results.filter((r) => r.status !== 'ok');
if (failed.length) problems.push(`упали: ${failed.map((r) => r.name).join(', ')}`);
if (missingScript.length) problems.push(`команда ссылается на отсутствующий файл: ${missingScript.map((e) => e.name).join(', ')}`);
if (orphans.length) problems.push(`сироты (не запускаются ни одной командой): ${orphans.join(', ')}`);
if (uncovered.length) hints.push(`модули без прямого упоминания в проверках: ${uncovered.join(', ')} — возможно, проверяются через другие модули`);

console.log('');
for (const h of hints) console.log(`ℹ️  ${h}`);
if (problems.length) {
  for (const p of problems) console.log(`⚠️  ${p}`);
} else {
  console.log('Проблем нет: все наборы на месте, сирот нет, каждый запускается и проходит.');
}

console.log('\nПодсказка: набор без строки `check:` в package.json не попадёт в `npm run check`.');
process.exit(failed.length || missingScript.length ? 1 : 0);
