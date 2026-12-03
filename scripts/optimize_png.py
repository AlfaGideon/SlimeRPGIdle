"""Сжатие PNG-ассетов: палитра на 256 цветов вместо 16 млн.

Зачем: кит и иконки предметов рисуются нейросетью в 512 px и весят 200–500 КБ каждый.
На экране те же картинки занимают 20–64 px, поэтому полная палитра — это 42 МБ
трафика на первый запуск при 163 файлах. Квантование с дизерингом уменьшает файл
в 4–6 раз, а на глаз разница видна только на крупных градиентах в упор.

Использование:
  python3 scripts/optimize_png.py                 # только посчитать, ничего не писать
  python3 scripts/optimize_png.py --write         # сжать public/items (по умолчанию)
  python3 scripts/optimize_png.py --dir src/ui/kit --write
  python3 scripts/optimize_png.py --dir src/ui/kit --palette --write
  python3 scripts/optimize_png.py --dir src/ui/kit --colors 128 --palette --write

По умолчанию каталоги: public/items. Крупные панели кита (рамки окон, полоски)
сжимайте отдельно и смотрите глазами: у них длинные градиенты.
"""
import argparse
import pathlib
import sys

from PIL import Image

DEFAULT_DIRS = ["public/items"]


def kb(n: int) -> str:
    return f"{n / 1024:0.0f} КБ"


def optimize(path: pathlib.Path, colors: int, write: bool, palette: bool) -> tuple[int, int]:
    before = path.stat().st_size
    im = Image.open(path)
    if im.mode not in ("RGBA", "RGB"):
        im = im.convert("RGBA")
    # прозрачность сохраняем: палитра с альфой (P + tRNS)
    flat = im.convert("RGBA")
    q = flat.quantize(colors=colors, method=Image.FASTOCTREE, dither=Image.FLOYDSTEINBERG)
    # иконки предметов проверяются как RGBA (verify_equipment разбирает PNG сам),
    # поэтому для них палитру раскладываем обратно в RGBA: те же 256 цветов, файл втрое легче
    if not palette:
        q = q.convert("RGBA")
    if write:
        q.save(path, "PNG", optimize=True)
        after = path.stat().st_size
    else:
        import io

        buf = io.BytesIO()
        q.save(buf, "PNG", optimize=True)
        after = buf.tell()
    return before, after


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", action="append", help="каталог с PNG (можно несколько раз)")
    ap.add_argument("--colors", type=int, default=256, help="цветов в палитре (по умолчанию 256)")
    ap.add_argument("--palette", action="store_true",
                    help="хранить палитру как есть (P+tRNS, самый лёгкий вариант; для кита и фонов)")
    ap.add_argument("--write", action="store_true", help="записать результат (иначе только посчитать)")
    args = ap.parse_args()

    dirs = args.dir or DEFAULT_DIRS
    files = []
    for d in dirs:
        root = pathlib.Path(d)
        if not root.exists():
            print(f"нет каталога: {d}", file=sys.stderr)
            continue
        files.extend(sorted(p for p in root.rglob("*.png")))

    if not files:
        print("нечего сжимать", file=sys.stderr)
        return 1

    total_before = total_after = 0
    for p in files:
        before, after = optimize(p, args.colors, args.write, args.palette)
        total_before += before
        total_after += after
        if before - after > 8 * 1024:
            print(f"{p} — {kb(before)} → {kb(after)}")

    saved = total_before - total_after
    share = 100 * saved / total_before if total_before else 0
    print(
        f"\n{len(files)} файлов: {total_before / 1048576:0.1f} МБ → "
        f"{total_after / 1048576:0.1f} МБ (−{share:0.0f}%)"
        + ("" if args.write else "   [черновик: ничего не записано, добавьте --write]")
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
