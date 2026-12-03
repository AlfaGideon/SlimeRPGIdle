# План UI-кита: элементы и партии

Файл собран скриптом `node scripts/kit_status.mjs --write` из `docs/ui-kit/kit.json`.
Руками не править: меняем `kit.json`, потом пересобираем.

**По новому стандарту (v2): нарисовано 100 из 164**, осталось 64 — это 7 партий по 10.

Старый кит (v1, нарисован до реестра): 0 элементов. Они стоят на экранах, поэтому их замена идёт ПЕРВОЙ — пока в партии есть `v1 · заменить`, новые элементы не начинаем.

Стандарт генерации и пайплайн — `docs/ui-kit/README.md`.

## Партия 1 — готова (10/10)

| элемент | название | группа | форма | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|---|
| `window_parchment` | Окно-пергамент | окна | рамка | vertical parchment window, thick gilded baroque frame with acanthus corner flourishes and small rivets, hollow centre showing flat magenta | 11% 22% | листы профиля, настроек, дневника | v2 · в запасе |
| `window_dark` | Тёмное окно | окна | рамка | dark leather window with a thin antique-gold rim and round rivets at the corners, hollow centre | 10% 10% | тултипы, HUD-плашки, мелкие окна | v2 · в запасе |
| `frame_thin` | Тонкая рамка | окна | рамка | thin crisp antique-gold rectangular border with a hairline highlight, hollow centre, minimal ornament | 8% 8% | мини-окна, карточки, чипы | v2 · подключён |
| `tooltip_frame` | Рамка подсказки | окна | табличка | small horizontal tooltip plaque, dark leather with gold rim and a short pointed tail at the bottom | 26% 8% | подсказки при наведении | v2 · в запасе |
| `header_band` | Шапка окна | окна | табличка | wide horizontal header band of dark walnut wood with gilded trim, rivets and a small central medallion | 20% 6% | заголовки окон | v2 · в запасе |
| `footer_band` | Подвал окна | окна | табличка | wide horizontal footer band of dark wood with gold trim and scroll ends | 20% 8% | низ окон, панель действий | v2 · в запасе |
| `tex_parchment` | Текстура пергамента | текстуры | текстура | seamless warm parchment paper texture with subtle fibres and age spots, no border, fills the whole image | — | фоны листов (tile) | v2 · подключён |
| `tex_leather` | Текстура кожи | текстуры | текстура | seamless dark brown leather texture with fine grain, no border | — | тёмные панели (tile) | v2 · подключён |
| `btn_primary_lg` | Большая кнопка | кнопки | табличка | wide ornate gold button plate with beveled frame and rivets, hollow centre for a label | 24% 10% | главные действия | v2 · подключён |
| `btn_secondary` | Стальная кнопка | кнопки | табличка | wide steel-and-gold button plate with beveled edges, hollow centre for a label | 24% 10% | второстепенные действия | v2 · подключён |

## Партия 2 — готова (10/10)

| элемент | название | группа | форма | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|---|
| `btn_ghost` | Контурная кнопка | кнопки | табличка | thin gold outline button, completely transparent inside, crisp bevel | 16% 6% | третичные действия | v2 · в запасе |
| `btn_small` | Малая кнопка | кнопки | табличка | compact gold button plate with beveled rim, hollow centre | 30% 12% | маленькие действия в карточках | v2 · подключён |
| `btn_icon_round` | Круглая кнопка | кнопки | медальон | round gold-rimmed icon button with a beveled ring, hollow centre | — | кнопки-иконки в шапке | v2 · в запасе |
| `btn_icon_square` | Квадратная кнопка | кнопки | табличка | square gold-rimmed icon button with rivets, hollow centre | 12% 12% | кнопки-иконки в карточках | v2 · в запасе |
| `tab_top` | Вкладка | вкладки | табличка | tab tongue shape with rounded top corners and a gilded rim, dark leather inside, transparent below | 18% 14% | вкладки листов | v2 · подключён |
| `tab_top_active` | Активная вкладка | вкладки | табличка | tab tongue shape lit with warm gold, gilded rim, brighter leather inside | 18% 14% | выбранная вкладка | v2 · подключён |
| `tab_new_dot` | Точка «новое» | вкладки | медальон | small round red-orange notification dot with a gold rim | — | метка «новое» | v2 · подключён |
| `slot_empty` | Пустая ячейка | ячейки | рамка | empty inventory slot: dark recessed square with a gilded beveled rim and four rivets, hollow centre | 10% 10% | пустые ячейки инвентаря | v2 · подключён |
| `slot_locked` | Закрытая ячейка | ячейки | рамка | inventory slot with a chain and a small padlock across it, gilded rim, dark centre | 10% 10% | закрытые ячейки | v2 · подключён |
| `slot_selected` | Выбранная ячейка | ячейки | рамка | inventory slot frame with a strong golden glow and a thin bright inner line | 10% 10% | выбранная ячейка | v2 · подключён |

