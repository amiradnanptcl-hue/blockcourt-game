# Step 2d of the art pipeline: three meshes and one atlas. Body, kit and shoes are cut to the
# triangle budget, joined and laid out in one square. Then the fine copies are baked into it:
# their colour, once for each kit, their soft shadowing, and the lie of their surface (the
# creases of the cloth, the muscles, the laces) as a normal map. A second, lighter mesh for match distance and
# a third for shadows and reflections share the atlas. pictures.py makes the game's files of it.
# The head he was modelled with is left out: every player has one of his own (heads/).
#
#   node tools/art/blender.mjs texture.py                    lays everything out -> work/athlete_laid.blend
#   node tools/art/blender.mjs texture.py -- --bake lie      and, at the same time in windows of their own,
#   node tools/art/blender.mjs texture.py -- --bake shade    the other two: each -> work/baked_<name>.npy
#   node tools/art/blender.mjs texture.py -- --bake colour
#   node tools/art/blender.mjs texture.py -- --meshes        the three meshes -> work/athlete_final.blend
import math
import os
import sys
import time

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.interpolate import poly_3d_calc

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # Blender does not add a script's folder itself
from cloth import finer, places, twin
from common import WORK, say, script_args, use_gpu_cycles
from kit import KITS, SHORTS_TOP, linear, smooth
from shoes import FIELDS

BAKE_SIZE = 2048  # baked large, shipped at half this, so lines come out smooth (pictures.py)
# The close-up mesh: the garments and the shoes keep every face they were modelled with, the skin is cut to this many triangles.
CLOSE = {"Body": 5600}
# The mesh for match distance and the one for shadows and reflections, part by part, so that the kit's outline survives.
FAR = {"Body": 1900, "Vest": 900, "Shorts": 620, "Shoes": 620}
LOW = {"Body": 520, "Vest": 260, "Shorts": 170, "Shoes": 150}
NECK = 1.80  # he stands on his soles by then. The heads are sewn on below this (heads/neck.py)
TUCK, DEEP = 0.005, 0.016  # how far the skin just under the kit's edges is drawn in, and further in: an arm that comes forward pushes it out, in metres
SINK = {"Athlete_LOD1": 0.010, "Athlete_LOD2": 0.022}  # and how much further on the lighter meshes, whose cloth is cut flatter
FAR_BAND = 0.03  # the lighter meshes keep this much skin inside each opening of the kit, and no more
# How much texture each part gets for its size. The lettering, the folds and the shoes are what the eye goes to.
ZONES = {"body": 1.0, "neck": 1.1, "hands": 1.15, "Vest": 1.32, "Shorts": 1.05, "Shoes": 1.3}
PARTS = ("Body", "Hands", "Vest", "Shorts", "Shoes")
MARGIN = 2  # dots painted past the edge of each island. The islands lie closer together than they look: more than this and one part paints over the next
KIT_PARTS = ("Vest", "Shorts", "Shoes")  # what changes colour from one kit to the other
FINE = {"Body": 0.016, "Hands": 0.006, "Vest": 0.02, "Shorts": 0.022, "Shoes": 0.007}  # how far apart a part and its fine copy can lie
MISSED = (1.0, 0.0, 1.0)  # what is left where a ray found nothing: pictures.py fills it from what is beside it
SKIN = ("body", "neck", "hands")  # the zones that are bare skin
BARE = {"Body": ("body", "neck"), "Hands": ("hands",)}  # baked in two goes: folds and fingers lie too close together for a deep ray
CARE = ("head", "neck_01", "hand", "thumb", "index", "middle", "ring", "pinky")
WORKING = ("zone", "cover", "lip", "edge", "side", "hem", "tuck", "band", "sock", *FIELDS)
# The number the game knows each part by (src/render/look.ts).
CODES = {"Vest": 0, "Shorts": 1, "Skin": 2, "Shoes": 3, "Socks": 4}


def only(ob):
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


