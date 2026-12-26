# Renders what is in one of the pipeline's work files, from four sides, so it can be judged.
#
#   node tools/art/blender.mjs look.py -- athlete_body.blend head 0,-0.04,1.82 1.3
#
# Arguments: work file, name for the pictures, the point to look at, the camera's distance,
# then optionally --hide A,B (objects to leave out), --show A,B (ones the file keeps hidden),
# --size WxH, --lens mm, --samples n.
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # Blender does not add a script's folder itself
from common import WORK, script_args, studio, turnaround, use_gpu_cycles

args = script_args()
blend, name, centre, distance = args[0], args[1], tuple(float(c) for c in args[2].split(",")), float(args[3])


def option(flag, default):
    return args[args.index(flag) + 1] if flag in args else default


bpy.ops.wm.open_mainfile(filepath=os.path.join(WORK, blend))
scene = bpy.context.scene
for hidden in option("--hide", "").split(","):
    if hidden in bpy.data.objects:
        bpy.data.objects[hidden].hide_render = True
for shown in option("--show", "").split(","):
    if shown in bpy.data.objects:
        bpy.data.objects[shown].hide_render = False
size = tuple(int(n) for n in option("--size", "540x780").split("x"))
use_gpu_cycles(scene, int(option("--samples", "40")))
if not any(o.type == "LIGHT" for o in scene.objects):
    studio(scene)
turnaround(scene, name, centre, distance, centre[2] + float(option("--rise", "0.12")) * distance, size=size, lens=float(option("--lens", "70")))