## Партия 3 — готова (10/10)

| элемент | название | группа | форма | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|---|
| `bar_hud` | Оправа полоски HUD | полоски | полоса | slim rounded trough for a HUD status bar: thin antique-gold rim with rounded ends, dark inner groove, no end caps, no spikes, no rivets | 40% 8% | полоски HP и опыта в HUD | v2 · подключён |
| `bar_frame_small` | Малая оправа полоски | полоски | полоса | long thin status bar frame with gilded rim and pointed ends, hollow centre | 22% 8% | полоски в карточках | v2 · в запасе |
| `bar_boss` | Полоска босса | полоски | полоса | wide heavy boss bar frame with dark iron rim and small spikes, hollow centre | 20% 6% | полоска здоровья босса | v2 · в запасе |
| `icon_gem` | Самоцвет | валюта | иконка предмета | cut blue gem with bright facets, gilded bezel, isolated icon | — | валюта-самоцветы | v2 · подключён |
| `icon_crystal` | Кристалл | валюта | иконка предмета | violet crystal shard with glowing edges | — | материалы высоких тиров | v2 · в запасе |
| `icon_essence` | Эссенция | валюта | иконка предмета | small glass vial with glowing green essence and a gold stopper | — | материалы | v2 · в запасе |
| `icon_key` | Ключ | валюта | иконка предмета | ornate golden key with a rune on the bow | — | ключи от сундуков | v2 · в запасе |
| `icon_chest` | Сундук | валюта | иконка предмета | wooden treasure chest with gilded bands and a lock | — | награды | v2 · в запасе |
| `icon_hourglass` | Песочные часы | валюта | иконка предмета | golden hourglass with glowing sand | — | таймеры, энергия | v2 · в запасе |
| `icon_bolt` | Молния | валюта | медальон | golden lightning bolt in a round frame | — | энергия, рывок | v2 · в запасе |

## Партия 4 — готова (10/10)

| элемент | название | группа | форма | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|---|
| `icon_stats` | Статистика | иконки | иконка предмета | golden chart bars with an arrow | — | профиль | v2 · в запасе |
| `icon_help` | Справка | иконки | медальон | golden question mark in a round frame | — | помощь | v2 · в запасе |
| `badge_new` | Значок «новое» | значки | табличка | small glowing banner badge with no text, for a 'new' marker | — | метки «новое» | v2 · в запасе |
| `badge_count` | Счётчик | значки | табличка | small dark plaque with a gold rim, empty centre for a number | — | количество предметов | v2 · в запасе |
| `badge_lock` | Замок-значок | значки | табличка | small golden padlock badge on a dark plaque | — | закрыто | v2 · в запасе |
| `badge_check` | Галочка | значки | знак | bold golden check mark, beveled | — | готово | v2 · в запасе |
| `badge_plus` | Плюс-значок | значки | медальон | small golden plus badge in a round frame | — | улучшение доступно | v2 · подключён |
| `badge_up` | Стрелка вверх | значки | знак | golden up arrow with a bevel, for stat increase | — | рост характеристики | v2 · в запасе |
| `badge_down` | Стрелка вниз | значки | знак | bold golden up arrow with a wooden inlay (down is its vertical flip, assembled in the pipeline) | — | падение характеристики | v2 · в запасе |
| `divider_v` | Вертикальный разделитель | орнамент | знак | thin vertical golden divider with scroll ends, transparent middle | — | разделение колонок | v2 · подключён |

## Партия 5 — готова (10/10)