def triangles(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def unwrap_panels(ob, split_y):
    """Lays a garment out as a tailor would: a front panel and a back panel, seamed down the sides."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    for edge in bm.edges:
        sides = {f.calc_center_median().y < split_y for f in edge.link_faces}
        edge.seam = len(sides) == 2
    bm.to_mesh(ob.data)
    bm.free()
    only(ob)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.unwrap(method="MINIMUM_STRETCH", iterations=60, no_flip=True, margin=0.001)  # true to size everywhere: the fold at the belt would otherwise blow the straps up
    bpy.ops.object.mode_set(mode="OBJECT")


def uv_islands(bm, uv):
    """The faces of a mesh, gathered into the islands of its layout."""
    seen = set()
    for first in bm.faces:
        if first in seen:
            continue
        seen.add(first)
        stack, island = [first], []
        while stack:
            face = stack.pop()
            island.append(face)
            for loop in face.loops:
                for other in loop.link_loops:  # the same edge, seen from the faces beside this one
                    if other.face in seen:
                        continue
                    if (loop[uv].uv - other.link_loop_next[uv].uv).length < 1e-5 and (loop.link_loop_next[uv].uv - other[uv].uv).length < 1e-5:
                        seen.add(other.face)
                        stack.append(other.face)
        yield island


def shed_unseen(body, lift):
    """Takes away what nobody can see: his head, and the skin deep in the shorts. Then draws the skin under the kit's
    edges in a little, so cloth lies on top."""
    bm = bmesh.new()
    bm.from_mesh(body.data)
    uv = bm.loops.layers.uv.active
    away = [f for f in bm.faces if all(v.co.z + lift > NECK for v in f.verts)]
    for island in uv_islands(bm, uv):
        if min(v.co.z for f in island for v in f.verts) > 0.85 and max(v.co.z for f in island for v in f.verts) < 1.12:
            away += island
    bmesh.ops.delete(bm, geom=away, context="FACES")
    bm.normal_update()
    cover = bm.verts.layers.float["cover"]
    for v, way in [(v, v.normal.copy()) for v in bm.verts if v[cover] > 0]:
        v.co -= way * (TUCK * smooth(v[cover] / 0.02) + (DEEP - TUCK) * smooth((v[cover] - 0.015) / 0.03))
    say("unseen:", len(away), "faces out")
    bm.to_mesh(body.data)
    bm.free()


def go_with_cloth(body, cloths):
    """Skin under the kit moves as the cloth over it does. Left to itself it goes with the arm, and an arm that comes
    forward brings it out through the strap."""
    names = [g.name for g in body.vertex_groups]
    index = {name: i for i, name in enumerate(names)}
    cover = [d.value for d in body.data.attributes["cover"].data]
    trees = [(ob, BVHTree.FromObject(ob, bpy.context.evaluated_depsgraph_get())) for ob in cloths]
    for ob in cloths:
        ob.data.calc_loop_triangles()
    moved = 0
    for v in body.data.vertices:
        if cover[v.index] <= 0:
            continue
        found = [(far, ob, at, face) for ob, tree in trees for at, _, face, far in [tree.find_nearest(v.co)] if at is not None and far < 0.045]
        if not found:
            continue
        _, ob, at, face = min(found, key=lambda f: f[0])
        corners = [ob.data.vertices[i] for i in ob.data.polygons[face].vertices]
        theirs = {}
        for corner, share in zip(corners, poly_3d_calc([c.co for c in corners], at)):
            for g in corner.groups:
                name = ob.vertex_groups[g.group].name
                theirs[name] = theirs.get(name, 0.0) + g.weight * share
        whole = sum(w for name, w in theirs.items() if name in index and body_bone(name))
        if whole <= 0:
            continue
        t = smooth(cover[v.index] / 0.014)
        own = {names[g.group]: g.weight for g in v.groups if body_bone(names[g.group])}
        for name in set(own) | {n for n in theirs if n in index and body_bone(n)}:
            weight = own.get(name, 0.0) * (1.0 - t) + theirs.get(name, 0.0) / whole * t
            body.vertex_groups[name].add([v.index], weight, "REPLACE")
        moved += 1
    say("under the kit:", moved, "points of the skin go with the cloth")


def body_bone(name):
    return name in bpy.data.objects["Athlete"].data.bones


def mark_zones(parts):
    """Writes each face's zone number, so the atlas can give the face more room than a shin."""
    order = list(ZONES)
    for ob in parts:
        zone = ob.data.attributes.new(name="zone", type="INT", domain="FACE")
        values = [order.index(ob.name) if ob.name in order else 0] * len(ob.data.polygons)
        if ob.name == "Body":
            names = {g.index: g.name for g in ob.vertex_groups}
            neck = {i for i, n in names.items() if n in ("head", "neck_01")}
            hands = {i for i, n in names.items() if n.startswith(CARE[2:])}
            for polygon in ob.data.polygons:
                score = {"neck": 0.0, "hands": 0.0}
                for vi in polygon.vertices:
                    for g in ob.data.vertices[vi].groups:
                        if g.group in neck:
                            score["neck"] += g.weight
                        elif g.group in hands:
                            score["hands"] += g.weight
                half = len(polygon.vertices) * 0.5
                values[polygon.index] = order.index("neck") if score["neck"] > half else order.index("hands") if score["hands"] > half else 0
        zone.data.foreach_set("value", values)
    return order


def stand_on_soles(rig, parts):
    """The rig was lifted so the soles touch the floor. Make that the rest position itself."""
    lift = Matrix.Translation(rig.location)
    rig.data.transform(lift)
    for ob in parts:
        ob.data.transform(lift)
    rig.location = (0.0, 0.0, 0.0)


def clean_groups(ob, rig):
    bones = {b.name for b in rig.data.bones}
    for group in [g for g in ob.vertex_groups if g.name not in bones]:
        ob.vertex_groups.remove(group)
    only(ob)
    bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)


