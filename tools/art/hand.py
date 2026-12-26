# The gloved hand that points at things in the Demo: the athlete's own right hand, posed, dressed in a
# glove and lit in the game's colours. hand_picture.py makes the small picture the page shows of it.
#
#   npm run art:hand
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # Blender does not add a script's folder itself
from common import WORK, look_at, say, script_args, use_gpu_cycles

QUICK = "--quick" in script_args()
OUT = os.path.join(WORK, "hand.png")

bpy.ops.wm.open_mainfile(filepath=os.path.join(WORK, "athlete_body.blend"))
scene = bpy.context.scene
rig, body = bpy.data.objects["Athlete"], bpy.data.objects["Body"]
bones = rig.data.bones


def joint(name):
    return Vector(bones[f"{name}_r"].head_local)


# ---- The hand's own directions: along the fingers, across to the little finger, and out of its back -------

wrist = joint("hand")
along = (joint("middle_01") - wrist).normalized()
across = joint("pinky_01") - joint("index_01")
across = (across - along * across.dot(along)).normalized()
back = across.cross(along).normalized()

# ---- The pose ----------------------------------------------------------------------------------------------


def turn(name, axis, degrees):
    """Turns a joint, and everything after it, about an axis through it."""
    bone = rig.pose.bones[f"{name}_r"]
    before = bone.matrix.copy()
    at = Matrix.Translation(before.translation)
    bone.matrix = at @ Matrix.Rotation(math.radians(degrees), 4, axis) @ at.inverted() @ before
    bpy.context.view_layer.update()


curl = back.cross(along).normalized()  # turning about this takes a finger towards the palm
THUMB = (("thumb_01", back, -9), ("thumb_01", along, -6), ("thumb_02", back, -9), ("thumb_03", back, -13))
# One finger straight, a little bent back as a pointing finger is, and the rest folded away.
for finger, bends, lean in (("index", (-6, 3, 2), -9), ("middle", (70, 88, 50), -3), ("ring", (76, 90, 52), 7), ("pinky", (80, 88, 50), 17)):
    # The knuckles are in a row, so each finger folds straight down from its own.
    turn(f"{finger}_01", back, lean)
    for k, bend in enumerate(bends):
        turn(f"{finger}_0{k + 1}", curl, bend)
# The thumb lies along the side, a little away from it, where it can be seen for what it is.
for name, axis, bend in THUMB:
    turn(name, axis, bend)

# ---- The shape ---------------------------------------------------------------------------------------------

skin = body.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
points = np.array([v.co[:] for v in skin.vertices])
faces = [tuple(p.vertices) for p in skin.polygons]
frame = np.array([across[:], (-back)[:], along[:]])  # x across, y away from whoever looks, z up the finger
points = (points - np.array(wrist[:])) @ frame.T
knuckles = [Vector(frame @ np.array((joint(f"{name}_01") - wrist)[:])) for name in ("index", "middle", "ring", "pinky")]
near = (np.linalg.norm(points[:, :2], axis=1) < 0.12) & (points[:, 2] > -0.05) & (points[:, 2] < 0.3)
faces = [f for f in faces if all(near[i] for i in f)]
used = sorted({i for f in faces for i in f})
renumber = {old: new for new, old in enumerate(used)}
mesh = bpy.data.meshes.new("Hand")
mesh.from_pydata(points[used].tolist(), [], [tuple(renumber[i] for i in f) for f in faces])
mesh.update()
# The cut through the forearm is closed, so that there is an inside and an outside.
bm = bmesh.new()
bm.from_mesh(mesh)
rim = [e for e in bm.edges if e.is_boundary]
say("open edges at the cut:", len(rim))
bmesh.ops.holes_fill(bm, edges=rim, sides=0)
bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(mesh)
bm.free()
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob)
hand = bpy.data.objects.new("Hand", mesh)
scene.collection.objects.link(hand)
bpy.context.view_layer.objects.active = hand
hand.select_set(True)


def apply(kind, **settings):
    modifier = hand.modifiers.new(kind, kind)
    for key, value in settings.items():
        setattr(modifier, key, value)
    bpy.ops.object.modifier_apply(modifier=modifier.name)


apply("SUBSURF", levels=2)
apply("DISPLACE", strength=0.0022, mid_level=0.0)  # cloth has a thickness
apply("REMESH", mode="VOXEL", voxel_size=0.0016 if QUICK else 0.0011)
apply("SMOOTH", factor=0.5, iterations=8 if QUICK else 16)  # no nails, no veins, no knuckle lines
for p in hand.data.polygons:
    p.use_smooth = True
co = np.array([v.co[:] for v in hand.data.vertices])
say("hand", len(co), "points, from", co.min(axis=0).round(3), "to", co.max(axis=0).round(3))
tip = Vector(co[co[:, 2].argmax()])
say("fingertip", [round(x, 4) for x in tip])

# ---- What it is made of ------------------------------------------------------------------------------------