| элемент | название | группа | форма | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|---|
| `hud_plate_profile` | Плашка профиля | HUD | табличка | wide HUD plate with a portrait socket on the left, gilded rim | 16% 12% | профиль в шапке | v2 · в запасе |
| `hud_plate_currency` | Плашка валюты | HUD | табличка | small HUD plate with a round coin socket on the left | 28% 20% | золото, самоцветы | v2 · в запасе |
| `dash_ring` | Кольцо рывка | HUD | полоса | thick golden ring with a glowing inner edge, hollow centre | — | кнопка рывка | v2 · подключён |
| `toast_frame` | Рамка тоста | сообщения | табличка | wide notification plaque with gold rim and a small icon socket on the left | 20% 8% | всплывающие сообщения | v2 · подключён |
| `toast_ok` | Тост: успех | сообщения | медальон | small green-gold check medallion | — | успешные действия | v2 · подключён |
| `toast_warn` | Тост: предупреждение | сообщения | медальон | small amber warning medallion with an exclamation | — | предупреждения | v2 · подключён |
| `checkbox_on` | Флажок включён | управление | табличка | checked wooden checkbox with a golden check (assembled from checkbox_off and check in the pipeline) | — | настройки | v2 · в запасе |
| `checkbox_off` | Флажок выключен | управление | табличка | empty wooden checkbox with a gold rim | — | настройки | v2 · в запасе |
| `arrow_left` | Стрелка влево | навигация | знак | bold golden arrow pointing right with a dark outline (left is its mirror, assembled in the pipeline) | — | листание вариантов | v2 · в запасе |
| `arrow_right` | Стрелка вправо | навигация | знак | bold golden arrow pointing right with a dark outline | — | листание вариантов | v2 · подключён |

## Партия 6 — готова (10/10)

| элемент | название | группа | форма | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|---|
| `bar_cap` | Торец полоски | полоски | фурнитура | small decorative gold end cap for a status bar | — | торцы полосок | v2 · в запасе |
| `bar_frame` | Оправа полоски | полоски | полоса | long hollow status bar frame with gilded rim, rivets and pointed end caps | 22% 8% | полоски HP/XP | v2 · в запасе |
| `btn_back` | Кнопка «назад» | кнопки | табличка | wide dark button plate with a gilded back arrow on the left | 24% 10% | возврат в разделах | v2 · подключён |
| `btn_danger` | Красная кнопка | кнопки | табличка | wide blood-red button plate with a gilded rim | 24% 10% | опасные действия | v2 · подключён |
| `btn_pause` | Пауза | кнопки | медальон | round gold medallion with a pause symbol | — | пауза вращения | v2 · подключён |
| `btn_play` | Пуск | кнопки | медальон | round gold medallion with a play triangle | — | запуск вращения | v2 · подключён |
| `btn_primary` | Главная кнопка | кнопки | табличка | wide ornate gold button plate with beveled frame | 24% 10% | главные действия | v2 · подключён |
| `check` | Галочка | значки | знак | bold golden check mark, beveled | — | чекбокс, готово | v2 · в запасе |
| `close_x` | Крестик | значки | знак | bold beveled golden cross, alone with no plate behind it | — | закрытие окна | v2 · подключён |
| `coin` | Монета | валюта | иконка предмета | golden coin with an embossed rune, edge bevel | — | золото | v2 · подключён |

## Партия 7 — готова (10/10)

| элемент | название | группа | форма | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|---|
| `corner` | Угол рамки | орнамент | фурнитура | ornate gilded corner flourish with a rivet | — | углы пергаментных окон | v2 · подключён |
| `divider` | Разделитель | орнамент | знак | thin horizontal golden divider with scroll ends, alone with no plate behind it | — | под заголовком окна | v2 · в запасе |
| `dock_bar` | Полоса меню | управление | табличка | long walnut plank with a gold top edge and rivets at the ends | — | нижнее меню | v2 · подключён |
| `dock_slot` | Гнездо кнопки | управление | рамка | round gilded socket with rivets and a dark recess | — | кнопки меню и настроек | v2 · подключён |
| `gear` | Шестерёнка | значки | знак | golden gear cog with a dark outline | — | настройки | v2 · подключён |
| `level_badge` | Значок уровня | значки | табличка | small golden shield badge with an empty centre for a number | — | уровень ячейки | v2 · подключён |
| `medallion` | Медальон | орнамент | медальон | round ornate gold medallion with a gilded ring | — | рывок, настройки | v2 · подключён |
| `plus` | Плюс | значки | знак | bold beveled golden plus with a dark outline | — | улучшение | v2 · в запасе |
| `ribbon` | Лента | орнамент | орнамент | small horizontal ribbon banner with gilded ends | — | заголовок раздела | v2 · подключён |
| `slot_frame` | Рамка ячейки | ячейки | рамка | square inventory slot frame with a gilded beveled rim and rivets | 10% 10% | ячейки инвентаря | v2 · подключён |

