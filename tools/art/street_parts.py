# The things that stand round the street court, each built from flat faces that take their picture from
# the sheets tools/art/street_sheet.py paints. Every part is made with its front towards the north (-z)
# and its foot at the origin, and is then stood where src/render/streetPlan.ts says.
#
# There are two kinds of face. "set" is solid. "cut" has holes in it, from the second sheet: the rails of
# a fire escape, leaves, washing on a line.
import math

import numpy as np

from beach_parts import EAST, NORTH, ONE, P, UP, WEST, Part, cut, tone
from court_mesh import Face, add, cross, scale, sub, unit

CUT = {}  # where each piece is on the second sheet. Filled by the script that uses this, as P is.

IRON, STEEL, GALVANISED = "#22262b", "#3f6b5c", "#a9b0b8"
STONE, BROWN, TAR, SOOT = "#cfc4b2", "#7a4b3a", "#4b4744", "#2c2a2c"
YELLOW, RED, COBALT, ORANGE = "#f2b51d", "#c4262e", "#1f55d8", "#f4631e"


class Block(Part):
    def __init__(self, density=8.0):
        super().__init__(density)
        self.bucket("cut", "lit", density=density)

    @property
    def holes(self):
        return self.buckets["cut"].faces

    def sheer(self, points, piece, tint=ONE, share=(0.0, 0.0, 1.0, 1.0)):
        """A face with holes in it. Both of its sides are seen."""
        u0, v0, u1, v1 = CUT[piece]
        a, b, c, d = share
        rect = (u0 + (u1 - u0) * a, v0 + (v1 - v0) * b, u0 + (u1 - u0) * c, v0 + (v1 - v0) * d)
        self.face("cut", points, tint, rect=rect)

    def lay(self, other, at, turn=0.0, size=1.0, lean=0.0, side=0.0):
        before = len(self.faces)
        super().lay(other, at, turn, size, lean, side)
        if isinstance(other, Block) and other.holes:
            # the same turn, by way of a part that has them as its solid faces
            twin = Part()
            twin.faces.extend(other.holes)
            spare = Part()
            Part.lay(spare, twin, at, turn, size, lean, side)
            self.holes.extend(spare.faces)
        return self.faces[before:]

    def tile(self, o, u, v, wide, tall, piece, each, tint=ONE, density=None):
        self.panel(o, u, v, wide, tall, piece, tint, tile=(each, each), density=density)


# ---- the fronts ------------------------------------------------------------------------------

WIDE, SHOP_TALL = 7.5, 3.75
# Each front's cornice, as a share of the picture from its top; where it can be cut between two rows of
# windows, from the top; the colour of its brick; and the middles of its windows from the left.
FRONTS = (
    {"cornice": 0.118, "cuts": (0.344, 0.555, 0.779, 1.0), "brick": "#a34034", "at": (0.13, 0.38, 0.63, 0.86)},
    {"cornice": 0.115, "cuts": (0.336, 0.552, 0.768, 1.0), "brick": "#c79452", "at": (0.14, 0.38, 0.62, 0.86)},
    {"cornice": 0.098, "cuts": (0.330, 0.560, 0.790, 1.0), "brick": "#d8cbb0", "at": (0.15, 0.38, 0.62, 0.85)},
    {"cornice": 0.052, "cuts": (0.325, 0.550, 0.775, 1.0), "brick": "#7d4338", "at": (0.18, 0.51, 0.83)},
    {"cornice": 0.108, "cuts": (0.342, 0.585, 0.800, 1.0), "brick": "#7e4a3c", "at": (0.19, 0.50, 0.81)},
    {"cornice": 0.108, "cuts": (0.360, 0.612, 0.822, 1.0), "brick": "#ad3a30", "at": (0.20, 0.51, 0.82)},
    {"cornice": 0.106, "cuts": (0.370, 0.612, 0.836, 1.0), "brick": "#cfc0a6", "at": (0.15, 0.385, 0.625, 0.86)},
    {"cornice": 0.066, "cuts": (0.310, 0.556, 0.800, 1.0), "brick": "#bd6f3c", "at": (0.14, 0.38, 0.62, 0.86)},
)


def heights(kind, rows, wide=WIDE):
    """How high the upper part of a front is with so many rows of windows, and the picture's pieces from the top down: (from, to) as shares from its top."""
    cuts, tall = FRONTS[kind]["cuts"], 2 * wide
    if rows <= 4:
        pieces = [(0.0, cuts[rows - 1])]
    else:
        pieces = [(0.0, 1.0)]
        left = rows - 4
        while left > 0:
            n = min(left, 3)
            pieces.append((cuts[3 - n], 1.0) if n < 4 else (cuts[0], 1.0))
            left -= n
    return sum(b - a for a, b in pieces) * tall, pieces


def upper(p, kind, foot, rows, wide=WIDE, density=None, tint=ONE):
    """The windows and the cornice of a front, from `foot` up. Returns the height of its top."""
    total, pieces = heights(kind, rows, wide)
    tall, w = 2 * wide, wide / 2
    y = foot + total
    for a, b in pieces:
        h = (b - a) * tall
        p.quad([(w, y - h, 0), (-w, y - h, 0), (-w, y, 0), (w, y, 0)], rect=cut(f"front{kind}", 0, 1 - b, 1, 1 - a), tint=tint, density=density)
        y -= h
    top, c = foot + total, FRONTS[kind]["cornice"]
    low, out = top - c * tall, 0.20 + 2.6 * c
    deep = tone(SOOT, 1.3)
    p.quad([(w, low + 0.25 * c * tall, -out), (-w, low + 0.25 * c * tall, -out), (-w, top, -out), (w, top, -out)], rect=cut(f"front{kind}", 0, 1 - 0.75 * c, 1, 1), tint=tint, density=density)
    p.quad([(w, low, 0), (-w, low, 0), (-w, low + 0.25 * c * tall, -out), (w, low + 0.25 * c * tall, -out)], "plain", deep, density=density)
    p.quad([(w, top, -out), (-w, top, -out), (-w, top, 0.4), (w, top, 0.4)], "plain", tone(STONE, 0.6), density=density)
    for s in (1, -1):
        side = [(s * w, low, 0), (s * w, low + 0.25 * c * tall, -out), (s * w, top, -out), (s * w, top, 0)]
        p.quad(side if s < 0 else side[::-1], "plain", tone(FRONTS[kind]["brick"], 0.55), density=density)
    return top


