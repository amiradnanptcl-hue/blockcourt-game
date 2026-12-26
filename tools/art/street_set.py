# What stands round the street court: the fronts and their shops, the avenue, the railway, the
# brownstones, the painted wall, the cage, cars, trees and everything on the pavement. It is laid out by
# src/render/streetPlan.ts, built from the parts in street_parts.py, and dressed in the pictures of
# street_sheet.py.
#
#   node tools/art/blender.mjs street_set.py              all of it, in a few minutes
#   node tools/art/blender.mjs street_set.py -- --quick   the same with rough light, to see what a change does
#   node tools/art/blender.mjs street_set.py -- --shapes  only the shapes, without working out the light
#
# The light is worked out here once, in two parts that are kept apart, because the game colours them
# itself: how much of the low sun gets to each place, with what the ground and the walls throw on, and
# how much of the sky. tools/art/street_light.py then turns what this leaves in assets-src/blender/work
# into two pictures: street_light.webp for all that stands there, and street_shade.webp for the ground.
import json
import math
import os
import re
import subprocess
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # Blender does not add a script's folder itself
import street_parts as parts
from beach_parts import EAST, ONE, P, SOUTH, UP, WEST, tone
from common import PUBLIC, ROOT, WORK, look_at, reset_scene, say, script_args, use_gpu_cycles
from court_mesh import to_blender, triangles_of, write_glb
from street_parts import CUT, GALVANISED, IRON, STONE, TAR, Block

OUT = os.path.join(PUBLIC, "models")
QUICK = "--quick" in script_args()
LIGHT_SIZE, SHADE_SIZE = (640, (512, 640)) if QUICK else (1280, (1024, 1280))
FEWER = 4 if QUICK else 1  # rays: so many times fewer
LOT, PAVEMENT, ROAD, KERB = range(4)  # what a piece of ground is
LOOSE = {}  # faces that hang: how freely each of their corners moves in the wind, by the face's id


def places():
    """What src/render/streetPlan.ts says, read by Node itself, and where the level's sun stands."""
    where = os.path.join(ROOT, "src", "render", "streetPlan.ts").replace(os.sep, "/")
    code = f"const m = await import('file:///{where}'); console.log(JSON.stringify(m))"
    out = subprocess.run(["node", "--input-type=module", "-e", code], capture_output=True, text=True, check=True)
    m = json.loads(out.stdout)
    text = open(os.path.join(ROOT, "src", "levels", "streetMatch.ts"), encoding="utf-8").read()
    m["SUN"] = [float(v) for v in re.search(r"sunFrom: \[([^\]]+)\]", text).group(1).split(",")]
    return m


# ---- laying it out -----------------------------------------------------------------------------


