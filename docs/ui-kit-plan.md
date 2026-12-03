# План UI-кита: элементы и партии

Файл собран скриптом `node scripts/kit_status.mjs --write` из `docs/ui-kit/kit.json`.
Руками не править: меняем `kit.json`, потом пересобираем.

**По новому стандарту (v2): нарисовано 71 из 135**, осталось 64 — это 7 партий по 10.

Старый кит (v1, нарисован до реестра): 28 элементов. Они стоят на экранах, но в очереди на замену: новые элементы рисуем только по стандарту и по старым PNG не сверяем.

Стандарт генерации и пайплайн — `docs/ui-kit/README.md`.

## Партия 1 — готова (10/10)

| элемент | название | группа | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|
| `window_parchment` | Окно-пергамент | окна | vertical parchment window, thick gilded baroque frame with acanthus corner flourishes and small rivets, hollow centre showing flat magenta | 11% 22% | листы профиля, настроек, дневника | v2 · в запасе |
| `window_dark` | Тёмное окно | окна | dark leather window with a thin antique-gold rim and round rivets at the corners, hollow centre | 10% 10% | тултипы, HUD-плашки, мелкие окна | v2 · в запасе |
| `frame_thin` | Тонкая рамка | окна | thin crisp antique-gold rectangular border with a hairline highlight, hollow centre, minimal ornament | 8% 8% | мини-окна, карточки, чипы | v2 · подключён |
| `tooltip_frame` | Рамка подсказки | окна | small horizontal tooltip plaque, dark leather with gold rim and a short pointed tail at the bottom | 26% 8% | подсказки при наведении | v2 · в запасе |
| `header_band` | Шапка окна | окна | wide horizontal header band of dark walnut wood with gilded trim, rivets and a small central medallion | 20% 6% | заголовки окон | v2 · в запасе |
| `footer_band` | Подвал окна | окна | wide horizontal footer band of dark wood with gold trim and scroll ends | 20% 8% | низ окон, панель действий | v2 · в запасе |
| `tex_parchment` | Текстура пергамента | текстуры | seamless warm parchment paper texture with subtle fibres and age spots, no border, fills the whole image | — | фоны листов (tile) | v2 · подключён |
| `tex_leather` | Текстура кожи | текстуры | seamless dark brown leather texture with fine grain, no border | — | тёмные панели (tile) | v2 · подключён |
| `btn_primary_lg` | Большая кнопка | кнопки | wide ornate gold button plate with beveled frame and rivets, hollow centre for a label | 24% 10% | главные действия | v2 · подключён |
| `btn_secondary` | Стальная кнопка | кнопки | wide steel-and-gold button plate with beveled edges, hollow centre for a label | 24% 10% | второстепенные действия | v2 · подключён |

## Партия 2 — готова (10/10)

| элемент | название | группа | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|
| `btn_ghost` | Контурная кнопка | кнопки | thin gold outline button, completely transparent inside, crisp bevel | 16% 6% | третичные действия | v2 · подключён |
| `btn_small` | Малая кнопка | кнопки | compact gold button plate with beveled rim, hollow centre | 30% 12% | маленькие действия в карточках | v2 · подключён |
| `btn_icon_round` | Круглая кнопка | кнопки | round gold-rimmed icon button with a beveled ring, hollow centre | — | кнопки-иконки в шапке | v2 · в запасе |
| `btn_icon_square` | Квадратная кнопка | кнопки | square gold-rimmed icon button with rivets, hollow centre | 12% 12% | кнопки-иконки в карточках | v2 · в запасе |
| `tab_top` | Вкладка | вкладки | tab tongue shape with rounded top corners and a gilded rim, dark leather inside, transparent below | 18% 14% | вкладки листов | v2 · подключён |
| `tab_top_active` | Активная вкладка | вкладки | tab tongue shape lit with warm gold, gilded rim, brighter leather inside | 18% 14% | выбранная вкладка | v2 · подключён |
| `tab_new_dot` | Точка «новое» | вкладки | small round red-orange notification dot with a gold rim | — | метка «новое» | v2 · подключён |
| `slot_empty` | Пустая ячейка | ячейки | empty inventory slot: dark recessed square with a gilded beveled rim and four rivets, hollow centre | 10% 10% | пустые ячейки инвентаря | v2 · подключён |
| `slot_locked` | Закрытая ячейка | ячейки | inventory slot with a chain and a small padlock across it, gilded rim, dark centre | 10% 10% | закрытые ячейки | v2 · подключён |
| `slot_selected` | Выбранная ячейка | ячейки | inventory slot frame with a strong golden glow and a thin bright inner line | 10% 10% | выбранная ячейка | v2 · подключён |

