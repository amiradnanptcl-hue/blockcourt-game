# The pictures of what stands round the beach court. One sheet holds every painted thing: the huts'
# boards and stripes, the bar's thatch and its bottles, the hotels across the road, the arch, the
# flags, the surfboards. A second is the boardwalk's planks, which repeat. A third is a palm's leaf and
# its bark. The fourth is what stands far out over the water: the big wheel, its pier, and boats.
#
# Everything is drawn here, from numbers. The only photographs are the wood's (Planks023A, CC0, see
# SOURCES.md), and the only letters Big Shoulders. The names on the signs are the project's own, or
# plain words for what is sold there.
#
#   python tools/art/beach_sheet.py [--look]
#
# Plain Python with numpy, scipy and Pillow. tools/art/beach_set.py then builds the set with them: it
# finds each piece of the sheet through the list this leaves in assets-src/blender/work.
import json
import math
import os
import sys

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import brand
from arena_paint import face, word
from beach_paint import ACG, LOOK, OUT, ROOT, ramp, rgb, step, to_linear, to_srgb

WORK = os.path.join(ROOT, "assets-src", "blender", "work")
SHEET = (2048, 1024)
FINE = 3  # shapes are drawn this many times larger and then made small, so that their edges are soft

GOLD, AMBER, PINK, CORAL = "#ffd23c", "#ffa31c", "#ff2a86", "#ff6a4d"
VIOLET, INDIGO, DEEP = "#5a21ff", "#351a94", "#12063a"
TEAL, MINT, CREAM, WHITE = "#1fa9ad", "#7fd9c4", "#fff1d6", "#fbf6ec"

rng = np.random.default_rng(2024)


# ---- small tools ---------------------------------------------------------------------------


def noise(h, w, sigma, seed):
    """Soft cloud: mean nought, spread one. It joins up with itself."""
    n = gaussian_filter(np.random.default_rng(seed).standard_normal((h, w)).astype(np.float32), sigma, mode="wrap")
    return (n - n.mean()) / (n.std() + 1e-9)


def flat(w, h, colour):
    return np.broadcast_to(rgb(colour) if isinstance(colour, str) else np.asarray(colour, dtype=np.float32), (h, w, 3)).copy()


def picture(a):
    return Image.fromarray(np.uint8(np.clip(a, 0, 1) * 255 + 0.5))


def numbers(im):
    return np.asarray(im.convert("RGB"), dtype=np.float32) / 255


def canvas(w, h, colour="#000000"):
    im = Image.new("RGB", (w * FINE, h * FINE), colour)
    return im, ImageDraw.Draw(im)


