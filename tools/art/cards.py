# The pictures on the home screen's two cards: the home five, and home against away. They are taken
# of the game's own players by the game's own renderer (src/proof/cards.ts), and come here to be
# finished: brought down to size, given a soft shadow to stand out by, and packed.
#
#   npm run dev                      in one window
#   python tools/art/cards.py        in another, then open http://localhost:5173/?proof=cards&take
#
# writes card_five and card_one to public/brand, and stops when it has them both. The pictures as
# taken stay in assets-src/blender/work, so `python tools/art/cards.py --again` finishes them anew
# without the page. Plain Python with numpy, scipy and Pillow.
import os
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, shift

import desk

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "public", "brand")
WORK = os.path.join(ROOT, "assets-src", "blender", "work")
# What each is called when it is done, how wide in pixels (three to one on a phone), and how wide on the page.
PICTURES = {"five": ("card_five", 600, 200), "one": ("card_one", 600, 200)}
SHADE = np.array([0x16, 0x05, 0x4A], np.float32) / 255


def finish(name):
    called, wide, page = PICTURES[name]
    taken = Image.open(os.path.join(WORK, f"card_{name}.png")).convert("RGBA")
    high = round(taken.height * wide / taken.width)
    # Colours are averaged as light, and an edge only over what is there.
    a = np.asarray(taken).astype(np.float32) / 255
    light = np.dstack([a[..., :3] ** 2.2 * a[..., 3:], a[..., 3]])
    parts = [np.asarray(Image.fromarray(light[..., i].astype(np.float32)).resize((wide, high), Image.LANCZOS)) for i in range(4)]
    cover = np.clip(parts[3], 0, 1)
    rgb = np.clip(np.dstack(parts[:3]) / np.maximum(cover, 1e-4)[..., None], 0, 1) ** (1 / 2.2)
    # A little more depth: the darks go down, the lights stay.
    rgb = np.clip(rgb + 0.10 * (rgb - 0.45) * (1 - np.abs(2 * rgb - 1)), 0, 1)
    unit = wide / page
    shade = np.clip(1.35 * gaussian_filter(shift(cover, (3 * unit, unit), order=1), 4 * unit), 0, 1) * 0.62
    both = cover + shade * (1 - cover)
    rgb = (rgb * cover[..., None] + SHADE * (shade * (1 - cover))[..., None]) / np.maximum(both, 1e-4)[..., None]
    picture = Image.fromarray((np.dstack([rgb, both]) * 255 + 0.5).clip(0, 255).astype(np.uint8))
    path = os.path.join(OUT, f"{called}.webp")
    picture.save(path, quality=84, alpha_quality=90, method=6)
    print(f"public/brand/{called}.webp: {picture.width} x {picture.height}, {os.path.getsize(path) / 1024:.0f} KB", flush=True)


def taken(name, picture):
    with open(os.path.join(WORK, f"card_{name}.png"), "wb") as f:
        f.write(picture)
    finish(name)


if __name__ == "__main__":
    if "--again" in sys.argv:
        for picture in PICTURES:
            finish(picture)
    else:
        print(f"Open {desk.PAGE}/?proof=cards&take", flush=True)
        desk.take(PICTURES, taken)