def cut_down(ob, limit, held=(0.0, 0.0, 0.0), guard_edges=False):
    """Cuts `ob` to at most `limit` triangles in place. `held` says how hard the head, the hands and the rest hold on to theirs."""
    if triangles(ob) <= limit:
        return ob
    names = {g.index: g.name for g in ob.vertex_groups}
    head = {i for i, n in names.items() if n.startswith(CARE[:2])}
    hands = {i for i, n in names.items() if n.startswith(CARE[2:])}
    guarded = set()
    if guard_edges:  # open edges are the outline of a garment: they are the last to go
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        guarded = {v.index for e in bm.edges if e.is_boundary for v in e.verts}
        bm.free()
    spare = ob.vertex_groups.new(name="_spare")
    for v in ob.data.vertices:
        on_head = min(1.0, sum(g.weight for g in v.groups if g.group in head))
        on_hand = min(1.0, sum(g.weight for g in v.groups if g.group in hands))
        weight = 1.0 - (held[0] * on_head + held[1] * on_hand + held[2] * (1.0 - on_head - on_hand))
        spare.add([v.index], min(weight, 0.12) if v.index in guarded else weight, "REPLACE")
    ratio = limit / triangles(ob)
    for _ in range(8):  # the modifier rounds: close in on the limit from below
        modifier = ob.modifiers.new("Cut", "DECIMATE")
        modifier.decimate_type = "COLLAPSE"
        modifier.ratio = ratio
        modifier.use_collapse_triangulate = True
        modifier.vertex_group = "_spare"
        modifier.vertex_group_factor = 2.0
        result = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
        count = sum(len(p.vertices) - 2 for p in result.data.polygons)
        if count <= limit:
            break
        ob.modifiers.remove(modifier)
        ratio *= 0.98 * limit / count
    only(ob)
    while ob.modifiers[0].name != "Cut":
        bpy.ops.object.modifier_move_up(modifier="Cut")
    bpy.ops.object.modifier_apply(modifier="Cut")
    ob.vertex_groups.remove(ob.vertex_groups["_spare"])
    ob.data.shade_smooth()
    return ob


