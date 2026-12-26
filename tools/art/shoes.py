# Part of step 2c of the art pipeline: the basketball shoe, and the sock in it. The trainers that come with the
# body are too soft for a look from near, so the shoe is modelled here: twelve curves run from the sole up to the
# collar, and everything between them is worked out. It comes in two finenesses from the same curves. The game
# draws the coarse one. The fine one has the laces, the panels, the grooves of the sole and the ribs of the
# sock, and is baked into its pictures (texture.py). Generic on purpose: no maker's marks, stripes or shapes.
import math

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from common import Paint, say, set_field

FLOOR = -0.0198  # how far under the bare foot the shoe stands: the clips are planted on this (kit.py lifts the athlete by it)
MIDDLE = 0.219  # the foot's centre line, to the athlete's left
SOCK_TOP = 0.250

# The left shoe, seen from the athlete: each curve from the edge of the sole to the top of the collar, in metres as
# (outwards from the centre line, backwards, up from the floor). They go round from the heel by the outside to the toe
# and back by the inside.
CURVES = np.array((
    ((0.000, 0.0755, 0.040), (0.000, 0.0785, 0.054), (0.000, 0.0785, 0.070), (0.000, 0.0745, 0.088), (0.000, 0.0690, 0.106), (0.000, 0.0660, 0.123), (0.000, 0.0685, 0.139)),
    ((0.030, 0.0610, 0.039), (0.0315, 0.0630, 0.053), (0.032, 0.0620, 0.068), (0.0305, 0.0585, 0.084), (0.029, 0.0545, 0.099), (0.0285, 0.0520, 0.112), (0.0295, 0.0525, 0.123)),
    ((0.0435, 0.020, 0.036), (0.0455, 0.0205, 0.050), (0.046, 0.020, 0.064), (0.0445, 0.019, 0.078), (0.0425, 0.0175, 0.090), (0.0410, 0.0165, 0.101), (0.0415, 0.016, 0.110)),
    ((0.047, -0.040, 0.032), (0.049, -0.040, 0.047), (0.049, -0.0385, 0.063), (0.0465, -0.036, 0.079), (0.043, -0.0325, 0.093), (0.0400, -0.029, 0.105), (0.0400, -0.026, 0.115)),
    ((0.060, -0.115, 0.028), (0.062, -0.115, 0.043), (0.059, -0.113, 0.060), (0.049, -0.107, 0.077), (0.037, -0.094, 0.093), (0.031, -0.076, 0.112), (0.0305, -0.056, 0.131)),
    ((0.0465, -0.196, 0.031), (0.048, -0.196, 0.045), (0.043, -0.190, 0.060), (0.031, -0.172, 0.073), (0.0205, -0.140, 0.086), (0.016, -0.100, 0.109), (0.0175, -0.064, 0.153)),
    ((-0.004, -0.243, 0.039), (-0.004, -0.2445, 0.052), (-0.004, -0.235, 0.0655), (-0.003, -0.203, 0.0740), (-0.002, -0.156, 0.0825), (-0.001, -0.106, 0.108), (-0.001, -0.067, 0.158)),
    ((-0.047, -0.196, 0.031), (-0.0485, -0.196, 0.045), (-0.044, -0.190, 0.061), (-0.033, -0.172, 0.075), (-0.023, -0.140, 0.088), (-0.0175, -0.100, 0.110), (-0.019, -0.064, 0.153)),
    ((-0.055, -0.115, 0.028), (-0.057, -0.115, 0.043), (-0.054, -0.113, 0.061), (-0.046, -0.107, 0.079), (-0.037, -0.094, 0.095), (-0.032, -0.076, 0.113), (-0.032, -0.056, 0.131)),
    ((-0.040, -0.040, 0.033), (-0.0425, -0.040, 0.048), (-0.0445, -0.0385, 0.064), (-0.044, -0.036, 0.080), (-0.042, -0.0325, 0.094), (-0.0395, -0.029, 0.106), (-0.0395, -0.026, 0.115)),
    ((-0.0405, 0.020, 0.036), (-0.0425, 0.0205, 0.050), (-0.043, 0.020, 0.064), (-0.0425, 0.019, 0.078), (-0.0415, 0.0175, 0.090), (-0.0405, 0.0165, 0.101), (-0.041, 0.016, 0.110)),
    ((-0.029, 0.0610, 0.039), (-0.0305, 0.0630, 0.053), (-0.031, 0.0620, 0.068), (-0.030, 0.0585, 0.084), (-0.029, 0.0545, 0.099), (-0.0285, 0.0520, 0.112), (-0.0295, 0.0525, 0.123)),
))
# The side of the sole, from its flat bottom to the edge the upper is glued into: how far out it stands, in metres, and how high up its side.
SIDE = ((-0.012, 0.00), (-0.003, 0.03), (0.0022, 0.16), (0.0048, 0.45), (0.0040, 0.82), (0.0026, 1.00))
# The padded collar, from the top of the last curve inwards: how far in, and how high.
PAD = ((0.0035, 0.0022), (0.0085, -0.002), (0.0105, -0.026))
COARSE = {"round": 34, "under": 1, "side": len(SIDE), "upper": 7, "pad": 3}
FINE = {"round": 340, "under": 26, "side": 30, "upper": 84, "pad": 9}
SOCK = {"coarse": (18, (0.090, 0.125, 0.165, 0.205, 0.238, SOCK_TOP)), "fine": (240, tuple(np.linspace(0.090, SOCK_TOP, 60)))}


