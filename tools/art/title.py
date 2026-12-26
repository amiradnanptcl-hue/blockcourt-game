# The game's name as the home screen shows it: BLOCK over COURT. The letters are drawn here, corner by corner, for
# this game and for nothing else, so there is no typeface in it to ask anybody for.
#
# Two level lines of one width, five letters to each, thick enough to be read over a match that goes on behind
# them: nothing stands between the two. The ball is the O of BLOCK, the third letter of five, so it stands in
# the middle, over the U of COURT, which is open at the top and holds it.
#
# As the game opens the name comes together out of its own explosion, which runs backwards. So it is drawn twice:
# as a picture, for what stands there in the end, and in its parts, which src/render/nameBurst.ts flies in. Every
# letter is a violet body in a few large blocks, with a coloured plate on the front of it in smaller ones.
#
#   npm run art:title                  the pictures and the parts, in about a minute
#   python tools/art/title.py --ball   the ball again as well: ball.py has Blender build and light it
#
# It writes public/brand: title.webp, the name with an empty seat for the ball; title_face.webp, where the
# fronts of its letters are; and title_ball.webp, the ball, which comes down on top of it. And it writes
# src/render/nameParts.ts, the outline of every part. Plain Python with numpy, scipy and Pillow.
import math
import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
WORK = os.path.join(ROOT, "assets-src", "blender", "work")
BALL_BUILT = os.path.join(WORK, "title_ball.png")
BRAND = os.path.join(ROOT, "public", "brand")
PARTS = os.path.join(ROOT, "src", "render", "nameParts.ts")

# From the head of a line to its foot. BLOCK is daylight and orange, COURT coral and a hot pink.
UPPER = ((0.0, "#fff27e"), (0.30, "#ffdf3c"), (0.62, "#ffb52a"), (1.0, "#ff861c"))
LOWER = ((0.0, "#ff8f74"), (0.30, "#ff665c"), (0.62, "#ff3f74"), (1.0, "#ff1d9e"))
RIM = ("#fffdf2", "#ffd9b0")  # the line round a front, where the light is and where it is not
UNDER = (("#d9560a", "#b9087a"), ("#b83f04", "#8f0560"))  # how thick the plate is, and the line inside its rim: BLOCK, COURT
SIDE = ((0.0, "#6a45ff"), (0.35, "#4a23ea"), (1.0, "#210b86"))  # the body under it, from the front to the back
NAVY, NIGHT, GLOW = "#0f0532", "#05010f", "#7a3cff"  # what holds the letters together, its shadow, and the light round it

# ---- The letters. A capital is 100 tall and stands on 0. ------------------------------------------
#
# A letter is its width, its outline and the holes in it. A corner is (x, y, r), and r is how far it is rounded.

STEM, BAR = 28.0, 23.0  # how thick the upright and the level strokes are
OUT, IN, EDGE = 27.0, 7.0, 1.6  # the rounding of an outer corner, of an inner one, and of a sharp one


def B(w):
    outline = [(0, 0, EDGE), (w, 0, OUT), (w, 47, 12), (w - 5.5, 51.5, 3), (w - 2.5, 56, 12), (w - 2.5, 100, OUT - 2), (0, 100, EDGE)]
    lower = [(STEM, BAR - 1, IN), (w - STEM, BAR - 1, IN), (w - STEM, 41, IN), (STEM, 41, IN)]
    upper = [(STEM, 60, IN), (w - STEM - 2.5, 60, IN), (w - STEM - 2.5, 101 - BAR, IN), (STEM, 101 - BAR, IN)]
    return w, outline, [lower, upper]


def L(w):
    return w, [(0, 0, EDGE), (w, 0, EDGE), (w, BAR + 1, EDGE), (STEM, BAR + 1, 1), (STEM, 100, EDGE), (0, 100, EDGE)], []


def O(w):
    hole = [(STEM, BAR, IN + 2), (w - STEM, BAR, IN + 2), (w - STEM, 100 - BAR, IN + 2), (STEM, 100 - BAR, IN + 2)]
    return w, [(0, -1, OUT + 4), (w, -1, OUT + 4), (w, 101, OUT + 4), (0, 101, OUT + 4)], [hole]


