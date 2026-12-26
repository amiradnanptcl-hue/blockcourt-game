# Where the ten heads join the one body: a flat cut across the foot of the neck, a little lower in
# front than behind. Everything of the athlete's own head goes (with the hair, eyes and headband
# that were once made for it), and the ring that is left is what every new head is sewn on to.
import numpy as np

from shared import accessor, normals, read_glb, unit

BACK, FRONT = (-0.030, 1.745), (0.090, 1.700)  # how far forward and how high the cut runs, behind and in front, in metres
SLOPE = (BACK[1] - FRONT[1]) / (FRONT[0] - BACK[0])
RISE = unit(np.array((0.0, 1.0, SLOPE)))  # square to the cut, towards the head
FOOT = np.array((0.0, BACK[1], BACK[0]))
SKIN, GONE = 2, (5, 7, 8, 9, 10, 11)  # parts by number (src/render/look.ts)


def above(points):
    """How far each point is over the cut, in metres. Below it is less than nought."""
    return (points - FOOT) @ RISE


def part(look):
    return np.floor(look[:, 0] * 255 / 16 + 0.01).astype(int)


def between(mesh, a, b, t):
    """New points on the lines from the points `a` to the points `b`, `t` of the way along, with all they carry."""
    out = {}
    s = t[:, None]
    for name, v in mesh.items():
        if name in ("index", "JOINTS_0", "WEIGHTS_0"):
            continue
        out[name] = v[a] * (1 - s) + v[b] * s
    out["NORMAL"] = unit(out["NORMAL"])
    bones = np.zeros((len(a), 4), int)
    pull = np.zeros((len(a), 4))
    for i in range(len(a)):  # the two ends may hang on different bones: the four strongest of both stay
        held = {}
        for end, share in ((a[i], 1 - t[i]), (b[i], t[i])):
            for j, w in zip(mesh["JOINTS_0"][end], mesh["WEIGHTS_0"][end]):
                held[int(j)] = held.get(int(j), 0.0) + float(w) * share
        most = sorted(held.items(), key=lambda jw: -jw[1])[:4]
        whole = sum(w for _, w in most)
        for k, (j, w) in enumerate(most):
            bones[i, k], pull[i, k] = j, w / whole
    out["JOINTS_0"], out["WEIGHTS_0"] = bones, pull
    return out


def cut(mesh, height, keep_below=True):
    """Cuts a mesh at that height over the plane, and closes nothing. New points are put where edges cross it."""
    h = above(mesh["POSITION"]) - height
    h = np.where(np.abs(h) < 1e-7, 1e-7, h)
    low = h < 0 if keep_below else h > 0
    faces, whole = mesh["index"], []
    inside = low[faces]
    count = inside.sum(1)
    whole.append(faces[count == 3])
    n = len(h)
    made, ends = {}, []

    def crossing(i, j):
        key = (min(i, j), max(i, j))
        if key not in made:
            made[key] = n + len(ends)
            ends.append(key)
        return made[key]

    fresh = []
    for tri, stays in zip(faces[(count == 1) | (count == 2)], inside[(count == 1) | (count == 2)]):
        k = int(np.nonzero(stays if stays.sum() == 1 else ~stays)[0][0])
        a, b, c = (int(tri[(k + d) % 3]) for d in range(3))
        ab, ca = crossing(a, b), crossing(c, a)
        if stays.sum() == 1:
            fresh.append((a, ab, ca))
        else:
            fresh += [(ab, b, c), (ab, c, ca)]
    whole.append(np.array(fresh, int).reshape(-1, 3))
    out = {}
    if ends:
        a, b = np.array(ends).T
        t = h[a] / (h[a] - h[b])
        more = between(mesh, a, b, t)
        for name, v in mesh.items():
            if name != "index":
                out[name] = np.concatenate((v, more[name]))
    else:
        out = {name: v for name, v in mesh.items() if name != "index"}
    out["index"] = np.concatenate(whole)
    return tidy(out)


def tidy(mesh):
    """Leaves out the points no triangle uses."""
    used = np.unique(mesh["index"])
    to = np.full(len(mesh["POSITION"]), -1)
    to[used] = np.arange(len(used))
    out = {name: v[used] for name, v in mesh.items() if name != "index"}
    out["index"] = to[mesh["index"]]
    return out


def ring(mesh, height, near=1e-5):
    """The points of a cut in order, going round as seen from above: from behind, by the left shoulder, to the front and
    back. A seam in the picture leaves two points in one place: the ring takes one of them."""
    p = mesh["POSITION"]
    on = np.abs(above(p) - height) < near
    f = mesh["index"]
    pairs = np.concatenate((f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]))
    pairs = pairs[on[pairs].all(1)]
    where = {}
    first = np.array([where.setdefault(tuple(np.round(q * 2e4).astype(int)), i) if o else -1 for i, (q, o) in enumerate(zip(p, on))])
    next_to = {}
    for a, b in first[pairs]:
        if a != b:
            next_to.setdefault(a, set()).add(b)
            next_to.setdefault(b, set()).add(a)
    loops, left = [], set(next_to)
    while left:
        at = min(left, key=lambda i: p[i, 2])
        loop, was = [at], None
        while True:
            left.discard(at)
            on_ = [b for b in next_to[at] if b != was and (b in left or (b == loop[0] and len(loop) > 2))]
            if not on_ or on_[0] == loop[0]:
                break
            was, at = at, on_[0]
            loop.append(at)
        loops.append(loop)
    loop = np.array(max(loops, key=len))
    q = p[loop]
    turn = np.sum(q[:, 2] * np.roll(q[:, 0], -1) - np.roll(q[:, 2], -1) * q[:, 0])
    return loop if turn > 0 else np.roll(loop[::-1], 1)


def bodies(path):
    """The athlete's three meshes without a head, out of the file Blender wrote, and the names of the bones."""
    doc, blob = read_glb(path)
    bones = [doc["nodes"][j]["name"] for j in doc["skins"][0]["joints"]]
    out = []
    for mesh in sorted(doc["meshes"], key=lambda m: m["name"]):
        primitive = mesh["primitives"][0]
        made = {name: accessor(doc, blob, i).astype(int if name == "JOINTS_0" else np.float64) for name, i in primitive["attributes"].items()}
        made["index"] = accessor(doc, blob, primitive["indices"]).reshape(-1, 3).astype(int)
        what = part(made["_LOOK"])[made["index"][:, 0]]
        skin = tidy({**made, "index": made["index"][what == SKIN]})
        rest = tidy({**made, "index": made["index"][(what != SKIN) & ~np.isin(what, GONE)]})
        out.append((rest, skin))
    return out, bones


def join(*parts):
    """Several meshes as one."""
    out, at, faces = {}, 0, []
    for name in parts[0]:
        if name != "index":
            out[name] = np.concatenate([m[name] for m in parts])
    for m in parts:
        faces.append(m["index"] + at)
        at += len(m["POSITION"])
    out["index"] = np.concatenate(faces)
    return out


__all__ = ["above", "between", "bodies", "cut", "join", "normals", "part", "ring", "tidy"]