def smooth(t):
    t = np.clip(t, 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def band(value, low, high, soft):
    """1 between two values and 0 outside them, with soft edges."""
    return np.clip((value - low) / soft + 0.5, 0.0, 1.0) * np.clip((high - value) / soft + 0.5, 0.0, 1.0)


def curve(knots, values, at, closed=None):
    """The smoothest curve through `values` at `knots`, read at `at`. `closed` is where it meets its own start again."""
    x, y = np.asarray(knots, float), np.asarray(values, float)
    if closed is not None:
        x, y = np.append(x, closed), np.concatenate((y, y[:1]))
    n = len(x) - 1
    h = np.diff(x)
    d = np.diff(y, axis=0) / h[:, None]
    m = np.zeros((n + 1, n + 1))
    right = np.zeros((n + 1, y.shape[1]))
    for i in range(1, n):
        m[i, i - 1 : i + 2] = h[i - 1], 2 * (h[i - 1] + h[i]), h[i]
        right[i] = 6 * (d[i] - d[i - 1])
    if closed is None:
        m[0, 0] = m[n, n] = 1.0
    else:
        m[0, 0], m[0, n] = 1.0, -1.0
        m[n, 0], m[n, 1], m[n, n - 1], m[n, n] = 2 * h[0], h[0], h[n - 1], 2 * h[n - 1]
        right[n] = 6 * (d[0] - d[n - 1])
    bend = np.linalg.solve(m, right)
    at = np.asarray(at, float)
    if closed is not None:
        at = x[0] + np.mod(at - x[0], closed - x[0])
    k = np.clip(np.searchsorted(x, at, side="right") - 1, 0, n - 1)
    a, b = (x[k + 1] - at) / h[k], (at - x[k]) / h[k]
    return a[:, None] * y[k] + b[:, None] * y[k + 1] + ((a**3 - a)[:, None] * bend[k] + (b**3 - b)[:, None] * bend[k + 1]) * (h[k] ** 2)[:, None] / 6


def across(rows, places):
    """Reads between rows of points: `places` runs from 0 to the last row."""
    flat = rows.reshape(len(rows), -1)
    return curve(np.arange(len(rows)), flat, places).reshape(len(places), *rows.shape[1:])


def lie_of(points):
    """Which way a grid of points faces: rows from the sole up, columns round from the heel by the outside."""
    along = np.roll(points, -1, axis=1) - np.roll(points, 1, axis=1)
    up = np.gradient(points, axis=0)
    n = np.cross(along, up)
    return n / np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-9)


def spring(y):
    """How far the sole curves up off the floor, at the toe and a little at the heel."""
    return 0.0145 * np.clip((-0.150 - y) / 0.098, 0.0, 1.2) ** 1.7 + 0.006 * np.clip((y - 0.040) / 0.040, 0.0, 1.2) ** 1.8


