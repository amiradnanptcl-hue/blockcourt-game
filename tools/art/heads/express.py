# Step 4 for a head: gives it a face that moves. A scan has one look and its lips are shut. Here the
# mesh is cut open along the line between the lips and given a mouth behind them, with two rows of
# teeth, and every point learns where it goes for each of four things a face does: a shout, a smile,
# a let-down and a blink. How a face moves is not made up. It is the USC ICT face model, measured on
# real people (MIT licence, ASSETS.md): its points are laid on this man's by the 478 marks that both
# have, and each point of his takes the way the nearest of its points go.
#
#   assets-src/heads/venv/Scripts/python tools/art/heads/express.py p0 [p1 ...] [--look out.jpg]
#   reads work/<who>_head.npz and what ict.py left in assets-src/heads/ict, writes work/<who>_face.npz
import os
import sys

import cv2
import numpy as np
from scipy.spatial import cKDTree

from shared import HEADS, WORK, at_dots, draw, normals, sample, say, smooth, unit

ICT = os.path.join(HEADS, "ict")
SKIN = 11248  # the first of its points are the face, the head and the neck
UPPER_TEETH, LOWER_TEETH = (17895, 18390), (20079, 20618)  # from one canine to the other
HEAD, MOUTH = 6, 7  # parts by number (src/render/look.ts)

both = lambda name, much: {f"{name}_L": much, f"{name}_R": much}
# What each look is put together from, by the model's own names.
LOOKS = {
    "shout": {"jawOpen": 0.62, **both("mouthUpperUp", 0.62), **both("mouthLowerDown", 0.55), **both("mouthStretch", 0.3), **both("mouthSmile", 0.22), **both("noseSneer", 0.22), **both("cheekSquint", 0.55), **both("eyeSquint", 0.75), **both("browDown", 0.6)},
    "smile": {"jawOpen": 0.1, **both("mouthSmile", 0.92), **both("mouthUpperUp", 0.42), **both("mouthLowerDown", 0.3), **both("mouthDimple", 0.15), **both("cheekSquint", 0.8), **both("eyeSquint", 0.55), **both("browOuterUp", 0.18)},
    "sorry": {**both("mouthFrown", 1.0), **both("mouthPress", 0.35), "mouthShrugLower": 0.3, **both("browInnerUp", 0.95), **both("browDown", 0.45), **both("eyeSquint", 0.3)},
    "blink": {**both("eyeBlink", 1.0)},
}
NAMES = tuple(LOOKS)
SHUT = ("sorry", "blink")  # the lips stay together in these
CURTAIN = 0.82  # how far up the open eye the upper lid begins, lashes and all
REACH = (0.032, 0.020, 0.014, 0.017)  # metres: the furthest any point of any head goes for each
INSIDE = (np.array((8.0, 1.0)), np.array((16.0, 2.0)))  # added to a place in the mouth, and then it is divided by this, to lie between 0 and 1

# marks of the 478 by number: the lips where they meet, from his right corner to his left, and round each eye
MEET = ((78, 78), (191, 95), (80, 88), (81, 178), (82, 87), (13, 14), (312, 317), (311, 402), (310, 318), (415, 324), (308, 308))
LIDS = (
    ((33, 246, 161, 160, 159, 158, 157, 173, 133), (33, 7, 163, 144, 145, 153, 154, 155, 133)),
    ((362, 398, 384, 385, 386, 387, 388, 466, 263), (362, 382, 381, 380, 374, 373, 390, 249, 263)),
)


def spline(source, target, ease=1e-4):
    """A smooth way from one set of marks to the other for any point in space: straight on the whole, bent as the marks ask."""
    centre, size = source.mean(0), source.std()
    a = (source - centre) / size
    n = len(a)
    flat = np.c_[np.ones(n), a]
    whole = np.zeros((n + 4, n + 4))
    whole[:n, :n] = np.linalg.norm(a[:, None] - a[None], axis=-1) + np.eye(n) * ease * n
    whole[:n, n:], whole[n:, :n] = flat, flat.T
    much = np.linalg.solve(whole, np.r_[target, np.zeros((4, 3))])

    def way(points):
        p = (points - centre) / size
        out = np.empty_like(p)
        for i in range(0, len(p), 4000):
            q = p[i : i + 4000]
            out[i : i + 4000] = np.linalg.norm(q[:, None] - a[None], axis=-1) @ much[:n] + np.c_[np.ones(len(q)), q] @ much[n:]
        return out

    return way


class Model:
    """The measured face, and what it does."""

    def __init__(self):
        z = np.load(os.path.join(ICT, "shapes.npz"))
        self.rest, self.faces = z["neutral"], z["tris"]
        self.marks = np.load(os.path.join(ICT, "marks.npz"))["marks"]
        self.looks = [self.rest + sum(z[name] * much for name, much in LOOKS[look].items()) for look in NAMES]
        self.jaw = z["jawOpen"]
        self.shut = z["eyeBlink_L"] + z["eyeBlink_R"]


