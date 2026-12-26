# Loose curls come out of a scan as hundreds of little loops, and combed hair with holes where single
# hairs were taken off it. No reducer can close a loop, so such a head is built again out of small
# cubes: whatever gap in the hair is narrower than a few millimetres is filled, whatever sticks out of
# it as a thread goes, and the face is laid back exactly where the scan has it.
import numpy as np
from scipy.ndimage import binary_dilation, binary_erosion, gaussian_filter, generate_binary_structure, iterate_structure
from scipy.spatial import cKDTree

from shared import normals

CUBE = 0.002  # metres


def filled(points, faces, low, shape):
    """Which cubes are inside a closed mesh: along each upright column, what goes in must come out."""
    steps = np.zeros((shape[0], shape[1] + 1, shape[2]), np.int32)
    p = (points - low) / CUBE
    a, b, c = (p[faces[:, k]] for k in range(3))
    area = (b[:, 0] - a[:, 0]) * (c[:, 2] - a[:, 2]) - (c[:, 0] - a[:, 0]) * (b[:, 2] - a[:, 2])
    x0, x1 = np.ceil(np.minimum(np.minimum(a, b), c)[:, 0] - 0.5).astype(int), np.floor(np.maximum(np.maximum(a, b), c)[:, 0] - 0.5).astype(int)
    z0, z1 = np.ceil(np.minimum(np.minimum(a, b), c)[:, 2] - 0.5).astype(int), np.floor(np.maximum(np.maximum(a, b), c)[:, 2] - 0.5).astype(int)
    # columns are taken a hair's breadth off the middle of their cubes, so none runs exactly along an edge
    ox, oz = 0.5 + 1.37e-4, 0.5 + 2.11e-4
    for t in np.nonzero((x1 >= x0) & (z1 >= z0) & (np.abs(area) > 1e-12))[0]:
        gx, gz = np.meshgrid(np.arange(x0[t], x1[t] + 1), np.arange(z0[t], z1[t] + 1), indexing="ij")
        px, pz = gx + ox, gz + oz
        u = ((b[t, 0] - px) * (c[t, 2] - pz) - (c[t, 0] - px) * (b[t, 2] - pz)) / area[t]
        v = ((c[t, 0] - px) * (a[t, 2] - pz) - (a[t, 0] - px) * (c[t, 2] - pz)) / area[t]
        w = 1 - u - v
        on = (u >= 0) & (v >= 0) & (w >= 0)
        if not on.any():
            continue
        y = u * a[t, 1] + v * b[t, 1] + w * c[t, 1]
        at = np.clip(np.ceil(y[on] - 0.5).astype(int), 0, shape[1])
        np.add.at(steps, (gx[on], at, gz[on]), 1 if area[t] > 0 else -1)
    return np.cumsum(steps, axis=1)[:, :-1] > 0


def skin_of(field, low):
    """The surface where a field goes through nought: one point in every cube it passes, four of them to a face."""
    inside = field > 0
    nx, ny, nz = (s - 1 for s in field.shape)
    total, count = np.zeros((nx, ny, nz, 3)), np.zeros((nx, ny, nz))
    corner = lambda i, j, k: (slice(i, nx + i), slice(j, ny + j), slice(k, nz + k))
    for axis in range(3):
        others = [k for k in range(3) if k != axis]
        for g in (0, 1):
            for h in (0, 1):
                start = [0, 0, 0]
                start[others[0]], start[others[1]] = g, h
                end = list(start)
                end[axis] = 1
                a, b = field[corner(*start)], field[corner(*end)]
                cross = (a > 0) != (b > 0)
                t = np.where(cross, a / np.where(cross, a - b, 1), 0)
                for k in range(3):
                    total[..., k] += np.where(cross, start[k] + (t if k == axis else 0), 0)
                count += cross
    active = count > 0
    number = np.full((nx, ny, nz), -1)
    number[active] = np.arange(active.sum())
    points = (total[active] / count[active][:, None] + np.argwhere(active) + 0.5) * CUBE + low
    quads = []
    for axis in range(3):
        o = [k for k in range(3) if k != axis]
        here = [slice(None)] * 3
        there = [slice(None)] * 3
        here[axis], there[axis] = slice(0, -1), slice(1, None)
        change = inside[tuple(here)] != inside[tuple(there)]
        at = np.argwhere(change)
        at = at[(at[:, o[0]] > 0) & (at[:, o[1]] > 0) & (at[:, o[0]] < field.shape[o[0]] - 1) & (at[:, o[1]] < field.shape[o[1]] - 1)]
        out = inside[tuple(at.T)]
        ring = []
        for g, h in ((0, 0), (1, 0), (1, 1), (0, 1)):
            c = at.copy()
            c[:, o[0]] -= g
            c[:, o[1]] -= h
            ring.append(number[tuple(c.T)])
        ring = np.stack(ring, 1)
        # the way round that faces out: it differs with the axis and with which side is the inside
        flip = ~out if axis != 1 else out
        ring[flip] = ring[flip][:, ::-1]
        quads.append(ring)
    q = np.concatenate(quads)
    q = q[(q >= 0).all(1)]
    d = np.linalg.norm(points[q[:, 0]] - points[q[:, 2]], axis=1) <= np.linalg.norm(points[q[:, 1]] - points[q[:, 3]], axis=1)
    return points, np.concatenate((np.where(d[:, None], q[:, [0, 1, 2]], q[:, [0, 1, 3]]), np.where(d[:, None], q[:, [0, 2, 3]], q[:, [1, 2, 3]])))


