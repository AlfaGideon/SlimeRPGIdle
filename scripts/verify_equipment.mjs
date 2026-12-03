// Проверка снаряжения: качается ячейка, цена = золото + материалы биома-тира.
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { BIOMES, BIOME_IDS } from '../src/biomes.js';
import { MONSTERS } from '../src/monsters.js';
import {
  SLOTS, SLOT_MAX, RELIC_SLOTS, slotTier, biomeMaterials, tierMaterials, slotCost, canAfford, slotBonusText, gearScore,
  affixStats, slotItemRoll,
  itemArt, itemSkin, equippedCoreArt, equippedCoreSkin, slotItems, getItem, equippedItem,
  itemArtOf, itemSkinOf, bagItems, bagPageItems, BAG_PAGE, BAG_COLS, BAG_ROWS, isEquipped,
  allItems, itemById, itemRoll, itemSet, itemSetTitle, isOwned, missingItems, ART_PENDING,
  setPieces, setProgress, setStats, setLines, dominantSet, slotOfItem,
  instancesOf, ownedInstances, instanceByUid, equippedInstance, equippedRoll,
} from '../src/equipment.js';
import { SKINS, SKIN_IDS, SET_IDS, SET_PIECES, setTiers, DEFAULT_SKIN } from '../src/skins.js';
import { activeRelicIds } from '../src/relics.js';
import {
  AFFIX_BASE, AFFIX_STATS, RARITY_ORDER, affixRange, itemAffixes, affixMods, affixLines, statDelta, seeded, instanceRarity,
} from '../src/affixes.js';
import { coreBallGeometry, coreLumps, updateCoreDrift } from '../src/coreItem.js';
import {
  CLASSES, WEAPONS, newState, derive, buySlot, equipItem, loadState, SAVE_KEY, grantItem, rollDrop,
  DROP_WEIGHTS, COLLECTION_LIMIT, dropPool, collectionInfo,
  itemTier, dismantleGems, dismantleItem, sellItem, DISMANTLE_GEMS, SELL_GEMS,
  SOFT_CAPS, HIT_GUARANTEE, avoidHit,
} from '../src/state.js';
import {
  matKey, matTitle, parseMatKey, tierBiome, ownedByTier, migrateMaterials, biomeTier, tierNumeral,
} from '../src/materials.js';


// Минимальный разбор PNG: достаточно наших же файлов (8 бит, RGBA, без интерлейса)
function readPng(buf) {
  let pos = 8;
  let width = 0; let height = 0; let bitDepth = 0; let colorType = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString('latin1');
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  assert.equal(bitDepth, 8, 'PNG 8 бит на канал');
  assert.equal(colorType, 6, 'PNG RGBA');
  const raw = inflateSync(Buffer.concat(idat));
  const bpp = 4;
  const stride = width * bpp;
  const out = Buffer.alloc(height * stride);
  let rp = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[rp]; rp += 1;
    const line = raw.subarray(rp, rp + stride); rp += stride;
    const row = out.subarray(y * stride, (y + 1) * stride);
    const prev = y ? out.subarray((y - 1) * stride, y * stride) : Buffer.alloc(stride);
    for (let x = 0; x < stride; x += 1) {
      const a = x >= bpp ? row[x - bpp] : 0;
      const b = prev[x];
      const c = x >= bpp ? prev[x - bpp] : 0;
      let v = line[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += Math.floor((a + b) / 2);
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : (pb <= pc ? b : c);
      }
      row[x] = v & 255;
    }
  }
  return { width, height, data: out };
}

const ok = [];
const check = (name, fn) => { fn(); ok.push(name); };

const rich = () => {
  const s = newState();
  s.level = 20;
  s.gold = 10 ** 9;
  // материалы лежат по тирам: забиваем все шесть трофеев во всех четырёх тирах
  for (const m of ['roe', 'goo', 'pink', 'tooth', 'fang', 'pelt']) {
    for (let tier = 1; tier <= 4; tier += 1) s.materials[matKey(m, tier)] = 9999;
  }
  return s;
};

// 1. Ячейки на месте, уровни и разблокировка по уровню слизня
check('десять ячеек: пять частей тела и пять реликвий, разблокировка по уровню', () => {
  assert.equal(SLOTS.length, 10);
  assert.deepEqual(SLOTS.map((s) => s.id), ['cap', 'eyes', 'core', 'hand', 'skirt', 'amulet', 'ring', 'talisman', 'totem', 'shard']);
  const unlocks = [1, 2, 4, 6, 8, 5, 9, 13, 17, 21];
  for (const s of SLOTS) {
    assert.equal(s.unlock, unlocks[SLOTS.indexOf(s)], `${s.id}: уровень открытия`);
    assert.ok(s.perLevel && s.item && s.x >= 0 && s.x <= 100 && s.y >= 0 && s.y <= 100);
    assert.ok(BIOME_IDS.length >= 4, 'тиров не больше, чем биомов');
  }
  assert.equal(SLOT_MAX, 20);
  assert.equal(RELIC_SLOTS.length, 5, 'пять реликвий вокруг слизня');
  const fresh = newState();
  for (const s of SLOTS) assert.equal(fresh.slots[s.id], 0, `${s.id} стартует с нуля`);
});

// 1b. Аффиксы: префикс, суффикс и проклятие считаются одинаково при каждом заходе
check('аффиксы предметов: детерминированные, с бафами и дебафами', () => {
  const rolls = SLOTS.map((s) => slotItemRoll(s.id));
  for (const r of rolls) {
    assert.ok(r && r.roll && r.roll.rarity, 'у предмета есть класс редкости');
    const again = slotItemRoll(r.item.id === 'cap' ? 'cap' : SLOTS[rolls.indexOf(r)].id);
    assert.equal(again.roll.rarity.id, r.roll.rarity.id, 'класс не меняется между вызовами');
    assert.equal(again.roll.count, r.roll.count, 'число аффиксов не меняется');
  }
  // у классов разное число аффиксов: серый — ноль, красный — три
  const byRarity = {};
  for (const r of rolls) byRarity[r.roll.rarity.id] = r.roll.count;
  assert.equal(byRarity.grey, 0);
  assert.equal(byRarity.green, 1);
  assert.equal(byRarity.yellow, 2);
  assert.equal(byRarity.blue, 3);
  assert.equal(byRarity.red, 3);
  // дебафф есть только у высшего класса
  const handRoll = rolls.find((r) => r.item.id === 'hand').roll;
  assert.ok(handRoll.curse, 'красный предмет расплачивается проклятием');
  assert.ok(handRoll.curse.value < 0, 'проклятие — это минус');
});