def lips_meet(marks, picture, uv_of):
    """The line where the lips meet, as a height for every step across: along the darkest of the picture, close to where the marks have it."""
    pairs = np.array([(marks[a] + marks[b]) / 2 for a, b in MEET])
    across = np.linspace(pairs[0, 0], pairs[-1, 0], 121)
    about = np.interp(across, pairs[:, 0], pairs[:, 1])
    offs = np.arange(-0.0036, 0.00361, 0.00012)
    uv = uv_of(np.repeat(across, len(offs)), (about[:, None] + offs[None]).reshape(-1))
    size = np.array(picture.shape[1::-1])
    light = sample(cv2.GaussianBlur(picture.astype(np.float32), (0, 0), 0.7), uv[:, 0] * size[0], uv[:, 1] * size[1]) @ (0.3, 0.59, 0.11)
    cost = light.reshape(len(across), len(offs)) / 40 + (offs[None] / 0.003) ** 2
    cost[[0, -1]] += (offs / 0.0006) ** 2
    best, came = cost[0].copy(), []
    step = (np.arange(len(offs))[:, None] - np.arange(len(offs))[None]) ** 2 * 0.05
    for row in cost[1:]:
        all_ = best[None] + step
        came.append(all_.argmin(1))
        best = all_.min(1) + row
    at = [int(best.argmin())]
    for c in came[::-1]:
        at.append(int(c[at[-1]]))
    high = about + offs[at[::-1]]
    ease = np.convolve(np.pad(high, 4, mode="edge"), np.hanning(11)[1:-1] / np.hanning(11).sum(), "valid")
    return across, ease


def split(mesh, across, high, room):
    """Cuts the mesh along the line. The points on it are made twice, one for each lip, but for the ends of it, where the lips are joined.
    Gives the mesh, and for every point which lip it is on: 1 the upper, -1 the lower, 0 neither to choose."""
    p, faces = mesh["POSITION"], mesh["index"]
    left, right = across[0], across[-1]
    line = lambda x: np.interp(x, across, high)
    h = p[:, 1] - line(p[:, 0])
    here = room & (p[:, 0] > left) & (p[:, 0] < right)
    # a point that is on it all but for a hair is on it
    on = here & (np.abs(h) < 0.0005)
    p = p.copy()
    p[on, 1] = line(p[on, 0])
    h = np.where(on, 0.0, h)
    made, ends, whole = {}, [], []

    def crossing(i, j):
        key = (min(i, j), max(i, j))
        if key not in made:
            made[key] = len(p) + len(ends)
            ends.append(key)
        return made[key]

    for f in faces:
        f = [int(i) for i in f]
        inside = all(room[i] for i in f)
        crossed = []
        if inside:
            for k in range(3):
                i, j = f[k], f[(k + 1) % 3]
                if h[i] * h[j] < 0:
                    t = h[i] / (h[i] - h[j])
                    x = p[i, 0] + (p[j, 0] - p[i, 0]) * t
                    if left < x < right:
                        crossed.append(k)
        if not crossed:
            whole.append(f)
        elif len(crossed) == 2:
            # the corner that is alone on its side of the line
            k = next(k for k in range(3) if k in crossed and (k + 2) % 3 in crossed)
            a, b, c = f[k], f[(k + 1) % 3], f[(k + 2) % 3]
            ab, ca = crossing(a, b), crossing(c, a)
            whole += [[a, ab, ca], [ab, b, c], [ab, c, ca]]
        else:
            k = crossed[0]
            a, b, c = f[k], f[(k + 1) % 3], f[(k + 2) % 3]
            ab = crossing(a, b)
            whole += [[a, ab, c], [ab, b, c]]
    faces = np.array(whole)
    n = len(p)
    out = {**mesh, "POSITION": p}
    a, b = np.array(ends).T
    t = (h[a] / (h[a] - h[b]))[:, None]
    for name, v in out.items():
        if name == "index":
            continue
        more = v[a] if name in ("JOINTS_0", "WEIGHTS_0", "_LOOK") else v[a] * (1 - t) + v[b] * t
        out[name] = np.concatenate((v, unit(more) if name == "NORMAL" else more))
    p = out["POSITION"]
    h = np.concatenate((h, np.zeros(len(ends))))
    slit = np.concatenate((on, np.ones(len(ends), bool)))
    side = np.where(np.concatenate((here, np.ones(len(ends), bool))), np.sign(h), 0)
    # the points where the slit ends stay one
    spots = np.unique(np.round(p[slit] * 1e5).astype(int), axis=0)
    first, last = p[slit, 0].min(), p[slit, 0].max()
    inner = slit & (p[:, 0] > first + 1e-6) & (p[:, 0] < last - 1e-6)
    twin = np.full(len(p), -1)
    twin[inner] = len(p) + np.arange(inner.sum())
    middle = p[faces].mean(1)
    below = middle[:, 1] < line(middle[:, 0])
    fresh = faces.copy()
    fresh[below] = np.where(twin[faces[below]] >= 0, twin[faces[below]], faces[below])
    for name, v in out.items():
        if name != "index":
            out[name] = np.concatenate((v, v[inner]))
    side[inner] = 1
    side = np.concatenate((side, -np.ones(inner.sum())))
    out["index"] = fresh
    slit = np.concatenate((slit, np.ones(inner.sum(), bool)))
    assert inner.any(), "nothing between the corners of the mouth was cut"
    return out, side, slit