def shop_front(p, k, wide=WIDE, density=None):
    """The ground floor. Its board stands out over the pavement."""
    w, h, out = wide / 2, wide / 2, 0.26
    p.quad([(w, 0, 0), (-w, 0, 0), (-w, h, 0), (w, h, 0)], f"shop{k}", density=density)
    low = 0.785 * h
    p.quad([(w, low, -out), (-w, low, -out), (-w, h, -out), (w, h, -out)], rect=cut(f"shop{k}", 0, 0.785, 1, 1), density=density)
    p.quad([(w, low, 0), (-w, low, 0), (-w, low, -out), (w, low, -out)], "plain", tone(SOOT) + (0.35,), density=density)
    p.quad([(w, h, -out), (-w, h, -out), (-w, h, 0), (w, h, 0)], "plain", tone(STONE, 0.5), density=density)
    for s in (1, -1):
        side = [(s * w, low, 0), (s * w, low, -out), (s * w, h, -out), (s * w, h, 0)]
        p.quad(side if s < 0 else side[::-1], "plain", tone(SOOT, 1.6), density=density)


def body(p, kind, wide, deep, top, sides="", density=2.5):
    """The brick of a building behind its front, on the sides that can be seen."""
    w, brick = wide / 2, tone(FRONTS[kind]["brick"], 1.45)
    if "E" in sides:
        p.tile((w, 0, deep), EAST, UP, deep, top - 0.1, "brick", 3.15, brick, density)
    if "W" in sides:
        p.tile((-w, 0, 0), WEST, UP, deep, top - 0.1, "brick", 3.15, brick, density)
    p.quad([(w, top - 0.35, 0.4), (-w, top - 0.35, 0.4), (-w, top - 0.35, deep), (w, top - 0.35, deep)], "stone", tone(TAR), density=1.5)
    p.quad([(-w, top - 0.35, 0.4), (w, top - 0.35, 0.4), (w, top, 0.4), (-w, top, 0.4)], "plain", tone(TAR), density=1.5)


def building(kind, rows, shop=None, sides="", deep=11.0, density=None, escape=None, awning=None, extra=(), wide=WIDE):
    p = Block(density or 8.0)
    foot = SHOP_TALL if shop is not None else 0.0
    if shop is not None:
        shop_front(p, shop, wide, density)
    top = upper(p, kind, foot, rows, wide, density)
    body(p, kind, wide, deep, top, sides)
    if escape is not None:
        p.lay(fire_escape(kind, rows, foot), (wide * (0.5 - escape), 0, 0))
    if awning is not None:
        p.lay(cloth_awning(awning, wide * 0.92), (0, 2.86, -0.26))
    for what, at in extra:
        p.lay(what, (at[0], top + at[1] if at[1] <= 0 else at[1], at[2]))
    return p, top


def fire_escape(kind, rows, foot, wide=3.3):
    """Iron landings one above another with stairs between them, and a ladder that ends out of reach."""
    p = Block(9.0)
    iron, out, w = tone(IRON, 1.5), 1.12, wide / 2
    cuts = FRONTS[kind]["cuts"]
    total, pieces = heights(kind, rows)
    top = foot + total
    floors, y = [], top
    for a, b in pieces:
        for i, c in enumerate(cuts):
            if a < c <= b + 1e-6:
                floors.append(y - (c - a) * 2 * WIDE)
        y -= (b - a) * 2 * WIDE
    floors = sorted(floors)
    for i, f in enumerate(floors):
        f += 0.26
        p.sheer([(w, f, 0), (-w, f, 0), (-w, f, -out), (w, f, -out)], "grate")
        p.slab((-w, f - 0.07, -out - 0.03), (w, f, -out), iron, "plain", skip="U")
        for s in (1, -1):
            p.bar((s * w, f - 0.03, 0), (s * w, f - 0.03, -out), 0.05, 0.07, iron, "plain", ends=False)
            p.bar((s * (w - 0.1), f - 0.72, -0.02), (s * (w - 0.1), f - 0.04, -out + 0.1), 0.04, 0.04, iron, "plain", ends=False)
            p.sheer([(s * w, f, 0), (s * w, f, -out), (s * w, f + 0.95, -out), (s * w, f + 0.95, 0)], "rail", share=(0, 0, 0.34, 1))
        p.sheer([(w, f, -out), (-w, f, -out), (-w, f + 0.95, -out), (w, f + 0.95, -out)], "rail")
        if i + 1 < len(floors):
            h = floors[i + 1] + 0.26 - f
            s = 1 if i % 2 else -1
            for z in (-out + 0.14, -out + 0.62):
                p.sheer([(s * 1.35, f, z), (-s * 1.05, f, z), (-s * 1.05, f + h, z), (s * 1.35, f + h, z)], "stair")
    f = floors[0] + 0.26
    for x in (-0.95, -0.55):
        p.bar((x, f - 2.1, -out - 0.05), (x, f + 1.0, -out - 0.05), 0.04, 0.04, iron, "plain")
    for k in range(6):
        p.bar((-0.95, f - 1.9 + 0.36 * k, -out - 0.05), (-0.55, f - 1.9 + 0.36 * k, -out - 0.05), 0.03, 0.03, iron, "plain", ends=False)
    return p


def cloth_awning(k, wide, out=1.25, drop=0.72):
    p = Block(9.0)
    w = wide / 2
    p.quad([(w, 0, -out), (-w, 0, -out), (-w, drop, 0), (w, drop, 0)], f"stripes{k}")
    p.quad([(w, -0.24, -out), (-w, -0.24, -out), (-w, 0, -out), (w, 0, -out)], f"stripes{k}")
    p.quad([(-w, 0, -out), (w, 0, -out), (w, drop, -0.01), (-w, drop, -0.01)], f"stripes{k}", tone("#8a7a6a"))
    for s in (1, -1):
        a, b, c = (s * w, 0, -out), (s * w, 0, 0), (s * w, drop, 0)
        p.quad([a, b, c] if s > 0 else [b, a, c], "plain", tone("#c9b9a0"))
    return p