## Партия 3 — готова (10/10)

| элемент | название | группа | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|
| `bar_frame_small` | Малая оправа полоски | полоски | long thin status bar frame with gilded rim and pointed ends, hollow centre | 22% 8% | полоски в карточках | v2 · подключён |
| `bar_boss` | Полоска босса | полоски | wide heavy boss bar frame with dark iron rim and small spikes, hollow centre | 20% 6% | полоска здоровья босса | v2 · в запасе |
| `icon_gem` | Самоцвет | валюта | cut blue gem with bright facets, gilded bezel, isolated icon | — | валюта-самоцветы | v2 · подключён |
| `icon_crystal` | Кристалл | валюта | violet crystal shard with glowing edges | — | материалы высоких тиров | v2 · в запасе |
| `icon_essence` | Эссенция | валюта | small glass vial with glowing green essence and a gold stopper | — | материалы | v2 · в запасе |
| `icon_key` | Ключ | валюта | ornate golden key with a rune on the bow | — | ключи от сундуков | v2 · в запасе |
| `icon_chest` | Сундук | валюта | wooden treasure chest with gilded bands and a lock | — | награды | v2 · в запасе |
| `icon_hourglass` | Песочные часы | валюта | golden hourglass with glowing sand | — | таймеры, энергия | v2 · в запасе |
| `icon_bolt` | Молния | валюта | golden lightning bolt in a round frame | — | энергия, рывок | v2 · в запасе |
| `icon_stats` | Статистика | иконки | golden chart bars with an arrow | — | профиль | v2 · в запасе |

## Партия 4 — готова (10/10)

| элемент | название | группа | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|
| `icon_help` | Справка | иконки | golden question mark in a round frame | — | помощь | v2 · в запасе |
| `badge_new` | Значок «новое» | значки | small glowing banner badge with no text, for a 'new' marker | — | метки «новое» | v2 · в запасе |
| `badge_count` | Счётчик | значки | small dark plaque with a gold rim, empty centre for a number | — | количество предметов | v2 · в запасе |
| `badge_lock` | Замок-значок | значки | small golden padlock badge on a dark plaque | — | закрыто | v2 · в запасе |
| `badge_check` | Галочка | значки | bold golden check mark, beveled | — | готово | v2 · в запасе |
| `badge_plus` | Плюс-значок | значки | small golden plus badge in a round frame | — | улучшение доступно | v2 · подключён |
| `badge_up` | Стрелка вверх | значки | golden up arrow with a bevel, for stat increase | — | рост характеристики | v2 · в запасе |
| `badge_down` | Стрелка вниз | значки | dull bronze down arrow with a bevel | — | падение характеристики | v2 · в запасе |
| `divider_v` | Вертикальный разделитель | орнамент | thin vertical golden divider with scroll ends, transparent middle | — | разделение колонок | v2 · подключён |
| `hud_plate_profile` | Плашка профиля | HUD | wide HUD plate with a portrait socket on the left, gilded rim | 16% 12% | профиль в шапке | v2 · в запасе |

## Партия 5 — готова (10/10)

| элемент | название | группа | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|
| `hud_plate_currency` | Плашка валюты | HUD | small HUD plate with a round coin socket on the left | 28% 20% | золото, самоцветы | v2 · в запасе |
| `dash_ring` | Кольцо рывка | HUD | thick golden ring with a glowing inner edge, hollow centre | — | кнопка рывка | v2 · подключён |
| `toast_frame` | Рамка тоста | сообщения | wide notification plaque with gold rim and a small icon socket on the left | 20% 8% | всплывающие сообщения | v2 · подключён |
| `toast_ok` | Тост: успех | сообщения | small green-gold check medallion | — | успешные действия | v2 · в запасе |
| `toast_warn` | Тост: предупреждение | сообщения | small amber warning medallion with an exclamation | — | предупреждения | v2 · в запасе |
| `checkbox_on` | Флажок включён | управление | checked wooden checkbox with a golden check | — | настройки | v2 · в запасе |
| `checkbox_off` | Флажок выключен | управление | empty wooden checkbox with a gold rim | — | настройки | v2 · в запасе |
| `arrow_left` | Стрелка влево | навигация | bold golden arrow pointing left with a dark outline | — | листание вариантов | v1 · подключён |
| `arrow_right` | Стрелка вправо | навигация | bold golden arrow pointing right with a dark outline | — | листание вариантов | v1 · подключён |
| `bar_cap` | Торец полоски | полоски | small decorative gold end cap for a status bar | — | торцы полосок | v1 · в запасе |

