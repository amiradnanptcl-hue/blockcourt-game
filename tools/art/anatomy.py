# Step 2b of the art pipeline: a real man's shape. MPFB's sliders give the athlete a skeleton, a skin and
# clothes that fit, but its muscles are only hinted at, and its waist was narrower than that of a man 27 cm
# shorter. Blender Studio's realistic male body (CC0) is made from a scan. Here our body is posed as that
# man stands, bone by bone, pulled on to him, and brought back to the athlete's own skeleton: long legs and
# arms, with his shoulders, his waist, his elbows and his knees. The points stay the same points, so the
# skeleton, the paint and the kit go on fitting. Hands, feet and the neck above the collar keep their shape:
# the heads and the shoes are fitted to those.
#
#   node tools/art/blender.mjs anatomy.py [-- --render]    work/athlete_sliders.blend -> work/athlete_body.blend, scan_fitted.npz
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # Blender does not add a script's folder itself
from common import SOURCES, WORK, need_file, say, script_args, studio, turnaround, use_gpu_cycles

BUNDLE = os.path.join(SOURCES, "basemesh", "v1.4.1", "human_base_meshes_bundle.blend")
BUNDLE_SHA = "3c121505651140ceb4d69fd1d8923f7788ffadd81672f5be14845a5f2c75c137"
SCAN = "GEO-body_male_realistic"

# Where the man in the scan has the joints that our skeleton has, on his left, in metres. Measured on slices of him.
HIS = {
    "shoulder": (0.168, 0.002, 1.326), "elbow": (0.298, 0.008, 1.078), "wrist": (0.374, -0.064, 0.877),
    "hip": (0.095, -0.010, 0.850), "knee": (0.127, -0.008, 0.475), "ankle": (0.170, 0.055, 0.080),
}
OURS = {"shoulder": "upperarm", "elbow": "lowerarm", "wrist": "hand", "hip": "thigh", "knee": "calf", "ankle": "foot"}
# How much thicker than him the athlete is, along each limb from one end to the other. He is 1.69 m and the athlete 1.96 m:
# joints grow with height, and the muscles of a runner less. Then how far his forearm and his shin are turned against ours, in degrees.
THICK = {
    "upperarm": ((0.0, 1.06), (0.5, 1.09), (1.0, 1.10)),
    "lowerarm": ((0.0, 1.10), (0.3, 1.06), (1.0, 1.10)),
    "thigh": ((0.0, 1.04), (0.7, 1.08), (1.0, 1.12)),
    "calf": ((0.0, 1.12), (0.3, 1.07), (0.75, 1.08), (1.0, 1.12)),
}
TURNED = {"upperarm": 0.0, "lowerarm": 0.0, "thigh": 0.0, "calf": -16.0}
# The trunk, by height on ours: how high the same place is on him, how much broader and deeper ours is, and how far further back ours stands.
TRUNK = {
    "height": ((0.90, 0.665), (0.996, 0.756), (1.30, 1.050), (1.597, 1.326), (1.66, 1.386), (1.73, 1.455)),
    "broad": ((0.95, 1.05), (1.10, 1.06), (1.30, 1.07), (1.42, 1.09), (1.52, 1.16), (1.60, 1.25), (1.73, 1.25)),
    "deep": ((0.95, 1.00), (1.15, 1.03), (1.30, 1.05), (1.45, 0.99), (1.73, 0.99)),
    "back": ((0.95, -0.013), (1.15, -0.010), (1.35, -0.007), (1.48, -0.014), (1.60, -0.022)),
}
MIDDLE = -0.012  # his centre line, front to back
# What keeps its own shape: hands, feet, and all above the collar
KEEP_HAND = ("hand", "thumb", "index", "middle", "ring", "pinky")
COLLAR, NECK = 1.625, 1.685
SOCK, SHIN = 0.215, 0.30
ROUNDS = (60, 40, 30, 20, 14, 10, 7, 5, 4, 3, 2, 2, 1, 1)  # how widely each pull is evened out over the skin


def table(rows, x, onwards=False):
    """Reads between the rows. Past the ends it keeps the last value, or goes on as it was going."""
    at, value = (np.array(column, float) for column in zip(*rows))
    out = np.interp(x, at, value)
    if onwards:
        out = np.where(x < at[0], value[0] + (x - at[0]) * (value[1] - value[0]) / (at[1] - at[0]), out)
        out = np.where(x > at[-1], value[-1] + (x - at[-1]) * (value[-1] - value[-2]) / (at[-1] - at[-2]), out)
    return out


