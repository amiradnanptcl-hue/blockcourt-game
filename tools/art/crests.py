# The crests of the eight teams, cut out of the sheets they were painted on (ASSETS.md says how), for
# the page where a team is chosen, the scoreboard and the arena's screen. Each stands in a square of its
# own with nothing round it. The same crests go on the shorts as well, in two tones: `badge` makes those
# for team_marks.py. Ordinary Python.
#
#   python tools/art/crests.py     writes public/brand/crest_<team>.webp
import os
from functools import cache

import numpy as np
from PIL import Image
from scipy.ndimage import binary_dilation, binary_erosion, binary_fill_holes, center_of_mass, distance_transform_edt, label

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SHEETS = os.path.join(ROOT, "assets-src", "crests")
OUT = os.path.join(ROOT, "public", "brand")
SIZE = 320  # pixels each way, on the page
ROOM = 6  # pixels of it left free all round
# In the order of src/sim/match/teams.ts: the sheet it is on, and its place there across and down, of how many.
CRESTS = {
    "dragons": ("sheet.png", 0, 0, 4, 2),
    "riptide": ("sheet.png", 1, 0, 4, 2),
    "cobras": ("sheet.png", 2, 0, 4, 2),
    "voltage": ("voltage.png", 0, 0, 1, 1),
    "rhinos": ("sheet.png", 0, 1, 4, 2),
    "frost": ("sheet.png", 1, 1, 4, 2),
    "flamingos": ("sheet.png", 2, 1, 4, 2),
    "ninjas": ("sheet.png", 3, 1, 4, 2),
}


@cache
def pieces(file):
    """A whole sheet: its colours, each separate thing on it by number, and where the middle of each is."""
    sheet = np.asarray(Image.open(os.path.join(SHEETS, file)).convert("RGB"), dtype=np.float32)
    # the ground is one flat grey, and all of it hangs together
    rim = np.concatenate([sheet[:8].reshape(-1, 3), sheet[-8:].reshape(-1, 3), sheet[:, :8].reshape(-1, 3), sheet[:, -8:].reshape(-1, 3)])
    bare, _ = label(np.abs(sheet - np.median(rim, axis=0)).max(axis=2) < 17)
    sizes = np.bincount(bare.ravel())
    sizes[0] = 0
    parts, _ = label(~binary_dilation(bare == np.argmax(sizes), iterations=2))
    sizes = np.bincount(parts.ravel())
    sizes[0] = 0
    big = np.nonzero(sizes > 260)[0]  # less than that is a speck of the ground's grain
    return sheet, parts, dict(zip(big.tolist(), center_of_mass(parts > 0, parts, big)))


def cut(name):
    """The crest at the size it was painted: its colours, and which dots are its own."""
    file, x, y, across, down = CRESTS[name]
    sheet, parts, middles = pieces(file)
    h, w = sheet.shape[0] / down, sheet.shape[1] / across
    # one may lean over into the next one's place, so each piece goes with the place its middle is in
    own = np.isin(parts, [n for n, (cy, cx) in middles.items() if cy // h == y and cx // w == x])
    assert own.any(), f"There is no {name} on its sheet"
    return sheet, own


def squared(cell, own, size, room):
    """The crest filling a square of `size`, but for `room` pixels all round: its colours, and how solid each dot is."""
    ys, xs = np.nonzero(own)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    side = max(y1 - y0, x1 - x0)
    pad = int(np.ceil(side * room / (size - 2 * room)))
    whole = side + 2 * pad
    colour, solid = np.zeros((whole, whole, 3), np.float32), np.zeros((whole, whole), np.float32)
    top, left = (whole - (y1 - y0)) // 2, (whole - (x1 - x0)) // 2
    colour[top : top + y1 - y0, left : left + x1 - x0] = cell[y0:y1, x0:x1]
    solid[top : top + y1 - y0, left : left + x1 - x0] = own[y0:y1, x0:x1]
    # what is outside takes the colour of the edge beside it, so that no grey creeps in when it is made small
    near = distance_transform_edt(solid < 0.5, return_distances=False, return_indices=True)
    return colour[near[0], near[1]], solid


def small(picture, size):
    layers = picture if picture.ndim == 3 else picture[:, :, None]
    done = [np.asarray(Image.fromarray(layers[:, :, n]).resize((size, size), Image.LANCZOS)) for n in range(layers.shape[2])]
    return np.dstack(done) if picture.ndim == 3 else done[0]


def badge(name, size):
    """The crest in two tones, `size` dots each way: which of them are its light parts, and which are any of it."""
    cell, own = cut(name)
    colour, solid = squared(cell, own, size, round(size * 0.05))
    whole = solid > 0.5
    # the white line round it belongs to a sheet, not to cloth
    edge = int(len(whole) * 0.016)
    body = binary_erosion(binary_fill_holes(whole), iterations=edge)
    light = colour @ np.array((0.3, 0.5, 0.2), np.float32)
    inside = light[body]
    return body & (light > (np.percentile(inside, 12) + np.percentile(inside, 88)) / 2), body


def main():
    whole = 0
    for name in CRESTS:
        colour, solid = squared(*cut(name), SIZE, ROOM)
        picture = np.dstack([small(colour, SIZE), small(solid, SIZE) * 255])
        path = os.path.join(OUT, f"crest_{name}.webp")
        Image.fromarray(np.clip(picture + 0.5, 0, 255).astype(np.uint8)).save(path, quality=86, method=6)
        whole += os.path.getsize(path)
        print(f"[art] crest_{name}.webp {os.path.getsize(path) / 1024:.0f} KB")
    print(f"[art] all eight {whole / 1024:.0f} KB")


if __name__ == "__main__":
    main()