def linear(hex_colour):
    """A colour as the page writes it, in the light Blender works in."""
    c = [int(hex_colour[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return (*[x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c], 1)


def cloth(name, colour, roughness, sheen=0.0, weave=0.0):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    shader = nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = linear(colour)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Sheen Weight"].default_value = sheen
    if weave:
        noise, bump = nodes.new("ShaderNodeTexNoise"), nodes.new("ShaderNodeBump")
        noise.inputs["Scale"].default_value = 900
        bump.inputs["Strength"].default_value = weave
        bump.inputs["Distance"].default_value = 0.0004
        links.new(noise.outputs["Fac"], bump.inputs["Height"])
        links.new(bump.outputs["Normal"], shader.inputs["Normal"])
    return material


satin = cloth("Glove", "#fbf9ff", 0.42, sheen=0.35, weave=0.25)
hand.data.materials.append(satin)

# Three seams down the back, as on the gloves of a band or a butler.
thread = cloth("Seam", "#8f7ad6", 0.6)
for left, right, long in zip(knuckles, knuckles[1:], (0.92, 1.0, 0.88)):
    top = (left + right) / 2
    seam = bpy.data.curves.new("Seam", "CURVE")
    seam.dimensions, seam.bevel_depth, seam.bevel_resolution = "3D", 0.0015, 4
    line = seam.splines.new("NURBS")
    line.use_endpoint_u = True
    steps = 10
    spots = []
    for k in range(steps):
        share = k / (steps - 1)
        z = top.z - 0.004 - share * 0.046 * long
        x = top.x * (1 - 0.32 * share)
        hit, where, normal, _ = hand.ray_cast((x, -1, z), (0, 1, 0))
        if hit:
            spots.append(where + normal * 0.0003)
    line.points.add(len(spots) - 1)
    for point, spot, radius in zip(line.points, spots, np.sin(np.linspace(0.35, math.pi - 0.12, len(spots)))):
        point.co, point.radius = (*spot, 1), max(0.25, radius)
    ob = bpy.data.objects.new("Seam", seam)
    seam.materials.append(thread)
    scene.collection.objects.link(ob)

# ---- The cuff ----------------------------------------------------------------------------------------------

ring = co[(co[:, 2] > -0.03) & (co[:, 2] < -0.015)]
middle, half = (ring.max(axis=0) + ring.min(axis=0)) / 2, (ring.max(axis=0) - ring.min(axis=0)) / 2
#            how far down the arm, how wide, and how thick a roll it makes there
PROFILE = ((0.002, 1.03), (0.0055, 1.12), (0.004, 1.2), (-0.002, 1.2), (-0.006, 1.13), (-0.02, 1.15), (-0.04, 1.25), (-0.058, 1.4), (-0.063, 1.5), (-0.07, 1.53), (-0.0745, 1.46), (-0.073, 1.36), (-0.06, 1.25), (-0.03, 1.08))
around = 64
rows = []
for z, wide in PROFILE:
    grow = (wide - 1) * half[0]
    rows.append([(middle[0] + (half[0] + grow) * math.cos(a), middle[1] + (half[1] + grow) * math.sin(a), z) for a in np.linspace(0, math.tau, around, endpoint=False)])
cuff_mesh = bpy.data.meshes.new("Cuff")
cuff_mesh.from_pydata(
    [p for row in rows for p in row],
    [],
    [(r * around + k, r * around + (k + 1) % around, (r + 1) * around + (k + 1) % around, (r + 1) * around + k) for r in range(len(rows) - 1) for k in range(around)],
)
cuff = bpy.data.objects.new("Cuff", cuff_mesh)
scene.collection.objects.link(cuff)
bpy.context.view_layer.objects.active = cuff
modifier = cuff.modifiers.new("Round", "SUBSURF")
modifier.levels = modifier.render_levels = 2
for p in cuff_mesh.polygons:
    p.use_smooth = True
gold = cloth("Cuff", "#ffb51f", 0.36, sheen=0.2)
nodes, links = gold.node_tree.nodes, gold.node_tree.links
# Gold at the wrist and pink at the hem, like everything else that is lit in this game.
geometry, split, ramp = nodes.new("ShaderNodeNewGeometry"), nodes.new("ShaderNodeSeparateXYZ"), nodes.new("ShaderNodeValToRGB")
span = nodes.new("ShaderNodeMapRange")
span.inputs["From Min"].default_value, span.inputs["From Max"].default_value = -0.072, 0.002
ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = linear("#ff2a86"), linear("#ffd21f")
ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.12, 0.86
ramp.color_ramp.elements.new(0.45).color = linear("#ff8a1c")
links.new(geometry.outputs["Position"], split.inputs["Vector"])
links.new(split.outputs["Z"], span.inputs["Value"])
links.new(span.outputs["Result"], ramp.inputs["Fac"])
links.new(ramp.outputs["Color"], nodes["Principled BSDF"].inputs["Base Color"])
cuff_mesh.materials.append(gold)

# ---- The light and the picture -----------------------------------------------------------------------------


def lamp(name, at, colour, power, size):
    data = bpy.data.lights.new(name, "AREA")
    data.energy, data.color, data.size = power, colour, size
    ob = bpy.data.objects.new(name, data)
    scene.collection.objects.link(ob)
    ob.location = at
    look_at(ob, (0, 0, 0.09))
    return ob


world = bpy.data.worlds.new("World")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.32, 0.28, 0.52, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.42
lamp("Key", (-0.35, -0.55, 0.55), (1.0, 0.96, 0.9), 6.2, 0.3)
lamp("Pink", (0.5, 0.15, 0.2), (1.0, 0.16, 0.5), 4.4, 0.25)
lamp("Violet", (-0.45, 0.25, -0.1), (0.4, 0.2, 1.0), 5, 0.3)

camera = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
scene.collection.objects.link(camera)
scene.camera = camera
camera.data.lens = 85
camera.location = (-0.17, -0.68, 0.19)
look_at(camera, (-0.004, 0, 0.066))
scene.render.film_transparent = True
scene.view_settings.view_transform = "Standard"
scene.render.resolution_x, scene.render.resolution_y = (320, 480) if QUICK else (640, 960)
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
say("device", use_gpu_cycles(scene, 24 if QUICK else 160))
scene.render.filepath = OUT
bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, "hand.blend"))