def smooth(t):
    t = np.clip(t, 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def spin(v, axis, angle):
    """Rows of v turned about one axis, each by its own angle."""
    c, s = np.cos(angle)[:, None], np.sin(angle)[:, None]
    return v * c + np.cross(np.broadcast_to(axis, v.shape), v) * s + axis * (v @ axis)[:, None] * (1.0 - c)


class Limb:
    """From our bone to his: along it by its length, across it by how thick it is, and turned the way his is."""

    def __init__(self, bone, ours, his, hint_ours, hint_his):
        self.a, self.b, self.c, self.d = (np.array(p, float) for p in (*ours, *his))
        self.bone = bone
        self.along, self.own = self.b - self.a, self.d - self.c
        frame = lambda way, hint: np.stack((unit(way), unit(hint - unit(way) * (hint @ unit(way))), unit(np.cross(way, hint))), axis=1)
        self.turn = frame(self.own, np.array(hint_his, float)) @ frame(self.along, np.array(hint_ours, float)).T
        self.length = float(np.linalg.norm(self.along))

    def __call__(self, p):
        way = unit(self.along)
        t = (p - self.a) @ way / self.length
        across = (p - self.a) - way * ((p - self.a) @ way)[:, None]
        out = across @ self.turn.T / table(THICK[self.bone], t)[:, None]
        if TURNED[self.bone]:
            out = spin(out, unit(self.own), np.radians(TURNED[self.bone]) * smooth(t))
        return self.c + self.own * t[:, None] + out


def trunk(p):
    z = p[:, 2]
    return np.stack((p[:, 0] / table(TRUNK["broad"], z), (p[:, 1] - table(TRUNK["back"], z) - MIDDLE) / table(TRUNK["deep"], z) + MIDDLE, table(TRUNK["height"], z, onwards=True)), axis=1)


def limbs(rig):
    """The transforms of the arms and legs, for the athlete's left. His right is the same in a mirror."""
    at = {name: np.array(rig.data.bones[f"{bone}_l"].head_local[:]) for name, bone in OURS.items()}
    his = {name: np.array(p) for name, p in HIS.items()}
    hinge = lambda j: np.cross(j["elbow"] - j["shoulder"], j["wrist"] - j["elbow"])  # what the elbow bends about
    ahead = np.array((0.0, -1.0, 0.0))
    made = {}
    for bone, a, b, ours, theirs in (("upperarm", "shoulder", "elbow", hinge(at), hinge(his)), ("lowerarm", "elbow", "wrist", hinge(at), hinge(his)), ("thigh", "hip", "knee", ahead, ahead), ("calf", "knee", "ankle", ahead, ahead)):
        made[bone] = Limb(bone, (at[a], at[b]), (his[a], his[b]), ours, theirs)
    return made


def numbers(mesh):
    points = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
    mesh.vertices.foreach_get("co", points)
    mesh.calc_loop_triangles()
    faces = np.empty(len(mesh.loop_triangles) * 3, dtype=np.int32)
    mesh.loop_triangles.foreach_get("vertices", faces)
    return points.reshape(-1, 3).astype(float), faces.reshape(-1, 3)


def weights(body, rig):
    """How much of each point hangs on each limb, and on the trunk."""
    names = {g.index: g.name for g in body.vertex_groups}
    bones = {b.name for b in rig.data.bones}
    kinds = ("trunk", "upperarm", "lowerarm", "thigh", "calf")
    out, hand = np.zeros((len(body.data.vertices), len(kinds))), np.zeros(len(body.data.vertices))
    for v in body.data.vertices:
        for g in v.groups:
            name = names[g.group]
            if name not in bones:
                continue
            part = name.rsplit("_", 1)[0]
            if part.startswith(KEEP_HAND):
                hand[v.index] += g.weight
                part = "lowerarm"
            elif part in ("foot", "ball"):
                part = "calf"
            out[v.index, kinds.index(part) if part in kinds else 0] += g.weight
    total = out.sum(axis=1, keepdims=True)
    return np.where(total > 1e-6, out / np.maximum(total, 1e-6), np.eye(len(kinds))[0]), hand


def to_him(points, share, made):
    """Our points where they would be on him: each is carried by the bones it hangs on."""
    side = np.where(points[:, :1] < 0, -1.0, 1.0) * np.array((1.0, 0.0, 0.0)) + np.array((0.0, 1.0, 1.0))
    p = points * side
    out = trunk(p) * share[:, :1]
    for k, bone in enumerate(("upperarm", "lowerarm", "thigh", "calf"), 1):
        out += made[bone](p) * share[:, k : k + 1]
    return out * side


def slopes(points, share, made, step=1e-3):
    """How `to_him` stretches space round each point, as a matrix."""
    out = np.empty((len(points), 3, 3))
    for k in range(3):
        d = np.zeros(3)
        d[k] = step
        out[:, :, k] = (to_him(points + d, share, made) - to_him(points - d, share, made)) / (2 * step)
    return out


def facing(points, faces):
    n = np.cross(points[faces[:, 1]] - points[faces[:, 0]], points[faces[:, 2]] - points[faces[:, 0]])
    out = np.zeros_like(points)
    for k in range(3):
        np.add.at(out, faces[:, k], n)
    return unit(out)


class Skin:
    """Averages anything held on the points of a mesh with what its neighbours hold."""

    def __init__(self, count, faces):
        pairs = np.concatenate((faces[:, (0, 1)], faces[:, (1, 2)], faces[:, (2, 0)]))
        pairs = np.unique(np.sort(pairs, axis=1), axis=0)
        self.a, self.b = np.concatenate((pairs[:, 0], pairs[:, 1])), np.concatenate((pairs[:, 1], pairs[:, 0]))
        self.count = np.maximum(np.bincount(self.a, minlength=count), 1)

    def even(self, values, sure, times):
        """`sure` says whose value counts: the others take theirs from round them."""
        v, w = values * sure[:, None], sure.astype(float)
        for _ in range(times):
            total, much = np.zeros_like(v), np.zeros_like(w)
            for k in range(3):
                total[:, k] = np.bincount(self.a, v[self.b, k], minlength=len(v))
            much = np.bincount(self.a, w[self.b], minlength=len(w))
            v, w = (v + total) / (1 + self.count)[:, None], (w + much) / (1 + self.count)
        return v / np.maximum(w, 1e-6)[:, None]


def read_scan(level):
    """The man in the scan, at one of the finenesses he was sculpted in. Kept, because he is slow to load."""
    kept = os.path.join(WORK, f"scan_{level}.npz")
    if not os.path.isfile(kept):
        need_file(BUNDLE, BUNDLE_SHA)
        with bpy.data.libraries.load(BUNDLE, link=False) as (_, wanted):
            wanted.objects = [SCAN]
        ob = wanted.objects[0]
        bpy.context.scene.collection.objects.link(ob)
        for modifier in ob.modifiers:
            modifier.levels = modifier.render_levels = level
        bpy.context.view_layer.update()
        points, faces = numbers(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).data)
        np.savez(kept, points=points.astype(np.float32), faces=faces)
        bpy.data.objects.remove(ob)
    with np.load(kept) as found:
        return found["points"].astype(float), found["faces"]