def lay_out(ob, order):
    """Sizes every island of the atlas by its real area and its zone, then packs them into the square."""
    mesh = ob.data
    atlas = mesh.uv_layers.new(name="Atlas")  # starts as a copy of the active layout
    mesh.uv_layers["UVMap"].active_render = True  # the pictures on the parts still read the old one
    mesh.uv_layers.active = atlas
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv = bm.loops.layers.uv["Atlas"]
    zone = bm.faces.layers.int["zone"]
    bm.faces.ensure_lookup_table()
    count = 0
    for island in list(uv_islands(bm, uv)):
        real = sum(f.calc_area() for f in island)
        flat = 0.0
        for f in island:
            points = [l[uv].uv for l in f.loops]
            flat += abs(sum(points[i].x * points[(i + 1) % len(points)].y - points[(i + 1) % len(points)].x * points[i].y for i in range(len(points)))) / 2
        votes = {}
        for f in island:
            votes[f[zone]] = votes.get(f[zone], 0.0) + f.calc_area()
        weight = ZONES[order[max(votes, key=votes.get)]]
        loops = [l for f in island for l in f.loops]
        scale = math.sqrt(real / flat) * weight if flat > 1e-12 else 1e-3
        centre = sum((l[uv].uv for l in loops), start=loops[0][uv].uv * 0) / len(loops)
        count += 1
        for l in loops:  # every island is set well apart, so that none is taken for part of its neighbour
            l[uv].uv = (l[uv].uv - centre) * scale + Vector((count * 9.0, 0.0))
    bm.to_mesh(mesh)
    bm.free()
    mesh.uv_layers.active = mesh.uv_layers["Atlas"]
    only(ob)
    bpy.context.scene.tool_settings.use_uv_select_sync = True
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, margin=0.0035, merge_overlap=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    say("atlas:", count, "islands")


def target_node(material, image):
    node = material.node_tree.nodes.get("Bake") or material.node_tree.nodes.new("ShaderNodeTexImage")
    node.name = "Bake"
    node.image = image
    for other in material.node_tree.nodes:
        other.select = False
    node.select = True
    material.node_tree.nodes.active = node


def pixels_of(image):
    out = np.empty(image.size[0] * image.size[1] * 4, dtype=np.float32)
    image.pixels.foreach_get(out)
    return out.reshape(image.size[1], image.size[0], 4)


class Bench:
    """Where the atlas is baked. Each part of the joined mesh is baked on its own, from its fine copy when it has
    one and from itself when it has not, into the one square."""

    def __init__(self, order, size=BAKE_SIZE):
        self.scene = bpy.context.scene
        self.size = size
        joined = bpy.data.objects["Athlete_LOD0"]
        self.sources = {name: bpy.data.objects[f"{name}_fine"] for name in PARTS if name != "Hands"}  # each part's fine copy holds the paint
        self.sources["Hands"] = self.sources["Body"]
        self.pieces = {}
        plain = bpy.data.materials.new("Target")
        plain.use_nodes = True
        for name in PARTS:
            zones = {order.index(z) for z in BARE.get(name, (name,))}
            piece = twin(joined, f"Piece_{name}")
            bm = bmesh.new()
            bm.from_mesh(piece.data)
            zone = bm.faces.layers.int["zone"]
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[zone] not in zones], context="FACES")
            bm.to_mesh(piece.data)
            bm.free()
            piece.data.materials.clear()
            piece.data.materials.append(plain)
            self.pieces[name] = piece
        joined.hide_render = True
        say("bake on", use_gpu_cycles(self.scene, 8))
        self.scene.render.bake.normal_space = "TANGENT"
        self.scene.world = self.scene.world or bpy.data.worlds.new("World")
        self.scene.world.light_settings.distance = 0.22

    def sheet(self, name, data, start):
        image = bpy.data.images.new(name, self.size, self.size, alpha=False, is_data=data, float_buffer=data)
        image.pixels.foreach_set(np.tile(np.array(start, dtype=np.float32), self.size * self.size))
        return image

    def bake(self, name, kind, image, samples, seen=(), **options):
        """Bakes one part. `seen` are the other parts that cast soft shadows on it."""
        started = time.time()
        piece, source = self.pieces[name], self.sources[name]
        for other in PARTS:
            self.sources[other].hide_render = self.pieces[other].hide_render = True
        for other in seen:
            self.sources[other].hide_render = False
        for material in piece.data.materials:
            target_node(material, image)
        self.scene.cycles.samples = samples
        bpy.ops.object.select_all(action="DESELECT")
        piece.hide_render = False
        source.hide_render = False
        source.select_set(True)
        options.update(use_selected_to_active=True, cage_extrusion=FINE[name], max_ray_distance=FINE[name] * 2.5)
        piece.select_set(True)
        bpy.context.view_layer.objects.active = piece
        bpy.ops.object.bake(type=kind, margin=0 if kind == "EMIT" else MARGIN, use_clear=False, uv_layer="Atlas", **options)
        say(" ", name, kind.lower(), f"{time.time() - started:.1f} s")

    def paint_of(self, name):
        return self.sources[name].data.materials