def onto(points, target, faces, near=8):
    """The nearest place on a mesh for each point, looked for among the faces about its nearest few points."""
    middle = target[faces].mean(1)
    _, pick = cKDTree(middle).query(points, k=near)
    best, where, face, share = np.full(len(points), np.inf), points.copy(), np.zeros(len(points), int), np.zeros((len(points), 3))
    for k in range(near):
        f = faces[pick[:, k]]
        a, b, c = target[f[:, 0]], target[f[:, 1]], target[f[:, 2]]
        ab, ac, ap = b - a, c - a, points - a
        d1, d2, d3 = (ab * ab).sum(1), (ab * ac).sum(1), (ac * ac).sum(1)
        e1, e2 = (ap * ab).sum(1), (ap * ac).sum(1)
        det = np.maximum(d1 * d3 - d2 * d2, 1e-24)
        v, w = (d3 * e1 - d2 * e2) / det, (d1 * e2 - d2 * e1) / det
        # outside the triangle: the nearest place on its nearest edge
        out = (v < 0) | (w < 0) | (v + w > 1)
        tries = []
        for i, (p, q) in enumerate(((a, b), (a, c), (b, c))):
            along = np.clip(((points - p) * (q - p)).sum(1) / np.maximum(((q - p) ** 2).sum(1), 1e-24), 0, 1)
            tries.append((np.linalg.norm(points - (p + (q - p) * along[:, None]), axis=1), along))
        which = np.argmin(np.stack([t[0] for t in tries], 1), 1)
        along = np.stack([t[1] for t in tries], 1)[np.arange(len(points)), which]
        ev, ew = np.choose(which, (along, 0 * along, 1 - along)), np.choose(which, (0 * along, along, along))
        v, w = np.where(out, ev, v), np.where(out, ew, w)
        at = a + ab * v[:, None] + ac * w[:, None]
        far = np.linalg.norm(points - at, axis=1)
        better = far < best
        best[better], where[better], face[better] = far[better], at[better], pick[better, k]
        share[better] = np.stack((1 - v - w, v, w), 1)[better]
    return where, face, share, best


def ball(cubes):
    return iterate_structure(generate_binary_structure(3, 1), cubes) if cubes > 1 else generate_binary_structure(3, 2)


def solid(points, faces, hair, gap, thread):
    """The head built again. `hair` is how much each point is hair, `gap` and `thread` how many cubes wide a hole that is filled and a hair that goes may be."""
    low = points.min(0) - CUBE * (gap + 4)
    shape = tuple(np.ceil((points.max(0) - low) / CUBE + gap + 4).astype(int))
    was = filled(points, faces, low, shape)
    shut = binary_erosion(binary_dilation(was, ball(gap)), ball(gap)) | was
    kept = binary_dilation(binary_erosion(shut, ball(thread)), ball(thread)) & shut
    tree = cKDTree(points)
    changed = np.argwhere(shut & ~was | was & ~kept)
    in_hair = hair[tree.query((changed + 0.5) * CUBE + low)[1]] > 0.45
    now = was.copy()
    now[tuple(changed[in_hair].T)] = kept[tuple(changed[in_hair].T)]
    made, tri = skin_of(gaussian_filter(now.astype(np.float32), 0.9) - 0.5, low)
    _, nearest = tree.query(made)
    skin = np.clip((0.55 - hair[nearest]) / 0.25, 0, 1)[:, None]
    where, _, _, far = onto(made, points, faces)
    skin = skin * (far < 0.004)[:, None]
    made = made * (1 - skin) + where * skin
    return made, tri


__all__ = ["normals", "onto", "solid"]
