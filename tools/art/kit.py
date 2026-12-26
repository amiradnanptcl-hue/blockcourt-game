# Step 2b of the art pipeline: the kit. A basketball vest and shorts are modelled from the
# body's own bodysuit layer (part of the CC0 MakeHuman mesh): trimmed to shape with clean
# edges, loosened, and hung by the cloth solver so they crease (cloth.py). Each garment is kept
# twice: a coarse one for the game and a fine one to bake its creases and paint from. The shoes
# are modelled in shoes.py. It runs in three steps, because the cloth is slow and the two
# garments can hang at the same time:
#
#   python tools/art/kit_letters.py
#   node tools/art/blender.mjs kit.py                    cuts the garments out
#   node tools/art/blender.mjs kit.py -- --drape Vest    and at the same time -- --drape Shorts
#   node tools/art/blender.mjs kit.py -- --dress [--render]
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # Blender does not add a script's folder itself
from cloth import drape, finer, iron, land_on, places, put, solid, stand_off
from common import WORK, Paint, say, script_args, set_field, studio, turnaround, use_gpu_cycles
from shoes import FLOOR, SOCK_TOP, make_shoes

# Measurements in metres, for the 1.96 m athlete. x is his left, -y his front, z up.
SHORTS_TOP, SHORTS_HEM = 1.152, 0.655
WAISTBAND = 0.04  # how deep the band at the top of the shorts is
# Tucked in, with cloth to spare: the vest hangs straight down from the chest to here, over the belt, and folds back under itself
FALLS = SHORTS_TOP - 0.015
FOLD = 0.015  # how far below that the bottom of the fold is
HEM_LINE = SHORTS_TOP + 0.03  # an open edge of the vest below this is its hem, and one above it an opening
NECK_CENTRE, NECK_RADII = Vector((0.0, -0.09, 1.71)), Vector((0.10, 0.14, 0.135))  # low in front, high behind
ARMHOLE_CENTRE, ARMHOLE_RADII = (0.36, 1.53), (0.20, 0.35)  # an ellipse seen from the front
CHEST = 1.40  # the vest hangs from here
BUST = 1.455  # where the chest stands out the furthest in front
BACK_NECK = 1.672
TRUNK_Y = -0.03  # the trunk's centre line, front to back


# The two kits. Colours are named so the texture stage can repaint the same mesh for the away side.
# The shoes are painted in greys: the game gives each player a pair of their own colour (src/render/people.ts).
KITS = {
    "home": {"kit": "#f2efe8", "trim": "#f8640f", "ink": "#16324f", "shoe": "#e4e4e4", "shoe_2": "#a8a8a8", "sole": "#ece8df", "rubber": "#15171a", "lace": "#ffffff", "sock": "#f1eee8"},
    "away": {"kit": "#16324f", "trim": "#49c5c9", "ink": "#f2efe8", "shoe": "#e4e4e4", "shoe_2": "#a8a8a8", "sole": "#ece8df", "rubber": "#15171a", "lace": "#ffffff", "sock": "#f1eee8"},
}
MARK_REACH = 0.0072  # metres from a line of the kit to full black or white in the picture the game draws it from: REACH dots of it (pictures.py)
# No name or number is painted here: the game draws them over the vest (src/render/shirt.ts). These say
# where a number goes: how tall a digit's cell stands on the finished athlete and how high its middle is, in metres.
NUMBER_FRONT = {"centre": 1.408, "tall": 0.155}
NUMBER_BACK = {"centre": 1.435, "tall": 0.27}


def linear(hex_colour):
    """A web colour as the linear values Blender's nodes expect."""
    def channel(c):
        c = int(c, 16) / 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    h = hex_colour.lstrip("#")
    return (channel(h[0:2]), channel(h[2:4]), channel(h[4:6]))


def smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3.0 - 2.0 * t)


