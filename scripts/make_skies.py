"""Дальний пейзаж на горизонте: размытая копия панорамы биома.

Зачем: в мире стоят низкополигональные деревья и трава, а за ними — плоскость
цвета тумана. Живописные панорамы биомов (src/ui/biomes/*.jpg) до сих пор
показывались только карточками в выборе биома. Здесь они превращаются в
дальний слой: размытый, чуть притушенный, с низом, растворённым в цвете
тумана, — тогда земля уходит в него без шва.

Использование:
  python3 scripts/make_skies.py           # только посчитать
  python3 scripts/make_skies.py --write   # записать src/ui/biomes/<id>_far.jpg
"""

import argparse
import pathlib
import sys

from PIL import Image, ImageEnhance, ImageFilter

SRC = pathlib.Path("src/ui/biomes")
W, H = 1280, 720          # соотношение 16:9 — общий формат дальнего слоя
# Где в панораме проходит линия горизонта (доля высоты от верха) и с какого
# места низ растворяется в тумане. Значения подобраны по самим картинкам.
HORIZON = {"swamp": 0.55, "meadow": 0.45, "winter": 0.45, "lava": 0.42}
BLUR = 3.0                # размытие: дальний слой не должен спорить с ближним планом
FADE_FROM = 0.02          # доля высоты от низа, где начинается растворение
DRY = "--write" in sys.argv


def horizon_color(im: Image.Image, frac: float) -> tuple:
    """Средний цвет полосы у линии горизонта — им красим туман сцены."""
    band = im.crop((0, int(im.height * (frac - 0.03)), im.width, int(im.height * (frac + 0.03))))
    band = band.resize((1, 1), Image.LANCZOS)
    return band.getpixel((0, 0))


def build(path: pathlib.Path, frac: float) -> Image.Image:
    im = Image.open(path).convert("RGB")
    # подгоняем под 16:9 по центру, без растяжения
    target = W / H
    if im.width / im.height > target:
        w = int(im.height * target)
        im = im.crop(((im.width - w) // 2, 0, (im.width + w) // 2, im.height))
    else:
        h = int(im.width / target)
        im = im.crop((0, (im.height - h) // 2, im.width, (im.height + h) // 2))
    im = im.resize((W, H), Image.LANCZOS)
    im = im.filter(ImageFilter.GaussianBlur(BLUR))
    im = ImageEnhance.Color(im).enhance(0.86)
    im = ImageEnhance.Brightness(im).enhance(0.92)

    hz = horizon_color(im, frac)
    px = im.load()
    fade_top = int(H * (1 - FADE_FROM))
    for y in range(H):
        if y < fade_top:
            continue
        k = (y - fade_top) / max(1, (H - fade_top - 1))       # 0 сверху → 1 у низа
        k = k ** 0.8
        for x in range(W):
            r, g, b = px[x, y]
            px[x, y] = (int(r + (hz[0] - r) * k), int(g + (hz[1] - g) * k), int(b + (hz[2] - b) * k))
    return im, hz


def main() -> int:
    total = 0
    out = []
    for name, frac in HORIZON.items():
        src = SRC / f"{name}.jpg"
        if not src.exists():
            print(f"нет файла: {src}")
            return 1
        im, hz = build(src, frac)
        out.append((name, frac, hz))
        tmp = pathlib.Path(f"/tmp/{name}_far.jpg")
        im.save(tmp, quality=88, optimize=True)
        total += tmp.stat().st_size
        print(f"{name:7} горизонт {frac:.2f}  туман #{hz[0]:02x}{hz[1]:02x}{hz[2]:02x}  {im.size}  {tmp.stat().st_size/1024:0.0f} КБ")
    print(f"итого {total/1024:0.0f} КБ" + ("" if DRY else " (ничего не записано, добавьте --write)"))
    if DRY:
        for name, _, _ in out:
            (SRC / f"{name}_far.jpg").write_bytes(pathlib.Path(f"/tmp/{name}_far.jpg").read_bytes())
        print("записано:", ", ".join(f"{n}_far.jpg" for n, _, _ in out))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