def body_map():
    """The whole bare body, points and all: where to look up what any point of the finished meshes is part of."""
    with bpy.data.libraries.load(os.path.join(WORK, "athlete_body.blend")) as (_, wanted):
        wanted.objects = ["Body", "Athlete"]
    whole, rig = wanted.objects
    group = whole.vertex_groups["body"].index
    inside = {v.index for v in whole.data.vertices if any(g.group == group for g in v.groups)}
    faces = [tuple(p.vertices) for p in whole.data.polygons if all(i in inside for i in p.vertices)]
    points = [v.co.copy() for v in whole.data.vertices]
    arms = {g.index for g in whole.vertex_groups if g.name.startswith(("upperarm", "lowerarm"))}
    hands = {g.index for g in whole.vertex_groups if g.name.startswith(CARE[2:])}
    tips = {g.index for g in whole.vertex_groups if g.name.startswith((*CARE, "foot", "ball"))}
    def share(groups):
        return np.array([sum(g.weight for g in v.groups if g.group in groups) for v in whole.data.vertices], dtype=np.float32)
    bones = {name: rig.data.bones[name].head_local.copy() for name in ("upperarm_l", "lowerarm_l", "hand_l")}
    found = {"tree": BVHTree.FromPolygons(points, faces), "faces": faces, "points": points, "arm": share(arms), "hand": share(hands), "tip": share(tips), "bones": bones}
    bpy.data.objects.remove(whole)
    bpy.data.objects.remove(rig)
    return found


def along_arm(p, bones):
    """How far down the arm a point is: 0 at the shoulder, half at the elbow, 1 at the wrist."""
    p = Vector((abs(p.x), p.y, p.z))
    shoulder, elbow, wrist = bones["upperarm_l"], bones["lowerarm_l"], bones["hand_l"]
    upper = (p - shoulder).dot(elbow - shoulder) / (elbow - shoulder).length_squared
    lower = (p - elbow).dot(wrist - elbow) / (wrist - elbow).length_squared
    return 0.5 * min(1.0, max(0.0, upper)) if lower <= 0 else 0.5 + 0.5 * min(1.0, lower)


def mark_look(ob, order, bare, lift):
    """Everything the game needs to dress each player differently, as numbers on the points: which part a point belongs to;
    how far down an arm it is, or how freely cloth swings there; and how much a heavier build fills it out.
    The game's loader keeps a point's extra numbers only under a name that starts with an underscore."""
    mesh = ob.data
    zone = mesh.attributes["zone"].data
    sock = mesh.attributes["sock"].data
    names = list(order)
    look = np.zeros((len(mesh.vertices), 4), dtype=np.float32)
    part = [None] * len(mesh.vertices)
    for polygon in mesh.polygons:
        for i in polygon.vertices:
            part[i] = names[zone[polygon.index].value]
    for v in mesh.vertices:
        name = part[v.index]
        if name is None:
            continue
        p = Vector((v.co.x, v.co.y, v.co.z - lift))
        near, _, which, _ = bare["tree"].find_nearest(p)
        corners = bare["faces"][which]
        shares = poly_3d_calc([bare["points"][i] for i in corners], near)
        def of(values):
            return sum(values[i] * w for i, w in zip(corners, shares))
        code, swing, bulk = name, 0.0, 1.0 - min(1.0, float(of(bare["tip"])))
        if name in SKIN:
            code = "Skin"
            bulk *= smooth((p.z - 0.24) / 0.16)  # a heavy calf still has to go into its sock
            if of(bare["arm"]) + of(bare["hand"]) > 0.5:
                swing = 0.02 + 0.96 * along_arm(p, bare["bones"]) if of(bare["hand"]) < 0.5 else 1.0
        elif name == "Vest":  # it hangs free from the chest down, and is held again at the waist
            swing = smooth((1.40 - p.z) / 0.14) * smooth((p.z - SHORTS_TOP) / 0.05)
        elif name == "Shorts":
            swing = smooth((SHORTS_TOP - 0.06 - p.z) / 0.42)
        elif name == "Shoes" and sock[v.index].value > 0.5:
            code = "Socks"
        if name == "Shoes":
            bulk = 0.0
        look[v.index] = ((CODES[code] * 16 + 8) / 255, swing, bulk, 0.0)
    mesh.attributes.new(name="_look", type="FLOAT_COLOR", domain="POINT").data.foreach_set("color", look.ravel())


