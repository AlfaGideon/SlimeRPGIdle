"""Готовит скин для ядра-шара из картинки предмета.

Использование: python3 scripts/make_item_skins.py
Вход:  public/items/<id>.png      — предмет с прозрачным фоном (иконка в интерфейсе)
Выход: public/items/<id>-skin.png — тот же предмет, но непрозрачный и «растянутый» на весь
       кадр: фон докрашивается цветами предмета. Такую картинку можно натянуть на шар
       сферической проекцией, и на нём не будет чёрных дыр от прозрачных углов.

Размытие с делением на размытую альфу (premultiplied bleed) продолжает цвета предмета
наружу мягко, как если бы он был вылеплен из одного материала.

Требуется: pip install pillow numpy
"""
import pathlib
import sys

import numpy as np
from PIL import Image, ImageFilter

SRC = pathlib.Path("public/items")
RADIUS = 86   # радиус растекания цвета, px


def bleed_src(rgb: np.ndarray, alpha: np.ndarray) -> np.ndarray:
    """Продолжает цвета предмета в прозрачные области."""
    prem = Image.fromarray((rgb * alpha[..., None] * 255).astype(np.uint8), "RGB")
    blur_c = np.asarray(prem.filter(ImageFilter.GaussianBlur(RADIUS))).astype(np.float32) / 255
    blur_a = np.asarray(
        Image.fromarray((alpha * 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(RADIUS))
    ).astype(np.float32) / 255
    wide = blur_c / np.maximum(blur_a, 1e-3)[..., None]
    return np.clip(wide, 0.0, 1.0)


def make_skin(path: pathlib.Path):
    im = Image.open(path).convert("RGBA")
    arr = np.asarray(im).astype(np.float32) / 255
    rgb, alpha = arr[..., :3], arr[..., 3]

    wide = bleed_src(rgb, alpha)
    # у самого края предмета держим его собственный цвет, дальше — растекание
    edge = np.clip(alpha * 1.6, 0, 1)[..., None]
    out = np.clip(rgb * edge + wide * (1 - edge), 0, 1)

    # лёгкая тёмная виньетка по краям: шар выглядит объёмнее под скин
    h, w = alpha.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    cx, cy = (w - 1) / 2, (h - 1) / 2
    r = np.sqrt(((xx - cx) / cx) ** 2 + ((yy - cy) / cy) ** 2)
    vignette = (1 - 0.18 * np.clip(r - 0.55, 0, 1) / 0.45)[..., None]
    out = np.clip(out * vignette, 0, 1)

    skin = np.dstack([out * 255, np.full(alpha.shape, 255.0)]).astype(np.uint8)
    dst = path.parent / f"{path.stem}-skin.png"
    Image.fromarray(skin, "RGBA").save(dst, optimize=True)
    print(f"{dst} — {w}×{h}, непрозрачный скин для шара")
    return dst


def main():
    if not SRC.is_dir():
        raise SystemExit(f"нет папки {SRC}")
    files = [p for p in sorted(SRC.glob("*.png")) if not p.stem.endswith("-skin")]
    if not files:
        raise SystemExit("в public/items нет предметов")
    for p in files:
        make_skin(p)
    print(f"готово: {len(files)} скинов")


if __name__ == "__main__":
    sys.exit(main())