def blade(k):
    """A lit sign that stands out from the wall, over the heads of whoever passes."""
    p = Block(12.0)
    h, out, wide = 3.5, 0.32, 0.98
    p.quad([(0.09, 0, -out), (0.09, 0, -out - wide), (0.09, h, -out - wide), (0.09, h, -out)], f"blade{k}")
    p.quad([(-0.09, 0, -out - wide), (-0.09, 0, -out), (-0.09, h, -out), (-0.09, h, -out - wide)], f"blade{k}")
    p.quad([(0.09, 0, -out - wide), (-0.09, 0, -out - wide), (-0.09, h, -out - wide), (0.09, h, -out - wide)], "plain", tone("#e9dcc0"))
    p.quad([(0.09, h, -out - wide), (-0.09, h, -out - wide), (-0.09, h, -out), (0.09, h, -out)], "plain", tone("#e9dcc0"))
    for y in (0.35, h - 0.35):
        p.bar((0, y, 0), (0, y, -out), 0.06, 0.06, tone(IRON), "plain", ends=False)
    return p


# ---- on the roofs ----------------------------------------------------------------------------


def tank(r=1.55, legs=2.7, h=3.1):
    """The wooden water tank of an old New York roof, on its iron legs."""
    p = Block(7.0)
    iron, wood = tone(IRON, 1.6), tone("#a87b54")
    for a in range(4):
        t = math.pi / 4 + a * math.pi / 2
        t2 = t + math.pi / 2
        x, z, x2, z2 = (r * 0.92 * f(q) for f, q in ((math.cos, t), (math.sin, t), (math.cos, t2), (math.sin, t2)))
        p.bar((x * 1.12, 0, z * 1.12), (x, legs, z), 0.14, 0.14, iron, "plain", ends=False)
        p.bar((x * 1.1, 0.3, z * 1.1), (x2, legs - 0.2, z2), 0.05, 0.05, iron, "plain", ends=False)
        p.bar((x2 * 1.1, 0.3, z2 * 1.1), (x, legs - 0.2, z), 0.05, 0.05, iron, "plain", ends=False)
    p.post(0, 0, r * 1.05, legs, legs + 0.14, iron, 12, "plain")
    p.post(0, 0, r, legs + 0.14, legs + h, wood, 14, "wood", along=1.4, top=r * 0.95, cap=False)
    for k in range(4):
        y = legs + 0.45 + 0.7 * k
        p.post(0, 0, r * 1.012 - 0.01 * k, y, y + 0.06, iron, 14, "plain", cap=False)
    for i in range(14):
        a, b = (2 * math.pi * j / 14 for j in (i, i + 1))
        e = r * 1.12
        p.quad([(e * math.cos(b), legs + h, e * math.sin(b)), (e * math.cos(a), legs + h, e * math.sin(a)), (0, legs + h + 1.15, 0)], "wood", tone("#6d5a4c" if i % 2 else "#786353"))
    return p


def stairhead(wide=2.6, deep=3.2, h=2.5, tint="#8a5a48"):
    p = Block(4.0)
    w = wide / 2
    p.slab((-w, 0, 0), (w, h, deep), tone(tint, 1.4), "brick", None, skip="D")
    p.slab((-w - 0.1, h, -0.1), (w + 0.1, h + 0.14, deep + 0.1), tone(TAR), "plain", skip="D")
    p.quad([(0.5, 0, -0.02), (-0.5, 0, -0.02), (-0.5, 2.05, -0.02), (0.5, 2.05, -0.02)], "plain", tone("#5d3a30"))
    return p


def chimney(h=1.7):
    p = Block(4.0)
    p.slab((-0.55, 0, -0.35), (0.55, h, 0.35), tone("#9a4a3a", 1.4), "brick", None, skip="D")
    p.slab((-0.62, h, -0.42), (0.62, h + 0.12, 0.42), tone(STONE), "plain")
    for x in (-0.28, 0.28):
        p.post(x, 0, 0.13, h + 0.12, h + 0.55, tone("#b0603f"), 6, "plain")
    return p


def aerial():
    p = Block(6.0)
    p.sheer([(0.7, 0, 0), (-0.7, 0, 0), (-0.7, 2.2, 0), (0.7, 2.2, 0)], "aerial")
    p.sheer([(0, 0, 0.7), (0, 0, -0.7), (0, 2.2, -0.7), (0, 2.2, 0.7)], "aerial")
    return p


def hoarding(wide=8.4, tall=3.5, up=1.5):
    """A big painted board on a frame, up on a roof."""
    p = Block(8.0)
    iron, w = tone(IRON, 1.5), wide / 2
    p.panel((w, up, 0), NORTH, UP, wide, tall, "billboard")
    p.quad([(-w, up, 0.12), (w, up, 0.12), (w, up + tall, 0.12), (-w, up + tall, 0.12)], "plain", iron)
    p.slab((-w - 0.06, up + tall, -0.06), (w + 0.06, up + tall + 0.1, 0.18), iron, "plain")
    p.slab((-w - 0.06, up - 0.12, -0.5), (w + 0.06, up, 0.18), iron, "plain")
    for x in (-w + 0.4, -w / 3, w / 3, w - 0.4):
        p.bar((x, 0, 0.05), (x, up, 0.05), 0.12, 0.12, iron, "plain", ends=False)
        p.bar((x, 0, 1.7), (x, up + tall * 0.8, 0.12), 0.08, 0.08, iron, "plain", ends=False)
    return p


# ---- the brownstones -------------------------------------------------------------------------


