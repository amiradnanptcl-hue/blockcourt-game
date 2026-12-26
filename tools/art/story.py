# The first scene of the guide to a season: one real shot of a real match. The arena, the captain cut out of the
# picture step by step, and the basket as the ball goes through it are taken by the game's own renderer
# (src/proof/story.ts), and come here to be packed.
#
#   npm run dev                     in one window
#   python tools/art/story.py       in another, then open http://localhost:5173/?proof=story&take
#
# writes public/brand/story_{arena,man,net}.webp, and src/ui/storyShot.ts with where everything is and when. The
# pictures as taken stay in assets-src/blender/work/story, so `python tools/art/story.py --again` packs them anew
# without the page. Plain Python with numpy and Pillow.
import io
import json
import os
import sys

import numpy as np
from PIL import Image

import desk

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "public", "brand")
WORK = os.path.join(ROOT, "assets-src", "blender", "work", "story")
ACROSS = 8
SEATS = 560  # so many rows of the picture change when the people in the seats get up
SOFT = 10  # pixels over which a piece of the picture fades into the whole of it


def keep(name, picture):
    if name == "data":
        with open(os.path.join(WORK, "data.json"), "wb") as f:
            f.write(picture)
    else:
        Image.open(io.BytesIO(picture)).save(os.path.join(WORK, f"{name}.png"))


def load(name):
    return Image.open(os.path.join(WORK, f"{name}.png"))


def saved(picture, name, **how):
    path = os.path.join(OUT, f"story_{name}.webp")
    picture.save(path, method=6, **how)
    print(f"public/brand/story_{name}.webp: {picture.width} x {picture.height}, {os.path.getsize(path) / 1024:.0f} KB", flush=True)


def soft(piece):
    """A piece of the picture with its edges faded, so that it lies on the whole of it without a seam."""
    a = np.asarray(piece.convert("RGBA")).copy()
    high, wide = a.shape[:2]
    x = np.minimum(np.arange(wide), np.arange(wide)[::-1])
    y = np.minimum(np.arange(high), np.arange(high)[::-1])
    fade = np.clip(np.minimum(x[None, :], y[:, None]) / SOFT, 0, 1)
    a[..., 3] = (255 * fade * fade * (3 - 2 * fade) + 0.5).astype(np.uint8)
    return Image.fromarray(a)


def pack():
    with open(os.path.join(WORK, "data.json"), encoding="utf8") as f:
        data = json.load(f)
    wide, high = data["wide"], data["high"]
    # The place, and beside it the seats alone, twice, with everybody up.
    place = Image.new("RGB", (wide * 3, high))
    place.paste(load("arena0").convert("RGB"), (0, 0))
    for k in (1, 2):
        place.paste(load(f"arena{k}").convert("RGB").crop((0, 0, wide, SEATS)), (wide * k, 0))
    saved(place, "arena", quality=74)

    man, count = data["man"], len(data["track"])
    down = -(-count // ACROSS)
    sheet = Image.new("RGBA", (man["wide"] * ACROSS, man["high"] * down))
    for k in range(count):
        sheet.paste(load(f"man{k:02d}"), (man["wide"] * (k % ACROSS), man["high"] * (k // ACROSS)))
    saved(sheet, "man", quality=74, alpha_quality=80)

    net, nets = data["net"], len([f for f in os.listdir(WORK) if f.startswith("net")])
    row = Image.new("RGBA", (net["wide"] * nets, net["high"]))
    for k in range(nets):
        row.paste(soft(load(f"net{k:02d}")), (net["wide"] * k, 0))
    saved(row, "net", quality=66, alpha_quality=60)

    def share(x, y):
        return [round(100 * x / wide, 2), round(100 * y / high, 2)]

    shot = {
        "shape": round(wide / high, 4),
        "seats": round(100 * SEATS / high, 2),
        "man": {"across": ACROSS, "down": down, "size": share(man["wide"], man["high"]), "foot": round(100 * man["foot"], 1)},
        "net": {"count": nets, "every": round(net["every"], 4), "at": share(*net["at"]), "size": share(net["wide"], net["high"])},
        "runs": [round(t, 3) for t in data["runs"]],
        "holds": round(data["holds"], 3),
        "gone": round(data["gone"], 3),
        "scored": round(data["scored"], 3),
        "meter": {k: round(v, 4) for k, v in data["meter"].items()},
        "track": [[round(t["at"], 3), *share(*t["corner"])] for t in data["track"]],
        "flight": [[round(f["at"], 3), *share(*f["to"]), round(100 * f["size"] / wide, 2)] for f in data["flight"]],
    }
    lines = ",\n".join(f"  {k}: {json.dumps(v)}" for k, v in shot.items())
    with open(os.path.join(ROOT, "src", "ui", "storyShot.ts"), "w", encoding="utf8", newline="\n") as f:
        f.write(
            "// Where everything is in the first scene of the guide, and when: one real shot, as tools/art/story.py packed it.\n"
            "// Made by that script, and not by hand. Places and sizes are in hundredths of the picture's width and height,\n"
            "// and times in seconds from the picture the captain begins with.\n"
            f"export const SHOT = {{\n{lines},\n}} as const;\n"
        )
    print(f"src/ui/storyShot.ts: {count} pictures of the captain, {nets} of the net, score {data['score']}, grade {data['grade']}", flush=True)


if __name__ == "__main__":
    os.makedirs(WORK, exist_ok=True)
    if "--again" not in sys.argv:
        for f in os.listdir(WORK):
            os.remove(os.path.join(WORK, f))
        print(f"Open {desk.PAGE}/?proof=story&take", flush=True)
        names = [f"man{k:02d}" for k in range(80)] + [f"net{k:02d}" for k in range(40)] + ["arena0", "arena1", "arena2", "data"]
        desk.take(names, keep, last="data")
    pack()