def small(im):
    return im.resize((im.width // FINE, im.height // FINE), Image.LANCZOS)


def at(*v):
    return tuple(round(c * FINE) for c in v)


def mask(w, h, draw):
    """A white shape on nothing, from 0 to 1. `draw` is given a pen that works in the finished picture's dots."""
    im = Image.new("L", (w * FINE, h * FINE), 0)
    draw(ImageDraw.Draw(im))
    return np.asarray(small(im), dtype=np.float32) / 255


def over(a, m, colour):
    """Lays a colour, or a picture, on `a` where the mask is."""
    c = rgb(colour) if isinstance(colour, str) else colour
    return a * (1 - m[:, :, None]) + c * m[:, :, None]


def down(h, w, stops):
    """Colours from the top of a picture to its foot."""
    return np.repeat(ramp([(p, rgb(c)) for p, c in stops], np.linspace(0, 1, h))[:, None], w, axis=1)


def letters(text, high, w, h, x=None, y=None, spacing=0.05):
    """A mask of `text`, `high` dots tall, in the middle of w by h unless told where."""
    ink = word(text, high, spacing)
    page = Image.new("L", (w, h), 0)
    page.paste(ink, (round((w - ink.width) / 2 if x is None else x), round((h - ink.height) / 2 if y is None else y)))
    return np.asarray(page, dtype=np.float32) / 255


def grow(m, by):
    """The mask made fatter by so many dots, with a round edge."""
    im = picture(np.dstack([m] * 3)).convert("L")
    return np.asarray(im.filter(ImageFilter.MaxFilter(2 * by + 1)).filter(ImageFilter.GaussianBlur(0.7)), dtype=np.float32) / 255


def neon(a, m, colour, core=0.55, halo=(3.0, 9.0), much=1.0):
    """A glass tube with light in it: white hot in the middle, its colour round that, and a glow on what is behind."""
    light = to_linear(rgb(colour))
    out = to_linear(a)
    for k, s in enumerate(halo):
        out = out + light * gaussian_filter(m, s)[:, :, None] * (1.3 if k == 0 else 1.1) * much
    out = out * (1 - m[:, :, None]) + (light * 0.75 + 0.55 * core) * m[:, :, None]
    return to_srgb(out)


def wood(h, w, seed, kind="Color"):
    """A piece of the photographed boards, from a different place each time."""
    r = np.random.default_rng(seed)
    y, x = r.integers(0, BOARDS.shape[0] - h), r.integers(0, BOARDS.shape[1])
    return np.roll(BOARDS, -x, axis=1)[y : y + h, :w]


def load_boards():
    im = np.asarray(Image.open(os.path.join(ACG, "Planks023A", "Planks023A_1K-JPG_Color.jpg")).convert("RGB"), dtype=np.float32) / 255
    a = to_linear(im)
    return a / a.mean()


BOARDS = load_boards()


# ---- the sheet, piece by piece -------------------------------------------------------------


def siding(w=256, h=256, board=32):
    """White painted boards, one lapped over the next, for any colour to be laid on."""
    y = np.arange(h)[:, None] % board / board
    a = 0.84 + 0.05 * (1 - y)
    a = np.where(y > 1 - 3 / board, 0.50, a)  # the shadow under the lap
    a = np.where(y < 1.6 / board, 0.96, a)
    grain = gaussian_filter(np.random.default_rng(3).standard_normal((h, w)), (0.7, 14), mode="wrap")
    a = a * (1 + 0.10 * grain) * (1 - 0.05 * np.clip(noise(h, w, (22, 30), 4), 0, 2))
    each = np.repeat(np.random.default_rng(5).normal(1, 0.02, h // board), board)[:, None]
    return np.clip(np.repeat((a * each)[:, :, None], 3, axis=2) * np.array([1.0, 0.985, 0.955]), 0, 1).astype(np.float32)


def stripes(colour, w=128, h=256, boards=6):
    """Upright boards, white and a colour by turns, as beach huts are painted."""
    wide = w / boards
    x = (np.arange(w)[None, :] / wide) % 1
    n = (np.arange(w)[None, :] // wide).astype(int)
    a = np.where((n % 2 == 0)[:, :, None], rgb(WHITE), rgb(colour)).astype(np.float32)
    a = np.repeat(a, h, axis=0)
    shade = np.where((x < 1.4 / wide) | (x > 1 - 1.2 / wide), 0.60, 1.0) * np.where((x > 1.4 / wide) & (x < 3 / wide), 1.05, 1.0)
    grain = gaussian_filter(np.random.default_rng(len(colour) + n.max()).standard_normal((h, w)), (15, 0.6), mode="wrap")
    return np.clip(a * (shade * (1 + 0.09 * grain))[:, :, None], 0, 1)


def door(w=96, h=192):
    im, d = canvas(w, h, "#e9e4da")
    d.rectangle(at(0, 0, w, h), outline="#8f8a86", width=2 * FINE)
    for x0, x1 in ((7, 46), (50, 89)):
        d.rectangle(at(x0, 8, x1, h - 4), fill="#f4efe5", outline="#9a938c", width=FINE)
        for y0, y1 in ((16, 74), (82, 118), (126, 180)):
            d.rectangle(at(x0 + 6, y0, x1 - 6, y1), fill="#dcd5c9", outline="#a39c92", width=FINE)
            d.line(at(x0 + 6, y0, x1 - 6, y0), fill="#857e76", width=2 * FINE)
    d.ellipse(at(41, 100, 45, 104), fill="#6a5a34")
    d.ellipse(at(51, 100, 55, 104), fill="#6a5a34")
    return numbers(small(im))


def inside_hut(w=96, h=192):
    """A door that stands open, with a lamp on inside: towels on their pegs, a board against the wall."""
    a = down(h, w, [(0, "#c9702c"), (0.25, "#e8913a"), (0.62, "#a4551f"), (1, "#4b2410")])
    y, x = np.mgrid[0:h, 0:w]
    a = np.clip(a + 0.42 * np.exp(-(((x - 60) / 26.0) ** 2 + ((y - 34) / 26.0) ** 2))[:, :, None] * rgb("#ffe0a0"), 0, 1)
    for k, c in enumerate(("#d6457a", "#f2ead8", "#1c8f96")):
        m = mask(w, h, lambda d: d.rounded_rectangle(at(12 + 17 * k, 58, 25 + 17 * k, 104 + 7 * k), 3 * FINE, fill=255))
        a = over(a, m, rgb(c) * (0.78 - 0.1 * k))
    m = mask(w, h, lambda d: d.ellipse(at(68, 52, 90, 196), fill=255))
    a = over(a, m, rgb("#f3b13c") * 0.8)
    a = over(a, mask(w, h, lambda d: d.line(at(79, 56, 79, 190), fill=255, width=2 * FINE)), rgb("#8a3d1c"))
    a = over(a, mask(w, h, lambda d: d.ellipse(at(57, 30, 64, 38), fill=255)), "#fff6d8")
    a[:6] *= 0.35
    a[:, :5] *= 0.45
    a[:, -4:] *= 0.45
    return a


def thatch(w=512, h=256, rows=6):
    """Palm leaves laid in rows, each row over the next one down."""
    big = 2
    im = Image.new("RGB", (w * big, h * big), "#2c1c10")
    d = ImageDraw.Draw(im)
    r = np.random.default_rng(8)
    tall = h * big / rows
    light = [np.array(rgb(c)) for c in ("#c79a57", "#b58447", "#d9b06a", "#9a6f3c", "#a88a5a", "#7d5a33", "#e6c27e")]
    for row in range(rows - 1, -1, -1):
        top = row * tall
        for k in range(2600):
            x = r.uniform(-10, w * big + 10)
            start = top - tall * 0.15 + r.uniform(0, tall * 0.45)
            end = min(top + tall * r.normal(1.12, 0.10), h * big + 8)
            way = r.normal(0, 0.09)
            c = light[r.integers(len(light))] * (0.52 + 0.55 * (k / 2600)) * r.uniform(0.75, 1.12)
            d.line((x, start, x + way * (end - start), end), fill=tuple(int(v * 255) for v in np.clip(c, 0, 1)), width=int(r.integers(1, 4)))
    a = numbers(im.resize((w, h), Image.LANCZOS))
    y = np.arange(h)[:, None, None] / h * rows % 1
    return np.clip(a * (0.62 + 0.5 * step(0.0, 0.55, y)), 0, 1)


def shelves(w=512, h=192):
    """Behind the bar: three shelves of bottles with a lamp behind each."""
    a = down(h, w, [(0, "#7a3516"), (0.5, "#a64f1c"), (1, "#5c2511")])
    r = np.random.default_rng(12)
    glass = ("#2f8f5b", "#c8641d", "#2c6fb0", "#a8213c", "#e8c56a", "#5bb7a6", "#d9d2c0", "#6b3fa0", "#e07a2c")
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    for shelf in (62, 122, 182):
        a = np.clip(a + (0.75 * np.exp(-(((y - shelf + 22) / 20.0) ** 2)) * (0.7 + 0.3 * np.sin(x / 29.0)))[:, :, None] * rgb("#ffb85a"), 0, 1)
        at_x = 6.0
        shapes = []
        while at_x < w - 12:
            wide, tall = r.uniform(8, 13), r.uniform(28, 46)
            shapes.append((at_x, wide, tall, glass[r.integers(len(glass))]))
            at_x += wide + r.uniform(1.5, 5) + (18 if r.uniform() < 0.08 else 0)
        for x0, wide, tall, c in shapes:
            neck = wide * 0.34
            m = mask_box(w, h, x0, shelf - tall * 0.66, x0 + wide, shelf - 3, 2.2) + mask_box(w, h, x0 + (wide - neck) / 2, shelf - tall, x0 + (wide + neck) / 2, shelf - tall * 0.6, 1.0)
            m = np.clip(m, 0, 1)
            a = over(a, m * 0.86, np.clip(rgb(c) * (0.55 + 0.75 * step(0, 1, (x - x0) / wide))[:, :, None], 0, 1))
            a = over(a, mask_box(w, h, x0 + 1.5, shelf - tall * 0.44, x0 + wide - 1.5, shelf - tall * 0.2, 0.8) * 0.8, "#efe2c4")
        a[shelf - 3 : shelf + 3] = rgb("#3a1a0c")
        a[shelf - 3 : shelf - 2] = rgb("#8a4a22")
    return a


def mask_box(w, h, x0, y0, x1, y1, soft=1.0):
    x, y = np.arange(w)[None, :] + 0.5, np.arange(h)[:, None] + 0.5
    return (np.clip((x - x0) / soft + 0.5, 0, 1) * np.clip((x1 - x) / soft + 0.5, 0, 1) * np.clip((y - y0) / soft + 0.5, 0, 1) * np.clip((y1 - y) / soft + 0.5, 0, 1)).astype(np.float32)


def hotel(kind, w=384, h=288):
    """The front of a small hotel across the road, of the sort with round corners, ledges over the windows and a fin with its name."""
    wall, trim, tube, name = (
        ("#f7c9b6", "#fff3e2", "#ff3f8e", "HOTEL"),
        ("#bfe6da", "#fffaf0", "#35e0d8", "CAFE"),
        ("#e8d3f2", "#fff6fb", "#ffb52e", "ARCADE"),
    )[kind]
    r = np.random.default_rng(30 + kind)
    a = flat(w, h, wall) * (1 + 0.03 * noise(h, w, 9, 31 + kind))[:, :, None]
    a *= (0.93 + 0.09 * np.linspace(1, 0, h))[:, None, None]
    floors = 3
    base = 74  # the shop floor, in dots
    tall = (h - base - 26) / floors
    fin = {0: w // 2, 1: 70, 2: w - 82}[kind]
    # bands of colour under the roof and along each floor
    for k in range(3):
        a = over(a, mask_box(w, h, 0, 8 + 6 * k, w, 11 + 6 * k), trim)
    dusk = down(40, 1, [(0, "#4c5a9c"), (0.45, "#b5739f"), (0.8, "#ff9a5e"), (1, "#ffc06a")])
    for f in range(floors):
        y0 = 30 + f * tall
        a = over(a, mask_box(w, h, 0, y0 + tall - 7, w, y0 + tall - 4), trim)
        n = 7
        for i in range(n):
            x0 = 14 + i * (w - 28) / n
            x1 = x0 + (w - 28) / n - 12
            if x0 - 22 < fin < x1 + 22:
                continue
            m = mask_box(w, h, x0, y0 + 7, x1, y0 + tall - 14)
            a = over(a, mask_box(w, h, x0 - 2, y0 + 5, x1 + 2, y0 + tall - 12), trim)
            lit = r.uniform() < 0.42
            if lit:
                glow = down(h, w, [(0, "#ffd27a"), (1, "#ff9d3e")]) * r.uniform(0.85, 1.1)
                a = over(a, m, np.clip(glow, 0, 1))
                if r.uniform() < 0.6:  # a curtain drawn half across
                    a = over(a, mask_box(w, h, x0, y0 + 7, x0 + (x1 - x0) * r.uniform(0.2, 0.45), y0 + tall - 14), rgb("#d9662a") * 0.95)
            else:
                pane = np.interp(np.arange(h), np.linspace(y0 + 7, y0 + tall - 14, 40), np.arange(40)).astype(int)
                a = over(a, m, np.repeat(dusk[pane], w, axis=1) * r.uniform(0.55, 0.85))
            a = over(a, mask_box(w, h, (x0 + x1) / 2 - 0.8, y0 + 7, (x0 + x1) / 2 + 0.8, y0 + tall - 14), trim)
            # the ledge that keeps the sun off, and its shadow
            a = over(a, mask_box(w, h, x0 - 5, y0 + 1.5, x1 + 5, y0 + 5.5), trim)
            a = over(a, mask_box(w, h, x0 - 5, y0 + 5.5, x1 + 5, y0 + 8.5) * 0.45, "#5a3a55")
    # the shop floor: glass all along, awnings over it
    y0 = h - base
    a = over(a, mask_box(w, h, 0, y0, w, h), rgb(wall) * 0.82)
    shops = 4
    for i in range(shops):
        x0, x1 = 10 + i * (w - 20) / shops + 4, 10 + (i + 1) * (w - 20) / shops - 4
        a = over(a, mask_box(w, h, x0, y0 + 22, x1, h - 6), np.clip(down(h, w, [(0, "#ffcf80"), (0.86, "#ffb45a"), (1, "#a85a26")]) * r.uniform(0.85, 1.05), 0, 1))
        for _ in range(9):  # people and tables, as no more than shapes
            px, pt = r.uniform(x0 + 3, x1 - 6), r.uniform(18, 34)
            a = over(a, mask_box(w, h, px, h - 6 - pt, px + r.uniform(3, 8), h - 6, 2) * 0.6, "#6b2f1c")
        a = over(a, mask_box(w, h, (x0 + x1) / 2 - 1, y0 + 22, (x0 + x1) / 2 + 1, h - 6), trim)
        x = np.arange(w)[None, :]
        cloth = np.where(((x // 6) % 2 == 0)[:, :, None], rgb(WHITE), rgb((CORAL, TEAL, VIOLET)[kind]))
        fall = mask_box(w, h, x0 - 3, y0 + 4, x1 + 3, y0 + 23)
        a = over(a, fall, np.repeat(cloth, h, axis=0) * (0.78 + 0.22 * step(y0 + 23, y0 + 4, np.arange(h)[:, None, None])))
    # neon along the ledges, and the name down the fin
    tubes = mask_box(w, h, 0, 27, w, 29.4) + mask_box(w, h, 0, y0 - 5, w, y0 - 2.6)
    a = neon(a, np.clip(tubes, 0, 1), tube, halo=(2.0, 7.0), much=0.9)
    wide = 34
    a = over(a, mask_box(w, h, fin - wide / 2, 2, fin + wide / 2, y0 - 8), rgb(trim) * 0.95)
    a = over(a, mask_box(w, h, fin - wide / 2 + 3, 5, fin + wide / 2 - 3, y0 - 11), rgb(DEEP) * 1.4)
    each = min(24, (y0 - 26) / len(name) - 6)
    m = np.zeros((h, w), dtype=np.float32)
    gap = (y0 - 20) / len(name)
    for i, c in enumerate(name):
        m = np.maximum(m, letters(c, int(each), w, h, x=fin - word(c, int(each)).width / 2, y=9 + i * gap + (gap - each) / 2))
    a = neon(a, m, tube, halo=(1.6, 6.0))
    return np.clip(a, 0, 1)


def arch(w=896, h=176):
    """The name over the way in, with a row of bulbs round it."""
    a = down(h, w, [(0, "#7a3cff"), (0.5, VIOLET), (1, INDIGO)])
    x = np.arange(w)[None, :]
    rays = 0.5 + 0.5 * np.sin((x - w / 2) / 23.0)
    a = np.clip(a * (0.92 + 0.12 * rays)[:, :, None], 0, 1)
    edge = 1 - mask_box(w, h, 7, 7, w - 7, h - 7, 1.2)
    a = over(a, edge, down(h, w, [(0, "#ffe486"), (0.5, GOLD), (1, "#ff9a24")]))
    a = over(a, np.clip(mask_box(w, h, 7, 7, w - 7, h - 7, 1.2) - mask_box(w, h, 10, 10, w - 10, h - 10, 1.2), 0, 1), rgb(DEEP))
    m = letters("ATOSHI BEACH", 104, w, h, spacing=0.07)
    drop = np.clip(np.maximum.reduce([np.roll(grow(m, 3), (k, k), axis=(0, 1)) for k in range(0, 9)]), 0, 1)
    a = over(a, drop, rgb(DEEP))
    a = over(a, np.maximum.reduce([np.roll(m, (k, k), axis=(0, 1)) for k in range(1, 6)]), rgb(PINK))
    a = over(a, m, down(h, w, [(0.2, "#fffbe8"), (0.5, "#ffe676"), (0.82, "#ffb02a")]))
    for k in range(29):
        for y in (20.5, h - 20.5):
            bulb(a, 24 + k * (w - 48) / 28, y, 4.6)
    for y in np.linspace(20.5, h - 20.5, 6)[1:-1]:
        for bx in (24, w - 24):
            bulb(a, bx, y, 4.6)
    return a


def bulb(a, x, y, r):
    h, w = a.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    d = np.hypot(xx + 0.5 - x, yy + 0.5 - y)
    a[:] = np.clip(a + (0.75 * np.exp(-((d / (r * 1.9)) ** 2)))[:, :, None] * rgb("#ffb54a"), 0, 1)
    m = np.clip(r - d + 0.5, 0, 1)[:, :, None]
    a[:] = a * (1 - m) + rgb("#fffbe6") * m


def sign(text, colour, w, h, high, back="#241236"):
    """A name in neon on dark boards."""
    a = flat(w, h, back) * (0.8 + 0.3 * wood(h, w, len(text)).mean(axis=2, keepdims=True) / 1.6)
    ink = letters(text, high, w, h, spacing=0.10)
    thin = np.clip(grow(ink, 1) - np.asarray(picture(np.dstack([ink] * 3)).convert("L").filter(ImageFilter.MinFilter(7)), dtype=np.float32) / 255, 0, 1)
    a = neon(a, thin, colour, halo=(2.0, 8.0), much=1.2)
    frame = 1 - mask_box(w, h, 4, 4, w - 4, h - 4, 1.2)
    return over(a, frame, "#e9b25a")


def surfboard(kind, w=96, h=320):
    """Drawn over the whole piece. The board's own outline is cut in the set."""
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    if kind == 0:
        a = flat(w, h, WHITE)
        for k, c in enumerate((GOLD, AMBER, CORAL, PINK, VIOLET)):
            band = np.abs((y - 0.55 * np.abs(x - w / 2)) - (150 + 17 * k)) < 7
            a[band] = rgb(c)
    elif kind == 1:
        a = flat(w, h, TEAL)
        for k in range(9):
            wave = np.abs(y - (40 + 32 * k) - 7 * np.sin(x / w * 4 * math.pi + k)) < 3.4
            a[wave] = rgb(WHITE)
        a[y > 250] = rgb("#14717c")
    elif kind == 2:
        a = down(h, w, [(0, PINK), (0.55, CORAL), (1, GOLD)])
        mark = np.asarray(brand.mark(66), dtype=np.float32) / 255
        full = np.zeros((h, w), dtype=np.float32)
        full[90:156, 15:81] = mark
        a = over(a, full, WHITE)
    else:
        a = flat(w, h, "#f6e6c4")
        for x0, x1, c in ((14, 26, "#d9482e"), (30, 38, "#f0892c"), (42, 48, "#f3b63c"), (72, 84, "#2a8f94")):
            a[(x > x0) & (x < x1)] = rgb(c)
    a = over(a, (np.abs(x - w / 2) < 0.9).astype(np.float32) * 0.8, "#7a5a3a")
    shine = np.exp(-(((x - w * 0.34) / 9.0) ** 2)) * 0.16
    return np.clip(a * (0.94 + 0.06 * np.cos((x / w - 0.5) * 3))[:, :, None] + shine[:, :, None], 0, 1)


def flag(w=128, h=512):
    """A tall flag for the corners of the court: the logo, and the name running up it."""
    a = down(h, w, [(0, "#ffe25a"), (0.32, AMBER), (0.62, "#ff4f62"), (1, PINK)])
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    lean = np.clip(((x + y * 0.42) % 118) / 1.5, 0, 1) * np.clip((59 - (x + y * 0.42) % 118) / 1.5, 0, 1)
    a = np.clip(a * (1 + 0.07 * lean[:, :, None]), 0, 1)
    mark = np.asarray(brand.mark(88), dtype=np.float32) / 255
    full = np.zeros((h, w), dtype=np.float32)
    full[44:132, 24:112] = mark
    ink = np.rot90(letters("ATOSHI", 72, h - 160, w - 16, spacing=0.06), 1)
    full[150 : 150 + ink.shape[0], 14 : 14 + ink.shape[1]] = np.maximum(full[150 : 150 + ink.shape[0], 14 : 14 + ink.shape[1]], ink)
    a = over(a, np.roll(full, (3, 3), axis=(0, 1)) * 0.55, rgb("#a01850"))
    a = over(a, full, "#fffaf0")
    a[:, :7] = a[:, :7] * 0.6
    return a


def towel(kind, w=64, h=128):
    y = np.arange(h)[:, None, None]
    a, b = ((CORAL, CREAM), (TEAL, WHITE), (VIOLET, "#ffd9ef"), (AMBER, "#fff4d0"))[kind]
    band = ((y // (16 if kind % 2 == 0 else 9)) % 2 == 0)
    out = np.repeat(np.where(band, rgb(a), rgb(b)), w, axis=1).astype(np.float32)
    out[:5] = out[-5:] = rgb(WHITE)
    return np.clip(out * (1 + 0.05 * noise(h, w, 0.8, 60 + kind))[:, :, None], 0, 1)


def kiosk(w=256, h=160):
    """The serving hatch of the ice cream stand, lit from inside."""
    a = down(h, w, [(0, "#ffe3a6"), (0.7, "#ffc070"), (1, "#d9793a")])
    r = np.random.default_rng(71)
    for k in range(7):  # tubs along the counter
        x0 = 12 + k * 34
        c = ("#ff8fb4", "#fff0c8", "#7a4a2c", "#a8e0b0", "#ffb04a", "#e8506a", "#b79ae8")[k]
        a = over(a, mask(w, h, lambda d: d.ellipse(at(x0, 112, x0 + 28, 136), fill=255)), rgb(c))
        a = over(a, mask_box(w, h, x0, 125, x0 + 28, 142), "#d8dde2")
    for k in range(4):  # cones on the wall, as pictures
        x0 = 26 + k * 58
        cone = mask(w, h, lambda d: d.polygon([at(x0, 58), at(x0 + 24, 58), at(x0 + 12, 98)], fill=255))
        a = over(a, cone, "#c98a42")
        a = over(a, mask(w, h, lambda d: d.ellipse(at(x0 - 2, 34, x0 + 26, 62), fill=255)), ("#ff7fa8", "#fff3d6", "#8fdcb8", "#ffb347")[k])
    a = over(a, mask_box(w, h, 0, 142, w, h), "#7a3f1e")
    a[:8] *= 0.5
    a[:, :6] *= 0.55
    a[:, -6:] *= 0.55
    return a


def menu(w=96, h=128):
    """A chalk board, with nothing on it that can be read."""
    a = flat(w, h, "#20292a") * (1 + 0.12 * noise(h, w, 6, 81))[:, :, None]
    m = np.zeros((h, w), dtype=np.float32)
    r = np.random.default_rng(82)
    for k in range(8):
        y0 = 26 + k * 11
        m = np.maximum(m, mask_box(w, h, 12, y0, 12 + r.uniform(26, 44), y0 + 3) + mask_box(w, h, 72, y0, 82, y0 + 3))
    m = np.maximum(m, letters("MENU", 13, w, h, y=8))
    a = over(a, m * 0.85, "#f3ead6")
    return over(a, 1 - mask_box(w, h, 5, 5, w - 5, h - 5), "#a8703a")


def lifeguard(w=192, h=96):
    a = over(flat(w, h, "#e8323a"), mask_box(w, h, 5, 5, w - 5, h - 5) - mask_box(w, h, 8, 8, w - 8, h - 8), WHITE)
    a = over(a, letters("LIFEGUARD", 32, w, h, spacing=0.05), WHITE)
    return a


def strip(w, h, seed, tint, bright):
    """A long piece of weathered board, a board and a half high."""
    a = wood(h, w, seed)
    a = a * 0.6 + a.mean(axis=2, keepdims=True) * 0.4
    return np.clip(to_srgb(a * bright * to_linear(rgb(tint))), 0, 1)


def steel(w, h):
    a = 0.86 * (1 + 0.03 * noise(h, w, (2, 26), 91))
    return np.clip(np.repeat(a[:, :, None], 3, axis=2) * np.array([1.0, 0.99, 0.97]), 0, 1)


def paint_sheet():
    W, H = SHEET
    sheet = np.full((H, W, 3), 0.45, dtype=np.float32)
    taken = np.zeros((H, W), dtype=bool)
    places = {}

    def put(name, x, y, a, inset=2.0):
        h, w = a.shape[:2]
        assert not taken[y : y + h, x : x + w].any() and y + h <= H and x + w <= W, f"{name} does not fit where it was put"
        sheet[y : y + h, x : x + w] = a
        taken[y : y + h, x : x + w] = True
        places[name] = [(x + inset) / W, 1 - (y + h - inset) / H, (x + w - inset) / W, 1 - (y + inset) / H]

    put("siding", 0, 0, siding())
    for k, c in enumerate(("#ff4f8f", "#12a5b0", "#f9a521", "#6a3cff")):
        put(f"stripes{k}", 256 + 128 * k, 0, stripes(c))
    put("door", 768, 0, door())
    put("inside", 864, 0, inside_hut())
    put("thatch", 1024, 0, thatch(), 3.0)
    put("shelves", 1536, 0, shelves())
    for k in range(3):
        put(f"hotel{k}", 384 * k, 256, hotel(k), 1.5)
    put("arch", 1152, 256, arch(), 0.5)
    put("surf bar", 1152, 432, sign("SURF BAR", "#ff3f9a", 384, 96, 58), 0.5)
    put("ice cream", 1536, 432, sign("ICE CREAM", "#35e6e0", 288, 96, 46, "#1a2440"), 0.5)
    put("lifeguard", 1824, 432, lifeguard(), 0.5)
    for k in range(4):
        put(f"board{k}", 96 * k, 544, surfboard(k), 1.0)
    put("flag", 384, 512 + 32, flag(128, 480), 0.5)
    for k in range(4):
        put(f"towel{k}", 512 + 64 * k, 544, towel(k), 1.0)
    put("menu", 768, 544, menu(), 0.5)
    put("kiosk", 864, 544, kiosk(), 0.5)
    put("wood_a", 1152, 544, strip(896, 96, 3, "#c9b08e", 0.95), 4.0)
    put("wood_b", 1152, 640, strip(896, 96, 9, "#a58c70", 0.95), 4.0)
    put("steel", 1152, 736, steel(896, 48), 4.0)
    put("plain", 1152, 784, np.clip(flat(128, 64, "#f2efe8") * (1 + 0.02 * noise(64, 128, 2, 95))[:, :, None], 0, 1), 6.0)
    put("lamp", 1280, 784, flat(64, 64, "#fff3cf"), 8.0)
    return sheet, places


# ---- the boardwalk -------------------------------------------------------------------------


def paint_planks(n=512, boards=14):
    """Two metres of boardwalk: grey sun-bleached boards with gaps between, screwed down at every joist. It repeats both ways."""
    a = np.empty((n, n, 3), dtype=np.float32)
    edges = np.round(np.linspace(0, n, boards + 1)).astype(int)
    r = np.random.default_rng(41)
    for k in range(boards):
        x0, x1 = edges[k], edges[k + 1]
        piece = np.rot90(wood(x1 - x0, 1024, 100 + k))[:, :, :]  # the photograph's boards run across
        piece = np.asarray(Image.fromarray(np.uint8(np.clip(to_srgb(piece * 0.22), 0, 1) * 255)).resize((x1 - x0, n), Image.LANCZOS), dtype=np.float32) / 255
        piece = to_linear(piece)
        piece = piece * 0.45 + piece.mean(axis=2, keepdims=True) * 0.55
        a[:, x0:x1] = piece / piece.mean() * 0.30 * r.uniform(0.80, 1.18) * (np.array([1.10, 1.0, 0.88]) * (1 - 0.3 * r.uniform()) + 0.3 * r.uniform())
        a[:, x0 : x0 + 2] *= 0.16
        a[:, x1 - 1 : x1] *= 0.42
        a[:, x0 + 2 : x0 + 4] *= 1.12
        for joist in (n * 0.25, n * 0.75):
            for x in (x0 + (x1 - x0) * 0.28, x0 + (x1 - x0) * 0.74):
                yy, xx = np.mgrid[0:n, x0:x1]
                a[:, x0:x1] *= (1 - 0.72 * np.clip(2.2 - np.hypot(xx - x, yy - joist), 0, 1))[:, :, None]
    # a little sand lies in it
    dust = step(0.7, 1.9, noise(n, n, 26, 44)) * 0.55 * (0.6 + 0.4 * step(-0.5, 1.0, noise(n, n, 1.0, 45)))
    a = a * (1 - dust[:, :, None]) + to_linear(rgb("#d8b98e")) * dust[:, :, None] * 0.9
    return np.clip(to_srgb(a), 0, 1)


# ---- a palm's leaf and its bark ------------------------------------------------------------


def paint_palm(w=1024, leaf=256, bark=128):
    """The leaf: one side of it, from the rib along the foot of the picture out to the tips, with the crown at
    the left. The bark lies under it, from the foot of the tree at the left to its top at the right."""
    big = 4
    r = np.random.default_rng(51)
    colour = Image.new("RGB", (w * big, leaf * big), "#3f5a24")
    solid = Image.new("L", (w * big, leaf * big), 0)
    dc, da = ImageDraw.Draw(colour), ImageDraw.Draw(solid)
    count = 80
    order = list(range(count))
    r.shuffle(order)
    greens = [np.array(rgb(c)) for c in ("#55752c", "#6d8b34", "#476628", "#839a3f", "#5f7f33", "#3d5a26")]
    for i in order:
        u = 0.045 + 0.935 * (i / (count - 1)) ** 0.97
        # short by the crown, longest a third of the way along, and short again at the tip
        long = (0.34 + 0.66 * step(0.0, 0.28, u)) * (1 - 0.72 * step(0.45, 1.0, u)) * r.uniform(0.86, 1.0)
        reach = long * leaf * 0.97
        slant = 0.62 + 0.75 * u + r.normal(0, 0.05)  # they lean towards the tip
        root = u * w
        tip = (min(root + slant * reach * 0.62, w - 2), leaf - 3 - reach)
        middle = (root + slant * reach * 0.25, leaf - 3 - reach * 0.52)
        wide = r.uniform(8.0, 11.0) * (0.75 + 0.5 * long)
        # a blade: broad a little way out from the rib, and drawn to a point
        n = 14
        left, right = [], []
        for k in range(n + 1):
            t = k / n
            x = (1 - t) ** 2 * root + 2 * t * (1 - t) * middle[0] + t * t * tip[0]
            y = (1 - t) ** 2 * (leaf - 2) + 2 * t * (1 - t) * middle[1] + t * t * tip[1]
            half = wide * 0.5 * (0.55 + 0.9 * t if t < 0.35 else 0.865 * (1 - ((t - 0.35) / 0.65) ** 1.6))
            left.append((x - half, y))
            right.append((x + half * 0.9, y))
        shape = [(x * big, y * big) for x, y in left + right[::-1]]
        c = greens[r.integers(len(greens))] * r.uniform(0.82, 1.16)
        if r.uniform() < 0.10:
            c = c * 0.45 + np.array(rgb("#b98f3c")) * 0.6
        dc.polygon(shape, fill=tuple(int(v * 255) for v in np.clip(c, 0, 1)))
        da.polygon(shape, fill=255)
        # one half of a blade is in the shade of the other
        half_ = [(x * big, y * big) for x, y in left] + [((a + b) / 2 * big, y * big) for (a, y), (b, _) in list(zip(left, right))[::-1]]
        dc.polygon(half_, fill=tuple(int(v * 255) for v in np.clip(c * 0.80, 0, 1)))
        dc.line([((a + b) / 2 * big, y * big) for (a, y), (b, _) in zip(left, right)], fill=tuple(int(v * 255) for v in np.clip(c * 1.25 + 0.05, 0, 1)), width=big)
    # the rib
    for x in range(w * big):
        u = x / (w * big)
        tall = (9.5 * (1 - u) ** 0.8 + 1.6) * big
        dc.line((x, leaf * big - tall, x, leaf * big), fill=(168, 152, 78) if u > 0.1 else (140, 118, 66))
        if u < 0.985:
            da.line((x, leaf * big - tall, x, leaf * big), fill=255)
    # what is clear takes the colour of what is near it, so that a small copy has no dark edge
    a = numbers(colour.resize((w, leaf), Image.LANCZOS))
    m = np.asarray(solid.resize((w, leaf), Image.LANCZOS), dtype=np.float32) / 255
    near = gaussian_filter(m, 7) + 1e-4
    bled = np.dstack([gaussian_filter(a[:, :, k] * m, 7) / near for k in range(3)])
    a = a * m[:, :, None] + bled * (1 - m[:, :, None])

    # the bark: a ring for every leaf it has lost
    x = np.arange(w)[None, :] / w
    ring = (x * 74 + 0.10 * noise(bark, w, (14, 5), 52)) % 1
    base = 0.62 + 0.30 * step(0.0, 0.5, ring) - 0.42 * step(0.86, 0.97, ring)
    base = base * (1 + 0.10 * noise(bark, w, (0.8, 3.0), 53)) * (1 + 0.10 * noise(bark, w, (12, 60), 54))
    grey = np.repeat(base[:, :, None], 3, axis=2) * rgb("#a58d72")
    grey = np.clip(grey * (1.05 - 0.18 * step(0.12, 0.0, x))[:, :, None], 0, 1)
    out = np.zeros((leaf + bark, w, 4), dtype=np.float32)
    out[:leaf, :, :3], out[:leaf, :, 3] = a, m
    out[leaf:, :, :3], out[leaf:, :, 3] = grey, 1.0
    return out


# ---- out over the water ---------------------------------------------------------------------


def paint_far(n=1024):
    """The big wheel, its pier and three boats, against the light: dark, with the sun along one edge. What is lit
    on them is lit by the game."""
    a = np.zeros((n, n, 4), dtype=np.float32)
    dark, warm = "#4a2a55", "#ffb074"

    def lay(x0, y0, w, h, colour, m):
        spot = a[y0 : y0 + h, x0 : x0 + w]
        c = np.broadcast_to(rgb(colour) if isinstance(colour, str) else colour, spot[:, :, :3].shape)
        k = m[:, :, None]
        whole = k + spot[:, :, 3:] * (1 - k)
        spot[:, :, :3] = np.where(whole > 1e-4, (c * k + spot[:, :, :3] * spot[:, :, 3:] * (1 - k)) / np.maximum(whole, 1e-4), c)
        spot[:, :, 3:] = whole

    # The wheel, 512 dots for 25 metres. Round cabins look the same however far it has turned.
    w = 512
    c = w / 2
    rim, hub = 222, 13
    spokes = 16

    def ring(d, r, wide):
        d.ellipse(at(c - r, c - r, c + r, c + r), outline=255, width=round(wide * FINE))

    def frame(d):
        ring(d, rim, 5)
        ring(d, rim - 17, 4)
        ring(d, rim * 0.52, 3)
        for k in range(spokes * 2):
            t = k * math.pi / spokes
            r0 = hub if k % 2 == 0 else rim - 17
            d.line(at(c + r0 * math.cos(t), c + r0 * math.sin(t), c + rim * math.cos(t), c + rim * math.sin(t)), fill=255, width=round((3.0 if k % 2 == 0 else 2.4) * FINE))
            # braces, corner to corner
            u = t + math.pi / spokes
            d.line(at(c + (rim - 17) * math.cos(t), c + (rim - 17) * math.sin(t), c + rim * math.cos(u), c + rim * math.sin(u)), fill=255, width=round(1.6 * FINE))
        d.ellipse(at(c - hub, c - hub, c + hub, c + hub), fill=255)

    lay(0, 0, w, w, dark, mask(w, w, frame))
    for k in range(spokes):
        t = k * 2 * math.pi / spokes
        x, y = c + (rim + 9) * math.cos(t), c + (rim + 9) * math.sin(t)
        lay(0, 0, w, w, (CORAL, GOLD, TEAL, PINK)[k % 4], mask(w, w, lambda d: d.ellipse(at(x - 14, y - 14, x + 14, y + 14), fill=255)))
        lay(0, 0, w, w, "#2c1a40", mask(w, w, lambda d: d.ellipse(at(x - 8, y - 8, x + 8, y + 8), fill=255)))

    # The boats: at anchor, sails up to dry. The sun is behind them and to the left.
    def boat(x0, y0, w, h, hull, sail, big):
        y = np.arange(h)[:, None] / h
        x = np.arange(w)[None, :] / w
        cloth = to_srgb(to_linear(rgb(sail))[None, None] * (0.62 + 0.75 * step(0.75, 0.1, x + 0.0 * y))[:, :, None])
        lay(x0, y0, w, h, dark, mask(w, h, lambda d: d.line(at(w * 0.46, h * 0.03, w * 0.46, h * 0.86), fill=255, width=round(2.2 * FINE))))
        main = lambda d: d.polygon([at(w * 0.48, h * 0.05), at(w * 0.50, h * 0.76), at(w * 0.93, h * 0.77), at(w * 0.80, h * 0.50), at(w * 0.62, h * 0.22)], fill=255)
        lay(x0, y0, w, h, cloth, mask(w, h, main))
        if big:
            jib = lambda d: d.polygon([at(w * 0.44, h * 0.10), at(w * 0.43, h * 0.77), at(w * 0.08, h * 0.80), at(w * 0.27, h * 0.48)], fill=255)
            lay(x0, y0, w, h, cloth, mask(w, h, jib))
        body = lambda d: d.polygon([at(w * 0.04, h * 0.835), at(w * 0.95, h * 0.835), at(w * 0.86, h * 0.955), at(w * 0.18, h * 0.955)], fill=255)
        lay(x0, y0, w, h, hull, mask(w, h, body))
        lay(x0, y0, w, h, warm, mask(w, h, lambda d: d.line(at(w * 0.04, h * 0.84, w * 0.95, h * 0.84), fill=255, width=round(2 * FINE))))

    boat(528, 0, 176, 256, "#3b2350", "#ffe2cc", True)
    boat(720, 0, 176, 256, "#7a2b4e", "#ffc9b8", False)
    boat(528, 256, 176, 256, "#2f3a68", "#fff0e0", True)

    # The pier, 1024 dots for 102 metres: deck, piles, a rail, and what is on it. Its top end is where the wheel stands.
    w, h, y0 = 1024, 224, 512
    deck = 158

    def pier(d):
        d.rectangle(at(0, deck, w, deck + 11), fill=255)
        for k in range(0, 41):
            x = 8 + k * 25
            d.line(at(x, deck, x + (2 if k % 2 else -2), h), fill=255, width=round(5 * FINE))
            if k < 40:
                d.line(at(x, deck + 14, x + 25, deck + 46), fill=255, width=round(1.8 * FINE))
        d.line(at(0, deck - 11, w, deck - 11), fill=255, width=round(1.8 * FINE))
        for k in range(0, 103):
            d.line(at(k * 10, deck - 11, k * 10, deck), fill=255, width=round(1.2 * FINE))

    lay(0, y0, w, h, "#50305c", mask(w, h, pier))
    # sun along the edge of the deck
    lay(0, y0, w, h, "#ff9f6c", mask_box(w, h, 0, deck, w, deck + 2.5))

    def hall(x, wide, tall, colour, roof):
        lay(0, y0, w, h, colour, mask_box(w, h, x, deck - tall, x + wide, deck, 1.0))
        lay(0, y0, w, h, "#ffcf7a", np.clip(sum(mask_box(w, h, x + 6 + k * 13, deck - tall + 10, x + 13 + k * 13, deck - 6, 1.0) for k in range(int((wide - 8) // 13))), 0, 1))
        lay(0, y0, w, h, roof, mask(w, h, lambda d: d.polygon([at(x - 6, deck - tall), at(x + wide + 6, deck - tall), at(x + wide * 0.72, deck - tall - wide * 0.24), at(x + wide * 0.28, deck - tall - wide * 0.24)], fill=255)))

    hall(300, 92, 34, "#6a3a66", "#b8475a")
    hall(408, 58, 28, "#5c3a70", "#2f8f98")
    hall(610, 120, 40, "#6d3c62", "#d9793f")
    lay(0, y0, w, h, "#d9793f", mask(w, h, lambda d: d.pieslice(at(640, deck - 104, 700, deck - 44), 180, 360, fill=255)))
    lay(0, y0, w, h, dark, mask(w, h, lambda d: d.line(at(670, deck - 118, 670, deck - 100), fill=255, width=2 * FINE)))
    hall(800, 70, 30, "#5c3a70", "#c23f78")
    for k in range(13):  # lamp posts
        x = 40 + k * 78
        lay(0, y0, w, h, dark, mask_box(w, h, x - 1.2, deck - 36, x + 1.2, deck, 1.0))
    # and the legs the wheel turns on, 25 metres to 256 dots
    x, tall = 128, 150
    legs = lambda d: [d.line(at(x, deck - tall, x + s * 62, deck), fill=255, width=round(6 * FINE)) for s in (-1, 1)]
    lay(0, y0, w, h, dark, mask(w, h, legs))
    lay(0, y0, w, h, dark, mask(w, h, lambda d: d.ellipse(at(x - 7, deck - tall - 7, x + 7, deck - tall + 7), fill=255)))

    # clear places take the colour of their neighbours
    m = a[:, :, 3]
    near = gaussian_filter(m, 5) + 1e-4
    for k in range(3):
        a[:, :, k] = a[:, :, k] * m + gaussian_filter(a[:, :, k] * m, 5) / near * (1 - m)
    return a


def save(name, a, quality, **more):
    path = os.path.join(OUT, name)
    picture(a).save(path, quality=quality, method=6, **more)
    print(f"{name}: {a.shape[1]} x {a.shape[0]}, {os.path.getsize(path) / 1024:.0f} KB")


def main():
    args = sys.argv[1:]
    only = args[args.index("--only") + 1].split(",") if "--only" in args else ["sheet", "planks", "palm", "far"]
    os.makedirs(WORK, exist_ok=True)
    if "sheet" in only:
        sheet, places = paint_sheet()
        save("beach_sheet.webp", sheet, 82)
        picture(sheet).save(os.path.join(WORK, "beach_sheet.png"))
        with open(os.path.join(WORK, "beach_places.json"), "w", encoding="utf-8") as f:
            json.dump(places, f, indent=1)
    if "planks" in only:
        planks = paint_planks()
        save("beach_planks.webp", planks, 78)
        picture(planks).save(os.path.join(WORK, "beach_planks.png"))
    if "palm" in only:
        palm = paint_palm()
        save("beach_palm.webp", palm, 82, alpha_quality=88)
        picture(palm).save(os.path.join(WORK, "beach_palm.png"))
    if "far" in only:
        far = paint_far()
        save("beach_far.webp", far, 82, alpha_quality=88)
        picture(far).save(os.path.join(WORK, "beach_far.png"))
    if "--look" in args:
        pages = []
        for name in ("sheet", "planks", "palm", "far"):
            im = Image.open(os.path.join(WORK, f"beach_{name}.png")).convert("RGBA")
            under = Image.new("RGBA", im.size, "#d98a78" if name == "far" else "#8fa3c4")
            pages.append(Image.alpha_composite(under, im).convert("RGB"))
        wide = 2048
        page = Image.new("RGB", (wide, 1024 + 1024 + 8), "#202020")
        page.paste(pages[0], (0, 0))
        page.paste(pages[1], (0, 1032))
        page.paste(pages[2], (0, 1032 + 520))
        page.paste(pages[3], (1024 + 0, 1032))
        page.save(os.path.join(LOOK, "beach_pictures.jpg"), quality=88)


if __name__ == "__main__":
    main()
