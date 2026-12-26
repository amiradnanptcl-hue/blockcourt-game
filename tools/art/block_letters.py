# The game's own lettering: very heavy, leaning capitals, drawn for BlockCourt and for nothing else, so
# there is no typeface to ask anybody for. The name stands in two lines, packed on one dark plate. The outer
# ends of the lines run out into blades, as if the ball in the middle had blown them apart, and the letters
# grow a little towards those ends. tools/art/share.py sets the name on the poster with it.
#
# A capital is 100 tall and stands on 0. A letter is its width, its outline, and the holes in it.
import math

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

STEM, BAR = 35, 26  # how thick the upright and the level strokes are
CUT, NICK = 15, 5  # what is taken off an outer corner, and off an inner one
BLADE = 100 - 0.62 * BAR  # where a blade leaves its stem
GAP, LINE = 5, 106  # between two letters, and from the foot of one line to the foot of the other
LEAN, BOW = math.tan(math.radians(12)), 0.12
RIM = 7  # how far the plate stands out round the letters


# ---- The letters. `blade` is how far the upper end runs out to the side. ----


def B(w, blade):
    outline = [(0, 0), (w - CUT, 0), (w, CUT), (w, 40), (w - 8, 50), (w - 2, 58), (w - 2, 100 - CUT), (w - 2 - CUT, 100), (-blade, 100), (0, BLADE)]
    lower = [(STEM, 22), (w - STEM - 3, 22), (w - STEM, 25), (w - STEM, 37), (w - STEM - 4, 41), (STEM, 41)]
    upper = [(STEM, 60), (w - STEM - 5, 60), (w - STEM - 2, 63), (w - STEM - 2, 74), (w - STEM - 6, 78), (STEM, 78)]
    return w, outline, [lower, upper]


def L(w):
    return w, [(0, 0), (w, 0), (w, BAR + 3), (STEM, BAR + 3), (STEM, 100), (0, 100)], []


def O(w):
    def eight(x0, y0, x1, y1, c):
        return [(x0 + c, y0), (x1 - c, y0), (x1, y0 + c), (x1, y1 - c), (x1 - c, y1), (x0 + c, y1), (x0, y1 - c), (x0, y0 + c)]

    return w, eight(0, 0, w, 100, CUT), [eight(STEM, BAR, w - STEM, 100 - BAR, NICK)]


def C(w, blade=0):
    """Its mouth is a wedge, so that it is never taken for an O."""
    mouth = [(w - CUT, 0), (w, CUT), (w, 39), (STEM + NICK, BAR), (STEM, BAR + NICK), (STEM, 100 - BAR - NICK), (STEM + NICK, 100 - BAR), (w, 61), (w, 100 - CUT)]
    top = [(w - CUT, 100), (-blade, 100), (0, BLADE)] if blade else [(w - CUT, 100), (CUT, 100), (0, 100 - CUT)]
    return w, [*mouth, *top, (0, CUT), (CUT, 0)], []


def K(w, blade, kick):
    leg = 41
    outline = [(0, 0), (STEM, 0), (STEM, 31), (STEM + 8, 40), (w - leg, 0), (w + kick, 0), (w - STEM + 8, 53), (w - 1, 100 - 0.55 * BAR), (w + blade, 100), (w - leg - 4, 100), (STEM, 60), (STEM, 100), (0, 100)]
    return w, outline, []


def U(w):
    inside = [(w - STEM, BAR + NICK), (w - STEM - NICK, BAR), (STEM + NICK, BAR), (STEM, BAR + NICK)]
    return w, [(CUT, 0), (w - CUT, 0), (w, CUT), (w, 100), (w - STEM, 100), *inside, (STEM, 100), (0, 100), (0, CUT)], []


def R(w):
    leg = [(STEM, 0), (STEM, 33), (w - STEM - 8, 33), (w - STEM - 2, 27), (w - STEM - 2, 0)]
    outline = [(0, 0), *leg, (w, 0), (w, 30), (w - 9, 42), (w - 1, 51), (w - 1, 100 - CUT), (w - 1 - CUT, 100), (0, 100)]
    return w, outline, [[(STEM, 55), (w - STEM - 5, 55), (w - STEM - 1, 59), (w - STEM - 1, 73), (w - STEM - 5, 77), (STEM, 77)]]


