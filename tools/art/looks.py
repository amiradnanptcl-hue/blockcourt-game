# The eight balls that stars open, for the page where one is picked. They are taken of the game's own
# ball by the game's own renderer (src/proof/balls.ts), and come here to be brought down to size and
# packed side by side into one picture.
#
#   npm run dev                      in one window
#   python tools/art/looks.py        in another, then open http://localhost:5173/?proof=balls&take
#
# writes public/brand/balls.webp, four across and two down in the order of src/goals/looks.ts. The
# pictures as taken stay in assets-src/blender/work/looks, so `python tools/art/looks.py --again`
# packs them anew without the page. Plain Python with numpy and Pillow.
import io
import os
import re
import sys

import numpy as np
from PIL import Image

import desk

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "public", "brand", "balls.webp")
WORK = os.path.join(ROOT, "assets-src", "blender", "work", "looks")
SIZE = 192  # pixels each way: three to one on a phone
ACROSS = 4
with open(os.path.join(ROOT, "src", "goals", "looks.ts"), encoding="utf8") as f:
    NAMES = re.findall(r'\bid: "([a-z]+)", name:', f.read())


def small(picture):
    """Brought down to size. Colours are averaged as light, and an edge only over what is there."""
    a = np.asarray(picture.convert("RGBA")).astype(np.float32) / 255
    light = np.dstack([a[..., :3] ** 2.2 * a[..., 3:], a[..., 3]])
    parts = [np.asarray(Image.fromarray(light[..., i].astype(np.float32)).resize((SIZE, SIZE), Image.LANCZOS)) for i in range(4)]
    cover = np.clip(parts[3], 0, 1)
    rgb = np.clip(np.dstack(parts[:3]) / np.maximum(cover, 1e-4)[..., None], 0, 1) ** (1 / 2.2)
    return Image.fromarray((np.dstack([rgb, cover]) * 255 + 0.5).clip(0, 255).astype(np.uint8))


def keep(name, picture):
    Image.open(io.BytesIO(picture)).save(os.path.join(WORK, f"{name}.png"))


def pack():
    sheet = Image.new("RGBA", (SIZE * ACROSS, SIZE * -(-len(NAMES) // ACROSS)))
    for i, name in enumerate(NAMES):
        sheet.paste(small(Image.open(os.path.join(WORK, f"{name}.png"))), (SIZE * (i % ACROSS), SIZE * (i // ACROSS)))
    sheet.save(OUT, quality=86, alpha_quality=92, method=6)
    print(f"public/brand/balls.webp: {len(NAMES)} balls, {sheet.width} x {sheet.height}, {os.path.getsize(OUT) / 1024:.0f} KB", flush=True)


if __name__ == "__main__":
    os.makedirs(WORK, exist_ok=True)
    if "--again" not in sys.argv:
        print(f"Open {desk.PAGE}/?proof=balls&take", flush=True)
        desk.take(NAMES, keep)
    pack()