def brownstone(kind, wide=6.5, rows=3, foot=1.28, door_tint=ONE, sides="", flip=False):
    """A terraced house with a stoop up to its front door."""
    p = Block(8.0)
    w, stone = wide / 2, tone(FRONTS[kind]["brick"], 1.15)
    p.quad([(w, 0, -0.12), (-w, 0, -0.12), (-w, foot, -0.12), (w, foot, -0.12)], "stone", stone)
    p.quad([(w, foot, -0.12), (-w, foot, -0.12), (-w, foot, 0), (w, foot, 0)], "stone", stone)
    top = upper(p, kind, foot, rows, wide)
    body(p, kind, wide, 11.0, top, sides)
    s = -1 if flip else 1
    at = s * wide * (0.5 - FRONTS[kind]["at"][0])
    # two windows half under the ground
    for x in (at - s * 2.1, at - s * 4.05):
        p.slab((x - 0.5, 0.28, -0.17), (x + 0.5, 1.02, -0.12), tone("#1e2228") + (0.0,), "plain", skip="S")
        p.slab((x - 0.6, 1.02, -0.22), (x + 0.6, 1.12, -0.12), tone(STONE), "stone", skip="S")
    # the door and what is round it
    d, h = 0.80, 3.35
    p.quad([(at + d, foot, -0.16), (at - d, foot, -0.16), (at - d, foot + h, -0.16), (at + d, foot + h, -0.16)], "door", door_tint, density=14.0)
    for q in (1, -1):
        p.slab((at + q * (d + 0.09) - 0.09, foot, -0.26), (at + q * (d + 0.09) + 0.09, foot + h, 0), stone, "stone", skip="SD")
    p.slab((at - d - 0.3, foot + h, -0.5), (at + d + 0.3, foot + h + 0.22, 0), tone(FRONTS[kind]["brick"], 1.4), "stone", skip="S")
    # the steps
    n, run, half = 7, 0.30, 0.82
    pale = tone("#b58d76" if kind != 6 else "#d9cdb8")
    for i in range(n):
        y1, z0 = foot * (n - i) / n, -0.71 - run * (i + 1)
        p.slab((at - half, 0, z0), (at + half, y1, z0 + run), pale, "stone", skip="SD", density=9.0)
    p.slab((at - half, 0, -0.71), (at + half, foot, -0.16), pale, "stone", skip="SDN", density=9.0)
    far = -0.71 - run * n
    for q in (1, -1):
        x = at + q * (half + 0.10)
        p.quad([(x + 0.10, 0, -0.16), (x + 0.10, 0, far), (x + 0.10, 0.34, far), (x + 0.10, foot + 0.12, -0.16)], "stone", stone)
        p.quad([(x - 0.10, 0, far), (x - 0.10, 0, -0.16), (x - 0.10, foot + 0.12, -0.16), (x - 0.10, 0.34, far)], "stone", stone)
        p.quad([(x + 0.10, 0, far), (x - 0.10, 0, far), (x - 0.10, 0.34, far), (x + 0.10, 0.34, far)], "stone", stone)
        p.quad([(x + 0.10, 0.34, far), (x - 0.10, 0.34, far), (x - 0.10, foot + 0.12, -0.16), (x + 0.10, foot + 0.12, -0.16)], "stone", tone(FRONTS[kind]["brick"], 1.5))
        p.sheer([(x, 0.34, far), (x, foot + 0.12, -0.16), (x, foot + 0.98, -0.16), (x, 1.2, far)], "banister")
        p.post(x, far - 0.02, 0.07, 0, 1.34, tone(IRON, 1.5), 6, "plain")
        p.ball((x, 1.42, far - 0.02), 0.09, tone(IRON, 1.8), 4, 6)
    # railings along the pavement
    a0, a1 = sorted((at - s * (half + 0.3), -s * w))
    p.sheer([(a1, 0, far + 0.4), (a0, 0, far + 0.4), (a0, 1.0, far + 0.4), (a1, 1.0, far + 0.4)], "banister")
    return p, top


# ---- on the pavement -------------------------------------------------------------------------


def lamp_post(tall):
    """A street lamp: a fluted post with a long arm out over the road."""
    p = Block(8.0)
    iron = tone("#3b4a44", 1.2)
    p.post(0, 0, 0.21, 0, 0.55, iron, 8, "plain", top=0.17)
    p.post(0, 0, 0.12, 0.55, tall - 0.9, iron, 8, "plain", top=0.075, cap=False)
    points = [(0, tall - 0.95, 0), (0, tall - 0.35, -0.35), (0, tall, -1.05), (0, tall + 0.05, -1.9)]
    for a, b in zip(points, points[1:]):
        p.bar(a, b, 0.09, 0.09, iron, "plain", ends=False)
    p.bar((0, tall - 1.6, 0), (0, tall - 0.12, -1.0), 0.045, 0.045, iron, "plain", ends=False)
    p.slab((-0.16, tall - 0.03, -2.55), (0.16, tall + 0.12, -1.85), iron, "plain", skip="D")
    p.quad([(-0.14, tall - 0.04, -2.5), (0.14, tall - 0.04, -2.5), (0.14, tall - 0.04, -1.92), (-0.14, tall - 0.04, -1.92)], "plain", tone("#ffe6b0") + (1.0,))
    return p


def signal_post(reach, up, name):
    """A post at a corner with an arm out to its right over the road, a signal at the end of it and another half way, and the name of the street."""
    p = Block(9.0)
    iron = tone("#4a524e", 1.3)
    p.post(0, 0, 0.2, 0, 0.5, iron, 8, "plain", top=0.16)
    p.post(0, 0, 0.12, 0.5, up + 0.75, iron, 8, "plain", top=0.09)
    p.bar((0, up + 0.55, 0), (-reach, up + 0.72, 0), 0.10, 0.10, iron, "plain")
    p.bar((0, up - 0.35, 0), (-reach * 0.36, up + 0.60, 0), 0.05, 0.05, iron, "plain", ends=False)
    for k in (0.62, 1.0):
        x, y = -reach * k + 0.06, up - 0.62
        for q, z in ((1, -0.13), (-1, 0.13)):
            a, b = (x + 0.19 * q, x - 0.19 * q)
            p.quad([(a, y, z), (b, y, z), (b, y + 1.05, z), (a, y + 1.05, z)], "signal", density=16.0)
        p.slab((x - 0.19, y, -0.13), (x + 0.19, y + 1.05, 0.13), tone(YELLOW), "plain", skip="NS")
        p.bar((x, y + 1.05, 0), (x, up + 0.7, 0), 0.05, 0.05, iron, "plain", ends=False)
    for q, z in ((1, -0.03), (-1, 0.03)):
        a, b = (-1.15 + 0.95 * q, -1.15 - 0.95 * q)
        p.quad([(a, up + 0.02, z), (b, up + 0.02, z), (b, up + 0.40, z), (a, up + 0.40, z)], name, density=16.0)
    p.slab((-0.14, 2.35, -0.30), (0.14, 2.75, -0.13), tone(YELLOW), "plain")
    return p


def hydrant():
    p = Block(18.0)
    red, k = tone("#c9302b"), 8
    p.post(0, 0, 0.17, 0, 0.07, red, k, "plain")
    p.post(0, 0, 0.115, 0.07, 0.56, red, k, "plain")
    p.post(0, 0, 0.15, 0.56, 0.62, red, k, "plain")
    p.ball((0, 0.62, 0), 0.135, red, 5, k)
    p.post(0, 0, 0.035, 0.74, 0.81, tone("#e9e4d8"), 5, "plain")
    for s in (1, -1):
        p.bar((0, 0.44, 0), (s * 0.23, 0.44, 0), 0.11, 0.11, tone("#e9e4d8"), "plain")
    p.bar((0, 0.40, 0), (0, 0.40, -0.23), 0.14, 0.14, red, "plain")
    return p