def show_marks(material):
    """Lights a garment's cloth by how far inside its lines each point lies (kit.py)."""
    tree = material.node_tree
    out = next(node for node in tree.nodes if node.type == "OUTPUT_MATERIAL")
    tree.links.new(tree.nodes["Marks"].outputs[0], out.inputs["Surface"])


def paint_kit(material, kit):
    for node in material.node_tree.nodes:
        if node.type == "RGB" and node.name in KITS[kit]:
            node.outputs[0].default_value = (*linear(KITS[kit][node.name]), 1.0)


def one_material(ob):
    """The baked pictures on the finished mesh, for looking at it in Blender (look.py). The game has a material of its own."""
    material = bpy.data.materials.new("Athlete")
    material.use_nodes = True
    tree = material.node_tree
    shader = tree.nodes["Principled BSDF"]

    def picture(name, data):
        node = tree.nodes.new("ShaderNodeTexImage")
        image = bpy.data.images.new(name, 1024, 1024, is_data=data)
        image.source, image.filepath = "FILE", os.path.join(WORK, name)  # pictures.py writes it, perhaps after this
        if data:
            image.colorspace_settings.name = "Non-Color"
        node.image = image
        return node

    colour, lie = picture("athlete.png", False), picture("athlete_normal.png", True)
    tree.links.new(colour.outputs["Color"], shader.inputs["Base Color"])
    tree.links.new(colour.outputs["Alpha"], shader.inputs["Alpha"])
    bend = tree.nodes.new("ShaderNodeNormalMap")
    tree.links.new(lie.outputs["Color"], bend.inputs["Color"])
    tree.links.new(bend.outputs["Normal"], shader.inputs["Normal"])
    shader.inputs["Roughness"].default_value = 0.78
    shader.inputs["Metallic"].default_value = 0.0
    material.use_backface_culling = False
    ob.data.materials.clear()
    ob.data.materials.append(material)
    mesh = ob.data
    mesh.uv_layers.remove(mesh.uv_layers["UVMap"])
    mesh.uv_layers["Atlas"].name = "UVMap"


def tidy(ob):
    for name in [a.name for a in ob.data.attributes if a.name in WORKING]:
        ob.data.attributes.remove(ob.data.attributes[name])


