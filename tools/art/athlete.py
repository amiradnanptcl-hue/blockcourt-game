# Step 2 of the art pipeline: one athlete, made by MPFB from its sliders and the CC0 pack.
#
#   npm run art:athlete
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # Blender does not add a script's folder itself
from common import MPFB_MODULE, WORK, enable_mpfb, reset_scene, say, script_args, studio, turnaround, use_gpu_cycles

# The build: a tall, lean, strong young man. Sliders run 0 to 1.
BUILD = {
    "gender": 1.0,
    "age": 0.5,
    "muscle": 0.97,
    "weight": 0.5,
    "proportions": 0.72,
    "height": 0.86,
    "cupsize": 0.5,
    "firmness": 0.5,
    "race": {"asian": 0.1, "caucasian": 0.2, "african": 0.7},
}
# What a season of basketball adds to that build: shoulders, arms, back and calves. From 0 to 1, both sides alike.
SHAPE = {
    "torso/measure-shoulder-dist-incr": 0.45,
    "torso/torso-muscle-dorsi-incr": 0.5,
    "torso/torso-muscle-pectoral-incr": 0.35,
    "hip/hip-scale-horiz-decr": 0.25,
    "neck/neck-scale-horiz-incr": 0.35,
    "neck/neck-scale-depth-incr": 0.25,
    "arms/?-upperarm-shoulder-muscle-incr": 0.8,
    "arms/?-upperarm-muscle-incr": 0.8,
    "arms/?-lowerarm-muscle-incr": 0.6,
    "arms/?-lowerarm-scale-horiz-incr": 0.15,
    "legs/?-upperleg-muscle-incr": 0.35,
    "legs/?-lowerleg-muscle-incr": 0.75,
}
HEIGHT = 1.96  # metres
SKIN = "skins/young_african_male/young_african_male.mhmat"
EYES = "eyes/low-poly/low-poly.mhclo"
EYE_COLOUR = "eyes/materials/brown.mhmat"
HAIR = "hair/short01/short01.mhclo"
BROWS = "eyebrows/eyebrow001/eyebrow001.mhclo"
SHOES = "clothes/shoes05/shoes05.mhclo"


def services():
    from importlib import import_module

    names = ("humanservice.HumanService", "locationservice.LocationService", "targetservice.TargetService")
    found = {}
    for name in names:
        module, cls = name.split(".")
        found[cls] = getattr(import_module(f"{MPFB_MODULE}.services.{module}"), cls)
    return found


def body_height(body):
    """Head to floor, in metres, with the build's shape applied. Helper geometry is left out."""
    group = body.vertex_groups["body"].index
    mesh = body.data
    if mesh.shape_keys:  # sliders still live: read the shaped mesh (only safe while no modifier hides vertices)
        mesh = body.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    zs = [mesh.vertices[v.index].co.z for v in body.data.vertices if any(g.group == group for g in v.groups)]
    return max(zs) - min(zs)


def shape_up(targets, base, body, shape):
    for name, weight in shape.items():
        for side in "lr" if "?" in name else "-":
            targets.load_target(body, os.path.join(base, name.replace("?", side) + ".target.gz"), weight=weight)


def build_body():
    enable_mpfb()
    s = services()
    human, where, targets = s["HumanService"], s["LocationService"], s["TargetService"]
    data = where.get_user_data()
    # MPFB's height slider stops short of a basketball player. Build once to measure, then again at the size wanted.
    trial = human.create_human(mask_helpers=False, feet_on_ground=True, scale=0.1, macro_detail_dict=BUILD)
    scale = 0.1 * HEIGHT / body_height(trial)
    bpy.data.objects.remove(trial)
    body = human.create_human(mask_helpers=True, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=True, scale=scale, macro_detail_dict=BUILD)
    body.name = "Body"
    # before the skeleton goes in, so that its joints are where this body's are
    base = where.get_mpfb_data("targets")
    shape_up(targets, base, body, SHAPE)
    bpy.context.view_layer.update()
    rig = human.add_builtin_rig(body, "game_engine", import_weights=True)
    rig.name = "Athlete"
    human.set_character_skin(os.path.join(data, SKIN), body, skin_type="MAKESKIN", material_instances=False)
    parts = {}
    for kind, path, asset_type in (("eyes", EYES, "Eyes"), ("hair", HAIR, "Hair"), ("brows", BROWS, "Eyebrows"), ("shoes", SHOES, "Clothes")):
        parts[kind] = human.add_mhclo_asset(os.path.join(data, path), body, asset_type=asset_type, subdiv_levels=0, material_type="MAKESKIN")
        parts[kind].name = kind.capitalize()
    targets.bake_targets(body)  # the build becomes the mesh itself: no shape sliders left to carry
    return body, rig, parts


scene = reset_scene()
body, rig, parts = build_body()
bpy.context.view_layer.update()
height = body_height(body)
say("body", len(body.data.vertices), "vertices,", len(body.data.polygons), "faces, height", round(height, 3))
say("rig", len(rig.data.bones), "bones")
for kind, obj in parts.items():
    say(kind, len(obj.data.polygons), "faces")

os.makedirs(WORK, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, "athlete_sliders.blend"))  # anatomy.py makes athlete_body.blend of it
if "--render" in script_args():
    say("device", use_gpu_cycles(scene, 40))
    studio(scene)
    turnaround(scene, "probe_body", (0, 0, height / 2), 6.2, height * 0.55)