def finer(mesh, wanted, longest):
    """Halves the edges that are longer than `longest` between points that are `wanted`, so that what moves there bends and does not fold."""
    for _ in range(3):
        p, faces = mesh["POSITION"], mesh["index"]
        pairs = np.sort(np.concatenate((faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]])), 1)
        pairs = np.unique(pairs, axis=0)
        long_ = np.linalg.norm(p[pairs[:, 0]] - p[pairs[:, 1]], axis=1)
        pick = pairs[(long_ > longest) & wanted(p[pairs[:, 0]]) & wanted(p[pairs[:, 1]])]
        if not len(pick):
            break
        # an edge along the border of two pieces of the picture is there twice, with other points: both are as long, so both are halved
        key = {(int(a), int(b)): len(p) + i for i, (a, b) in enumerate(pick)}
        out = []
        for f in faces:
            f = [int(i) for i in f]
            m = [key.get((min(f[k], f[(k + 1) % 3]), max(f[k], f[(k + 1) % 3]))) for k in range(3)]
            n = sum(v is not None for v in m)
            if n == 0:
                out.append(f)
            elif n == 3:
                out += [[f[0], m[0], m[2]], [m[0], f[1], m[1]], [m[2], m[1], f[2]], [m[0], m[1], m[2]]]
            elif n == 1:
                k = next(k for k in range(3) if m[k] is not None)
                a, b, c = f[k], f[(k + 1) % 3], f[(k + 2) % 3]
                out += [[a, m[k], c], [m[k], b, c]]
            else:
                k = next(k for k in range(3) if m[k] is None)  # the edge that stays whole, from a to b
                a, b, c = f[k], f[(k + 1) % 3], f[(k + 2) % 3]
                bc, ca = m[(k + 1) % 3], m[(k + 2) % 3]
                out += [[bc, c, ca], [a, b, bc], [a, bc, ca]]
        a, b = pick.T
        fresh = {}
        for name, v in mesh.items():
            if name == "index":
                continue
            more = v[a] if name in ("JOINTS_0", "WEIGHTS_0", "_LOOK") else (v[a] + v[b]) / 2
            if name == "POSITION":
                # out along the curve of the skin, not on the flat between
                na, nb = mesh["NORMAL"][a], mesh["NORMAL"][b]
                d = v[b] - v[a]
                more = more + ((na * (d * na).sum(1, keepdims=True)) - (nb * (d * nb).sum(1, keepdims=True))) / 8
            fresh[name] = np.concatenate((v, unit(more) if name == "NORMAL" else more))
        fresh["index"] = np.array(out)
        mesh = fresh
    return mesh


