# What the head scripts share: where things are, reading a model file, and drawing a mesh straight
# on from a side into arrays. Plain Python with numpy, scipy and OpenCV (see ../SOURCES.md).
import os
import sys

import numpy as np
from scipy.sparse import coo_matrix

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from glb import held, read_glb  # noqa: E402  (../glb.py)

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
HEADS = os.path.join(ROOT, "assets-src", "heads")
WORK = os.path.join(HEADS, "work")
ATHLETE = os.path.join(ROOT, "assets-src", "blender", "work")
PUBLIC = os.path.join(ROOT, "public", "models")

# Everything here is in the game's own axes: x to the athlete's left, y up, z the way he faces. Each side a head is
# seen from: which way is right in that picture, and which way the eye is.
UP = np.array((0.0, 1.0, 0.0))
SIDES = {
    "front": (np.array((1.0, 0, 0)), np.array((0, 0, 1.0))),
    "left": (np.array((0, 0, -1.0)), np.array((1.0, 0, 0))),
    "back": (np.array((-1.0, 0, 0)), np.array((0, 0, -1.0))),
    "right": (np.array((0, 0, 1.0)), np.array((-1.0, 0, 0))),
}


def say(*parts):
    print("[heads]", *parts, flush=True)


def accessor(doc, blob, index):
    """The numbers behind one accessor of a model file. Those packed into bytes come out as the fractions they stand for."""
    a, out = doc["accessors"][index], held(doc, blob, index)
    return out.astype(np.float64) / np.iinfo(out.dtype).max if a.get("normalized") else out


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def normals(points, faces):
    """Which way each point faces: the faces about it, each by its size."""
    a, b, c = (points[faces[:, k]] for k in range(3))
    across = np.cross(b - a, c - a)
    out = np.zeros_like(points)
    for k in range(3):
        np.add.at(out, faces[:, k], across)
    return unit(out)


def links_of(count, faces):
    """For each point of a mesh, an equal share in every point it is joined to."""
    pairs = np.concatenate((faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]))
    pairs = np.concatenate((pairs, pairs[:, ::-1]))
    m = coo_matrix((np.ones(len(pairs)), (pairs[:, 0], pairs[:, 1])), shape=(count, count)).tocsr()
    m.data[:] = 1
    return coo_matrix((1 / np.maximum(np.asarray(m.sum(1))[:, 0], 1), (np.arange(count), np.arange(count))), shape=(count, count)).tocsr() @ m


def spread(values, links, times, much=0.7):
    """Values held at the points, each made a little more like its neighbours', so many times."""
    for _ in range(times):
        values = values * (1 - much) + (links @ values) * much
    return values


def draw(across, up, near, faces, wide, high, cull=True):
    """Draws triangles into a picture of `wide` by `high` dots. `across` and `up` are where each point falls, in dots from the
    top left corner, and the greater `near`, the closer it is. Gives the triangle at each dot, or -1, and where in it the dot is.
    Triangles of about one size are drawn together, thousands at a time."""
    which = np.full(high * wide, -1, np.int32)
    share = np.zeros((high * wide, 3), np.float32)
    front = np.full(high * wide, -np.inf, np.float64)
    x, y, z = across[faces], up[faces], near[faces]
    area = (x[:, 1] - x[:, 0]) * (y[:, 2] - y[:, 0]) - (x[:, 2] - x[:, 0]) * (y[:, 1] - y[:, 0])
    keep = np.abs(area) > 1e-9
    if cull:  # y runs down the picture, so what faces the eye goes round the other way
        keep &= area < 0
    x0, x1 = np.maximum(np.ceil(x.min(1) - 0.5), 0).astype(int), np.minimum(np.floor(x.max(1) - 0.5), wide - 1).astype(int)
    y0, y1 = np.maximum(np.ceil(y.min(1) - 0.5), 0).astype(int), np.minimum(np.floor(y.max(1) - 0.5), high - 1).astype(int)
    keep &= (x1 >= x0) & (y1 >= y0)
    size = np.ceil(np.log2(np.maximum(np.maximum(x1 - x0, y1 - y0) + 1, 1))).astype(int)
    for power in np.unique(size[keep]):
        side, those = 2 ** int(power), np.nonzero(keep & (size == power))[0]
        for start in range(0, len(those), max(1, 2_000_000 // side**2)):
            t = those[start : start + max(1, 2_000_000 // side**2)]
            i, j = x0[t, None, None] + np.arange(side)[None, None], y0[t, None, None] + np.arange(side)[None, :, None]
            px, py = i + 0.5, j + 0.5
            (ax, bx, cx), (ay, by, cy) = (x[t, k][:, None, None] for k in range(3)), (y[t, k][:, None, None] for k in range(3))
            whole = area[t][:, None, None]
            u = ((bx - px) * (cy - py) - (cx - px) * (by - py)) / whole
            v = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / whole
            w = 1.0 - u - v
            inside = (u >= -1e-6) & (v >= -1e-6) & (w >= -1e-6) & (i <= x1[t, None, None]) & (j <= y1[t, None, None])
            if not inside.any():
                continue
            mine = np.nonzero(inside)[0]
            at = (j * wide + i)[inside]
            u, v, w = u[inside], v[inside], w[inside]
            depth = u * z[t[mine], 0] + v * z[t[mine], 1] + w * z[t[mine], 2]
            order = np.argsort(depth, kind="stable")  # the nearest is written last
            order = order[depth[order] > front[at[order]]]
            front[at[order]] = depth[order]
            which[at[order]] = t[mine[order]]
            share[at[order]] = np.stack((u, v, w), -1)[order]
    return which.reshape(high, wide), share.reshape(high, wide, 3), front.reshape(high, wide)


def at_dots(values, faces, which, share):
    """What a value held at the points comes to at each dot that `draw` drew. Nothing is nought."""
    seen = which >= 0
    out = np.zeros(which.shape + values.shape[1:], np.float64)
    corners = values[faces[which[seen]]]
    weights = share[seen].astype(np.float64)
    out[seen] = np.einsum("nk,nk...->n...", weights, corners)
    return out


def sample(picture, x, y):
    """A picture read between its dots, x and y in dots from the top left corner. Past its edge it is as at the edge."""
    import cv2

    x, y = np.asarray(x, np.float32), np.asarray(y, np.float32)
    if x.ndim == 2:
        return cv2.remap(picture, x - 0.5, y - 0.5, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    n, wide = len(x), 1024  # a long list goes in folded: a picture may not be wider than 32,000 dots
    fold = lambda v: np.pad(v, (0, -n % wide), mode="edge").reshape(-1, wide) - 0.5
    flat = cv2.remap(picture, fold(x), fold(y), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    return flat.reshape((-1,) + picture.shape[2:])[:n]


def linear(c):
    c = np.asarray(c, np.float64)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


LIGHT = linear(np.arange(256) / 255)  # the same, for the 256 steps of a picture


def printed(c):
    """Light back to the numbers a picture holds."""
    c = np.clip(np.asarray(c, np.float64), 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def smooth(t):
    t = np.clip(t, 0.0, 1.0)
    return t * t * (3 - 2 * t)