def C(w):
    """Its two ends are cut so that the mouth opens outwards, and it is never taken for an O."""
    inside = [(w - STEM, 65, EDGE), (w - STEM, 100 - BAR, IN), (STEM, 100 - BAR, IN), (STEM, BAR, IN), (w - STEM, BAR, IN), (w - STEM, 35, EDGE)]
    return w, [(w, 31, EDGE), (w, -1, OUT + 3), (0, -1, OUT + 3), (0, 101, OUT + 3), (w, 101, OUT + 3), (w, 69, EDGE), *inside], []


def K(w):
    thick, x, y = 37.0, STEM + 23, 51.5  # x and y: where arm and leg part
    leg, arm = (w + 3 - x) / y, (w - x) / (100 - y)
    outline = [(0, 0, EDGE), (STEM, 0, EDGE), (STEM, (w + 3 - thick - STEM) / leg, 0.5), (w + 3 - thick, 0, EDGE), (w + 3, 0, EDGE)]
    return w, [*outline, (x, y, 0.5), (w, 100, EDGE), (w - thick, 100, EDGE), (STEM, 100 - (w - thick - STEM) / arm, 0.5), (STEM, 100, EDGE), (0, 100, EDGE)], []


def U(w):
    return w, [(0, 100, EDGE), (STEM, 100, EDGE), (STEM, BAR, IN + 1), (w - STEM, BAR, IN + 1), (w - STEM, 100, EDGE), (w, 100, EDGE), (w, -1, OUT + 4), (0, -1, OUT + 4)], []


def R(w, step):
    """Its leg steps out to the right, into the room under the arm of the T."""
    thick, foot, knee = STEM + 7, w + step, 37.0
    slope = (foot - w + 8) / knee
    top = (foot - thick - STEM) / slope  # where the leg meets the stem
    crotch = [(STEM, top, 0.6)] if top < 36 else [(STEM, 36, 1), (foot - thick - slope * 36, 36, 1)]
    outline = [(0, 0, EDGE), (STEM, 0, EDGE), *crotch, (foot - thick, 0, EDGE), (foot, 0, EDGE), (w - 8 - 2 * slope, 39.5, 1), (w - 1, 48, 11), (w - 1, 100, OUT), (0, 100, EDGE)]
    return w, outline, [[(STEM, 55.5, IN - 1), (w - 1 - STEM, 55.5, IN - 1), (w - 1 - STEM, 101 - BAR, IN), (STEM, 101 - BAR, IN)]]


def T(w, at):
    return w, [(at, 0, EDGE), (at + STEM, 0, EDGE), (at + STEM, 100 - BAR, 1), (w, 100 - BAR, EDGE), (w, 100, EDGE), (0, 100, EDGE), (0, 100 - BAR, EDGE), (at, 100 - BAR, 1)], []


# ---- Setting them -------------------------------------------------------------------------------

WIDE = 466.0  # how wide both lines are
GAP = 5.5  # between two letters
LINE = 113.5  # from the foot of COURT to the foot of BLOCK
BALL, DIP = 129.0, 14.0  # how big the ball is, and how far it hangs down into COURT
SEAT = 5.0  # the air round it
DEEP = 13.0  # how thick the letters are, as much of it as shows under a stroke
PLATE = 2.2  # and how much of that is the plate on the front
ROOM = 22.0  # round the letters, for their light and their shadow

def setting():
    """Every letter where it stands, and the ball."""
    r = BALL / 2
    cx, cy = WIDE / 2, 100 - DIP + r
    seat = [(cx + (r + SEAT) * math.cos(a), cy + (r + SEAT) * math.sin(a)) for a in (2 * math.pi * i / 720 for i in range(720))]
    # The foot of the L runs on under the ball until that cuts it, and the ball takes a bite of the C.
    b, k = 84.0, 86.0
    under = cx - math.sqrt((r + SEAT) ** 2 - (cy - LINE - BAR / 2) ** 2) + 8
    at_l, at_c, at_k = b + GAP, cx + r - 2, WIDE - k
    upper = (("B", 0, B(b)), ("L", at_l, L(under - at_l)), ("C", at_c, C(at_k - GAP - at_c)), ("K", at_k, K(k)))
    # The U stands under the ball, with two letters on either side of it.
    u, t = 88.0, 86.0
    side = (WIDE - u) / 2 - 2 * GAP
    c = 0.495 * side
    lower, x = [], 0.0
    for name, letter in (("C2", C(c)), ("O", O(side - c)), ("U", U(u)), ("R", R(side - t, 6)), ("T", T(t, (t - STEM) / 2))):
        lower.append((name, x, letter))
        x += letter[0] + GAP
    out = {}
    for foot, row in ((LINE, upper), (0, lower)):
        for name, at, (_, outline, holes) in row:
            rings = [rounded([(px + at, py + foot, pr) for px, py, pr in ring]) for ring in (outline, *holes)]
            out[name] = [carve(rings[0], seat), *rings[1:]]
    return out, (cx, cy, BALL)


