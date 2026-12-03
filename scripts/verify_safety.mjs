// Проверка устойчивости к «кривому» сохранению и сетевых обновлений.
// node scripts/verify_safety.mjs
//
// Игра статическая (нет сервера), поэтому главная поверхность атаки — localStorage:
// сейв можно отредактировать руками или притащить из старой версии. Тест подсовывает
// заведомо испорченные данные и проверяет, что в состояние попадает только известная форма.

import assert from 'node:assert/strict';
import fs from 'node:fs';

const ok = [];
const check = (name, fn) => { fn(); ok.push(name); };

// минимальные заглушки браузера, нужные импортам
globalThis.localStorage = {
  store: new Map(),
  getItem(k) { return this.store.has(k) ? this.store.get(k) : null; },
  setItem(k, v) { this.store.set(k, String(v)); },
  removeItem(k) { this.store.delete(k); },
};
globalThis.document = { createElement: () => ({ getContext: () => null, width: 0, height: 0 }) };

const S = await import('../src/state.js');
const SK = await import('../src/skins.js');
const { BIOME_IDS } = await import('../src/biomes.js');
const { equippedItem } = await import('../src/equipment.js');

check('битый сейв не ломает состояние', () => {
  const st = S.sanitizeState({
    gold: 'много',
    level: -5,
    xp: Number.NaN,
    kills: Infinity,
    playTime: -100,
    lastSeen: 'вчера',
    monsterLevel: 1e9,
    bestRate: 'abc',
    character: { cls: 'дракон', weapon: 'лазер', eyes: {} },
    biome: 'moon',
    monsters: ['нет-такого', 42, null],
    levels: { dmg: -3, rate: undefined, hacker: 1e9 },
    slots: { cap: 'три', eyes: 999 },
    equipped: { cap: 'нет-такой', eyes: null },
    diary: { '__proto__': { polluted: true }, 'ok-id': 3, bad: -1 },
    materials: { '__proto__': 5, 'weird-key': 3 },
  });
  assert.equal(st.gold, 0, 'золото не может быть строкой');
  assert.equal(st.level, 1, 'уровень не уходит в минус');
  assert.equal(st.xp, 0);
  assert.ok(Number.isFinite(st.kills), 'бесконечность не сохраняется');
  assert.equal(st.playTime, 0);
  assert.ok(Number.isFinite(st.lastSeen) && st.lastSeen <= Date.now() + 86400000);
  assert.equal(st.character.cls, 'guard', 'неизвестный класс заменяется на базовый');
  assert.equal(st.character.weapon, 'sword');
  assert.equal(st.character.eyes, 'forest');
  assert.equal(st.biome, BIOME_IDS[0], 'неизвестный биом — первый');
  assert.ok(BIOME_IDS.includes(st.biome));
  for (const m of st.monsters) assert.ok(typeof m === 'string');
  assert.equal(st.levels.hacker, undefined, 'лишние улучшения выбрасываются');
  assert.equal(st.levels.dmg, 0);
  assert.equal(st.slots.cap, 0);
  assert.equal(st.slots.eyes, 20, 'уровень ячейки зажат сверху');
  assert.equal(st.diary.bad, undefined, 'отрицательные записи дневника не нужны');
  assert.equal(st.diary['ok-id'], 3);
  assert.equal(Object.prototype.hasOwnProperty.call(st.diary, '__proto__'), false, 'прототип не подменяется');
  assert.equal({}.polluted, undefined, 'Object.prototype чист');
  assert.equal(st.materials['weird-key'], undefined, 'неизвестные материалы не попадают в инвентарь');
});

check('пустой и мусорный сейв дают новый персонаж', () => {
  for (const bad of [null, undefined, 42, 'строка', [], { levels: null }]) {
    const st = S.sanitizeState(bad);
    assert.equal(st.level, 1);
    assert.equal(st.gold, 0);
    assert.ok(st.monsters.length > 0, 'в бой кого-то берём');
  }
});

