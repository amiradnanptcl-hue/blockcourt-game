# The pictures of what stands round the street court.
#
#   street_sheet.webp   every front, shop, car and sign on one sheet. How solid a dot is says how much
#                       light it gives off itself: a lit window, a lamp, the inside of a shop.
#   street_cut.webp     what has holes in it: fire escapes, railings, leaves, washing on a line.
#   street_wall.webp    the painting on the brick wall
#   street_wire.webp    a hand's breadth of chain-link, which repeats
#   street_ground.webp  the grain of the asphalt, of the pavement, and of stains, one in each colour
#
#   python tools/art/street_sheet.py [--look]
#
# The fronts, the shops, the painting and the three cars were made for this project with an image
# model (see ASSETS.md): invented places with no names in them. They are cut out, cleaned and lit
# here. The signs are lettered here in Big Shoulders, with plain words or names of our own, and the
# ATOSHI logo is laid on from tools/art/brand.py. The grain is ambientCG's (CC0, see SOURCES.md).
#
# Plain Python with numpy, scipy and Pillow. tools/art/street_set.py then builds the set with them: it
# finds each piece of the sheets through the list this leaves in assets-src/blender/work.
import json
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import binary_dilation, distance_transform_edt, gaussian_filter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import brand
from arena_paint import face, word
from beach_paint import ACG, LOOK, OUT, ROOT, ramp, rgb, step, to_linear, to_srgb

WORK = os.path.join(ROOT, "assets-src", "blender", "work")
RAW = os.path.join(ROOT, "assets-src", "street2", "raw")
SHEET, CUT = (2048, 2048), (1024, 384)
FRONT, SHOP = (336, 672), (456, 228)
GAP = 4  # dots of its own edge that each piece is carried on by, so that a smaller copy does not mix two of them
FINE = 4

GOLD, ORANGE, PINK, COBALT, TEAL, NAVY, CREAM = "#ffc21f", "#fc6812", "#ff3d86", "#1f55d8", "#25b9b4", "#141c4a", "#fff1d8"


# ---- small tools ---------------------------------------------------------------------------


def numbers(im):
    return np.asarray(im.convert("RGB"), dtype=np.float32) / 255


def grey(a):
    return a @ np.array([0.3, 0.59, 0.11], dtype=np.float32)


def picture(a):
    return Image.fromarray(np.uint8(np.clip(a, 0, 1) * 255 + 0.5))


def raw(name):
    return Image.open(os.path.join(RAW, f"{name}.png")).convert("RGB")


def to_size(a, w, h):
    """In linear light, so that thin bright things keep their brightness."""
    lin = to_linear(a) if a.ndim == 3 else a
    planes = [Image.fromarray(lin[:, :, k].astype(np.float32)) for k in range(3)] if a.ndim == 3 else [Image.fromarray(lin.astype(np.float32))]
    out = [np.asarray(p.resize((w, h), Image.LANCZOS), dtype=np.float32) for p in planes]
    return np.clip(to_srgb(np.dstack(out)), 0, 1) if a.ndim == 3 else np.clip(out[0], 0, 1)


def shape(w, h, draw):
    """A white shape on nothing, from 0 to 1, drawn many times larger so that its edges are soft."""
    im = Image.new("L", (w * FINE, h * FINE), 0)
    draw(ImageDraw.Draw(im), FINE)
    return np.asarray(im.resize((w, h), Image.LANCZOS), dtype=np.float32) / 255


def box(w, h, x0, y0, x1, y1, r=0):
    return shape(w, h, lambda d, k: d.rounded_rectangle((x0 * k, y0 * k, x1 * k - 1, y1 * k - 1), r * k, fill=255))


def over(a, m, colour):
    c = rgb(colour) if isinstance(colour, str) else colour
    return a * (1 - m[:, :, None]) + c * m[:, :, None]


def flat(w, h, colour):
    return np.broadcast_to(rgb(colour), (h, w, 3)).astype(np.float32).copy()


def cloud(w, h, sigma, seed):
    n = gaussian_filter(np.random.default_rng(seed).standard_normal((h, w)).astype(np.float32), sigma, mode="wrap")
    return (n - n.mean()) / (n.std() + 1e-9)


def letters(text, high, w, h, x=None, y=None, spacing=0.05, widest=None):
    """A mask of `text`, `high` dots tall, in the middle of w by h unless told where, and no wider than told."""
    ink = word(text, high, spacing)
    if widest and ink.width > widest:
        ink = ink.resize((widest, high), Image.LANCZOS)
    page = Image.new("L", (w, h), 0)
    page.paste(ink, (round((w - ink.width) / 2 if x is None else x), round((h - ink.height) / 2 if y is None else y)))
    return np.asarray(page, dtype=np.float32) / 255


def lettering(text, cap, w, h, middle, foot, spacing=0.08, widest=None):
    """A mask of `text` standing on a line, its capitals `cap` dots tall, so that two words are always the same size."""
    font = face(400)
    tall = font.getbbox("H", anchor="ls")
    k = cap / -tall[1]
    x, places = 0.0, []
    for c in text:
        places.append((c, x))
        x += font.getlength(c) + spacing * -tall[1]
    page = Image.new("L", (round(x) + 200, 900), 0)
    d = ImageDraw.Draw(page)
    for c, at in places:
        d.text((100 + at, 550), c, font=font, fill=255, anchor="ls")
    left, _, right, _ = page.getbbox()
    wide = (right - left) * k
    kx = k * min(1.0, (widest or wide) / wide)
    small = page.crop((left, 0, right, 900)).resize((max(1, round((right - left) * kx)), round(900 * k)), Image.LANCZOS)
    out = Image.new("L", (w, h), 0)
    out.paste(small, (round(middle - small.width / 2), round(foot - 550 * k)))
    return np.asarray(out, dtype=np.float32) / 255


def grown(m, by):
    im = Image.fromarray(np.uint8(np.clip(m, 0, 1) * 255))
    return np.asarray(im.filter(ImageFilter.MaxFilter(2 * by + 1)).filter(ImageFilter.GaussianBlur(0.6)), dtype=np.float32) / 255


def material(name, tiles, w, h, detail=1.0):
    """A photographed surface as a pale, even grey that any colour can be laid on: `tiles` of it across."""
    folder = os.path.join(ACG, name)
    a = to_linear(numbers(Image.open(os.path.join(folder, f"{name}_1K-JPG_Color.jpg"))))
    n = a.shape[0]
    g = grey(a)
    g = g / gaussian_filter(g, n / 7, mode="wrap")
    big = np.tile(g, (math.ceil(tiles * h / w), math.ceil(tiles)))[: round(tiles * n * h / w), : round(tiles * n)]
    out = np.asarray(Image.fromarray(big.astype(np.float32)).resize((w, h), Image.LANCZOS), dtype=np.float32)
    return np.dstack([to_srgb(np.clip(0.62 * (1 + (out - 1) * detail), 0, 1))] * 3)