class Face:
    def __init__(self, who, model):
        self.who, self.model = who, model
        d = np.load(os.path.join(WORK, f"{who}_head.npz"))
        self.marks = d["marks"]
        names = ("POSITION", "NORMAL", "TEXCOORD_0", "JOINTS_0", "WEIGHTS_0", "_LOOK")
        self.mesh = {**{name: d[f"{name}_0"].astype(float if name != "JOINTS_0" else int) for name in names}, "index": d["index_0"].astype(int)}
        self.head = d
        self.picture = cv2.imread(os.path.join(WORK, f"{who}_colour.png"))[..., ::-1]
        # the piece of the picture that is the face lies in it as he is seen from the front
        p, uv, n = self.mesh["POSITION"], self.mesh["TEXCOORD_0"], self.mesh["NORMAL"]
        mid = (self.marks[13] + self.marks[14]) / 2
        front = (uv[:, 0] < 0.5) & (n[:, 2] > 0.35) & (np.hypot(p[:, 0] - mid[0], p[:, 1] - mid[1]) < 0.06) & (p[:, 2] > mid[2] - 0.06)
        ones = np.ones(front.sum())
        (self.ux, self.u0), *_ = np.linalg.lstsq(np.c_[p[front, 0], ones], uv[front, 0], rcond=None)
        (self.vy, self.v0), *_ = np.linalg.lstsq(np.c_[p[front, 1], ones], uv[front, 1], rcond=None)
        self.worst = max(np.abs(p[front, 0] * self.ux + self.u0 - uv[front, 0]).max(), np.abs(p[front, 1] * self.vy + self.v0 - uv[front, 1]).max())
        self.mid = mid

    def uv_of(self, x, y):
        return np.stack((np.asarray(x) * self.ux + self.u0, np.asarray(y) * self.vy + self.v0), -1)

    def cut(self):
        across, high = lips_meet(self.marks, self.picture, self.uv_of)
        mid = self.mid
        # not quite as far as the corners, or they would hang open
        inner = slice(3, -3)
        self.across, self.high = across[inner], high[inner]
        round_ = lambda q: (np.hypot((q[:, 0] - mid[0]) / 0.041, (q[:, 1] - mid[1] + 0.004) / 0.03) < 1) & (q[:, 2] > mid[2] - 0.045)
        self.mesh = finer(self.mesh, round_, 0.0085)
        for upper, lower in LIDS:
            eye = self.marks[list(upper + lower)].mean(0)
            self.mesh = finer(self.mesh, lambda q, eye=eye: (np.hypot((q[:, 0] - eye[0]) / 0.02, (q[:, 1] - eye[1]) / 0.0125) < 1) & (q[:, 2] > eye[2] - 0.03), 0.0062)
        p = self.mesh["POSITION"]
        room = (np.abs(p[:, 0] - mid[0]) < 0.045) & (np.abs(p[:, 1] - mid[1]) < 0.03) & (p[:, 2] > mid[2] - 0.05) & (self.mesh["TEXCOORD_0"][:, 0] < 0.5)
        self.mesh, self.side, self.slit = split(self.mesh, self.across, self.high, room)

    def learn(self):
        """Where each point of the skin goes for each look, and where the skin folds."""
        model = self.model
        way = spline(model.marks, self.marks)
        rest = way(model.rest)
        self.rest = rest
        # The way a point goes is only turned and sized to this man. To lay the moved face on his marks as well would throw a chin that drops past the last of them
        flat, *_ = np.linalg.lstsq(np.c_[model.marks, np.ones(len(model.marks))], self.marks, rcond=None)
        self.moved = [rest + (look - model.rest) @ flat[:3] for look in model.looks]
        skin, faces = rest[:SKIN], model.faces[(model.faces < SKIN).all(1)]
        # which lip each point of the model is on: the lower goes with the jaw
        meet = np.array([(model.marks[a] + model.marks[b]) / 2 for a, b in MEET])
        m = model.rest[:SKIN]
        about = (np.abs(m[:, 0]) < 3.2) & (m[:, 1] > -7) & (m[:, 1] < -1.2) & (m[:, 2] > 7)
        lower = np.where(m[:, 0] ** 2 < 2.6**2, -model.jaw[:SKIN, 1] > 0.9, m[:, 1] < np.interp(m[:, 0], meet[:, 0], meet[:, 1]))
        lip = np.where(about, np.where(lower, -1, 1), 0)
        fold0 = hollow(skin, faces)
        self.goes, self.folds = [], []
        p, side = self.mesh["POSITION"], self.side
        trees = {s: np.nonzero(lip != -s)[0] for s in (1, -1)}
        trees[0] = np.arange(SKIN)

        def nearest(those, among, round_, count):
            far, which = cKDTree(skin[among]).query(p[those], k=count)
            much = np.exp(-(((far - far[:, :1]) / round_) ** 2))
            return those, among[which], much / much.sum(1, keepdims=True) * (1 - smooth((far[:, :1] - 0.016) / 0.026))

        open_ = [nearest(np.nonzero(side == s)[0], trees[s], 0.0022, 10) for s in (0, 1, -1)]
        # where the lips stay shut they go as one skin, or what is behind them would show
        shut = [nearest(np.nonzero(side == 0)[0], trees[0], 0.0022, 10), nearest(np.nonzero(side != 0)[0], trees[0], 0.004, 40)]
        where = np.unique(np.round(p * 1e5).astype(int), axis=0, return_inverse=True)[1].reshape(-1)
        for look, moved in zip(NAMES, self.moved):
            go, fold = np.zeros_like(p), np.zeros(len(p))
            step = moved[:SKIN] - skin
            folded = hollow(moved[:SKIN], faces) - fold0
            for those, which, much in shut if look in SHUT else open_:
                go[those] = np.einsum("nk,nkc->nc", much, step[which])
                fold[those] = (much * folded[which]).sum(1)
            self.goes.append(go)
            self.folds.append(np.clip(eased(fold, self.mesh["index"], where, 3) * 5, 0, 0.55))
        self.eyes()

    def eyes(self):
        """The eye itself is part of the skin of a scan. What lies between the lids is drawn together as they close."""
        model, p = self.model, self.mesh["POSITION"]
        lids = model.rest[:9409]
        shut = np.linalg.norm(model.shut[:9409], axis=1)
        for upper, lower in LIDS:
            edges = {}
            for name, which in (("upper", upper), ("lower", lower)):
                rows = []
                for k in which:
                    d = np.linalg.norm(lids - model.marks[k], axis=1)
                    if name == "upper":
                        close = np.nonzero(d < 0.42)[0]
                        best = close[np.argsort(-shut[close])[:3]]
                    else:
                        best = np.argsort(d + np.where(model.rest[:9409, 1] > model.marks[k, 1] + 0.05, 1, 0))[:3]
                    rows.append([(moved[best] - self.rest[best]).mean(0) for moved in self.moved])
                edges[name] = np.array(rows)
            up, low = self.marks[list(upper)], self.marks[list(lower)]
            x = p[:, 0]
            yu, yl = np.interp(x, up[:, 0], up[:, 1]), np.interp(x, low[:, 0], low[:, 1])
            here = (x > up[0, 0]) & (x < up[-1, 0]) & (p[:, 2] > up[:, 2].min() - 0.012) & (p[:, 1] > yl - 0.0004) & (p[:, 1] < yu + 0.0008)
            t = np.clip((p[:, 1] - yl) / np.maximum(yu - yl, 1e-4), 0, 1)[here][:, None]
            for k, look in enumerate(NAMES):
                at = lambda name, marks, x: np.stack([np.interp(x, marks[:, 0], edges[name][:, k, c]) for c in range(3)], 1)
                top, foot = at("upper", up, x[here]), at("lower", low, x[here])
                self.folds[k][here] = 0
                if look != "blink":
                    self.goes[k][here] = foot * (1 - t) + top * t
                    continue
                # The lid comes down before the eye like a curtain, lashes first, and a little past the lower one. The eye is drawn together behind it
                behind = (t < CURTAIN)[:, 0]
                spot = np.nonzero(here)[0]
                eye = spot[behind]
                self.goes[k][eye] = foot[behind] + np.stack((np.zeros(len(eye)), yl[eye] + 0.0010 - p[eye, 1], -0.0016 * smooth(t[behind, 0] / 0.2)), 1)
                self.goes[k][eye, 1] *= smooth(t[behind, 0] / 0.12)
                self.folds[k][eye] = 0.6 * smooth((t[behind, 0] - 0.2) / 0.2)
                lid = (x > up[0, 0]) & (x < up[-1, 0]) & (p[:, 2] > up[:, 2].min() - 0.012) & (p[:, 1] < yu + 0.010) & (p[:, 1] >= yl + CURTAIN * (yu - yl))
                share = 1 - smooth((p[lid, 1] - yu[lid] - 0.0006) / 0.0094)
                wide = smooth(np.minimum(x[lid] - up[0, 0], up[-1, 0] - x[lid]) / 0.004)  # at the corners the lids are joined
                down = (yl - yu)[lid] + at("lower", low, x[lid])[:, 1] - 0.0009 * wide
                self.goes[k][lid, 1] = self.goes[k][lid, 1] * (1 - share) + down * share
                self.goes[k][lid, 2] = self.goes[k][lid, 2] * (1 - share) + (np.maximum(at("upper", up, x[lid])[:, 2], 0) + 0.0008) * wide * share

    def mouth(self):
        """The inside of the lips, what is dark behind them, and two rows of teeth."""
        mesh, side, slit = self.mesh, self.side, self.slit
        p = mesh["POSITION"]
        parts, goes = [], [[] for _ in NAMES]
        start = len(p)
        ends = [np.nonzero(slit & (np.abs(p[:, 0] - x) < 1e-6))[0][0] for x in (p[slit, 0].min(), p[slit, 0].max())]
        bone = {"JOINTS_0": mesh["JOINTS_0"][ends[0]], "WEIGHTS_0": mesh["WEIGHTS_0"][ends[0]]}
        own = mesh["_LOOK"][ends[0]]

        def row(points, normal, uv, moves, part):
            nonlocal start
            n = len(points)
            look = np.tile(own, (n, 1))
            look[:, 0], look[:, 1], look[:, 2] = (part * 16 + 8) / 255, 0, 0
            parts.append({"POSITION": points, "NORMAL": unit(np.broadcast_to(np.asarray(normal, float), (n, 3)).copy()), "TEXCOORD_0": uv, "JOINTS_0": np.tile(bone["JOINTS_0"], (n, 1)), "WEIGHTS_0": np.tile(bone["WEIGHTS_0"], (n, 1)), "_LOOK": look})
            for k in range(len(NAMES)):
                goes[k].append(moves[k])
            start += n
            return np.arange(start - n, start)

        faces = []

        def strip(a, b, flip):
            for i in range(len(a) - 1):
                quad = [(a[i], a[i + 1], b[i + 1]), (a[i], b[i + 1], b[i])]
                faces.extend([t[::-1] for t in quad] if flip else quad)

        chains, edges = {}, {}
        for s in (1, -1):
            mine = np.nonzero(slit & (side == s))[0]
            mine = mine[np.unique(np.round(p[mine, 0] * 1e5).astype(int), return_index=True)[1]]
            chain = np.concatenate(([ends[0]], mine[(p[mine, 0] > p[ends[0], 0] + 1e-6) & (p[mine, 0] < p[ends[1], 0] - 1e-6)], [ends[1]]))
            q, moves = p[chain], [g[chain] for g in self.goes]
            edges[s] = (q, moves)
            t = (q[:, 0] - q[0, 0]) / (q[-1, 0] - q[0, 0])
            deep = np.sqrt(np.clip(4 * t * (1 - t), 0, 1))[:, None]  # nothing at the corners, most in the middle
            uv = mesh["TEXCOORD_0"][chain]
            # the lip rolls in: red like the lip, and then dark
            lip = uv + np.stack((np.zeros(len(q)), self.vy * s * 0.0026 * deep[:, 0]), 1)
            edge = row(q, (0, -s * 0.75, 0.66), lip, moves, HEAD)
            roll = row(q + np.array((0, s * 0.0016, -0.0042)) * deep, (0, -s, 0.15), lip + np.stack((np.zeros(len(q)), self.vy * s * 0.0012 * deep[:, 0]), 1), moves, HEAD)
            inner = row(q + np.array((0, s * 0.0062, -0.0095)) * deep, (0, -s, 0.2), np.tile((0.0, -0.35), (len(q), 1)), moves, MOUTH)
            back = row(q * (0.8, 1, 1) + np.array((self.mid[0] * 0.2, s * 0.008, -0.034)) * deep + np.array((0, 0, -0.004)), (0, -s * 0.5, 1), np.tile((0.0, -1.0), (len(q), 1)), [m * 0.85 for m in moves], MOUTH)
            strip(edge, roll, s > 0)
            strip(roll, inner, s > 0)
            strip(inner, back, s > 0)
            chains[s] = back
        # the back of it, between the upper and the lower
        for i in range(max(len(chains[1]), len(chains[-1])) - 1):
            a, b = (chains[s][np.minimum(np.round(np.array((i, i + 1)) / (max(len(chains[1]), len(chains[-1])) - 1) * (len(chains[s]) - 1)).astype(int), len(chains[s]) - 1)] for s in (1, -1))
            faces.extend([(a[0], b[0], b[1]), (a[0], b[1], a[1])])
        self.teeth(row, strip, edges)
        fresh = {name: np.concatenate([mesh[name]] + [part[name] for part in parts]) for name in mesh if name != "index"}
        fresh["index"] = np.concatenate((mesh["index"], np.array(faces)))
        self.mesh = fresh
        n = start - len(p)
        self.goes = [np.concatenate([g] + more) for g, more in zip(self.goes, goes)]
        self.folds = [np.concatenate((f, np.zeros(n))) for f in self.folds]

    def teeth(self, row, strip, edges):
        """
        Two bands along the front of the model's own teeth, five teeth to either side of the middle, as wide as teeth are.
        Across the picture they go from -5 to 5, one to a tooth, and down it from 0 in the gum to 1 at the edge of a tooth.
        """
        for s, (a, b), wide, short in ((1, UPPER_TEETH, (8.4, 6.6, 7.4, 6.8, 6.6), (0, 0.9, 0.1, 0.9, 1.3)), (-1, LOWER_TEETH, (5.3, 5.8, 6.6, 6.8, 7.0), (0, 0, 0.3, 0.5, 0.9))):
            t, gone = self.rest[a : b + 1], [m[a : b + 1] - self.rest[a : b + 1] for m in self.moved]
            middle = (t[:, 0].min() + t[:, 0].max()) / 2
            # the arch of them, a curve and no more, and its length from the middle outwards
            near = lambda v: np.abs(t[:, 0] - v) < 0.0022
            x = np.linspace(t[:, 0].min() + 0.001, t[:, 0].max() - 0.001, 15)
            arch = np.polyfit((x - middle) ** 2, [t[near(v), 2].max() for v in x], 2)
            out_ = np.linspace(0, 0.031, 200)
            deep = np.maximum(np.polyval(arch, out_**2), np.polyval(arch, 0) - 0.024)
            long_ = np.concatenate(([0], np.cumsum(np.hypot(np.diff(out_), np.diff(deep)))))
            ends = np.concatenate(([0], np.cumsum(wide))) / 1000
            steps = np.unique(np.concatenate((np.arange(6), np.arange(5) + 0.5)))
            at = np.interp(np.interp(steps, np.arange(6), ends), long_, out_)
            u = np.concatenate((-steps[:0:-1], steps))
            x = middle + np.concatenate((-at[:0:-1], at))
            z = np.interp(np.abs(x - middle), out_, deep)
            n = len(x)
            edge = np.median([(t[near(v), 1].min() if s > 0 else t[near(v), 1].max()) for v in (middle - 0.006, middle - 0.003, middle + 0.003, middle + 0.006)])
            less = np.interp(np.abs(u), np.arange(5) + 0.5, short) / 1000
            tip = edge + s * less - (0.0016 if s < 0 else 0)
            root = edge + s * 0.0104
            if s > 0:
                stay = [np.zeros((n, 3)) for _ in gone]
            else:
                # the jaw swings as one piece
                stay = [np.c_[x, tip, z, np.ones(n)] @ np.linalg.lstsq(np.c_[t, np.ones(len(t))], g, rcond=None)[0] for g in gone]
            # and all of it far enough back that the lip is before it, whatever the lip does
            q, moves = edges[s]
            back = 0.0
            for k in range(len(NAMES)):
                lip = q + moves[k]
                here = np.abs(x + stay[k][:, 0] - self.mid[0]) < 0.017
                back = max(back, (z[here] + stay[k][here, 2] - np.interp(x[here] + stay[k][here, 0], lip[:, 0], lip[:, 2]) + 0.0042).max())
            z = z - back
            out = unit(np.stack((-np.gradient(z, x), np.zeros(n), np.ones(n)), 1))
            top = row(np.stack((x, np.full(n, root), z - 0.0014), 1), out, np.stack((u, np.zeros(n)), 1), stay, MOUTH)
            low = row(np.stack((x, tip, z), 1), out, np.stack((u, np.ones(n)), 1), stay, MOUTH)
            strip(top, low, s > 0)

    def make(self):
        self.cut()
        self.learn()
        self.mouth()
        return self

    def kept(self):
        """All of it as the game has it: how far each point goes for each look, as a share of REACH, and how light a fold leaves it."""
        out = {f"{name}_{level}": self.head[f"{name}_{level}"] for level in (1, 2) for name in self.mesh}
        out |= {f"{name}_0": v for name, v in self.mesh.items()}
        # what is in the mouth has no picture: its place across and down the teeth is put into the square a picture has (src/render/shirt.ts takes it out)
        inside = np.floor(self.mesh["_LOOK"][:, 0] * 255 / 16 + 0.01) == MOUTH
        uv = self.mesh["TEXCOORD_0"].copy()
        uv[inside] = (uv[inside] + INSIDE[0]) / INSIDE[1]
        out["TEXCOORD_0_0"] = uv
        for k, look in enumerate(NAMES):
            go = self.goes[k] / REACH[k]
            assert np.abs(go).max() <= 1, f"{self.who} goes further than {REACH[k]} m for the {look}: {np.abs(self.goes[k]).max():.4f} at {self.mesh['POSITION'][np.abs(self.goes[k]).max(1).argmax()].round(3)}"
            out[f"_FEEL_{k}"] = np.concatenate((go, 1 - self.folds[k][:, None]), 1)
        return out | {"tone": self.head["tone"], "marks": self.marks}