def trim(bm, keep):
    """Cuts the mesh back to where keep(point) > 0, splitting faces along the line so the edge is clean."""
    value = {}
    for v in bm.verts:
        f = keep(v.co)
        value[v] = f if abs(f) > 1e-7 else 1e-7
    made = []
    for edge in list(bm.edges):
        a, b = edge.verts
        if value[a] * value[b] >= 0:
            continue
        lo, hi = 0.0, 1.0
        for _ in range(10):  # the line may curve: close in on it
            mid = (lo + hi) / 2
            if (keep(a.co.lerp(b.co, mid)) > 0) == (value[a] > 0):
                lo = mid
            else:
                hi = mid
        t = (lo + hi) / 2
        where = a.co.lerp(b.co, t)
        _, vert = bmesh.utils.edge_split(edge, a, t)
        vert.co = where
        value[vert] = 0.0
        made.append(vert)
    if made:
        bmesh.ops.connect_verts(bm, verts=made)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if keep(f.calc_center_median()) < 0], context="FACES")


def islands(bm):
    seen, found = set(), []
    for start in bm.verts:
        if start in seen:
            continue
        seen.add(start)
        stack, part = [start], []
        while stack:
            v = stack.pop()
            part.append(v)
            for e in v.link_edges:
                o = e.other_vert(v)
                if o not in seen:
                    seen.add(o)
                    stack.append(o)
        found.append(part)
    return sorted(found, key=len, reverse=True)


def keep_largest(bm):
    for part in islands(bm)[1:]:
        bmesh.ops.delete(bm, geom=part, context="VERTS")


def relax(bm, verts, times, factor=0.5):
    """Evens out the surface. Open edges are left where they are, so the cut lines stay true."""
    inner = [v for v in verts if not v.is_boundary]
    for _ in range(times):
        bmesh.ops.smooth_vert(bm, verts=inner, factor=factor, use_axis_x=True, use_axis_y=True, use_axis_z=True)


def suit(body, name):
    """A copy of the body's bodysuit layer as an object of its own, with its skinning."""
    ob = body.copy()
    ob.data = body.data.copy()
    ob.name = ob.data.name = name
    body.users_collection[0].objects.link(ob)
    for modifier in list(ob.modifiers):
        if modifier.type != "ARMATURE":
            ob.modifiers.remove(modifier)
    ob.data.materials.clear()
    group = ob.vertex_groups["helper-tights"].index
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    layer = bm.verts.layers.deform.verify()
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if group not in v[layer]], context="VERTS")
    return ob, bm


def boundary_distance(bm, wanted):
    """For every vertex, how far it is from the nearest open edge that `wanted` accepts."""
    edges = [(e.verts[0].co.copy(), e.verts[1].co.copy()) for e in bm.edges if e.is_boundary and wanted(e)]
    out = {}
    for v in bm.verts:
        best = 1e9
        for a, b in edges:
            ab = b - a
            t = max(0.0, min(1.0, (v.co - a).dot(ab) / max(ab.length_squared, 1e-12)))
            best = min(best, (v.co - (a + ab * t)).length)
        out[v] = best
    return out


def lip(bm, wanted, depth=0.007):
    """Turns the open edges that `wanted` accepts back under, so the cloth has a thickness at its edge."""
    edges = [e for e in bm.edges if e.is_boundary and wanted(e)]
    if not edges:
        return
    bm.normal_update()
    mark = bm.verts.layers.float.get("lip") or bm.verts.layers.float.new("lip")
    made = bmesh.ops.extrude_edge_only(bm, edges=edges)["geom"]
    for v in (g for g in made if isinstance(g, bmesh.types.BMVert)):
        v[mark] = 1.0
        inner = [e.other_vert(v) for e in v.link_edges if not e.other_vert(v) in made]
        source = inner[0] if inner else v
        inward = Vector((0.0, 0.0, 0.0))
        for e in source.link_edges:
            o = e.other_vert(source)
            if o not in made and not o.is_boundary:
                inward += o.co - source.co
        inward = inward.normalized() * 0.004 if inward.length > 1e-9 else inward
        v.co = source.co - source.normal * depth + inward


