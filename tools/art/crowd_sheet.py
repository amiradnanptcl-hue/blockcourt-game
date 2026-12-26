# Cuts the photographs of the crowd up (crowd_people.py says who they are) and puts every figure on
# one sheet for the game: public/models/arena_crowd.webp. Where each figure is on it, and where its feet
# are, goes into src/render/crowdTable.ts.
#
#   python tools/art/crowd_sheet.py [--look]
#
# --look also writes docs/art/arena_crowd.jpg, the sheet on the arena's dark blue with the shirts in
# the colours a home crowd wears, so that it can be judged.
#
# Plain Python with numpy, scipy and Pillow. The photographs are in assets-src/crowd2/raw.
import os
import sys
from multiprocessing import Pool

import numpy as np
from PIL import Image
from scipy import ndimage

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from crowd_people import FANS, SITTING, STANDING

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
RAW = os.path.join(ROOT, "assets-src", "crowd2", "raw")
OUT = os.path.join(ROOT, "public", "models", "arena_crowd.webp")
TABLE = os.path.join(ROOT, "src", "render", "crowdTable.ts")
LOOK = os.path.join(ROOT, "docs", "art", "arena_crowd.jpg")

SCALE = 83  # dots to a metre
# How tall somebody is who sits up on a seat 44 cm high, against how tall they are on their feet.
SEATED = 0.772
SHEET = (2048, 2048)
GAP = 2  # clear dots between one figure and the next
POSES = SITTING + STANDING
# The two in suits have their own poses. For each of ours, which of theirs is shown in its place:
# which row (0 sitting, 1 standing) and which figure from the left. The woman's follow the man's.
SUIT_POSES = {"watch": (0, 0), "lean": (0, 1), "talk": (0, 0), "own": (0, 1), "clap_open": (0, 0), "clap_shut": (0, 0), "roar": (1, 1), "over": (1, 2), "head": (1, 0), "tense": (1, 0), "clap_up": (1, 2)}
SUIT_TALL = (1.84, 1.70)


def to_linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def cut_out(path):
    """The picture without its green: linear colour, and how solid each dot is."""
    c = np.asarray(Image.open(path).convert("RGB"), dtype=np.float32) / 255
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    over = g - np.maximum(r, b)
    share = over / np.maximum(g, 1e-3)
    green = np.clip((share - 0.12) / 0.32, 0, 1) * np.clip((over - 0.015) / 0.03, 0, 1)
    solid = 1 - green
    # What is left of the green in an edge, or thrown on to somebody by the box they sit on, goes.
    c = np.dstack([r, np.minimum(g, np.maximum(r, b) * 0.98), b])
    return to_linear(c), solid


# How bright the cloth that is to be dyed is where the light falls full on it: the same for everybody.
CLOTH = 0.74


def dye(colour, solid):
    """Makes the magenta cloth one pure key colour, as bright as the light on it, so that nothing of it is left when the game dyes it."""
    r, g, b = colour[..., 0], colour[..., 1], colour[..., 2]
    share = (np.minimum(r, b) - g) / np.maximum(np.maximum(r, b), 0.012)
    cloth = np.clip((share - 0.10) / 0.22, 0, 1)
    cloth = cloth * cloth * (3 - 2 * cloth)
    light = np.maximum(0.55 * r + 0.45 * b - 0.3 * g, 0)
    full = light[(cloth > 0.9) & (solid > 0.9)]
    if full.size < 400:
        return colour
    light = light * CLOTH / np.percentile(full, 88)
    key = np.dstack([light, np.zeros_like(light), light])
    return colour * (1 - cloth[..., None]) + np.minimum(key, 0.98) * cloth[..., None]


def figures(path, rows):
    """Every figure of a picture, row after row from the left: its box, and the matte with nothing of its neighbours in it."""
    colour, solid = cut_out(path)
    lab, n = ndimage.label(ndimage.binary_dilation(ndimage.binary_opening(solid > 0.5), iterations=3))
    size = ndimage.sum(solid > 0.5, lab, range(1, n + 1))
    boxes = ndimage.find_objects(lab)
    big = sorted((i for i in range(n) if size[i] > 6000), key=lambda i: boxes[i][0].stop)
    if len(big) != sum(rows):
        raise SystemExit(f"{path}: {len(big)} figures found, and there should be {sum(rows)}.")
    found, at = [], 0
    for many in rows:
        for i in sorted(big[at : at + many], key=lambda i: boxes[i][1].start):
            ys, xs = boxes[i]
            # Small loose pieces, a snack in the air or a hand, belong to whoever they are nearest to.
            ys, xs = slice(max(0, ys.start - 4), ys.stop + 4), slice(max(0, xs.start - 4), xs.stop + 4)
            own = (lab[ys, xs] == i + 1) | (lab[ys, xs] == 0)
            found.append((colour[ys, xs], solid[ys, xs] * own))
        at += many
    return found