def hollow(points, faces):
    """How far each point lies in a fold: the nearest others, on the whole, in front of it."""
    way = normals(points, faces)
    pairs = np.concatenate((faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]))
    pairs = np.concatenate((pairs, pairs[:, ::-1]))
    d = points[pairs[:, 1]] - points[pairs[:, 0]]
    lift = (d * way[pairs[:, 0]]).sum(1) / np.maximum(np.linalg.norm(d, axis=1), 1e-9)
    total, count = np.zeros(len(points)), np.zeros(len(points))
    np.add.at(total, pairs[:, 0], lift)
    np.add.at(count, pairs[:, 0], 1)
    out = total / np.maximum(count, 1)
    for _ in range(2):
        more = np.zeros(len(points))
        np.add.at(more, pairs[:, 0], out[pairs[:, 1]])
        out = 0.5 * out + 0.5 * more / np.maximum(count, 1)
    return out


def eased(values, faces, where, times):
    """A value at each point made more like those round it. Points in one place count as one."""
    n = where.max() + 1
    pairs = np.unique(np.sort(np.concatenate((where[faces[:, [0, 1]]], where[faces[:, [1, 2]]], where[faces[:, [2, 0]]])), 1), axis=0)
    count = np.bincount(pairs.reshape(-1), minlength=n)
    v = np.bincount(where, values, n) / np.maximum(np.bincount(where, minlength=n), 1)
    for _ in range(times):
        total = np.bincount(pairs[:, 0], v[pairs[:, 1]], n) + np.bincount(pairs[:, 1], v[pairs[:, 0]], n)
        v = 0.4 * v + 0.6 * total / np.maximum(count, 1)
    return v[where]