## Партия 6 — готова (10/10)

| элемент | название | группа | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|
| `bar_frame` | Оправа полоски | полоски | long hollow status bar frame with gilded rim, rivets and pointed end caps | 22% 8% | полоски HP/XP | v1 · в запасе |
| `btn_back` | Кнопка «назад» | кнопки | wide dark button plate with a gilded back arrow on the left | 24% 10% | возврат в разделах | v1 · подключён |
| `btn_danger` | Красная кнопка | кнопки | wide blood-red button plate with a gilded rim | 24% 10% | опасные действия | v1 · подключён |
| `btn_pause` | Пауза | кнопки | round gold medallion with a pause symbol | — | пауза вращения | v1 · подключён |
| `btn_play` | Пуск | кнопки | round gold medallion with a play triangle | — | запуск вращения | v1 · подключён |
| `btn_primary` | Главная кнопка | кнопки | wide ornate gold button plate with beveled frame | 24% 10% | главные действия | v1 · подключён |
| `check` | Галочка | значки | bold golden check mark, beveled | — | чекбокс, готово | v1 · в запасе |
| `close_x` | Крестик | значки | bold beveled golden cross with a dark leather inset and rivets | — | закрытие окна | v1 · подключён |
| `coin` | Монета | валюта | golden coin with an embossed rune, edge bevel | — | золото | v1 · подключён |
| `corner` | Угол рамки | орнамент | ornate gilded corner flourish with a rivet | — | углы пергаментных окон | v1 · подключён |

## Партия 7 — готова (10/10)

| элемент | название | группа | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|
| `divider` | Разделитель | орнамент | thin horizontal golden divider with scroll ends | — | под заголовком окна | v1 · в запасе |
| `dock_bar` | Полоса меню | управление | long walnut plank with a gold top edge and rivets at the ends | — | нижнее меню | v1 · подключён |
| `dock_slot` | Гнездо кнопки | управление | round gilded socket with rivets and a dark recess | — | кнопки меню и настроек | v1 · подключён |
| `gear` | Шестерёнка | значки | golden gear cog with a dark outline | — | настройки | v1 · подключён |
| `level_badge` | Значок уровня | значки | small golden shield badge with an empty centre for a number | — | уровень ячейки | v1 · подключён |
| `medallion` | Медальон | орнамент | round ornate gold medallion with a gilded ring | — | рывок, настройки | v1 · подключён |
| `plus` | Плюс | значки | bold beveled golden plus with a dark outline | — | улучшение | v1 · в запасе |
| `ribbon` | Лента | орнамент | small horizontal ribbon banner with gilded ends | — | заголовок раздела | v1 · подключён |
| `slot_frame` | Рамка ячейки | ячейки | square inventory slot frame with a gilded beveled rim and rivets | 10% 10% | ячейки инвентаря | v1 · подключён |
| `stage_frame` | Рама сцены | орнамент | ornate gilded rectangular frame with acanthus corners, hollow centre | 11% 22% | сцена инвентаря | v1 · подключён |

## Партия 8 — готова (10/10)

| элемент | название | группа | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|
| `star` | Звезда | значки | five-pointed beveled golden star with a dark outline | — | класс предмета | v1 · подключён |
| `tab_active` | Активная вкладка | вкладки | tab frame lit with warm gold | — | выбранная вкладка | v1 · подключён |
| `tab_frame` | Рамка вкладки | вкладки | dark tab frame with a gilded rim | — | вкладки меню | v1 · подключён |
| `toggle_off` | Переключатель выкл | управление | pill switch with a bronze rim and a knob on the left | — | настройки | v1 · подключён |
| `toggle_on` | Переключатель вкл | управление | pill switch with a golden glowing track and a knob on the right | — | настройки | v1 · подключён |
| `scroll_track_tile` | Желоб прокрутки (плитка) | прокрутка | vertical seamless tile of a scrollbar groove: narrow dark leather channel with two thin antique-gold rails, no end caps, repeatable top to bottom | — | желоб прокрутки: тянется за счёт центральной полосы | v2 · подключён |
| `scroll_track_cap` | Торец желоба | прокрутка | small wide ornate end cap for the top of a vertical scrollbar groove, fan-shaped scroll motif pointing down, two rivets, flat top edge | — | торец желоба сверху (снизу — поворот на 180°) | v2 · подключён |
| `scroll_thumb_tile` | Ползунок (плитка) | прокрутка | vertical seamless tile of a scrollbar grip: plain antique-gold bar with gold edges, no ridges, no gem, repeatable top to bottom | — | ползунок: середина, которая тянется | v2 · подключён |
| `scroll_thumb_cap` | Торец ползунка | прокрутка | small wide rounded gilded end cap of a scrollbar grip, bright bevel and a tiny rivet, flat bottom edge | — | торцы ползунка | v2 · подключён |
| `bag_icon` | Сумка | значки | small leather satchel with a gilded clasp, stitched seams and a short strap, front view, flap closed | — | кнопка сумки в инвентаре | v2 · подключён |

