"""Вырезает отдельные UI-элементы из сгенерированных картинок на сплошном магентовом фоне (#FF00FF).

Использование: python3 scripts/cut_ui_kit.py
Вход:  ui-src/<name>.png   (исходники генерации, в git не попадают — см. .gitignore)
Выход: src/ui/kit/<name>.png (прозрачный фон, обрезка по содержимому, до 512 px)

Пайплайн тот же, что у предметов (scripts/cut_items.py): ключ берём из рамки самой
картинки, фон отделяем по «маджентивости», край поджимаем, полупрозрачные пиксели
расклеиваем от мадженты. Иначе на золоте остаётся розовая кайма, а на тёмном
дереве — зелёный ореол.

Требуется: pip install pillow numpy
"""
import json
import pathlib

import numpy as np
from PIL import Image, ImageFilter

SRC = pathlib.Path("ui-src")
OUT = pathlib.Path("src/ui/kit")
MAX_SIDE = 512
# какие вертикальные полосы оставить от плитки прокрутки (доля высоты)
TILE_BAND = {
    "scroll_track_tile": (0.06, 0.60),   # выше нижнего навершия
    "scroll_thumb_tile": (0.335, 0.435),  # гладкая полоса рукояти: без рёбер, камня и торцов
}
MARGIN = 0.02       # поля вокруг элемента, доля от большей стороны


def cut_texture(path: pathlib.Path):
    """Бесшовная текстура: не режем по содержимому и не добавляем поля — иначе тайл
    перестанет сходиться. Просто квадрат 512 без прозрачности."""
    im = Image.open(path).convert("RGB").resize((512, 512), Image.LANCZOS)
    OUT.mkdir(parents=True, exist_ok=True)
    dst = OUT / (path.stem + ".png")
    im.save(dst, optimize=True)
    print(f"{dst} — {im.size[0]}×{im.size[1]}, текстура (без прозрачности)")