def tree_of(points, faces):
    return BVHTree.FromPolygons([Vector(p) for p in points], faces.tolist(), all_triangles=True)


def pull(on, faces, him, rounds=ROUNDS):
    """Draws the points on to him, a little more closely each time. Only on to what faces the same way."""
    skin, points = Skin(len(on), faces), on.copy()
    for times in rounds:
        out, move, sure = facing(points, faces), np.zeros_like(points), np.zeros(len(points), bool)
        for i, p in enumerate(points):
            near, normal, _, far = him.find_nearest(Vector(p))
            if near is not None and far < 0.09 and normal.dot(Vector(out[i])) > 0.25:
                move[i], sure[i] = np.array(near) - p, True
        points += skin.even(move, sure, times)
    left = np.linalg.norm(move, axis=1)[sure]
    say("on to him: half of the points within", round(float(np.median(left)) * 1000, 2), "mm, nearly all within", round(float(np.percentile(left, 97)) * 1000, 1), "mm;", int((~sure).sum()), "of", len(sure), "found nothing")
    return points


def carry(points, near_points, moves, reach=6):
    """Moves points by what the nearest of others moved."""
    tree = KDTree(len(near_points))
    for i, p in enumerate(near_points):
        tree.insert(Vector(p), i)
    tree.balance()
    out = np.zeros_like(points)
    for i, p in enumerate(points):
        found = tree.find_n(Vector(p), reach)
        w = np.array([1.0 / (far * far + 1e-8) for _, _, far in found])
        out[i] = (moves[[k for _, k, _ in found]] * w[:, None]).sum(axis=0) / w.sum()
    return out


