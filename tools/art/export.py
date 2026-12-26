# Step 4 of the art pipeline: the athlete as one file. Blender writes the three meshes and the
# skeleton; this script then packs each point's numbers into bytes and adds the clips itself, so
# their size and layout are ours to choose: turns as 16 bit numbers, one track per bone that the
# capture moves. The players' heads are put on after it (heads/join.py), and that is what the game loads.
#
#   node tools/art/blender.mjs export.py
import json
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # Blender does not add a script's folder itself
from common import WORK, say
from glb import FLOAT, SHORT, add, held, pack_mesh, read_glb, write_glb
from kit import NUMBER_BACK, NUMBER_FRONT

OUT = os.path.join(WORK, "athlete_body.glb")  # without a head. heads/join.py puts the ten players' own on


def swizzle(v):
    """Blender has z up and looks along -y. The game has y up and the athlete looks along +z."""
    return (v[0], v[2], -v[1])


def pack(doc, blob):
    """Writes every number the meshes hold again, in as few bytes as it can (glb.py)."""
    was, bytes_was = {"accessors": doc["accessors"], "bufferViews": doc["bufferViews"]}, bytes(blob)
    read = lambda index: held(was, bytes_was, index)
    doc["accessors"], doc["bufferViews"] = [], []
    fresh = bytearray()
    for mesh in doc["meshes"]:
        mesh["primitives"] = [pack_mesh(doc, fresh, {**{name: read(i) for name, i in p["attributes"].items() }, "index": read(p["indices"])}) for p in mesh["primitives"]]
    for skin in doc["skins"]:
        skin["inverseBindMatrices"] = add(doc, fresh, read(skin["inverseBindMatrices"]), "MAT4", FLOAT)
    doc["extensionsUsed"] = doc["extensionsRequired"] = ["KHR_mesh_quantization"]
    return fresh


def times(a, b):
    """Quaternion product of two arrays, each row (w, x, y, z)."""
    aw, ax, ay, az = np.moveaxis(a, -1, 0)
    bw, bx, by, bz = np.moveaxis(b, -1, 0)
    return np.stack((aw * bw - ax * bx - ay * by - az * bz, aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw), axis=-1)


def spin(q, v):
    """The vectors v turned by the quaternion q (w, x, y, z)."""
    pure = np.concatenate((np.zeros(v.shape[:-1] + (1,)), v), axis=-1)
    inverse = q * np.array((1, -1, -1, -1))
    return times(times(np.broadcast_to(q, pure.shape), pure), np.broadcast_to(inverse, pure.shape))[..., 1:]