check('настройки проверяются так же', () => {
  const s = S.sanitizeSettings({ quality: 'ультра', music: 'чужой-трек', musicVolume: 99, shake: 'да', body: 'газ' });
  assert.ok(['low', 'high'].includes(s.quality));
  assert.ok(['dawn', 'tavern', 'deep-biome'].includes(s.music));
  assert.equal(s.musicVolume, 1, 'громкость зажата в 0..1');
  assert.equal(typeof s.shake, 'boolean');
  assert.equal(s.body, 'model');
  const base = S.defaultSettings();
  assert.deepEqual(S.sanitizeSettings(null), base);
});

check('сохранение и загрузка идут через проверку', () => {
  const st = S.newState();
  st.gold = 1234;
  S.saveState(st);
  const back = S.loadState();
  assert.equal(back.gold, 1234, 'нормальный сейв не портится');
  localStorage.setItem(S.SAVE_KEY, JSON.stringify({ gold: 1e30, level: 'x', biome: 'moon' }));
  const fixed = S.loadState();
  assert.equal(fixed.gold, 1e12, 'золото зажато сверху');
  assert.equal(fixed.level, 1);
  assert.equal(fixed.biome, BIOME_IDS[0]);
  localStorage.setItem(S.SAVE_KEY, '{это не json');
  assert.equal(S.loadState(), null, 'битый JSON не роняет игру');
});

check('проверка обновлений не зависит от лимитов GitHub', async () => {
  const src = fs.readFileSync('src/updater.js', 'utf8');
  assert.ok(/VERSION_URL\s*=\s*'version\.json'/.test(src), 'номер сборки берётся из своего version.json');
  assert.ok(/async function localBuild|function localBuild/.test(src), 'есть чтение version.json');
  assert.ok(/noopener/.test(src), 'ссылка на APK открывается без доступа к opener');
  assert.ok(!/window\.open\(APK_URL, '_blank'\);/.test(src), 'старый небезопасный window.open убран');
  // version.json лежит в public — значит попадёт в сборку и будет раздаваться с Pages
  const v = JSON.parse(fs.readFileSync('public/version.json', 'utf8'));
  assert.ok(Number.isInteger(v.build) && v.build >= 0, 'в version.json целый номер сборки');
  assert.ok(/releases\/latest\/download/.test(v.apk), 'ссылка на APK ведёт на релиз');
});