def mailbox():
    p = Block(14.0)
    blue, w = tone("#1c4fa8"), 0.28
    for x in (-0.22, 0.22):
        for z in (-0.2, 0.2):
            p.bar((x, 0, z), (x, 0.2, z), 0.05, 0.05, blue, "plain", ends=False)
    p.slab((-w, 0.2, -0.26), (w, 0.95, 0.26), blue, "plain", skip="U")
    n = 6
    ring = [(0.95 + 0.27 * math.sin(math.pi * i / n), -0.26 * math.cos(math.pi * i / n)) for i in range(n + 1)]
    for (y0, z0), (y1, z1) in zip(ring, ring[1:]):
        p.quad([(w, y0, z0), (-w, y0, z0), (-w, y1, z1), (w, y1, z1)], "plain", blue)
        for s in (1, -1):
            tri = [(s * w, 0.95, 0), (s * w, y0, z0), (s * w, y1, z1)]
            p.quad(tri if s < 0 else tri[::-1], "plain", blue)
    p.slab((-0.2, 0.80, -0.285), (0.2, 0.90, -0.26), tone("#dfe6f2"), "plain")
    return p


def news_boxes():
    p = Block(14.0)
    for i, c in enumerate((RED, YELLOW, "#2b8a5a")):
        x = 0.55 * (i - 1)
        p.slab((x - 0.22, 0.25, -0.2), (x + 0.22, 1.12, 0.2), tone(c), "plain")
        p.slab((x - 0.17, 0.62, -0.215), (x + 0.17, 0.98, -0.2), tone("#dcd6c6"), "plain")
        p.post(x, 0, 0.09, 0, 0.25, tone(SOOT), 6, "plain", cap=False)
    return p


def bin_():
    p = Block(12.0)
    n, r = 6, 0.27
    for i in range(n):
        a, b = (2 * math.pi * j / n for j in (i, i + 1))
        p.sheer([(r * math.cos(a), 0.02, r * math.sin(a)), (r * math.cos(b), 0.02, r * math.sin(b)), (r * 1.15 * math.cos(b), 0.86, r * 1.15 * math.sin(b)), (r * 1.15 * math.cos(a), 0.86, r * 1.15 * math.sin(a))], "basket", share=(0, 0, 0.5, 1))
    p.post(0, 0, r * 0.9, 0.05, 0.62, tone("#3a3d42"), n, "plain")
    return p


def cart():
    """A cart that sells hot dogs, under an umbrella."""
    p = Block(12.0)
    w = 0.95
    p.slab((-w, 0.42, -0.4), (w, 1.05, 0.4), tone("#d6dbe0"), "steel", 3.0)
    p.quad([(0.72, 0.5, -0.41), (-0.72, 0.5, -0.41), (-0.72, 1.0, -0.41), (0.72, 1.0, -0.41)], "cart", density=20.0)
    p.quad([(-0.72, 0.5, 0.41), (0.72, 0.5, 0.41), (0.72, 1.0, 0.41), (-0.72, 1.0, 0.41)], "cart", density=20.0)
    p.slab((-w - 0.06, 1.05, -0.47), (w + 0.06, 1.10, 0.47), tone("#eef1f3"), "plain")
    p.slab((-0.8, 1.10, -0.2), (-0.1, 1.32, 0.25), tone("#c3c9cf"), "plain")
    for x in (-0.55, 0.55):
        for z in (-0.42, 0.42):
            p.ball((x, 0.24, z), 0.24, tone(SOOT), 4, 8)
    p.post(0.35, 0, 0.03, 1.1, 2.55, tone("#e8e8e8"), 6, "plain", cap=False)
    n, r = 8, 1.35
    for i in range(n):
        a, b = (2 * math.pi * (j + 0.5) / n for j in (i, i + 1))
        c = tone(RED if i % 2 else "#ffc21f")
        pa, pb = ((0.35 + r * math.cos(q), 2.18, r * math.sin(q)) for q in (a, b))
        p.quad([pb, pa, (0.35, 2.78, 0)], "plain", c)
        p.quad([pa, pb, (0.35, 2.76, 0)], "plain", tuple(0.6 * v for v in c))
    return p


def steam_stack(tall, r=0.36):
    """The striped pipe that carries steam up out of a hole in the road."""
    p = Block(12.0)
    n = 6
    p.post(0, 0, r * 1.5, 0, 0.12, tone("#8b8f94"), 12, "plain")
    for i in range(n):
        y0, y1 = 0.12 + (tall - 0.12) * i / n, 0.12 + (tall - 0.12) * (i + 1) / n
        p.post(0, 0, r, y0, y1, tone("#ff6a1a" if i % 2 == 0 else "#f7f3ea"), 12, "plain", cap=i == n - 1)
    return p


def crates():
    p = Block(12.0)
    for x, y, z, c in ((0, 0, 0, "#c08a55"), (0.55, 0, 0.05, "#a8763f"), (0.24, 0.32, 0.02, "#d09a60")):
        p.slab((x - 0.25, y, z - 0.18), (x + 0.25, y + 0.31, z + 0.18), tone(c), "wood", 1.2)
    return p


def pit(size=1.5):
    """The square of earth a street tree stands in, with an iron edge."""
    p = Block(8.0)
    s = size / 2
    p.quad([(s, 0.03, -s), (-s, 0.03, -s), (-s, 0.03, s), (s, 0.03, s)], "stone", tone("#5a4433"))
    for a, b in (((-s, -s), (s, -s)), ((s, -s), (s, s)), ((s, s), (-s, s)), ((-s, s), (-s, -s))):
        p.bar((a[0], 0.10, a[1]), (b[0], 0.10, b[1]), 0.05, 0.2, tone(IRON, 1.5), "plain", ends=False)
    return p


# Three kinds of street tree late in September: one still green, one on the turn, one gold.
LEAVES = ("#7c9a4e", "#a9a84a", "#e6b13c")