# ---- cutting the source pictures -------------------------------------------------------------


def lines(a, axis, least=0.7):
    """Where the thin magenta lines between the parts of a picture run, as (from, to) in dots."""
    pink = (a[:, :, 0] > 0.75) & (a[:, :, 2] > 0.75) & (a[:, :, 1] < 0.35)
    on = pink.mean(axis=axis) > least
    out, start = [], None
    for i, v in enumerate(list(on) + [False]):
        if v and start is None:
            start = i
        if not v and start is not None:
            out.append((start, i))
            start = None
    return out


def between(runs, size):
    edges = [0] + [v for r in runs for v in r] + [size]
    return [(a, b) for a, b in zip(edges[0::2], edges[1::2]) if b - a > size * 0.1]


def cells(name):
    """The parts of a sheet of rows, each row cut where its own lines are."""
    a = numbers(raw(name))
    h, w = a.shape[:2]
    out = []
    for y0, y1 in between(lines(a, 1), h):
        for x0, x1 in between(lines(a[y0:y1], 0), w):
            out.append(a[y0 + 4 : y1 - 4, x0 + 4 : x1 - 4])
    return out


# The windows with a lamp on, front by front: left, top, right and foot, as shares of the front.
LAMPS_ON = (
    ((0.30, 0.17, 0.46, 0.31), (0.79, 0.385, 0.95, 0.53), (0.55, 0.82, 0.71, 0.975)),
    ((0.54, 0.16, 0.71, 0.315), (0.07, 0.60, 0.225, 0.75), (0.785, 0.82, 0.95, 0.97)),
    ((0.52, 0.125, 0.715, 0.305), (0.05, 0.585, 0.245, 0.76), (0.52, 0.81, 0.715, 0.985)),
    ((0.05, 0.15, 0.32, 0.31), (0.375, 0.38, 0.65, 0.535), (0.375, 0.605, 0.65, 0.755), (0.05, 0.83, 0.32, 0.98)),
    ((0.43, 0.155, 0.575, 0.31), (0.735, 0.635, 0.885, 0.78)),
    ((0.435, 0.16, 0.59, 0.31), (0.755, 0.63, 0.915, 0.78)),
    ((0.31, 0.145, 0.46, 0.305), (0.31, 0.63, 0.46, 0.78)),
    ((0.30, 0.14, 0.46, 0.30), (0.79, 0.385, 0.95, 0.54), (0.54, 0.625, 0.71, 0.775)),
)


def fronts():
    """The eight upper fronts, with what light their windows give."""
    out = []
    for k, a in enumerate(cells("fronts")):
        a = to_size(a, *FRONT)
        w, h = FRONT
        light = np.zeros((h, w), dtype=np.float32)
        g = grey(a)
        warm = a[:, :, 0] - a[:, :, 2]
        for x0, y0, x1, y1 in LAMPS_ON[k]:
            here = np.zeros((h, w), dtype=np.float32)
            here[round(y0 * h) : round(y1 * h), round(x0 * w) : round(x1 * w)] = 1
            here = gaussian_filter(here, 1.2)
            light = np.maximum(light, here * step(0.16, 0.44, g) * step(0.05, 0.22, warm))
        # what is behind a lamp is lit by it: warmer and lighter than the picture had it
        glow = gaussian_filter(light, 3)
        a = np.clip(a * (1 + 0.45 * light[:, :, None]) + glow[:, :, None] * np.array([0.10, 0.055, 0.015], dtype=np.float32), 0, 1)
        # a little more colour than an overcast day has
        a = np.clip(g[:, :, None] * -0.16 + a * 1.16, 0, 1)
        out.append((a, np.clip(light, 0, 1)))
    return out


# What each shop is called, the colour it is written in, and where its board is: top and foot. The words
# stand clear of the lamps: the middle of each, and how wide it may be, as shares of the shop.
SHOPS = (
    ((("Corner Fresh", 0.62, 0.50),), CREAM, (0.045, 0.215)),
    ((("Hot Slice", 0.445, 0.31),), CREAM, (0.04, 0.22)),
    ((("Sharp Fades", 0.545, 0.44),), GOLD, (0.04, 0.215)),
    ((("Spin Cycle", 0.52, 0.41),), "#ffffff", (0.045, 0.215)),
    ((("Sole &", 0.375, 0.22), ("Vinyl", 0.64, 0.22)), "#ffffff", (0.03, 0.19)),
    ((("Buzzer", 0.392, 0.24), ("Diner", 0.665, 0.21)), "#c81e2b", (0.03, 0.2)),
    ((), None, None),
    ((("Half Time Coffee", 0.55, 0.37),), CREAM, (0.04, 0.2)),
)


def shops():
    out = []
    for k, a in enumerate(cells("shops")):
        w, h = SHOP
        # the line between two shops, where it bends round a corner
        pink = np.minimum(a[:, :, 0], a[:, :, 2]) - a[:, :, 1] > 0.4
        pink[round(0.05 * a.shape[0]) :] = False
        at = distance_transform_edt(binary_dilation(pink, iterations=3), return_distances=False, return_indices=True)
        a = a[at[0], at[1]]
        a = to_size(a, w, h)
        words, ink, where = SHOPS[k]
        for text, middle, widest in words:
            y0, y1 = (round(v * h) for v in where)
            m = lettering(text, (y1 - y0) * 0.60, w, h, middle * w, y0 + (y1 - y0) * 0.80, widest=widest * w)
            # it is painted on the board: the lamps' pools and the wear go over it as well
            g = grey(a)
            lit = gaussian_filter(g, 2.0) / max(1e-3, float(np.median(g[y0:y1, round(0.08 * w) : round(0.92 * w)])))
            shade = np.roll(m, (1, 1), axis=(0, 1))
            a = a * (1 - 0.55 * np.clip(shade - m, 0, 1)[:, :, None])
            a = over(a, m * 0.96, np.clip(rgb(ink)[None, None] * np.clip(0.62 + 0.38 * lit, 0.55, 1.25)[:, :, None], 0, 1))
        g = grey(a)
        # the picture was painted at dusk with its own lamps on: what is bright in it is its own light
        light = 0.30 + 0.70 * step(0.16, 0.62, gaussian_filter(g, 0.8))
        foot = step(0.93, 1.0, (np.arange(h) + 0.5) / h)[:, None]
        light = light * (1 - 0.7 * foot)
        if not words:  # a shutter that is down has nothing behind it
            light = light * (0.35 + 0.65 * step(0.73, 0.78, (np.arange(w) + 0.5) / w)[None])
        a = np.clip(g[:, :, None] * -0.10 + a * 1.18, 0, 1)
        out.append((a, np.clip(light, 0, 1)))
    return out