def face_out(bm):
    """Turns every face of a garment to the outside. Blender makes them all agree, and guesses which side that is: it guesses
    wrong as soon as an edge is folded under. So the cloth round the waist and the hips is asked."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    score = 0.0
    for f in bm.faces:
        c = f.calc_center_median()
        if HEM_LINE + 0.02 < c.z < 1.34 or 1.05 < c.z < SHORTS_TOP - WAISTBAND:
            score += f.normal.dot(Vector((c.x, c.y - TRUNK_Y, 0.0)).normalized()) * f.calc_area()
    assert abs(score) > 0.05, "no telling the outside of this garment"
    if score < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])


def finish(ob, bm, material):
    face_out(bm)
    bm.to_mesh(ob.data)
    bm.free()
    for polygon in ob.data.polygons:
        polygon.use_smooth = True
    ob.data.materials.clear()
    ob.data.materials.append(material)
    return ob


def kit_colours(paint, names):
    return {name: paint.colour(name, linear(KITS["home"][name])) for name in names}


def most(paint, *values):
    out = values[0]
    for value in values[1:]:
        out = paint.math("MAXIMUM", out, value)
    return out


def inside(paint, value, limit):
    """How far, in metres, a point is inside the line where `value` is `limit`."""
    return paint.math("SUBTRACT", limit, value)


def note_marks(paint, trim, mark):
    """Where the game puts the team's colours: how far each point lies inside the trim, and inside the trim and its piping
    together. As a colour it is half way up on the line itself, so that a line can be drawn sharp and true from any distance."""
    join, glow = paint.nodes.new("ShaderNodeCombineColor"), paint.nodes.new("ShaderNodeEmission")
    glow.name = "Marks"
    for socket, metres in zip(join.inputs, (trim, mark, None)):
        paint._in(socket, 0.0 if metres is None else paint.math("ADD", paint.math("MULTIPLY", metres, 0.5 / MARK_REACH), 0.5, clamp=True))
    paint.links.new(join.outputs[0], glow.inputs["Color"])


def vest_material():
    paint = Paint("Vest", roughness=0.88)
    c = kit_colours(paint, ("kit", "trim", "ink"))
    edge, side, hem = paint.field("edge"), paint.field("side"), paint.field("hem")
    # the side panel widens on its way down
    panel = paint.math("SUBTRACT", side, paint.math("MULTIPLY", paint.math("SUBTRACT", 0.36, hem), 0.06))
    colour = paint.mix(c["kit"], c["trim"], paint.between(panel, -1.0, 0.026))
    colour = paint.mix(colour, c["ink"], paint.between(panel, 0.026, 0.0315))
    trim = paint.between(edge, -1.0, 0.0155)
    colour = paint.mix(colour, c["ink"], paint.between(edge, 0.0155, 0.0205))
    colour = paint.mix(colour, c["trim"], trim)
    note_marks(paint, most(paint, inside(paint, panel, 0.026), inside(paint, edge, 0.0155)), most(paint, inside(paint, panel, 0.0315), inside(paint, edge, 0.0205)))
    # the bound edges stand proud of the cloth, and the seams beside the panels sink into it
    seam = paint.between(panel, 0.0285, 0.0295, 0.0012)
    height = paint.math("SUBTRACT", paint.between(edge, -1.0, 0.015, 0.0015), paint.math("MULTIPLY", seam, 0.7))
    paint.bump(height, 0.0016)
    return paint.finish(colour)


def shorts_material():
    paint = Paint("Shorts", roughness=0.88)
    c = kit_colours(paint, ("kit", "trim", "ink"))
    side, hem, band = paint.field("side"), paint.field("hem"), paint.field("band")
    panel = paint.math("SUBTRACT", side, paint.math("MULTIPLY", band, 0.05))
    colour = paint.mix(c["kit"], c["trim"], paint.between(panel, -1.0, 0.032))
    colour = paint.mix(colour, c["ink"], paint.between(panel, 0.032, 0.0385))
    colour = paint.mix(colour, c["trim"], paint.between(hem, -1.0, 0.02))
    colour = paint.mix(colour, c["ink"], paint.between(hem, 0.02, 0.026))
    belt = paint.between(band, -1.0, WAISTBAND)
    colour = paint.mix(colour, c["ink"], belt)
    colour = paint.mix(colour, c["trim"], paint.between(band, 0.013, 0.027))
    below = paint.math("MINIMUM", most(paint, inside(paint, panel, 0.032), inside(paint, hem, 0.02)), paint.math("SUBTRACT", band, WAISTBAND))
    stripe = inside(paint, paint.math("ABSOLUTE", paint.math("SUBTRACT", band, 0.020)), 0.007)
    note_marks(paint, most(paint, below, stripe), most(paint, inside(paint, panel, 0.0385), inside(paint, hem, 0.026), inside(paint, band, WAISTBAND)))
    seam = paint.between(panel, 0.0347, 0.0357, 0.0012)
    height = paint.math("SUBTRACT", paint.either(paint.between(hem, -1.0, 0.0205, 0.0015), belt), paint.math("MULTIPLY", seam, 0.7))
    paint.bump(height, 0.0018)
    return paint.finish(colour)


def ring_radius(bm, height, centre_y, bins=72):
    """How far the bodysuit stands from the trunk's centre line at one height, by direction."""
    table = [0.0] * bins
    for v in bm.verts:
        if abs(v.co.z - height) < 0.03 and abs(v.co.x) < 0.25:
            angle = math.atan2(v.co.y - centre_y, v.co.x)
            i = int((angle + math.pi) / (2 * math.pi) * bins) % bins
            table[i] = max(table[i], math.hypot(v.co.x, v.co.y - centre_y))
    for _ in range(3):  # fill empty directions from their neighbours, then even it out
        table = [max(table[i], (table[i - 1] + table[(i + 1) % bins]) / 2) if table[i] == 0 else table[i] for i in range(bins)]
    return [(table[i - 1] + 2 * table[i] + table[(i + 1) % bins]) / 4 for i in range(bins)]