## Партия 8 — готова (10/10)

| элемент | название | группа | форма | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|---|
| `stage_frame` | Рама сцены | орнамент | рамка | tall ornate gilded rectangular frame with acanthus corners, hollow centre (must stay taller than wide) | 11% 22% | сцена инвентаря | v2 · подключён |
| `star` | Звезда | значки | знак | five-pointed beveled golden star with a dark outline | — | класс предмета | v2 · подключён |
| `tab_active` | Активная вкладка | вкладки | табличка | tab frame lit with warm gold | — | выбранная вкладка | v2 · подключён |
| `tab_frame` | Рамка вкладки | вкладки | табличка | dark tab frame with a gilded rim | — | вкладки меню | v2 · подключён |
| `toggle_off` | Переключатель выкл | управление | табличка | pill switch with a bronze rim and the knob on the right (off is the mirror, assembled in the pipeline) | — | настройки | v2 · подключён |
| `toggle_on` | Переключатель вкл | управление | табличка | pill switch with a golden glowing track and a knob on the right | — | настройки | v2 · подключён |
| `scroll_track_tile` | Желоб прокрутки (плитка) | прокрутка | полоса | vertical seamless tile of a scrollbar groove: narrow dark leather channel with two thin antique-gold rails, no end caps, repeatable top to bottom | — | желоб прокрутки: тянется за счёт центральной полосы | v2 · подключён |
| `scroll_track_cap` | Торец желоба | прокрутка | фурнитура | small wide ornate end cap for the top of a vertical scrollbar groove, fan-shaped scroll motif pointing down, two rivets, flat top edge | — | торец желоба сверху (снизу — поворот на 180°) | v2 · подключён |
| `scroll_thumb_tile` | Ползунок (плитка) | прокрутка | полоса | vertical seamless tile of a scrollbar grip: plain antique-gold bar with gold edges, no ridges, no gem, repeatable top to bottom | — | ползунок: середина, которая тянется | v2 · подключён |
| `scroll_thumb_cap` | Торец ползунка | прокрутка | фурнитура | small wide rounded gilded end cap of a scrollbar grip, bright bevel and a tiny rivet, flat bottom edge | — | торцы ползунка | v2 · подключён |

## Партия 9 — готова (10/10)

| элемент | название | группа | форма | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|---|
| `bag_icon` | Сумка | значки | иконка предмета | small leather satchel with a gilded clasp, stitched seams and a short strap, front view, flap closed | — | кнопка сумки в инвентаре | v2 · подключён |
| `dialog_frame` | Диалоговое окно | окна | рамка | rounded dialogue window with ornate gold corner plates and scroll-shaped ends, hollow centre | 12% 14% | подтверждения, награды | v2 · в запасе |
| `sheet_top` | Верх листа | окна | табличка | wide ornate top edge band of a parchment sheet with gold scrollwork and a crest in the middle | 18% 10% | верх свитка-листа | v2 · в запасе |
| `sheet_bottom` | Низ листа | окна | табличка | wide ornate bottom edge band of a parchment sheet with gold scrollwork | 18% 10% | низ свитка-листа | v2 · в запасе |
| `tex_wood` | Текстура дерева | текстуры | текстура | seamless walnut wood plank texture with visible grain, no border | — | деревянные плашки (tile) | v2 · в запасе |
| `row_normal` | Строка списка | окна | табличка | horizontal list row plaque: thin gold underline and a faint inner shadow, transparent centre | 12% 4% | строки списков предметов | v2 · в запасе |
| `row_active` | Активная строка | окна | табличка | horizontal list row plaque with a warm gold glow along the bottom edge, transparent centre | 12% 4% | выбранная строка | v2 · в запасе |
| `inset_well` | Углубление | окна | рамка | recessed rectangular well with deep inner shadow and a gold rim, hollow centre | 14% 14% | поля ввода, лунки под иконки | v2 · в запасе |
| `btn_hold_ring` | Кольцо удержания | кнопки | полоса | radial progress ring frame for hold-to-confirm, thick gold ring with a gap, hollow centre | — | удержание для снятия/продажи | v2 · в запасе |
| `btn_buy_plate` | Кнопка покупки | кнопки | табличка | gold purchase button with a small round coin socket on the left and a label area | 24% 10% | магазин, покупка | v2 · в запасе |

