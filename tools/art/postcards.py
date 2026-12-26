# The postcards on the home screen, one of every court there is to play on. Each is a picture of the
# game itself, taken with nothing over it, and comes here to be brought down to size and packed.
#
# To take them: open http://localhost:5173/?debug=1&court=beach on a window 840 wide and 360 high, hide
# the pages over the picture, stand the camera as TAKEN says, and keep what the canvas shows as
# assets-src/blender/work/court_beach.png. Then
#
#   python tools/art/postcards.py
#
# writes public/brand/court_<name>.webp. Plain Python with numpy and Pillow.
import os

import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "public", "brand")
WORK = os.path.join(ROOT, "assets-src", "blender", "work")
# Three dots to one on a phone, where a postcard is about 112 by 46.
SIZE = (336, 144)
# Where the camera stood, what it looked at, and its lens, up and down, in degrees.
TAKEN = {
    "street": (3.4, 2.0, -1, -1.5, 5.2, -20, 40),
    "beach": (4.5, 3.2, 7, 0.4, 4.2, -30, 25),
    "arena": (3.6, 3.6, 3, -0.4, 3.5, -18, 29),
}


def finish(name):
    taken = Image.open(os.path.join(WORK, f"court_{name}.png")).convert("RGB")
    # As wide as it is, and as much of its height as a postcard has.
    high = round(taken.width * SIZE[1] / SIZE[0])
    top = (taken.height - high) // 2
    a = np.asarray(taken.crop((0, top, taken.width, top + high))).astype(np.float32) / 255
    # Colours are averaged as light.
    small = np.dstack([np.asarray(Image.fromarray(a[..., i] ** 2.2).resize(SIZE, Image.LANCZOS)) for i in range(3)])
    rgb = np.clip(small, 0, 1) ** (1 / 2.2)
    # At this size a picture needs a little more of everything to be told apart.
    grey = rgb.mean(axis=2, keepdims=True)
    rgb = np.clip(grey + 1.12 * (rgb - grey), 0, 1)
    rgb = np.clip(rgb + 0.16 * (rgb - 0.45) * (1 - np.abs(2 * rgb - 1)), 0, 1)
    path = os.path.join(OUT, f"court_{name}.webp")
    Image.fromarray((rgb * 255 + 0.5).astype(np.uint8)).save(path, quality=80, method=6)
    print(f"public/brand/court_{name}.webp: {SIZE[0]} x {SIZE[1]}, {os.path.getsize(path) / 1024:.0f} KB")


for court in TAKEN:
    finish(court)