def round_to(table, x, y):
    """The table's value in one direction from the trunk's centre line, between the two it lists nearest."""
    bins = len(table)
    at = (math.atan2(y - TRUNK_Y, x) + math.pi) / (2 * math.pi) * bins - 0.5
    low = math.floor(at)
    return table[low % bins] + (table[(low + 1) % bins] - table[low % bins]) * (at - low)


def make_shorts(body, rig):
    ob, bm = suit(body, "Shorts")
    crotch = min(v.co.z for v in bm.verts if abs(v.co.x) < 0.012 and 0.8 < v.co.z < 1.15)
    trim(bm, lambda p: min(SHORTS_TOP - p.z, p.z - SHORTS_HEM))
    keep_largest(bm)
    hip = rig.data.bones["thigh_l"].head_local.copy()
    knee = rig.data.bones["calf_l"].head_local.copy()
    centre_y = hip.y - 0.02
    drop = 0.085  # the shorts' crotch hangs this far below the body's
    side_field, hem_field = bm.verts.layers.float.new("side"), bm.verts.layers.float.new("hem")
    band_field = bm.verts.layers.float.new("band")
    for v in bm.verts:
        p = v.co
        side = 1.0 if p.x >= 0 else -1.0
        down = (SHORTS_TOP - p.z) / (SHORTS_TOP - SHORTS_HEM)
        # how far the cloth stands off the body: snug at the waistband, roomy at the hip, wide at the hem
        ease = 0.007 + 0.026 * smooth((down - 0.07) / 0.14) + 0.056 * smooth((down - 0.12) / 0.88)
        # away from the trunk's centre line above the crotch, away from the thigh's own line below it
        t = (hip.z - p.z) / (hip.z - knee.z)
        axis = Vector((side * (hip.x + (knee.x - hip.x) * t), hip.y + (knee.y - hip.y) * t))
        from_leg = Vector((p.x - axis.x, p.y - axis.y))
        from_trunk = Vector((p.x, p.y - centre_y))
        leg = smooth((crotch + 0.07 - p.z) / 0.09)
        out = from_trunk.normalized().lerp(from_leg.normalized(), leg).normalized() if from_leg.length > 1e-6 and from_trunk.length > 1e-6 else Vector((side, 0.0))
        inward = max(0.0, -out.x * side)  # facing the other leg: little room there
        ease *= 1.0 - 0.72 * inward * leg
        nx, ny = p.x + out.x * ease, p.y + out.y * ease
        if leg > 0.5 and nx * side < 0.008:
            nx = 0.008 * side
        # the dropped crotch: the cloth between the legs hangs lower than the body does
        near_middle = smooth(1.0 - abs(p.x) / 0.075)
        along = smooth(1.0 - (p.z - crotch) / 0.11) if p.z > crotch else smooth(1.0 - (crotch - p.z) / 0.15)
        # for the paint: metres round from the side seam, up from the hem and down from the top
        v[side_field] = math.acos(max(-1.0, min(1.0, out.x * side))) * (from_trunk.length + (from_leg.length - from_trunk.length) * leg)
        v[hem_field] = p.z - SHORTS_HEM
        v[band_field] = SHORTS_TOP - p.z
        v.co = Vector((nx, ny, p.z - drop * near_middle * along))
    relax(bm, bm.verts, 4)
    say("shorts", len(bm.faces), "faces, crotch at", round(crotch, 3))
    return finish(ob, bm, shorts_material())