def lighter(close, order, name, budget):
    """A mesh of fewer triangles. Each part is cut on its own; what cannot be seen from further off goes first:
    the turned-under edges of the kit, and the skin lying deep inside its openings."""
    pieces = []
    for part, limit in budget.items():
        zones = SKIN if part == "Body" else (part,)
        piece = close.copy()
        piece.data = close.data.copy()
        close.users_collection[0].objects.link(piece)
        bm = bmesh.new()
        bm.from_mesh(piece.data)
        zone, cover, lip = bm.faces.layers.int["zone"], bm.verts.layers.float["cover"], bm.verts.layers.float["lip"]
        wanted = {order.index(z) for z in zones}
        drop = [
            f for f in bm.faces
            if f[zone] not in wanted
            or (part == "Body" and all(v[cover] > FAR_BAND for v in f.verts))
            or (part in ("Vest", "Shorts") and any(v[lip] > 0.5 for v in f.verts))
        ]
        bmesh.ops.delete(bm, geom=drop, context="FACES")
        if part == "Body":
            bm.normal_update()
            for v, way in [(v, v.normal.copy()) for v in bm.verts if v[cover] > 0]:
                v.co -= way * SINK[name] * smooth(v[cover] / 0.018)
        bm.to_mesh(piece.data)
        bm.free()
        before = triangles(piece)
        cut_down(piece, limit, held=(0.55, 0.45, 0.35) if part == "Body" else (0.0, 0.0, 0.0), guard_edges=part in ("Vest", "Shorts", "Shoes"))
        say(" ", name, part, before, "to", triangles(piece))
        pieces.append(piece)
    bpy.ops.object.select_all(action="DESELECT")
    for piece in pieces:
        piece.select_set(True)
    bpy.context.view_layer.objects.active = pieces[0]
    bpy.ops.object.join()
    made = pieces[0]
    made.name = made.data.name = name
    made.data.shade_smooth()
    return made