## Партия 9 (9/10)

| элемент | название | группа | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|
| `dialog_frame` | Диалоговое окно | окна | rounded dialogue window with ornate gold corner plates and scroll-shaped ends, hollow centre | 12% 14% | подтверждения, награды | v2 · в запасе |
| `sheet_top` | Верх листа | окна | wide ornate top edge band of a parchment sheet with gold scrollwork and a crest in the middle | 18% 10% | верх свитка-листа | v2 · в запасе |
| `sheet_bottom` | Низ листа | окна | wide ornate bottom edge band of a parchment sheet with gold scrollwork | 18% 10% | низ свитка-листа | v2 · в запасе |
| `tex_wood` | Текстура дерева | текстуры | seamless walnut wood plank texture with visible grain, no border | — | деревянные плашки (tile) | v2 · в запасе |
| `row_normal` | Строка списка | окна | horizontal list row plaque: thin gold underline and a faint inner shadow, transparent centre | 12% 4% | строки списков предметов | v2 · в запасе |
| `row_active` | Активная строка | окна | horizontal list row plaque with a warm gold glow along the bottom edge, transparent centre | 12% 4% | выбранная строка | v2 · в запасе |
| `inset_well` | Углубление | окна | recessed rectangular well with deep inner shadow and a gold rim, hollow centre | 14% 14% | поля ввода, лунки под иконки | v2 · в запасе |
| `btn_hold_ring` | Кольцо удержания | кнопки | radial progress ring frame for hold-to-confirm, thick gold ring with a gap, hollow centre | — | удержание для снятия/продажи | v2 · в запасе |
| `btn_buy_plate` | Кнопка покупки | кнопки | gold purchase button with a small round coin socket on the left and a label area | 24% 10% | магазин, покупка | v2 · в запасе |
| `btn_close_round` | Круглый крестик | кнопки | round close button with a bold golden X in the middle | — | закрытие окон | v2 · нужно |

## Партия 10 — готова (10/10)

| элемент | название | группа | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|
| `btn_refresh` | Кнопка перековки | кнопки | round bronze button with two golden refresh arrows | — | перековка аффиксов | v2 · в запасе |
| `btn_claim` | Кнопка награды | кнопки | glowing reward button with a ribbon and a small treasure mark | 24% 10% | забрать награду | v2 · в запасе |
| `btn_plus_small` | Плюс | кнопки | small square gold button with a bold plus | — | добавить/купить | v2 · в запасе |
| `tab_underline` | Подчёркивание вкладки | вкладки | small horizontal gold ornament used as an active-tab marker | 30% 10% | маркер вкладки | v2 · в запасе |
| `slot_large` | Большая ячейка | ячейки | large boss-loot slot: heavy gilded frame with spikes on the corners, hollow centre | 8% 8% | награда за босса | v2 · в запасе |
| `slot_rarity_common` | Ячейка: обычный | ячейки | inventory slot frame with a dull grey-green stone rim, hollow centre | 10% 10% | класс предмета | v2 · подключён |
| `slot_rarity_rare` | Ячейка: редкий | ячейки | inventory slot frame with a blue crystal rim, hollow centre | 10% 10% | класс предмета | v2 · подключён |
| `slot_rarity_epic` | Ячейка: эпический | ячейки | inventory slot frame with a violet crystal rim and small gems, hollow centre | 10% 10% | класс предмета | v2 · подключён |
| `slot_rarity_legendary` | Ячейка: легендарный | ячейки | inventory slot frame with an orange-red gem rim and gold spikes, hollow centre | 10% 10% | класс предмета | v2 · подключён |
| `slot_plus` | Ячейка с плюсом | ячейки | inventory slot with a bold golden plus in the middle, gilded rim | 10% 10% | пустая ячейка «добавить» | v2 · в запасе |