def rounded(points, soft=0.60, steps=26):
    """The corners of an outline as curves whose bend comes and goes softly, not as pieces of a circle."""
    out = []
    for i, (bx, by, r) in enumerate(points):
        (ax, ay, _), (cx, cy, _) = points[i - 1], points[(i + 1) % len(points)]
        one, two = math.dist((ax, ay), (bx, by)), math.dist((cx, cy), (bx, by))
        far = min(1.12 * r, 0.5 * one, 0.5 * two)
        a = (bx + (ax - bx) * far / one, by + (ay - by) * far / one)
        d = (bx + (cx - bx) * far / two, by + (cy - by) * far / two)
        b, c = ((p[0] + (bx - p[0]) * soft, p[1] + (by - p[1]) * soft) for p in (a, d))
        n = steps if r > 3 else 5
        for s in range(n + 1):
            t = s / n
            k = ((1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t**3)
            out.append(tuple(sum(w * p[j] for w, p in zip(k, (a, b, c, d))) for j in (0, 1)))
    return out


def dense(ring, step=0.4):
    out = []
    for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1]):
        n = max(1, math.ceil(math.dist((x0, y0), (x1, y1)) / step))
        out += [(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n) for i in range(n)]
    return out


def carve(ring, blade):
    """An outline without what lies inside `blade`, which is round and has no dents. Where it is cut, it follows the blade."""
    import numpy as np

    ring, edge = dense(ring), np.asarray(dense(blade))
    run = np.roll(edge, -1, 0) - edge
    turn = np.sign((edge[:, 0] * np.roll(edge[:, 1], -1) - np.roll(edge[:, 0], -1) * edge[:, 1]).sum())

    def within(p):
        return bool(np.all(turn * (run[:, 0] * (p[1] - edge[:, 1]) - run[:, 1] * (p[0] - edge[:, 0])) > 0))

    def crossing(a, b):
        for _ in range(24):
            m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
            a, b = (m, b) if within(m) == within(a) else (a, m)
        return a

    inside = [within(p) for p in ring]
    if not any(inside):
        return ring
    start = next(i for i in range(len(ring)) if not inside[i] and inside[i - 1])
    ring, inside = ring[start:] + ring[:start], inside[start:] + inside[:start]
    out = []
    for i, p in enumerate(ring):
        if not inside[i]:
            out.append(p)
        elif not inside[i - 1]:
            into = crossing(ring[i - 1], p)
            j = next((j for j in range(i, len(ring)) if not inside[j]), len(ring))
            back = crossing(ring[j - 1], ring[j % len(ring)])
            a, b = (int(np.argmin(((edge - q) ** 2).sum(1))) for q in (into, back))
            n = len(edge)
            ways = [[(a + k) % n for k in range((b - a) % n + 1)], [(a - k) % n for k in range((a - b) % n + 1)]]
            out += [into, *(tuple(edge[k]) for k in min(ways, key=len)[1:-1]), back]
    return out