def trimmed(colour, solid):
    ys, xs = np.nonzero(solid > 0.5)
    y, x = slice(ys.min(), ys.max() + 1), slice(xs.min(), xs.max() + 1)
    return colour[y, x], solid[y, x]


def middle(solid, sits):
    """Where the person's middle is, from the left: between the knees and the seat of one who sits, and between the feet of one who stands."""
    h = solid.shape[0]
    part = solid[int(h * 0.55) :] if sits else solid[int(h * 0.90) :]
    xs = np.nonzero(part.max(axis=0) > 0.5)[0]
    return (xs[0] + xs[-1] + 1) / 2


def small(colour, solid, dots):
    """A figure at the size it has on the sheet, `dots` of the sheet to one of the photograph. Colour is averaged as light and by how solid it is, so edges stay clean."""
    h, w = solid.shape
    size = (max(2, round(w * dots)), max(2, round(h * dots)))
    shrink = lambda a: np.asarray(Image.fromarray(a.astype(np.float32)).resize(size, Image.LANCZOS, reducing_gap=None))
    a = np.clip(shrink(solid), 0, 1)
    c = np.dstack([shrink(colour[..., i] * solid) for i in range(3)]) / np.maximum(a, 1e-3)[..., None]
    c = to_srgb(c)
    # Every edge's colour is carried out into the clear part, so that nothing dark creeps in when the sheet is shrunk.
    at = ndimage.distance_transform_edt(a < 0.6, return_distances=False, return_indices=True)
    c = c[tuple(at)]
    soft = ndimage.gaussian_filter(c, (0.8, 0.8, 0))
    return np.clip(np.dstack([c + 0.45 * (c - soft), a]), 0, 1)


def person(one):
    """The twenty-two figures of one of them, small, each with where its middle is."""
    found = figures(os.path.join(RAW, one["name"] + ".png"), (6, 6, 5, 5))
    found = [trimmed(dye(*f), f[1]) for f in found]
    tall = SCALE * (one["tall"] + 0.03)
    out = {}
    for k, (colour, solid) in enumerate(found):
        # The rows are not all painted at the same size. In each there is one picture that says how large it is: the one
        # who only sits and watches, and the one who only stands and watches.
        if k < 12:
            pose, turned = SITTING[k % 6], k // 6
            dots = tall * SEATED / found[6 * turned][1].shape[0]
        else:
            pose, turned = STANDING[(k - 12) % 5], (k - 12) // 5
            dots = tall / found[12 + 5 * turned + STANDING.index("tense")][1].shape[0]
        out[pose, turned] = (small(colour, solid, dots), middle(solid, k < 12) * dots)
    return out


def suits():
    """The man and the woman in suits, in the poses they have."""
    found = [trimmed(*f) for f in figures(os.path.join(RAW, "suits.png"), (4, 4, 6, 6))]
    both = []
    for who, tall in enumerate(SUIT_TALL):
        out = {}
        for turned in (0, 1):
            dots = SCALE * (tall + 0.03) * SEATED / found[4 * turned + 2 * who][1].shape[0]
            for k in range(2):
                colour, solid = found[4 * turned + 2 * who + k]
                out[0, k, turned] = (small(colour, solid, dots), middle(solid, True) * dots)
            dots = SCALE * (tall + 0.03) / found[8 + 6 * turned + 3 * who][1].shape[0]
            for k in range(3):
                colour, solid = found[8 + 6 * turned + 3 * who + k]
                out[1, k, turned] = (small(colour, solid, dots), middle(solid, False) * dots)
        both.append(out)
    return both


def pack(boxes, size):
    """Finds each box a place, the tallest first: as far up as it will go, and then as far left."""
    wide, high = size
    line = [0] * wide  # how far down the sheet is taken, for each dot across
    places = {}
    for name, (w, h) in sorted(boxes.items(), key=lambda b: (-b[1][1], -b[1][0], str(b[0]))):
        w, h = w + 2 * GAP, h + 2 * GAP
        best = None
        x = 0
        while x + w <= wide:
            y = max(line[x : x + w])
            if best is None or y < best[1]:
                best = (x, y)
            x += 4
        x, y = best
        if y + h > high:
            raise SystemExit(f"No room for {name}: the sheet is full at {y} of {high}.")
        line[x : x + w] = [y + h] * w
        places[name] = (x + GAP, y + GAP)
    print(f"  {sum(w * h for w, h in boxes.values()) / (wide * high):.0%} of {wide} x {high} used, down to {max(line)}")
    return places