## Партия 11 (0/10)

| элемент | название | группа | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|
| `relic_socket` | Гнездо реликвии | ячейки | round socket ring with three claws for a relic shard, hollow centre | — | реликвии | v2 · нужно |
| `bar_segment` | Деление полоски | полоски | small vertical golden divider used to split a bar into segments | — | сегменты полоски | v2 · нужно |
| `bar_gloss` | Блик полоски | полоски | soft white glossy highlight strip, transparent, for overlaying a bar | — | блик на полоске | v2 · нужно |
| `ring_progress` | Кольцо прогресса | полоски | circular progress ring, thick gilded ring with rounded ends and empty middle | — | прогресс, кулдауны | v2 · нужно |
| `ring_progress_bg` | Фон кольца | полоски | circular empty groove for a progress ring, dark inset with gold rim | — | фон кольца | v2 · нужно |
| `icon_token` | Жетон | валюта | round gold token with an embossed rune | — | ивентовая валюта | v2 · нужно |
| `icon_sword` | Меч | иконки | hand-painted steel sword with a golden crossguard, isolated icon | — | навыки, оружие | v2 · нужно |
| `icon_bow` | Лук | иконки | hand-painted wooden recurve bow with a golden grip | — | навыки, оружие | v2 · нужно |
| `icon_staff` | Посох | иконки | hand-painted wooden staff with a glowing gem on top | — | навыки, оружие | v2 · нужно |
| `icon_shield` | Щит | иконки | hand-painted kite shield with gold trim and a blue field | — | защита | v2 · нужно |

## Партия 12 (0/10)

| элемент | название | группа | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|
| `icon_ring` | Кольцо | иконки | golden ring with a red gem | — | реликвии | v2 · нужно |
| `icon_amulet` | Амулет | иконки | golden amulet on a chain with a green gem | — | реликвии | v2 · нужно |
| `icon_skull` | Череп | иконки | bleached skull with golden cracks | — | смерть, опасность | v2 · нужно |
| `icon_crown` | Корона | иконки | golden crown with red gems | — | VIP, достижения | v2 · нужно |
| `icon_heart` | Сердце | иконки | golden-bezel heart, red gem inside | — | HP | v2 · нужно |
| `icon_flame` | Пламя | иконки | stylised flame with a golden core | — | урон, огонь | v2 · нужно |
| `icon_shop` | Магазин | иконки | golden coin pouch with a ribbon | — | магазин | v2 · нужно |
| `icon_potion` | Зелье | иконки | glass potion with red liquid and a gold stopper | — | зелья | v2 · нужно |
| `icon_anvil` | Наковальня | иконки | iron anvil with golden sparks | — | улучшение предметов | v2 · нужно |
| `icon_scroll` | Свиток | иконки | rolled parchment scroll with a red seal | — | дневник, квесты | v2 · нужно |

## Партия 13 (0/10)

| элемент | название | группа | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|
| `icon_compass` | Компас | иконки | golden compass with a red needle | — | биомы, навигация | v2 · нужно |
| `badge_star_row` | Звёзды ряда | значки | three small golden stars in a row for a quality rating | — | качество предмета | v2 · нужно |
| `badge_skull` | Череп-значок | значки | small skull badge on a dark plaque | — | уровень опасности | v2 · нужно |
| `badge_crown` | Корона-значок | значки | small crown badge on a dark plaque | — | VIP | v2 · нужно |
| `flourish_left` | Завиток слева | орнамент | baroque golden flourish pointing left, isolated ornament | — | углы и заголовки | v2 · нужно |
| `flourish_right` | Завиток справа | орнамент | baroque golden flourish pointing right, isolated ornament | — | углы и заголовки | v2 · нужно |
| `crest` | Герб | орнамент | small golden crest with a slime silhouette and laurel | — | заголовок игры | v2 · нужно |
| `laurel` | Лавры | орнамент | golden laurel wreath, open at the top | — | достижения | v2 · нужно |
| `plaque_small` | Плашка | орнамент | small oval wooden plaque with a gold rim | 24% 16% | подписи, названия | v2 · нужно |
| `seal_wax` | Печать | орнамент | red wax seal with an embossed rune | — | письма, квесты | v2 · нужно |

## Партия 14 (0/10)

