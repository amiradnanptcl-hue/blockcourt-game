# Everything the game prints on a kit, in one picture: the ten digits, the name of each of the eight
# teams across the chest, the team's crest for the shorts, the mark of the ATOSHI logo, and a pattern
# woven into each team's cloth. No colours are in it. The game lays them on in the colours of whichever
# team it is (src/render/shirt.ts, src/levels/teams.ts). Red is a letter, green the letter with its
# outline. Blue holds the logo's mark and, under it, the patterns. Every edge is made so that the game
# can draw it sharp from any distance (brand.py, edges). Lettering: Big Shoulders (SIL Open Font
# Licence), bent and cut to suit each team. Ordinary Python; crests.py says where the crests are from.
#
#   python tools/art/team_marks.py     writes public/models/athlete_marks.webp
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageOps
from scipy.ndimage import label, map_coordinates

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import brand
import crests
import kit_letters
from arena_paint import REACH, ROOT, swell, word

OUT = os.path.join(ROOT, "public", "models", "athlete_marks.webp")
TEAMS = tuple(crests.CRESTS)  # in the order of src/sim/match/teams.ts
WIDE, TALL = 1024, 448
DIGITS = 128  # the first row: ten digits, and in the blue the logo's mark
NAME = (256, 96)  # one name's cell, four across and two down, under the digits
CREST = 128  # one crest's cell, eight across, under the names
PRINT = (128, 256)  # one pattern's cell in the blue, eight across, under the logo's mark
EDGE = 4.5  # the outline of a name, in pixels
SLIT = 3.4  # and what is narrower than this between two outlines is not left open
PINHOLE = 40  # nor a gap with no more room than this, in square pixels
FINE = 4  # all of it is drawn this much larger, then brought down
STEPS = 32


# ---- the names ----------------------------------------------------------------------------------

def bent(mask, top, foot, lean=0.0, wave=0.0):
    """Lettering pushed into another shape. `top` and `foot` say how high the letters' tops and feet stand
    at each place along the word, -1 to 1, in letter heights; `lean` pushes the tops forward."""
    h, w = mask.shape
    room = int(h * 0.8)
    out_h, out_w = h + 2 * room, w + 2 * room
    y, x = np.mgrid[0:out_h, 0:out_w].astype(np.float32)
    up = (room + h - y) / h  # 0 at the feet, 1 at the tops, as they were
    across = (x - room) - lean * up * h
    along = np.clip(across / w, 0, 1) * 2 - 1
    low, high = foot(along) + wave * np.sin(along * np.pi * 1.5), top(along) + wave * np.sin(along * np.pi * 1.5)
    share = (up - low) / (high - low)
    return map_coordinates(mask.astype(np.float32), [(1 - share) * h, across], order=1, cval=0.0)


def flat(v):
    return lambda t: np.full_like(t, v)


def cut_line(mask, x0, y0, x1, y1, thick):
    """A straight cut right through the lettering, from one point to another, in shares of the word."""
    h, w = mask.shape
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    ax, ay, bx, by = x0 * w, y0 * h, x1 * w, y1 * h
    off = ((x - ax) * (by - ay) - (y - ay) * (bx - ax)) / np.hypot(bx - ax, by - ay)
    return np.where(np.abs(off) < thick * h / 2, 0.0, mask)


def icicles(mask, seed=5):
    """Ice hanging from the feet of the letters."""
    h, w = mask.shape
    grown = Image.fromarray(np.pad(mask, ((0, int(h * 0.42)), (0, 0))).astype(np.uint8))
    draw = ImageDraw.Draw(grown)
    rng = np.random.default_rng(seed)
    foot = mask[int(h * 0.97) - 1] > 127
    x = 0.0
    while x < w:
        wide = h * rng.uniform(0.07, 0.13)
        middle = int(min(w - 1, x + wide / 2))
        left, right = int(min(w - 1, x)), int(min(w - 1, x + wide))
        if foot[middle] and foot[left] and foot[right]:
            draw.polygon([(x, h - 2), (x + wide, h - 2), (x + wide * 0.5, h + h * rng.uniform(0.12, 0.38))], fill=255)
        x += wide
    return np.asarray(grown)


