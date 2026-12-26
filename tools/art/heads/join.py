# Step 5 for the heads, and the last: puts all ten on the athlete and writes the file the game loads.
# The body is what export.py left, without the plain head it was modelled with. Every head hangs on
# the same skeleton and is sewn to the same ring of points round the foot of the neck. A player
# draws the body and one head of the ten (src/render/look.ts). Each head brings two small pictures,
# written here as well: its colours, and which way its surface leans with how dull it is.
#
#   assets-src/heads/venv/Scripts/python tools/art/heads/join.py     writes public/models/athlete3.glb and head_0.webp to head_9_lie.webp
import os

import numpy as np
from PIL import Image

import neck
from express import NAMES as LOOKS, REACH
from shared import ATHLETE, PUBLIC, WORK, say

from glb import add, held, pack_mesh, read_glb, write_glb

HEADS = 10
OUT = os.path.join(PUBLIC, "athlete3.glb")
NAMES = ("POSITION", "NORMAL", "TEXCOORD_0", "JOINTS_0", "WEIGHTS_0", "_LOOK")
FEELS = tuple(f"_FEEL_{k}" for k in range(len(LOOKS)))  # only the close mesh has a face that moves: from further off nobody can see it


def main():
    doc, blob = read_glb(os.path.join(ATHLETE, "athlete_body.glb"))
    levels, bones = neck.bodies(os.path.join(ATHLETE, "athlete_raw.glb"))
    assert bones == [doc["nodes"][j]["name"] for j in doc["skins"][0]["joints"]], "the two files name the bones in another order"
    heads = [np.load(os.path.join(WORK, f"p{n}_face.npz")) for n in range(HEADS)]
    old, old_blob = {"accessors": doc["accessors"], "bufferViews": doc["bufferViews"]}, bytes(blob)
    doc["accessors"], doc["bufferViews"] = [], []
    fresh, moved = bytearray(), {}

    def again(index):
        """An accessor carried over as it is. Many share one: it is written once."""
        if index not in moved:
            a = old["accessors"][index]
            moved[index] = add(doc, fresh, held(old, old_blob, index), a["type"], a["componentType"], a.get("normalized", False), "min" in a)
        return moved[index]

    counts = {}
    for level, mesh in enumerate(sorted(doc["meshes"], key=lambda m: m["name"])):
        rest, skin = levels[level]
        parts = [neck.join(rest, neck.cut(skin, 0.0))]
        for head in heads:
            parts.append({**{name: head[f"{name}_{level}"] for name in NAMES}, "index": head[f"index_{level}"]})
        names = (*NAMES, "index")
        if level == 0:
            names += FEELS
            parts[0] |= {name: np.tile((0.0, 0.0, 0.0, 1.0), (len(parts[0]["POSITION"]), 1)) for name in FEELS}
            for part, head in zip(parts[1:], heads):
                part |= {name: head[name] for name in FEELS}
        whole = neck.join(*[{name: part[name] for name in names} for part in parts])
        mesh["primitives"] = [pack_mesh(doc, fresh, whole)]
        counts[mesh["name"]] = f"body {len(parts[0]['index'])} triangles, heads {min(len(p['index']) for p in parts[1:])} to {max(len(p['index']) for p in parts[1:])}, {len(whole['POSITION'])} points in all"
    for skin in doc["skins"]:
        skin["inverseBindMatrices"] = again(skin["inverseBindMatrices"])
    for clip in doc["animations"]:
        for sampler in clip["samplers"]:
            sampler["input"], sampler["output"] = again(sampler["input"]), again(sampler["output"])
    notes = doc["asset"]["extras"]
    # what turns the body's painted skin into each man's own (src/render/shirt.ts)
    notes["heads"] = [{"tone": [round(float(t), 4) for t in head["tone"]]} for head in heads]
    # and how far, in metres, the whole of each thing a face does takes a point: a shout, a smile, a let-down and a blink
    notes["feels"] = list(REACH)
    doc["asset"]["generator"] = "BlockCourt tools/art/heads/join.py"
    write_glb(OUT, doc, fresh)
    for name, count in counts.items():
        say(name, count)
    say("wrote", OUT, f"{os.path.getsize(OUT) / 1024:.0f} KB")
    pictures = 0
    for n in range(HEADS):
        colour, lie = os.path.join(PUBLIC, f"head_{n}.webp"), os.path.join(PUBLIC, f"head_{n}_lie.webp")
        Image.open(os.path.join(WORK, f"p{n}_colour.png")).save(colour, quality=88, method=6)
        Image.open(os.path.join(WORK, f"p{n}_lie.png")).save(lie, quality=84, method=6)
        pictures += os.path.getsize(colour) + os.path.getsize(lie)
        say(f"head {n}", f"{os.path.getsize(colour) / 1024:.0f} KB and {os.path.getsize(lie) / 1024:.0f} KB")
    say("pictures", f"{pictures / 1024:.0f} KB")


if __name__ == "__main__":
    main()