def cars():
    """Three cars, each from the side with its nose to the left, from the front and from behind. Magenta becomes nothing, or dark glass."""
    a = numbers(raw("cars"))
    pink = np.clip(np.minimum(a[:, :, 0], a[:, :, 2]) - a[:, :, 1], 0, 1)
    clear = step(0.72, 0.95, pink)
    solid = 1 - clear
    out = {}
    h, w = solid.shape
    rows = ((0.10, 0.33), (0.38, 0.62), (0.66, 0.95))
    columns = ((0.0, 0.515), (0.515, 0.755), (0.755, 1.0))
    for name, (ya, yb) in zip(("cab", "car", "van"), rows):
        y0, y1 = round(ya * h), round(yb * h)
        spans = []
        for xa, xb in columns:
            on = solid[y0:y1, round(xa * w) : round(xb * w)] > 0.5
            ys, xs = np.where(on)
            spans.append((round(xa * w) + int(xs.min()), y0 + int(ys.min()), round(xa * w) + int(xs.max()) + 1, y0 + int(ys.max()) + 1))
        for part, (x0, t, x1, b) in zip(("side", "nose", "tail"), spans):
            c, m, p = a[t:b, x0:x1].copy(), solid[t:b, x0:x1], pink[t:b, x0:x1]
            hh, ww = m.shape
            # what is seen through the windows: the street's own light in dark glass
            inside = np.zeros_like(m)
            fill = distance_transform_edt(m > 0.5) == 0
            # nothing that touches the outside is glass
            edge = np.zeros_like(fill)
            edge[0], edge[-1], edge[:, 0], edge[:, -1] = fill[0], fill[-1], fill[:, 0], fill[:, -1]
            for _ in range(4000):
                more = binary_dilation(edge, iterations=24, mask=fill)
                if (more == edge).all():
                    break
                edge = more
            inside[fill & ~edge] = 1
            outside = np.clip(gaussian_filter(edge.astype(np.float32), 1.0) * 1.2, 0, 1)
            veil = step(0.05, 0.24, p) * (1 - outside)
            glass = np.linspace(0.42, 0.13, hh, dtype=np.float32)[:, None, None] * np.array([0.72, 0.82, 1.0], dtype=np.float32)
            c = np.clip(c - p[:, :, None] * np.array([1, 0, 1], dtype=np.float32), 0, 1)  # what it had caught of the magenta
            c = c * (1 - veil[:, :, None]) + glass * veil[:, :, None]
            m = np.maximum(m, inside)
            if name == "car":  # in a pale grey, so that it can be painted any colour
                g, paint = grey(c), step(0.03, 0.12, c[:, :, 2] - c[:, :, 0]) * (1 - veil)
                c = over(c, paint, np.clip(0.30 + 1.9 * g, 0, 0.95)[:, :, None] * np.ones(3, dtype=np.float32))
            # an edge half way to magenta takes the colour next to it
            far, at = distance_transform_edt(m < 0.92, return_indices=True)
            c = c[at[0], at[1]]
            out[f"{name}_{part}"] = (c, m)
    return out


# ---- what is painted here ------------------------------------------------------------------


def door():
    """The front door of a flat above the shops, with its lamp: cut from the shop that is shut."""
    a = cells("shops")[6]
    h, w = a.shape[:2]
    a = a[round(0.02 * h) : round(0.985 * h), round(0.765 * w) : round(0.99 * w)]
    a = to_size(a, 96, 208)
    g = grey(a)
    return a, step(0.4, 0.75, g) * step(0.1, 0.3, a[:, :, 0] - a[:, :, 2])


def train():
    """One car of the train from the side: ridged steel with a band of our own colours, and people going home in it."""
    w, h = 640, 132
    y = (np.arange(h) + 0.5) / h
    a = np.repeat(ramp([(0, rgb("#8d95a3")), (0.10, rgb("#dfe4ea")), (0.2, rgb("#c3cad4")), (0.62, rgb("#d5dae1")), (0.9, rgb("#aab1bd")), (1, rgb("#4a4f5a"))], y)[:, None], w, axis=1)
    ridges = 0.93 + 0.07 * np.cos(2 * np.pi * np.arange(h) / 4.0)
    a = a * np.where((y > 0.66) & (y < 0.93), ridges, 1)[:, None, None]
    light = np.zeros((h, w), dtype=np.float32)
    band = box(w, h, 0, round(0.585 * h), w, round(0.665 * h))
    a = over(a, band, COBALT)
    a = over(a, box(w, h, 0, round(0.665 * h), w, round(0.695 * h)), ORANGE)
    inside = np.repeat(ramp([(0.2, rgb("#fff6e0")), (0.6, rgb("#f0d9ae"))], y)[:, None], w, axis=1)
    r = np.random.default_rng(6)
    doors = [w * k for k in (0.17, 0.5, 0.83)]
    for x in doors:
        a = over(a, box(w, h, x - 28, 0.13 * h, x + 28, 0.95 * h, 3), "#a9b1bd")
        a = over(a, box(w, h, x - 1, 0.13 * h, x + 1, 0.95 * h), "#3c424e")
        for s in (-1, 1):
            m = box(w, h, x + s * 14 - 8, 0.2 * h, x + s * 14 + 8, 0.52 * h, 4)
            a, light = over(a, m, inside), np.maximum(light, m)
    for c in (0.045, 0.285, 0.385, 0.615, 0.715, 0.955):
        x, half = w * c, 26 if 0.1 < c < 0.9 else 17
        a = over(a, box(w, h, x - half - 2, 0.185 * h, x + half + 2, 0.545 * h, 6), "#59606d")
        m = box(w, h, x - half, 0.2 * h, x + half, 0.53 * h, 5)
        a, light = over(a, m, inside), np.maximum(light, m)
        # people in the windows
        for _ in range(r.integers(1, 4)):
            px, top = x + r.uniform(-half + 6, half - 6), h * r.uniform(0.27, 0.36)

            def person(d, k, px=px, top=top):
                d.ellipse(((px - 4) * k, top * k, (px + 4) * k, (top + 10) * k), fill=255)
                d.rounded_rectangle(((px - 8) * k, (top + 9) * k, (px + 8) * k, 0.6 * h * k), 5 * k, fill=255)

            p = shape(w, h, person) * m
            a, light = over(a, p, r.choice(["#5d4a48", "#3d4460", "#7b5a4a", "#56505e"])), light * (1 - 0.8 * p)
    # the name of the line, on a plate by the end doors
    plate = box(w, h, 0.225 * w, 0.24 * h, 0.225 * w + 1, 0.25 * h)
    a = over(a, plate, NAVY)
    a = over(a, box(w, h, 0, 0, 2, h), "#565d69")
    a = over(a, box(w, h, w - 2, 0, w, h), "#565d69")
    return np.clip(a, 0, 1), light