def name(team):
    """The team's name, as large white letters on black."""
    high = 300
    text = team.upper()
    a = np.asarray(word(text, high, spacing=0.05)).astype(np.float32)
    if team == "dragons":  # wings: tallest at both ends
        a = bent(a, lambda t: 0.80 + 0.24 * np.abs(t) ** 1.6, lambda t: 0.10 - 0.12 * np.abs(t) ** 1.6)
    elif team == "riptide":  # riding a wave
        a = bent(a, flat(0.90), flat(0.0), lean=0.14, wave=0.085)
    elif team == "cobras":  # a hood: tallest in the middle
        a = bent(a, lambda t: 1.02 - 0.24 * t**2, lambda t: 0.13 * t**2)
    elif team == "voltage":  # leaning into it, with a bolt's jag struck through
        h, w = a.shape
        a = cut_line(cut_line(a, 0.0, 0.62, 0.535, 0.44, 0.05), 0.465, 0.60, 1.0, 0.38, 0.05)
        a = bent(a, flat(1.0), flat(0.0), lean=0.24)
    elif team == "rhinos":  # square and heavy, on a foot of its own
        a = bent(a, flat(0.98), flat(0.0))
    elif team == "frost":
        a = icicles(a)
    elif team == "flamingos":  # an arch, like a neck
        a = bent(a, lambda t: 1.06 - 0.26 * t**2, lambda t: 0.20 - 0.26 * t**2, lean=0.10)
    elif team == "ninjas":  # one cut of the blade
        a = cut_line(a, 0.0, 0.84, 1.0, 0.20, 0.055)
        a = bent(a, flat(1.0), flat(0.0), lean=0.20)
    ys, xs = np.nonzero(a > 40)
    return a[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1]