def level(field, value):
    """The lines along which a field of numbers has this value: closed rings, in steps of the field."""
    import numpy as np

    high = field > value
    kind = high[:-1, :-1] * 1 + high[:-1, 1:] * 2 + high[1:, 1:] * 4 + high[1:, :-1] * 8
    after = {}

    def at(r, c, side):
        """Where the line crosses one side of a square: 0 above, 1 right, 2 below, 3 left. The key is the same from both squares."""
        (r0, c0), (r1, c1) = (((r, c), (r, c + 1)), ((r, c + 1), (r + 1, c + 1)), ((r + 1, c), (r + 1, c + 1)), ((r, c), (r + 1, c)))[side]
        a, b = field[r0, c0], field[r1, c1]
        k = (value - a) / (b - a)
        return (r0, c0, r1 - r0), (c0 + (c1 - c0) * k, r0 + (r1 - r0) * k)

    # From which side to which the line runs, with what is high on its left.
    runs = {1: ((0, 3),), 2: ((1, 0),), 3: ((1, 3),), 4: ((2, 1),), 5: ((0, 3), (2, 1)), 6: ((2, 0),), 7: ((2, 3),), 8: ((3, 2),), 9: ((0, 2),), 10: ((1, 0), (3, 2)), 11: ((1, 2),), 12: ((3, 1),), 13: ((0, 1),), 14: ((3, 0),)}
    for r, c in zip(*np.nonzero((kind > 0) & (kind < 15))):
        for a, b in runs[int(kind[r, c])]:
            (start, spot), (end, _) = at(r, c, a), at(r, c, b)
            after[start] = (end, spot)
    rings = []
    while after:
        first = key = next(iter(after))
        ring = []
        while key in after:
            key, spot = after.pop(key)
            ring.append(spot)
        if key == first and len(ring) > 8:
            rings.append(ring)
    return rings


def thinned(ring, slack):
    """The same ring with fewer points: none that is left out lies further than `slack` from it."""
    import numpy as np

    points = np.asarray(ring + ring[:1])
    keep = np.zeros(len(points), bool)
    half = len(ring) // 2
    keep[[0, half, len(ring)]] = True
    todo = [(0, half), (half, len(ring))]
    while todo:
        a, b = todo.pop()
        if b - a < 2:
            continue
        way = points[b] - points[a]
        off = points[a + 1 : b] - points[a]
        far = np.abs(way[0] * off[:, 1] - way[1] * off[:, 0]) / max(np.hypot(*way), 1e-9)
        i = int(far.argmax())
        if far[i] > slack:
            keep[a + 1 + i] = True
            todo += [(a, a + 1 + i), (a + 1 + i, b)]
    return [tuple(p) for p in points[:-1][keep[:-1]]]


def inside(rings, x, y):
    """Whether each spot lies within the rings: inside an outline and not in a hole of it."""
    import numpy as np

    odd = np.zeros(np.shape(x), bool)
    for ring in rings:
        p = np.asarray(ring)
        for (x0, y0), (x1, y1) in zip(p, np.roll(p, -1, 0)):
            if y0 != y1:
                odd ^= ((y0 > y) != (y1 > y)) & (x < (x1 - x0) * (y - y0) / (y1 - y0) + x0)
    return odd


def box(ball):
    """What the letters and the ball take up on the page: left, right, foot, head."""
    return 0.0, WIDE, -DEEP, ball[1] + ball[2] / 2


def frame(ball):
    """What the picture shows."""
    left, right, foot, head = box(ball)
    return left - ROOM, right + ROOM, foot - ROOM, head + ROOM


# ---- Painting them -----------------------------------------------------------------------------