def tree(kind, tall, rng):
    """A street tree: a trunk that forks, and sprays of leaves about it. Returns the part and, for the light, the middle and the size of its crown."""
    p = Block(6.0)
    bark = tone("#6b5546")
    fork, r = tall * 0.36, 0.028 * tall * 0.62
    p.post(0, 0, r, 0, fork, bark, 7, "wood", along=2.2, top=r * 0.72, cap=False)
    crown, reach = tall * 0.68, tall * 0.29
    limbs = []
    for i in range(5):
        a = 2 * math.pi * (i + 0.3 * rng.random()) / 5 + kind
        end = (reach * 0.62 * math.cos(a), crown + tall * 0.08 * rng.uniform(-1, 1), reach * 0.62 * math.sin(a))
        p.bar((0, fork - 0.1, 0), end, 0.09, 0.09, bark, "wood", 2.2, ends=False)
        limbs.append(end)
    n, core = 40, 9
    for i in range(n + core):
        # the first few are in the middle, dark, so that no gap goes right through
        deep = i < core
        t = (i + 0.5) / core if deep else (i - core + 0.5) / n
        up = 1 - 2 * t
        ring, a = math.sqrt(max(0.0, 1 - up * up)), i * 2.39996 + kind
        shell = 0.34 if deep else rng.uniform(0.66, 1.0)
        c = (reach * 1.05 * ring * math.cos(a) * shell, crown + tall * 0.27 * up * shell, reach * 1.05 * ring * math.sin(a) * shell)
        size = reach * (1.15 if deep else rng.uniform(0.78, 1.08))
        # each spray leans to face away from the middle, more or less
        way = unit((c[0] + 0.3 * rng.uniform(-1, 1), (c[1] - crown) * 0.8 + 0.5 * rng.uniform(-0.6, 1), c[2] + 0.3 * rng.uniform(-1, 1)))
        u = unit(cross((0.0, 1.0, 0.0) if abs(way[1]) < 0.95 else (1.0, 0.0, 0.0), way))
        v = cross(way, u)
        q = [add(c, add(scale(u, a_ * size), scale(v, b_ * size))) for a_, b_ in ((-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5))]
        inner = 0.30 if deep else 0.30 + 0.70 * (shell - 0.66) / 0.34
        low = 0.62 + 0.38 * (up * 0.5 + 0.5)
        # every spray a little greener or a little further gone than the next
        c = [v * (1 + 0.16 * rng.uniform(-1, 1) * (1 if k != 2 else 0.4)) for k, v in enumerate(tone(LEAVES[kind]))]
        p.sheer(q, f"leaves{(i + kind) % 4}", (*(min(1.0, v * inner * low * 1.12) for v in c), 1.0))
    return p


# ---- cars ------------------------------------------------------------------------------------

# From the nose to the tail: how far along, how high the top is, and half the width up there, in shares of
# the length, metres and metres. Then the width, and where the two axles are.
CARS = (
    {"name": "cab", "long": 4.72, "half": 0.92, "belt": 0.96, "wheels": (0.205, 0.795), "r": 0.345, "wide": 2.12, "tall": 1.90,
     "line": ((0.0, 0.62, 0.70), (0.035, 0.90, 0.80), (0.29, 1.13, 0.82), (0.485, 1.585, 0.60), (0.72, 1.585, 0.60), (0.865, 1.22, 0.76), (0.985, 1.16, 0.76), (1.0, 0.80, 0.80))},
    {"name": "car", "long": 4.86, "half": 0.95, "belt": 1.10, "wheels": (0.205, 0.80), "r": 0.39, "wide": 2.23, "tall": 2.05,
     "line": ((0.0, 0.70, 0.74), (0.03, 1.08, 0.84), (0.27, 1.32, 0.86), (0.455, 1.86, 0.66), (0.93, 1.88, 0.66), (0.985, 1.30, 0.80), (1.0, 0.80, 0.84))},
    {"name": "van", "long": 5.70, "half": 1.00, "belt": 1.20, "wheels": (0.185, 0.815), "r": 0.40, "wide": 2.70, "tall": 2.95,
     "line": ((0.0, 0.75, 0.80), (0.03, 1.22, 0.90), (0.16, 1.62, 0.90), (0.31, 2.55, 0.80), (0.40, 2.82, 0.80), (0.97, 2.82, 0.82), (1.0, 2.60, 0.86))},
)


def car(kind, tint=ONE):
    """Built from the three pictures of it. Its nose is towards the north and its wheels stand at nought."""
    spec, p = CARS[kind], Block(8.0)
    name, long, half, belt, wide, tall = (spec[k] for k in ("name", "long", "half", "belt", "wide", "tall"))
    low, dark = 0.26, tuple(0.35 * v for v in tone(SOOT))
    z = lambda s: (s - 0.5) * long
    side = lambda s, y: (min(1.0, max(0.0, s)), min(1.0, max(0.0, y / tall)))
    across = lambda x, y: (min(1.0, max(0.0, 0.5 + x / wide)), min(1.0, max(0.0, y / tall)))

    def on(piece, places):
        u0, v0, u1, v1 = P[f"{name}_{piece}"]
        return [(u0 + (u1 - u0) * a, v0 + (v1 - v0) * b) for a, b in places]

    line = spec["line"]
    for (s0, y0, w0), (s1, y1, w1) in zip(line, line[1:]):
        b0, b1 = min(belt, y0 - 0.02), min(belt, y1 - 0.02)
        for q in (1, -1):
            for lo, hi, x_lo, x_hi in (((low, low), (b0, b1), (half, half), (half, half)), ((b0, b1), (y0, y1), (half, half), (w0, w1))):
                points = [(q * x_lo[0], lo[0], z(s0)), (q * x_lo[1], lo[1], z(s1)), (q * x_hi[1], hi[1], z(s1)), (q * x_hi[0], hi[0], z(s0))]
                uv = on("side", [side(s0, lo[0]), side(s1, lo[1]), side(s1, hi[1]), side(s0, hi[0])])
                # the picture has its nose to the left: right as it is on the car's own left side, and turned round on the other
                if q > 0:
                    points, uv = points[::-1], uv[::-1]
                p.quad(points, tint=tint, uv=uv)
        steep = (y1 - y0) / max(1e-6, (s1 - s0) * long)
        points = [(w1, y1, z(s1)), (w0, y0, z(s0)), (-w0, y0, z(s0)), (-w1, y1, z(s1))]
        if steep > 0.06:
            uv = on("nose", [across(-x, y) for x, y, _ in points])
        elif steep < -0.06:
            uv = on("tail", [across(x, y) for x, y, _ in points])
        else:
            uv = on("side", [(0.42, 0.40), (0.40, 0.40), (0.40, 0.42), (0.42, 0.42)])
        p.quad(points, tint=tint, uv=uv)
    y0, y1 = line[0][1], line[-1][1]
    points = [(half, low, z(0)), (-half, low, z(0)), (-half, y0, z(0)), (half, y0, z(0))]
    p.quad(points, tint=tint, uv=on("nose", [across(-x, y) for x, y, _ in points]))
    points = [(-half, low, z(1)), (half, low, z(1)), (half, y1, z(1)), (-half, y1, z(1))]
    p.quad(points, tint=tint, uv=on("tail", [across(x, y) for x, y, _ in points]))
    p.quad([(half, low, z(1)), (-half, low, z(1)), (-half, low, z(0)), (half, low, z(0))], "plain", dark)
    r, n = spec["r"], 8
    for s in spec["wheels"]:
        ring = [(math.cos(2 * math.pi * i / n + math.pi / n), math.sin(2 * math.pi * i / n + math.pi / n)) for i in range(n)]
        for q in (1, -1):
            x = q * (half + 0.012)
            rim = [(x, r + r * b, z(s) + r * a) for a, b in ring]
            uv = on("side", [side(s + r * a / long, r + r * b) for a, b in ring])
            if q > 0:
                rim, uv = rim[::-1], uv[::-1]
            for i in range(1, n - 1, 2):
                k = [0, i, i + 1] + ([i + 2] if i + 2 < n else [])
                p.quad([rim[j] for j in k], tint=ONE, uv=[uv[j] for j in k])
            for i in range(n):
                (a0, b0), (a1, b1) = ring[i], ring[(i + 1) % n]
                if min(b0, b1) < 0.45:
                    tread = [(x, r + r * b0, z(s) + r * a0), (x, r + r * b1, z(s) + r * a1), (x - q * 0.24, r + r * b1, z(s) + r * a1), (x - q * 0.24, r + r * b0, z(s) + r * a0)]
                    p.quad(tread if q > 0 else tread[::-1], "plain", dark)
    if name == "cab":
        s = 0.585
        p.slab((-0.36, 1.585, z(s) - 0.13), (0.36, 1.86, z(s) + 0.13), tone("#fff4d2") + (0.75,), "plain", skip="D")
    for q in (1, -1):
        m = line[2]
        p.slab((q * (half + 0.10) - 0.10, belt + 0.02, z(m[0] + 0.05) - 0.05), (q * (half + 0.10) + 0.10, belt + 0.20, z(m[0] + 0.05) + 0.05), tone(SOOT), "plain")
    return p