def build(m):
    s = Block()
    s.bucket("wall", "lit", density=6.0)
    rng = np.random.default_rng(5)
    lamps = []  # small lights the game adds a glow to: x, y, z, size, colour
    c, a, side = m["CROSS"], m["AVENUE"], m["SIDE"]
    w = parts.WIDE

    # behind the north basket, facing it: the corner shops and the rows that run away from them. Kind,
    # rows of windows, shop, where the fire escape is, awning, and what else
    west = (
        (5, 3, 0, 0.72, None, "tank"), (2, 4, 4, None, None, "blade2"), (7, 5, 7, 0.3, 1, "stairs"), (0, 4, 3, 0.7, None, "tank"),
        (6, 5, 2, None, None, ""), (1, 4, 6, 0.3, None, "chimney"), (4, 4, 5, None, None, ""), (3, 5, 1, 0.7, None, ""), (0, 4, 0, None, None, ""),
    )
    east = (
        (1, 2, 1, None, 0, "board"), (0, 4, 5, 0.3, None, "blade0"), (6, 5, 2, None, None, "blade1"), (3, 4, 7, 0.68, 1, "tank"),
        (5, 4, 3, None, None, ""), (2, 5, 0, None, None, "stairs"), (7, 4, 6, 0.3, None, ""), (4, 5, 4, None, None, ""), (1, 4, 2, 0.7, None, ""),
    )

    def dress(what, top):
        if what == "tank":
            return [(parts.tank(), (1.2, 0, 5.2)), (parts.aerial(), (-2.4, 0, 2.4))]
        if what == "stairs":
            return [(parts.stairhead(), (-1.4, 0, 3.0)), (parts.chimney(), (2.6, 0, 1.6))]
        if what == "chimney":
            return [(parts.chimney(), (-2.4, 0, 1.4)), (parts.aerial(), (1.6, 0, 2.0))]
        if what == "board":
            return [(parts.hoarding(7.0, 2.9, 0.9), (0, 0, 1.0))]
        if what.startswith("blade"):
            return [(parts.blade(int(what[5])), (3.2, 4.3, 0))]
        return []

    for sign, row in ((-1, west), (1, east)):
        for k, (kind, rows, shop, escape, awning, what) in enumerate(row):
            x = sign * (a["fronts"] + w * (k + 0.5))
            near = 11.0 if k < 2 else 5.0 if k < 5 else 2.5
            b, top = parts.building(kind, rows, shop, "", density=near, escape=escape, awning=awning, extra=dress(what, 0))
            s.lay(b, (x, 0, -c["fronts"]), 180)
            after = row[k + 1][1] if k + 1 < len(row) else 0
            if rows > after:  # the wall that shows over a lower neighbour
                pass

    # up the avenue: the corners' own sides, and then higher and higher
    z = -c["fronts"]
    k = 0
    while z > a["end"]:
        for sign in (-1, 1):
            first = west[0] if sign < 0 else east[0]
            if k == 0:
                kind, rows, shop = first[0], first[1], (7, 5)[sign > 0]
            else:
                kind = int(rng.integers(0, 8))
                rows = int(np.clip(rng.integers(3, 6) + k // 6 + (rng.random() < 0.25) * 2, 3, 9))
                shop = int(rng.integers(0, 8))
            near = 9.0 if k < 3 else 4.0 if k < 8 else 1.6
            escape = 0.5 if k in (1, 2, 4, 5) and rng.random() < 0.6 else None
            # The first of them is the corner shop's other side. Its wall to the south is that shop's front.
            sides = ("W" if sign < 0 else "E") if k == 0 else "EW" if k < 14 else ""
            b, top = parts.building(kind, rows, shop, sides, deep=9.0, density=near, escape=escape, awning=int(rng.integers(0, 3)) if rng.random() < 0.35 and k else None)
            if k in (2, 5, 9):
                b.lay(parts.tank(), (0.8 * sign, top, 5.0))
            s.lay(b, (sign * a["fronts"], 0, z - w / 2), 270 if sign < 0 else 90)
        z -= w
        k += 1
    # what stands at the end of it, in the haze
    for x, z, wide, deep, tall, kind, steps in (
        (2.5, -338, 30, 26, 74, 0, 2), (-27, -300, 22, 22, 46, 1, 1), (36, -312, 26, 22, 55, 2, 1), (-58, -370, 30, 28, 78, 2, 2), (70, -380, 30, 28, 70, 1, 2),
        (-88, -30, 24, 26, 40, 1, 1), (-96, 14, 30, 24, 52, 0, 2), (-82, 52, 22, 24, 36, 1, 1), (-124, -8, 34, 30, 66, 0, 2),
    ):
        s.lay(parts.tower(wide, deep, tall, kind, steps, crown=steps == 2), (x, 0, z))

    # across the south street, under the railway
    # Low in the middle, so that whoever looks this way sees the evening over the roofs.
    south = ((4, 4, 6), (0, 4, 1), (6, 5, 7), (1, 4, 4), (5, 3, 0), (2, 3, 3), (7, 2, 5), (0, 3, 2), (3, 2, 6), (6, 3, 4), (1, 3, 1), (5, 4, 7), (2, 5, 2), (7, 4, 0), (4, 4, 5))
    for k, (kind, rows, shop) in enumerate(south):
        x = (k - 7) * w
        near = 7.0 if abs(k - 7) < 3 else 3.0
        extra = [(parts.tank(), (0.6, 0, 5.0))] if k in (4, 8, 11) else [(parts.blade((k * 2) % 3), (3.2, 3.95, 0))] if k in (5, 9) else []
        if k in (5, 7, 10):
            extra.append((parts.stairhead(), (-1.6, 0, 3.4)))
        if k in (6, 9):
            extra += [(parts.chimney(), (2.3, 0, 1.8)), (parts.aerial(), (-1.8, 0, 2.2))]
        # the wall that shows over a lower neighbour
        lower = lambda j: 0 <= j < len(south) and south[j][1] < rows
        b, top = parts.building(kind, rows, shop, ("W" if lower(k - 1) else "") + ("E" if lower(k + 1) else ""), density=near, escape=0.5 if k in (4, 7, 10) else None, awning=(k % 3) if k in (6, 8) else None, extra=extra)
        s.lay(b, (x, 0, c["fronts"]), 0)
    s.lay(parts.railway(m, 32), (0, 0, 0))

    # the brownstones
    for k, (kind, door) in enumerate(((4, ONE), (5, tone("#b9d3ff")), (4, tone("#ffe1a8")), (6, tone("#a8ffd0")), (5, ONE))):
        b, top = parts.brownstone(kind, door_tint=door, sides="E" if k == 4 else "W" if k == 0 else "", flip=k % 2 == 1)
        if k in (1, 3):
            b.lay(parts.chimney(1.3), (1.9, top - 0.3, 2.0))
        s.lay(b, (side["fronts"], 0, (k - 2) * 6.5), 270)

    # the wall with the painting on it, with the rest of its building behind
    g, mural = m["WALL"], m["MURAL"]
    brick = tone("#a5513c", 1.45)
    for lo, hi in ((0.62, g["tall"]),):
        s.tile((g["x"], lo, -g["z"]), WEST, UP, 2 * g["z"], hi - lo, "brick", 3.15, brick, 4.0)
    s.quad([(g["x"] - 0.05, 0, -g["z"]), (g["x"] - 0.05, 0, g["z"]), (g["x"] - 0.05, 0.62, g["z"]), (g["x"] - 0.05, 0.62, -g["z"])], "stone", tone("#22306e", 1.4), density=5.0)
    s.quad([(g["x"] - 0.05, 0.62, -g["z"]), (g["x"] - 0.05, 0.62, g["z"]), (g["x"], 0.66, g["z"]), (g["x"], 0.66, -g["z"])], "plain", tone(STONE), density=2.0)
    half = mural["wide"] / 2
    s.face("wall", [(g["x"] - 0.03, mural["foot"], -half), (g["x"] - 0.03, mural["foot"], half), (g["x"] - 0.03, mural["foot"] + mural["tall"], half), (g["x"] - 0.03, mural["foot"] + mural["tall"], -half)], uv=[(0, 0), (1, 0), (1, 1), (0, 1)], density=7.0)
    s.slab((g["x"] - 0.12, g["tall"], -g["z"] - 0.12), (g["x"] + 0.5, g["tall"] + 0.32, g["z"] + 0.12), tone(STONE), "stone", 6.0, skip="D", density=3.0)
    for z, turn, kinds in ((-g["z"], 0, ((3, 4, 2), (1, 4, 0))), (g["z"], 180, ((7, 4, 7), (0, 4, 3)))):
        for k, (kind, rows, shop) in enumerate(kinds):
            b, top = parts.building(kind, rows, shop, "", density=3.0, deep=10.0)
            s.lay(b, (g["x"] + 0.02 + w * (k + 0.5), 0, z), turn)
    s.lay(parts.tank(), (18.5, g["tall"], 5.0))
    s.lay(parts.tank(1.35, 2.4, 2.7), (17.5, g["tall"], -8.5))

    # the cage: posts and rails that are seen only from inside, so that it is never between the camera and the play
    f, lot = m["FENCE"], m["LOT"]
    post, t = tone(GALVANISED), f["tall"]
    runs = (  # from its left end as it is seen from inside, which way it runs, how long, and which way is in
        ((-lot["x"], -lot["z"]), (1, 0), 2 * lot["x"], (0, 1)),
        ((lot["x"], lot["z"]), (-1, 0), 2 * lot["x"], (0, -1)),
        ((-lot["x"], lot["z"]), (0, -1), 2 * lot["z"], (1, 0)),
    )
    link = 0.48  # four links of the wire, a little larger than life so that a phone shows them
    s.bucket("wire", "fence", tile=link)
    for (x, z), (ux, uz), long, (nx, nz) in runs:
        n = round(long / f["every"])
        place = lambda d, y, out=0.0: (x + ux * d + nx * out, y, z + uz * d + nz * out)
        s.face("wire", [place(0, 0.03), place(long, 0.03), place(long, t), place(0, t)], (1, 1, 1), uv=[(0, 0), (long / link, 0), (long / link, t / link), (0, t / link)])
        for i in range(n + 1):
            d, r = long * i / n, 0.055 if i % n else 0.09
            s.quad([place(d - r, 0, 0.03), place(d + r, 0, 0.03), place(d + r, t + 0.08, 0.03), place(d - r, t + 0.08, 0.03)], "plain", post, density=6.0)
        for y in (0.06, 2.45, t):
            s.quad([place(0, y - 0.035, 0.025), place(long, y - 0.035, 0.025), place(long, y + 0.035, 0.025), place(0, y + 0.035, 0.025)], "plain", post, density=4.0)
    s.quad([(5.7, 1.35, -lot["z"] + 0.06), (7.38, 1.35, -lot["z"] + 0.06), (7.38, 1.95, -lot["z"] + 0.06), (5.7, 1.95, -lot["z"] + 0.06)], "rules", density=18.0)

    # inside it
    q = m["SEATS"]
    for b in q["blocks"]:
        s.lay(parts.seats(b["wide"], q["rows"], q["deep"], q["rise"]), (q["x"], 0, b["z"]), 90)
    for z in (-m["BENCHES"]["z"], m["BENCHES"]["z"]):
        s.lay(parts.bench(m["BENCHES"]["long"]), (m["BENCHES"]["x"], 0, z), 270)
    s.lay(parts.table(m["TABLE"]["long"]), (m["TABLE"]["x"], 0, m["TABLE"]["z"]), 270)

    # lamps, signals and the rest of what a pavement has on it
    for x, z, way in m["LAMPS"]:
        s.lay(parts.lamp_post(m["LAMP_TALL"]), (x, 0, z), -way)
        r = math.radians(way)
        lamps.append([x + 2.2 * math.sin(r), m["LAMP_TALL"] - 0.1, z - 2.2 * math.cos(r), 0.42, "#ffdb9a"])
    for g in m["SIGNALS"]:
        s.lay(parts.signal_post(g["reach"], g["up"], g["name"]), (g["x"], 0, g["z"]), 270 - g["way"])
    k = m["STACK"]
    s.lay(parts.steam_stack(k["tall"]), (k["x"], m["ROAD_Y"], k["z"]))
    for x, z in m["LIDS"]:
        s.post(x, z, 0.42, m["ROAD_Y"], m["ROAD_Y"] + 0.015, tone(IRON, 2.0), 12, "plain")
    for part, x, z, turn in (
        (parts.hydrant(), -9.2, -18.7, 180), (parts.hydrant(), 9.6, 18.7, 0), (parts.hydrant(), -14.2, 8.0, 90),
        (parts.mailbox(), -11.3, -28.2, 180), (parts.mailbox(), 11.2, 28.4, 0),
        (parts.news_boxes(), 9.9, -28.0, 180), (parts.news_boxes(), -9.3, 28.3, 0), (parts.bin_(), 8.5, -28.0, 180), (parts.bin_(), -7.9, -18.4, 180),
        (parts.bin_(), 7.4, 18.5, 0), (parts.bin_(), -14.1, -3.2, 90), (parts.cart(), 10.7, -18.2, 188), (parts.cart(), -9.0, 18.2, -6),
        (parts.crates(), -9.7, -29.3, 170), (parts.crates(), 0.9, 29.4, 10),
    ):
        s.lay(part, (x, 0, z), turn)

    # trees
    crowns = []
    for x, z, tall, kind in m["TREES"]:
        s.lay(parts.pit(), (x, 0, z))
        before = len(s.holes)
        s.lay(parts.tree(kind, tall, rng), (x, 0, z), float(rng.uniform(0, 360)))
        crowns.append((before, len(s.holes), (x, tall * 0.68, z), tall * 0.31))

    # cars at the kerb
    for x, z, way, kind, colour in m["PARKED"]:
        s.lay(parts.car(kind, tone(colour) if kind == 1 else ONE), (x, m["ROAD_Y"], z), -way)

    # over the street: washing, and shoes on a wire
    wires = []

    def line(p, q, sag, n=12):
        at = lambda t: tuple(p[i] + (q[i] - p[i]) * t - (4 * sag * t * (1 - t) if i == 1 else 0) for i in range(3))
        wires.extend([at(i / n), at((i + 1) / n)] for i in range(n))
        return at

    line((-8, 9.2, -43.0), (8, 9.5, -43.0), 0.5)
    for x0 in (-6.6, 0.4):
        s.sheer([(x0, 6.9, -43.0), (x0 + 6.2, 6.9, -43.0), (x0 + 6.2, 9.05, -43.0), (x0, 9.05, -43.0)], "washing")
        LOOSE[id(s.holes[-1])] = (1.0, 1.0, 0.0, 0.0)  # held along its top
    over_ = line((-13.9, 7.2, -18.6), (-8.0, 7.6, -30.3), 0.7)
    for t in (0.34, 0.55):
        x, y, z = over_(t)
        s.sheer([(x - 0.28, y - 0.80, z), (x + 0.28, y - 0.80, z), (x + 0.28, y + 0.02, z), (x - 0.28, y + 0.02, z)], "trainers")
        LOOSE[id(s.holes[-1])] = (0.6, 0.6, 0.0, 0.0)
    line((13.9, 7.2, -18.6), (8.0, 8.2, -30.3), 0.8)
    line((-13.9, 7.4, 18.6), (13.9, 7.4, 18.6), 0.9, 16)
    line((-14.9, 6.9, 18.0), (-28.9, 8.4, 9.8), 0.9)
    return s, lamps, wires, crowns


def ground_rects(m):
    """Every flat piece of ground, x0, x1, z0, z1, how high and what it is, and the kerbs between them."""
    lot, c, a, side, wall, low = m["LOT"], m["CROSS"], m["AVENUE"], m["SIDE"], m["WALL"], m["ROAD_Y"]
    X, end = c["x"], a["end"] - 6
    flat = [(-lot["x"], wall["x"], -lot["z"], lot["z"], 0.0, LOT)]
    for q in (-1, 1):
        z0, z1 = sorted((q * lot["z"], q * c["kerb"]))
        flat += [(side["kerb"], X, z0, z1, 0.0, PAVEMENT), (-X, side["far"], z0, z1, 0.0, PAVEMENT)]
        z0, z1 = sorted((q * c["kerb"], q * c["far"]))
        flat.append((-X, X, z0, z1, low, ROAD))
    flat += [
        (side["kerb"], -lot["x"], -lot["z"], lot["z"], 0.0, PAVEMENT),
        (side["fronts"], side["far"], -lot["z"], lot["z"], 0.0, PAVEMENT),
        (side["far"], side["kerb"], -c["kerb"], c["kerb"], low, ROAD),
        (-X, X, c["far"], c["fronts"], 0.0, PAVEMENT),
        (-X, -a["road"], -c["fronts"], -c["far"], 0.0, PAVEMENT),
        (a["road"], X, -c["fronts"], -c["far"], 0.0, PAVEMENT),
        (-a["fronts"], -a["road"], end, -c["fronts"], 0.0, PAVEMENT),
        (a["road"], a["fronts"], end, -c["fronts"], 0.0, PAVEMENT),
        (-a["road"], a["road"], end, -c["far"], low, ROAD),
    ]
    kerbs = [  # each from its left end as it is seen from the road
        ((side["kerb"], -c["kerb"]), (X, -c["kerb"]), "N"), ((-X, -c["kerb"]), (side["far"], -c["kerb"]), "N"),
        ((X, c["kerb"]), (side["kerb"], c["kerb"]), "S"), ((side["far"], c["kerb"]), (-X, c["kerb"]), "S"),
        ((-X, -c["far"]), (-a["road"], -c["far"]), "S"), ((a["road"], -c["far"]), (X, -c["far"]), "S"),
        ((X, c["far"]), (-X, c["far"]), "N"),
        ((side["kerb"], c["kerb"]), (side["kerb"], -c["kerb"]), "W"), ((side["far"], -c["kerb"]), (side["far"], c["kerb"]), "E"),
        ((-a["road"], end), (-a["road"], -c["far"]), "E"), ((a["road"], -c["far"]), (a["road"], end), "W"),
    ]
    return flat, kerbs


def squeeze(v, s):
    """Where a place is across the picture of light and shade, which is finer near the court. As in streetGround.ts."""
    fine, share, far = s["fine"], s["share"], s["far"]
    off = abs(v)
    near = min(off, fine) / fine * share / 2
    out = max(0.0, off - fine) / (far - fine) * (1 - share) / 2
    return min(1.0, max(0.0, 0.5 + math.copysign(near + out, v)))


def ground_mesh(m):
    """The ground as the game draws it, cut where the picture of its light changes scale: corners, faces and where each is on that picture."""
    flat, kerbs = ground_rects(m)
    xs, zs = [-m["SHADE"]["x"]["far"], -m["SHADE"]["x"]["fine"], m["SHADE"]["x"]["fine"], m["SHADE"]["x"]["far"]], [-m["SHADE"]["z"]["far"], -m["SHADE"]["z"]["fine"], m["SHADE"]["z"]["fine"], m["SHADE"]["z"]["far"]]
    at = lambda x, z: (squeeze(x, m["SHADE"]["x"]), 1 - squeeze(z, m["SHADE"]["z"]))
    points, index, uv, kind = [], [], [], []

    def quad(corners, what):
        k = len(points)
        points.extend(corners)
        uv.extend(at(x, z) for x, _, z in corners)
        kind.extend([what] * 4)
        index.append((k, k + 1, k + 2, k + 3))

    pieces = lambda a, b, cuts: [v for v in zip([a] + [c for c in cuts if a < c < b], [c for c in cuts if a < c < b] + [b])]
    for x0, x1, z0, z1, y, what in flat:
        for a, b in pieces(x0, x1, xs):
            for c, d in pieces(z0, z1, zs):
                quad([(a, y, d), (b, y, d), (b, y, c), (a, y, c)], what)
    low = m["ROAD_Y"]
    for (x0, z0), (x1, z1), way in kerbs:
        out = {"N": (0, 0, 0), "S": (0, 0, 0), "E": (0, 0, 0), "W": (0, 0, 0)}[way]
        quad([(x0, low, z0), (x1, low, z1), (x1, 0.0, z1), (x0, 0.0, z0)], KERB)
    return points, index, uv, kind


# ---- the light ---------------------------------------------------------------------------------


def linear(c):
    c = np.asarray(c, dtype=np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def pixels_of(path):
    image = bpy.data.images.load(path, check_existing=True)
    w, h = image.size
    buf = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(buf)
    return image, buf.reshape(h, w, 4)


def fresh(name):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes = material.node_tree.nodes
    nodes.clear()
    return material, nodes, material.node_tree.links


def aim(nodes, target):
    """The picture the next bake is written to."""
    node = nodes.new("ShaderNodeTexImage")
    node.image = target
    for other in nodes:
        other.select = False
    node.select = True
    nodes.active = node


def mesh_object(name, points, faces, uv, colour=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([to_blender(p) for p in points], [], faces)
    mesh.uv_layers.new(name="Light").data.foreach_set("uv", np.asarray(uv, dtype=np.float32).ravel())
    if colour is not None:
        mesh.color_attributes.new("own", "FLOAT_COLOR", "CORNER").data.foreach_set("color", np.asarray(colour, dtype=np.float32).ravel())
    mesh.update()
    ob = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def tinted(ob, target):
    """Every face in the one colour that its picture comes to: enough for what it throws on."""
    material, nodes, links = fresh(ob.name)
    out, diffuse, colour = nodes.new("ShaderNodeOutputMaterial"), nodes.new("ShaderNodeBsdfDiffuse"), nodes.new("ShaderNodeVertexColor")
    colour.layer_name = "own"
    links.new(colour.outputs["Color"], diffuse.inputs["Color"])
    links.new(diffuse.outputs[0], out.inputs["Surface"])
    if target:
        aim(nodes, target)
    ob.data.materials.append(material)


def solid_object(s, target):
    small = linear(pixels_of(os.path.join(WORK, "street_sheet.png"))[1][:, :, :3])
    h, w = small.shape[:2]
    points, faces, uv, own = [], [], [], []
    for name in ("set", "wall"):
        for f in s.buckets[name].faces:
            start = len(points)
            points += f.points
            faces.append(tuple(range(start, len(points))))
            uv += f.light_uv
            if name == "wall":
                mean = np.array([0.35, 0.25, 0.22])
            else:
                us, vs = [t[0] for t in f.uv], [t[1] for t in f.uv]
                x0, x1 = int(min(us) * w), max(int(min(us) * w) + 1, int(max(us) * w))
                y0, y1 = int(min(vs) * h), max(int(min(vs) * h) + 1, int(max(vs) * h))
                mean = small[y0:y1:5, x0:x1:5].mean(axis=(0, 1))
            own += [(*np.clip(np.asarray(f.tint[:3]) * mean, 0, 0.9), 1.0)] * len(f.points)
    ob = mesh_object("Set", points, faces, uv, own)
    tinted(ob, target)
    return ob


def holed_object(name, faces, path):
    """What has holes in it throws a shade with holes in it."""
    points, index, uv = [], [], []
    for f in faces:
        index.append(tuple(range(len(points), len(points) + len(f.points))))
        points += f.points
        uv += f.uv
    ob = mesh_object(name, points, index, uv)
    material, nodes, links = fresh(name)
    out, mix, clear, diffuse, node = (nodes.new(f"ShaderNode{n}") for n in ("OutputMaterial", "MixShader", "BsdfTransparent", "BsdfDiffuse", "TexImage"))
    node.image = pixels_of(path)[0]
    links.new(node.outputs["Color"], diffuse.inputs["Color"])
    links.new(node.outputs["Alpha"], mix.inputs[0])
    links.new(clear.outputs[0], mix.inputs[1])
    links.new(diffuse.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], out.inputs["Surface"])
    ob.data.materials.append(material)


def ground_object(m, target):
    points, faces, uv, kind = ground_mesh(m)
    colour = {LOT: (0.16, 0.18, 0.34), PAVEMENT: (0.42, 0.39, 0.35), ROAD: (0.12, 0.12, 0.13), KERB: (0.5, 0.48, 0.44)}
    ob = mesh_object("Ground", points, faces, uv, [(*colour[k], 1.0) for k in kind])
    tinted(ob, target)
    # and beyond all that, so that no light comes from under the houses
    far = mesh_object("Beyond", [(-600, -0.3, 600), (600, -0.3, 600), (600, -0.3, -600), (-600, -0.3, -600)], [(0, 1, 2, 3)], [(0, 0)] * 4, [(0.2, 0.19, 0.18, 1.0)] * 4)
    tinted(far, None)
    return ob


def bake(scene, ob, target, passes, name, samples):
    for other in scene.objects:
        other.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    scene.cycles.samples = samples // FEWER
    bpy.ops.object.bake(type="DIFFUSE", pass_filter=passes, uv_layer="Light", margin=3, use_clear=True)
    w, h = target.size
    buf = np.empty(w * h * 4, dtype=np.float32)
    target.pixels.foreach_get(buf)
    grey = buf.reshape(h, w, 4)[:, :, :3] @ np.array([0.3, 0.59, 0.11], dtype=np.float32)
    np.save(os.path.join(WORK, f"street_{name}.npy"), grey.astype(np.float32))
    say("baked", name, "brightest", round(float(grey.max()), 2))


def light(m, s, sun_way):
    scene = reset_scene()
    say("cycles on", use_gpu_cycles(scene))
    scene.cycles.max_bounces, scene.cycles.diffuse_bounces, scene.cycles.transparent_max_bounces = 3, 3, 16
    pictures = {}
    for name, size in (("light", (LIGHT_SIZE, LIGHT_SIZE)), ("shade", SHADE_SIZE)):
        pictures[name] = bpy.data.images.new(f"street {name}", *size, alpha=True, float_buffer=True)
        pictures[name].colorspace_settings.name = "Non-Color"
    built = solid_object(s, pictures["light"])
    patch = ground_object(m, pictures["shade"])
    holed_object("Holes", s.holes, os.path.join(WORK, "street_cut.png"))
    holed_object("Wire", s.buckets["wire"].faces, os.path.join(WORK, "street_wire.png"))
    world = bpy.data.worlds.new("Evening")
    world.use_nodes = True
    scene.world = world
    back = world.node_tree.nodes["Background"]
    # the sun, so strong that a white wall squarely facing it comes to one
    data = bpy.data.lights.new("Sun", "SUN")
    data.energy, data.angle = math.pi, math.radians(1.4)
    sun = bpy.data.objects.new("Sun", data)
    scene.collection.objects.link(sun)
    sun.location = to_blender([v * 60 for v in sun_way])
    look_at(sun, (0.0, 0.0, 0.0))
    back.inputs["Color"].default_value = (0, 0, 0, 1)
    bake(scene, built, pictures["light"], {"DIRECT", "INDIRECT"}, "light_sun", 96)
    bake(scene, patch, pictures["shade"], {"DIRECT", "INDIRECT"}, "shade_sun", 96)
    # the sky, the same all over, so that open ground comes to one
    data.energy = 0.0
    back.inputs["Color"].default_value = (1, 1, 1, 1)
    bake(scene, built, pictures["light"], {"DIRECT", "INDIRECT"}, "light_sky", 128)
    bake(scene, patch, pictures["shade"], {"DIRECT", "INDIRECT"}, "shade_sky", 128)


def light_on_holes(m, s, sun_way, crowns):
    """How much of the sun and of the sky gets to each thing with holes in it: worked out by looking, one number of each to a corner."""
    points, faces = [], []
    for f in s.buckets["set"].faces + s.buckets["wall"].faces:
        faces.append(tuple(range(len(points), len(points) + len(f.points))))
        points += [Vector(p) for p in f.points]
    tree = BVHTree.FromPolygons(points, faces)
    sun = Vector(sun_way).normalized()
    ways = []
    for i in range(24):  # evenly over the half of the sky that is up
        y = (i + 0.5) / 24
        a, r = i * 2.39996, math.sqrt(1 - y * y)
        ways.append(Vector((r * math.cos(a), y, r * math.sin(a))))
    out = []
    crown_of = {i: c for c in crowns for i in range(c[0], c[1])}
    for i, f in enumerate(s.holes):
        middle = Vector(np.mean(f.points, axis=0))
        lit, open_ = 0.0, 0.0
        for corner in [middle] + [middle.lerp(Vector(p), 0.8) for p in f.points]:
            if tree.ray_cast(corner + sun * 0.12, sun, 400)[0] is None:
                lit += 1 / (len(f.points) + 1)
        for way in ways:
            if tree.ray_cast(middle + way * 0.12, way, 200)[0] is None:
                open_ += 1 / len(ways)
        if i in crown_of:
            _, _, at, reach = crown_of[i]
            towards = (middle - Vector(at)).dot(sun) / reach
            lit *= 0.22 + 0.78 * min(1.0, max(0.0, 0.5 + 0.75 * towards))
            open_ *= 0.55 + 0.45 * min(1.0, max(0.0, 0.5 + (middle.y - at[1]) / reach))
        else:
            lit *= 0.8
        out.append((lit, open_))
    return out


# ---- writing it --------------------------------------------------------------------------------


def normals_of(faces):
    out = []
    for f in faces:
        p = [np.array(q) for q in f.points]
        n = np.cross(p[1] - p[0], p[-1] - p[0])
        if np.linalg.norm(n) < 1e-9:
            n = np.cross(p[2] - p[1], p[0] - p[1])
        n = n / (np.linalg.norm(n) or 1.0)
        out += [n] * len(f.points)
    return np.array(out, dtype=np.float32)


def as_mesh(name, faces, light_uv=None, normals=False, small=True):
    # the fourth number is how much light a solid face gives off itself, and how much one with holes in it moves in the wind
    tint = [(*f.tint[:3], LOOSE[id(f)][k] if id(f) in LOOSE else f.tint[3] if len(f.tint) > 3 else 0.0) for f in faces for k in range(len(f.points))]
    mesh = {
        "name": name,
        "small": small,
        "position": np.array([p for f in faces for p in f.points], dtype=np.float32),
        "uv": np.array([t for f in faces for t in f.uv], dtype=np.float32),
        "colour": np.array(tint, dtype=np.float32),
        "index": triangles_of(faces),
    }
    if light_uv is not None:
        mesh["light_uv"] = np.array(light_uv, dtype=np.float32)
    if normals:
        mesh["normal"] = normals_of(faces)
    return mesh


def main():
    args = script_args()
    m = places()
    with open(os.path.join(WORK, "street_places.json"), encoding="utf-8") as f:
        where = json.load(f)
    P.update({k: tuple(v) for k, v in where["sheet"].items()})
    CUT.update({k: tuple(v) for k, v in where["cut"].items()})
    s, lamps, wires, crowns = build(m)
    sun_way = np.array(m["SUN"]) / np.linalg.norm(m["SUN"])

    only = Block()
    only.buckets = {k: s.buckets[k] for k in ("set", "wall")}
    k, used = only.pack_light(LIGHT_SIZE, pad=1 if QUICK else 2)
    say("faces", {n: len(b.faces) for n, b in s.buckets.items()}, "triangles", {n: b.triangles for n, b in s.buckets.items()}, "light at", round(8 * k, 1), "dots a metre near by,", f"{used:.0%} of the picture used")
    np.save(os.path.join(WORK, "street_patches.npy"), np.array([[f.light_uv[0][0], f.light_uv[0][1], f.light_uv[2][0], f.light_uv[2][1]] for b in only.buckets.values() for f in b.faces], dtype=np.float32))

    # the railway is a mesh of its own, because it is not always drawn
    r = m["RAILWAY"]
    over = [f for f in s.faces if min(p[2] for p in f.points) > r["z0"] - 0.5 and max(p[2] for p in f.points) < r["z1"] + 0.5 and max(p[1] for p in f.points) > 0.5 and f.tint[:3] != ONE and in_railway(f, m)]
    ids = {id(f) for f in over}
    rest = [f for f in s.faces if id(f) not in ids]
    held = light_on_holes(m, s, sun_way, crowns)
    iron = [i for i, f in enumerate(s.holes) if r["z0"] - 0.5 < f.points[0][2] < r["z1"] + 0.5]
    others = [i for i in range(len(s.holes)) if i not in set(iron)]
    corners = lambda faces: [t for f in faces for t in f.light_uv]
    each = lambda which: [held[i] for i in which for _ in s.holes[i].points]
    wire = s.buckets["wire"].faces
    points, faces, uv, kind = ground_mesh(m)

    def flat(name, which):
        """The lot by itself, because its paint is a good deal of work for the graphics chip, and the rest of the ground."""
        mine = [f for f in faces if which(kind[f[0]])]
        at = [points[v] for f in mine for v in f]
        return {"name": name, "small": True, "position": np.array(at, dtype=np.float32), "uv": np.zeros((len(at), 2), dtype=np.float32), "index": np.array([4 * i + v for i in range(len(mine)) for v in (0, 1, 2, 0, 2, 3)], dtype=np.uint32)}

    # a few places on the picture of light, for the tests to hold the game's own sums to
    shade = [[round(v, 5) for v in (points[i][0], points[i][2], *uv[i])] for i in range(0, len(points), max(1, len(points) // 24))]
    meshes = [
        as_mesh("set", rest, corners(rest)),
        as_mesh("railway", over, corners(over)),
        as_mesh("wall", s.buckets["wall"].faces, corners(s.buckets["wall"].faces)),
        as_mesh("cut", [s.holes[i] for i in others], each(others)),
        as_mesh("track", [s.holes[i] for i in iron], each(iron)),
        as_mesh("wire", wire, small=False),
        flat("lot", lambda k_: k_ == LOT),
        flat("ground", lambda k_: k_ != LOT),
        *(as_mesh(spec["name"], parts.car(k_).faces, normals=True) for k_, spec in enumerate(parts.CARS)),
        as_mesh("carriage", parts.carriage().faces, normals=True),
    ]
    extras = {"lamps": [[round(v, 2) if not isinstance(v, str) else v for v in one] for one in lamps], "wires": [[[round(float(v), 2) for v in p] for p in pair] for pair in wires], "sun": [round(float(v), 4) for v in sun_way], "shade": shade}
    size = write_glb(os.path.join(OUT, "street_set.glb"), meshes, extras)
    say("street_set.glb:", size // 1024, "KB", {one["name"]: len(one["index"]) // 3 for one in meshes})
    if "--shapes" not in args:
        light(m, s, sun_way)


def in_railway(f, m):
    """Whether a solid face belongs to the railway: its legs stand on the kerbs, and nothing else but it is over the road there."""
    r = m["RAILWAY"]
    top, low = max(p[1] for p in f.points), min(p[1] for p in f.points)
    zs = [p[2] for p in f.points]
    if low > r["under"] - 1.6:
        return True
    at_leg = min(abs(z - (r["z0"] + 0.25)) for z in zs) < 0.6 or min(abs(z - (r["z1"] - 0.25)) for z in zs) < 0.6
    return at_leg and top > 0.4


main()