def hue(colour):
    import numpy as np

    return np.array([int(colour[i : i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)


def ramp(stops, at):
    import numpy as np

    colours = np.array([hue(c) for _, c in stops])
    return np.stack([np.interp(at, [s for s, _ in stops], colours[:, i]) for i in range(3)], -1).astype(np.float32)


def smooth(a, b, x):
    import numpy as np

    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Sheet:
    """A picture with nothing behind it, painted one coat over another."""

    def __init__(self, shape):
        import numpy as np

        self.rgb, self.a = np.zeros((*shape, 3), np.float32), np.zeros(shape, np.float32)

    def coat(self, colour, cover):
        import numpy as np

        cover = np.clip(cover, 0, 1).astype(np.float32)
        self.rgb = np.asarray(colour, np.float32) * cover[..., None] + self.rgb * (1 - cover[..., None])
        self.a = cover + self.a * (1 - cover)

    def smaller(self, times):
        """The finished picture. The colours are weighed by how much there is of them, or the edges would darken."""
        import numpy as np
        from PIL import Image

        high, wide = self.a.shape
        planes = [np.asarray(Image.fromarray(p).resize((wide // times, high // times), Image.BOX)) for p in (*np.moveaxis(self.rgb, -1, 0), self.a)]
        a = planes[3]
        rgb = np.dstack(planes[:3]) / np.maximum(a, 1e-4)[..., None]
        return Image.fromarray((np.dstack([rgb, a]).clip(0, 1) * 255 + 0.5).astype(np.uint8))


def paint(letters, ball, wide):
    """The name without the ball, and where the fronts of its letters are."""
    import numpy as np
    from PIL import Image, ImageDraw
    from scipy.ndimage import distance_transform_edt, gaussian_filter
    from scipy.spatial import cKDTree

    fine = 2  # it is painted this many times as large
    left, right, foot, head = frame(ball)
    unit = fine * wide / (right - left)
    across, high = fine * wide, fine * round(wide * (head - foot) / (right - left))

    ground = Image.new("L", (across * 3, high * 3), 0)
    pen = ImageDraw.Draw(ground)
    for rings in letters.values():
        for i, ring in enumerate(rings):
            pen.polygon([((x - left) * unit * 3, (head - y) * unit * 3) for x, y in ring], fill=0 if i else 255)
    face = np.asarray(ground.resize((across, high), Image.BOX)).astype(np.float32) / 255
    row, col = np.mgrid[0:high, 0:across].astype(np.float32)
    x, y = (col + 0.5) / unit + left, head - (row + 0.5) / unit
    # How far in from the edge every spot is, from the outlines themselves, so that no line on a letter has steps in it.
    edge = np.asarray([p for rings in letters.values() for ring in rings for p in dense(ring, 0.06)])
    far = cKDTree(edge).query(np.stack([x, y], -1).reshape(-1, 2), workers=-1)[0].reshape(x.shape).astype(np.float32)
    far = np.where(face > 0.5, far, -far)

    def lower(field, by):
        return np.roll(field, int(round(by * unit)), 0)

    def soft(field, by):
        return gaussian_filter(field, by * unit)

    def upto(value):
        """1 where a distance is above nothing and 0 where it is below, with one pixel between them."""
        return np.clip(value * unit + 0.5, 0, 1)

    # The same letter again and again, further down: that is its thickness.
    steps = int(DEEP * unit)
    thick, tone = np.zeros_like(face), np.zeros_like(face)
    for i in range(steps, 0, -1):
        again = np.roll(face, i, 0)
        thick = np.maximum(thick, again)
        tone = np.where(again > 0.5, i / steps, tone)
    solid = np.maximum(face, thick)
    side = np.clip(solid - face, 0, 1)

    # Which way the edge of a front faces, as if it were ground off round.
    k = np.clip(far / 7.0, 0, 1)
    swell = 7.0 * unit * np.sqrt(np.clip(1 - (1 - k) ** 2, 0, 1))
    down, over = (gaussian_filter(d, 0.35 * unit) for d in np.gradient(swell))
    lit = (0.62 * down + 0.55 * over) / np.sqrt(down**2 + over**2 + 1)

    upper = y > LINE - 4
    up = np.where(upper, y - LINE, y)
    white = np.ones(3, np.float32)

    def each(one, other):
        return np.where(upper[..., None], hue(one), hue(other))

    sheet = Sheet(face.shape)
    # The light round it, its shadow, and the dark line that holds the letters together over whatever is behind them.
    away = distance_transform_edt(solid < 0.5).astype(np.float32) / unit
    sheet.coat(hue(GLOW), soft(smooth(9, 0, away), 5) * 0.42)
    sheet.coat(hue(NIGHT), soft(lower(smooth(5.6, 3.6, away), 7), 6) * 0.62)
    sheet.coat(hue(NAVY), upto(4.6 - away) * 0.97)
    # The body, and on the front of it the edge of the plate, which throws a line of shade on it.
    share = PLATE / DEEP
    sheet.coat(ramp(SIDE, tone), side)
    sheet.coat(hue(NAVY), side * smooth(share + 0.18, share, tone) * 0.7)
    sheet.coat(each(*UNDER[0]), side * upto((share - tone) * DEEP))
    sheet.coat(hue("#8f74ff"), np.clip(solid - np.roll(solid, -int(1.1 * unit), 0), 0, 1) * side * 0.75)
    # The plate: its colour, and a band of gloss over the head of each line, which ends along one straight line.
    sheet.coat(np.where(upper[..., None], ramp(UPPER, 1 - up / 100), ramp(LOWER, 1 - up / 100)), face)
    place = up + 0.035 * (x - WIDE / 2)
    sheet.coat(white, face * smooth(47.5, 49, place) * (0.15 + 0.22 * np.clip((place - 49) / 51, 0, 1)) * np.where(upper, 1.0, 0.72))
    # Its edge: light from the upper left, shade at the lower right, and a cream rim with a deep line inside it.
    rim = 2.3
    within = face * smooth(rim - 0.3, rim + 0.3, far)
    sheet.coat(white, smooth(0.10, 0.60, lit) * within * 0.5)
    sheet.coat(each("#d94f06", "#a3056e"), smooth(-0.10, -0.60, lit) * within * 0.6)
    sheet.coat(each(*UNDER[1]), upto(rim + 0.9 - far) * face * 0.55)
    bright = np.clip(0.5 + 0.75 * lit, 0, 1)[..., None]
    sheet.coat(hue(RIM[1]) * (1 - bright) + hue(RIM[0]) * bright, upto(rim - far) * face)
    # The ball keeps some of the light off the letters next to it.
    cx, cy, d = ball
    sheet.coat(hue("#3a0a3e"), np.exp(-np.clip(np.hypot(x - cx, y - cy + 4) - d / 2 - SEAT, 0, None) / 4.2) * face * 0.34)

    fronts = Sheet(face.shape)
    fronts.coat(white, face)
    return sheet.smaller(fine), fronts.smaller(2 * fine)


AIR = 1.16  # how much wider the picture of the ball is than the ball


def leathered(size):
    """The ball with the same dark line round it as the letters have, and its own shadow."""
    import numpy as np
    from PIL import Image

    unit = size / (BALL * AIR)
    row, col = np.mgrid[0:size, 0:size].astype(np.float32)
    away = np.hypot(col + 0.5 - size / 2, row + 0.5 - size / 2) / unit - BALL / 2
    under = np.hypot(col + 0.5 - size / 2, row + 0.5 - size / 2 - 2 * unit) / unit - BALL / 2
    sheet = Sheet((size, size))
    sheet.coat(hue(NIGHT), smooth(8, 2, under) * 0.5)
    sheet.coat(hue(NAVY), np.clip((4.0 - away) * unit + 0.5, 0, 1) * 0.97)
    picture = sheet.smaller(1)
    # The picture that ball.py makes is 1.035 times as wide as the ball in it.
    wide = round(BALL * 1.035 * unit / 2) * 2
    ball = Image.open(BALL_BUILT).convert("RGBA").resize((wide, wide), Image.LANCZOS)
    picture.alpha_composite(ball, ((size - wide) // 2, (size - wide) // 2))
    return picture


# ---- Cutting them up ---------------------------------------------------------------------------

BLOCKS, CHIPS = 46.0, 27.0  # how far apart the middles of two parts are at least: of a body, and of a plate


def cut(rings, size, seed):
    """A letter in parts, by straight cuts halfway between spots that are thrown over it. Says of every side whether it is one of the cuts."""
    import numpy as np
    from scipy.spatial import cKDTree

    step = 0.35
    edge = np.asarray([p for ring in rings for p in dense(ring, 0.05)])
    low, high = edge.min(0) - 2, edge.max(0) + 2
    x, y = np.meshgrid(*(np.arange(a, b, step) for a, b in zip(low, high)))
    spots = np.stack([x, y], -1).reshape(-1, 2)
    outline = cKDTree(edge)
    far = outline.query(spots, workers=-1)[0].reshape(x.shape)
    far = np.where(inside([thinned(ring, 0.01) for ring in rings], x, y), far, -far)
    ink = spots[(far > 1).ravel()]
    middles = []
    for p in ink[np.random.default_rng(seed).permutation(len(ink))]:
        if all(math.dist(p, q) > size for q in middles):
            middles.append(p)
    middles = np.array(middles)
    # Each goes half of the way to the middle of its own part, twice. That makes them more of one size.
    for _ in range(2):
        own = cKDTree(middles).query(ink)[1]
        middles = np.array([(ink[own == i].mean(0) + m) / 2 for i, m in enumerate(middles)])
    away = np.hypot(x - middles[:, 0, None, None], y - middles[:, 1, None, None])
    parts = []
    for i in range(len(middles)):
        rest = away.copy()
        rest[i] = np.inf
        j = rest.argmin(0)
        apart = np.hypot(*(middles[j] - middles[i]).transpose(2, 0, 1))
        within = (rest.min(0) ** 2 - away[i] ** 2) / (2 * apart)
        # A hair wider than it is, so that no light shows between two that lie side by side.
        for ring in level(np.minimum(far, within), -0.12):
            ring = [(low[0] + a * step, low[1] + b * step) for a, b in thinned(ring, 0.14 / step)]
            around = sum(ax * by - bx * ay for (ax, ay), (bx, by) in zip(ring, ring[1:] + ring[:1])) / 2
            if around < 20:
                continue
            between = [((ax + bx) / 2, (ay + by) / 2) for (ax, ay), (bx, by) in zip(ring, ring[1:] + ring[:1])]
            parts.append(("".join("1" if d > 0.5 else "0" for d in outline.query(between)[0]), ring))
    return parts


def spell(letters, ball):
    """Every part as a line of a file for the game."""
    kinds = [[part for i, rings in enumerate(letters.values()) for part in cut(rings, size, 100 * k + i + 3)] for k, size in enumerate((BLOCKS, CHIPS))]
    left, right, foot, head = frame(ball)
    out = [
        "// The game's name in its parts. Written by tools/art/title.py (npm run art:title), and not by hand.",
        "",
        "/**",
        " * One part: for every side of it whether it is a cut (1) or an edge of the letter (0), and its corners, x and y in",
        " * turn, in tenths of a unit from the foot of the first letter of COURT. A capital is 100 units tall.",
        " */",
        "export type Outline = readonly [cuts: string, corners: readonly number[]];",
        "",
        "/** How wide the name is, how much of its thickness shows under a letter, what its picture shows, and its ball: where, and how big. */",
        f"export const NAME_PLAN = {{ wide: {WIDE:g}, deep: {DEEP:g}, plate: {PLATE:g}, left: {left:g}, right: {right:g}, foot: {foot:g}, head: {head:g}, ball: [{ball[0]:g}, {ball[1]:g}, {ball[2]:g}] }} as const;",
    ]
    for name, says, parts in (("BODIES", "The violet bodies of the letters.", kinds[0]), ("PLATES", "The coloured plates on their fronts.", kinds[1])):
        out += ["", f"/** {says} */", f"export const {name}: readonly Outline[] = ["]
        out += [f'  ["{cuts}", [{", ".join(str(round(10 * v)) for p in ring for v in p)}]],' for cuts, ring in parts]
        out += ["];"]
    with open(PARTS, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(out) + "\n")
    print(f"src/render/nameParts.ts: {len(kinds[0])} blocks and {len(kinds[1])} plates, {sum(len(r) for k in kinds for _, r in k)} corners, {os.path.getsize(PARTS) / 1024:.0f} KB")


# ---- The pictures -------------------------------------------------------------------------------

ACROSS, SEATED = 1440, 420  # pixels across, for the largest phones: the name with its light, and the ball


def write(picture, name, quality):
    path = os.path.join(BRAND, name)
    picture.save(path, quality=quality, alpha_quality=90, method=6)
    print(f"public/brand/{name}: {picture.width} x {picture.height}, {os.path.getsize(path) / 1024:.0f} KB")


def tell(ball):
    """What the page has to know: brand.ts says how large the pictures are, and match.css where they go."""
    (left, right, foot, head), (l, r, f, h) = frame(ball), box(ball)
    wide, high, d = right - left, head - foot, ball[2] * AIR
    print(f".wordmark: the letters are {(r - l) / (h - f):.4f} to 1. The light round them takes {100 * ROOM / (r - l):.2f}% of their width more on every side")
    print(f".wordmark b: left {100 * (ball[0] - d / 2 - left) / wide:.2f}%, top {100 * (head - ball[1] - d / 2) / high:.2f}%, width {100 * d / wide:.2f}%")


if __name__ == "__main__":
    if not os.path.exists(BALL_BUILT) or "--ball" in sys.argv:
        # The ball is the bare one that ball.py makes: no logo goes on a heading.
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import ball as leather

        if not os.path.exists(leather.BARE):
            leather.shape(False)
        leather.render([(BALL_BUILT, 90, 0)], 640, 160, leather.BARE)
    letters, ball = setting()
    spell(letters, ball)
    for picture, name, quality in zip((*paint(letters, ball, ACROSS), leathered(SEATED)), ("title.webp", "title_face.webp", "title_ball.webp"), (90, 40, 88)):
        write(picture, name, quality)
    tell(ball)