def shot(face, much, size=420, turn=0.0, whole=False):
    """The face with so much of each look, as a picture. Nothing the game uses: for looking at."""
    mesh = face.mesh
    p = mesh["POSITION"] + sum(g * m for g, m in zip(face.goes, much))
    fold = sum(f * m for f, m in zip(face.folds, much))
    mid = face.mid + (0, 0.03, -0.06)
    c, s = np.cos(turn), np.sin(turn)
    q = p - mid
    q = np.stack((q[:, 0] * c - q[:, 2] * s, q[:, 1], q[:, 0] * s + q[:, 2] * c), 1)
    dots = size / (0.36 if whole else 0.235)
    which, share, _ = draw(size / 2 + q[:, 0] * dots, size / 2 - q[:, 1] * dots, q[:, 2], mesh["index"], size, size)
    where = np.unique(np.round(mesh["POSITION"] * 1e5).astype(int), axis=0, return_inverse=True)[1].reshape(-1)
    n0, n1 = (smoothed(v, mesh["index"], where) for v in (mesh["POSITION"], p))
    n = unit(mesh["NORMAL"] + n1 - n0)
    n = np.stack((n[:, 0] * c - n[:, 2] * s, n[:, 1], n[:, 0] * s + n[:, 2] * c), 1)
    nn, uv = unit(at_dots(n, mesh["index"], which, share) + 1e-9), at_dots(mesh["TEXCOORD_0"], mesh["index"], which, share)
    ff = at_dots(fold, mesh["index"], which, share)
    part = np.floor(mesh["_LOOK"][:, 0] * 255 / 16 + 0.01).astype(int)[mesh["index"][which][..., 0]]
    high, wide = face.picture.shape[:2]
    skin = (sample(face.picture.astype(np.float32), (uv[..., 0] * wide).astype(np.float32), (uv[..., 1] * high).astype(np.float32)) / 255) ** 2.2
    inside = inside_of(uv)
    colour = np.where((part == MOUTH)[..., None], inside, skin * (1 - np.clip(ff, 0, 0.92))[..., None])
    lit = 0.35 + 0.95 * np.clip(nn @ unit(np.array((0.35, 0.55, 0.75))), 0, 1)
    colour = colour * np.where(part == MOUTH, 0.75 + 0.25 * lit, lit)[..., None]
    colour[which < 0] = 0.12
    return (np.clip(colour, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)


def smoothed(p, faces, where):
    a, b, c = (p[faces[:, k]] for k in range(3))
    across = np.cross(b - a, c - a)
    out = np.zeros((where.max() + 1, 3))
    for k in range(3):
        np.add.at(out, where[faces[:, k]], across)
    return unit(out)[where]


def inside_of(uv):
    """The colours in there, as src/render/shirt.ts has them: teeth where v runs from 0 in the gum to 1 at the edge, and below nought the dark."""
    u, v = np.abs(uv[..., 0]), uv[..., 1]
    off = np.abs(u - np.floor(u) - 0.5) * 2
    tooth = np.array((0.68, 0.61, 0.50)) * (1 - 0.5 * off**10)[..., None]
    gum = np.array((0.30, 0.075, 0.07))
    dark = np.array((0.020, 0.004, 0.004))
    c = np.where((v < 0.2 + 0.12 * off**2)[..., None], gum, tooth)
    c = np.where((v > 1.0 - 0.14 * off**4)[..., None], dark, c)
    c = c * (1 - 0.8 * smooth((u - 1.0) / 3.6))[..., None] * (0.55 + 0.45 * smooth(v / 0.8))[..., None]
    deep = np.array((0.16, 0.035, 0.032)) * (1 - smooth(-v * 1.2))[..., None] + dark * smooth(-v * 1.2)[..., None]
    return np.where((v < 0)[..., None], deep, c)


if __name__ == "__main__":
    args = sys.argv[1:]
    out = args[args.index("--look") + 1] if "--look" in args else None
    model, rows = Model(), []
    for who in [a for a in args if len(a) == 2 and a[0] == "p"]:
        face = Face(who, model).make()
        say(who, f"front fits within {face.worst * 512:.1f} dots", f"{len(face.mesh['POSITION'])} points, {len(face.mesh['index'])} triangles", "furthest, mm:", [round(float(np.linalg.norm(g, axis=1).max() * 1000), 1) for g in face.goes])
        np.savez_compressed(os.path.join(WORK, f"{who}_face.npz"), **face.kept())
        if out:
            rows.append(np.concatenate([shot(face, m) for m in ((0, 0, 0, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0.6, 0.8, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1))], 1))
    if out:
        cv2.imwrite(out, np.concatenate(rows, 0)[..., ::-1])