def carriage(long=15.4, wide=2.9, floor=0.55, tall=3.15):
    """One car of the train, along x, its floor over the rails."""
    p = Block(6.0)
    w, l = wide / 2, long / 2
    top = floor + tall
    p.quad([(l, floor, -w), (-l, floor, -w), (-l, top - 0.22, -w), (l, top - 0.22, -w)], "train")
    p.quad([(-l, floor, w), (l, floor, w), (l, top - 0.22, w), (-l, top - 0.22, w)], "train")
    p.quad([(l, floor, w), (l, floor, -w), (l, top - 0.22, -w), (l, top - 0.22, w)], "train_end")
    p.quad([(-l, floor, -w), (-l, floor, w), (-l, top - 0.22, w), (-l, top - 0.22, -w)], "train_end")
    roof = tone("#9aa3b0")
    ring = [(-w, top - 0.22), (-w * 0.72, top + 0.05), (0, top + 0.16), (w * 0.72, top + 0.05), (w, top - 0.22)]
    for (z0, y0), (z1, y1) in zip(ring, ring[1:]):
        p.quad([(l, y0, z0), (-l, y0, z0), (-l, y1, z1), (l, y1, z1)], "plain", roof)
    for q in (1, -1):
        end = [(q * l, y, z) for z, y in ring]
        end = end if q < 0 else end[::-1]
        p.quad([end[0], end[1], end[2]], "plain", roof)
        p.quad([end[0], end[2], end[3]], "plain", roof)
        p.quad([end[0], end[3], end[4]], "plain", roof)
        x = q * long * 0.33
        p.slab((x - 1.3, 0.05, -w * 0.82), (x + 1.3, floor, w * 0.82), tone(SOOT), "plain", skip="U")
    p.slab((-1.6, 0.18, -w * 0.9), (1.6, floor, w * 0.9), tone(SOOT, 1.5), "plain", skip="U")
    return p


# ---- the railway -----------------------------------------------------------------------------


def railway(m, near):
    """The iron legs, the girders and the track of a railway over the street."""
    r = m["RAILWAY"]
    p = Block(6.0)
    z0, z1, under, top, x_end = r["z0"], r["z1"], r["under"], r["top"], r["x"]
    paint, pale = tone(STEEL, 1.25), tone(STEEL, 1.6)
    step_ = r["every"]
    xs = []
    x = r["first"]
    while x < x_end:
        xs += [x, -x]
        x += step_
    for x in sorted(xs):
        close = abs(x) < near
        d = 8.0 if close else 3.0
        for z in (z0 + 0.25, z1 - 0.25):
            p.slab((x - 0.36, 0 - 0.14, z - 0.36), (x + 0.36, 0.42, z + 0.36), tone("#a9a195"), "stone", skip="D", density=d)
            if close:
                for q in (-0.19, 0.19):
                    p.slab((x + q - 0.025, 0.42, z - 0.2), (x + q + 0.025, under, z + 0.2), paint, "steel", 4.0, skip="UD", density=d)
                p.slab((x - 0.17, 0.42, z - 0.03), (x + 0.17, under, z + 0.03), paint, "steel", 4.0, skip="UDEW", density=d)
                q = 1 if z < (z0 + z1) / 2 else -1
                p.bar((x, under - 1.25, z), (x, under + 0.02, z + q * 1.25), 0.2, 0.14, paint, "steel", 4.0, ends=False)
                for s in (1, -1):
                    p.bar((x, under - 1.0, z), (x + s * 1.0, under + 0.02, z), 0.14, 0.12, paint, "steel", 4.0, ends=False)
            else:
                p.slab((x - 0.2, 0.42, z - 0.2), (x + 0.2, under, z + 0.2), paint, "steel", 4.0, skip="UD", density=d)
        p.slab((x - 0.2, under - 0.02, z0), (x + 0.2, top - 0.35, z1), paint, "steel", 4.0, skip="U", density=d * 0.7)
    n = round(2 * x_end / 5.2)
    for i in range(n):
        a, b = -x_end + 2 * x_end * i / n, -x_end + 2 * x_end * (i + 1) / n
        close = abs((a + b) / 2) < near
        d = 7.0 if close else 2.0
        for z, q in ((z0, 1), (z1, -1)):
            p.slab((a, under + 0.05, z - 0.09), (b, top - 0.12, z + 0.09), paint, "steel", None, skip="UDEW", density=d)
            p.slab((a, under - 0.02, z - 0.2), (b, under + 0.05, z + 0.2), pale, "plain", skip="EW", density=d * 0.6)
            p.slab((a, top - 0.12, z - 0.22), (b, top - 0.04, z + 0.22), pale, "plain", skip="EW", density=d * 0.6)
            p.sheer([(b, top - 0.04, z - 0.12 * q), (a, top - 0.04, z - 0.12 * q), (a, top + 0.98, z - 0.12 * q), (b, top + 0.98, z - 0.12 * q)], "track")
        p.sheer([(a, top - 0.2, z0 + 0.1), (b, top - 0.2, z0 + 0.1), (b, top - 0.2, z1 - 0.1), (a, top - 0.2, z1 - 0.1)], "ties")
        for z in ((z0 + z1) / 2 - 2.45, (z0 + z1) / 2 - 1.02, (z0 + z1) / 2 + 1.02, (z0 + z1) / 2 + 2.45):
            p.slab((a, top - 0.2, z - 0.04), (b, top, z + 0.04), tone("#9b8f86"), "plain", skip="DEW", density=1.0)
    return p