def cut(path: pathlib.Path):
    im = Image.open(path).convert("RGBA")
    arr = np.asarray(im).astype(np.float32)
    rgb = arr[..., :3]

    # 1. Ключ — медиана по рамке картинки: генератор редко даёт чистый #FF00FF.
    border = np.concatenate([
        rgb[:8].reshape(-1, 3), rgb[-8:].reshape(-1, 3),
        rgb[:, :8].reshape(-1, 3), rgb[:, -8:].reshape(-1, 3),
    ])
    key = np.median(border, axis=0)

    # 2. «Маджентивость»: у фона минимум из R и B выше зелёного, у золота — нет.
    mag = np.minimum(rgb[..., 0], rgb[..., 2]) - rgb[..., 1]
    alpha = 1.0 - np.clip((mag - 20.0) / 80.0, 0.0, 1.0)
    alpha[alpha < 0.03] = 0.0

    # 3. Край поджимаем и размываем: полупрозрачная кайма — это смесь золота с маджентой.
    alpha_img = Image.fromarray((alpha * 255.0).astype(np.uint8), "L")
    alpha_img = alpha_img.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.7))
    alpha = np.asarray(alpha_img).astype(np.float32) / 255.0
    alpha[alpha < 0.06] = 0.0

    # 4. Despill: c = a*F + (1-a)*KEY  =>  F = (c - (1-a)*KEY)/a
    a = np.maximum(alpha, 1e-3)[..., None]
    fg = (rgb - (1.0 - a) * key) / a
    out_rgb = np.clip(fg, 0.0, 255.0)
    # зелёный не может быть ярче красного/синего — это след мадженты
    green_cap = np.maximum(out_rgb[..., 0], out_rgb[..., 2])
    out_rgb[..., 1] = np.minimum(out_rgb[..., 1], green_cap)
    out_rgb = np.where(alpha[..., None] > 0, out_rgb, 0.0)

    rgba = np.dstack([out_rgb, alpha * 255.0]).astype(np.uint8)
    im = Image.fromarray(rgba, mode="RGBA")

    # 5. Обрезаем по содержимому и вписываем в холст с полями, сохраняя пропорции:
    #    рамку сцены и полоску HP нельзя превращать в квадрат.
    bbox = im.getbbox()
    if not bbox:
        raise SystemExit(f"{path}: после вырезания пусто")
    im = im.crop(bbox)
    w, h = im.size
    side = int(max(w, h) * (1 + MARGIN * 2))
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    canvas.paste(im, ((side - w) // 2, (side - h) // 2))
    canvas = canvas.crop(canvas.getbbox())
    canvas.thumbnail((MAX_SIDE, MAX_SIDE), Image.LANCZOS)

    # плитки прокрутки: оставляем только однородную середину, без нарисованных торцов,
    # иначе при растяжении в полоску лезут завитушки
    band = TILE_BAND.get(path.stem)
    if band:
        w0, h0 = canvas.size
        canvas = canvas.crop((0, int(h0 * band[0]), w0, int(h0 * band[1])))

    OUT.mkdir(parents=True, exist_ok=True)
    dst = OUT / (path.stem + ".png")
    canvas.save(dst, optimize=True)
    print(f"{dst} — {canvas.size[0]}×{canvas.size[1]}, "
          f"ключ #{int(key[0]):02x}{int(key[1]):02x}{int(key[2]):02x}")

    # торцы прокрутки: нижний — это верхний, повёрнутый на 180°
    if path.stem.endswith("_cap"):
        flip = canvas.rotate(180, expand=True)
        flip.save(OUT / (path.stem + "_flip.png"), optimize=True)
        print(OUT / (path.stem + "_flip.png"), flip.size)

    if path.stem == "corner":
        # угловой орнамент для остальных трёх углов рамки: повороты без искажения
        for name, angle in (("corner_tr", -90), ("corner_br", 180), ("corner_bl", 90)):
            r = canvas.rotate(angle, expand=True)
            r.save(OUT / (name + ".png"), optimize=True)
            print(OUT / (name + ".png"), r.size)


# доля меньшей стороны основы, в которую вписывается накладка
OVERLAY_SCALE = 0.5


def overlay(base: Image.Image, arg: str) -> Image.Image:
    """Накладка (галочка на чекбоксе и т.п.): берём готовый знак из кита и кладём
    его на готовую основу. Корпус, фаска и свет остаются ровно те же — меняется
    только знак, поэтому пара выглядит одним дизайном."""
    sign = Image.open(OUT / f"{arg}.png").convert("RGBA")
    side = int(min(base.size) * OVERLAY_SCALE)
    sign.thumbnail((side, side), Image.LANCZOS)
    out = base.copy()
    out.alpha_composite(sign, ((out.width - sign.width) // 2, (out.height - sign.height) // 2))
    return out


from PIL import ImageEnhance


def dim(im, _arg):
    """Выключенное состояние: тот же рисунок, но притушенный. Иначе «выкл» светится
    так же, как «вкл», и переключатель врёт."""
    out = ImageEnhance.Brightness(im).enhance(0.82)
    return ImageEnhance.Color(out).enhance(0.85)


DERIVE_OPS = {
    "flip-x": lambda im, _arg: im.transpose(Image.FLIP_LEFT_RIGHT),
    "flip-y": lambda im, _arg: im.transpose(Image.FLIP_TOP_BOTTOM),
    "rotate-180": lambda im, _arg: im.transpose(Image.ROTATE_180),
    "overlay": overlay,
    "dim": dim,
}


def build_derived():
    """Производные элементы (`derive_from` + `derive_op` в kit.json) не генерируются.
    Пара в интерфейсе (стрелки влево/вправо, значки вверх/вниз) должна быть одним
    дизайном, а не двумя рисунками «в одном стиле»: второй — это поворот или отражение
    первого, поэтому силуэт и фаска совпадают попиксельно."""
    plan = json.loads(pathlib.Path("docs/ui-kit/kit.json").read_text(encoding="utf-8"))
    for it in plan["items"]:
        src_id = it.get("derive_from")
        if not src_id:
            continue
        chain = (it.get("derive_op") or "flip-x").split("+")
        ops = [DERIVE_OPS.get(name.strip()) for name in chain]
        if any(o is None for o in ops):
            raise SystemExit(f"{it['id']}: неизвестная операция {it.get('derive_op')}")
        src = OUT / f"{src_id}.png"
        if not src.exists():
            raise SystemExit(f"{it['id']}: нет исходного {src} для производной")
        made = Image.open(src).convert("RGBA")
        for op in ops:
            made = op(made, it.get("derive_arg"))
        dst = OUT / f"{it['id']}.png"
        made.save(dst, optimize=True)
        arg = f" + {it['derive_arg']}" if it.get("derive_arg") else ""
        print(f"{dst} — {made.size[0]}×{made.size[1]}, производная ({it.get('derive_op')}"
              f" от {src_id}{arg})")


if __name__ == "__main__":
    for p in sorted(SRC.glob("*.png")):
        if p.stem.startswith("tex_"):
            cut_texture(p)
        else:
            cut(p)
    build_derived()