def build(size):
    """The left shoe as a grid of points, and what each row and column is."""
    foot = CURVES[:, 0]
    knots = np.concatenate(([0.0], np.cumsum(np.linalg.norm(np.diff(np.concatenate((foot, foot[:1])), axis=0), axis=1))))
    whole = knots[-1]
    dense = curve(knots[:-1], foot, np.linspace(0, whole, 2001)[:-1], closed=whole)
    run = np.concatenate(([0.0], np.cumsum(np.linalg.norm(np.diff(np.concatenate((dense, dense[:1])), axis=0), axis=1))))
    turn = np.interp(np.arange(size["round"]) / size["round"] * run[-1], run, np.linspace(0, whole, 2001))
    guides = np.stack([curve(knots[:-1], CURVES[:, k], turn, closed=whole) for k in range(CURVES.shape[1])])  # by height, then round
    edge = guides[0]
    along = np.roll(edge, -1, axis=0) - np.roll(edge, 1, axis=0)
    out = np.stack((-along[:, 1], along[:, 0], np.zeros(len(along))), axis=1)
    out /= np.linalg.norm(out, axis=1, keepdims=True)
    if (out[0] @ np.array((0.0, 1.0, 0.0))) < 0:
        out = -out
    low = spring(edge[:, 1])

    def side(at):
        stand, rise = across(np.array(SIDE)[:, None, :], np.array([at]))[0, 0]
        return edge * (1.0, 1.0, 0.0) + out * stand + np.stack((np.zeros(len(edge)), np.zeros(len(edge)), low + (edge[:, 2] - low) * rise), axis=1)

    wall = np.stack([side(at) for at in np.linspace(0, len(SIDE) - 1, size["side"])])
    spine = np.stack((np.full(len(edge), -0.001), np.clip(wall[0][:, 1], -0.205, 0.045), np.zeros(len(edge))), axis=1)
    spine[:, 2] = spring(spine[:, 1])
    inner = np.linspace(0, 1, size["under"] + 1)[:-1]
    under = np.stack([spine * (1 - s) + wall[0] * s for s in inner])
    under[:, :, 2] = spring(under[:, :, 1])
    upper = across(guides, np.linspace(0, len(guides) - 1, size["upper"]))
    top = guides[-1]
    ring = np.roll(top, -1, axis=0) - np.roll(top, 1, axis=0)
    inward = -np.stack((-ring[:, 1], ring[:, 0], np.zeros(len(ring))), axis=1)
    inward /= np.linalg.norm(inward, axis=1, keepdims=True)
    if inward[0] @ np.array((0.0, 1.0, 0.0)) > 0:
        inward = -inward
    pad_at = np.linspace(0, len(PAD), size["pad"] + 1)[1:]
    pads = curve(np.arange(len(PAD) + 1), np.array(((0.0, 0.0), *PAD)), pad_at)
    collar = np.stack([top + inward * go + np.array((0.0, 0.0, rise)) for go, rise in pads])
    grid = np.concatenate((under, wall, upper, collar))
    kind = np.concatenate((np.full(len(under), 0), np.full(len(wall), 1), np.full(len(upper), 2), np.full(len(collar), 3)))
    rise = np.concatenate((np.zeros(len(under)), np.linspace(0, len(SIDE) - 1, len(wall)), np.linspace(0, len(guides) - 1, len(upper)), pad_at))
    return grid, kind, rise


# Where a lace crosses the tongue, as how far back it lies in metres, and how far it runs to each side.
LACES = tuple((-0.158 + 0.0152 * k, 0.0245 - 0.0007 * k) for k in range(6))