# ---- on the lot ------------------------------------------------------------------------------


def seats(wide, rows, deep, rise):
    """Planks on a steel frame, in the court's own colours. It faces north, and its front row is at nought."""
    p = Block(12.0)
    w, frame = wide / 2, tone("#5a6470")
    for r in range(rows):
        y, z = rise * (r + 1) + 0.06, r * deep
        for k in range(2):
            p.slab((-w, y - 0.045, z + 0.19 * k), (w, y, z + 0.165 + 0.19 * k), tone(COBALT if r % 2 == 0 else "#f2b51d", 1.5), "wood", 4.0, skip="D")
        if r:
            for k in range(2):
                p.slab((-w, y - rise - 0.05, z - 0.30 + 0.21 * k), (w, y - rise - 0.005, z - 0.11 + 0.21 * k), tone("#b9b2a6"), "wood", 4.0, skip="D")
        for x in np.linspace(-w + 0.25, w - 0.25, 5):
            p.slab((x - 0.03, 0, z + 0.14), (x + 0.03, y - 0.045, z + 0.2), frame, "plain", skip="UD")
    for x in np.linspace(-w + 0.25, w - 0.25, 5):
        p.bar((x, 0.05, 0.1), (x, rise * rows, (rows - 1) * deep + 0.2), 0.05, 0.06, frame, "plain", ends=False)
    return p


def bench(long):
    """Where a team sits: slats on concrete feet, with a back to it."""
    p = Block(12.0)
    w = long / 2
    for k in range(3):
        p.slab((-w, 0.43, -0.2 + 0.15 * k), (w, 0.475, -0.07 + 0.15 * k), tone("#c98d52"), "wood", 3.0)
    for k in range(2):
        p.slab((-w, 0.60 + 0.17 * k, 0.27), (w, 0.73 + 0.17 * k, 0.31), tone("#c98d52"), "wood", 3.0)
    for x in (-w + 0.35, 0, w - 0.35):
        p.slab((x - 0.09, 0, -0.18), (x + 0.09, 0.43, 0.27), tone("#a9a49a"), "stone", None)
        p.bar((x, 0.43, 0.29), (x, 0.92, 0.33), 0.06, 0.05, tone(IRON, 1.5), "plain")
    return p


def table(long):
    p = Block(12.0)
    w = long / 2
    p.slab((-w, 0.70, -0.32), (w, 0.75, 0.32), tone("#3a3f49"), "plain")
    p.quad([(w, 0.10, -0.33), (-w, 0.10, -0.33), (-w, 0.74, -0.33), (w, 0.74, -0.33)], "billboard", tone("#ffffff"), density=16.0)
    for s in (1, -1):
        p.slab((s * (w - 0.05) - 0.04, 0, -0.3), (s * (w - 0.05) + 0.04, 0.7, 0.3), tone("#3a3f49"), "plain")
    p.slab((-0.35, 0.75, -0.1), (0.35, 1.02, 0.05), tone(SOOT), "plain")
    return p


def tower(wide, deep, tall, kind, steps=2, crown=True):
    """One of the tall buildings a long way off."""
    p = Block(0.5)
    y, w, d = 0.0, wide / 2, deep / 2
    for k in range(steps + 1):
        h = tall * (0.62 if k == 0 else 0.38 * (0.62 ** k))
        for o, u, across in (((w, y, -d), NORTH, 2 * w), ((-w, y, d), (1, 0, 0), 2 * w), ((w, y, d), EAST, 2 * d), ((-w, y, -d), WEST, 2 * d)):
            p.panel(o, u, UP, across, h, f"far{kind}", tile=(13.0, 35.0))
        # a ledge round each step, and what stands on a roof
        p.slab((-w - 0.35, y + h - 0.9, -d - 0.35), (w + 0.35, y + h + 0.5, d + 0.35), tone(STONE, 0.95 if kind != 1 else 0.75), "plain")
        if k < steps:
            for s in (-1, 1):
                p.slab((s * w * 0.86 - 1.1, y + h, -d * 0.86 - 1.1), (s * w * 0.86 + 1.1, y + h + 2.6, -d * 0.86 + 1.1), tone(STONE, 0.8), "plain")
        y += h
        w, d = w * 0.70, d * 0.70
    if not crown:
        p.slab((-w * 0.9, y, -d * 0.5), (w * 0.2, y + 3.4, d * 0.6), tone(STONE, 0.7), "plain")
        p.post(w * 0.75, 0, 1.9, y + 2.2, y + 5.6, tone("#a87b54"), 7, "plain")
        p.post(w * 0.75, 0, 2.1, y + 5.6, y + 7.2, tone(TAR, 1.6), 7, "plain", top=0.1)
    if crown:
        p.post(0, 0, w * 0.8, y, y + tall * 0.05, tone("#ffd98a") + (0.8,), 8, "plain", top=w * 0.5)
        p.post(0, 0, w * 0.16, y + tall * 0.05, y + tall * 0.18, tone(STONE), 5, "plain", top=0.02)
    return p
