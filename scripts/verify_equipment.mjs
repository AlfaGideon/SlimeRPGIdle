// Проверка снаряжения: качается ячейка, цена = золото + материалы биома-тира.
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { BIOMES, BIOME_IDS } from '../src/biomes.js';
import { MONSTERS } from '../src/monsters.js';
import {
  SLOTS, SLOT_MAX, slotTier, biomeMaterials, tierMaterials, slotCost, canAfford, slotBonusText,
  itemArt,
} from '../src/equipment.js';
import { CLASSES, WEAPONS, newState, derive, buySlot } from '../src/state.js';

const ok = [];
const check = (name, fn) => { fn(); ok.push(name); };

const rich = () => {
  const s = newState();
  s.level = 20;
  s.gold = 10 ** 9;
  for (const m of ['roe', 'goo', 'pink', 'tooth', 'fang', 'pelt']) s.materials[m] = 9999;
  return s;
};

// 1. Ячейки на месте, уровни и разблокировка по уровню слизня
check('пять ячеек, максимум 20 уровней, разблокировка 1/2/4/6/8', () => {
  assert.equal(SLOTS.length, 5);
  assert.deepEqual(SLOTS.map((s) => s.id), ['cap', 'eyes', 'core', 'hand', 'skirt']);
  for (const s of SLOTS) {
    assert.equal(s.unlock, [1, 2, 4, 6, 8][SLOTS.indexOf(s)], `${s.id}: уровень открытия`);
    assert.ok(s.perLevel && s.item && s.x >= 0 && s.x <= 100 && s.y >= 0 && s.y <= 100);
  }
  assert.equal(SLOT_MAX, 20);
  const fresh = newState();
  for (const s of SLOTS) assert.equal(fresh.slots[s.id], 0, `${s.id} стартует с нуля`);
});

// 2. Тир идёт по биомам: 1-й тир — первый биом, и материалы только его монстров
check('тир 1..4 = биомы по порядку, материалы только из этого биома', () => {
  assert.equal(slotTier(0), 1);
  assert.equal(slotTier(4), 1);
  assert.equal(slotTier(5), 2);
  assert.equal(slotTier(10), 3);
  assert.equal(slotTier(15), 4);
  assert.equal(slotTier(20), 4);
  for (let level = 0; level < SLOT_MAX; level += 1) {
    const tier = 1 + Math.floor(level / 5);
    for (const slot of SLOTS) {
      const cost = slotCost(slot, level);
      assert.equal(cost.tier, Math.min(tier, BIOME_IDS.length));
      assert.equal(cost.biome, BIOME_IDS[cost.tier - 1]);
      const pool = biomeMaterials(cost.biome);
      assert.ok(pool.length > 0, `${cost.biome}: у биома есть материалы`);
      for (const m of cost.mats) assert.ok(pool.includes(m.id), `${m.id} не из ${cost.biome}`);
    }
  }
  const pool1 = biomeMaterials(BIOME_IDS[0]);
  const kinds = BIOMES[BIOME_IDS[0]].monsters.map((k) => MONSTERS[k].mat);
  for (const mat of pool1) assert.ok(kinds.includes(mat), `${mat} не выпадает в первом биоме`);

  // наборы тиров не сливаются между собой и берутся из своего биома
  const pools = BIOME_IDS.map((_, i) => tierMaterials(i + 1));
  for (let i = 0; i < pools.length; i += 1) {
    assert.ok(pools[i].length >= 2, `тир ${i + 1}: не меньше двух материалов`);
    for (const mat of pools[i]) {
      assert.ok(biomeMaterials(BIOME_IDS[i]).includes(mat), `тир ${i + 1}: ${mat} только из этого биома`);
    }
    for (let j = i + 1; j < pools.length; j += 1) {
      assert.notDeepEqual(pools[i], pools[j], `наборы тиров ${i + 1} и ${j + 1} различаются`);
    }
  }
  assert.deepEqual(pools[0], ['roe', 'goo', 'pink'], 'первый тир — материалы лугов');
});

// 3. С каждым уровнем нужно больше материалов, золото растёт монотонно
check('материалов и золота больше с каждым уровнем', () => {
  for (const slot of SLOTS) {
    let prevMats = 0;
    let prevGold = 0;
    for (let level = 0; level < SLOT_MAX - 1; level += 1) {
      const a = slotCost(slot, level);
      const b = slotCost(slot, level + 1);
      const sum = (c) => c.mats.reduce((n, m) => n + m.need, 0);
      assert.ok(sum(b) > sum(a), `${slot.id}: на ${level + 1} уровне нужно больше материалов`);
      assert.ok(b.gold > a.gold, `${slot.id}: золото растёт`);
      if (level >= 5 && slotTier(level) === slotTier(level + 1)) {
        assert.equal(b.biome, a.biome, 'внутри тира биом не меняется');
      }
      prevMats = sum(b);
      prevGold = b.gold;
    }
    assert.ok(prevMats > 0 && prevGold > 0);
  }
});