| элемент | название | группа | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|
| `boss_plate` | Плашка босса | HUD | wide plate for a boss name with a bar socket underneath | 14% 10% | полоска босса | v2 · нужно |
| `plate_level` | Плашка уровня | HUD | small hexagon plate with a gold rim for a level number | — | уровень слизня | v2 · нужно |
| `radio_on` | Радио включено | управление | selected round radio button with a golden dot | — | настройки | v2 · нужно |
| `radio_off` | Радио выключено | управление | empty round radio button with a gold rim | — | настройки | v2 · нужно |
| `slider_track` | Дорожка ползунка | управление | horizontal slider track, dark groove with gold ends | 20% 10% | громкость | v2 · нужно |
| `slider_knob` | Ползунок | управление | round gilded slider knob with a gem in the middle | — | громкость | v2 · нужно |
| `glow_gold` | Золотое свечение | эффекты | soft radial golden glow, fading to nothing at the edges, no hard rim | — | подложка под важные кнопки | v2 · нужно |
| `glow_red` | Красное свечение | эффекты | soft radial red glow fading to nothing | — | урон, опасность | v2 · нужно |
| `sparkle` | Искра | эффекты | four-pointed golden sparkle with a bright core | — | блики, награды | v2 · нужно |
| `vignette` | Виньетка | эффекты | dark frame vignette fading inward, transparent centre | — | сцены, окна | v2 · нужно |

## Партия 15 (0/10)

| элемент | название | группа | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|
| `panel_stone_frame` | Каменная рама | окна | carved stone slab frame with chiselled border, hollow centre | 10% 10% | фон арены, крупные панели | v2 · нужно |
| `tex_stone` | Текстура камня | текстуры | seamless grey stone texture with small cracks, no border | — | каменные панели (tile) | v2 · нужно |
| `btn_minus_small` | Минус | кнопки | small square gold button with a bold minus | — | убавить | v2 · нужно |
| `btn_arrow_circle` | Круглая стрелка | кнопки | round gold button with a bold arrow | — | листание на подиуме | v2 · нужно |
| `weapon_socket` | Гнездо оружия | ячейки | shield-shaped socket with a gilded rim for a weapon icon | — | слот оружия | v2 · нужно |
| `icon_boots` | Сапоги | иконки | hand-painted leather boots with gilded buckles | — | скорость | v2 · нужно |
| `icon_totem` | Тотем | иконки | carved wooden totem with a glowing eye | — | реликвии | v2 · нужно |
| `icon_hammer` | Молот | иконки | blacksmith hammer with a wooden handle | — | ковка | v2 · нужно |
| `rivet` | Заклёпка | орнамент | single golden rivet, small and glossy | — | детали рамок | v2 · нужно |
| `banner_top` | Знамя | орнамент | vertical banner of dark cloth with gold trim | — | ивенты | v2 · нужно |

## Партия 16 (0/10)

| элемент | название | группа | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|
| `emblem_round` | Эмблема | орнамент | round golden emblem with a slime face | — | класс, аватар | v2 · нужно |
| `chain_link` | Звено цепи | орнамент | short golden chain segment | — | рамки, «закрыто» | v2 · нужно |
| `nail` | Гвоздь | орнамент | single iron nail with a golden head | — | деревянные плашки | v2 · нужно |
| `combo_plate` | Плашка комбо | HUD | small angular plate with a number socket | 24% 20% | комбо | v2 · нужно |
| `dropdown_frame` | Рамка списка | управление | rectangular dropdown frame with a gold rim and a small arrow socket on the right | 16% 8% | выпадающие списки | v2 · нужно |
| `input_frame` | Поле ввода | управление | inset input field frame with a gold rim | 16% 10% | ввод имени | v2 · нужно |
| `stepper` | Счётчик | управление | small plate with minus, number and plus sockets | 20% 20% | количество | v2 · нужно |
| `glow_blue` | Синее свечение | эффекты | soft radial blue glow fading to nothing | — | магия, лёд | v2 · нужно |
| `dust` | Пыль | эффекты | small soft dust cloud puff, warm grey | — | удары, шаги | v2 · нужно |
| `slash` | Дуга удара | эффекты | bright white-gold slash arc | — | удар оружием | v2 · нужно |

## Партия 17 (0/3)

| элемент | название | группа | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|
| `burst` | Вспышка | эффекты | starburst with sharp golden rays | — | критический удар | v2 · нужно |
| `rays` | Лучи | эффекты | soft radial light rays, transparent centre | — | повышение уровня | v2 · нужно |
| `beam` | Луч добычи | эффекты | vertical golden light beam fading at the top | — | дроп лута | v2 · нужно |