def detail(grid, kind, rise):
    """What the fine shoe has on it: how far each point stands off the plain shape, in metres, and its colours."""
    x, y, h = np.moveaxis(grid, 2, 0)
    kind, rise = np.broadcast_to(kind[:, None], x.shape), np.broadcast_to(rise[:, None], x.shape)
    upper, wall, under, pad = kind == 2, kind == 1, kind == 0, kind == 3
    lift, soft = np.zeros_like(x), 0.0012
    middle = -0.0015
    off = np.abs(x - middle)
    # the opening over the tongue, narrower towards the toe, and the band the laces go through beside it
    gap = 0.0125 + 0.0045 * smooth((y + 0.16) / 0.09)
    deep = upper * band(off, -1.0, gap, 0.002) * band(y, -0.166, 0.0, 0.004) * np.clip((rise - 2.6) / 0.3, 0, 1)
    stay = upper * band(off, -1.0, gap + 0.0125, soft) * band(y, -0.179, 0.0, soft) * np.clip((rise - 2.5) / 0.3, 0, 1) * (1 - deep)
    toe = upper * band(y + 0.9 * off**2 / 0.05, -1.0, -0.196, soft)
    mud = upper * band(rise + 0.35 * np.sin(np.clip((y + 0.2) / 0.13, 0, 1) * math.pi), -1.0, 0.85, 0.12) * band(y, -0.260, -0.050, 0.004)
    counter = upper * band(y - 0.55 * (h - 0.07), 0.028, 1.0, soft) * band(rise, -1.0, 4.7, 0.10)
    saddle = upper * band(y + 0.55 * (h - 0.05), -0.083, -0.018, soft) * (1 - stay) * (1 - deep) * band(rise, -1.0, 5.2, 0.10)
    tab = upper * band(off, -1.0, 0.0095, soft) * (y > 0.03) * band(rise, 0.6, 7.0, 0.1)
    rim = upper * band(rise, 5.35, 7.0, 0.15) * (y > -0.05)
    second = np.maximum.reduce([stay, toe, mud, counter, saddle])
    lift += 0.0011 * np.maximum(second, 0) + 0.0008 * tab - 0.0022 * deep + 0.0016 * rim
    line = upper * (1 - deep) * band(np.abs(y + 0.55 * (h - 0.05) + 0.083), -1.0, 0.0016, 0.0008) * (1 - stay) * band(rise, 0.2, 5.0, 0.1)
    lift -= 0.0006 * line
    # the laces: round cords that cross over, one after the other
    lace = np.zeros_like(x)
    for k, (back, wide) in enumerate(LACES):
        lean = (0.0035 if k % 2 else -0.0035) * np.clip((x - middle) / wide, -1, 1)
        far = np.abs(y - back - lean) / 0.0031
        cord = np.sqrt(np.clip(1 - far**2, 0, None)) * upper * (off < wide) * (rise > 2.6) * (y < 0)
        lift = np.maximum(lift, np.where(cord > 0, -0.0004 + 0.0040 * cord, -1))
        lace = np.maximum(lace, np.clip(cord * 3, 0, 1))
    # the bow, and its ends
    knot = upper * (rise > 4) * (y < -0.05) * np.sqrt(np.clip(1 - (off / 0.007) ** 2 - ((y + 0.0745) / 0.005) ** 2, 0, None))
    lift = np.maximum(lift, np.where(knot > 0, 0.0055 * knot, -1))
    lace = np.maximum(lace, np.clip(knot * 3, 0, 1))
    # the sole: a groove round it, ribs in the heel, a wedge of colour, and rubber underneath
    share = rise / (len(SIDE) - 1)
    groove = wall * band(share, 0.57, 0.63, 0.03)
    heel = wall * smooth((y - 0.0) / 0.02) * band(share, 0.25, 0.55, 0.04)
    ribs = heel * (0.5 + 0.5 * np.cos(np.arctan2(x, y + 0.02) * 60))
    lift += -0.0013 * groove - 0.0016 * ribs
    wedge = wall * band(share, 0.63, 0.90, 0.03) * smooth((y + 0.035) / 0.01)
    rubber = np.maximum(under * 1.0, wall * band(share, -1.0, 0.17, 0.02))
    zig = np.mod((y + np.abs(np.mod(x / 0.024, 1.0) - 0.5) * 0.024) / 0.0085, 1.0)
    tread = under * band(zig, 0.0, 0.38, 0.12)
    lift += -0.0015 * tread
    paint = {
        "second": np.clip(second, 0, 1), "deep": np.clip(np.maximum(0.55 * deep, 0.0), 0, 1), "lace": lace, "sole": np.maximum(wall * 1.0, 0) * (1 - rubber), "rubber": rubber,
        "accent": np.clip(np.maximum.reduce([tab, wedge]), 0, 1), "dark": np.clip(np.maximum.reduce([pad * smooth((rise - 1.2) / 0.8), 0.75 * groove, 0.5 * line, 0.4 * tread]), 0, 1),
    }
    return lift, paint


def leg_round(body, heights, count, stand):
    """The left leg's outline at some heights, `stand` off the skin."""
    group = body.vertex_groups["body"].index
    inside = {v.index for v in body.data.vertices if v.co.x > 0.05 and v.co.z < 0.45 and any(g.group == group for g in v.groups)}
    tree = BVHTree.FromPolygons([v.co.copy() for v in body.data.vertices], [tuple(p.vertices) for p in body.data.polygons if all(i in inside for i in p.vertices)])
    here = np.array([body.data.vertices[i].co[:] for i in inside])
    rows = []
    for z in heights:
        near = here[np.abs(here[:, 2] - z) < 0.032]  # the points stand in rows, some way apart
        middle = Vector((*((near[:, :2].min(axis=0) + near[:, :2].max(axis=0)) / 2), z))
        row = []
        for k in range(count):
            a = 2 * math.pi * k / count
            way = Vector((math.sin(a), math.cos(a), 0.0))  # from the heel round by the outside, like the shoe
            hit = tree.ray_cast(middle, way, 0.2)[0]
            assert hit is not None, f"no skin at {z}"
            row.append((hit + way * stand)[:])
        rows.append(row)
    rows = np.array(rows)
    if count > 60:  # the skin's own flat faces would show through a thin sock
        for _ in range(4):
            rows[:, :, :2] = (np.roll(rows, 1, axis=1) + 2 * rows + np.roll(rows, -1, axis=1))[:, :, :2] / 4
    return rows