def drop_loose(ob):
    """Cutting a mesh down leaves points no face uses. They would still be sent to the phone."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(ob.data)
    bm.free()
    return len(loose)


def main():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(WORK, "athlete_rigged.blend"))
    motion = np.load(os.path.join(WORK, "motion.npz"))
    meta = json.load(open(os.path.join(WORK, "motion.json"), encoding="utf-8"))
    armature = bpy.data.objects["Athlete"]
    meshes = [bpy.data.objects[f"Athlete_LOD{n}"] for n in range(3)]
    for ob in meshes:
        say(ob.name, "loose points removed:", drop_loose(ob))
    for ob in bpy.data.objects:
        ob.hide_viewport = ob.hide_render = False
        ob.hide_set(False)
        ob.select_set(ob in meshes or ob == armature)
    bpy.context.view_layer.objects.active = armature
    armature.data.pose_position = "REST"
    raw = os.path.join(WORK, "athlete_raw.glb")
    bpy.ops.export_scene.gltf(
        filepath=raw, export_format="GLB", use_selection=True, export_yup=True, export_apply=False,
        export_animations=False, export_skins=True, export_all_influences=False, export_def_bones=False,
        export_morph=False, export_cameras=False, export_lights=False, export_extras=False,
        # attributes: what dresses each player (`_look`, from texture.py) goes out with the mesh
        export_texcoords=True, export_normals=True, export_tangents=False, export_attributes=True,
        export_image_format="NONE", export_rest_position_armature=True,
    )
    doc, blob = read_glb(raw)

    # the meshes carry no material of their own: the game gives them the kit texture
    for key in ("materials", "textures", "images", "samplers"):
        doc.pop(key, None)
    for mesh in doc["meshes"]:
        for primitive in mesh["primitives"]:
            primitive.pop("material", None)
    blob = pack(doc, blob)

    node_of = {node["name"]: i for i, node in enumerate(doc["nodes"])}
    bones = armature.data.bones
    rest_q, rest_t = {}, {}
    for bone in bones:
        node = doc["nodes"][node_of[bone.name]]
        local = bone.parent.matrix_local.inverted() @ bone.matrix_local if bone.parent else bone.matrix_local
        q, t = local.to_quaternion(), local.translation
        x, y, z, w = node.get("rotation", [0, 0, 0, 1])
        if bone.parent:
            # every clip below rests on this: Blender turns only the first bone to the game's axes, and stores
            # each bone under it exactly as Blender holds it, measured from its parent
            assert abs(float(np.dot((q.w, q.x, q.y, q.z), (w, x, y, z)))) > 0.9999, f"{bone.name} is not stored the way the clips assume"
            assert np.allclose(t, node.get("translation", [0, 0, 0]), atol=1e-4), f"{bone.name} is not where the clips assume"
        rest_q[bone.name], rest_t[bone.name] = np.array((w, x, y, z)), np.array(node.get("translation", [0, 0, 0]))

    # the fingers rest in a relaxed, ball-ready curl, so no clip has to carry them
    for name, curl in meta["curls"].items():
        q = times(rest_q[name], np.array(curl))
        doc["nodes"][node_of[name]]["rotation"] = [float(q[1]), float(q[2]), float(q[3]), float(q[0])]

    root_inverse = bones["Root"].matrix_local.inverted()
    doc["animations"] = []
    frames = 0
    for name, info in meta["clips"].items():
        turns, pelvis, ball = motion[f"{name}/turns"], motion[f"{name}/pelvis"], motion[f"{name}/ball"]
        n = len(turns)
        frames += n
        clock = add(doc, blob, (np.arange(n) / info["fps"]).astype(np.float32), "SCALAR", FLOAT, limits=True)
        samplers, channels = [], []

        def track(node, path, accessor):
            samplers.append({"input": clock, "output": accessor, "interpolation": "LINEAR"})
            channels.append({"sampler": len(samplers) - 1, "target": {"node": node_of[node], "path": path}})

        for k, bone in enumerate(meta["bones"]):
            basis = turns[:, k, :].astype(np.float64)
            local = times(np.broadcast_to(rest_q[bone], basis.shape), basis)
            local /= np.linalg.norm(local, axis=-1, keepdims=True)
            packed = np.round(np.stack((local[:, 1], local[:, 2], local[:, 3], local[:, 0]), axis=-1) * 32767).astype(np.int16)
            track(bone, "rotation", add(doc, blob, packed, "VEC4", SHORT, normalized=True))
        place = rest_t["pelvis"] + spin(rest_q["pelvis"], pelvis.astype(np.float64))
        track("pelvis", "translation", add(doc, blob, place.astype(np.float32), "VEC3", FLOAT))
        if not np.isnan(ball).all():
            for f in range(n):  # a frame with no ball keeps the last place it had
                if np.isnan(ball[f, 0]):
                    ball[f] = ball[f - 1] if f and not np.isnan(ball[f - 1, 0]) else ball[~np.isnan(ball[:, 0])][0]
            local = np.array([tuple(root_inverse @ Vector(p)) for p in ball.astype(np.float64)])
            track("ball", "translation", add(doc, blob, local.astype(np.float32), "VEC3", FLOAT))
        doc["animations"].append({"name": name, "samplers": samplers, "channels": channels})

    # what the game needs to know about the athlete and each clip, in the game's own axes:
    # x to the athlete's left, y up, z the way it faces
    def clip_info(info):
        out = {"take": info["take"], "kind": info["kind"], "duration": info["duration"], "feet": info["feet"]}
        if "speed" in info:
            out["speed"], out["velocity"] = info["speed"], [info["velocity"][0], -info["velocity"][1]]
        if "travel" in info:
            out["travel"] = [info["travel"][0], -info["travel"][1]]
        if info.get("jump"):
            out["jump"] = info["jump"]
        if "turn" in info:
            out["turn"], out["turned"] = info["turn"], info["turned"]
        if "ball" in info:
            ball = dict(info["ball"])
            if "release" in ball:
                ball["release"] = {**ball["release"], "from": [round(c, 3) for c in swizzle(ball["release"]["from"])]}
            out["ball"] = ball
        return out

    # how tall the athlete is, bald and in his shoes. The kit was measured before the soles were put under the feet.
    height, lift = bpy.context.scene["height"], bpy.context.scene["lift"]
    front, back = ({**place, "centre": round(place["centre"] + lift, 4)} for place in (NUMBER_FRONT, NUMBER_BACK))
    doc["asset"]["extras"] = {
        "height": round(height, 3),
        "grips": {side: meta["grips"][side] for side in "lr"},
        "lods": [ob.name for ob in meshes],
        # where the game draws a player's number, and how the digits on the sheet of prints (team_marks.py) are laid out
        "number": {"front": front, "back": back, **json.load(open(os.path.join(WORK, "digits.json")))},
        "clips": {name: clip_info(info) for name, info in meta["clips"].items()},
    }
    doc["asset"]["generator"] = "BlockCourt tools/art/export.py"
    write_glb(OUT, doc, blob)
    counts = {mesh["name"]: [doc["accessors"][p["attributes"]["POSITION"]]["count"] for p in mesh["primitives"]] for mesh in doc["meshes"]}
    triangles = {mesh["name"]: sum(doc["accessors"][p["indices"]]["count"] // 3 for p in mesh["primitives"]) for mesh in doc["meshes"]}
    say("wrote", OUT, f"{os.path.getsize(OUT) / 1024:.0f} KB,", len(doc["animations"]), "clips,", frames, "frames")
    say("points", counts, "triangles", triangles, "bones", len(doc["skins"][0]["joints"]), "skins", len(doc["skins"]))


if __name__ == "__main__":
    main()