def bake(what):
    """One of the three bakes, each fit to run at the same time as the others."""
    bpy.ops.wm.open_mainfile(filepath=os.path.join(WORK, "athlete_laid.blend"))
    # soft shadows need no more dots than the game's picture has. They go to the processor, the other two to the graphics chip.
    bench = Bench(list(ZONES), BAKE_SIZE // 2 if what == "shade" else BAKE_SIZE)
    if what == "shade":
        bench.scene.cycles.device = "CPU"
    out = {}
    if what == "lie":
        lie = bench.sheet("lie", True, (0.5, 0.5, 1.0, 1.0))
        for name in PARTS:
            bench.bake(name, "NORMAL", lie, 8)
        out["lie"] = pixels_of(lie)[:, :, :3]
    elif what == "shade":
        shade = bench.sheet("shade", True, (1, 1, 1, 1))
        for name in PARTS:
            bench.bake(name, "AO", shade, 64, seen=PARTS)
        out["shade"] = pixels_of(shade)[:, :, 0]
    else:
        colour = bench.sheet("colour", False, (*MISSED, 1))
        for k, kit in enumerate(KITS):
            for name in ("Shoes",) if k else ("Body", "Hands", "Shoes"):  # the cloth is white, and dyed in the game
                for material in bench.paint_of(name):
                    paint_kit(material, kit)
                bench.bake(name, "DIFFUSE", colour, 4, pass_filter={"COLOR"})
            out[kit] = pixels_of(colour)[:, :, :3].copy()
        marks = bench.sheet("marks", True, (0.0, 0.0, 1.0, 1.0))
        for name in ("Vest", "Shorts"):
            for material in bench.paint_of(name):
                show_marks(material)
            bench.bake(name, "EMIT", marks, 4)
        out["marks"] = pixels_of(marks)[:, :, :3]
    np.savez(os.path.join(WORK, f"baked_{what}.npz"), **{name: (np.clip(a, 0.0, 1.0) * 65535 + 0.5).astype(np.uint16) for name, a in out.items()})


def fine_skin(body, lift):
    """The skin again, finer, with all the shape that anatomy.py read off the scan. The bakes read its muscles and tendons from this."""
    made = finer(body, "Body_fine", 2)
    with np.load(os.path.join(WORK, "scan_fitted.npz")) as scan:
        points, faces = scan["points"].astype(float) + (0.0, 0.0, lift), scan["faces"]
    tree = BVHTree.FromPolygons([Vector(p) for p in points], faces.tolist(), all_triangles=True)
    cover = np.empty(len(made.data.vertices), dtype=np.float32)
    made.data.attributes["cover"].data.foreach_get("value", cover)
    at = places(made.data)
    normals = np.empty(len(at) * 3, dtype=np.float32)
    made.data.vertices.foreach_get("normal", normals)
    moved = 0
    for i, (p, n) in enumerate(zip(at, normals.reshape(-1, 3))):
        if cover[i] > 0:  # drawn in under the kit: left there
            continue
        near, normal, _, far = tree.find_nearest(Vector(p))
        if far < 0.012 and normal.dot(Vector(n)) > 0.4:
            at[i] = near
            moved += 1
    made.data.vertices.foreach_set("co", at.ravel())
    made.data.update()
    say("fine skin:", len(at), "points,", moved, "of them laid on the scan")
    return made


def lay():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(WORK, "athlete_dressed.blend"))
    rig, lift = bpy.data.objects["Athlete"], bpy.data.objects["Athlete"].location.z
    parts = [bpy.data.objects[name] for name in PARTS if name != "Hands"]
    by_name = {ob.name: ob for ob in parts}
    given = [bpy.data.objects[f"{name}_fine"] for name in KIT_PARTS]
    for ob in [ob for ob in bpy.data.objects if ob.type == "MESH" and ob not in parts + given]:
        bpy.data.objects.remove(ob)  # the hair, brows and eyes of the pack
    bpy.context.scene["lift"] = lift  # how far the soles raised it: `bare` is looked up without
    bpy.context.scene["height"] = lift + max(v.co.z for v in by_name["Body"].data.vertices)
    go_with_cloth(by_name["Body"], [by_name["Vest"], by_name["Shorts"]])
    shed_unseen(by_name["Body"], lift)
    stand_on_soles(rig, parts + given)
    assert "sock" in by_name["Shoes"].data.attributes  # mark_look needs it on the joined mesh
    for ob in given + [fine_skin(by_name["Body"], lift)]:
        ob.modifiers.clear()
        ob.parent, ob.matrix_world = None, Matrix.Identity(4)
    unwrap_panels(by_name["Vest"], -0.03)
    unwrap_panels(by_name["Shorts"], -0.012)
    for name, limit in CLOSE.items():
        before = triangles(by_name[name])
        cut_down(by_name[name], limit, held=(0.74, 0.62, 0.5) if name == "Body" else (0.0, 0.0, 0.0))
        say(name, before, "triangles cut to", triangles(by_name[name]))
    order = mark_zones(parts)
    skin = [z.value for z in by_name["Body"].data.attributes["zone"].data]
    say("skin:", {zone: skin.count(order.index(zone)) for zone in SKIN})
    bpy.ops.object.select_all(action="DESELECT")
    for ob in parts:
        ob.hide_render = False
        ob.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    mesh = parts[0]
    mesh.name = mesh.data.name = "Athlete_LOD0"
    clean_groups(mesh, rig)
    lay_out(mesh, order)
    say(mesh.name, triangles(mesh), "triangles,", len(mesh.data.vertices), "vertices")
    # where the atlas is used, and by which part: pictures.py fills the rest of it from there
    mesh.data.calc_loop_triangles()
    uv = np.empty(len(mesh.data.loops) * 2, dtype=np.float32)
    mesh.data.uv_layers["Atlas"].uv.foreach_get("vector", uv)
    corners = np.array([t.loops[:] for t in mesh.data.loop_triangles])
    zone = np.array([mesh.data.attributes["zone"].data[t.polygon_index].value for t in mesh.data.loop_triangles])
    np.savez(os.path.join(WORK, "atlas.npz"), corners=uv.reshape(-1, 2)[corners], zone=zone, zones=np.array(order))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, "athlete_laid.blend"))


def meshes():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(WORK, "athlete_laid.blend"))
    mesh, order, lift = bpy.data.objects["Athlete_LOD0"], list(ZONES), bpy.context.scene["lift"]
    for ob in [ob for ob in bpy.data.objects if ob.name.endswith("_fine")]:
        bpy.data.objects.remove(ob)
    one_material(mesh)
    bare = body_map()
    for ob in (mesh, lighter(mesh, order, "Athlete_LOD1", FAR), lighter(mesh, order, "Athlete_LOD2", LOW)):
        mark_look(ob, order, bare, lift)
        tidy(ob)
        say(ob.name, triangles(ob), "triangles,", len(ob.data.vertices), "vertices")
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, "athlete_final.blend"))


def main():
    args = script_args()
    if "--bake" in args:
        bake(args[args.index("--bake") + 1])
    elif "--meshes" in args:
        meshes()
    else:
        lay()


if __name__ == "__main__":
    main()