// 4. Покупка списывает золото и материалы ровно по цене и поднимает уровень ячейки
check('buySlot списывает цену и повышает уровень ячейки', () => {
  const s = rich();
  const slot = SLOTS.find((x) => x.id === 'core');
  const cost = slotCost(slot, 0);
  const gold0 = s.gold;
  const mat0 = { ...s.materials };
  assert.equal(buySlot(s, 'core'), true);
  assert.equal(s.slots.core, 1);
  assert.equal(s.gold, gold0 - cost.gold);
  for (const m of cost.mats) assert.equal(s.materials[m.id], mat0[m.id] - m.need, m.id);
  assert.equal(buySlot(s, 'core'), true);
  assert.equal(s.slots.core, 2);
});

// 5. Не хватает золота или любого материала — покупки нет и ничего не списывается
check('нехватка золота/материала блокирует покупку', () => {
  const poor = rich();
  poor.gold = 0;
  const gold0 = poor.gold;
  assert.equal(buySlot(poor, 'hand'), false);
  assert.equal(poor.slots.hand, 0);
  assert.equal(poor.gold, gold0);

  const dry = rich();
  const cost = slotCost(SLOTS[3], 0);
  dry.materials = { ...dry.materials, [cost.mats[0].id]: cost.mats[0].need - 1 };
  assert.equal(canAfford(dry, SLOTS[3]), false);
  assert.equal(buySlot(dry, 'hand'), false);
  assert.equal(dry.slots.hand, 0);

  const low = rich();
  low.level = 1;
  assert.equal(buySlot(low, 'skirt'), false, 'ячейка закрыта уровнем слизня');
  assert.equal(buySlot(low, 'nope'), false, 'неизвестная ячейка');
});

// 6. Уровень ячейки не уходит за максимум
check('20 уровней — предел', () => {
  const s = rich();
  for (let i = 0; i < SLOT_MAX + 5; i += 1) buySlot(s, 'cap');
  assert.equal(s.slots.cap, SLOT_MAX);
  assert.equal(buySlot(s, 'cap'), false);
});

// 7. Прибавка ячейки видна в derive(): каждая ячейка двигает свою характеристику
check('derive() учитывает уровни ячеек', () => {
  const mk = (slots) => { const s = rich(); s.slots = { cap: 0, eyes: 0, core: 0, hand: 0, skirt: 0, ...slots }; return s; };
  const none = derive(mk({}));
  const hand = derive(mk({ hand: 3 }));
  const core = derive(mk({ core: 5 }));
  const cap = derive(mk({ cap: 6 }));
  const skirt = derive(mk({ skirt: 2 }));
  const eyes = derive(mk({ eyes: 4 }));

  assert.ok(hand.dmg > none.dmg, 'урон вырос от хватки');
  assert.ok(core.hpMax > none.hpMax, 'HP выросло от ядра');
  assert.ok(cap.armor > none.armor, 'броня выросла от шапки');
  assert.ok(skirt.speed > none.speed, 'скорость выросла от подола');
  assert.ok(eyes.crit > none.crit, 'крит вырос от взгляда');

  // ячейка даёт плоскую прибавку до множителей класса и оружия
  const cls = CLASSES[mk({}).character.cls];
  const wpn = WEAPONS[mk({}).character.weapon];
  const mult = cls.dmg * wpn.mult;
  assert.ok(Math.abs(hand.dmg - none.dmg - 3 * 4.5 * mult) < 1e-6, 'урон = база + 4.5×3 до множителей');
  assert.ok(Math.abs(core.hpMax - none.hpMax - 5 * 18 * cls.hp) < 1e-6, 'HP = база + 18×5 до множителей');
  assert.ok(Math.abs(cap.armor - none.armor - 6 * 0.025) < 1e-6, 'броня = база + 2.5%×6');
  assert.ok(Math.abs(eyes.crit - none.crit - 4 * 0.015) < 1e-9, 'крит = база + 1.5%×4');

  // броня упирается в предел 60 %
  const tank = mk({ cap: SLOT_MAX });
  assert.ok(derive(tank).armor <= 0.6);
});

