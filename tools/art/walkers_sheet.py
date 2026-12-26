# The people who walk past the street court and along the beach: cuts their photographs up
# (crowd_people.py says what was asked for) and puts each lot on a sheet of its own, fetched only by
# whoever plays there: public/models/street_walkers.webp and beach_walkers.webp.
#
#   python tools/art/walkers_sheet.py [--look]
#
# Everybody is caught in the middle of a stride. The game makes them walk by swinging each leg from
# the hip, so this also works out which part of the picture is whose leg and how far apart the feet
# are: src/render/walkersTable.ts. --look writes docs/art/walkers.jpg with those places drawn in.
#
# Plain Python with numpy, scipy and Pillow. The photographs are in assets-src/crowd2/raw.
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from crowd_sheet import RAW, ROOT, dye, figures, middle, pack, small, to_linear, to_srgb, trimmed

SCALE = 94  # dots to a metre
SHEETS = {"street": (1024, 512), "beach": (1024, 512)}
MODELS = os.path.join(ROOT, "public", "models")
TABLE = os.path.join(ROOT, "src", "render", "walkersTable.ts")
LOOK = os.path.join(ROOT, "docs", "art", "walkers.jpg")
# How tall the middle one of the walkers is as they stride along, and of those who sit on the ground.
WALKING = 1.68
SITTING = 0.90
# How high the hips are, as a share of how tall somebody is, and how far up the feet are told apart seen from in front.
HIP = 0.45
SIDE, FRONT, BACK, GROUND = 0, 1, 2, 3
# What is on each picture, row by row.
PLACES = {
    "street": [[SIDE] * 6, [SIDE] * 6, [SIDE] * 6, [FRONT] * 3 + [BACK] * 3],
    "beach": [[SIDE] * 6, [SIDE] * 6, [FRONT] * 3 + [BACK] * 3, [GROUND] * 6],
}
# A dress down to the ankles hides how somebody walks.
LEFT_OUT = {"beach": (1,), "street": ()}
# Something like a maker's name on a jacket: which figure, and the box it is in.
SCRUBBED = {"street": {20: (140, 126, 168, 148)}, "beach": {}}


def runs(line):
    """The stretches of a row that are solid: where each begins and ends."""
    edge = np.flatnonzero(np.diff(np.concatenate([[0], line.astype(np.int8), [0]])))
    return list(zip(edge[::2], edge[1::2]))


def legs(solid):
    """Seen from the side: how far from the left the two legs part, and where the foot behind and the foot in front stand."""
    h, w = solid.shape
    mask = solid > 0.5
    # A little over the ground there are two shins with daylight between them.
    gap = None
    for up in range(int(h * 0.05), int(h * 0.30)):
        r = runs(mask[h - 1 - up])
        for a, b in zip(r, r[1:]):
            if gap is None or b[0] - a[1] > gap[0]:
                gap = (b[0] - a[1], a[1], b[0], up)
    if gap is None:
        raise SystemExit("no daylight between the legs")
    _, left, right, up = gap
    # Followed up to where it closes.
    for y in range(up, int(h * 0.62)):
        free = [f for f in runs(~mask[h - 1 - y]) if f[1] > left and f[0] < right and f[0] > 0 and f[1] < w]
        if not free:
            break
        p, q = max(free, key=lambda f: min(f[1], right) - max(f[0], left))
        if q - p < 2:
            break
        left, right = p, q
    ground = [x for x in runs(mask[int(h * 0.965) :].max(axis=0)) if x[1] - x[0] > 2]
    rear, front = ground[0], ground[-1]
    return (left + right) / 2, (rear[0] + rear[1]) / 2, (front[0] + front[1]) / 2


def pink(colour):
    """Some of the cloth came out redder than it was asked for. It is made as magenta as the rest, so that it takes a dye too."""
    r, g, b = colour[..., 0], colour[..., 1], colour[..., 2]
    red = np.clip(((r - g) / np.maximum(r, 1e-3) - 0.70) / 0.12, 0, 1) * np.clip((b - 1.2 * g) / 0.01, 0, 1) * np.clip((r - 0.08) / 0.05, 0, 1)
    return np.dstack([r, g, np.maximum(b, r * 0.92 * red)])


def cut(place):
    """Everybody on one picture at the size they have on the sheet, with what the game needs to know to make them walk."""
    kinds = PLACES[place]
    found = figures(os.path.join(RAW, f"walk_{place}.png"), [len(row) for row in kinds])
    for i, (x0, y0, x1, y1) in SCRUBBED[place].items():
        colour = found[i][0]
        patch = colour[y0:y1, x0:x1]
        # Each dot of it that is not the cloth's colour takes the cloth's from beside it.
        plain = np.median(patch.reshape(-1, 3), axis=0)
        odd = np.abs(patch[..., 1] - plain[1]) > 0.03
        patch[odd] = plain
    out, at = [], 0
    for row in kinds:
        mine = [trimmed(dye(pink(f[0]), f[1]), f[1]) for f in found[at : at + len(row)]]
        usual = np.median([f[1].shape[0] for f, k in zip(mine, row) if k == row[0]])
        dots = SCALE * (SITTING if row[0] == GROUND else WALKING) / usual
        for k, ((colour, solid), kind) in enumerate(zip(mine, row)):
            if at + k in LEFT_OUT[place]:
                continue
            a = small(colour, solid, dots)
            h, w = a.shape[:2]
            if kind == SIDE:
                part, rear, front = legs(a[..., 3])
                up = h * HIP
            else:
                part = rear = front = middle(a[..., 3], kind == GROUND)
                up = 0 if kind == GROUND else h * HIP
            out.append({"kind": kind, "picture": a, "part": round(part), "up": round(up), "middle": (rear + front) / 2, "reach": (front - rear) / 2})
        at += len(row)
    return out