def vest_round(chest, bust, waist, x, y):
    """In one direction from the trunk's middle: how far out the vest starts at the chest, how far out it reaches over the belt, and where its hem lies on the belt."""
    ahead = abs(math.sin(math.atan2(y - TRUNK_Y, x)))
    held, wide = round_to(waist, x, y), round_to(chest, x, y)
    wide += (max(wide, round_to(bust, x, y)) - wide) * smooth((ahead - 0.6) / 0.3)  # in front and behind it falls from where the chest is fullest
    return wide + 0.009, max(wide - 0.004, held + 0.036 - 0.010 * ahead), held + 0.011


def make_vest(body):
    ob, bm = suit(body, "Vest")
    chest, bust, waist = (ring_radius(bm, height, TRUNK_Y) for height in (CHEST, BUST, SHORTS_TOP - 0.01))

    def keep(p):
        hem = (p.z - FALLS) * 10
        ax, az = (abs(p.x) - ARMHOLE_CENTRE[0]) / ARMHOLE_RADII[0], (p.z - ARMHOLE_CENTRE[1]) / ARMHOLE_RADII[1]
        d = p - NECK_CENTRE
        neck = (d.x / NECK_RADII.x) ** 2 + (d.y / NECK_RADII.y) ** 2 + (d.z / NECK_RADII.z) ** 2 - 1
        # behind, the neckline runs level across the nape instead of dipping down the spine
        neck = max(neck, min((BACK_NECK - p.z) * 10, (p.y - 0.005) * 40))
        return min(hem, ax * ax + az * az - 1, neck)

    trim(bm, keep)
    keep_largest(bm)
    bm.normal_update()
    for v in bm.verts:
        p = v.co + v.normal * 0.009  # clear of the skin everywhere
        if p.z < CHEST:
            # below the chest the cloth hangs, and does not follow the waist in
            r = math.hypot(p.x, p.y - TRUNK_Y)
            start, reach, _ = vest_round(chest, bust, waist, p.x, p.y)
            target = start + (reach - start) * smooth((CHEST - p.z) / (CHEST - FALLS) / 0.9)
            scale = max(r - 0.003, r + (target - r) * smooth((CHEST - p.z) / 0.12)) / r if r > 1e-6 else 1.0
            p = Vector((p.x * scale, TRUNK_Y + (p.y - TRUNK_Y) * scale, p.z))
        v.co = p
    relax(bm, [v for v in bm.verts if v.co.z < CHEST + 0.05], 3)
    rim = [e for e in bm.edges if e.is_boundary and is_hem(e.verts[0].co, e.verts[1].co)]
    for v in {v for e in rim for v in e.verts}:
        v.co.z = FALLS
    for turn in (0.25, 0.5, 0.75, 1.0):  # half way round, and back up on to the belt
        made = bmesh.ops.extrude_edge_only(bm, edges=rim)["geom"]
        ring = {g for g in made if isinstance(g, bmesh.types.BMVert)}
        rim = [g for g in made if isinstance(g, bmesh.types.BMEdge) and all(v in ring for v in g.verts)]
        for v in ring:
            _, reach, belt = vest_round(chest, bust, waist, v.co.x, v.co.y)
            r, half = math.hypot(v.co.x, v.co.y - TRUNK_Y), (reach - belt) / 2
            scale = (belt + half + half * math.cos(math.pi * turn)) / r
            v.co = Vector((v.co.x * scale, TRUNK_Y + (v.co.y - TRUNK_Y) * scale, FALLS - FOLD * math.sin(math.pi * turn)))
    say("vest", len(bm.faces), "faces")
    return finish(ob, bm, vest_material())