def train_end():
    w, h = 118, 132
    a, light = flat(w, h, "#b9c0ca"), np.zeros((h, w), dtype=np.float32)
    a = over(a, box(w, h, 0, 0, w, 10), "#7f8794")
    a = over(a, box(w, h, 0, 0.585 * h, w, 0.665 * h), COBALT)
    a = over(a, box(w, h, 0, 0.665 * h, w, 0.695 * h), ORANGE)
    for x0, x1 in ((9, 40), (46, 72), (78, 109)):
        m = box(w, h, x0, 0.2 * h, x1, 0.55 * h, 4)
        a, light = over(a, m, "#39404f"), np.maximum(light, m * 0.25)
    for x in (20, 98):
        m = shape(w, h, lambda d, k, x=x: d.ellipse(((x - 7) * k, 98 * k, (x + 7) * k, 112 * k), fill=255))
        a, light = over(a, m, "#fff3cf"), np.maximum(light, m)
    m = box(w, h, 40, 12, 78, 24, 3)
    a, light = over(a, m, ORANGE), np.maximum(light, m)
    return a, light


def far_front(style, wall, lit):
    """Thirteen metres of a tower across, and thirty-five up. Stone piers that run all the way up with
    the windows sunk between them; brick with a pale sill under each pair of windows; or glass from
    floor to floor. Some of the windows are lit."""
    w, h, r = 96, 256, np.random.default_rng(style + 1)
    a, light = flat(w, h, wall), np.zeros((h, w), dtype=np.float32)
    a *= 1 + 0.05 * r.normal(size=(h, w, 1)).astype(np.float32)
    stone, dark = rgb(wall), rgb("#2b2c38")
    glow = [rgb("#ffd98c"), rgb("#ffc766"), rgb("#ffeabf")]

    def window(x, y, wide, tall, chance):
        on = r.random() < chance
        a[y : y + tall, x : x + wide] = glow[int(r.integers(0, 3))] if on else dark * r.uniform(0.8, 1.5)
        if on:
            light[y : y + tall, x : x + wide] = 1.0
            a[y : y + tall // 3, x : x + wide] *= 0.86  # a blind half down
        else:
            a[y : y + 2, x : x + wide] += 0.10  # the sky in the top of the glass
        a[y + tall // 2, x : x + wide] *= 0.72

    floor = h // 10
    if style == 0:
        for x in range(0, w, 24):
            a[:, x : x + 6] = np.clip(stone * 1.16, 0, 1)
            a[:, x + 6 : x + 7] = stone * 0.62
            a[:, x + 23 : x + 24] = np.clip(stone * 1.26, 0, 1)
            a[:, x + 14 : x + 16] = np.clip(stone * 1.06, 0, 1)
            for k in range(10):
                y = k * floor
                a[y + 17 : y + floor, x + 7 : x + 23] = stone * 0.70
                a[y + 19 : y + 23, x + 9 : x + 13] = a[y + 19 : y + 23, x + 17 : x + 21] = stone * 0.92
                for at in (8, 16):
                    window(x + at, y + 3, 6, 14, lit)
    elif style == 1:
        for k in range(10):
            y = k * floor
            if k % 5 == 0:
                a[y : y + 3] = np.clip(rgb("#d9cbb2"), 0, 1)
            for x in range(4, w, 32):
                for at in (0, 11):
                    window(x + at, y + 6, 9, 14, lit)
                a[y + 20 : y + 22, x - 1 : x + 21] = rgb("#d3c6b0")
                a[y + 5 : y + 6, x - 1 : x + 21] = rgb("#d3c6b0") * 0.9
    else:
        for k in range(10):
            y = k * floor
            a[y : y + 5] = stone * 0.78
            a[y + 5 : y + 6] = stone * 0.42
            whole = r.random() < 0.16  # somebody is at work on all of the floor
            for x in range(0, w, 12):
                window(x + 1, y + 6, 11, floor - 6, 0.85 if whole else lit * 0.6)
        a[:, ::12] = np.clip(stone * 1.1, 0, 1)
    return np.clip(a, 0, 1), light


def blade(text, tube, ground):
    """A sign that stands out over the pavement: tall, one letter over another, and lit."""
    w, h = 64, 232
    a, light = flat(w, h, ground), np.zeros((h, w), dtype=np.float32)
    a = over(a, box(w, h, 3, 3, w - 3, h - 3, 8) - box(w, h, 7, 7, w - 7, h - 7, 6), "#e9dcc0")
    n = len(text)
    each = (h - 30) / n
    m = np.zeros((h, w), dtype=np.float32)
    for i, c in enumerate(text):
        m = np.maximum(m, letters(c, round(min(each * 0.82, 40)), w, h, y=15 + each * i + each * 0.09, widest=42))
    glow = gaussian_filter(m, 3.4) * 1.5
    a = np.clip(a + glow[:, :, None] * rgb(tube) * 0.8, 0, 1)
    a = over(a, m, np.clip(rgb(tube) * 0.45 + 0.6, 0, 1))
    return a, np.clip(m + glow * 0.8, 0, 1)


def billboard():
    w, h = 300, 124
    a = np.asarray(brand.ground(w, h), dtype=np.float32) / 255
    a = a.reshape(h, w, 3)
    mark = np.asarray(brand.mark(92), dtype=np.float32) / 255
    m = np.zeros((h, w), dtype=np.float32)
    m[16:108, 14:106] = mark
    m = np.maximum(m, letters("ATOSHI", 62, w, h, x=112, spacing=0.06, widest=172))
    a = over(a, m, np.array(brand.WHITE, dtype=np.float32) / 255)
    a = over(a, 1 - box(w, h, 4, 4, w - 4, h - 4), "#2a2f3a")
    return a, np.full((h, w), 0.55, dtype=np.float32) * box(w, h, 4, 4, w - 4, h - 4)


def plate(text, ground, ink, w, h, high, light=0.0):
    a = flat(w, h, ground)
    a = over(a, box(w, h, 2, 2, w - 2, h - 2, 4) - box(w, h, 4, 4, w - 4, h - 4, 3), ink)
    a = over(a, letters(text, high, w, h, spacing=0.06, widest=w - 16), ink)
    return a, np.full((h, w), light, dtype=np.float32)


def signal():
    """A hanging traffic light from the front, its lamps dark: the game lights them."""
    w, h = 48, 128
    a = flat(w, h, "#e2a512")
    a = over(a, box(w, h, 0, 0, w, h) - box(w, h, 2, 2, w - 2, h - 2, 5), "#9b6d08")
    for k, c in enumerate(("#4a0f0e", "#4a3608", "#0d3a22")):
        y = 23 + 41 * k
        a = over(a, shape(w, h, lambda d, s, y=y: d.ellipse(((w / 2 - 17) * s, (y - 17) * s, (w / 2 + 17) * s, (y + 17) * s), fill=255)), "#1c1a14")
        a = over(a, shape(w, h, lambda d, s, y=y: d.ellipse(((w / 2 - 14) * s, (y - 14) * s, (w / 2 + 14) * s, (y + 14) * s), fill=255)), c)
    return a, np.zeros((h, w), dtype=np.float32)


def stripes(one, two, w=128, h=64, n=8):
    x = (np.arange(w) * n // w) % 2
    a = np.where(x[None, :, None] == 0, rgb(one)[None, None], rgb(two)[None, None]) * np.ones((h, 1, 1))
    return a.astype(np.float32) * (0.94 + 0.06 * np.linspace(1, 0, h))[:, None, None], np.zeros((h, w), dtype=np.float32)


def steel():
    """Painted plate with a row of rivets along each edge, pale so that any colour can be laid on it."""
    w, h = 264, 66
    a = np.full((h, w), 0.80, dtype=np.float32) * (1 + 0.035 * cloud(w, h, 5, 11))
    for y in (7, h - 7):
        for x in range(8, w, 16):
            yy, xx = np.mgrid[0:h, 0:w]
            d = np.hypot(xx - x, yy - y)
            a += 0.12 * np.exp(-(((xx - x + 1) ** 2 + (yy - y + 1) ** 2) / 4.5)) - 0.16 * np.exp(-(((xx - x - 1.6) ** 2 + (yy - y - 1.6) ** 2) / 7.0)) * (d > 2)
    a[14:16], a[h - 16 : h - 14] = a[14:16] * 0.8, a[h - 16 : h - 14] * 1.08
    streak = np.clip(cloud(w, h, (18, 1.4), 12), 0, 3) * 0.045
    a = np.clip(a - streak, 0, 1)
    out = np.dstack([a, a * 0.985, a * 0.965])
    rust = np.clip(cloud(w, h, (9, 1.8), 13) - 1.5, 0, 1)
    return np.clip(over(out, rust * 0.7, "#9c5b34"), 0, 1), np.zeros((h, w), dtype=np.float32)


def mural():
    """The painting on the wall. Two of the towers in its skyline could have been taken for real ones, so they are painted over."""
    a = numbers(raw("mural"))
    h, w = a.shape[:2]
    at = lambda x, y: (round((480 + x * 0.33871) * 1.92), round((430 + y * 0.33871) * 1.92))

    def cover(x0, y0, x1, y1, dx, dy, soft=5):
        (l, t), (r, b) = at(x0, y0), at(x1, y1)
        ox, oy = round(dx * 0.33871 * 1.92), round(dy * 0.33871 * 1.92)
        m = np.zeros((h, w), dtype=np.float32)
        m[t:b, l:r] = 1
        m = gaussian_filter(m, soft)
        m[b - 1 :] = 0  # a clean top for what is left standing
        moved = np.roll(a, (-oy, -ox), axis=(0, 1))
        return a * (1 - m[:, :, None]) + moved * m[:, :, None]

    a = cover(186, 70, 314, 398, 126, 0)
    a = cover(826, 325, 930, 586, 98, -98)
    # the name, up on the calm side, painted by the same hand: cream with a deep shade behind it
    relief = grey(a)
    relief = relief / gaussian_filter(relief, 9)
    high = round(0.205 * h)
    text = word("ATOSHI", high, 0.045)
    m = np.zeros((h, w), dtype=np.float32)
    x, y = round(0.045 * w), round(0.17 * h)
    m[y : y + high, x : x + text.width] = np.asarray(text, dtype=np.float32) / 255
    deep = np.zeros_like(m)
    for k in range(1, 27, 2):
        deep = np.maximum(deep, np.roll(m, (k, -k), axis=(0, 1)))
    a = over(a, deep * 0.97, np.clip(rgb("#1b1259")[None, None] * relief[:, :, None], 0, 1))
    line = grown(m, 5)
    a = over(a, np.clip(line - m, 0, 1), np.clip(rgb("#ff7a1a")[None, None] * relief[:, :, None], 0, 1))
    a = over(a, m * 0.98, np.clip(rgb("#fff0d2")[None, None] * np.clip(relief, 0.6, 1.12)[:, :, None], 0, 1))
    out = to_size(a, 1536, round(1536 * h / w))
    return np.clip(out, 0, 1)


# ---- things with holes in them -------------------------------------------------------------


IRON = "#22262b"


def rail(w, h, every, thick=2.2, colour=IRON, middle=False):
    def draw(d, k):
        d.rectangle((0, 0, w * k, 4.2 * k), fill=255)
        d.rectangle((0, (h - 4) * k, w * k, h * k), fill=255)
        if middle:
            d.rectangle((0, h * 0.42 * k, w * k, (h * 0.42 + 2) * k), fill=255)
        x = every / 2
        while x < w:
            d.rectangle(((x - thick / 2) * k, 0, (x + thick / 2) * k, h * k), fill=255)
            x += every

    return flat(w, h, colour), shape(w, h, draw)


def stair(w=128, h=164):
    def draw(d, k):
        for s in (0, 13):
            d.line(((6 + s) * k, h * k, (w - 18 + s) * k, 0), fill=255, width=round(4.2 * k))
        n = 12
        for i in range(n):
            t = (i + 0.5) / n
            x, y = 6 + (w - 24) * t, h * (1 - t)
            d.rectangle(((x - 2) * k, (y - 1.8) * k, (x + 17) * k, (y + 1.2) * k), fill=255)
        d.line((2 * k, (h - 34) * k, (w - 24) * k, -34 * k), fill=255, width=round(2.4 * k))

    return flat(w, h, IRON), shape(w, h, draw)


def grate(w=128, h=48):
    def draw(d, k):
        d.rectangle((0, 0, w * k, h * k), outline=255, width=round(4 * k))
        for x in range(4, w, 6):
            d.rectangle((x * k, 0, (x + 3.0) * k, h * k), fill=255)

    return flat(w, h, "#2b3036"), shape(w, h, draw)


def ties(w=256, h=128):
    """The railway from under it: sleepers with daylight between them."""

    def draw(d, k):
        for x in range(0, w, 16):
            d.rectangle((x * k, 0, (x + 9.4) * k, h * k), fill=255)
        for y in (0.16, 0.36, 0.64, 0.84):
            d.rectangle((0, (y * h - 3) * k, w * k, (y * h + 3) * k), fill=255)

    m = shape(w, h, draw)
    a = flat(w, h, "#4a3b31") * (0.9 + 0.1 * cloud(w, h, (12, 1.5), 4)[:, :, None])
    return np.clip(a, 0, 1), m


def leaves(seed, w=176, h=176):
    """A spray of leaves: hundreds of them, the ones behind darker, with gaps the sky shows through."""
    r = np.random.default_rng(seed)
    k = 3
    page = Image.new("RGBA", (w * k, h * k), (118, 114, 86, 0))
    # Nearly without a colour, dark to light: whether they are green or have turned is the tree's own.
    tones = ("#4d4b39", "#6a684f", "#888566", "#a5a17d", "#c1bd93", "#dcd8ac", "#f4f0c6")
    # The leaves sit along twigs that spread from the middle, each twig with twigs of its own, so that the
    # edge is ragged and the sky shows in between.
    twigs = []
    for i in range(9):
        way = 2 * math.pi * (i + r.uniform(-0.3, 0.3)) / 9
        long = r.uniform(0.62, 1.0)
        twigs.append((0.0, 0.0, way, long, r.uniform(-0.5, 0.5)))
        for _ in range(3):
            at = r.uniform(0.35, 0.8) * long
            twigs.append((math.cos(way) * at, math.sin(way) * at, way + r.uniform(0.5, 1.1) * r.choice((-1, 1)), long * r.uniform(0.3, 0.5), r.uniform(-0.5, 0.5)))
    for i in range(780):
        t = i / 780
        tx, ty, way, long, bend = twigs[int(r.integers(0, len(twigs)))]
        along = long * math.sqrt(r.random())
        way += bend * along
        off = r.normal(0, 0.055)
        x = w / 2 + (tx + math.cos(way) * along - math.sin(way) * off) * w * 0.47
        y = h / 2 + (ty + math.sin(way) * along + math.cos(way) * off) * h * 0.47
        if not (5 < x < w - 5 and 5 < y < h - 5):
            continue
        size, way = r.uniform(3.6, 6.2), way + r.uniform(-1.0, 1.0)
        # lighter towards the top, where the sky is
        up = 0.5 - (y - h / 2) / h
        c = tones[int(np.clip(1.2 + 3.4 * t * (0.5 + up) + r.normal(0, 0.85), 0, len(tones) - 1))]
        leaf = [(math.cos(p) * size * (1 if abs(math.sin(p)) < 0.99 else 1), math.sin(p) * size * 0.46) for p in np.linspace(0, 2 * math.pi, 12, endpoint=False)]
        cw, sw = math.cos(way), math.sin(way)
        ImageDraw.Draw(page).polygon([((x + px * cw - py * sw) * k, (y + px * sw + py * cw) * k) for px, py in leaf], fill=tuple(int(v * 255) for v in rgb(c)) + (255,))
    im = np.asarray(page.resize((w, h), Image.LANCZOS), dtype=np.float32) / 255
    return im[:, :, :3], im[:, :, 3]


def washing(w=300, h=104):
    """A line of washing between two houses."""
    page = Image.new("RGBA", (w * FINE, h * FINE), (200, 200, 200, 0))
    d = ImageDraw.Draw(page)
    k = FINE
    sag = lambda x: 6 + 26 * (4 * (x / w) * (1 - x / w)) * 0.55
    line = [(x * k, sag(x) * k) for x in range(0, w + 1, 4)]
    d.line(line, fill=(60, 60, 66, 255), width=round(1.6 * k))

    def cloth(x, wide, tall, colour, cut=None):
        y = sag(x)
        c = tuple(int(v * 255) for v in rgb(colour)) + (255,)
        dark = tuple(int(v * 215) for v in rgb(colour)) + (255,)
        if cut == "shirt":
            d.polygon([(p[0] * k, p[1] * k) for p in ((x - wide * 0.5, y), (x + wide * 0.5, y), (x + wide * 0.82, y + tall * 0.34), (x + wide * 0.56, y + tall * 0.42), (x + wide * 0.5, y + tall * 0.3), (x + wide * 0.52, y + tall), (x - wide * 0.52, y + tall), (x - wide * 0.5, y + tall * 0.3), (x - wide * 0.56, y + tall * 0.42), (x - wide * 0.82, y + tall * 0.34))], fill=c)
        elif cut == "trousers":
            d.polygon([(p[0] * k, p[1] * k) for p in ((x - wide / 2, y), (x + wide / 2, y), (x + wide * 0.56, y + tall), (x + wide * 0.1, y + tall), (x, y + tall * 0.4), (x - wide * 0.1, y + tall), (x - wide * 0.56, y + tall))], fill=c)
        else:
            d.rectangle(((x - wide / 2) * k, y * k, (x + wide / 2) * k, (y + tall) * k), fill=c)
        d.rectangle(((x + wide * 0.1) * k, (y + 3) * k, (x + wide * 0.22) * k, (y + tall * 0.92) * k), fill=dark if cut is None else c)

    cloth(30, 26, 44, "#f3efe6", "shirt")
    cloth(76, 40, 58, "#e8622f")
    cloth(116, 22, 40, "#2f62c9", "shirt")
    cloth(150, 24, 60, "#3d4e6e", "trousers")
    cloth(188, 44, 50, "#f5d565")
    cloth(226, 24, 42, "#d23b3b", "shirt")
    cloth(264, 34, 62, "#f1f1ee")
    im = np.asarray(page.resize((w, h), Image.LANCZOS), dtype=np.float32) / 255
    return im[:, :, :3], im[:, :, 3]


def trainers(w=56, h=84):
    """A pair of shoes over a wire, by their laces."""
    page = Image.new("RGBA", (w * FINE, h * FINE), (230, 230, 230, 0))
    d, k = ImageDraw.Draw(page), FINE
    for x, y, c, way in ((17, 46, "#f4f2ec", 1), (37, 54, "#f4f2ec", -1)):
        d.line((w / 2 * k, 0, x * k, y * k), fill=(240, 240, 235, 255), width=round(1.4 * k))
        body = [(-6, 0), (5, 0), (7, 12), (15, 18), (15, 24), (-8, 24)]
        d.polygon([((x + way * px) * k, (y + py) * k) for px, py in body], fill=tuple(int(v * 255) for v in rgb(c)) + (255,))
        d.polygon([((x + way * px) * k, (y + py) * k) for px, py in ((-8, 21), (15, 21), (15, 25), (-8, 25))], fill=(232, 84, 28, 255))
        d.polygon([((x + way * px) * k, (y + py) * k) for px, py in ((-5, 8), (5, 6), (7, 11), (-5, 15))], fill=(31, 85, 216, 255))
    im = np.asarray(page.resize((w, h), Image.LANCZOS), dtype=np.float32) / 255
    return im[:, :, :3], im[:, :, 3]


def aerial(w=72, h=112):
    def draw(d, k):
        d.rectangle((35 * k, 6 * k, 37.4 * k, h * k), fill=255)
        for i, wide in enumerate((60, 52, 44, 36, 28)):
            y = 12 + 9 * i
            d.rectangle(((36 - wide / 2) * k, y * k, (36 + wide / 2) * k, (y + 2) * k), fill=255)

    return flat(w, h, "#5a5f68"), shape(w, h, draw)


def basket(w=48, h=64):
    def draw(d, k):
        for y in (3, 20, 38, 58):
            d.rectangle((2 * k, y * k, (w - 2) * k, (y + 3) * k), fill=255)
        for x in range(4, w - 2, 5):
            d.rectangle((x * k, 3 * k, (x + 1.8) * k, 61 * k), fill=255)

    return flat(w, h, "#2f6b3d"), shape(w, h, draw)


def wire(n=128):
    """Four by four links of the fence, of thick galvanised wire, lit from above."""
    k = 4
    im = Image.new("L", (n * k * 3, n * k * 3), 0)
    d = ImageDraw.Draw(im)
    step_ = n * k / 4
    for i in range(-14, 28):
        d.line((i * step_, 0, i * step_ + n * k * 3, n * k * 3), fill=255, width=round(3.1 * k))
        d.line((i * step_, 0, i * step_ - n * k * 3, n * k * 3), fill=255, width=round(3.1 * k))
    m = np.asarray(im.crop((n * k, n * k, 2 * n * k, 2 * n * k)).resize((n, n), Image.LANCZOS), dtype=np.float32) / 255
    a = np.dstack([0.66 + 0.2 * np.roll(m, -1, axis=0)] * 3) * np.array([0.97, 1.0, 1.03])
    return np.clip(a, 0, 1).astype(np.float32), m


# ---- putting it on the sheets ----------------------------------------------------------------


def pack(pieces, size):
    """Finds each piece a place, the tallest first: as far up as it will go, and then as far left."""
    wide, high = size
    line = [0] * wide  # how far down each column is taken
    places = {}
    for name, (a, _) in sorted(pieces.items(), key=lambda kv: (-kv[1][0].shape[0], -kv[1][0].shape[1])):
        h, w = a.shape[0] + 2 * GAP, a.shape[1] + 2 * GAP
        best = None
        x = 0
        while x + w <= wide:
            top = max(line[x : x + w])
            if top + h <= high and (best is None or top < best[1]):
                best = (x, top)
            x += 4
        if best is None:
            raise SystemExit(f"No room on the sheet for {name}")
        for i in range(best[0], best[0] + w):
            line[i] = best[1] + h
        places[name] = (best[0] + GAP, best[1] + GAP, w - 2 * GAP, h - 2 * GAP)
    print(f"  {sum(w * h for _, _, w, h in places.values()) / (wide * high):.0%} of {wide} x {high} used, down to {max(line)}")
    return places


def lay(pieces, size, back):
    places = pack(pieces, size)
    page = np.zeros((size[1], size[0], 4), dtype=np.float32)
    page[:, :, :3] = rgb(back)
    for name, (a, m) in pieces.items():
        x, y, w, h = places[name]
        whole = np.dstack([a, m])
        page[y - GAP : y + h + GAP, x - GAP : x + w + GAP] = np.pad(whole, ((GAP, GAP), (GAP, GAP), (0, 0)), mode="edge")
    inset = 0.6
    return page, {n: ((x + inset) / size[0], 1 - (y + h - inset) / size[1], (x + w - inset) / size[0], 1 - (y + inset) / size[1]) for n, (x, y, w, h) in places.items()}


def save(name, page, quality, alpha):
    im = Image.fromarray(np.uint8(np.clip(page, 0, 1) * 255 + 0.5))
    path = os.path.join(OUT, name)
    im.save(path, quality=quality, alpha_quality=alpha, method=6, exact=True)
    print(f"{name}: {im.width} x {im.height}, {os.path.getsize(path) / 1024:.0f} KB")
    return im


def ground(n=768):
    """Numbers, and not colours: how light each grain is next to the rest. Red is asphalt over 2.4 m, green is a pavement over 2.4 m, blue is stains."""

    def one(name, tiles):
        a = grey(to_linear(numbers(Image.open(os.path.join(ACG, name, f"{name}_1K-JPG_Color.jpg")))))
        a = a / gaussian_filter(a, a.shape[0] / 9, mode="wrap")
        big = np.tile(a, (tiles, tiles))
        a = np.asarray(Image.fromarray(big.astype(np.float32)).resize((n, n), Image.LANCZOS), dtype=np.float32)
        return np.clip(0.5 + (a - 1) * 0.55, 0, 1)

    stains = 0.6 * cloud(n, n, 60, 1) + 0.5 * cloud(n, n, 22, 2) + 0.35 * cloud(n, n, 7, 3)
    return np.dstack([one("Asphalt027C", 1), one("Concrete031", 1), np.clip(0.5 + stains * 0.17, 0, 1)])


def main():
    os.makedirs(WORK, exist_ok=True)
    pieces = {f"front{k}": p for k, p in enumerate(fronts())}
    pieces |= {f"shop{k}": p for k, p in enumerate(shops())}
    solid = {}
    scale = {"cab": 82, "car": 82, "van": 78}
    long = {"cab": 4.72, "car": 4.86, "van": 5.7}  # metres from nose to tail
    pictures = cars()
    for name in ("cab", "car", "van"):
        dots = scale[name] * long[name] / pictures[f"{name}_side"][0].shape[1]
        for part in ("side", "nose", "tail"):
            a, m = pictures[f"{name}_{part}"]
            w, h = round(a.shape[1] * dots), round(a.shape[0] * dots)
            a, m = to_size(a, w, h), to_size(m, w, h)
            lamp = step(0.80, 0.98, a[:, :, 0]) * step(0.0, 0.12, a[:, :, 0] - a[:, :, 2]) if name != "van" else step(0.95, 1.0, a[:, :, 0]) * step(0.03, 0.2, a[:, :, 0] - a[:, :, 2])
            tail = step(0.55, 0.85, a[:, :, 0]) * step(0.35, 0.55, a[:, :, 0] - a[:, :, 1]) * step(0.35, 0.55, a[:, :, 0] - a[:, :, 2])
            if name == "cab":
                lamp = step(0.93, 1.0, a[:, :, 2]) * step(0.9, 1.0, a[:, :, 0])
                tail = tail * step(0.45, 0.6, a[:, :, 0] - a[:, :, 1])
            pieces[f"{name}_{part}"] = (a, np.clip(lamp * 0.9 + tail * 0.8, 0, 1))
            solid[f"{name}_{part}"] = [round(v, 3) for v in np.interp(np.linspace(0, 1, 41), np.linspace(0, 1, w), 1 - np.argmax(m > 0.5, axis=0) / h)]
    pieces["door"] = door()
    pieces["train"], pieces["train_end"] = train(), train_end()
    pieces["far0"], pieces["far1"], pieces["far2"] = far_front(0, "#c2ab90", 0.16), far_front(1, "#8a5444", 0.18), far_front(2, "#7f8ba6", 0.20)
    pieces["blade0"], pieces["blade1"], pieces["blade2"] = blade("PIZZA", "#ff4a2e", "#2a1216"), blade("HOTEL", "#3fd0ff", "#101a34"), blade("DISCO", "#ff4fa6", "#20102e")
    pieces["billboard"] = billboard()
    pieces["street0"], pieces["street1"] = plate("Baseline Ave", "#0a6b3c", "#ffffff", 168, 34, 20), plate("Rebound St", "#0a6b3c", "#ffffff", 168, 34, 20)
    pieces["rules"] = plate("Winner Stays On", "#0e5a38", "#f7f2df", 168, 60, 26)
    pieces["cart"] = plate("Hot Dogs", "#ffc21f", "#c81e2b", 128, 56, 30)
    pieces["signal"] = signal()
    pieces["stripes0"], pieces["stripes1"], pieces["stripes2"] = stripes("#c8202c", CREAM), stripes("#0f6b4a", CREAM), stripes("#1f55d8", GOLD)
    blank = lambda w, h: np.zeros((h, w), dtype=np.float32)
    pieces["brick"] = (material("Bricks054", 3, 192, 192, 1.15), blank(192, 192))
    pieces["stone"] = (material("Concrete031", 1, 128, 128, 0.9), blank(128, 128))
    pieces["steel"] = steel()
    planks = numbers(Image.open(os.path.join(ACG, "Planks023A", "Planks023A_1K-JPG_Color.jpg")))
    g = grey(to_linear(planks))
    g = np.asarray(Image.fromarray((g / g.mean()).astype(np.float32)).resize((264, 264), Image.LANCZOS))[60:124]
    pieces["wood"] = (np.dstack([to_srgb(np.clip(0.6 * g, 0, 1))] * 3), blank(264, 64))
    pieces["plain"] = (flat(24, 24, "#ffffff"), blank(24, 24))
    page, places = lay(pieces, SHEET, "#8a7466")
    # How much light a place gives off itself is kept as how clear it is, from none, solid, to all of it,
    # half clear. Never clearer: some phones forget the colour of what is quite clear.
    kept = page.copy()
    kept[:, :, 3] = 1 - 0.5 * np.clip(page[:, :, 3], 0, 1)
    sheet = save("street_sheet.webp", kept, 76, 70)
    Image.fromarray(np.uint8(np.clip(page[:, :, :3], 0, 1) * 255 + 0.5)).save(os.path.join(WORK, "street_sheet.png"))

    holes = {
        "rail": rail(256, 72, 8.4),
        "stair": stair(),
        "grate": grate(),
        "ties": ties(),
        "track": rail(256, 56, 14, 2.6, "#3d5a50", middle=True),
        "banister": rail(168, 76, 11, 2.6),
        "washing": washing(),
        "trainers": trainers(),
        "aerial": aerial(),
        "basket": basket(),
        **{f"leaves{k}": leaves(3 + 5 * k) for k in range(4)},
    }
    page, cut = lay(holes, CUT, "#3a4a30")
    # what is next to a hole keeps its own colour, or a dark or light line shows round every edge
    page_im = page.copy()
    solid_here = page[:, :, 3] > 0.35
    _, at = distance_transform_edt(~solid_here, return_indices=True)
    page_im[:, :, :3] = page[at[0], at[1], :3]
    save("street_cut.webp", page_im, 80, 88)
    Image.fromarray(np.uint8(np.clip(page_im, 0, 1) * 255 + 0.5)).save(os.path.join(WORK, "street_cut.png"))
    save("street_wall.webp", mural(), 78, 100)
    a, m = wire()
    save("street_wire.webp", np.dstack([a, m]), 80, 90).save(os.path.join(WORK, "street_wire.png"))
    save("street_ground.webp", ground(), 70, 100)
    with open(os.path.join(WORK, "street_places.json"), "w", encoding="utf-8") as f:
        json.dump({"sheet": places, "cut": cut, "outline": solid}, f)

    if "--look" in sys.argv:
        im = Image.new("RGB", sheet.size)
        im.paste(sheet.convert("RGB"))
        im.resize((1024, 1024), Image.LANCZOS).save(os.path.join(LOOK, "street_sheet.jpg"), quality=88)
        glow = Image.fromarray(np.uint8(np.clip(page[:, :, 3], 0, 1) * 255 + 0.5)).resize((1024, 1024), Image.LANCZOS)
        glow.save(os.path.join(WORK, "street_glow_look.jpg"), quality=88)
        c = Image.open(os.path.join(OUT, "street_cut.webp"))
        back = Image.new("RGBA", c.size, (150, 180, 220, 255))
        Image.alpha_composite(back, c).convert("RGB").save(os.path.join(WORK, "street_cut_look.jpg"), quality=88)


if __name__ == "__main__":
    main()