def main():
    with Pool(4) as pool:
        people = pool.map(person, FANS)
    dressed = suits()
    pieces = {}
    for i, one in enumerate(people):
        for (pose, turned), figure in one.items():
            pieces["fan", i, POSES.index(pose), turned] = figure
    for i, one in enumerate(dressed):
        for key, figure in one.items():
            pieces[("suit", i, *key)] = figure
    places = pack({name: (a.shape[1], a.shape[0]) for name, (a, _) in pieces.items()}, SHEET)
    sheet = np.zeros((SHEET[1], SHEET[0], 4), dtype=np.float32)
    for name, (a, _) in pieces.items():
        x, y = places[name]
        sheet[y : y + a.shape[0], x : x + a.shape[1]] = a

    picture = Image.fromarray((sheet * 255 + 0.5).astype(np.uint8))
    picture.save(OUT, "WEBP", quality=74, alpha_quality=70, method=6, exact=False)
    bytes_ = os.path.getsize(OUT)
    print(f"{os.path.relpath(OUT, ROOT)}: {SHEET[0]} x {SHEET[1]}, {bytes_ / 1024:.0f} KB")

    row = lambda name: (*places[name], pieces[name][0].shape[1], pieces[name][0].shape[0], round(pieces[name][1]))
    lines = []
    for i, one in enumerate(FANS):
        lines.append(f"  // {one['who']}")
        lines += [f"  {', '.join(str(v) for v in row(('fan', i, k, 0)) + row(('fan', i, k, 1)))}," for k in range(len(POSES))]
    for i, who in enumerate(("the man in a suit", "the woman in a suit")):
        lines.append(f"  // {who}")
        lines += [f"  {', '.join(str(v) for v in row(('suit', i, *SUIT_POSES[pose], 0)) + row(('suit', i, *SUIT_POSES[pose], 1)))}," for pose in POSES]
    with open(TABLE, "w", encoding="utf-8", newline="\n") as f:
        f.write(
            "// Where every figure of the crowd is on its sheet (public/models/arena_crowd.webp). Written by\n"
            "// tools/art/crowd_sheet.py together with the sheet: do not change it by hand.\n\n"
            "/** Dots to a metre. */\n"
            f"export const SCALE = {SCALE};\n"
            "/** Dots across and down. */\n"
            f"export const SHEET = [{SHEET[0]}, {SHEET[1]}] as const;\n"
            "/** The size of the sheet's file. A test holds the two together. */\n"
            f"export const BYTES = {bytes_};\n"
            "/** What each of them can be seen doing, in the order of the lines below: six sitting, then five on their feet. */\n"
            f"export const POSES = {str(list(POSES)).replace(chr(39), chr(34))} as const;\n"
            "/** How many of them there are for either side, and then the two in suits. */\n"
            f"export const FANS = {len(FANS)};\n"
            f"export const SUITS = {len(dressed)};\n"
            "/**\n"
            " * One line for each thing one of them does: first seen from the front, then with the body turned\n"
            " * towards the right of the picture. Each is left, top, width and height on the sheet, and how far from\n"
            " * its left edge the middle of the person is, all in dots. The feet are at the bottom edge.\n"
            " */\n"
            "// prettier-ignore\n"
            "export const FIGURES: readonly number[] = [\n" + "\n".join(lines) + "\n];\n"
        )
    print(f"{os.path.relpath(TABLE, ROOT)}: {len(lines)} lines")

    if "--look" in sys.argv:
        back = np.asarray(Image.open(OUT).convert("RGBA"), dtype=np.float32) / 255
        light = to_linear(back[..., :3])
        key = np.maximum(np.minimum(light[..., 0], light[..., 2]) - light[..., 1], 0)[..., None]
        wear = np.array([[0.95, 0.13, 0.005], [0.8, 0.77, 0.7], [0.02, 0.04, 0.09]])
        shirts = np.zeros((*back.shape[:2], 3), dtype=np.float32)
        for name, (a, _) in pieces.items():
            x, y = places[name]
            shirts[y : y + a.shape[0], x : x + a.shape[1]] = wear[(name[1] * 2 + 1) % 3]
        colour = light - key * np.array([1, 0, 1]) + key * 1.16 * shirts
        solid = back[..., 3:]
        out = np.clip(colour, 0, 1) * solid + np.array([0.012, 0.022, 0.045]) * (1 - solid)
        Image.fromarray((to_srgb(out) * 255).astype(np.uint8)).resize((1400, 1400), Image.LANCZOS).save(LOOK, quality=86)
        print(os.path.relpath(LOOK, ROOT))


if __name__ == "__main__":
    main()