def is_hem(a, b):
    """Whether an open edge of the vest is the one gathered into the shorts."""
    return max(a.z, b.z) < HEM_LINE


def open_edges(mesh, wanted):
    bm = bmesh.new()
    bm.from_mesh(mesh)
    found = [(e.verts[0].co[:], e.verts[1].co[:]) for e in bm.edges if e.is_boundary and wanted(e.verts[0].co, e.verts[1].co)]
    bm.free()
    return np.array(found, dtype=np.float32)


def distance_to(points, edges):
    """How far each point is from the nearest of some straight edges."""
    a, ab = edges[:, 0], edges[:, 1] - edges[:, 0]
    length = np.maximum((ab * ab).sum(axis=1), 1e-12)
    out = np.empty(len(points), dtype=np.float32)
    for start in range(0, len(points), 2000):
        p = points[start:start + 2000, None, :] - a[None]
        t = np.clip((p * ab[None]).sum(axis=2) / length, 0.0, 1.0)
        out[start:start + 2000] = np.linalg.norm(p - ab[None] * t[:, :, None], axis=2).min(axis=1)
    return out


def mark_vest(fine):
    """What the paint needs to know, measured on the fine vest before it is dropped."""
    p = places(fine.data)
    set_field(fine.data, "edge", distance_to(p, open_edges(fine.data, lambda a, b: not is_hem(a, b))))
    set_field(fine.data, "hem", p[:, 2] - SHORTS_TOP + 0.004)
    set_field(fine.data, "tuck", distance_to(p, open_edges(fine.data, is_hem)))


def mark_panels(fine, settled):
    """How far each point of the vest is from the middle of its side panel, round the body. Measured once the cloth has come to
    rest: what is spare gathers in a pleat at either side, over the belt, and a panel painted before would go into it."""
    x, y, z = settled[:, 0], settled[:, 1] - TRUNK_Y, settled[:, 2]
    r, way = np.hypot(x, y), (np.arctan2(y, x) + math.pi) / (2 * math.pi) * 72
    low = z < FALLS + 0.06  # where it turns under itself the panel's edges go on as wide apart as they were
    out = np.zeros(72)
    np.maximum.at(out, way[low].astype(int) % 72, r[low])
    i = np.floor(way - 0.5).astype(int)
    share = way - 0.5 - i
    over = out[i % 72] * (1.0 - share) + out[(i + 1) % 72] * share
    blend = np.clip((FALLS + 0.06 - z) / 0.03, 0.0, 1.0)
    side = (r + (over - r) * blend) * np.arctan2(np.abs(y), np.abs(x))
    set_field(fine.data, "side", np.where(z < ARMHOLE_CENTRE[1], side, 1.0))