## Партия 10 (9/10)

| элемент | название | группа | форма | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|---|
| `btn_close_round` | Круглый крестик | кнопки | медальон | round close button with a bold golden X in the middle | — | закрытие окон | v2 · нужно |
| `btn_refresh` | Кнопка перековки | кнопки | медальон | round bronze button with two golden refresh arrows | — | перековка аффиксов | v2 · в запасе |
| `btn_claim` | Кнопка награды | кнопки | табличка | glowing reward button with a ribbon and a small treasure mark | 24% 10% | забрать награду | v2 · в запасе |
| `btn_plus_small` | Плюс | кнопки | табличка | small square gold button with a bold plus | — | добавить/купить | v2 · в запасе |
| `tab_underline` | Подчёркивание вкладки | вкладки | орнамент | small horizontal gold ornament used as an active-tab marker | 30% 10% | маркер вкладки | v2 · в запасе |
| `slot_large` | Большая ячейка | ячейки | рамка | large boss-loot slot: heavy gilded frame with spikes on the corners, hollow centre | 8% 8% | награда за босса | v2 · в запасе |
| `slot_rarity_common` | Ячейка: обычный | ячейки | рамка | inventory slot frame with a dull grey-green stone rim, hollow centre | 10% 10% | класс предмета | v2 · подключён |
| `slot_rarity_rare` | Ячейка: редкий | ячейки | рамка | inventory slot frame with a blue crystal rim, hollow centre | 10% 10% | класс предмета | v2 · подключён |
| `slot_rarity_epic` | Ячейка: эпический | ячейки | рамка | inventory slot frame with a violet crystal rim and small gems, hollow centre | 10% 10% | класс предмета | v2 · подключён |
| `slot_rarity_legendary` | Ячейка: легендарный | ячейки | рамка | inventory slot frame with an orange-red gem rim and gold spikes, hollow centre | 10% 10% | класс предмета | v2 · подключён |

## Партия 11 (1/10)

| элемент | название | группа | форма | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|---|
| `slot_plus` | Ячейка с плюсом | ячейки | рамка | inventory slot with a bold golden plus in the middle, gilded rim | 10% 10% | пустая ячейка «добавить» | v2 · в запасе |
| `relic_socket` | Гнездо реликвии | ячейки | рамка | round socket ring with three claws for a relic shard, hollow centre | — | реликвии | v2 · нужно |
| `bar_segment` | Деление полоски | полоски | фурнитура | small vertical golden divider used to split a bar into segments | — | сегменты полоски | v2 · нужно |
| `bar_gloss` | Блик полоски | полоски | эффект | soft white glossy highlight strip, transparent, for overlaying a bar | — | блик на полоске | v2 · нужно |
| `ring_progress` | Кольцо прогресса | полоски | полоса | circular progress ring, thick gilded ring with rounded ends and empty middle | — | прогресс, кулдауны | v2 · нужно |
| `ring_progress_bg` | Фон кольца | полоски | полоса | circular empty groove for a progress ring, dark inset with gold rim | — | фон кольца | v2 · нужно |
| `icon_token` | Жетон | валюта | медальон | round gold token with an embossed rune | — | ивентовая валюта | v2 · нужно |
| `icon_sword` | Меч | иконки | иконка предмета | hand-painted steel sword with a golden crossguard, isolated icon | — | навыки, оружие | v2 · нужно |
| `icon_bow` | Лук | иконки | иконка предмета | hand-painted wooden recurve bow with a golden grip | — | навыки, оружие | v2 · нужно |
| `icon_staff` | Посох | иконки | иконка предмета | hand-painted wooden staff with a glowing gem on top | — | навыки, оружие | v2 · нужно |