def sock(body, fine):
    count, heights = SOCK["fine" if fine else "coarse"]
    rows = leg_round(body, heights, count, 0.0040)
    turn = 2 * math.pi * np.arange(count) / count
    paint = {}
    if fine:
        z = np.array(heights)[:, None]
        ribs = np.cos(turn * 44)[None, :]
        cuff = smooth((z - (SOCK_TOP - 0.030)) / 0.004)
        folds = 0.0016 * np.sin((z - 0.10) * 210 + 1.6 * np.sin(turn + 0.6)[None, :]) * band(z, 0.095, 0.150, 0.02)
        way = np.stack((np.sin(turn), np.cos(turn), np.zeros(count)), axis=1)
        rows = rows + (0.0006 * ribs * (0.4 + 0.6 * cuff) + 0.0009 * cuff + folds)[:, :, None] * way
        paint = {"accent": np.broadcast_to(np.maximum(band(z, SOCK_TOP - 0.0125, SOCK_TOP - 0.0065, 0.0015), band(z, SOCK_TOP - 0.0235, SOCK_TOP - 0.0175, 0.0015)), ribs.shape if len(z) == 1 else (len(z), count)), "rib": np.clip(-ribs, 0, 1) * np.ones_like(z)}
    top = rows[-1]
    middle = top.mean(axis=0)
    way = (top - middle) * (1.0, 1.0, 0.0)
    way /= np.linalg.norm(way, axis=1, keepdims=True)
    turned = np.stack((top - way * 0.0022 + (0, 0, 0.0008), top - way * 0.0058 - (0, 0, 0.010)))
    rows = np.concatenate((rows, turned))
    paint = {name: np.concatenate((values, np.zeros((2, count)))) for name, values in paint.items()}
    return rows, paint


def sheet(rows, columns, start):
    """The faces of a grid that closes on itself sideways, seen from outside a right shoe."""
    r, c = np.meshgrid(np.arange(rows - 1), np.arange(columns), indexing="ij")
    n = np.roll(np.arange(columns), -1)[c]
    return (np.stack((r * columns + c, r * columns + n, (r + 1) * columns + n, (r + 1) * columns + c), axis=2).reshape(-1, 4) + start).tolist()


FIELDS = ("second", "deep", "lace", "sole", "rubber", "accent", "dark", "rib")


def gather(body, fine):
    """Both shoes and both socks as one mesh's worth of points, faces, colours and skinning."""
    grid, kind, rise = build(FINE if fine else COARSE)
    paint = {}
    if fine:
        lift, paint = detail(grid, kind, rise)
        grid = grid + lie_of(grid) * lift[:, :, None]
    shoe = grid + np.array((MIDDLE, 0.0, FLOOR))
    leg, ribs = sock(body, fine)
    points, faces, material, is_sock, colours, seams = [], [], [], [], {name: [] for name in FIELDS}, []
    rows_of = {"under": int((kind == 0).sum()), "wall": int((kind == 1).sum()), "upper": int((kind == 2).sum())}
    for side in (1, -1):
        for part, (rows, painted) in enumerate(((shoe, paint), (leg, ribs))):
            start = sum(len(p) for p in points)
            points.append(rows.reshape(-1, 3) * (side, 1, 1))
            made = sheet(rows.shape[0], rows.shape[1], start)
            faces += [f[::-1] if side > 0 else f for f in made]
            material += [part] * len(made)
            is_sock.append(np.full(rows.shape[0] * rows.shape[1], float(part)))
            for name in FIELDS:
                colours[name].append(np.broadcast_to(painted.get(name, 0.0), rows.shape[:2]).ravel())
            count = rows.shape[1]
            cuts = [rows_of["under"], rows_of["under"] + rows_of["wall"] - 1] if part == 0 else []  # round the flat of the sole, and where the upper goes into it
            seams += [(start + r * count + c, start + r * count + (c + 1) % count) for r in cuts for c in range(count)]
            first = cuts[0] if cuts else 0  # and up the back
            seams += [(start + r * count, start + (r + 1) * count) for r in range(first, rows.shape[0] - 1)]
    return np.concatenate(points), faces, material, np.concatenate(is_sock), {name: np.concatenate(v) for name, v in colours.items()}, seams