def true_up(bm, wanted, times):
    """Takes the ripples out of a garment's open edges, and eases the cloth beside them into line."""
    edges = [e for e in bm.edges if e.is_boundary and wanted(e.verts[0].co, e.verts[1].co)]
    beside = {}
    for e in edges:
        a, b = e.verts
        beside.setdefault(a, []).append(b)
        beside.setdefault(b, []).append(a)
    for step in (0.5, -0.52) * times:  # in, and out again by as much: the ripples go, and the opening stays as wide as it was cut
        new = {v: v.co * (1 - step) + (others[0].co + others[1].co) * (step / 2) for v, others in beside.items() if len(others) == 2}
        for v, co in new.items():
            v.co = co
    ring, near = set(beside), set()
    for _ in range(max(1, times // 5)):
        ring = {e.other_vert(v) for v in ring for e in v.link_edges} - near - set(beside)
        near |= ring
    relax(bm, near, max(1, times // 3))


def bind(ob, wanted, times):
    """Turns a garment's edges in, so the cloth has a thickness there."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    face_out(bm)
    true_up(bm, wanted, times)
    lip(bm, lambda e: wanted(e.verts[0].co, e.verts[1].co))
    face_out(bm)
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.shade_smooth()


def read_field(ob, name):
    out = np.empty(len(ob.data.vertices), dtype=np.float32)
    ob.data.attributes[name].data.foreach_get("value", out)
    return out


def hang(name):
    """Drops one garment onto the athlete and writes down where its cloth comes to rest."""
    fine = bpy.data.objects[f"{name}_fine"]
    skin = solid(bpy.data.objects["Body"], 0.42, 1.80)
    land_on(skin, 0.004)
    z = places(fine.data)[:, 2]
    if name == "Shorts":
        held = np.clip((z - (SHORTS_TOP - WAISTBAND)) / 0.008, 0.0, 1.0)
        slack = np.full(len(z), 0.05)  # the same all the way down: a hem with less of it than the cloth above draws in like a bloomer's
    else:
        land_on(bpy.data.objects["Shorts_fine"], 0.003)  # only the band matters to the vest, and the band does not move
        held = np.maximum(np.clip(2.0 - read_field(fine, "tuck") / 0.004, 0.0, 1.0), 0.6 * np.clip((z - 1.665) / 0.03, 0.0, 1.0))
        # the spare cloth is all below the chest, so the lettering lies flat, and the bound edges are elastic
        slack = 0.09 * np.clip((1.42 - z) / 0.2, 0.0, 1.0)
        bound = np.clip(1.8 - read_field(fine, "edge") / 0.02, 0.0, 1.0)
        slack = slack * (1.0 - bound) - 0.06 * bound
    np.save(os.path.join(WORK, f"draped_{name}.npy"), drape(fine, held, slack))


ARM_BONES = ("upperarm", "lowerarm", "hand", "thumb", "index", "middle", "ring", "pinky")


def strip_skin(body, vest, shorts):
    """Removes the body's helper layers and the skin the kit covers, keeping a band of skin inside every opening."""
    names = {g.index: g.name for g in body.vertex_groups}
    keep_group = body.vertex_groups["body"].index
    arm_groups = {i for i, n in names.items() if n.startswith(ARM_BONES)}
    graph = bpy.context.evaluated_depsgraph_get()
    covers = [BVHTree.FromObject(vest, graph), BVHTree.FromObject(shorts, graph)]
    # points along the kit's openings, each with the depth of skin to keep behind it
    openings = []
    for ob, depth in ((vest, lambda z: 0.0 if z < HEM_LINE else 0.075), (shorts, lambda z: 0.0 if z > SHORTS_TOP - 0.05 else 0.11)):
        edge_bm = bmesh.new()
        edge_bm.from_mesh(ob.data)
        for e in edge_bm.edges:
            if e.is_boundary:
                a, b = e.verts[0].co, e.verts[1].co
                for point in (a, (a + b) / 2):
                    if depth(point.z) > 0:
                        openings.append((point.copy(), depth(point.z)))
        edge_bm.free()
    tree = KDTree(len(openings))
    for i, (point, _) in enumerate(openings):
        tree.insert(point, i)
    tree.balance()

    bm = bmesh.new()
    bm.from_mesh(body.data)
    layer = bm.verts.layers.deform.verify()
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if keep_group not in v[layer] or v.co.z < SOCK_TOP - 0.045], context="VERTS")
    bm.normal_update()
    before = len(bm.faces)
    hidden = set()
    depth = bm.verts.layers.float.new("cover")  # metres in from the nearest opening, or -1 for skin in the open
    for v in bm.verts:
        v[depth] = SOCK_TOP - v.co.z if v.co.z < SOCK_TOP else -1.0  # the sock is an opening like any other
        # Under cloth is where the way out goes through it from its inside. The inner side of an arm looks at the vest too, from the outside.
        hits = [cover.ray_cast(v.co + v.normal * 0.0005, v.normal, 0.07) for cover in covers]
        if not any(hit is not None and way.dot(v.normal) > 0 for hit, way, _, _ in hits):
            continue
        near = tree.find_n(v.co, 6)
        v[depth] = min(distance for _, _, distance in near)
        # what goes with an arm is drawn in like the rest, and kept: the arm may bring it out
        if sum(w for g, w in v[layer].items() if g in arm_groups) > 0.4 or any(distance < openings[i][1] for _, i, distance in near):
            continue
        hidden.add(v)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(v in hidden for v in f.verts)], context="FACES")
    say("skin", before, "faces, kept", len(bm.faces))
    bm.to_mesh(body.data)
    bm.free()
    for modifier in list(body.modifiers):
        if modifier.type == "MASK":
            body.modifiers.remove(modifier)