def finer_places(polygons, places, levels):
    """The same mesh in other places, every face cut in four `levels` times and rounded. The new points come in the same order each time."""
    mesh = bpy.data.meshes.new("Finer")
    mesh.from_pydata(places.tolist(), [], polygons)
    ob = bpy.data.objects.new("Finer", mesh)
    bpy.context.scene.collection.objects.link(ob)
    cut = ob.modifiers.new("Cut", "SUBSURF")
    cut.levels = cut.render_levels = levels
    bpy.context.view_layer.update()
    out = numbers(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).data)
    bpy.data.objects.remove(ob)
    return out


def fine_skin(polygons, on_him, now, back, let, levels=2):
    """The athlete's skin with all that the scan has of tendons, veins and folds: where the bakes read the fine shape
    from (texture.py). Our own mesh, cut finer, is laid on the man as he was sculpted, and what that moves each point
    by is brought back to where the athlete has it."""
    skin, faces = finer_places(polygons, now, levels)
    laid, _ = finer_places(polygons, on_him, levels)
    turn = np.concatenate([finer_places(polygons, back[:, :, k], levels)[0][:, :, None] for k in range(3)], axis=2)
    much = finer_places(polygons, np.repeat(let[:, None], 3, axis=1), levels)[0][:, 0]
    him, out = tree_of(*read_scan(3)), facing(laid, faces)
    move = np.zeros_like(skin)
    for i in np.flatnonzero(much > 0.01):
        near, normal, _, far = him.find_nearest(Vector(laid[i]))
        if near is not None and far < 0.006 and normal.dot(Vector(out[i])) > 0.4:
            move[i] = np.array(near) - laid[i]
    skin += np.einsum("nij,nj->ni", turn, move) * much[:, None]
    say("fine skin:", len(skin), "points, the scan moves the most a point by", round(float(np.linalg.norm(move, axis=1).max()) * 1000, 1), "mm")
    return skin, faces


def main():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(WORK, "athlete_sliders.blend"))
    body, rig = bpy.data.objects["Body"], bpy.data.objects["Athlete"]
    every, faces = numbers(body.data)
    held, hands = weights(body, rig)
    group = lambda name: np.array([any(g.group == body.vertex_groups[name].index for g in v.groups) for v in body.data.vertices])
    bare, tights = group("body"), group("helper-tights")
    index = np.full(len(every), -1)
    index[bare] = np.arange(bare.sum())
    own = index[faces[bare[faces].all(axis=1)]]
    points, share = every[bare], held[bare]
    made = limbs(rig)

    scan, scan_faces = read_scan(2)
    start = to_him(points, share, made)
    on_him = pull(start, own, tree_of(scan, scan_faces))
    back = np.linalg.inv(slopes(points, share, made))
    moved = np.einsum("nij,nj->ni", back, on_him - start)
    # hands, feet and neck stay as they are, and the change fades out towards them
    x, z = points[:, 0], points[:, 2]
    let = (1.0 - smooth((hands[bare] - 0.05) / 0.6)) * smooth((z - SOCK) / (SHIN - SOCK)) * np.where(np.abs(x) < 0.17, 1.0 - smooth((z - COLLAR) / (NECK - COLLAR)), 1.0)
    let *= smooth((np.hypot(x / 0.08, (z - 0.985) / 0.085) - 0.7) / 0.6)  # and between the legs, so that the shorts hang plainly
    now = points + moved * let[:, None]
    say("skin moved by", round(float(np.linalg.norm(now - points, axis=1).mean()) * 1000, 1), "mm on average, most", round(float(np.linalg.norm(now - points, axis=1).max()) * 1000, 1))
    after = every.copy()
    after[bare] = now
    after[tights] = every[tights] + carry(every[tights], points, now - points)
    body.data.vertices.foreach_set("co", after.astype(np.float32).ravel())
    body.data.update()

    polygons = [tuple(index[list(p.vertices)]) for p in body.data.polygons if bare[list(p.vertices)].all()]
    fine, fine_faces = fine_skin(polygons, on_him, now, back, let)
    np.savez(os.path.join(WORK, "scan_fitted.npz"), points=fine.astype(np.float32), faces=fine_faces)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, "athlete_body.blend"))
    if "--render" in script_args():
        say("device", use_gpu_cycles(bpy.context.scene, 40))
        studio(bpy.context.scene)
        turnaround(bpy.context.scene, "probe_body", (0, 0, 0.98), 6.2, 1.08)


if __name__ == "__main__":
    main()