## Партия 12 (0/10)

| элемент | название | группа | форма | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|---|
| `icon_shield` | Щит | иконки | иконка предмета | hand-painted kite shield with gold trim and a blue field | — | защита | v2 · нужно |
| `icon_ring` | Кольцо | иконки | иконка предмета | golden ring with a red gem | — | реликвии | v2 · нужно |
| `icon_amulet` | Амулет | иконки | иконка предмета | golden amulet on a chain with a green gem | — | реликвии | v2 · нужно |
| `icon_skull` | Череп | иконки | иконка предмета | bleached skull with golden cracks | — | смерть, опасность | v2 · нужно |
| `icon_crown` | Корона | иконки | иконка предмета | golden crown with red gems | — | VIP, достижения | v2 · нужно |
| `icon_heart` | Сердце | иконки | иконка предмета | golden-bezel heart, red gem inside | — | HP | v2 · нужно |
| `icon_flame` | Пламя | иконки | иконка предмета | stylised flame with a golden core | — | урон, огонь | v2 · нужно |
| `icon_shop` | Магазин | иконки | иконка предмета | golden coin pouch with a ribbon | — | магазин | v2 · нужно |
| `icon_potion` | Зелье | иконки | иконка предмета | glass potion with red liquid and a gold stopper | — | зелья | v2 · нужно |
| `icon_anvil` | Наковальня | иконки | иконка предмета | iron anvil with golden sparks | — | улучшение предметов | v2 · нужно |

## Партия 13 (0/10)

| элемент | название | группа | форма | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|---|
| `icon_scroll` | Свиток | иконки | иконка предмета | rolled parchment scroll with a red seal | — | дневник, квесты | v2 · нужно |
| `icon_compass` | Компас | иконки | иконка предмета | golden compass with a red needle | — | биомы, навигация | v2 · нужно |
| `badge_star_row` | Звёзды ряда | значки | знак | three small golden stars in a row for a quality rating | — | качество предмета | v2 · нужно |
| `badge_skull` | Череп-значок | значки | табличка | small skull badge on a dark plaque | — | уровень опасности | v2 · нужно |
| `badge_crown` | Корона-значок | значки | табличка | small crown badge on a dark plaque | — | VIP | v2 · нужно |
| `flourish_left` | Завиток слева | орнамент | знак | baroque golden flourish pointing left, isolated ornament | — | углы и заголовки | v2 · нужно |
| `flourish_right` | Завиток справа | орнамент | знак | baroque golden flourish pointing right, isolated ornament | — | углы и заголовки | v2 · нужно |
| `crest` | Герб | орнамент | орнамент | small golden crest with a slime silhouette and laurel | — | заголовок игры | v2 · нужно |
| `laurel` | Лавры | орнамент | орнамент | golden laurel wreath, open at the top | — | достижения | v2 · нужно |
| `plaque_small` | Плашка | орнамент | табличка | small oval wooden plaque with a gold rim | 24% 16% | подписи, названия | v2 · нужно |

## Партия 14 (0/10)

| элемент | название | группа | форма | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|---|
| `seal_wax` | Печать | орнамент | орнамент | red wax seal with an embossed rune | — | письма, квесты | v2 · нужно |
| `boss_plate` | Плашка босса | HUD | табличка | wide plate for a boss name with a bar socket underneath | 14% 10% | полоска босса | v2 · нужно |
| `plate_level` | Плашка уровня | HUD | табличка | small hexagon plate with a gold rim for a level number | — | уровень слизня | v2 · нужно |
| `radio_on` | Радио включено | управление | медальон | selected round radio button with a golden dot | — | настройки | v2 · нужно |
| `radio_off` | Радио выключено | управление | медальон | empty round radio button with a gold rim | — | настройки | v2 · нужно |
| `slider_track` | Дорожка ползунка | управление | полоса | horizontal slider track, dark groove with gold ends | 20% 10% | громкость | v2 · нужно |
| `slider_knob` | Ползунок | управление | медальон | round gilded slider knob with a gem in the middle | — | громкость | v2 · нужно |
| `glow_gold` | Золотое свечение | эффекты | эффект | soft radial golden glow, fading to nothing at the edges, no hard rim | — | подложка под важные кнопки | v2 · нужно |
| `glow_red` | Красное свечение | эффекты | эффект | soft radial red glow fading to nothing | — | урон, опасность | v2 · нужно |
| `sparkle` | Искра | эффекты | эффект | four-pointed golden sparkle with a bright core | — | блики, награды | v2 · нужно |