def name_cell(team):
    wide, tall = NAME[0] * FINE, NAME[1] * FINE
    ink = Image.fromarray(np.clip(name(team), 0, 255).astype(np.uint8))
    room = (EDGE + REACH + 1) * FINE
    scale = min((wide - 2 * room) / ink.width, (tall - 2 * room) / ink.height)
    ink = ink.resize((round(ink.width * scale), round(ink.height * scale)), Image.LANCZOS)
    cell = Image.new("L", (wide, tall), 0)
    cell.paste(ink, ((wide - ink.width) // 2, (tall - ink.height) // 2))
    rim = swell(cell, EDGE * FINE)
    # where the rims of two letters all but meet, the slit between them is sewn shut: from close by it is a row of dashes
    rim = ImageOps.invert(swell(ImageOps.invert(swell(rim, SLIT / 2 * FINE)), SLIT / 2 * FINE))
    open_, _ = label(np.asarray(rim) < 128)
    small = np.bincount(open_.ravel()) < PINHOLE * FINE**2
    rim = Image.fromarray(np.where(small[open_], 255, np.asarray(rim)).astype(np.uint8))
    return brand.edges(cell, REACH, FINE), brand.edges(rim, REACH, FINE), ink.width / FINE, ink.height / FINE


# ---- the patterns in the cloth -------------------------------------------------------------------
# One covers the front of a vest and shorts, and the back again: 0.525 m across and 1.05 m up, so a dot of the
# large drawing is about a millimetre. `x` runs from -1 to 1 across, `y` from 0 at the hem of the shorts to 1 at the shoulder.

def grid():
    w, h = PRINT[0] * FINE, PRINT[1] * FINE
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    return (x + 0.5) / w * 2 - 1, 1 - (y + 0.5) / h, w, h


def scales(x, y, w, h):
    """A dragon's scales, each coming to a point over the two below it, and smaller towards the shoulders."""
    on = np.zeros_like(x, bool)
    rows = 13
    for r in range(rows + 2):  # from the hem up: every row lies over the one before
        tip = r / rows - 0.10
        u = np.mod(x * 3.1 + 0.5 * (r % 2), 1.0) - 0.5
        up = (y - tip) / 0.15
        half = 0.5 * np.clip(up / 0.62, 0, 1) ** 0.62
        inside = (up > 0) & (up < 1.0) & (np.abs(u) <= half)
        line = 0.035 + 0.05 * np.clip(y, 0, 1)
        body = inside & (np.abs(u) < half - line) & (up > 0.16) & ~((np.abs(u) < 0.022) & (up < 0.62))
        on = np.where(inside, body, on)
    return on


def waves(x, y, w, h):
    """Swell after swell, heavy at the hem and light at the chest."""
    row = (y + 0.028 * np.sin(x * 4.6 + y * 9) + 0.012 * np.sin(x * 11 - y * 14)) * 15
    return np.mod(row, 1.0) < np.clip(0.62 - 0.52 * y, 0.08, 0.62)


def snakeskin(x, y, w, h):
    """Scales in diamonds, largest down the middle."""
    u, v = x * 4.4, y * 17.0
    a, b = np.mod(u + v * 0.5, 1.0) - 0.5, np.mod(u - v * 0.5, 1.0) - 0.5
    size = np.clip(0.46 - 0.16 * np.abs(x) ** 1.4 - 0.10 * y, 0.16, 0.46)
    return np.maximum(np.abs(a), np.abs(b)) < size


def bolts(x, y, w, h):
    """Lightning, bolt beside bolt on the slant, and smaller towards the shoulders."""
    page = Image.new("1", (w, h))
    draw = ImageDraw.Draw(page)
    shape = ((0.16, -1.0), (-0.42, 0.14), (-0.06, 0.14), (-0.20, 1.0), (0.44, -0.22), (0.07, -0.22), (0.40, -1.0))
    for row in range(-1, 10):
        for lane in range(-1, 6):
            cx = (lane + 0.5 * (row % 2) + 0.12 * row) * w / 4.2
            cy = h - (row + 0.35) * h / 8.6
            size = h * (0.074 - 0.034 * (row / 9))
            draw.polygon([(cx + px * size, cy + py * size) for px, py in shape], fill=1)
    return np.asarray(page)


def plates(x, y, w, h):
    """The folds of a rhino's hide, as plates of armour coming to a horn in the middle."""
    v = y * 9.0 - 1.5 * np.abs(x)
    inside = np.mod(v, 1.0)
    return (inside < np.clip(0.74 - 0.42 * y, 0.2, 0.74)) & (np.abs(x) > 0.02)


def shards(x, y, w, h):
    """Broken ice: every other splinter of a sheet cracked at random."""
    rng = np.random.default_rng(23)
    count = 150
    points = np.column_stack((rng.uniform(-1.1, 1.1, count), rng.uniform(-0.04, 1.04, count)))
    away = np.full(x.shape, 9.0, np.float32)
    second = np.full(x.shape, 9.0, np.float32)
    whose = np.zeros(x.shape, np.int32)
    for n, (px, py) in enumerate(points):
        # splinters stand on end and lean: nearer up and down than across
        d = np.hypot((x - px) - 0.55 * (y - py), (y - py) * 0.95)
        closer = d < away
        second = np.where(closer, away, np.minimum(second, d))
        whose = np.where(closer, n, whose)
        away = np.minimum(away, d)
    lit = np.arange(count) % 20 < 15 - 7 * points[:, 1]
    return lit[whose] & (second - away > 0.026)


def feathers(x, y, w, h):
    """Long feathers with their quills, the tips of every row lying over the roots of the row below."""
    on = np.zeros_like(x, bool)
    rows = 6
    for r in range(rows + 2):
        tip = r / rows - 0.14
        u = np.mod(x * 2.15 + 0.5 * (r % 2), 1.0) - 0.5
        up = (y - tip) / 0.35
        half = 0.5 * np.sqrt(np.clip(1 - (1 - np.clip(up / 0.5, 0, 1)) ** 2, 0, 1))
        inside = (up > 0) & (up < 1) & (np.abs(u) <= half)
        barbs = np.mod(up * 4.0 - np.abs(u) * 2.0, 1.0) > 0.24
        body = inside & (np.abs(u) < half - 0.045) & (np.abs(u) > 0.032) & barbs
        on = np.where(inside, body, on)
    return on


def stars(x, y, w, h):
    """Throwing stars on the slant, smaller as they fly up."""
    a, b = x * 2.7 + y * 2.2, y * 10.8 - x * 1.1
    u, v = np.mod(a, 1.0) - 0.5, np.mod(b + 0.5 * np.mod(np.floor(a), 2), 1.0) - 0.5
    turn = 0.45 + y * 1.4
    p, q = u * np.cos(turn) - v * np.sin(turn), u * np.sin(turn) + v * np.cos(turn)
    far = np.hypot(p, q)
    angle = np.mod(np.arctan2(q, p), np.pi / 2) - np.pi / 4
    size = np.clip(0.52 - 0.24 * y, 0.2, 0.52)
    return (np.sqrt(np.abs(p)) + np.sqrt(np.abs(q)) < np.sqrt(size) * 1.12) & (far > 0.075) & (np.abs(angle) >= 0)


PRINTS = {"dragons": scales, "riptide": waves, "cobras": snakeskin, "voltage": bolts, "rhinos": plates, "frost": shards, "flamingos": feathers, "ninjas": stars}


# -------------------------------------------------------------------------------------------------

def edged(on):
    return np.asarray(brand.edges(Image.fromarray((on * 255).astype(np.uint8)), REACH, FINE))


def plain(on, least):
    """Without the specks and pinholes smaller than `least` dots: they are lost in cloth, and cost room."""
    for _ in range(2):
        found, _ = label(on)
        on = ~(np.bincount(found.ravel()) >= least)[found] | ~on
    return on


def main():
    strip, _ = kit_letters.digits()
    picture = np.zeros((TALL, WIDE, 3), np.uint8)
    picture[:DIGITS, : strip.shape[1]] = strip
    for n, team in enumerate(TEAMS):
        letter, rim, wide, tall = name_cell(team)
        x, y = (n % 4) * NAME[0], DIGITS + (n // 4) * NAME[1]
        picture[y : y + NAME[1], x : x + NAME[0], 0] = np.asarray(letter)
        picture[y : y + NAME[1], x : x + NAME[0], 1] = np.asarray(rim)
        light, body = crests.badge(team, CREST)
        side = CREST * FINE
        x, y = n * CREST, DIGITS + 2 * NAME[1]
        for channel, on in ((0, light), (1, body)):
            large = np.asarray(Image.fromarray((on * 255).astype(np.uint8)).resize((side, side), Image.BILINEAR)) > 127
            picture[y : y + CREST, x : x + CREST, channel] = edged(plain(large, 420))
        x, y = n * PRINT[0], DIGITS
        picture[y : y + PRINT[1], x : x + PRINT[0], 2] = edged(PRINTS[team](*grid()))
        print(f"[art] {team}: letters {wide:.0f} by {tall:.0f} of {NAME[0]} by {NAME[1]}")
    # an edge that takes six dots from black to white is as sharp in 32 steps as in 256, and half the size to
    # send. The patterns are only a little darker than the cloth, and make do with fewer
    steps = np.full(picture.shape, STEPS)
    steps[DIGITS:, :, 2] = 12
    picture = (np.round(picture / 255 * steps) * 255 / steps + 0.5).astype(np.uint8)
    Image.fromarray(picture).save(OUT, lossless=True, quality=100, method=6)
    print(f"[art] athlete_marks.webp {os.path.getsize(OUT) / 1024:.0f} KB")


if __name__ == "__main__":
    main()
