# The things that stand round the beach court, each built from flat faces that take their picture from
# the one sheet tools/art/beach_sheet.py paints. Every part is made with its front towards the sea
# (-z) and its foot at the origin, and is then stood where src/render/beachPlaces.ts says.
#
# A tint has three numbers, or four: the last is how much of its light a face gives off itself, so that
# a sign or the inside of a bar at dusk is as bright in the shade.
import math

import numpy as np

from court_mesh import Face, Set, add, cross, scale, sub, unit

ONE = (1.0, 1.0, 1.0)
P = {}  # where each piece is on the sheet: u0, v0, u1, v1. Filled by the script that uses this.


def tone(text, k=1.0, glow=None):
    """A colour written as #rrggbb, in linear light."""
    c = [int(text[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    c = tuple(min(1.0, k * (v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4)) for v in c)
    return c if glow is None else c + (glow,)


def lit(glow, k=1.0):
    return (k, k, k, glow)


def cut(piece, x0, y0, x1, y1):
    """Part of a piece, in shares of it from its bottom left."""
    u0, v0, u1, v1 = P[piece]
    return (u0 + (u1 - u0) * x0, v0 + (v1 - v0) * y0, u0 + (u1 - u0) * x1, v0 + (v1 - v0) * y1)


PINK, CORAL, AMBER, GOLD = "#ff5c9a", "#ff7a5c", "#ffab2e", "#ffd34d"
TEAL, MINT, VIOLET, INDIGO = "#21b3b6", "#8fe0cf", "#6b3cff", "#3a1f9e"
CREAM, WHITE, WOOD, DARK = "#fff2dc", "#fffaf2", "#d8b48a", "#4a3040"


class Part(Set):
    def __init__(self, density=26.0):
        super().__init__()
        self.bucket("set", "lit", density=density)

    @property
    def faces(self):
        return self.buckets["set"].faces

    def quad(self, points, piece="plain", tint=ONE, rect=None, along=None, uv=None, density=None):
        self.face("set", points, tint, uv=uv, rect=None if uv else (rect or P[piece]), along=along, density=density)

    def slab(self, lo, hi, tint=ONE, piece="wood_a", along=3.6, skip="", density=None, top=None):
        self.box("set", lo, hi, tint, skip=skip, density=density, rect=P[piece], along=along, top_tint=top)

    def bar(self, a, b, wide, deep, tint=ONE, piece="wood_a", along=3.6, ends=True, up=(0.0, 1.0, 0.0)):
        self.beam("set", a, b, wide, deep, tint, rect=P[piece], along=along, ends=ends, up=up)

    def post(self, x, z, r, y0, y1, tint=ONE, sides=8, piece="steel", along=5.0, top=None, cap=True, turn=0.0):
        self.prism("set", x, z, r, y0, y1, sides, tint, rect=P[piece], along=along, cap=cap, radius_top=top, turn=turn)

    def panel(self, o, u, v, wide, tall, piece, tint=ONE, tile=None, density=None, start=0.0):
        """A flat wall from its bottom left corner, `u` across and `v` up as seen from its front, covered
        in a piece of the sheet that is `tile` metres, laid side by side."""
        tw, th = tile or (wide, tall)
        y = 0.0
        while y < tall - 1e-6:
            h = min(th, tall - y)
            x = 0.0
            first = (start % 1.0) * tw
            while x < wide - 1e-6:
                w = min(tw - first, wide - x)
                a = add(add(o, scale(u, x)), scale(v, y))
                corners = [a, add(a, scale(u, w)), add(add(a, scale(u, w)), scale(v, h)), add(a, scale(v, h))]
                self.quad(corners, rect=cut(piece, first / tw, 0.0, (first + w) / tw, h / th), tint=tint, density=density)
                x += w
                first = 0.0
            y += h

    def ball(self, c, r, tints, rows=6, around=10, squash=1.0, piece="plain", turn=0.0):
        """`tints` are taken in turn round it, as on a beach ball."""
        at = lambda i, j: (
            c[0] + r * math.sin(math.pi * i / rows) * math.cos(turn + 2 * math.pi * j / around),
            c[1] - r * squash * math.cos(math.pi * i / rows),
            c[2] + r * math.sin(math.pi * i / rows) * math.sin(turn + 2 * math.pi * j / around),
        )
        rect = cut(piece, 0.3, 0.3, 0.7, 0.7)
        for j in range(around):
            tint = tints[j * len(tints) // around] if isinstance(tints, list) else tints
            for i in range(rows):
                a, b, d, e = at(i, j + 1), at(i, j), at(i + 1, j), at(i + 1, j + 1)
                points = [b, d, e] if i == 0 else [a, b, d] if i == rows - 1 else [a, b, d, e]
                self.quad(points, rect=rect, tint=tint)

    def lay(self, other, at, turn=0.0, size=1.0, lean=0.0, side=0.0):
        """Stands another part here. `turn` is degrees round: 0 faces the sea, 90 west, 180 south, 270 east.
        `lean` tips it back on its heels, and `side` over to its left, before it is turned."""
        c, n = math.cos(math.radians(turn)), math.sin(math.radians(turn))
        cl, sl = math.cos(math.radians(lean)), math.sin(math.radians(lean))
        cs, ss = math.cos(math.radians(side)), math.sin(math.radians(side))

        def put(p):
            x, y, z = p[0] * size, p[1] * size, p[2] * size
            y, z = y * cl - z * sl, y * sl + z * cl
            x, y = x * cs + y * ss, -x * ss + y * cs
            return (at[0] + c * x + n * z, at[1] + y, at[2] - n * x + c * z)

        for f in other.faces:
            self.faces.append(Face([put(p) for p in f.points], f.uv, f.tint, f.density))


EAST, WEST, SOUTH, NORTH = (0, 0, -1), (0, 0, 1), (1, 0, 0), (-1, 0, 0)  # which way is across, on a wall that faces so
UP = (0, 1, 0)


# ---- the huts --------------------------------------------------------------------------------


def hut(wide, deep, colour, open_=False):
    p = Part()
    w, eave, peak, foot = wide / 2, 1.98, 3.02, 0.13
    pale = (tone("#ff9fc4"), tone("#7fd6d2"), tone("#ffd07a"), tone("#b39bff"))[colour]
    deep_tint = (tone("#e8346f"), tone("#0f8a94"), tone("#e8871a"), tone("#4f26d9"))[colour]
    p.slab((-w - 0.07, 0, -0.14), (w + 0.07, foot, deep + 0.05), tone(WOOD), skip="DS")
    p.slab((-0.55, 0, -0.44), (0.55, 0.07, -0.14), tone(WOOD), skip="DS")
    stripes = f"stripes{colour}"
    p.panel((w, foot, 0), NORTH, UP, wide, eave - foot, stripes, tile=(w, 2.15))
    # the gable, in two halves so that the boards run on up it
    u0, v0, u1, v1 = P[stripes]
    top = v0 + (v1 - v0) * (peak - eave) / 2.15
    p.quad([(w, eave, 0), (0, eave, 0), (0, peak, 0)], uv=[(u0, v0), (u1, v0), (u1, top)])
    p.quad([(0, eave, 0), (-w, eave, 0), (0, peak, 0)], uv=[(u0, v0), (u1, v0), (u0, top)])
    p.panel((w, foot, deep), EAST, UP, deep, eave - foot, "siding", pale, tile=(2.4, 2.2))
    p.panel((-w, foot, 0), WEST, UP, deep, eave - foot, "siding", pale, tile=(2.4, 2.2))
    # the roof, with a good way over at the front
    out, front, back = 0.17, -0.26, deep + 0.08
    drop = (peak - eave) / w * out
    e, r = eave - drop + 0.05, peak + 0.05
    p.quad([(w + out, e, back), (w + out, e, front), (0, r, front), (0, r, back)], "siding", deep_tint)
    p.quad([(-w - out, e, front), (-w - out, e, back), (0, r, back), (0, r, front)], "siding", deep_tint)
    for s in (1, -1):
        p.bar((s * (w + out + 0.01), e - 0.05, front + 0.03), (0, r - 0.05, front + 0.03), 0.05, 0.15, tone(WHITE), "steel", ends=False)
        p.bar((s * (w + 0.01), foot, -0.02), (s * (w + 0.01), eave, -0.02), 0.09, 0.05, tone(WHITE), "steel", ends=False, up=(0, 0, 1))
    if open_:
        p.quad([(0.47, foot, -0.025), (-0.47, foot, -0.025), (-0.47, 1.99, -0.025), (0.47, 1.99, -0.025)], "inside", lit(0.85))
        # one leaf of the door, standing open
        leaf = [(0.92, foot, -0.24), (0.50, foot, -0.03), (0.50, 1.97, -0.03), (0.92, 1.97, -0.24)]
        p.quad(leaf, rect=cut("door", 0, 0, 0.5, 1), tint=pale)
        p.quad([leaf[1], leaf[0], leaf[3], leaf[2]], rect=cut("door", 0.5, 0, 1, 1), tint=pale)
    else:
        p.quad([(0.47, foot, -0.025), (-0.47, foot, -0.025), (-0.47, 1.99, -0.025), (0.47, 1.99, -0.025)], "door", tone(WHITE))
    p.bar((0.54, 2.02, -0.03), (-0.54, 2.02, -0.03), 0.05, 0.09, tone(WHITE), "steel")
    return p


# ---- the bar and the ice cream stand ------------------------------------------------------------


def thatch_roof(p, x0, x1, z0, z1, y0, y1, ridge, fringe=0.26, tint=ONE):
    """Four slopes of thatch with a ragged edge hanging from them. `ridge` is how far in from each end the top runs."""
    zc = (z0 + z1) / 2
    u0, v0, u1, v1 = P["thatch"]
    wide = x1 - x0
    run = math.hypot(zc - z0, y1 - y0)
    U = lambda x: u0 + (u1 - u0) * (x - x0) / wide
    V = lambda t: v0 + (v1 - v0) * min(1.0, t)
    for z, s in ((z0, 1), (z1, -1)):  # the front slope and the back one
        a, b = (x1, x0) if s > 0 else (x0, x1)
        ra, rb = (x1 - ridge, x0 + ridge) if s > 0 else (x0 + ridge, x1 - ridge)
        p.quad([(ra, y0, z), (rb, y0, z), (rb, y1, zc), (ra, y1, zc)], uv=[(U(ra), V(0)), (U(rb), V(0)), (U(rb), V(1)), (U(ra), V(1))], tint=tint)
        p.quad([(a, y0, z), (ra, y0, z), (ra, y1, zc)], uv=[(U(a), V(0)), (U(ra), V(0)), (U(ra), V(1))], tint=tint)
        p.quad([(rb, y0, z), (b, y0, z), (rb, y1, zc)], uv=[(U(rb), V(0)), (U(b), V(0)), (U(rb), V(1))], tint=tint)
        p.quad([(a, y0 - fringe, z), (b, y0 - fringe, z), (b, y0, z), (a, y0, z)], rect=(u0, v0, u1, v0 + (v1 - v0) / 6.2), tint=tint)
    share = (z1 - z0) / wide
    for x, rx, za, zb in ((x1, x1 - ridge, z1, z0), (x0, x0 + ridge, z0, z1)):
        mid = (u0 + share * (u1 - u0) / 2, V(1))
        p.quad([(x, y0, za), (x, y0, zb), (rx, y1, zc)], uv=[(u0, V(0)), (u0 + share * (u1 - u0), V(0)), mid], tint=tint)
        p.quad([(x, y0 - fringe, za), (x, y0 - fringe, zb), (x, y0, zb), (x, y0, za)], rect=(u0, v0, u0 + share * (u1 - u0), v0 + (v1 - v0) / 6.2), tint=tint)


def surf_bar(b):
    """In the world's own places, its floor at the height of the walk."""
    p = Part()
    x0, x1, z0, z1 = b["x0"], b["x1"], b["z0"], b["z1"]
    wide = x1 - x0
    counter, front, deep = 1.09, z0 + 0.35, 0.62
    # the counter, striped, with a thick top
    p.panel((x1 - 0.35, 0, front), NORTH, UP, wide - 0.7, counter, "stripes1", tile=(1.34, 2.68))
    for x, u, za, zb in ((x1 - 0.35, EAST, z1 - 1.0, front), (x0 + 0.35, WEST, front, z1 - 1.0)):
        p.panel((x, 0, za), u, UP, abs(zb - za), counter, "siding", tone("#59c4c4"), tile=(2.6, 2.4))
    p.slab((x0 + 0.18, counter, front - 0.16), (x1 - 0.18, counter + 0.07, front + deep), tone("#e2b887"), skip="")
    for x in (x0 + 0.18, x1 - 0.18 - 0.6):
        p.slab((x, counter, front + deep), (x + 0.6, counter + 0.07, z1 - 0.9), tone("#e2b887"), skip="N")
    # a rail for feet
    p.bar((x0 + 0.5, 0.2, front - 0.17), (x1 - 0.5, 0.2, front - 0.17), 0.05, 0.05, tone(GOLD), "steel", ends=False)
    # posts, and the beam they carry
    for x in (x0 + 0.3, x0 + wide * 0.35, x0 + wide * 0.65, x1 - 0.3):
        p.post(x, z0 + 0.12, 0.075, 0, 2.5, tone("#c99a63"), 7, "wood_b", cap=False)
    for x in (x0 + 0.3, x1 - 0.3):
        p.post(x, z1 - 0.1, 0.075, 0, 2.5, tone("#c99a63"), 7, "wood_b", cap=False)
    p.bar((x0 + 0.1, 2.44, z0 + 0.12), (x1 - 0.1, 2.44, z0 + 0.12), 0.1, 0.14, tone("#a97c4e"), "wood_b")
    # behind it: bottles on lit shelves over a dark back bar
    back = z1 - 0.35
    p.panel((x1 - 0.4, 0, back), NORTH, UP, wide - 0.8, 0.95, "siding", tone("#8a4a35", glow=0.25), tile=(2.4, 2.2))
    p.quad([(x1 - 0.4, 0.95, back), (x0 + 0.4, 0.95, back), (x0 + 0.4, 2.62, back), (x1 - 0.4, 2.62, back)], "shelves", lit(1.0))
    p.slab((x0 + 0.4, 0.92, back - 0.34), (x1 - 0.4, 0.98, back), tone("#c98f58", glow=0.35), skip="DS")
    for x, u, za, zb in ((x1 - 0.4, WEST, z1 - 1.4, back), (x0 + 0.4, EAST, back, z1 - 1.4)):  # its two short side walls, from inside
        p.panel((x, 0, za), u, UP, abs(zb - za), 2.6, "siding", tone("#c9743f", glow=0.6), tile=(2.4, 2.2))
    for x, u, za, zb in ((x1 - 0.38, EAST, back, z1 - 1.4), (x0 + 0.38, WEST, z1 - 1.4, back)):  # and from outside
        p.panel((x, 0, za), u, UP, abs(zb - za), 2.6, "siding", tone("#59c4c4"), tile=(2.4, 2.2))
    # what is over their heads, lit from under
    p.quad([(x0 - 0.2, 2.56, z0 - 0.4), (x1 + 0.2, 2.56, z0 - 0.4), (x1 + 0.2, 2.62, z1), (x0 - 0.2, 2.62, z1)], "wood_b", tone("#c07a3c", glow=0.55))
    thatch_roof(p, x0 - 0.55, x1 + 0.55, z0 - 0.75, z1 + 0.35, 2.62, 4.45, 2.3)
    thatch_roof(p, x0 + 1.35, x1 - 1.35, z0 + 1.0, z1 - 1.4, 4.02, 4.98, 1.05, fringe=0.2, tint=(0.92, 0.92, 0.92))
    # its name, stood on the edge of the roof
    xc, sw, sy = (x0 + x1) / 2, 1.9, 2.72
    p.slab((xc - sw, sy, z0 - 0.86), (xc + sw, sy + 0.95, z0 - 0.78), tone(GOLD), "steel", skip="N")
    p.quad([(xc + sw, sy, z0 - 0.865), (xc - sw, sy, z0 - 0.865), (xc - sw, sy + 0.95, z0 - 0.865), (xc + sw, sy + 0.95, z0 - 0.865)], "surf bar", lit(1.0))
    # stools
    for k in range(6):
        x = x0 + 1.0 + k * (wide - 2.0) / 5
        p.post(x, z0 - 0.28, 0.022, 0, 0.72, tone(WHITE), 5, cap=False)
        p.post(x, z0 - 0.28, 0.16, 0.0, 0.03, tone(WHITE), 9)
        p.post(x, z0 - 0.28, 0.175, 0.72, 0.79, tone((PINK, AMBER, TEAL)[k % 3]), 10)
    # what is for sale, and a few coconuts on the bar
    p.quad([(x1 - 0.62, 1.32, z0 + 0.03), (x1 - 1.22, 1.32, z0 + 0.03), (x1 - 1.22, 2.12, z0 + 0.03), (x1 - 0.62, 2.12, z0 + 0.03)], "menu", lit(0.3))
    for k, (x, r) in enumerate(((x0 + 1.5, 0.1), (x0 + 1.74, 0.09), (x0 + 1.63, 0.085))):
        p.ball((x, counter + 0.07 + r, front + 0.2 + 0.13 * (k == 2)), r, tone("#7a5a34"), 5, 7)
    for k in range(5):  # tall glasses
        x = x0 + 3.1 + k * 0.62 + 0.13 * (k % 2)
        p.post(x, front + 0.18, 0.035, counter + 0.07, counter + 0.24, tone(("#ff9d2e", "#ff5c7a", "#8fe06a", "#ffd34d", "#ff7a3c")[k], glow=0.45), 6, "plain", top=0.045)
    return p


def kiosk(b):
    p = Part()
    x0, x1, z0, z1 = b["x0"], b["x1"], b["z0"], b["z1"]
    wide, deep, xc, tall = x1 - x0, z1 - z0, (x0 + x1) / 2, 2.55
    pink = tone("#ff93bd")
    p.panel((x1, 0, z0), NORTH, UP, wide, 1.0, "siding", pink, tile=(2.4, 2.2))
    p.panel((x1, 2.2, z0), NORTH, UP, wide, tall - 2.2, "siding", pink, tile=(2.4, 2.2))
    for a, c in ((x1, x1 - 0.3), (x0 + 0.3, x0)):
        p.panel((a, 1.0, z0), NORTH, UP, a - c, 1.2, "siding", pink, tile=(2.4, 2.2))
    p.panel((x1, 0, z1), EAST, UP, deep, tall, "siding", tone("#ffb4d0"), tile=(2.4, 2.2))
    p.panel((x0, 0, z0), WEST, UP, deep, tall, "siding", tone("#ffb4d0"), tile=(2.4, 2.2))
    p.quad([(x1 - 0.3, 1.0, z0 + 0.04), (x0 + 0.3, 1.0, z0 + 0.04), (x0 + 0.3, 2.2, z0 + 0.04), (x1 - 0.3, 2.2, z0 + 0.04)], "kiosk", lit(1.0))
    p.slab((x0 + 0.1, 0.97, z0 - 0.3), (x1 - 0.1, 1.03, z0), tone(WHITE), "steel", skip="S")
    p.slab((x0 - 0.12, tall, z0 - 0.12), (x1 + 0.12, tall + 0.1, z1 + 0.12), tone(WHITE), "steel", skip="D")
    # the awning, stripe by stripe, with a scalloped edge
    n = 11
    for k in range(n):
        a, c = x1 + 0.06 - (wide + 0.12) * k / n, x1 + 0.06 - (wide + 0.12) * (k + 1) / n
        t = tone(WHITE) if k % 2 else tone("#ff3f86")
        p.quad([(a, 2.12, z0 - 0.95), (c, 2.12, z0 - 0.95), (c, 2.5, z0 - 0.01), (a, 2.5, z0 - 0.01)], "plain", t)
        p.quad([(c, 2.115, z0 - 0.95), (a, 2.115, z0 - 0.95), (a, 2.495, z0 - 0.01), (c, 2.495, z0 - 0.01)], "plain", tuple(0.6 * v for v in t))
        m = (a + c) / 2
        p.quad([(a - 0.02, 2.03, z0 - 0.955), (m, 1.97, z0 - 0.955), (c + 0.02, 2.03, z0 - 0.955), (c, 2.12, z0 - 0.95)], "plain", t)
        p.quad([(a - 0.02, 2.03, z0 - 0.955), (c, 2.12, z0 - 0.95), (a, 2.12, z0 - 0.95)], "plain", t)
    # its name, and the largest ice cream on the beach
    p.slab((xc - 1.25, tall + 0.14, z0 - 0.06), (xc + 1.25, tall + 0.97, z0 + 0.03), tone(GOLD), "steel", skip="N")
    p.quad([(xc + 1.25, tall + 0.14, z0 - 0.065), (xc - 1.25, tall + 0.14, z0 - 0.065), (xc - 1.25, tall + 0.97, z0 - 0.065), (xc + 1.25, tall + 0.97, z0 - 0.065)], "ice cream", lit(1.0))
    cone = (xc + 0.2, (z0 + z1) / 2 + 0.35)
    p.post(cone[0], cone[1], 0.05, tall + 0.1, tall + 1.25, tone("#d99a4e"), 10, "wood_a", top=0.42, cap=False)
    p.ball((cone[0], tall + 1.48, cone[1]), 0.5, tone("#ff8fb8"), 7, 12)
    p.ball((cone[0] + 0.05, tall + 2.05, cone[1]), 0.4, tone("#fff0cf"), 7, 12)
    p.ball((cone[0] + 0.02, tall + 2.5, cone[1]), 0.12, tone("#e8203c"), 6, 9)
    return p


# ---- the name over the way in, lamps, seats --------------------------------------------------------


def archway(a, up):
    p = Part()
    x, z, foot, top = a["x"], a["z"], a["foot"], a["top"]
    for s in (-1, 1):
        p.slab((s * x - 0.36, up, z - 0.36), (s * x + 0.36, up + 0.42, z + 0.36), tone(WHITE), "steel", skip="D")
        p.slab((s * x - 0.17, up + 0.42, z - 0.17), (s * x + 0.17, top + 0.12, z + 0.17), tone("#7b46ff"), "steel", skip="D")
        for y in (up + 0.62, up + 1.6, up + 2.58, up + 3.56):
            p.slab((s * x - 0.2, y, z - 0.2), (s * x + 0.2, y + 0.09, z + 0.2), tone(GOLD), "steel")
        p.ball((s * x, top + 0.34, z), 0.24, tone("#ffe39a", glow=1.0), 6, 10)
    w = x - 0.18
    p.slab((-w, foot, z - 0.1), (w, top, z + 0.1), tone(GOLD), "steel", skip="N", along=8.0)
    p.quad([(w, foot, z - 0.105), (-w, foot, z - 0.105), (-w, top, z - 0.105), (w, top, z - 0.105)], "arch", lit(1.0))
    # small flags on a line under it
    n = 17
    for k in range(n):
        a_, c = w - 2 * w * k / n, w - 2 * w * (k + 1) / n
        hang = lambda t: foot - 0.03 - 0.10 * (1 - (2 * t - 1) ** 2)
        ya, yc = hang(k / n), hang((k + 1) / n)
        t = tone((PINK, GOLD, TEAL, WHITE)[k % 4])
        p.quad([((a_ + c) / 2, (ya + yc) / 2 - 0.36, z), (c + 0.03, yc, z), (a_ - 0.03, ya, z)], "plain", t)
        p.quad([((a_ + c) / 2, (ya + yc) / 2 - 0.36, z + 0.004), (a_ - 0.03, ya, z + 0.004), (c + 0.03, yc, z + 0.004)], "plain", t)
    return p


def lamp_post(tall):
    p = Part()
    p.post(0, 0, 0.13, 0, 0.28, tone(WHITE), 8, top=0.09)
    p.post(0, 0, 0.05, 0.28, tall, tone(WHITE), 7, cap=False)
    p.post(0, 0, 0.11, tall, tall + 0.07, tone(GOLD), 8, top=0.13)
    p.ball((0, tall + 0.26, 0), 0.2, tone("#fff0c4", glow=1.0), 6, 10)
    return p


SEAT_TINTS = (PINK, AMBER, TEAL, "#7f55ff")


def seats(wide, rows, row, sand):
    """Rows of painted planks on a frame. The middle of the foot of the front row is the origin."""
    p = Part()
    w = wide / 2
    parts = max(1, math.ceil(wide / 3.9))
    for r in range(rows):
        z, y = r * row["deep"], sand + row["seat"] + r * row["rise"]
        for k in range(parts):
            a, c = -w + wide * k / parts + 0.005, -w + wide * (k + 1) / parts - 0.005
            for i in range(2):
                p.slab((a, y - 0.05, z + 0.24 + 0.2 * i), (c, y, z + 0.42 + 0.2 * i), tone(SEAT_TINTS[r % 4]), "steel", skip="D")
            if r:
                p.slab((a, y - row["seat"] - 0.05, z - 0.2), (c, y - row["seat"], z + 0.14), tone(WOOD), skip="D")
        frames = max(2, round(wide / 1.95) + 1)
        for k in range(frames):
            x = -w + 0.12 + (wide - 0.24) * k / (frames - 1)
            p.slab((x - 0.035, sand - 0.05, z + 0.3), (x + 0.035, y - 0.05, z + 0.37), tone("#efe6d8"), "steel", skip="UD")
            p.slab((x - 0.035, y - 0.12, z + 0.18), (x + 0.035, y - 0.05, z + row["deep"] + 0.06), tone("#efe6d8"), "steel", skip="U")
    # a rail behind the last row and one down each end
    z, y = (rows - 1) * row["deep"], sand + row["seat"] + (rows - 1) * row["rise"]
    white = tone(WHITE)
    for k in range(parts * 2 + 1):
        x = -w + wide * k / (parts * 2)
        p.slab((x - 0.025, y - 0.6, z + 0.74), (x + 0.025, y + 0.72, z + 0.79), white, "steel", skip="D")
    for h in (0.34, 0.7):
        p.bar((-w - 0.03, y + h, z + 0.765), (w + 0.03, y + h, z + 0.765), 0.045, 0.045, white, "steel", along=8.0)
    for s in (-1, 1):
        lo, hi = (s * (w + 0.02), sand + 0.98, 0.1), (s * (w + 0.02), y + 0.7, z + 0.765)
        p.bar(lo, hi, 0.04, 0.04, white, "steel", up=(1, 0, 0))
        p.bar((lo[0], sand - 0.05, lo[2]), lo, 0.04, 0.04, white, "steel", up=(1, 0, 0))
    return p


# ---- by the water ------------------------------------------------------------------------------------


def tower(t, sand):
    """The lifeguard's: a painted cabin on legs, a balcony at its front, and a flag."""
    p = Part()
    h, deck, eave = t["half"], 1.92, 3.72
    legs = tone("#fff4e2")
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.bar((sx * h, sand - 0.05, sz * h), (sx * (h - 0.28), deck, sz * (h - 0.28)), 0.12, 0.12, legs, "steel", ends=False)
    q = lambda s, y: s * (h - 0.28 * (y - sand) / (deck - sand))
    for s in (-1, 1):
        for a, c in ((-1, 1), (1, -1)):
            p.bar((q(a, 0.35), 0.35, q(s, 0.35)), (q(c, 1.72), 1.72, q(s, 1.72)), 0.05, 0.08, legs, "steel", ends=False)
            p.bar((q(s, 0.35), 0.35, q(a, 0.35)), (q(s, 1.72), 1.72, q(c, 1.72)), 0.05, 0.08, legs, "steel", ends=False)
    p.slab((-h, deck, -h), (h, deck + 0.09, h), tone(WOOD), "wood_a")
    # the cabin
    w, z0, z1, y0 = h - 0.32, -0.42, h - 0.12, deck + 0.09
    pink = tone("#ff6fa5")
    p.panel((w, y0, z0), NORTH, UP, 2 * w, 0.55, "siding", pink, tile=(2.4, 2.2))
    p.panel((w, y0 + 1.3, z0), NORTH, UP, 2 * w, eave - y0 - 1.3, "siding", pink, tile=(2.4, 2.2))
    p.quad([(w, y0 + 0.55, z0 + 0.03), (-w, y0 + 0.55, z0 + 0.03), (-w, y0 + 1.3, z0 + 0.03), (w, y0 + 1.3, z0 + 0.03)], rect=cut("inside", 0, 0.45, 1, 0.98), tint=lit(0.75))
    for x in (w, 0.33 * w, -0.33 * w, -w):
        p.slab((x - 0.035, y0 + 0.55, z0 - 0.02), (x + 0.035, y0 + 1.3, z0 + 0.02), tone(WHITE), "steel", skip="UDS")
    for y in (y0 + 0.51, y0 + 1.27):
        p.slab((-w - 0.03, y, z0 - 0.04), (w + 0.03, y + 0.07, z0), tone(WHITE), "steel", skip="S")
    p.panel((w, y0, z1), EAST, UP, z1 - z0, eave - y0, "siding", pink, tile=(2.4, 2.2))
    p.panel((-w, y0, z0), WEST, UP, z1 - z0, eave - y0, "siding", pink, tile=(2.4, 2.2))
    p.panel((-w, y0, z1), SOUTH, UP, 2 * w, eave - y0, "siding", pink, tile=(2.4, 2.2))
    p.quad([(0.52, y0 + 1.37, z0 - 0.045), (-0.52, y0 + 1.37, z0 - 0.045), (-0.52, y0 + 1.37 + 0.36, z0 - 0.045), (0.52, y0 + 1.37 + 0.36, z0 - 0.045)], "lifeguard", lit(0.35))
    # the roof: four slopes to a point, well out over the balcony
    o, apex = h + 0.12, 4.62
    corners = [(o, eave - 0.05, -o), (-o, eave - 0.05, -o), (-o, eave - 0.05, o), (o, eave - 0.05, o)]
    for i in range(4):
        a, c = corners[i], corners[(i + 1) % 4]
        t_ = tone("#ffc93c") if i % 2 == 0 else tone("#ffb52a")
        p.quad([a, c, (0, apex, 0)], "siding", t_)
        p.bar(a, c, 0.05, 0.1, tone(WHITE), "steel", ends=False)
    p.quad(corners, "wood_b", tone("#d99a5a"))
    p.post(0, 0, 0.022, apex - 0.1, t["top"], tone(WHITE), 5)
    for flip in (False, True):
        for k, c in enumerate(("#ff2b3d", "#ffd23c")):
            y = t["top"] - 0.05 - 0.21 * k
            corner = [(0.02, y - 0.21, 0), (0.62, y - 0.25, 0.10), (0.62, y - 0.04, 0.10), (0.02, y, 0)]
            p.quad(corner[::-1] if flip else corner, "plain", tone(c))
    # a rail round the balcony, and a ladder at the side
    rail = tone("#26b9bd")
    r = h - 0.06
    for x, z in ((r, -r), (0, -r), (-r, -r), (r, z0), (-r, z0)):
        p.slab((x - 0.03, y0, z - 0.03), (x + 0.03, y0 + 0.86, z + 0.03), rail, "steel", skip="D")
    for y in (y0 + 0.42, y0 + 0.86):
        p.bar((r, y, -r), (-r, y, -r), 0.05, 0.05, rail, "steel", ends=False)
        p.bar((r, y, -r), (r, y, z0), 0.05, 0.05, rail, "steel", ends=False)
    p.bar((-r, y0 + 0.86, -r), (-r, y0 + 0.86, z0), 0.05, 0.05, rail, "steel", ends=False)
    for z in (-0.98, -0.5):
        p.bar((-h - 0.95, sand - 0.05, z), (-h + 0.02, deck + 0.05, z), 0.05, 0.1, legs, "steel", up=(0, 0, 1))
    for k in range(6):
        t_ = (k + 0.7) / 6.5
        x, y = -h - 0.95 + 0.97 * t_, sand + (deck - sand) * t_
        p.slab((x - 0.07, y, -0.98), (x + 0.07, y + 0.04, -0.5), tone(WOOD), "wood_a", skip="D")
    ring(p, (r * 0.5, y0 + 0.44, -r - 0.05), 0.27, 0.075)
    return p


def ring(p, c, r, thick, n=12):
    """A lifebuoy, hung flat against something: red and white by turns."""
    for k in range(n):
        a, b = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
        t = tone("#ff3b30") if (k // (n // 4)) % 2 == 0 and k % 3 != 2 else tone(WHITE)
        at = lambda ang, rad, z: (c[0] - rad * math.cos(ang), c[1] + rad * math.sin(ang), c[2] + z)
        ri, ro, rm = r - thick, r + thick, r
        p.quad([at(a, ri, 0), at(a, rm, -thick), at(b, rm, -thick), at(b, ri, 0)][::-1], "plain", t)
        p.quad([at(a, rm, -thick), at(a, ro, 0), at(b, ro, 0), at(b, rm, -thick)][::-1], "plain", t)


def surfboard(kind, tall=2.15, wide=0.54):
    """Stood on its tail, its deck to the front. Its outline is drawn out in short pieces."""
    p = Part(density=40.0)
    n = 14
    half = lambda t: wide / 2 * (max(0.0, math.sin(math.pi * min(1, max(0, 0.06 + 0.94 * t)) ** 0.92)) ** 0.62) * (1.0 if t > 0.001 else 0.6)
    u0, v0, u1, v1 = P[f"board{kind}"]
    y = lambda t: tall * t
    bend = lambda t: -0.10 * max(0.0, t - 0.62) ** 1.6 * 4  # the nose turns up, which is forwards
    U = lambda x: (u0 + u1) / 2 - x / wide * (u1 - u0)
    V = lambda t: v0 + (v1 - v0) * t
    for k in range(n):
        a, b = k / n, (k + 1) / n
        wa, wb = half(a), half(b)
        za, zb = bend(a), bend(b)
        uv = [(U(wa), V(a)), (U(-wa), V(a)), (U(-wb), V(b)), (U(wb), V(b))]
        f, d = 0.03, 0.035
        p.quad([(wa * 0.93, y(a), za - f), (-wa * 0.93, y(a), za - f), (-wb * 0.93, y(b), zb - f), (wb * 0.93, y(b), zb - f)], uv=uv)
        p.quad([(-wa * 0.93, y(a), za + d), (wa * 0.93, y(a), za + d), (wb * 0.93, y(b), zb + d), (-wb * 0.93, y(b), zb + d)], uv=[uv[1], uv[0], uv[3], uv[2]], tint=(0.9, 0.9, 0.9))
        for s in (1, -1):  # the rail, in two halves
            e = [(s * wa, y(a), za), (s * wa * 0.93, y(a), za - f), (s * wb * 0.93, y(b), zb - f), (s * wb, y(b), zb)]
            g = [(s * wa * 0.93, y(a), za + d), (s * wa, y(a), za), (s * wb, y(b), zb), (s * wb * 0.93, y(b), zb + d)]
            edge = [(U(s * wa * 0.96), V(a)), (U(s * wa * 0.9), V(a)), (U(s * wb * 0.9), V(b)), (U(s * wb * 0.96), V(b))]
            p.quad(e if s > 0 else e[::-1], uv=edge if s > 0 else edge[::-1])
            p.quad(g if s > 0 else g[::-1], uv=edge if s > 0 else edge[::-1])
    return p


def boat():
    """A rowing boat, its bow to the front, resting on its keel."""
    p = Part()
    n, long, beam = 9, 3.7, 0.78
    # shares of the way from bow to stern: how wide, how high its edge is, how deep the keel
    wide = lambda t: beam * max(0.0, math.sin(math.pi * t * 0.83)) ** 0.62
    edge = lambda t: 0.56 + 0.26 * (1 - t) ** 2.2 + 0.05 * t
    keel = lambda t: 0.30 * max(0.0, 1 - t / 0.16) ** 1.5
    z = lambda t: -long / 2 + long * t
    ribs = lambda t, inset: [
        (max(0.0, wide(t) - inset * 0.5), edge(t)),
        (max(0.0, wide(t) * 0.90 - inset), 0.24 + 0.55 * keel(t) + inset * 0.4),
        (max(0.0, wide(t) * 0.46 - inset * 0.5), 0.05 + 0.85 * keel(t) + inset),
        (0.0, keel(t) + inset),
    ]
    paint = (tone(WHITE), tone("#ff6a4a"), tone("#ff6a4a"))
    for k in range(n):
        a, b = k / n, (k + 1) / n
        ra, rb, ia, ib = ribs(a, 0), ribs(b, 0), ribs(a, 0.035), ribs(b, 0.035)
        for j in range(3):
            for s in (1, -1):
                out = [(s * ra[j + 1][0], ra[j + 1][1], z(a)), (s * rb[j + 1][0], rb[j + 1][1], z(b)), (s * rb[j][0], rb[j][1], z(b)), (s * ra[j][0], ra[j][1], z(a))]
                p.quad(out[::-1] if s > 0 else out, "steel", paint[j], along=3.6)
                in_ = [(s * ia[j + 1][0], ia[j + 1][1], z(a)), (s * ib[j + 1][0], ib[j + 1][1], z(b)), (s * ib[j][0], ib[j][1], z(b)), (s * ia[j][0], ia[j][1], z(a))]
                p.quad(in_ if s > 0 else in_[::-1], "wood_a", tone("#e0b27e"), along=3.6)
        for s in (1, -1):
            top = [(s * (ra[0][0] + 0.02), ra[0][1], z(a)), (s * (rb[0][0] + 0.02), rb[0][1], z(b)), (s * (ib[0][0] - 0.03), ib[0][1], z(b)), (s * (ia[0][0] - 0.03), ia[0][1], z(a))]
            p.quad(top[::-1] if s < 0 else top, "wood_b", tone("#b57c46"), along=3.6)
            p.quad(top if s < 0 else top[::-1], "wood_b", tone("#b57c46"), along=3.6)
    # the stern, and the three benches
    r = ribs(1.0, 0)
    for s in (1, -1):
        for j in range(3):
            q = [(0, r[j + 1][1], z(1)), (s * r[j + 1][0], r[j + 1][1], z(1)), (s * r[j][0], r[j][1], z(1)), (0, r[j][1], z(1))]
            p.quad(q if s > 0 else q[::-1], "steel", tone("#ff6a4a"))
            p.quad(q[::-1] if s > 0 else q, "wood_a", tone("#e0b27e"))
    for t in (0.34, 0.6, 0.86):
        w = wide(t) * 0.95
        p.slab((-w, 0.36, z(t) - 0.12), (w, 0.40, z(t) + 0.12), tone("#c98f58"), "wood_a", skip="EW")
    for s in (1, -1):  # an oar along each side, their blades together in the bow
        p.bar((s * 0.32, 0.46, z(0.95)), (s * 0.16, 0.62, z(0.24)), 0.04, 0.04, tone("#ead2a8"), "wood_a")
        p.bar((s * 0.16, 0.62, z(0.24)), (s * 0.12, 0.66, z(0.10)), 0.13, 0.025, tone(WHITE), "steel")
    return p


def castle():
    p = Part(density=44.0)
    sand = tone("#e6c193")
    dark = tone("#cfa675")
    p.post(0, 0, 0.62, 0, 0.07, sand, 11, "plain", top=0.46)
    for a in range(4):
        t = math.pi / 4 + a * math.pi / 2
        x, z = 0.31 * math.cos(t), 0.31 * math.sin(t)
        p.post(x, z, 0.10, 0.05, 0.34, sand, 8, "plain", top=0.085)
        p.post(x, z, 0.115, 0.34, 0.39, dark, 8, "plain")
        p.post(x, z, 0.10, 0.39, 0.53, sand, 8, "plain", top=0.004, cap=False)
    for s in (-1, 1):
        p.slab((-0.25, 0.05, s * 0.31 - 0.04), (0.25, 0.23, s * 0.31 + 0.04), sand, "plain", along=None, skip="D")
        p.slab((s * 0.31 - 0.04, 0.05, -0.25), (s * 0.31 + 0.04, 0.23, 0.25), sand, "plain", along=None, skip="D")
    p.post(0, 0, 0.15, 0.05, 0.56, sand, 9, "plain", top=0.13)
    p.post(0, 0, 0.17, 0.56, 0.63, dark, 9, "plain")
    p.post(0, 0, 0.008, 0.63, 0.92, tone(WOOD), 4, "wood_a")
    for f in (1, -1):
        q = [(0, 0.80, 0), (0.17, 0.855, 0), (0, 0.91, 0)]
        p.quad(q[::f], "plain", tone("#ff2a86"))
    return p


def bucket_and_spade():
    p = Part(density=44.0)
    p.post(0, 0, 0.09, 0, 0.19, tone("#26b9bd"), 9, "plain", top=0.125, cap=False)
    p.post(0, 0, 0.118, 0.1, 0.1601, tone("#e6c193"), 9, "plain")
    p.bar((0.32, 0.012, -0.1), (0.52, 0.03, 0.14), 0.025, 0.02, tone("#ffd34d"), "steel")
    p.bar((0.2, 0.012, -0.24), (0.32, 0.012, -0.1), 0.11, 0.015, tone("#ff4f8f"), "steel")
    return p


# ---- under the parasols, and beside the court -----------------------------------------------------------


def parasol(colour, r=1.42, tall=2.3, lean=0.0):
    p = Part()
    a, c = ((CORAL, CREAM), (TEAL, WHITE), (VIOLET, "#ffd3ec"), (AMBER, "#fff3cc"))[colour]
    p.post(0, 0, 0.026, -0.1, tall + 0.1, tone(WHITE), 5)
    n = 8
    at = lambda k, rad, y: (rad * math.cos(2 * math.pi * k / n), y, rad * math.sin(2 * math.pi * k / n))
    for k in range(n):
        t = tone(a if k % 2 else c)
        rim, half, top = tall - 0.44, tall - 0.12, tall
        e0, e1, m0, m1 = at(k, r, rim), at(k + 1, r, rim), at(k, r * 0.52, half), at(k + 1, r * 0.52, half)
        p.quad([e1, e0, m0, m1], "plain", t)
        p.quad([m1, m0, (0, top, 0)], "plain", t)
        p.quad([e0, e1, (0, top - 0.02, 0)], "plain", tuple(0.62 * v for v in t))
        lo0, lo1 = at(k, r * 1.005, rim - 0.15), at(k + 1, r * 1.005, rim - 0.15)
        p.quad([lo1, lo0, e0, e1], "plain", t)
        p.quad([lo0, lo1, e1, e0], "plain", tuple(0.62 * v for v in t))
    return p


def lounger(colour):
    """Its foot to the front."""
    p = Part()
    white = tone(WHITE)
    for x in (-0.29, 0.29):
        p.slab((x - 0.025, 0.24, -0.95), (x + 0.025, 0.30, 0.42), white, "steel", skip="")
        for z in (-0.85, 0.3):
            p.slab((x - 0.025, -0.02, z - 0.025), (x + 0.025, 0.24, z + 0.025), white, "steel", skip="UD")
    top = [(0.3, 0.315, -0.95), (-0.3, 0.315, -0.95), (-0.3, 0.315, 0.3), (0.3, 0.315, 0.3)]
    back = [(0.3, 0.315, 0.3), (-0.3, 0.315, 0.3), (-0.3, 0.80, 0.78), (0.3, 0.80, 0.78)]
    towel = f"towel{colour}"
    p.quad(top, rect=cut(towel, 0, 0, 1, 0.66))
    p.quad(back, rect=cut(towel, 0, 0.62, 1, 1))
    under = lambda q: [add(v, (0, -0.035, 0.02)) for v in q][::-1]
    p.quad(under(top), "plain", tone("#e8ddcc"))
    p.quad(under(back), "plain", tone("#e8ddcc"))
    for x in (-0.3, 0.3):
        q = [(x, 0.28, 0.32), (x, 0.315, 0.3), (x, 0.80, 0.78), (x, 0.765, 0.80)]
        p.quad(q if x > 0 else q[::-1], "steel", white)
        p.quad(q[::-1] if x > 0 else q, "steel", white)
    return p


def team_bench(long):
    p = Part()
    w = long / 2
    for i in range(2):
        p.slab((-w, 0.40, 0.02 + 0.21 * i), (w, 0.45, 0.20 + 0.21 * i), tone(WHITE), "steel", along=5.0)
        p.slab((-w, 0.58 + 0.2 * i, 0.48), (w, 0.74 + 0.2 * i, 0.52), tone((AMBER, PINK)[i]), "steel", along=5.0)
    for k in range(4):
        x = -w + 0.2 + (long - 0.4) * k / 3
        p.slab((x - 0.03, -0.1, 0.05), (x + 0.03, 0.40, 0.11), tone("#d8cdbd"), "steel", skip="UD")
        p.slab((x - 0.03, -0.1, 0.52), (x + 0.03, 0.96, 0.58), tone("#d8cdbd"), "steel", skip="D")
    return p


def cool_box(colour):
    p = Part()
    p.slab((-0.32, 0, -0.2), (0.32, 0.34, 0.2), tone(colour), "steel", skip="D")
    p.slab((-0.335, 0.34, -0.215), (0.335, 0.42, 0.215), tone(WHITE), "steel")
    return p


def scorers_table(long):
    p = Part()
    w = long / 2
    p.slab((-w, 0.72, -0.36), (w, 0.77, 0.36), tone(WHITE), "steel", skip="")
    # the cloth at its front, with the mark on it three times
    p.quad([(w, -0.02, -0.365), (-w, -0.02, -0.365), (-w, 0.74, -0.365), (w, 0.74, -0.365)], rect=cut("arch", 0.02, 0.45, 0.06, 0.6), tint=(0.8, 0.75, 1.0))
    x = np.linspace(-w + 0.55, w - 0.55, 3)
    for c in x:
        p.quad([(c + 0.3, 0.06, -0.37), (c - 0.3, 0.06, -0.37), (c - 0.3, 0.66, -0.37), (c + 0.3, 0.66, -0.37)], rect=cut("flag", 0.16, 1 - 136 / 480, 0.9, 1 - 40 / 480), tint=lit(0.15))
    for s in (-1, 1):
        q = [(s * w, -0.02, 0.36), (s * w, -0.02, -0.365), (s * w, 0.74, -0.365), (s * w, 0.74, 0.36)]
        p.quad(q if s > 0 else q[::-1], "steel", tone("#5a30e0"))
    return p


def planter():
    p = Part()
    p.slab((-0.75, 0, -0.75), (0.75, 0.42, 0.75), tone("#fff6ea"), "plain", along=None, skip="DU")
    p.slab((-0.84, 0.42, -0.84), (0.84, 0.5, 0.84), tone("#fff6ea"), "plain", along=None, top=tone("#8a6a4c"))
    return p


# ---- across the road ---------------------------------------------------------------------------------------


def hotel(kind, wide=15.2, tall=11.4, deep=9.0, far=False):
    """Its front as painted, with the ledges and the fin that stick out of it. The middle of its foot is the origin."""
    p = Part(density=7.0)
    w = wide / 2
    piece = f"hotel{kind}"
    wall = tone(("#f7c9b6", "#bfe6da", "#e8d3f2")[kind])
    trim = tone(("#fff3e2", "#fffaf0", "#fff6fb")[kind])
    p.quad([(w, 0, 0), (-w, 0, 0), (-w, tall, 0), (w, tall, 0)], piece, lit(0.12))
    p.panel((w, 0, deep), EAST, UP, deep, tall, "plain", wall)
    p.panel((-w, 0, 0), WEST, UP, deep, tall, "plain", wall)
    p.quad([(-w, tall, deep), (w, tall, deep), (w, tall, 0), (-w, tall, 0)], "plain", trim)
    if far:
        return p
    px = wide / 384
    fin = (192, 70, 302)[kind]
    at = lambda x: w - x * px  # a place on the picture, counted from its left
    y = lambda row: tall - row * px
    # ledges over each floor's windows, broken where the fin comes down
    floor = (288 - 74 - 26) / 3
    for f in range(3):
        row = 30 + f * floor
        for a, c in ((0, fin - 20), (fin + 20, 384)):
            if c - a > 20:
                p.slab((at(c), y(row + 5.0), -0.5), (at(a), y(row + 1.0), 0), trim, "steel", skip="S", along=16.0)
    p.slab((-w - 0.15, tall, -0.18), (w + 0.15, tall + 0.35, 0.2), trim, "steel", along=16.0)
    # the fin, with the name on its front
    a, c, lo, hi, out = at(fin - 17), at(fin + 17), y(288 - 74 - 8), y(2) + 1.5, -0.95
    rect = cut(piece, (fin - 17) / 384, 1 - (288 - 82) / 288, (fin + 17) / 384, 1 - 2 / 288)
    p.quad([(a, lo, out), (c, lo, out), (c, y(2), out), (a, y(2), out)], rect=rect, tint=lit(0.8))
    p.slab((c, y(2), out), (a, hi, 0), trim, "steel", skip="S")
    p.quad([(a, lo, 0), (a, lo, out), (a, y(2), out), (a, y(2), 0)], "steel", trim)
    p.quad([(c, lo, out), (c, lo, 0), (c, y(2), 0), (c, y(2), out)], "steel", trim)
    p.quad([(c, lo, 0), (a, lo, 0), (a, lo, out), (c, lo, out)][::-1], "steel", trim)
    # something on the roof
    x = -w * 0.45 if kind != 1 else w * 0.4
    p.slab((x - 2.0, tall, 1.4), (x + 2.0, tall + 1.9, 5.2), wall, "plain", along=None, skip="D")
    p.slab((x - 2.2, tall + 1.9, 1.2), (x + 2.2, tall + 2.1, 5.4), trim, "plain", along=None, skip="D")
    return p


# ---- palms ---------------------------------------------------------------------------------------------------


def palm(kind, shape, seed):
    """One palm, from its foot at the origin, leaning towards the sea. Returns what the game and the bake
    need: places, places on the picture, which way each part faces, and four numbers for each corner: how
    much light gets in among the leaves there, how far the trunk sways there, how far the leaf does, and
    each leaf's own beat (over 0.88 for a dry one)."""
    r = np.random.default_rng(seed)
    tall, lean, reach = shape["tall"], shape["lean"], shape["reach"]
    at, uv, way, extra, index = [], [], [], [], []
    leaf_foot = 128 / 384 + 0.004

    def corner(p, t, n, e):
        at.append(p), uv.append(t), way.append(unit(n)), extra.append(e)
        return len(at) - 1

    # The trunk leans out as it leaves the ground and then turns up to the light.
    curve = lambda t: (0.10 * math.sin(3.0 * t) * lean * 0.4, tall * t, -lean * (1 - (1 - t) ** 1.7) if kind != 1 else -lean * math.sin(t * math.pi / 2) ** 1.35)
    girth = (0.165, 0.15, 0.17)[kind]
    sides, rings = 8, 9 if kind != 2 else 5
    for i in range(rings + 1):
        t = i / rings
        c = curve(t)
        radius = girth * (1.0 - 0.38 * t) + girth * 0.75 * max(0.0, 1 - t * tall / 0.55) ** 2 + (0.03 if i == rings else 0)
        for j in range(sides + 1):
            a = 2 * math.pi * j / sides
            n = (math.cos(a), 0.0, math.sin(a))
            corner((c[0] + radius * n[0], c[1], c[2] + radius * n[2]), (0.004 + 0.99 * t, (0.02 + 0.96 * j / sides) * 128 / 384), n, (1.0 - 0.35 * max(0, t - 0.86) / 0.14, t * t, 0.0, 0.0))
    for i in range(rings):
        for j in range(sides):
            a, b = i * (sides + 1) + j, (i + 1) * (sides + 1) + j
            index.extend((a, b, b + 1, a, b + 1, a + 1))

    crown = curve(1.0)
    crown = (crown[0], crown[1] + 0.05, crown[2])

    def leaf(turn, up, sag, long, wide, droop, shade, beat, steps=7):
        p, e, d = crown, up, long / steps
        first = len(at)
        for i in range(steps + 1):
            t = i / steps
            e = up - sag * t**1.25
            along = (math.cos(e) * math.sin(turn), math.sin(e), -math.cos(e) * math.cos(turn))
            if i:
                p = add(p, scale(along, d))
            side = unit(cross(along, (0, 1, 0)))
            over = unit(cross(side, along))
            hang = droop * (0.8 + 0.5 * t)
            light = shade * (0.50 + 0.50 * min(1.0, t * 2.2))
            for s in (-1, 0, 1):
                if s == 0:
                    n = add(over, scale(unit(sub(p, add(crown, (0, -1.2, 0)))), 0.8))
                    corner(p, (0.002 + 0.994 * t, leaf_foot), n, (light, 1.0, t * t, beat))
                else:
                    out = add(scale(side, s * math.cos(hang)), scale(over, -math.sin(hang)))
                    tip = add(p, scale(out, wide))
                    n = add(add(scale(over, math.cos(hang)), scale(side, s * math.sin(hang))), scale(unit(sub(tip, add(crown, (0, -1.2, 0)))), 0.8))
                    corner(tip, (0.002 + 0.994 * t, 0.996), n, (light * 1.0, 1.0, min(1.0, t * t + 0.10), beat))
        for i in range(steps):
            a, b = first + 3 * i, first + 3 * (i + 1)
            index.extend((a, a + 1, b + 1, a, b + 1, b, a + 1, a + 2, b + 2, a + 1, b + 2, b + 1))

    rad = math.radians
    layers = ((6, 62, 74, 0.90, 1.0), (7, 34, 82, 1.0, 0.92), (7, 4, 66, 0.94, 0.74)) if kind != 2 else ((5, 70, 78, 0.9, 1.0), (7, 42, 88, 1.0, 0.92), (5, 14, 72, 0.92, 0.78))
    spin = r.uniform(0, 2 * math.pi)
    for n, up, sag, size, shade in layers:
        for k in range(n):
            turn = spin + 2 * math.pi * (k + r.uniform(-0.18, 0.18)) / n
            leaf(turn, rad(up + r.uniform(-9, 9)), rad(sag + r.uniform(-10, 12)), reach * 1.22 * size * r.uniform(0.92, 1.08), 0.66 * reach / 3.0, rad(r.uniform(24, 46)), shade, r.uniform(0.02, 0.86))
        spin += 0.45
    if kind != 2:  # two old leaves hang down the trunk
        for k in range(2):
            leaf(spin + 2.2 * k + r.uniform(-0.3, 0.3), rad(-34), rad(48), reach * 0.86, 0.5, rad(56), 0.62, 0.95)
        for k in range(5):  # coconuts, on the bark's own colour
            a = spin + 2 * math.pi * k / 5
            c = add(crown, (0.2 * math.cos(a), -0.22 - 0.07 * (k % 2), 0.2 * math.sin(a)))
            first = len(at)
            ringed = [(0, 1, 0)] + [(math.cos(2 * math.pi * j / 5), 0.0, math.sin(2 * math.pi * j / 5)) for j in range(5)] + [(0, -1, 0)]
            for n in ringed:
                corner(add(c, scale(n, 0.125)), (0.45 + 0.03 * n[0], (0.5 + 0.2 * n[2]) / 3), n, (0.62, 1.0, 0.0, 0.0))
            for j in range(5):
                b, d = first + 1 + j, first + 1 + (j + 1) % 5
                index.extend((first, d, b, first + 6, b, d))
    return {
        "position": np.array(at, dtype=np.float32),
        "uv": np.array(uv, dtype=np.float32),
        "normal": np.array(way, dtype=np.float32),
        "colour": np.array(extra, dtype=np.float32),
        "index": np.array(index, dtype=np.uint32),
    }