## Партия 15 (0/10)

| элемент | название | группа | форма | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|---|
| `vignette` | Виньетка | эффекты | эффект | dark frame vignette fading inward, transparent centre | — | сцены, окна | v2 · нужно |
| `panel_stone_frame` | Каменная рама | окна | рамка | carved stone slab frame with chiselled border, hollow centre | 10% 10% | фон арены, крупные панели | v2 · нужно |
| `tex_stone` | Текстура камня | текстуры | текстура | seamless grey stone texture with small cracks, no border | — | каменные панели (tile) | v2 · нужно |
| `btn_minus_small` | Минус | кнопки | табличка | small square gold button with a bold minus | — | убавить | v2 · нужно |
| `btn_arrow_circle` | Круглая стрелка | кнопки | медальон | round gold button with a bold arrow | — | листание на подиуме | v2 · нужно |
| `weapon_socket` | Гнездо оружия | ячейки | рамка | shield-shaped socket with a gilded rim for a weapon icon | — | слот оружия | v2 · нужно |
| `icon_boots` | Сапоги | иконки | иконка предмета | hand-painted leather boots with gilded buckles | — | скорость | v2 · нужно |
| `icon_totem` | Тотем | иконки | иконка предмета | carved wooden totem with a glowing eye | — | реликвии | v2 · нужно |
| `icon_hammer` | Молот | иконки | иконка предмета | blacksmith hammer with a wooden handle | — | ковка | v2 · нужно |
| `rivet` | Заклёпка | орнамент | фурнитура | single golden rivet, small and glossy | — | детали рамок | v2 · нужно |

## Партия 16 (0/10)

| элемент | название | группа | форма | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|---|
| `banner_top` | Знамя | орнамент | табличка | vertical banner of dark cloth with gold trim | — | ивенты | v2 · нужно |
| `emblem_round` | Эмблема | орнамент | медальон | round golden emblem with a slime face | — | класс, аватар | v2 · нужно |
| `chain_link` | Звено цепи | орнамент | фурнитура | short golden chain segment | — | рамки, «закрыто» | v2 · нужно |
| `nail` | Гвоздь | орнамент | фурнитура | single iron nail with a golden head | — | деревянные плашки | v2 · нужно |
| `combo_plate` | Плашка комбо | HUD | табличка | small angular plate with a number socket | 24% 20% | комбо | v2 · нужно |
| `dropdown_frame` | Рамка списка | управление | табличка | rectangular dropdown frame with a gold rim and a small arrow socket on the right | 16% 8% | выпадающие списки | v2 · нужно |
| `input_frame` | Поле ввода | управление | табличка | inset input field frame with a gold rim | 16% 10% | ввод имени | v2 · нужно |
| `stepper` | Счётчик | управление | табличка | small plate with minus, number and plus sockets | 20% 20% | количество | v2 · нужно |
| `glow_blue` | Синее свечение | эффекты | эффект | soft radial blue glow fading to nothing | — | магия, лёд | v2 · нужно |
| `dust` | Пыль | эффекты | эффект | small soft dust cloud puff, warm grey | — | удары, шаги | v2 · нужно |

## Партия 17 (0/4)

| элемент | название | группа | форма | что генерируем | 9-slice | куда | статус |
|---|---|---|---|---|---|---|---|
| `slash` | Дуга удара | эффекты | эффект | bright white-gold slash arc | — | удар оружием | v2 · нужно |
| `burst` | Вспышка | эффекты | эффект | starburst with sharp golden rays | — | критический удар | v2 · нужно |
| `rays` | Лучи | эффекты | эффект | soft radial light rays, transparent centre | — | повышение уровня | v2 · нужно |
| `beam` | Луч добычи | эффекты | эффект | vertical golden light beam fading at the top | — | дроп лута | v2 · нужно |
