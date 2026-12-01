"""Вырезает отдельные UI-элементы из сгенерированных картинок на сплошном магентовом фоне (#FF00FF).

Использование: python3 scripts/cut_ui_kit.py
Вход: ui-src/<name>.png, выход: src/ui/kit/<name>.png (Vite подхватывает их из src) (прозрачный фон, обрезка по содержимому).
Требуется Pillow (pip install pillow). Файлы ui-src/ не коммитятся (исходники).
"""
import pathlib
from PIL import Image

SRC = pathlib.Path("ui-src")
OUT = pathlib.Path("src/ui/kit")
KEY = (255, 0, 255)
TOL = 90  # допуск по евклидову расстоянию в RGB


def is_key(px):
    r, g, b = px[0], px[1], px[2]
    return (r - KEY[0]) ** 2 + (g - KEY[1]) ** 2 + (b - KEY[2]) ** 2 <= TOL * TOL


def cut(path: pathlib.Path):
    im = Image.open(path).convert("RGBA")
    w, h = im.size
    px = im.load()
    # глобальный ключ: все пиксели у #FF00FF (включая дыры внутри колец) становятся прозрачными
    for y in range(h):
        for x in range(w):
            if is_key(px[x, y]):
                px[x, y] = (0, 0, 0, 0)
    bbox = im.getbbox()
    if bbox:
        im = im.crop(bbox)
    im.thumbnail((512, 512), Image.LANCZOS)
    OUT.mkdir(parents=True, exist_ok=True)
    dst = OUT / (path.stem + ".png")
    im.save(dst, optimize=True)
    print(dst, im.size)
    if path.stem == "corner":
        # угловой орнамент для остальных трёх углов рамки: повороты без искажения
        for name, angle in (("corner_tr", -90), ("corner_br", 180), ("corner_bl", 90)):
            r = im.rotate(angle, expand=True)
            r.save(OUT / (name + ".png"), optimize=True)
            print(OUT / (name + ".png"), r.size)


if __name__ == "__main__":
    for p in sorted(SRC.glob("*.png")):
        cut(p)
