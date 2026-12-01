"""Собирает общий лист предметов снаряжения для README: docs/items-sheet.png.

Использование: python3 scripts/make_items_sheet.py
Вход:  public/items/*.png  (готовые предметы с прозрачным фоном)
Выход: docs/items-sheet.png — пять предметов в ряд с подписями ячеек.

Названия берутся из src/equipment.js, чтобы лист не разъезжался с игрой.
Требуется: pip install pillow
"""
import pathlib
import re

from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
ITEMS = ROOT / "public" / "items"
OUT = ROOT / "docs" / "items-sheet.png"
EQUIP = ROOT / "src" / "equipment.js"
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FONT_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

BG = (243, 231, 205)
CIRCLE = (250, 242, 222)
INK = (43, 26, 12)
SUB = (120, 92, 62)
GOLD = (176, 138, 72)

CELL = 256          # размер картинки предмета на листе
GAP = 34
PAD = 36
TITLE_H = 96


def slots():
    """Ячейки из equipment.js: (id, заголовок, название предмета)."""
    src = EQUIP.read_text(encoding="utf-8")
    out = []
    for block in re.finditer(r"\{\s*id: '(\w+)', title: '([^']+)'.*?item: '([^']+)'", src, re.S):
        out.append((block.group(1), block.group(2), block.group(3)))
    return out


def circle_mask(size):
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, size - 1, size - 1), fill=255)
    return mask


def main():
    cells = slots()
    if not cells:
        raise SystemExit("не нашёл ячейки в src/equipment.js")
    width = PAD * 2 + len(cells) * CELL + (len(cells) - 1) * GAP
    height = PAD + CELL + TITLE_H
    sheet = Image.new("RGB", (width, height), BG)
    draw = ImageDraw.Draw(sheet)
    draw.rectangle((0, 0, width, 6), fill=GOLD)

    f_title = ImageFont.truetype(FONT_BOLD, 22)
    f_item = ImageFont.truetype(FONT, 16)
    f_sub = ImageFont.truetype(FONT, 15)
    disc_size = int(CELL * 0.92)
    disc = circle_mask(disc_size)

    x = PAD
    for slot_id, title, item in cells:
        path = ITEMS / f"{slot_id}.png"
        if not path.exists():
            raise SystemExit(f"нет картинки {path} — сначала scripts/cut_items.py")
        art = Image.open(path).convert("RGBA")
        art.thumbnail((int(CELL * 0.74), int(CELL * 0.74)), Image.LANCZOS)

        cx = x + CELL // 2
        cy = PAD + CELL // 2
        d = disc_size // 2
        plate = Image.new("RGB", disc.size, CIRCLE)
        sheet.paste(plate, (cx - d, cy - d), disc)
        sheet.paste(art, (cx - art.width // 2, cy - art.height // 2), art)

        ty = PAD + CELL + 6
        for text, font, fill, dy in (
            (title, f_title, INK, 0),
            (item, f_item, SUB, 28),
        ):
            tw = draw.textlength(text, font=font)
            draw.text((cx - tw / 2, ty + dy), text, font=font, fill=fill)
        x += CELL + GAP

    label = "Ячейки снаряжения: шоколадный сет"
    draw.text((width - PAD - draw.textlength(label, font=f_sub), height - 30), label, font=f_sub, fill=SUB)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(OUT, optimize=True)
    print(f"{OUT} — {sheet.size[0]}×{sheet.size[1]}, ячеек {len(cells)}")


if __name__ == "__main__":
    main()