// 1c. Аффиксы реально меняют характеристики
check('аффиксы надетых предметов входят в характеристики', () => {
  const bare = newState();
  const base = derive(bare);
  const dress = newState();
  dress.slots = { cap: 5, eyes: 5, hand: 5, core: 5 };
  dress.equipped = { cap: 'cap', eyes: 'eyes', hand: 'hand', core: 'core' };
  const aff = affixStats(dress);
  const withItems = derive(dress);
  const touched = ['dmg', 'hpMax', 'speed', 'gold', 'critDmg'].some((k) => aff[k] !== 1) || aff.armor > 0 || aff.crit > 0;
  assert.ok(touched, 'аффиксы дают хоть что-то');
  assert.ok(withItems.dmg > base.dmg, 'с предметами урон выше');
  assert.ok(withItems.crit >= base.crit, 'крит не ниже');
  // пустые ячейки ничего не дают
  const empty = affixStats(newState());
  assert.equal(empty.dmg, 1);
  assert.equal(empty.armor, 0);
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

// 3b. Трофеи одного вида из разных биомов — разного тира и не взаимозаменяемы
check('материалы разделены по тирам биомов', () => {
  assert.equal(biomeTier('meadow'), 1);
  assert.equal(biomeTier('winter'), 2);
  assert.equal(biomeTier('lava'), 3);
  assert.equal(biomeTier('swamp'), 4);
  assert.equal(tierNumeral(1), 'I');
  assert.equal(tierNumeral(4), 'IV');
  assert.equal(matKey('roe', 2), 'roe#2');
  assert.equal(matTitle('roe#2'), 'Лягушачья икра II');
  assert.notEqual(matTitle('roe#1'), matTitle('roe#2'), 'икра лугов и икра пустошей различаются');

  // тир в цене совпадает с тиром ячейки на этом уровне
  for (const slot of SLOTS) {
    for (const level of [0, 5, 10, 15]) {
      const cost = slotCost(slot, level);
      for (const m of cost.mats) {
        assert.equal(m.tier, cost.tier, `${slot.id}@${level}: материал тира ячейки`);
        assert.equal(m.key, matKey(m.id, cost.tier), 'ключ материала с тиром');
      }
    }
  }

  // ячейка 2-го тира не принимает трофей 1-го тира
  const s = newState();
  s.level = 20;
  s.gold = 10 ** 9;
  s.slots.cap = 5;
  const cost = slotCost(SLOTS[0], 5);
  assert.equal(cost.tier, 2);
  for (const m of cost.mats) s.materials[matKey(m.id, 1)] = 999;   // только первый тир
  assert.equal(canAfford(s, SLOTS[0]), false, 'чужим тиром не заплатить');
  for (const m of cost.mats) s.materials[matKey(m.id, 2)] = 999;    // теперь второй
  assert.equal(buySlot(s, 'cap'), true);
  assert.equal(s.slots.cap, 6);

  // старые сохранения: ключи без тира переезжают в первый тир
  assert.deepEqual(migrateMaterials({ roe: 3, 'pelt#2': 2 }), { 'roe#1': 3, 'pelt#2': 2 });
  const buckets = ownedByTier({ 'roe#1': 2, 'roe#2': 5, 'pelt#2': 1 });
  assert.equal(buckets.length, 2, 'склад разложен по двум тирам');
  assert.equal(buckets[0].tier, 1);
  assert.equal(buckets[1].tier, 2);
  assert.equal(buckets[1].rows.length, 2);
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
  for (const m of cost.mats) assert.equal(s.materials[m.key], mat0[m.key] - m.need, m.key);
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
  dry.materials = { ...dry.materials, [cost.mats[0].key]: cost.mats[0].need - 1 };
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
  assert.ok(skirt.speed > none.speed, 'скорость выросла от пояса');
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

// 7б. Уклонение и блок: пределы и гарантия 1 % — удар всегда может пройти
check('уклонение и блок: пределы 99 % и 90 %, один процент проходит всегда', () => {
  assert.equal(SOFT_CAPS.crit.max, 1, 'предел шанса крита — 100 %');
  assert.equal(SOFT_CAPS.dodge.max, 0.99, 'предел уклонения — 99 %');
  assert.equal(SOFT_CAPS.block.max, 0.9, 'предел блока — 90 %');
  assert.equal(HIT_GUARANTEE, 0.01, 'гарантия прохода удара — 1 %');

  // крит: мягкий потолок, но выше 100 % не поднимается никогда
  const st = newState();
  st.levels.crit = 400;
  assert.ok(derive(st).crit <= 1 + 1e-12, `крит ${derive(st).crit} не переваливает за 100 %`);

  // пределы держатся, даже если пришло больше положенного
  const always = () => 0;
  const never = () => 0.999999;
  assert.equal(avoidHit({ dodge: 9, block: 9 }, always), 'dodge', 'уклонение срабатывает первым');
  assert.equal(avoidHit({ dodge: 9, block: 9 }, never), '', 'при неудачных бросках удар проходит');

  // гарантия: удача на уклонении ещё не значит, что удар не пройдёт
  const luckyThenGuarantee = (calls => () => (calls += 1) === 1 ? 0 : 0.995)();
  assert.equal(avoidHit({ dodge: 0.99, block: 0.9 }, luckyThenGuarantee), '',
    '1 % ударов проходит сквозь уклонение');

  // статистика: полное избегание не выходит за 99 %
  const rand = seeded(777);
  let avoided = 0;
  const N = 20000;
  for (let i = 0; i < N; i += 1) if (avoidHit({ dodge: 0.99, block: 0.9 }, rand)) avoided += 1;
  const share = avoided / N;
  assert.ok(share < 0.99, `избеганий ${(share * 100).toFixed(2)} % — не 100 %`);
  assert.ok(share > 0.95, `избеганий ${(share * 100).toFixed(2)} % — пределы работают`);

  // бой обязан спрашивать уклонение и блок, иначе статы останутся только на бумаге
  const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  assert.match(game, /avoidHit\(this\.stats\)/, 'удар монстра проходит через уклонение и блок');

  // без вложений уклонение и блок маленькие, но не нулевые
  const bare = derive(newState());
  assert.ok(bare.dodge > 0 && bare.dodge <= 0.99, `уклонение по умолчанию ${bare.dodge}`);
  assert.ok(bare.block > 0 && bare.block <= 0.9, `блок по умолчанию ${bare.block}`);
});

// 7в. Очки снаряжения: один номер прогресса — уровни ячеек и класс вещей
check('очки снаряжения: уровни ячеек и класс надетых вещей', () => {
  const st = newState();
  assert.equal(gearScore(st).value, 0, 'на старте очков нет');
  st.slots.cap = 3;
  assert.deepEqual(gearScore(st), { value: 30, slots: 30, items: 0 }, '3 уровня ячейки — 30 очков');
  st.slots.core = 7;
  assert.equal(gearScore(st).value, 100, 'уровни складываются: 30 + 70');

  // вещь добавляет по классу: серая — ноль, красная — максимум
  const slot = SLOTS.find((x) => x.id === 'cap');
  const item = slotItems(slot)[0];
  const seedOf = (want) => {
    for (let seed = 1; seed < 5000; seed += 1) if (instanceRarity(seed).id === want) return seed;
    return 1;
  };
  const wear = (seed) => {
    const st2 = newState();
    st2.slots.cap = 1;
    grantItem(st2, item.id, { seed });
    equipItem(st2, 'cap', item.id);
    return gearScore(st2);
  };
  const grey = wear(seedOf('grey'));
  const red = wear(seedOf('red'));
  assert.equal(grey.value, 10, 'серая вещь очков не добавляет');
  assert.ok(red.value > grey.value, `красная вещь дороже серой (${red.value} против ${grey.value})`);
  assert.equal(red.items, 25, 'красная вещь — 5 класс × 5');
  assert.equal(red.value, 10 + 25, 'уровень и вещь складываются');
});

// 8. Подписи прибавки для карточки ячейки
check('подписи прибавки в карточке', () => {
  // шапка и пояс дают ещё и второй параметр: блок и уклонение
  assert.equal(slotBonusText(SLOTS[0], 4), '+10.0% брони, +1.6% блока');
  assert.equal(slotBonusText(SLOTS[1], 0), '+0.0% крита');
  assert.equal(slotBonusText(SLOTS[2], 5), '+90 HP');
  assert.equal(slotBonusText(SLOTS[3], 2), '+9.0 урона');
  assert.equal(slotBonusText(SLOTS[4], 4), '+1.00 скорости, +1.6% уклонения');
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

// 10. Интерфейс: остался один раздел — «Навыки» и кнопка «Инвентарь»; старого «Снаряжения» нет
check('раздел снаряжения убран, снаряжение живёт в «Инвентаре»', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  const inv = readFileSync(new URL('../src/inventory.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  const up = html.slice(html.indexOf('id="sheetUpgrades"'), html.indexOf('id="sheetBiomes"'));

  // вкладка «Навыки» и кнопка входа в инвентарь; вкладки «Снаряжение» больше нет
  assert.equal((up.match(/class="eq-tab[ \"]/g) || []).length, 2, 'одна вкладка и кнопка инвентаря');
  assert.match(up, /data-eq="skills"/, 'вкладка навыков на месте');
  assert.ok(!/data-eq="gear"/.test(html), 'вкладки снаряжения больше нет');
  assert.match(up, /data-open-inventory/, 'инвентарь открывается кнопкой');
  assert.ok(/id="eqSkills"/.test(up) && /id="upgrades"/.test(up), 'умения на месте');
  // старой сцены и её инвентаря в разметке нет
  for (const gone of ['gearCanvas', 'eqGear', 'gearInv', 'gearItems', 'gearCats', 'gearSkinList']) {
    assert.ok(!html.includes(gone), `${gone} удалён из разметки`);
    assert.ok(!ui.includes(gone), `${gone} удалён из ui.js`);
  }
  // снаряжение: всё в оверлее инвентаря
  const overlay = html.slice(html.indexOf('id="inventory"'), html.indexOf('id="popups"'));
  for (const id of ['invCanvas', 'invRing', 'invCard', 'invSpin', 'invAction', 'invUpgrade']) {
    assert.ok(overlay.includes(`id="${id}"`), `в инвентаре есть #${id}`);
  }
  assert.match(inv, /slotCost\(/, 'цена прокачки — в карточке инвентаря');
  assert.match(inv, /onUpgrade/, 'улучшение уходит наружу');
  assert.match(inv, /onEquip/, 'надевание уходит наружу');
  assert.ok(!/renderSkins/.test(ui), 'покупки скинов в интерфейсе больше нет');
  // нижней панели наборов больше нет: прогресс набора живёт в карточке предмета
  assert.ok(!/inv-sets|invSetList/.test(html), 'нижней панели наборов нет');
  assert.match(inv, /setLines\(/, 'прогресс набора — в карточке предмета');
  // сцена не меняет масштаб от открытой карточки: ячейки у краёв не обрезаются
  assert.ok(!/\.inv\.picked \.inv-scene/.test(css), 'сцена одна и та же с карточкой и без');
  assert.ok(/\.inv-cell/.test(css) && /\.inv-stage/.test(css), 'у инвентаря свои стили');
  assert.match(css, /\.inv-stage \{[^}]*position: absolute/, 'сцена инвентаря на весь экран');
  assert.match(inv, /classList\.add\('picked'\)/, 'открытая карточка отодвигает сцену');
});

// 11. У каждого предмета есть своя картинка: PNG с прозрачностью, чтобы надевать на слизня
check('картинки предметов на месте и с прозрачным фоном', () => {
  const root = new URL('../', import.meta.url);
  for (const slot of SLOTS) {
    const art = itemArt(slot);
    // у реликвий теперь тоже есть картинка: они висят вокруг слизня объёмными кристаллами,
    // но в сумке и карточке показываются иконкой
    assert.ok(slot.icon, `${slot.id}: у ячейки есть значок`);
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
    // фон именно прозрачный, а не белый/розовый: углы пустые, предмет в центре есть
    const png = readPng(buf);
    const alphaAt = (x, y) => png.data[(y * png.width + x) * 4 + 3];
    for (const [x, y] of [[0, 0], [png.width - 1, 0], [0, png.height - 1], [png.width - 1, png.height - 1]]) {
      assert.equal(alphaAt(x, y), 0, `${slot.id}: угол (${x},${y}) прозрачный — мадженту вырезали`);
    }
    let solid = 0;
    for (let k = 3; k < png.data.length; k += 4) if (png.data[k] > 200) solid += 1;
    const share = solid / (png.width * png.height);
    // реликвии висят на шнурке и занимают меньше кадра, чем шапка или ядро
    const minShare = slot.relic ? 0.08 : 0.15;
    assert.ok(share > minShare && share < 0.8, `${slot.id}: предмет занимает ${(share * 100).toFixed(0)}% кадра`);
  }
  // у каждого предмета есть непрозрачный скин для ядра-шара (у реликвий на тело ничего не натягивается)
  for (const slot of SLOTS.filter((x) => !x.relic)) {
    const skin = itemSkin(slot);
    assert.equal(skin, `./items/${slot.id}-skin.png`, `${slot.id}: скин рядом с иконкой`);
    const file = new URL(`../public/${skin.slice(2)}`, import.meta.url);
    assert.ok(existsSync(file), `${slot.id}: скин ${file.pathname} есть`);
    const png = readPng(readFileSync(file));
    assert.equal(png.width, png.height, `${slot.id}: скин квадратный`);
    assert.ok(png.width >= 256, `${slot.id}: скин крупный`);
    // на скин натягивают шар: прозрачных углов быть не должно, иначе на сфере дыры
    for (const [x, y] of [[0, 0], [png.width - 1, 0], [0, png.height - 1], [png.width - 1, png.height - 1]]) {
      assert.equal(png.data[(y * png.width + x) * 4 + 3], 255, `${slot.id}: угол скина непрозрачный`);
    }
    assert.ok(readFileSync(file).subarray(0, 512).toString('hex')
      !== readFileSync(new URL(`../public/${itemArt(slot).slice(2)}`, import.meta.url)).subarray(0, 512).toString('hex'),
    `${slot.id}: скин — отдельный файл, а не иконка`);
  }

  // картинки разные, а не одна на всех
  const artSlots = SLOTS.filter((s) => !s.relic);
  const uniq = new Set(artSlots.map((s) => readFileSync(new URL(`../public/${itemArt(s).slice(2)}`, import.meta.url)).subarray(0, 2048).toString('hex')));
  assert.equal(uniq.size, artSlots.length, 'у каждой ячейки с картинкой свой файл');
  assert.ok(existsSync(new URL('../docs/items-sheet.png', import.meta.url)), 'есть общий лист предметов для README');
  void root;
});

// 12. В ячейку ядра вставляется предмет: пока уровень 0 — пусто
check('ядро появляется только когда ячейка прокачана', () => {
  // equippedCore* принимает состояние целиком: важен и уровень ячейки, и выбранный предмет
  const st = (core, eq) => ({ slots: { core }, equipped: { core: eq === undefined ? (core > 0 ? 'core' : null) : eq } });
  assert.equal(equippedCoreArt(st(0)), '', 'пустая ячейка — без предмета');
  assert.equal(equippedCoreSkin(st(0)), '', 'без скина ядро в своём цвете');
  assert.equal(equippedCoreSkin(st(2)), './items/core-skin.png', 'с уровнем — скин пралине');
  assert.equal(equippedCoreArt({ slots: {} }), '', 'нет уровня — без предмета');
  assert.equal(equippedCoreArt(st(1)), 'items/core.png', 'первый уровень — пралине-ядро');
  assert.equal(equippedCoreArt(st(20)), 'items/core.png', 'предмет тот же на всех уровнях');
  assert.equal(equippedCoreArt(st(3, null)), '', 'предмет снят — ядро в своём цвете');
  assert.equal(equippedCoreSkin(st(3, 'core')), './items/core-skin.png', 'надетый предмет даёт скин');
});

// 13. Ядро — неровный шар, а не плоская наклейка и не сгусток-подушка
check('ядро имеет форму неровного шара', () => {
  const geo = coreBallGeometry({ radius: 0.25, seg: 32, rings: 20, seed: 0 });
  const pos = geo.attributes.position;
  assert.ok(pos.count > 500, 'сетка плотная');

  let minR = Infinity;
  let maxR = -Infinity;
  let flatZ = 0;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, y, z);
    minR = Math.min(minR, r);
    maxR = Math.max(maxR, r);
    flatZ = Math.max(flatZ, Math.abs(z));
  }
  // шар: со всех сторон примерно одинаково, но с мягкими вмятинами
  assert.ok(Math.abs(flatZ - maxR) < maxR * 0.12, 'по глубине шар не сплюснут');
  const bump = (maxR - minR) / maxR;
  assert.ok(bump > 0.05, `поверхность неровная (перепад ${(bump * 100).toFixed(0)}%)`);
  assert.ok(bump < 0.30, 'но не превращается в кляксу');
  assert.ok(maxR > 0.25 * 0.85 && maxR < 0.25 * 1.15, `радиус держится около заданного (${maxR.toFixed(3)})`);

  // UV есть и лежат в 0..1 — картинка натягивается как скин
  const uv = geo.attributes.uv;
  assert.ok(uv && uv.count === pos.count, 'у шара есть UV под скин');
  // u сдвинут на четверть, чтобы центр картинки смотрел вперёд; текстура повторяется
  for (let i = 0; i < uv.count; i += 97) {
    assert.ok(uv.getX(i) >= -0.001 && uv.getX(i) <= 1.251, `u в пределах текстуры (${uv.getX(i).toFixed(2)})`);
    assert.ok(uv.getY(i) >= -0.001 && uv.getY(i) <= 1.001, 'v в пределах текстуры');
  }

  // нормали гладкие: в каждой вершине нормаль смотрит примерно от центра
  const nrm = geo.attributes.normal;
  let aligned = 0;
  for (let i = 0; i < pos.count; i += 41) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const dot = (x * nrm.getX(i) + y * nrm.getY(i) + z * nrm.getZ(i)) / len;
    if (dot > 0.75) aligned += 1;
  }
  assert.ok(aligned > 0, 'нормали сглажены, а не гранёные');

  // форма повторяема: один и тот же seed даёт один и тот же шар
  const a = coreLumps(0.3, -0.5, 0.8, 3);
  const b = coreLumps(0.3, -0.5, 0.8, 3);
  assert.equal(a, b, 'форма детерминирована');
  assert.notEqual(coreLumps(0.3, -0.5, 0.8, 3), coreLumps(0.3, -0.5, 0.8, 7), 'разные ядра — разная форма');
});

// 13b. Ядро плавает в жидкости: отстаёт при разгоне и возвращается на место
check('ядро живёт по физике жидкости, а не висит в точке', () => {
  const group = {
    position: { set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    rotation: { x: 0, y: 0, z: 0 },
    userData: { basePos: { x: 0, y: 0.9, z: 0 }, driftRadius: 0.2 },
  };
  const dt = 1 / 60;
  const start = { ...group.position };
  const resting = () => Math.hypot(group.position.x - 0, group.position.z - 0);

  // разгон вперёд: ядро уходит назад и не вылетает за пределы тела
  for (let i = 0; i < 120; i += 1) updateCoreDrift(group, dt, i * dt, { x: 6, z: 0 });
  assert.ok(group.position.x < -0.05, `при разгоне ядро отстаёт (${group.position.x.toFixed(2)})`);
  assert.ok(Math.hypot(group.position.x, group.position.z) <= 0.201, 'ядро не вылезает из тела');
  assert.ok(Math.abs(group.position.y - 0.9) < 0.22, 'ядро держится на своей высоте');

  // остановка: возвращается к центру и продолжает покачиваться
  for (let i = 0; i < 240; i += 1) updateCoreDrift(group, dt, 2 + i * dt, { x: 0, z: 0 });
  assert.ok(resting() < 0.09, `после остановки ядро возвращается к центру (${resting().toFixed(2)})`);

  // в покое оно всё равно шевелится — это жидкость, а не статичная точка
  const ys = [];
  for (let i = 0; i < 120; i += 1) {
    updateCoreDrift(group, dt, 6 + i * dt, { x: 0, z: 0 });
    ys.push(group.position.y);
  }
  assert.ok(Math.max(...ys) - Math.min(...ys) > 0.01, 'ядро покачивается даже без движения');
  void start;
});

// 14. Ядро подключено ко всем телам и к покупке ячейки
check('ядро вставлено в оба тела слизня и синхронизируется с сохранением', () => {
  const slime = readFileSync(new URL('../src/slime.js', import.meta.url), 'utf8');
  const model = readFileSync(new URL('../src/slimeModel.js', import.meta.url), 'utf8');
  const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.ok(/createCoreItem\(/.test(slime), 'в желе-теле предмет создаётся');
  assert.ok(/createCoreItem\(/.test(model), 'в модельном теле предмет создаётся');
  assert.ok(/export function setSlimeCore/.test(slime), 'есть переключение предмета в ячейке');
  assert.ok(/createCoreItem\(\{ art: '', radius/.test(slime), 'ядро есть у слизня с самого начала');
  assert.ok(/coreBallGeometry/.test(readFileSync(new URL('../src/coreItem.js', import.meta.url), 'utf8')), 'ядро строится как шар');
  assert.ok(/equippedCoreSkin\(/.test(game), 'на шар натягивается скин, а не иконка с прозрачным фоном');
  assert.ok(/syncEquipment\(\)/.test(game), 'игра надевает предмет из сохранения');
  assert.ok(/syncEquipment\?\.\(\)/.test(main), 'покупка сразу надевает предмет');
  // ядро есть у обоих тел всегда, а не только с предметом
  assert.ok(/createCoreItem\(\{ art: '', radius/.test(model), 'у модельного тела тоже есть ядро');
  assert.ok(/driftRadius/.test(slime) && /driftRadius/.test(model), 'у ядра задан радиус блуждания');
  assert.ok(/updateCoreDrift\(sl\.core/.test(slime), 'ядро двигается из общего обновления слизня');
  assert.ok(/opacity = 0\.86/.test(model), 'тело модели чуть просвечивает, иначе ядра не видно');
});

// 14b. Раздел «Биомы» не пересобирается на каждом тике — иначе картины мерцают
check('карточки биомов живут в DOM, склад разложен по тирам', () => {
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  const from = ui.indexOf('function buildBiomeCards');
  const to = ui.indexOf('// ----- дневник');
  assert.ok(from > 0 && to > from, 'нашёл блок биомов');
  const block = ui.slice(from, to);
  assert.ok(/biomeCardsBuilt/.test(block), 'карточки строятся один раз');
  assert.ok(!/biomeListEl\.innerHTML\s*=\s*''/.test(block.slice(block.indexOf('function renderBiomes'))),
    'renderBiomes не стирает список карточек');
  assert.ok(/ownedByTier\(/.test(block), 'склад собирается по тирам');
  assert.ok(/mat-tier/.test(block) && /\.mat-tier/.test(css), 'у тиров склада свой заголовок');
  assert.ok(/tierNumeral\(tier\)/.test(block), 'в чипах монстров виден тир материала');
});

// 18. Инвентарь: у ячейки есть список предметов, надетый находится по id
check('инвентарь знает предметы ячейки и что надето', () => {
  for (const slot of SLOTS) {
    const items = slotItems(slot);
    assert.ok(Array.isArray(items) && items.length >= 1, `${slot.id}: в ячейке есть предметы`);
    for (const it of items) {
      assert.ok(it.id && it.title, `${slot.id}: у предмета есть id и название`);
      // у реликвий картинки нет — они объёмные, вместо иконки у них значок ячейки
      assert.ok(it.art || slot.relic, `${slot.id}: у предмета есть картинка`);
      if (!slot.relic) {
        assert.equal(itemArtOf(it), `./${it.art}`, `${slot.id}: иконка предмета по общему правилу`);
        assert.equal(itemSkinOf(it), `./${it.art.replace(/\.png$/, '-skin.png')}`, `${slot.id}: скин рядом`);
      }
      const found = getItem(slot.id, it.id);
      assert.ok(found && found.id === it.id && found.art === it.art, `${slot.id}: предмет находится по id`);
    }
    assert.equal(getItem(slot.id, 'нет-такого'), null, `${slot.id}: неизвестный предмет — null`);
  }
  // механика общая для всех ячеек: пока пустая — надетого нет, с уровнем — первый предмет
  const st = newState();
  for (const slot of SLOTS) assert.equal(equippedItem(st, slot.id), null, `${slot.id}: пусто без уровня`);
  st.slots.core = 3;
  st.equipped.core = 'core';
  assert.equal(equippedItem(st, 'core').id, 'core', 'надетый предмет ячейки');
  st.equipped.core = null;
  assert.equal(equippedItem(st, 'core'), null, 'сняли — на слизне пусто, уровень остался');
  assert.equal(st.slots.core, 3, 'уровень ячейки от снятия не падает');
});

// 19. Надеть и снять: equipItem проверяет и уровень, и существование предмета
check('equipItem надевает и снимает предмет', () => {
  const st = newState();
  st.level = 20;
  assert.equal(equipItem(st, 'core', 'core'), false, 'без уровня ячейки надеть нельзя');
  st.slots.core = 2;
  assert.equal(equipItem(st, 'core', 'core'), false, 'чего не выковал — того не надеть');
  assert.ok(grantItem(st, 'core', { seed: 101 }), 'предмет получен');
  assert.equal(equipItem(st, 'core', 'core'), true, 'свой предмет надевается');
  // в сейве лежит uid экземпляра: у двух одинаковых вещей разные аффиксы
  assert.match(st.equipped.core, /^core#\d+$/, 'надет uid экземпляра');
  assert.equal(equippedItem(st, 'core').id, 'core', 'предмет тот самый');
  const wornUid = st.equipped.core;
  assert.equal(equipItem(st, 'core', 'нет-такого'), false, 'несуществующий предмет не надеть');
  assert.equal(st.equipped.core, wornUid, 'после неудачи надетое не слетает');
  assert.equal(equipItem(st, 'core', null), true, 'снять можно');
  assert.equal(st.equipped.core, '', 'снятие помечается пустой строкой: это выбор игрока');
  assert.equal(equipItem(st, 'nope', 'core'), false, 'неизвестная ячейка — false');
  // механика общая: у каждой ячейки своё «надето», ячейки не путаются
  for (const slot of SLOTS) st.slots[slot.id] = 1;
  for (const [n, slot] of SLOTS.entries()) grantItem(st, slotItems(slot)[0].id, { seed: 200 + n });
  for (const slot of SLOTS) assert.equal(equipItem(st, slot.id, slotItems(slot)[0].id), true, `${slot.id}: надевание`);
  for (const slot of SLOTS) assert.equal(equippedItem(st, slot.id).id, slotItems(slot)[0].id, `${slot.id}: надето`);
});

// 20. Выковал ячейку — предмет сразу на слизне; старые сейвы тоже получают надетое
check('выковка надевает предмет, миграция сейва не оставляет слизня голым', () => {
  const st = rich();
  st.slots.core = 0;
  st.equipped.core = null;
  assert.equal(buySlot(st, 'core'), true, 'ячейка выкована');
  assert.equal(st.slots.core, 1);
  assert.equal(equippedItem(st, 'core').id, slotItems(SLOTS.find((s) => s.id === 'core'))[0].id,
    'при 0 → 1 предмет надевается сам');
  // уровень выше — надетое не сбрасывается
  assert.equal(buySlot(st, 'core'), true);
  assert.equal(equippedItem(st, 'core').id, 'core', 'следующие уровни не снимают предмет');

  // старый сейв: только уровни, без поля equipped
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const base = newState();
  base.level = 20;
  base.slots = { cap: 0, eyes: 0, core: 4, hand: 0, skirt: 0 };
  const old = JSON.parse(JSON.stringify(base));
  delete old.equipped;
  store.set(SAVE_KEY, JSON.stringify(old));
  const loaded = loadState();
  assert.ok(loaded && loaded.equipped, 'сейв загрузился');
  assert.equal(equippedItem(loaded, 'core').id, 'core', 'выкованное ядро надевается по умолчанию');
  for (const slot of SLOTS) {
    if (slot.id !== 'core') assert.equal(loaded.equipped[slot.id], null, `${slot.id}: пустая ячейка — пусто`);
  }
  assert.equal(loaded.slots.core, 4, 'уровни не пострадали');
  // неизвестный id в сейве сбрасывается на первый предмет этой ячейки
  old.equipped = { core: 'нет-такого' };
  store.set(SAVE_KEY, JSON.stringify(old));
  assert.equal(equippedItem(loadState(), 'core').id, 'core', 'битый id заменяется первым предметом');
  delete globalThis.localStorage;
});

// 21. Подиум в режиме снаряжения: крутить можно, тап отдаёт деталь
check('слизень на подиуме отдаёт тронутую деталь', () => {
  const src = readFileSync(new URL('../src/podium.js', import.meta.url), 'utf8');
  assert.ok(/equipMode/.test(src) && /options\.equip/.test(src), 'у подиума есть режим снаряжения');
  const anchors = src.slice(src.indexOf('const PART_ANCHORS'), src.indexOf('function bodyBox'));
  for (const part of ['cap', 'eyes', 'core', 'hand', 'skirt']) {
    assert.ok(new RegExp(`part: '${part}'`).test(anchors), `якорь детали ${part}`);
  }
  // части идут сверху вниз: шлем выше глаз, глаза выше ядра, пояс ниже всех
  const y = (part) => {
    const m = anchors.match(new RegExp(`part: '${part}', x: [^,]+, y: ([0-9.]+)`));
    return Number(parseFloat(m[1]));
  };
  assert.ok(y('cap') > y('eyes') && y('eyes') > y('core') && y('core') > y('skirt'), 'порядок деталей по высоте');
  assert.ok(/podium\.partAt = /.test(src), 'есть определение тронутой части');
  assert.ok(/podium\.setLoadout = /.test(src), 'на подиум можно надеть предмет');
  assert.ok(/setSlimeCore\(podium\.sl, loadout\.coreSkin/.test(src), 'скин ядра применяется к модели');
  assert.ok(/if \(!equipMode\) podium\.drag\.grab/.test(src), 'в снаряжении тело не тянут — только крутят');
  assert.ok(/if \(equipMode\) \{[\s\S]{0,400}onPart\(part\)/.test(src), 'тап сообщает деталь наружу');

  // инвентарь поднимает свой подиум и передаёт ему надетые предметы и скины
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const inv = readFileSync(new URL('../src/inventory.js', import.meta.url), 'utf8');
  assert.ok(/getElementById\('invCanvas'\)/.test(main), 'сцена инвентаря подключена');
  assert.ok(/setLoadout\(/.test(main) && /currentLoadout\(\)/.test(main), 'на подиум уходит текущая нагрузка');
  assert.ok(/state\.character/.test(main) && /setLook\(invPodium|setLook\(p\./.test(main),
    'слизень в инвентаре — тот же облик, что в игре');
  assert.match(inv, /coreSkin/, 'скин ядра учитывается в нагрузке инвентаря');
});

// 22. Материал в цене — ссылка: ведёт в биом своего тира, где его реально роняют
check('материал из цены ведёт в биом тира и к монстру-источнику', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  const inv = readFileSync(new URL('../src/inventory.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  const biomesPane = html.slice(html.indexOf('id="sheetBiomes"'), html.indexOf('id="sheetDiary"'));
  assert.ok(/id="matFocus"/.test(biomesPane) && /id="matFocusBody"/.test(biomesPane),
    'на странице биомов есть подсказка «где добыть»');
  assert.ok(/id="matFocusBack"/.test(biomesPane), 'из подсказки можно вернуться к снаряжению');
  assert.ok(/data-mat=/.test(inv), 'материал в цене — кнопка-ссылка (в карточке инвентаря)');
  assert.ok(/onMaterial/.test(inv), 'переход к материалу уходит наружу');
  assert.ok(/function openMaterial/.test(ui), 'есть переход к материалу');
  assert.ok(/setTab\('biomes', true\)/.test(ui), 'биомы открываются принудительно, лист не закрывается');
  assert.ok(/tierBiome\(/.test(ui) && /parseMatKey\(/.test(ui), 'биом берётся из тира ключа материала');
  assert.ok(/data-farm/.test(ui), 'в подсказке есть кнопка «ловить»');
  assert.ok(/dropMonsters\(/.test(ui), 'монстр-источник ищется по material вида');
  assert.ok(/openMaterial/.test(ui.slice(ui.lastIndexOf('return {'))), 'переход доступен снаружи');
  assert.ok(/\.sc-mat\.link/.test(css) && /\.mat-focus/.test(css) && /\.mob-chip\.drops/.test(css)
    && /\.biome-card\.focus/.test(css), 'стили ссылки, подсказки и подсветки');

  // Данные: у каждого материала каждого тира есть вид-источник в биоме этого тира,
  // а каждый материал из любой цены ведёт именно в свой тир и своего монстра.
  for (let tier = 1; tier <= BIOME_IDS.length; tier += 1) {
    const biome = BIOME_IDS[tier - 1];
    for (const mat of tierMaterials(tier)) {
      const droppers = BIOMES[biome].monsters.filter((k) => MONSTERS[k] && MONSTERS[k].mat === mat);
      assert.ok(droppers.length > 0, `тир ${tier}: ${mat} кто-то роняет в «${BIOMES[biome].title}»`);
      for (const k of droppers) assert.ok(MONSTERS[k].title, `${k}: у монстра есть имя для кнопки`);
    }
  }
  for (const slot of SLOTS) {
    for (let level = 0; level < SLOT_MAX; level += 1) {
      const cost = slotCost(slot, level);
      for (const m of cost.mats) {
        const { id, tier } = parseMatKey(m.key);
        assert.equal(tier, cost.tier, `${slot.id}/${level}: ${m.key} — тир из ключа`);
        assert.equal(tierBiome(tier), cost.biome, `${slot.id}/${level}: ${m.key} ведёт в свой биом`);
        assert.ok(BIOMES[cost.biome].monsters.some((k) => MONSTERS[k].mat === id),
          `${slot.id}/${level}: ${m.key} есть с кого взять`);
      }
    }
  }
  // ключи материалов в цене — ровно те, что умеет разобрать parseMatKey
  for (const slot of SLOTS) {
    for (const m of slotCost(slot, 7).mats) assert.equal(matKey(m.id, m.tier), m.key, 'ключ «id#тир» собирается обратно');
  }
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
// 19. Экран инвентаря: десять ячеек двумя колонками, пауза вращения и аффиксы в карточке
check('инвентарь: десять ячеек по краям, пауза вращения, аффиксы в карточке', () => {
  const src = readFileSync(new URL('../src/inventory.js', import.meta.url), 'utf8');
  assert.match(src, /const LEFT = \['cap', 'eyes', 'core', 'hand', 'skirt'\]/, 'слева части тела');
  assert.match(src, /const RIGHT = RELIC_SLOTS/, 'справа реликвии');
  assert.match(src, /const ARC_LEFT = \[/, 'ячейки стоят дугой-скобкой');
  assert.match(src, /ARC_RIGHT = ARC_LEFT\.map/, 'правая дуга — зеркало левой');
  const arcBlock = src.slice(src.indexOf('const ARC_LEFT'), src.indexOf('const ARC_RIGHT'));
  const arc = [...arcBlock.matchAll(/\{ x: (\d+), y: (\d+) \}/g)].map((m) => [Number(m[1]), Number(m[2])]);
  assert.equal(arc.length, 5, 'пять точек на дугу');
  for (const [x, y] of arc) {
    assert.ok(x <= 30, `ячейка прижата к краю, а не к центру: x=${x}`);
    assert.ok(y >= 10 && y <= 90, `ячейка не вылезает за сцену: y=${y}`);
  }
  assert.match(src, /invSpin/, 'есть кнопка паузы вращения');
  assert.match(src, /setSpin/, 'пауза управляет вращением подиума');
  assert.match(src, /data-open-inventory/, 'инвентарь открывается кнопкой');
  assert.match(src, /affixLines/, 'в карточке показываются аффиксы');
  assert.match(src, /matTitle/, 'материалы в цене подписаны по-русски');
});

// 23. Сумка: снятое уходит в сумку, ячейка на слизне остаётся пустой
check('сумка: снятый предмет лежит в сумке, а ячейка на слизне пустая', () => {
  assert.equal(BAG_COLS, 5, 'пять ячеек в ряду');
  assert.equal(BAG_ROWS, 5, 'пять рядов');
  assert.equal(BAG_PAGE, 25, 'двадцать пять мест на страницу');

  // ничего не выковано — сумка пуста
  const st = newState();
  st.level = 25;
  assert.equal(bagItems(st).length, 0, 'пустая сумка');

  // выковали шапку — предмет на слизне, в сумке пусто
  st.slots.cap = 1;
  grantItem(st, 'cap', { seed: 301 });
  st.equipped.cap = 'cap';
  assert.equal(bagItems(st).length, 0, 'надетый предмет в сумке не лежит');
  assert.equal(isEquipped(st, 'cap'), true, 'надет');

  // снимаем: бонусы аффиксов уходят, предмет ложится в сумку, ячейка пустая
  const before = affixStats(st);
  assert.equal(equipItem(st, 'cap', null), true, 'снять');
  assert.equal(isEquipped(st, 'cap'), false, 'снято');
  assert.equal(equippedItem(st, 'cap'), null, 'на слизне предмета нет');
  assert.equal(st.slots.cap, 1, 'уровень ячейки остался — его платили отдельно');
  const bag = bagItems(st);
  assert.equal(bag.length, 1, 'предмет ушёл в сумку');
  assert.equal(bag[0].slotId, 'cap');
  assert.equal(bag[0].item.id, 'cap');
  const after = affixStats(st);
  assert.ok(after.dmg <= before.dmg && after.hpMax <= before.hpMax && after.armor <= before.armor,
    'аффиксы снятого предмета не считаются');

  // снова надели — из сумки пропал
  assert.equal(equipItem(st, 'cap', 'cap'), true, 'надеть обратно');
  assert.equal(bagItems(st).length, 0, 'взял из сумки — там пусто');

  // реликвия: снял — осколка на слизне тоже нет
  st.slots.amulet = 1;
  grantItem(st, 'amulet', { seed: 302 });
  st.equipped.amulet = 'amulet';
  assert.ok(activeRelicIds(st).includes('amulet'), 'надетая реликвия видна');
  equipItem(st, 'amulet', null);
  assert.ok(!activeRelicIds(st).includes('amulet'), 'снятая реликвия исчезает со слизня');
  assert.equal(bagItems(st).length, 1, 'и лежит в сумке');

  // сетка 5 × 5: на страницу кладётся ровно 25 мест, страница не уезжает за край
  const view = bagPageItems(st, 99);
  assert.equal(view.pages, 1, 'предметов меньше страницы — одна страница');
  assert.equal(view.page, 0, 'номер страницы зажимается');
  assert.ok(view.items.length <= BAG_PAGE, 'на странице не больше 25 предметов');
  assert.equal(bagPageItems(st, -3).page, 0, 'отрицательная страница — это первая');

  // когда вещей больше двадцати пяти, появляется вторая страница
  const full = newState();
  full.level = 30;
  for (const slot of SLOTS) full.slots[slot.id] = 1;
  for (const [n, { item }] of allItems().entries()) grantItem(full, item.id, { seed: 400 + n });
  const paged = bagPageItems(full, 0);
  assert.equal(paged.total, allItems().length, 'все вещи в сумке');
  assert.ok(paged.total > BAG_PAGE, 'вещей больше, чем мест на странице');
  const pages = Math.ceil(allItems().length / BAG_PAGE);
  assert.equal(paged.pages, pages, `страниц ${pages}`);
  assert.equal(paged.items.length, BAG_PAGE, 'первая страница полная');
  assert.equal(bagPageItems(full, 1).items.length, allItems().length - BAG_PAGE, 'остаток — на второй');
  assert.equal(bagPageItems(full, 1).page, 1, 'вторая страница открывается');
  assert.equal(bagPageItems(full, 99).page, pages - 1, 'дальше последней не уехать');
});

// 24. «Снято» переживает перезагрузку: сейв не надевает предмет обратно
check('снятое не надевается само при загрузке сейва', () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const base = newState();
  base.level = 25;
  base.slots.cap = 3;
  base.slots.core = 2;
  base.equipped.cap = '';        // игрок снял шапку сам
  base.equipped.core = 'core';
  store.set(SAVE_KEY, JSON.stringify(base));
  const loaded = loadState();
  assert.equal(loaded.equipped.cap, '', 'снятая шапка остаётся снятой');
  assert.equal(equippedItem(loaded, 'core').id, 'core', 'а надетое ядро остаётся надетым');
  assert.equal(bagItems(loaded).length, 1, 'снятая шапка ждёт в сумке');
  assert.equal(bagItems(loaded)[0].slotId, 'cap');
  delete globalThis.localStorage;
});

// 25. Разметка сумки и вид пустой ячейки
check('разметка сумки: кнопка-ячейка, сетка 5 × 5, листалка, пустая ячейка', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const inv = readFileSync(new URL('../src/inventory.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  const bag = html.slice(html.indexOf('id="bagPanel"'), html.indexOf('class="inv-frame"'));
  assert.ok(/id="invBag"/.test(html), 'маленькая ячейка-сумка слева');
  assert.ok(/bag_icon\.png/.test(html), 'иконка сумки из кита');
  assert.ok(/id="bagGrid"/.test(bag), 'сетка сумки');
  assert.ok(/id="bagPrev"/.test(bag) && /id="bagNext"/.test(bag), 'листалка страниц');
  assert.ok(/id="bagPages"/.test(bag) && /id="bagAction"/.test(bag) && /id="bagClose"/.test(bag),
    'счётчик страниц, «надеть» и закрытие');
  assert.ok(/id="bagCard"/.test(bag), 'карточка предмета внутри сумки');

  assert.ok(/bagPageItems/.test(inv) && /bagItems/.test(inv), 'сумка берёт данные из модели');
  assert.ok(/data-bag-slot/.test(inv), 'ячейка сумки знает свой слот');
  assert.ok(/const art = equipped \? itemArtOf\(item\) : ''/.test(inv),
    'в ячейке на слизне картинка только у надетого предмета');
  assert.ok(/wornItem/.test(inv) && /itemSetTitle/.test(inv), 'ячейка показывает предмет своего скина');
  assert.ok(/'empty'/.test(inv), 'снятая ячейка помечается пустой');

  assert.ok(/\.bag-grid \{[^}]*grid-template-columns: repeat\(5, 1fr\)/.test(css), 'пять ячеек в ряду');
  // ряды задаёт ширина колонки (ячейка квадратная), а не растяжение по высоте
  assert.ok(/\.bag-cell \{[^}]*aspect-ratio: 1/.test(css), 'ячейка сумки квадратная');
  assert.ok(!/\.bag-grid \{[^}]*grid-template-rows/.test(css), 'ряды не растягиваются по высоте');
  assert.ok(/slot_empty\.png/.test(css), 'пустая ячейка — картинка кита');
  assert.ok(/slot_frame\.png/.test(css), 'занятая ячейка — рамка кита');
});

// 26. Наборы на предметах: скин — часть предмета, а не покупка
check('наборы на предметах: у ячейки по вещи на каждый нарисованный скин', () => {
  assert.deepEqual(SET_IDS, ['chocolate', 'neon', 'frost', 'honey'], 'нарисованы все четыре набора');
  assert.deepEqual(SKIN_IDS, SET_IDS, 'каждый набор в реестре участвует в игре');
  for (const id of SET_IDS) assert.equal(SKINS[id].drawn, true, `${id}: набор включён`);
  assert.equal(SET_PIECES, 10, 'в наборе десять вещей');
  for (const id of SKIN_IDS) {
    const tiers = setTiers(id);
    assert.equal(tiers.length, 4, `${id}: четыре ступени бонуса`);
    assert.deepEqual(tiers.map((t) => t.need), [3, 5, 8, 10], `${id}: пороги 3/5/8/10`);
    for (const t of tiers) assert.ok(t.text && t.mods, `${id}: у ступени есть текст и модификаторы`);
  }
  // предметы: по одному на набор в каждой из десяти ячеек
  assert.equal(allItems().length, SLOTS.length * SET_IDS.length, 'по предмету на набор в каждой ячейке');
  const caps = slotItems(SLOTS.find((s) => s.id === 'cap'));
  assert.deepEqual(caps.map((i) => i.id), ['cap', 'cap-neon', 'cap-frost', 'cap-honey'], 'у шапки четыре скина');
  assert.deepEqual(caps.map((i) => i.art),
    ['items/cap.png', 'items/cap-neon.png', 'items/cap-frost.png', 'items/cap-honey.png'],
    'картинка на каждый скин');
  assert.deepEqual(caps.map((i) => itemSet(i)), SET_IDS, 'набор записан в предмете');
  // у каждого набора — по предмету на каждую ячейку, и у всех есть картинка
  for (const setId of SET_IDS) {
    const items = allItems().filter(({ item }) => item.set === setId);
    assert.equal(items.length, SLOTS.length, `${setId}: по предмету на каждую ячейку`);
    const noArt = items.filter(({ item }) => !item.art).map(({ item }) => item.id);
    assert.deepEqual(noArt, [], `${setId}: у всех предметов есть арт`);
  }
  assert.equal(ART_PENDING.size, 0, 'очередь на рисование пуста');
  // у всех предметов, кроме ждущих арта, файл на месте — иначе игрок увидит битую картинку
  for (const { item } of allItems()) {
    if (ART_PENDING.has(item.id)) continue;
    assert.ok(existsSync(new URL(`../public/${item.art}`, import.meta.url)), `${item.id}: ${item.art} на месте`);
  }
  assert.deepEqual(caps.map((i) => itemSet(i)), SET_IDS, 'набор записан в предмете');
  // у реликвий тоже появились картинки — и базовые, и неоновые
  for (const id of RELIC_SLOTS) {
    const items = slotItems(SLOTS.find((x) => x.id === id));
    assert.equal(items.length, SET_IDS.length, `${id}: предмет на каждый набор`);
    for (const it of items) {
      if (ART_PENDING.has(it.id)) {
        assert.equal(it.art, '', `${it.id}: арт ещё не нарисован — вместо него значок`);
        continue;
      }
      assert.ok(it.art, `${id}: у предмета есть картинка`);
      assert.ok(existsSync(new URL(`../public/${it.art}`, import.meta.url)), `${id}: ${it.art} на месте`);
    }
  }
  // аффиксы у вариантов разные: предмет — это не только скин
  const a = itemRoll('cap', 'cap');
  const b = itemRoll('cap', 'cap-neon');
  assert.notEqual(a.roll.rarity.id + a.roll.count, b.roll.rarity.id + b.roll.count,
    'у неоновой шапки свой класс и свои аффиксы');
  // поиск предмета по id и обратно в ячейку
  assert.equal(itemById('ring-neon').set, 'neon');
  assert.equal(slotOfItem('ring-neon').id, 'ring');
  assert.equal(itemSetTitle(itemById('ring-neon')), SKINS.neon.title);
  assert.equal(itemById('нет-такого'), null);
});

check('коллекция: надеть можно только своё, добыча приходит с монстра', () => {
  const st = rich();
  assert.deepEqual(st.owned, [], 'новая игра начинается без вещей');
  assert.ok(!('skins' in st) && !('skin' in st), 'полей покупных скинов больше нет');

  assert.equal(buySlot(st, 'cap'), true, 'выковали шапку');
  assert.deepEqual(st.owned.map((e) => e.id), ['cap'], 'базовая шапка попала в коллекцию');
  assert.equal(equippedItem(st, 'cap').id, 'cap', 'и сразу надета');
  assert.equal(isOwned(st, 'cap-neon'), false, 'неоновой шапки ещё нет');
  assert.equal(equipItem(st, 'cap', 'cap-neon'), false, 'чужой скин надеть нельзя');
  assert.equal(equippedItem(st, 'cap').id, 'cap', 'надетое не слетело');

  assert.equal(buySlot(st, 'eyes'), true, 'выковали взгляд');
  // подбираем бросок, который попадает в вещь, которой ещё нет: у шапки надет только базовый скин
  const target = (() => {
    const pool = dropPool(st);
    const total = pool.reduce((sum, e) => sum + e.weight, 0);
    let acc = 0;
    for (const e of pool) {
      if (!isOwned(st, e.item.id)) return { rnd: (acc + e.weight / 2) / total, id: e.item.id };
      acc += e.weight;
    }
    return null;
  })();
  assert.ok(target, 'в пуле есть вещь, которой ещё нет');
  const drop = rollDrop(st, () => target.rnd);
  assert.equal(drop.item.id, target.id, 'бросок попал в нужную вещь');
  assert.equal(drop.fresh, true, 'новая вещь легла в коллекцию');
  assert.equal(drop.reason, 'new', 'и это не повтор');
  assert.equal(drop.gems, 0, 'за новую вещь самоцветов не дают');
  assert.ok(isOwned(st, drop.item.id), 'выпавшее сразу в коллекции');
  // вторая такая же вещь — это ДРУГОЙ экземпляр: свой uid, свой seed, свой бросок аффиксов
  const gemsBefore = st.gems || 0;
  const second = rollDrop(st, () => target.rnd);
  assert.equal(second.item.id, drop.item.id, 'тот же бросок — та же основа');
  assert.equal(second.fresh, true, 'но это новый экземпляр, он кладётся в сумку');
  assert.equal(second.gems, 0, 'самоцветов за него не дают');
  assert.notEqual(second.inst.uid, drop.inst.uid, 'uid у экземпляров разные');
  assert.equal(st.gems, gemsBefore, 'казна не изменилась');
  assert.equal(instancesOf(st, drop.item.id).length, 2, 'в коллекции две разные вещи этой основы');
  assert.equal(collectionInfo(st).owned, new Set(st.owned.map((e) => e.id)).size, '«собрано» считает основы, а не экземпляры');
  const bagSame = bagItems(st).filter((e) => e.item.id === drop.item.id);
  assert.equal(bagSame.length, 2, 'обе лежат в сумке');
  assert.notEqual(bagSame[0].inst.uid, bagSame[1].inst.uid, 'и различаются uid');
  const forged = allItems().filter(({ slot }) => st.slots[slot.id] >= 1).length;
  assert.equal(missingItems(st).length, forged - collectionInfo(st).owned, 'остаток — то, чего нет');
  // добыча только для выкованных ячеек: чужие слоты не подкидывают нерабочих вещей
  assert.ok(missingItems(st).every(({ slot }) => st.slots[slot.id] >= 1), 'только выкованные ячейки');
});

check('экземпляры: полосы по параметрам, целые границы, сотые в броске', () => {
  // полоса своя у КАЖДОГО параметра: шанс крита — мелкая единица с потолком 100%,
  // урон крита ничем не ограничен, поэтому его полоса в разы шире
  const stats = AFFIX_STATS;
  assert.equal(stats.length, 9, `девять параметров, а не ${stats.length}`);
  assert.ok(stats.includes('crit') && stats.includes('critDmg'), 'шанс и урон крита — разные параметры');
  assert.ok(stats.includes('dodge') && stats.includes('block'), 'уклонение и блок — отдельные параметры');
  assert.deepEqual(stats, Object.keys(AFFIX_BASE), 'AFFIX_BASE знает все параметры');

  // границы — целые числа, класс всегда шире нуля
  for (const stat of stats) {
    for (const rar of RARITY_ORDER) {
      const [lo, hi] = affixRange(stat, rar);
      assert.ok(Number.isInteger(lo) && Number.isInteger(hi), `${stat}/${rar}: границы целые (${lo}–${hi})`);
      if (rar === 'grey') assert.deepEqual([lo, hi], [0, 0], `серый: ${stat} без аффикса`);
      else assert.ok(hi > lo, `${stat}/${rar}: полоса ${lo}–${hi} не вырождена`);
    }
  }

  // классы стыкуются: следующий начинается там, где кончился предыдущий
  for (let i = 2; i < RARITY_ORDER.length; i += 1) {
    for (const stat of stats) {
      const [, prevMax] = affixRange(stat, RARITY_ORDER[i - 1]);
      const [nextMin, nextMax] = affixRange(stat, RARITY_ORDER[i]);
      assert.ok(Math.abs(nextMin - prevMax) < 1e-9,
        `${stat}/${RARITY_ORDER[i]}: начинается с ${prevMax}, а не с ${nextMin}`);
      assert.ok(nextMax > prevMax, `${stat}/${RARITY_ORDER[i]}: верхняя граница растёт`);
    }
  }

  // разные параметры — разные полосы: крит-шанс мельче урона, броня мельче здоровья
  assert.ok(affixRange('crit', 'green')[1] < affixRange('dmg', 'green')[0],
    `шанс крита ${affixRange('crit', 'green').join('–')}% мельче урона ${affixRange('dmg', 'green').join('–')}%`);
  assert.ok(affixRange('armor', 'green')[1] < affixRange('hpMax', 'green')[0], 'броня мельче здоровья');

  // урон крита: и абсолютные числа, и разброс внутри класса заметно больше, чем у шанса
  const width = (stat, rar) => { const [lo, hi] = affixRange(stat, rar); return hi - lo; };
  assert.ok(width('critDmg', 'red') > width('crit', 'red') * 5,
    `разброс урона крита ${width('critDmg', 'red')} против ${width('crit', 'red')} у шанса`);
  assert.ok(affixRange('critDmg', 'red')[1] > affixRange('dmg', 'red')[1] * 2,
    'урон крита растёт дальше урона: потолка у него нет');

  // один seed — одна и та же вещь: и класс, и проценты совпадают
  const a1 = itemAffixes('cap', 'cap', null, 4242);
  const a2 = itemAffixes('cap', 'cap', null, 4242);
  assert.equal(a1.rarity.id, a2.rarity.id, 'класс из seed детерминирован');
  assert.equal(a1.prefix && a1.prefix.value, a2.prefix && a2.prefix.value, 'и сила аффикса тоже');

  // разные seed — разные вещи: значения внутри полосы класса и до сотых процента
  const seen = new Set();
  for (let seed = 1; seed <= 200; seed += 1) {
    const roll = itemAffixes('cap', 'cap', null, seed);
    const used = new Set();
    for (const aff of [roll.prefix, roll.suffix, roll.curse]) {
      if (!aff) continue;
      const [min, max] = affixRange(aff.stat, roll.rarity.id);
      const share = aff === roll.curse ? 0.6 : 1;
      const abs = Math.abs(aff.value) * 100 / share;
      assert.ok(abs >= min * 0.99 && abs <= max * 1.01,
        `${roll.rarity.id}/${aff.stat}: ${abs.toFixed(2)}% внутри полосы ${min}–${max}`);
      // выпавшее значение — до сотых: 2.37, а не 2.3716…
      assert.ok(Math.abs(abs * 100 - Math.round(abs * 100)) < 1e-6,
        `${roll.rarity.id}/${aff.stat}: ${abs}% округлён до сотых`);
      assert.ok(!used.has(aff.stat), `${roll.rarity.id}: параметр «${aff.stat}» не повторяется на вещи`);
      used.add(aff.stat);
    }
    if (roll.rarity.id === 'grey') assert.equal(roll.count, 0, 'у серого аффиксов нет');
    else assert.ok(roll.count >= 1, `${roll.rarity.id}: хотя бы один аффикс`);
    seen.add(roll.rarity.id);
  }
  assert.ok(seen.size >= 3, `в 200 бросках встретились классы: ${[...seen].join(', ')}`);

  // коллекция хранит экземпляры: два одинаковых на вид предмета — разные вещи
  const st = rich();
  st.slots.cap = 6;
  const first = grantItem(st, 'cap', { seed: 111 });
  const second = grantItem(st, 'cap', { seed: 222 });
  assert.notEqual(first.uid, second.uid, 'uid разные');
  assert.equal(instancesOf(st, 'cap').length, 2, 'обе в коллекции');
  assert.equal(collectionInfo(st).owned, 1, 'но собран один предмет');
  assert.equal(collectionInfo(st).bag, 2, 'а в сумке две вещи');

  // надевается ровно тот экземпляр, который выбрали
  assert.equal(equipItem(st, 'cap', second.uid), true, 'надели второй');
  assert.equal(equippedInstance(st, 'cap').uid, second.uid, 'на слизне именно он');
  assert.equal(equippedRoll(st, 'cap').seed, 222, 'и аффиксы считаются по его seed');
  assert.deepEqual(bagItems(st).map((e) => e.inst.uid), [first.uid], 'первый остался в сумке');

  // разбор убирает именно выбранный экземпляр
  st.gems = 0;
  assert.ok(dismantleItem(st, first.uid) > 0, 'первый разобран');
  assert.equal(instancesOf(st, 'cap').length, 1, 'в коллекции остался только надетый');
  assert.equal(equippedInstance(st, 'cap').uid, second.uid, 'надетое не тронуто');
});

check('сравнение с надетым: цвет по выгоде, а не по знаку аффикса', () => {
  const roll = (prefix, suffix, curse) => ({
    rarity: { id: 'green' }, prefix, suffix, curse, power: 1, count: 3,
  });
  const aff = (stat, value) => ({ stat, value, title: stat });

  // у надетой вещи минус к скорости сильнее, чем у новой: новая выгоднее по всем трём
  const worn = roll(aff('dmg', 0.05), aff('hpMax', 0.06), aff('speed', -0.05));
  const fresh = roll(aff('dmg', 0.058), aff('hpMax', 0.066), aff('speed', -0.02));
  const lines = affixLines(fresh, worn);
  assert.equal(lines.length, 3, 'три параметра — три строки');
  assert.ok(lines.every((l) => l.cmp.sign === 'good'),
    `все три строки зелёные: ${lines.map((l) => `${l.key}:${l.cmp.sign}`).join(', ')}`);
  // даже строка с минусом остаётся зелёной — минус стал слабее
  assert.ok(lines[2].text.includes('\u2212') && lines[2].cmp.sign === 'good', 'минус слабее — всё равно плюс');
  // числа сравнения считаются от силы параметра, а не от разницы процентов на глаз
  const modsNew = affixMods(fresh);
  const modsOld = affixMods(worn);
  assert.ok(Math.abs(statDelta('speed', modsNew, modsOld).delta - (0.98 / 0.95 - 1)) < 1e-9,
    'множители сравниваются относительно');

  // а теперь новая вещь хуже: минус к здоровью и слабее урон
  const weak = roll(aff('dmg', 0.04), aff('hpMax', 0.05), aff('speed', -0.08));
  const bad = affixLines(weak, worn);
  assert.ok(bad.every((l) => l.cmp.sign === 'bad'), `все строки красные: ${bad.map((l) => l.cmp.sign).join(', ')}`);

  // параметр пропал у новой вещи — это потеря, и она видна отдельной строкой
  const withoutArmor = roll(aff('dmg', 0.06), null, null);
  const withArmor = roll(aff('dmg', 0.05), aff('armor', 0.02), null);
  const lostLines = affixLines(withoutArmor, withArmor);
  const lost = lostLines.find((l) => l.key === 'armor');
  assert.ok(lost && lost.lost && lost.cmp.sign === 'bad', 'потерянная броня показана красным');
  assert.ok(Math.abs(lost.cmp.delta + 0.02) < 1e-9, 'потеря считается в процентных пунктах');

  // без надетой вещи сравнивать не с чем — строки остаются по знаку аффикса
  assert.ok(affixLines(withoutArmor).every((l) => l.cmp === undefined), 'без надетого сравнения нет');
});

check('разбор и продажа: цена по тиру ячейки, надетое не трогаем', () => {
  // тир задан уровнем ячейки: 0–4 → 1, 5–9 → 2, 10–14 → 3, 15–19 → 4
  const st = rich();
  st.slots.cap = 0;
  assert.equal(itemTier(st, 'cap'), 1, 'нулевой уровень — первый тир');
  st.slots.cap = 5;
  assert.equal(itemTier(st, 'cap'), 2, 'пятый уровень — второй тир');
  st.slots.cap = 10;
  assert.equal(itemTier(st, 'cap'), 3, 'десятый уровень — третий тир');
  st.slots.cap = 15;
  assert.equal(itemTier(st, 'cap'), 4, 'пятнадцатый уровень — четвёртый тир');
  st.slots.cap = 19;
  assert.equal(itemTier(st, 'cap'), 4, 'выше четвёртого тира не растёт');

  // цена не зависит от класса редкости: только от тира
  assert.deepEqual(DISMANTLE_GEMS, { 1: 2, 2: 2, 3: 3, 4: 3 }, 'таблица разбора по тирам');
  assert.equal(SELL_GEMS, 1, 'продажа — один самоцвет');
  for (const [level, gems] of [[0, 2], [5, 2], [10, 3], [15, 3]]) {
    st.slots.cap = level;
    st.owned = ['cap', 'cap-neon'];
    st.equipped = { cap: 'cap' };
    assert.equal(dismantleGems(st, 'cap-neon'), gems, `тир уровня ${level} — ${gems} ◆`);
    assert.equal(dismantleGems(st, 'cap'), gems, 'и у надетого та же цена');
  }

  // разбор: вещь уходит из коллекции, самоцветы приходят
  const a = rich();
  a.slots.cap = 5;
  a.gems = 0;
  a.owned = ['cap', 'cap-neon'];
  a.equipped = { cap: 'cap' };
  assert.equal(dismantleItem(a, 'cap'), false, 'надетое не разбирается');
  assert.deepEqual(a.owned, ['cap', 'cap-neon'], 'коллекция не тронута');
  assert.equal(dismantleItem(a, 'cap-neon'), 2, 'второй тир даёт два самоцвета');
  assert.deepEqual(a.owned, ['cap'], 'вещь ушла из коллекции');
  assert.equal(a.gems, 2, 'самоцветы в казне');
  assert.equal(dismantleItem(a, 'cap-neon'), false, 'второй раз ту же вещь не разобрать');
  assert.equal(dismantleItem(a, 'нет-такого'), false, 'неизвестный предмет не разобрать');

  // продажа: всегда один самоцвет
  const b = rich();
  b.slots.cap = 10;
  b.gems = 5;
  b.owned = ['cap', 'cap-honey'];
  b.equipped = {};
  assert.equal(sellItem(b, 'cap-honey'), 1, 'продажа даёт один самоцвет');
  assert.equal(b.gems, 6, 'и он в казне');
  assert.deepEqual(b.owned, ['cap'], 'вещь ушла');
  assert.equal(sellItem(b, 'cap-honey'), false, 'проданное не продать дважды');
});

check('добыча: вес падает от серого к красному, сверх сотни — только выкуп', () => {
  // шанс задаётся классом: серое — часто, красное — почти никогда
  const order = ['grey', 'green', 'yellow', 'blue', 'pink', 'red'];
  assert.deepEqual(Object.keys(DROP_WEIGHTS), order, 'классы идут от серого к красному');
  for (let i = 1; i < order.length; i += 1) {
    assert.ok(DROP_WEIGHTS[order[i]] < DROP_WEIGHTS[order[i - 1]], `${order[i]} реже, чем ${order[i - 1]}`);
  }

  // без выкованных ячеек ронять нечего
  const st = rich();
  assert.deepEqual(dropPool(st), [], 'пустые ячейки не дают добычи');
  assert.equal(rollDrop(st, () => 0), null, 'и броска нет');
  st.slots.cap = 1;
  const capPool = dropPool(st);
  assert.equal(capPool.length, 4, 'у шапки четыре вещи — по одной на набор');
  assert.ok(capPool.every((e) => e.slotId === 'cap'), 'только выкованная ячейка');
  // красный класс есть только у руки — её и добавляем, чтобы поймать вес самого редкого
  assert.equal(rollDrop(st, () => 0.99).slotId, 'cap', 'невыкованная рука в пул не попала');
  st.slots.hand = 1;
  const pool = dropPool(st);
  assert.equal(pool.length, 8, 'две выкованные ячейки — восемь вещей');
  const totalWeight = pool.reduce((sum, e) => sum + e.weight, 0);
  const redShare = pool.filter((e) => e.rarity.id === 'red').reduce((sum, e) => sum + e.weight, 0) / totalWeight;
  assert.ok(redShare > 0 && redShare < 0.01, `красное почти не падает: ${(redShare * 100).toFixed(3)}%`);

  // бросок детерминирован: 0 — первый в пуле, почти 1 — последний
  const first = rollDrop(st, () => 0);
  assert.equal(first.item.id, pool[0].item.id, 'нулевой бросок берёт первую вещь');
  const last = rollDrop(st, () => 0.999999);
  assert.equal(last.item.id, pool[pool.length - 1].item.id, 'бросок у единицы — последнюю');

  // потолок считается по СУМКЕ: надетое лежит на слизне и место в инвентаре не занимает
  const bagged = rich();
  bagged.slots.cap = 1;
  bagged.slots.hand = 1;
  const forgable = allItems().filter(({ slot }) => bagged.slots[slot.id] >= 1).map(({ item }) => item.id);
  bagged.owned = forgable.slice();                      // всё, что можно выковать, уже есть
  bagged.equipped = { cap: 'cap', hand: 'hand' };       // десять надетых — крайний случай
  const info = collectionInfo(bagged);
  assert.equal(info.owned, forgable.length, 'собрано всё выкованное');
  assert.equal(info.bag, forgable.length - 2, 'в сумке только не надетое');
  assert.equal(info.free, COLLECTION_LIMIT - info.bag, 'свободно = лимит минус сумка');
  assert.ok(info.free > COLLECTION_LIMIT - forgable.length, 'надетое не съедает места');
  assert.equal(info.full, false, 'сумка не полна');

  // сумка действительно может заполниться: экземпляры одной основы занимают место
  const capped = rich();
  capped.slots.cap = 1;
  for (let i = 0; i < COLLECTION_LIMIT; i += 1) grantItem(capped, 'cap', { seed: i + 1 });
  assert.equal(collectionInfo(capped).bag, COLLECTION_LIMIT, 'сто экземпляров в сумке');
  assert.equal(collectionInfo(capped).full, true, 'сумка полна');
  assert.equal(collectionInfo(capped).owned, 1, 'но собран всего один предмет');
  const before = capped.gems;
  const sale = rollDrop(capped, () => 0);
  assert.equal(sale.fresh, false, 'сверх потолка вещи не приходят');
  assert.equal(sale.reason, 'full', 'причина — полная сумка');
  assert.ok(sale.gems >= 2, 'вместо вещи платят самоцветы по тиру');
  assert.equal(collectionInfo(capped).bag, COLLECTION_LIMIT, 'сумка не выросла');
  assert.equal(capped.gems, before + sale.gems, 'самоцветы в казне');
});

check('бонус набора растёт от трёх до десяти частей', () => {
  const st = newState();
  st.level = 30;
  const forge = () => {
    for (const slot of SLOTS) {
      st.slots[slot.id] = 1;
      const neon = slotItems(slot).find((it) => it.set === 'neon');
      grantItem(st, neon.id);
    }
  };
  forge();
  assert.equal(setPieces(st).neon || 0, 0, 'пока ничего не надето — частей нет');
  const empty = derive(st);

  // три части — первая ступень
  const wear = (n) => {
    for (const [i, slot] of SLOTS.entries()) {
      const items = slotItems(slot);
      const pick = i < n ? items.find((it) => it.set === 'neon') : items[0];
      st.equipped[slot.id] = pick.id;
    }
  };
  wear(3);
  const three = setProgress(st, 'neon');
  assert.equal(three.count, 3, 'три части');
  assert.equal(three.reached.length, 1, 'сработала первая ступень');
  assert.equal(three.next.need, 5, 'следующая — пять частей');
  assert.equal(setStats(st).crit, 0.05, 'три неоновых предмета дают +5% крита');

  wear(5);
  assert.equal(setProgress(st, 'neon').reached.length, 2, 'пять частей — две ступени');
  assert.ok(setStats(st).speed > 1, 'и прибавка к скорости');

  wear(10);
  const full = setProgress(st, 'neon');
  assert.equal(full.count, 10, 'весь набор');
  assert.equal(full.reached.length, 4, 'все четыре ступени');
  assert.equal(full.next, null, 'дальше ступеней нет');
  const dressed = derive(st);
  assert.ok(dressed.crit > empty.crit, 'полный набор добавляет крит');
  assert.ok(dressed.dmg > empty.dmg, 'и урон');
  // набор определяет палитру слизня
  assert.equal(dominantSet(st), 'neon', 'неон — главный набор');
  wear(1);
  assert.equal(dominantSet(st), 'chocolate', 'один неоновый предмет не перекрашивает слизня');

  // строки для карточки: что работает и что дальше
  wear(4);
  const lines = setLines(st, 'neon');
  assert.equal(lines.count, 4);
  assert.equal(lines.lines.filter((l) => l.on).length, 1, 'одна ступень уже работает');
  assert.equal(lines.lines.filter((l) => !l.on)[0].need, 5, 'и видно следующую');
  assert.equal(DEFAULT_SKIN, 'chocolate');
});

check('добыча и коллекция переживают сохранение', () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const base = newState();
  base.level = 25;
  base.slots.cap = 2;
  base.equipped.cap = 'cap-neon';
  base.owned = ['cap', 'cap-neon'];
  store.set(SAVE_KEY, JSON.stringify(base));
  const loaded = loadState();
  assert.deepEqual(loaded.owned.map((e) => e.id), ['cap', 'cap-neon'], 'коллекция сохранилась');
  assert.equal(equippedItem(loaded, 'cap').id, 'cap-neon', 'надетый скин сохранился');
  // старый сейв без owned: выкованные ячейки получают базовую вещь
  const old = JSON.parse(JSON.stringify(base));
  delete old.owned;
  store.set(SAVE_KEY, JSON.stringify(old));
  const back = loadState();
  assert.deepEqual(back.owned.map((e) => e.id), ['cap', 'cap-neon'], 'сейв без коллекции восстанавливает вещи');
  // мусор в коллекции отбрасывается
  const junk = JSON.parse(JSON.stringify(base));
  junk.owned = ['cap', '__proto__', 'нет-такого', 'cap-neon'];
  store.set(SAVE_KEY, JSON.stringify(junk));
  assert.deepEqual(loadState().owned.map((e) => e.id), ['cap', 'cap-neon'], 'неизвестные id выкинуты');
  delete globalThis.localStorage;
});

check('покупка скинов убрана отовсюду', () => {
  const state = readFileSync(new URL('../src/state.js', import.meta.url), 'utf8');
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const skins = readFileSync(new URL('../src/skins.js', import.meta.url), 'utf8');
  for (const [name, src] of [['state.js', state], ['ui.js', ui], ['main.js', main]]) {
    assert.ok(!/buySkin|skinOwned|setSkin|renderSkins/.test(src), `${name}: покупки скинов нет`);
  }
  assert.ok(!/skinPrice/.test(skins), 'скины больше не стоят самоцветов');
  assert.ok(!/id="invSkins"/.test(html), 'полосы покупки скинов в разметке нет');
  assert.ok(!/inv-sets/.test(html), 'вместо неё — прогресс набора в карточке предмета');
  for (const id of SKIN_IDS) assert.ok(new RegExp(`skin-sw-${id}`).test(readFileSync(new URL('../src/style.css', import.meta.url), 'utf8')), `${id}: цвет набора в стилях`);
});

for (const name of ok) console.log(`ok: ${name}`);
console.log(`OK: снаряжение — ${ok.length} проверок пройдено`);
