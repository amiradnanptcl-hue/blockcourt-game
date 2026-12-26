# Reads one clip of the Mesh2Motion library (a .glb file with a skeleton and no body, unpacked by
# unpack.mjs first. CC0: see SOURCES.md) and answers the same questions as bvh.py does for a CMU take, in the same axes
# (Blender's: z up, the subject's front along -y) and in metres.
import json
import struct

import numpy as np
from mathutils import Matrix, Quaternion, Vector

FPS = 60
# That library names its bones as our athlete does. The CMU takes set the names the rest of the pipeline asks for.
NAMES = {"pelvis": "Hips", "spine_01": "LowerBack", "spine_02": "Spine", "spine_03": "Spine1", "neck_01": "Neck1", "head": "Head"}
for _side, _word in (("l", "Left"), ("r", "Right")):
    for _bone, _joint in (("clavicle", "Shoulder"), ("upperarm", "Arm"), ("lowerarm", "ForeArm"), ("hand", "Hand"), ("index_01", "HandIndex1"), ("thigh", "UpLeg"), ("calf", "Leg"), ("foot", "Foot"), ("ball", "ToeBase")):
        NAMES[f"{_bone}_{_side}"] = _word + _joint
KINDS = {5126: "<f4", 5123: "<u2", 5122: "<i2", 5121: "u1", 5120: "i1"}
WIDE = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}
UPRIGHT = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))  # the file has y up and looks along z


class Take:
    fps = FPS

    def __init__(self, doc, blob):
        self.nodes = doc["nodes"]
        self.above = {child: i for i, node in enumerate(self.nodes) for child in node.get("children", [])}
        self.order = sorted(range(len(self.nodes)), key=self.depth)
        clip = doc["animations"][0]

        def read(index):
            accessor = doc["accessors"][index]
            view = doc["bufferViews"][accessor["bufferView"]]
            wide = WIDE[accessor["type"]]
            assert "byteStride" not in view, "woven numbers"
            start = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
            raw = np.frombuffer(blob, dtype=KINDS[accessor["componentType"]], count=accessor["count"] * wide, offset=start).reshape(-1, wide)
            top = {5123: 65535, 5122: 32767, 5121: 255, 5120: 127}.get(accessor["componentType"]) if accessor.get("normalized") else None
            return raw.astype(float) / top if top else raw.astype(float)

        self.tracks = {}
        for channel in clip["channels"]:
            sampler = clip["samplers"][channel["sampler"]]
            assert sampler.get("interpolation", "LINEAR") in ("LINEAR", "STEP"), sampler
            self.tracks[(channel["target"]["node"], channel["target"]["path"])] = (read(sampler["input"])[:, 0], read(sampler["output"]))
        self.length = max(times[-1] for times, _ in self.tracks.values())
        rest = self.world(None)
        self.names = [node.get("name") for node in self.nodes]
        self.index = {NAMES[name]: i for i, name in enumerate(self.names) if name in NAMES}
        self.rest_turns = [m.to_quaternion() for m in rest]
        places = [m.translation.copy() for m in rest]
        self.offsets = [places[i] - places[self.above[i]] if i in self.above else places[i] for i in range(len(self.nodes))]

    def depth(self, i):
        return 1 + self.depth(self.above[i]) if i in self.above else 0

    def __len__(self):
        return int(self.length * FPS) + 1

    def value(self, node, path, time):
        times, values = self.tracks[(node, path)]
        k = int(np.clip(np.searchsorted(times, time) - 1, 0, max(len(times) - 2, 0)))
        if len(times) == 1:
            return values[0]
        u = float(np.clip((time - times[k]) / (times[k + 1] - times[k]), 0, 1))
        a, b = values[k], values[k + 1]
        if path == "rotation" and a.dot(b) < 0:
            b = -b
        return a * (1 - u) + b * u

    def world(self, time):
        out = [None] * len(self.nodes)
        for i in self.order:
            node = self.nodes[i]
            at = lambda path, default: self.value(i, path, time) if time is not None and (i, path) in self.tracks else node.get(path, default)
            x, y, z, w = at("rotation", [0, 0, 0, 1])
            local = Matrix.LocRotScale(Vector(at("translation", [0, 0, 0])), Quaternion((w, x, y, z)).normalized(), Vector(node.get("scale", [1, 1, 1])))
            out[i] = (out[self.above[i]] if i in self.above else UPRIGHT) @ local
        return out

    def pose(self, frame):
        world = self.world(frame / FPS)
        return [m.to_quaternion() @ rest.inverted() for m, rest in zip(world, self.rest_turns)], [m.translation.copy() for m in world]


def read_take(path):
    data = open(path, "rb").read()
    size = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20 : 20 + size])
    return Take(doc, data[28 + size :])