check('в коде нет исполнения строк и инлайновых обработчиков', () => {
  const files = fs.readdirSync('src').filter((f) => f.endsWith('.js'));
  for (const f of files) {
    const code = fs.readFileSync(`src/${f}`, 'utf8');
    assert.ok(!/\beval\s*\(/.test(code), `${f}: без eval`);
    assert.ok(!/new Function\s*\(/.test(code), `${f}: без new Function`);
  }
  const html = fs.readFileSync('index.html', 'utf8');
  assert.ok(!/\son(click|load|error|input|change)\s*=/i.test(html), 'в разметке нет inline-обработчиков');
  assert.ok(!/target=["']_blank["'](?!.*rel=)/.test(html), 'внешние ссылки без rel=noopener');
});


// ---------- дневная добыча ----------
const DAY = 86400000;
check('дневная добыча: раз в сутки и серия до недели', () => {
  const st = S.newState();
  st.lastDaily = 0;
  st.level = 1;
  const first = S.dailyReward(st, 500 * DAY);
  assert.equal(first.available, true);
  assert.equal(first.streak, 1, 'первый заход — серия 1');
  const claimed = S.claimDaily(st, 500 * DAY);
  assert.ok(claimed && claimed.gold > 0, 'добыча начислилась');
  assert.equal(st.gold, claimed.gold);
  assert.equal(S.dailyReward(st, 500 * DAY).available, false, 'второй раз за день нельзя');
  assert.equal(S.claimDaily(st, 500 * DAY), null);
  // подряд идёт серия
  const next = S.claimDaily(st, 501 * DAY);
  assert.equal(next.streak, 2);
  // пропуск сбрасывает серию
  const afterGap = S.claimDaily(st, 510 * DAY);
  assert.equal(afterGap.streak, 1, 'пропуск дня сбрасывает серию');
  // серия не растёт выше недели
  const st2 = S.newState();
  st2.lastDaily = 599;
  st2.dailyStreak = 7;
  st2.level = 1;
  const capped = S.dailyReward(st2, 600 * DAY);
  assert.equal(capped.streak, 7, 'серия упирается в неделю');
  // награда растёт от уровня
  const low = S.dailyReward({ level: 1, lastDaily: 0, dailyStreak: 0 }, 700 * DAY);
  const high = S.dailyReward({ level: 10, lastDaily: 0, dailyStreak: 0 }, 700 * DAY);
  assert.ok(high.gold > low.gold, 'на высоком уровне добыча больше');
});

check('дневная добыча не ломается от испорченных полей', () => {
  const st = S.sanitizeState({ lastDaily: 'вчера', dailyStreak: -4, level: 'x' });
  assert.equal(st.lastDaily, 0);
  assert.equal(st.dailyStreak, 0);
  const r = S.dailyReward(st, 10 * DAY);
  assert.ok(r.available && r.gold > 0);
});

check('скины: покупки больше нет, набор приходит с предметом', () => {
  const st = S.newState();
  assert.ok(!('skins' in st) && !('skin' in st), 'полей покупных скинов нет');
  assert.deepEqual(st.owned, [], 'новая игра начинается без вещей');
  assert.ok(S.grantItem(st, 'cap-neon'), 'предмет можно выдать добычей');
  assert.deepEqual(st.owned.map((e) => e.id), ['cap-neon'], 'и он в коллекции');
  // каждая выдача — новый экземпляр со своим seed и uid
  const again = S.grantItem(st, 'cap-neon');
  assert.ok(again, 'вторая такая же вещь — это новый экземпляр');
  assert.notEqual(again.uid, st.owned[0].uid, 'uid разные');
  assert.equal(st.owned.length, 2, 'обе лежат в коллекции');
  assert.equal(S.grantItem(st, 'нет-такого'), null, 'неизвестный предмет не выдать');
  assert.equal(S.grantItem(st, 42), null, 'предмет — это строка');
  // фиксированный генератор делает добычу предсказуемой
  st.slots.cap = 1;   // добыча идёт только по выкованным ячейкам
  const drop = S.rollDrop(st, () => 0);
  assert.ok(drop && drop.item.id, 'добыча выпала');
  assert.equal(S.rollDrop({ ...st, owned: [], slots: {} }, () => 0), null, 'нечего давать — null');
});

check('наборы: сохранение чинит коллекцию', () => {
  const st = S.sanitizeState({ owned: ['cap', 'нет-такого', '__proto__', 'cap'], gems: -5 });
  assert.deepEqual(st.owned.map((e) => e.id), ['cap', 'cap'], 'только известные предметы (дубли — разные экземпляры)');
  assert.equal(st.gems, 0, 'минус самоцветов не бывает');
  assert.deepEqual(S.sanitizeState({ owned: 'cap' }).owned, [], 'коллекция — только массив');
  // выкованная ячейка без коллекции: базовая вещь всё равно появится
  const back = S.sanitizeState({ slots: { cap: 2 }, equipped: { cap: 'cap' } });
  assert.deepEqual(back.owned.map((e) => e.id), ['cap'], 'сейв без коллекции восстанавливает предмет');
});

check('самоцветы: за уровень и за неделю дневной серии', () => {
  assert.equal(SK.levelGems(1), 1);
  assert.equal(SK.levelGems(9), 1);
  assert.equal(SK.levelGems(10), 2, 'каждый десятый уровень — второй самоцвет');
  const st = S.newState();
  st.level = 12;
  st.lastDaily = 699;
  st.dailyStreak = S.DAILY_MAX_STREAK - 1;
  const r = S.dailyReward(st, 700 * DAY);
  assert.equal(r.streak, S.DAILY_MAX_STREAK);
  assert.equal(r.gems, S.DAILY_GEMS, 'седьмой день приносит самоцветы');
  S.claimDaily(st, 700 * DAY);
  assert.equal(st.gems, S.DAILY_GEMS, 'самоцветы начислились');
});

check('боссы: счётчик побед и защита сохранения', () => {
  const st = S.newState();
  assert.equal(st.sinceBoss, 0);
  assert.equal(st.bossKills, 0);
  assert.equal(S.killsToBoss(st), S.BOSS_EVERY, 'в начале до босса — полный счётчик');
  st.sinceBoss = S.BOSS_EVERY - 3;
  assert.equal(S.killsToBoss(st), 3);
  st.sinceBoss = S.BOSS_EVERY + 10;
  assert.equal(S.killsToBoss(st), 0, 'перебор не уводит счётчик в минус');
  // правка сейва руками не даёт бесконечных боссов и отрицательных счётчиков
  const dirty = S.sanitizeState({ sinceBoss: 999, bossKills: -5 });
  assert.equal(dirty.sinceBoss, S.BOSS_EVERY, 'счётчик зажимается по максимуму');
  assert.equal(dirty.bossKills, 0);
  const broken = S.sanitizeState({ sinceBoss: 'много', bossKills: NaN });
  assert.equal(broken.sinceBoss, 0);
  assert.equal(broken.bossKills, 0);
});

check('процесс: правила, шаблон PR и скрипты ревью на месте', () => {
  const must = [
    'AGENTS.md',
    'docs/rules/README.md',
    'docs/rules/testing.md',
    'docs/rules/code-review.md',
    'docs/rules/git-workflow.md',
    '.github/PULL_REQUEST_TEMPLATE.md',
    'scripts/review_packet.mjs',
    'scripts/audit_checks.mjs',
  ];
  for (const f of must) assert.ok(fs.existsSync(new URL(`../${f}`, import.meta.url)), `нет файла ${f}`);

  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  for (const name of ['review', 'audit']) assert.ok(pkg.scripts && pkg.scripts[name], `в package.json нет npm run ${name}`);

  // шаблон PR обязан напоминать про падающую проверку и полный прогон
  const tpl = fs.readFileSync(new URL('../.github/PULL_REQUEST_TEMPLATE.md', import.meta.url), 'utf8');
  assert.match(tpl, /RED/, 'в шаблоне PR нет шага RED');
  assert.match(tpl, /npm run check/, 'в шаблоне PR нет npm run check');
  assert.match(tpl, /npm run review/, 'в шаблоне PR нет npm run review');

  // правила должны ссылаться на реальные команды проекта, а не на чужие
  const rules = fs.readFileSync(new URL('../docs/rules/testing.md', import.meta.url), 'utf8');
  assert.match(rules, /verify_/, 'в правилах тестирования нет ссылок на scripts/verify_*');
  assert.match(rules, /sanitizeState/, 'в правилах тестирования нет правила про сейв');
});

check('редкость: счётчики классов в сохранении', () => {
  const st = S.sanitizeState({ rarityKills: { red: 3, grey: 7, hacked: 99, blue: -2, pink: 'много' } });
  assert.equal(st.rarityKills.red, 3);
  assert.equal(st.rarityKills.grey, 7);
  assert.equal(st.rarityKills.blue, 0, 'отрицательное количество не проходит');
  assert.equal(st.rarityKills.pink, 0, 'мусор вместо числа не проходит');
  assert.equal(st.rarityKills.hacked, undefined, 'неизвестный класс отбрасывается');
  assert.deepEqual(Object.keys(st.rarityKills).sort(), ['blue', 'green', 'grey', 'pink', 'red', 'yellow']);
  // пустое сохранение даёт полный набор нулей, а не дыру в объекте
  const fresh = S.sanitizeState({});
  assert.equal(Object.values(fresh.rarityKills).reduce((a, b) => a + b, 0), 0);
});

check('снаряжение: десять ячеек и предметы проходят через санитайзер', () => {
  const st = S.sanitizeState({
    slots: { cap: 3, amulet: 7, ring: 999, hacked: 5 },
    equipped: { amulet: 'amulet', hacked: 'нет-такого', ring: 'ringx' },
  });
  assert.equal(Object.keys(st.slots).length, 10, 'ровно десять ячеек, как в equipment.js');
  assert.equal(st.slots.amulet, 7, 'реликвия сохраняется');
  assert.ok(st.slots.ring <= 20, 'уровень ячейки зажат максимумом');
  assert.equal(st.slots.hacked, undefined, 'неизвестная ячейка отбрасывается');
  assert.equal(equippedItem(st, 'amulet').id, 'amulet');
  assert.equal(st.equipped.hacked, undefined, 'неизвестный предмет отбрасывается');
  assert.ok(!st.equipped.ring || String(st.equipped.ring).startsWith('ring'), 'надеть можно только существующий предмет');
});

check('монстры: выбор по цепочке, ровно N видов, без перетекания между биомами', () => {
  const st = S.newState();
  const meadow = ['frog', 'slime', 'slimePink', 'goblin', 'wolf', 'bear'];
  const slots = S.monsterSlots(st);
  assert.equal(slots, 3, 'без «Липких лап» — три вида');

  // 1) четвёртый вид вытесняет первый выбранный, а не упирается в запрет
  st.monsters = [];
  for (const kind of meadow.slice(0, 3)) S.toggleMonster(st, kind);
  assert.deepEqual(st.monsters, ['frog', 'slime', 'slimePink']);
  const r = S.toggleMonster(st, 'goblin');
  assert.equal(r.ok, true, 'четвёртый вид выбирается');
  assert.deepEqual(r.dropped, ['frog'], 'вытесняется самый первый');
  assert.deepEqual(st.monsters, ['slime', 'slimePink', 'goblin'], 'порядок сохраняется');
  assert.equal(st.monsters.length, slots, 'видов всегда ровно N');

  // 2) повторный тап снимает выбор, но последний вид снять нельзя
  S.toggleMonster(st, 'goblin');
  assert.ok(!st.monsters.includes('goblin'), 'повторный тап снимает метку');
  st.monsters = ['frog'];
  const last = S.toggleMonster(st, 'frog');
  assert.equal(last.ok, false, 'последний вид не снимается');
  assert.deepEqual(st.monsters, ['frog']);

  // 3) «Липкие лапы» дают четвёртый слот
  const pack = S.newState();
  pack.levels.pack = 1;
  assert.equal(S.monsterSlots(pack), 4);
  pack.monsters = [];
  for (const kind of ['frog', 'slime', 'slimePink', 'goblin']) S.toggleMonster(pack, kind);
  assert.equal(pack.monsters.length, 4, 'с навыком помещаются четыре');
  assert.equal(S.toggleMonster(pack, 'wolf').dropped.join(), 'frog', 'пятый вытесняет первый');

  // 4) биомы не перетекают: в новом биоме отмечены только местные виды,
  //    а первый же выбор там вытесняет самый старый вид прошлого биома
  const jump = S.newState();
  jump.monsters = ['frog', 'wolf', 'goblin'];
  assert.equal(S.chosenInBiome(jump, 'winter').length, 2, 'в зимнем биоме отмечены только местные');
  assert.equal(S.chosenInBiome(jump, 'meadow').length, 3, 'в луговом выбран все три');
  assert.equal(S.chosenInBiome({ biome: 'winter', monsters: ['frog'], levels: {} }, 'winter').length, 0,
    'луговой вид в зимнем биоме не считается выбранным');
  jump.biome = 'winter';
  const pick = S.toggleMonster(jump, 'bear');
  assert.deepEqual(pick.dropped, ['frog'], 'вытесняется первый выбранный — из прошлого биома');
  assert.deepEqual(jump.monsters, ['wolf', 'goblin', 'bear'], 'теперь в зимнем выбраны три местных');
  assert.equal(S.chosenInBiome(jump, 'winter').length, 3, 'в новом биоме уже три');
  assert.equal(jump.monsters.length, S.monsterSlots(jump), 'всего по-прежнему ровно N');
});

check('монстры: сохранение не теряет выбор других биомов', () => {
  const raw = { biome: 'winter', monsters: ['frog', 'slime', 'wolf', 'волк-неизвестный', 'wolf'] };
  const st = S.sanitizeState(raw);
  assert.deepEqual(st.monsters, ['frog', 'slime', 'wolf'], 'известные виды сохраняются в порядке выбора');
  assert.ok(!st.monsters.includes('волк-неизвестный'), 'неизвестный вид отбрасывается');
  // сверх лимита остаются последние выбранные
  const many = S.sanitizeState({ monsters: ['frog', 'slime', 'slimePink', 'goblin', 'wolf'] });
  assert.equal(many.monsters.length, 3);
  assert.deepEqual(many.monsters, ['slimePink', 'goblin', 'wolf']);
});

check('интерфейс выбора монстров: очередь вместо запрета', () => {
  const src = fs.readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  assert.match(src, /toggleMonster\(st, kind\)/, 'кнопки используют общий переключатель выбора');
  assert.ok(!/снимите кого-то/.test(src), 'запрета «сначала снимите кого-то» больше нет');
  assert.match(src, /из прошлых биомов/, 'игрок видит, что часть выбора осталась в прошлом биоме');
  assert.match(src, /Вытеснен/, 'вытеснение показывается тостом');
  const state = fs.readFileSync(new URL('../src/state.js', import.meta.url), 'utf8');
  assert.match(state, /export function toggleMonster/, 'переключатель живёт в состоянии');
  assert.match(state, /chosenInBiome/, 'в биоме считаются только местные виды');
});

check('панель характеристик не ломается от испорченного сейва', () => {
  // Панель считает на каждом обновлении HUD, поэтому мусор в уровнях не должен
  // давать NaN ни в итоге, ни в шагах: проверка держит защиту в цепочке слоёв.
  const broken = S.newState();
  broken.level = 4;
  broken.levels = { dmg: NaN, hp: 'abc', crit: undefined, speed: 1e9 };
  const rows = S.explainStats(broken);
  assert.equal(rows.length, 14, 'все характеристики на месте');
  for (const row of rows) {
    assert.ok(Number.isFinite(row.value), `${row.key}: итог не число (${row.value})`);
    for (const step of row.layers) {
      assert.ok(Number.isFinite(step.value) && Number.isFinite(step.after),
        `${row.key}: слой «${step.kind}» дал не число`);
    }
  }
  // диапазон урона считается из тех же чисел: мусор не должен давать NaN и там
  const dmg = rows.find((r) => r.key === 'dmg');
  assert.ok(Array.isArray(dmg.range) && dmg.range.every(Number.isFinite),
    'диапазон урона остаётся числом при испорченном сейве');

  // слои — чистое вычисление: в состояние и в сейв они не попадают
  assert.ok(!('layers' in broken), 'панель не пишет слои в состояние');
  assert.equal(JSON.stringify(broken).includes('"op"'), false, 'в сейве нет шагов счёта');
});

console.log(ok.map((n) => 'ok: ' + n).join('\n'));
console.log(`OK: безопасность и обновления — ${ok.length} проверок пройдено`);
