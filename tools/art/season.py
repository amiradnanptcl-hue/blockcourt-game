# The looks of a season, for its track: every ball, pair of shoes, kit and celebration on one sheet. They
# are taken of the game's own ball and players by the game's own renderer (src/proof/season.ts), and come
# here to be brought down to size, given a soft shadow to stand out by, and packed.
#
#   npm run dev                      in one window
#   python tools/art/season.py       in another, then open http://localhost:5173/?proof=season&take
#
# writes public/brand/season.webp, four across, in the order of src/season/track.ts. The pictures as taken
# stay in assets-src/blender/work/season, so `python tools/art/season.py --again` packs them anew without
# the page. Plain Python with numpy, scipy and Pillow.
import io
import os
import re
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, shift

import desk

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "public", "brand", "season.webp")
WORK = os.path.join(ROOT, "assets-src", "blender", "work", "season")
SIZE = 208  # pixels each way: three to one on a phone
ACROSS = 4
SHADE = np.array([0x16, 0x05, 0x4A], np.float32) / 255
with open(os.path.join(ROOT, "src", "season", "track.ts"), encoding="utf8") as f:
    STOPS = re.findall(r'kind: "([a-z]+)", id: "([a-z]+)"', f.read())


def small(picture, kind):
    """Brought down to size. Colours are averaged as light, and an edge only over what is there."""
    room = 0.94  # so that no shadow is cut off at the edge
    size = round(SIZE * room)
    a = np.asarray(picture.convert("RGBA")).astype(np.float32) / 255
    light = np.dstack([a[..., :3] ** 2.2 * a[..., 3:], a[..., 3]])
    parts = [np.asarray(Image.fromarray(light[..., i].astype(np.float32)).resize((size, size), Image.LANCZOS)) for i in range(4)]
    # A player who is cut off by the foot of the picture stands on it. A ball floats in the middle.
    top = (SIZE - size) // 2 if kind == "ball" else SIZE - size
    side = (SIZE - size) // 2
    full = [np.zeros((SIZE, SIZE), np.float32) for _ in range(4)]
    for whole, part in zip(full, parts):
        whole[top : top + size, side : side + size] = part
    cover = np.clip(full[3], 0, 1)
    rgb = np.clip(np.dstack(full[:3]) / np.maximum(cover, 1e-4)[..., None], 0, 1) ** (1 / 2.2)
    # Whatever the edge of the picture cuts off fades out before it: the legs above a pair of shoes, a player at the hips.
    row = np.arange(SIZE, dtype=np.float32)[:, None] / SIZE
    if kind == "shoes":
        cover = cover * np.clip((row - 0.06) / 0.3, 0, 1) ** 1.2
    elif kind != "ball":
        cover = cover * np.clip((1 - row) / 0.17, 0, 1)
    if kind != "ball":
        rgb = np.clip(rgb + 0.12 * (rgb - 0.42) * (1 - np.abs(2 * rgb - 1)), 0, 1)
    shade = np.clip(1.3 * gaussian_filter(shift(cover, (4, 2), order=1), 5), 0, 1) * 0.6
    both = cover + shade * (1 - cover)
    rgb = (rgb * cover[..., None] + SHADE * (shade * (1 - cover))[..., None]) / np.maximum(both, 1e-4)[..., None]
    return Image.fromarray((np.dstack([rgb, both]) * 255 + 0.5).clip(0, 255).astype(np.uint8))


def keep(name, picture):
    Image.open(io.BytesIO(picture)).save(os.path.join(WORK, f"{name}.png"))


def pack():
    sheet = Image.new("RGBA", (SIZE * ACROSS, SIZE * -(-len(STOPS) // ACROSS)))
    for i, (kind, name) in enumerate(STOPS):
        sheet.paste(small(Image.open(os.path.join(WORK, f"{name}.png")), kind), (SIZE * (i % ACROSS), SIZE * (i // ACROSS)))
    sheet.save(OUT, quality=84, alpha_quality=90, method=6)
    print(f"public/brand/season.webp: {len(STOPS)} looks, {sheet.width} x {sheet.height}, {os.path.getsize(OUT) / 1024:.0f} KB", flush=True)


if __name__ == "__main__":
    os.makedirs(WORK, exist_ok=True)
    if "--again" not in sys.argv:
        print(f"Open {desk.PAGE}/?proof=season&take", flush=True)
        desk.take([name for _, name in STOPS], keep)
    pack()