def main():
    bytes_, lines, looks = {}, [], []
    for place, size in SHEETS.items():
        people = cut(place)
        places = pack({i: (p["picture"].shape[1], p["picture"].shape[0]) for i, p in enumerate(people)}, size)
        sheet = np.zeros((size[1], size[0], 4), dtype=np.float32)
        for i, p in enumerate(people):
            x, y = places[i]
            h, w = p["picture"].shape[:2]
            sheet[y : y + h, x : x + w] = p["picture"]
        path = os.path.join(MODELS, f"{place}_walkers.webp")
        Image.fromarray((sheet * 255 + 0.5).astype(np.uint8)).save(path, "WEBP", quality=84, alpha_quality=80, method=6, exact=False, use_sharp_yuv=True)
        bytes_[place] = os.path.getsize(path)
        print(f"{os.path.relpath(path, ROOT)}: {size[0]} x {size[1]}, {bytes_[place] / 1024:.0f} KB")
        lines.append(f"  {place}: [")
        for i, p in enumerate(people):
            h, w = p["picture"].shape[:2]
            lines.append(f"    [{p['kind']}, {places[i][0]}, {places[i][1]}, {w}, {h}, {p['part']}, {p['up']}, {p['middle']:.1f}, {p['reach']:.1f}],")
        lines.append("  ],")
        if "--look" in sys.argv:
            light = to_linear(sheet[..., :3])
            key = np.maximum(np.minimum(light[..., 0], light[..., 2]) - light[..., 1], 0)[..., None]
            colour = light - key * np.array([1, 0, 1]) + key * 1.16 * np.array([0.10, 0.20, 0.42])
            solid = sheet[..., 3:]
            im = Image.fromarray((to_srgb(np.clip(colour, 0, 1) * solid + np.array([0.33, 0.31, 0.28]) * (1 - solid)) * 255).astype(np.uint8)).resize((size[0] * 2, size[1] * 2), Image.LANCZOS)
            d = ImageDraw.Draw(im)
            for i, p in enumerate(people):
                if p["kind"] == GROUND:
                    continue
                x, y = places[i]
                h, w = p["picture"].shape[:2]
                top, foot = 2 * (y + h - p["up"]), 2 * (y + h)
                d.line((2 * x, top, 2 * (x + w), top), fill="#ff2a86")
                d.line((2 * (x + p["part"]), top, 2 * (x + p["part"]), foot), fill="#ffffff")
                for sign, ink in ((-1, "#ffe04a"), (1, "#7dff6a")):
                    at = 2 * (x + p["middle"] + sign * p["reach"])
                    d.line((at, foot - 14, at, foot), fill=ink, width=3)
            looks.append(im)
    with open(TABLE, "w", encoding="utf-8", newline="\n") as f:
        sizes = ", ".join(f"{k}: [{w}, {h}]" for k, (w, h) in SHEETS.items())
        f.write(
            "// Where everybody who walks past is on their sheets (public/models/street_walkers.webp and\n"
            "// beach_walkers.webp). Written by tools/art/walkers_sheet.py together with them: do not change it by hand.\n\n"
            "/** Dots to a metre. */\n"
            f"export const SCALE = {SCALE};\n"
            "/** Dots across and down. */\n"
            f"export const SHEETS = {{ {sizes} }} as const;\n"
            "/** The sizes of the files. A test holds them together. */\n"
            f"export const BYTES = {{ street: {bytes_['street']}, beach: {bytes_['beach']} }} as const;\n"
            "/**\n"
            " * A line for each of them, in dots: what they do (0 walks to the right, 1 comes towards us, 2 goes away\n"
            " * from us, 3 sits on the ground), then left, top, width and height on the sheet, how far from the left\n"
            " * edge one leg ends and the other begins, how high the hips are, how far from the left the middle between\n"
            " * the feet is, and how far each foot is from there.\n"
            " */\n"
            "// prettier-ignore\n"
            "export const WALKERS: { readonly [place in \"street\" | \"beach\"]: readonly (readonly number[])[] } = {\n" + "\n".join(lines) + "\n};\n"
        )
    if looks:
        both = Image.new("RGB", (max(i.width for i in looks), sum(i.height for i in looks)))
        y = 0
        for im in looks:
            both.paste(im, (0, y))
            y += im.height
        both.save(LOOK, quality=86)
        print(os.path.relpath(LOOK, ROOT))


if __name__ == "__main__":
    main()