def cut_out():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(WORK, "athlete_body.blend"))
    body, rig = bpy.data.objects["Body"], bpy.data.objects["Athlete"]
    shorts, vest = make_shorts(body, rig), make_vest(body)
    bpy.context.view_layer.update()
    finer(shorts, "Shorts_fine", 2)
    mark_vest(finer(vest, "Vest_fine", 2))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, "athlete_cut.blend"))


def main():
    args = script_args()
    if "--dress" not in args and "--drape" not in args:
        return cut_out()
    bpy.ops.wm.open_mainfile(filepath=os.path.join(WORK, "athlete_cut.blend"))
    if "--drape" in args:
        return hang(args[args.index("--drape") + 1])
    scene = bpy.context.scene
    body, rig = bpy.data.objects["Body"], bpy.data.objects["Athlete"]
    vest, shorts = bpy.data.objects["Vest"], bpy.data.objects["Shorts"]
    for ob, wanted in ((vest, lambda a, b: not is_hem(a, b)), (shorts, lambda a, b: max(a.z, b.z) < SHORTS_TOP - 0.2)):
        settled = np.load(os.path.join(WORK, f"draped_{ob.name}.npy"))
        if ob is vest:  # it lies flat over the shoulder blades and the chest, where the number is: the cloth bunches there as it falls
            fine = bpy.data.objects["Vest_fine"]
            clear = np.clip((read_field(fine, "edge") - 0.018) / 0.02, 0.0, 1.0)
            soft = clear * np.clip((settled[:, 2] - 1.26) / 0.07, 0.0, 1.0)
            skin = solid(body, 1.1, 1.80)
            settled = stand_off(iron(fine, settled, soft), skin, 0.011, soft > 0.2)
            settled = stand_off(iron(fine, settled, soft, 8), skin, 0.010, soft > 0.2)  # and the steps that leaves are smoothed over
            tuck = read_field(fine, "tuck")  # where it folds back under itself the cloth crumples: that is drawn smooth, round the belt
            settled = iron(fine, settled, np.clip((0.050 - tuck) / 0.015, 0.0, 1.0), 60, level=tuck)
            mark_panels(fine, settled)
            bpy.data.objects.remove(skin)
        for copy, times in ((ob, 2), (bpy.data.objects[f"{ob.name}_fine"], 24)):
            put(copy, settled)
            bind(copy, wanted, times)
    bpy.context.view_layer.update()
    make_shoes(body, rig, {name: linear(colour) for name, colour in KITS["home"].items()})
    strip_skin(body, vest, shorts)
    rig.location.z = -FLOOR  # he stands on his soles, not on his bare feet
    for name in ("Vest_fine", "Shorts_fine"):
        fine = bpy.data.objects[name]
        fine.parent, fine.matrix_parent_inverse = rig, rig.matrix_world.inverted()
        fine.location = (0.0, 0.0, 0.0)
        fine.hide_render = True
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, "athlete_dressed.blend"))
    if "--render" in script_args():
        use_gpu_cycles(scene, 40)
        studio(scene)
        turnaround(scene, "probe_kit", (0, 0, 1.0), 6.4, 1.15)
        turnaround(scene, "probe_kit_top", (0, -0.02, 1.38), 2.9, 1.5, size=(560, 620))
        turnaround(scene, "probe_kit_feet", (0, -0.06, 0.16), 1.9, 0.5, size=(560, 420))


if __name__ == "__main__":
    main()