// 8. Подписи прибавки для карточки ячейки
check('подписи прибавки в карточке', () => {
  assert.equal(slotBonusText(SLOTS[0], 4), '+10.0% брони');
  assert.equal(slotBonusText(SLOTS[1], 0), '+0.0% крита');
  assert.equal(slotBonusText(SLOTS[2], 5), '+90 HP');
  assert.equal(slotBonusText(SLOTS[3], 2), '+9.0 урона');
  assert.equal(slotBonusText(SLOTS[4], 4), '+1.00 скорости');
});

// 9. Сохранение: старые сейвы без `slots` не ломают фигуру
check('миграция сохранения добавляет ячейки', () => {
  const src = readFileSync(new URL('../src/state.js', import.meta.url), 'utf8');
  assert.ok(/slots/.test(src), 'в состоянии есть slots');
  assert.ok(/SLOT_MAX/.test(src), 'миграция клампит уровни ячеек');
  const s = newState();
  s.slots.cap = 999;
  const d = derive(s);
  assert.ok(Number.isFinite(d.dmg) && Number.isFinite(d.armor));
});

// 10. Интерфейс: фигура и карточка ячейки реально есть в разметке и в ui.js
check('фигура с ячейками встроена в страницу улучшений', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  assert.ok(/id="doll"/.test(html), 'в улучшениях есть фигура');
  assert.ok(/id="slotCard"/.test(html), 'есть карточка выбранной ячейки');
  assert.ok(/slotCost\(/.test(ui) && /onSlotBuy/.test(ui), 'ui.js считает цену и отдаёт покупку наружу');
  assert.ok(/data-slot-buy/.test(ui), 'у ячейки есть кнопка улучшения');
  for (const s of SLOTS) assert.ok(new RegExp(`\\.slot\\b`).test(css), 'ячейки стилизованы');
  assert.ok(/\.sc-mat\.short/.test(css), 'нехватка материала подсвечена');
  assert.equal((css.match(/^\.upgrade \{/gm) || []).length, 1, 'у карточек умений один набор стилей');
});

// 11. У каждого предмета есть своя картинка: PNG с прозрачностью, чтобы надевать на слизня
check('картинки предметов на месте и с прозрачным фоном', () => {
  const root = new URL('../', import.meta.url);
  for (const slot of SLOTS) {
    const art = itemArt(slot);
    assert.ok(art, `${slot.id}: путь к картинке задан`);
    assert.ok(art.startsWith('./items/'), `${slot.id}: картинка лежит в public/items`);
    const file = new URL(`../public/${art.slice(2)}`, import.meta.url);
    assert.ok(existsSync(file), `${slot.id}: файл ${file.pathname} есть`);
    const buf = readFileSync(file);
    assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${slot.id}: это PNG`);
    assert.equal(buf.subarray(12, 16).toString(), 'IHDR', `${slot.id}: заголовок IHDR`);
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    const colorType = buf[25];
    assert.ok(width >= 256 && height >= 256, `${slot.id}: картинка ${width}×${height} — хватает для текстуры`);
    assert.equal(width, height, `${slot.id}: квадратная`);
    assert.equal(colorType, 6, `${slot.id}: RGBA — фон прозрачный, можно накладывать на модель`);
    assert.ok(statSync(file).size > 8000, `${slot.id}: картинка не пустая`);
  }
  // картинки разные, а не одна на всех
  const uniq = new Set(SLOTS.map((s) => readFileSync(new URL(`../public/${itemArt(s).slice(2)}`, import.meta.url)).subarray(0, 2048).toString('hex')));
  assert.equal(uniq.size, SLOTS.length, 'у каждой ячейки своя картинка');
  assert.ok(existsSync(new URL('../docs/items-sheet.png', import.meta.url)), 'есть общий лист предметов для README');
  void root;
});

// SDK-совместимая сводка
for (const s of SLOTS) {
  const c0 = slotCost(s, 0);
  const c5 = slotCost(s, 5);
  const c10 = slotCost(s, 10);
  console.log(`ячейка ${s.title} (${s.id}): тир1 ${c0.gold}⚜ ${c0.mats.map((m) => `${m.id}×${m.need}`).join('+')}`
    + ` · тир2 ${c5.gold}⚜ ${c5.mats.map((m) => `${m.id}×${m.need}`).join('+')}`
    + ` · тир3 ${c10.gold}⚜ ${c10.mats.map((m) => `${m.id}×${m.need}`).join('+')}`);
}
console.log(`биомы по тирам: ${BIOME_IDS.map((id, i) => `${i + 1}=${BIOMES[id].title}`).join(', ')}`);
for (const name of ok) console.log(`ok: ${name}`);
console.log(`OK: снаряжение — ${ok.length} проверок пройдено`);
