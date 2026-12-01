"""Вырезает картинки предметов из сгенерированных исходников на сплошном магентовом фоне (#FF00FF).

Использование: python3 scripts/cut_items.py
Вход:  ui-src/items/<id>.png  (исходники генерации, в git не попадают)
Выход: public/items/<id>.png  (PNG 512×512, прозрачный фон, поля по краям одинаковые)

Ключ — именно маджента, как у остального арт-пайплайна (scripts/cut_ui_kit.py): по краям
не остаётся белой каймы, а полупрозрачные пиксели «расклеиваются» от мадженты, чтобы
предмет можно было накладывать на модель слизня без розового ореола.

Требуется: pip install pillow numpy
"""
import pathlib
import sys

import numpy as np
from PIL import Image, ImageFilter

SRC = pathlib.Path("ui-src/items")
OUT = pathlib.Path("public/items")
KEY = np.array([255.0, 0.0, 255.0], dtype=np.float32)
SIDE = 512          # итоговая сторона квадрата
MARGIN = 0.06       # поля вокруг предмета


def cut(path: pathlib.Path):
    im = Image.open(path).convert("RGBA")
    arr = np.asarray(im).astype(np.float32)
    rgb = arr[..., :3]

    # 1. Ключ берём из самой картинки: медиана по рамке в 8 пикселей.
    #    Генератор часто даёт не чистый #FF00FF, а чуть разбавленную мадженту,
    #    поэтому фиксированный порог оставляет розовую кайму.
    border = np.concatenate([
        rgb[:8].reshape(-1, 3), rgb[-8:].reshape(-1, 3),
        rgb[:, :8].reshape(-1, 3), rgb[:, -8:].reshape(-1, 3),
    ])
    key = np.median(border, axis=0)

    # 2. «Маджентивость»: у фона минимум из R и B заметно выше зелёного,
    #    у шоколада — наоборот. Это ровнее, чем расстояние до точки ключа.
    mag = np.minimum(rgb[..., 0], rgb[..., 2]) - rgb[..., 1]
    alpha = 1.0 - np.clip((mag - 20.0) / 80.0, 0.0, 1.0)   # фон — маджента, предмет — нет
    alpha[alpha < 0.03] = 0.0

    # 3. Край поджимаем: полупрозрачная кайма — это смесь шоколада с маджентой,
    #    при «расклейке» она даёт зелёные и розовые ореолы. Поэтому сужаем маску
    #    на пиксель и размываем — предмет остаётся с мягким, но чистым краем.
    alpha_img = Image.fromarray((alpha * 255.0).astype(np.uint8), "L")
    alpha_img = alpha_img.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.7))
    alpha = np.asarray(alpha_img).astype(np.float32) / 255.0
    alpha[alpha < 0.06] = 0.0

    # 4. Despill: c = a*F + (1-a)*KEY  =>  F = (c - (1-a)*KEY)/a
    a = np.maximum(alpha, 1e-3)[..., None]
    fg = (rgb - (1.0 - a) * key) / a
    out_rgb = np.clip(fg, 0.0, 255.0)
    # зелёный не может быть ярче красного/синего — это след мадженты (у шоколада R≥G)
    green_cap = np.maximum(out_rgb[..., 0], out_rgb[..., 2])
    out_rgb[..., 1] = np.minimum(out_rgb[..., 1], green_cap)
    out_rgb = np.where(alpha[..., None] > 0, out_rgb, 0.0)

    rgba = np.dstack([out_rgb, alpha * 255.0]).astype(np.uint8)
    im = Image.fromarray(rgba, mode="RGBA")

    # 5. Обрезаем по содержимому и вписываем в квадрат с полями
    bbox = im.getbbox()
    if not bbox:
        raise SystemExit(f"{path}: после вырезания пусто")
    im = im.crop(bbox)
    w, h = im.size
    side = int(max(w, h) * (1 + MARGIN * 2))
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    canvas.paste(im, ((side - w) // 2, (side - h) // 2))
    canvas = canvas.resize((SIDE, SIDE), Image.LANCZOS)

    OUT.mkdir(parents=True, exist_ok=True)
    dst = OUT / (path.stem + ".png")
    canvas.save(dst, optimize=True)
    print(f"{dst} — {canvas.size[0]}×{canvas.size[1]}, ключ #{int(key[0]):02x}{int(key[1]):02x}{int(key[2]):02x},"
          f" обрезано из {path.name} {im.size}")


def main():
    if not SRC.is_dir():
        raise SystemExit(f"нет папки {SRC} с исходниками")
    files = sorted(SRC.glob("*.png"))
    if not files:
        raise SystemExit(f"в {SRC} нет PNG")
    for p in files:
        cut(p)
    print(f"готово: {len(files)} предметов в {OUT}")


if __name__ == "__main__":
    sys.exit(main())