def T(w, blade):
    at = (w - STEM) / 2
    return w, [(at, 0), (at + STEM, 0), (at + STEM, 100 - BAR), (w - 6, 100 - BAR), (w + blade, 100), (0, 100), (0, 100 - BAR), (at, 100 - BAR)], []


BALL = 113  # the ball in the man's hand is the O of BLOCK: this is the room it takes
NAME = (
    (B(100, 52), L(84), BALL, C(97), K(106, 48, 20)),
    (C(101, 42), O(102), U(102), R(104), T(100, 62)),
)


# ---- Setting them. ----


def fine(points, step=3):
    """More points along every side, so that a bend bends the sides too."""
    out = []
    for (x0, y0), (x1, y1) in zip(points, points[1:] + points[:1]):
        n = max(1, int(math.hypot(x1 - x0, y1 - y0) / step))
        out += [(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n) for i in range(n)]
    return out


def wider(points, by, limit=2.6):
    """An outline moved outwards, with pointed corners. A blade's tip is cut off, or it would run on for ever."""
    if sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(points, points[1:] + points[:1])) < 0:
        points = points[::-1]
    points = [p for i, p in enumerate(points) if math.dist(p, points[i - 1]) > 1e-6]
    out = []
    for i, (bx, by_) in enumerate(points):
        (ax, ay), (cx, cy) = points[i - 1], points[(i + 1) % len(points)]
        one, two = math.hypot(bx - ax, by_ - ay), math.hypot(cx - bx, cy - by_)
        (ux, uy), (vx, vy) = ((bx - ax) / one, (by_ - ay) / one), ((cx - bx) / two, (cy - by_) / two)
        k = 1 + ux * vx + uy * vy
        if k > 2 / limit**2:
            out.append((bx + by * (uy + vy) / k, by_ - by * (ux + vx) / k))
        else:
            on = 1.6 * by
            out += [(bx + by * uy + on * ux, by_ - by * ux + on * uy), (bx + by * vy - on * vx, by_ - by * vx - on * vy)]
    return out


def name(size, at, scale, over=2):
    """The two lines and the plate under them, each as how much of a dot it covers. `at` is the middle of the name."""
    wide = [sum(one if isinstance(one, (int, float)) else one[0] for one in row) + GAP * (len(row) - 1) for row in NAME]
    half, foot = max(wide) / 2, ((LINE - 100) / 2, -100 - (LINE - 100) / 2)

    def bent(x, y, line):
        x, y = x - wide[line] / 2, y + foot[line]
        x += LEAN * y
        return x, y * (1 + BOW * min(1.3, abs(x) / half) ** 2)

    def placed(points):
        return [((at[0] + scale * x) * over, (at[1] - scale * y) * over) for x, y in points]

    def page():
        return Image.new("L", (size[0] * over, size[1] * over), 0)

    def share(picture):
        return np.asarray(picture.resize(size, Image.LANCZOS), np.float32) / 255

    faces, plate = [], page()
    for line, row in enumerate(NAME):
        x, face = 0, page()
        for one in row:
            if isinstance(one, (int, float)):
                x += one + GAP
                continue
            across, outline, holes = one
            outer, *inner = ([bent(x + a, b, line) for a, b in fine(points)] for points in (outline, *holes))
            letter = page()
            ImageDraw.Draw(letter).polygon(placed(outer), fill=255)
            for hole in inner:
                ImageDraw.Draw(letter).polygon(placed(hole), fill=0)
            face.paste(255, (0, 0), letter)
            ImageDraw.Draw(plate).polygon(placed(wider(outer, RIM)), fill=255)
            x += across + GAP
        faces.append(share(face))
        # Behind a line the plate is solid, but not under the arm of the T or beside the leg of the K.
        end = wide[line] - 46 if line == 0 else wide[line] - (row[-1][0] - STEM) / 2 - 4
        ImageDraw.Draw(plate).polygon(placed([bent(a, b, line) for a, b in fine([(6, 3), (end, 3), (end, 97), (6, 97)])]), fill=255)
    solid = ndimage.binary_fill_holes(np.asarray(plate) > 127)
    return faces[0], faces[1], share(Image.fromarray((255 * solid).astype(np.uint8)))