def shoe_paint(kits):
    paint = Paint("Shoe", roughness=0.55)
    c = {name: paint.colour(name, kits[name]) for name in ("shoe", "shoe_2", "sole", "rubber", "lace", "trim")}
    colour = paint.mix(c["shoe"], c["shoe_2"], paint.field("second"))
    colour = paint.mix(colour, c["shoe_2"], paint.field("deep"))
    colour = paint.mix(colour, c["sole"], paint.field("sole"))
    colour = paint.mix(colour, c["trim"], paint.field("accent"))
    colour = paint.mix(colour, (0.02, 0.02, 0.02, 1.0), paint.math("MULTIPLY", paint.field("dark"), 0.85))
    colour = paint.mix(colour, c["rubber"], paint.field("rubber"))
    colour = paint.mix(colour, c["lace"], paint.field("lace"))
    return paint.finish(colour)


def sock_paint(kits):
    paint = Paint("Sock", roughness=0.95)
    c = {name: paint.colour(name, kits[name]) for name in ("sock", "trim")}
    colour = paint.mix(c["sock"], (0.60, 0.59, 0.57, 1.0), paint.math("MULTIPLY", paint.field("rib"), 0.45))
    colour = paint.mix(colour, c["trim"], paint.field("accent"))
    return paint.finish(colour)


def skin_weights(points, is_sock):
    """What each point hangs on, out of the shin, the foot and the toes."""
    y, z = points[:, 1], points[:, 2]
    toes = smooth((-0.128 - y) / 0.050) * (1 - is_sock) * smooth((0.105 - z) / 0.04)
    shin = np.where(is_sock > 0.5, smooth((z - 0.060) / 0.070), 0.42 * smooth((z - 0.066) / 0.055))
    return {"calf": shin, "ball": toes * (1 - shin), "foot": (1 - toes) * (1 - shin)}


def make_shoes(body, rig, kits):
    """The pair as the game draws it, "Shoes", and the fine pair its pictures are baked from, "Shoes_fine"."""
    old = bpy.data.objects.get("Shoes")
    if old:
        bpy.data.objects.remove(old)
    materials = [shoe_paint(kits), sock_paint(kits)]
    made = []
    for name, fine in (("Shoes", False), ("Shoes_fine", True)):
        points, faces, material, is_sock, colours, seams = gather(body, fine)
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(points.tolist(), [], faces)
        for m in materials:
            mesh.materials.append(m)
        mesh.polygons.foreach_set("material_index", material)
        mesh.shade_smooth()
        ob = bpy.data.objects.new(name, mesh)
        body.users_collection[0].objects.link(ob)
        set_field(mesh, "sock", is_sock.astype(np.float32))
        for field, values in colours.items():
            set_field(mesh, field, values.astype(np.float32))
        weights = skin_weights(points, is_sock)
        for bone, values in weights.items():
            for side, mine in (("l", points[:, 0] > 0), ("r", points[:, 0] <= 0)):
                group = ob.vertex_groups.new(name=f"{bone}_{side}")
                for i in np.flatnonzero(mine & (values > 0.004)):
                    group.add([int(i)], float(values[i]), "REPLACE")
        if not fine:
            unwrap(ob, seams)
        else:
            mesh.uv_layers.new(name="UVMap")
        ob.parent = rig
        ob.modifiers.new("Armature", "ARMATURE").object = rig
        say(name, sum(len(p.vertices) - 2 for p in mesh.polygons), "triangles, sole at", round(float(points[:, 2].min()), 4), "highest", round(float(points[:, 2].max()), 3))
        made.append(ob)
    return made


def unwrap(ob, seams):
    """Laid flat the way a shoe is cut: the sole, the strip round it, and the upper opened at the heel."""
    ob.data.uv_layers.new(name="UVMap")
    cut = {tuple(sorted(e)) for e in seams}
    for edge in ob.data.edges:
        edge.use_seam = tuple(sorted(edge.vertices)) in cut
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.unwrap(method="MINIMUM_STRETCH", iterations=40, no_flip=True, margin=0.001)
    bpy.ops.object.mode_set(mode="OBJECT")
