# Step 2 for a head: brings the scan's 16,000 triangles down to what a phone can draw ten of, without
# losing who he is. Triangles go where a face is told from another (eyes, lips, nose, ears) and are
# taken from hair and neck. Each of the three meshes a player is drawn from has its own, and each is
# sewn point for point on to the ring of the body it belongs to.
#
#   assets-src/heads/venv/Scripts/python tools/art/heads/thin.py p0 [p1 ...]     reads work/<who>_fine.npz, writes work/<who>_thin.npz
import heapq
import os
import sys

import cv2
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

import neck
from shared import ATHLETE, SIDES, WORK, draw, links_of, normals, sample, say
from solid import onto, solid

FLAT = 1600  # as in scan.py
SEWN = 0.012  # metres over the cut where the head's own mesh ends. Between there and the cut is one row of triangles
GOALS = {"plain": (2300, 520, 130), "usual": (3000, 640, 150), "rich": (3500, 760, 170)}  # triangles: close, far, and for shadows and reflections
KIND = {"p6": "plain", "p1": "plain", "p0": "rich", "p2": "rich", "p3": "rich", "p9": "rich"}
WOVEN = {"p2": (2, 1), "p3": (3, 1), "p8": (3, 2), "p9": (3, 1)}  # whose hair is built again (solid.py), and how wide a gap and a thread go, in cubes of 2 mm
WOVEN_GOAL = 24000  # triangles such a head is first brought down to: as many as a scan has
HAIR, NECK, FACE, CLOTH, BAND = 1, 2, 3, 4, 5

# points of the 478 that lie round each eye, on the lips, the nose and the brows
EYES = (33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246, 263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466)
LIPS = (61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185, 13, 14, 78, 308)
NOSE = (1, 2, 98, 327, 4, 5, 195, 197, 6, 45, 275, 220, 440, 64, 294, 48, 278, 129, 358)
BROWS = (70, 63, 105, 66, 107, 336, 296, 334, 293, 300)


def seen_from(points, side, field):
    """Where in that side's photograph each point of the scan falls, in its dots. The points come as a list or as a picture of them."""
    right, _ = SIDES[side]
    x, y = (points @ right + 1) * FLAT / 2, (1 - points[..., 1]) * FLAT / 2
    quarter = field.shape[0] / FLAT
    return np.stack([sample(field[..., k], x * quarter, y * quarter) for k in (0, 1)], -1)


def fronts(points, faces, side):
    """How near the head comes at each dot, seen from that side."""
    right, eye = SIDES[side]
    _, _, front = draw((points @ right + 1) * 400, (1 - points[:, 1]) * 400, points @ eye, faces, 800, 800)
    return cv2.dilate(np.where(np.isfinite(front), front, -9).astype(np.float32), np.ones((3, 3), np.uint8))


def in_sight(points, side, front):
    """Whether nothing of the head is in front of a point, seen from that side."""
    right, eye = SIDES[side]
    return points @ eye > sample(front, (points @ right + 1) * 400, (1 - points[..., 1]) * 400) - 0.03


def kinds_of(fine):
    """How much each point is hair, neck, face, cloth and band: what the photographs that see it best say."""
    scan, faces = fine["scan"], fine["faces"]
    way = normals(scan, faces)
    total, weight = np.zeros((len(scan), 6)), np.zeros(len(scan)) + 1e-6
    for side, (_, eye) in SIDES.items():
        w = np.clip(way @ eye, 0, 1) ** 2 * (0.02 + in_sight(scan, side, fronts(scan, faces, side))) + 1e-5
        at = seen_from(scan, side, fine[f"field_{side}"]) / 4
        picture = fine[f"kinds_{side}"].astype(np.float32) / 255
        for k in range(6):
            total[:, k] += w * sample(picture[..., k], at[:, 0], at[:, 1])
        weight += w
    kinds = total / weight[:, None]
    # nobody was photographed from above: the crown is what the head round about it is
    links, crown = links_of(len(scan), faces), (way[:, 1] > 0.62) & (scan[:, 1] > np.percentile(scan[:, 1], 80))
    for _ in range(300):
        kinds[crown] = (links[crown] @ kinds)
    kinds[:, 0] = 0  # a point of the head is never the grey behind it
    return kinds / np.maximum(kinds.sum(1, keepdims=True), 1e-6)


def near_marks(points, marks, which, reach):
    return np.exp(-((cKDTree(marks[list(which)]).query(points)[0] / reach) ** 2))


def worth(points, kinds, marks):
    """How much it matters that the surface stays where it is, point by point."""
    skin, hair, band = kinds[:, FACE], kinds[:, HAIR], kinds[:, BAND] + kinds[:, CLOTH]
    out = 0.5 * kinds[:, NECK] + 1.6 * skin + 0.35 * hair + 0.6 * band
    front = points[:, 2] > 0.06
    for which, reach, more in ((EYES, 0.009, 9.0), (LIPS, 0.009, 6.0), (NOSE, 0.010, 5.0), (BROWS, 0.012, 2.0)):
        out += near_marks(points, marks, which, reach) * more * front
    return out


def thin(points, faces, heavy, goals, rim):
    """Takes edges away one at a time, always the one that is missed least, and gives the mesh at each of the goals (triangles,
    most first). `rim` is the neck's open edge: its points stay on the cut and only draw closer to each other along it."""
    p = [tuple(map(float, q)) for q in points]
    tri = [tuple(map(int, f)) for f in faces]
    alive = [True] * len(tri)
    of = [set() for _ in p]
    for t, f in enumerate(tri):
        for i in f:
            of[i].add(t)
    # what it costs to leave the planes about each point, as the ten numbers of a symmetric form
    q = np.zeros((len(p), 10))
    a, b, c = (points[faces[:, k]] for k in range(3))
    across = np.cross(b - a, c - a)
    size = np.linalg.norm(across, axis=1)
    n = across / np.maximum(size, 1e-15)[:, None]
    d = -(n * a).sum(1)

    def form(n, d, w):
        x, y, z = n.T
        return np.stack((x * x, x * y, x * z, x * d, y * y, y * z, y * d, z * z, z * d, d * d), 1) * w[:, None]

    planes = form(n, d, size / 6)
    for k in range(3):
        np.add.at(q, faces[:, k], planes)
    # a light pull towards where the point is: keeps triangles even where the surface is flat
    own = np.zeros((len(p), 10))
    x, y, z = points.T
    own[:, 0] = own[:, 4] = own[:, 7] = 1
    own[:, 3], own[:, 6], own[:, 8], own[:, 9] = -x, -y, -z, (points**2).sum(1)
    room = np.zeros(len(p))
    for k in range(3):
        np.add.at(room, faces[:, k], size / 6)
    q += own * (room * 2.5e-3)[:, None]
    q *= heavy[:, None]
    # the rim holds its line and its plane
    edges = {}
    for t, f in enumerate(tri):
        for i, j in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0])):
            edges.setdefault((min(i, j), max(i, j)), []).append(t)
    on_rim = [bool(r) for r in rim]
    for (i, j), ts in edges.items():
        if len(ts) == 1:
            side = np.cross(points[j] - points[i], n[ts[0]])
            side /= max(np.linalg.norm(side), 1e-12)
            wall = form(side[None], np.array([-(side @ points[i])]), np.array([np.sum((points[j] - points[i]) ** 2) * 20]))[0]
            flat = form(neck.RISE[None], np.array([-(neck.RISE @ points[i])]), np.array([np.sum((points[j] - points[i]) ** 2) * 200]))[0]
            for v in (i, j):
                q[v] += wall + flat
    q = [tuple(row) for row in q.tolist()]
    stamp = [0] * len(p)
    around = lambda i: {v for t in of[i] for v in tri[t]} - {i}

    def cost(i, j):
        s = [g + h for g, h in zip(q[i], q[j])]
        xx, xy, xz, xd, yy, yz, yd, zz, zd, dd = s

        def off(v):
            x, y, z = v
            return xx * x * x + yy * y * y + zz * z * z + 2 * (xy * x * y + xz * x * z + yz * y * z + xd * x + yd * y + zd * z) + dd

        if on_rim[i] != on_rim[j]:
            at = p[i] if on_rim[i] else p[j]
            return max(off(at), 0.0), at
        ca, cb, cc = yy * zz - yz * yz, xz * yz - xy * zz, xy * yz - xz * yy
        det = xx * ca + xy * cb + xz * cc
        mid = tuple((g + h) / 2 for g, h in zip(p[i], p[j]))
        choices = [mid, p[i], p[j]]
        if abs(det) > 1e-30:
            best = (
                -(xd * ca + yd * cb + zd * cc) / det,
                -(xd * cb + yd * (xx * zz - xz * xz) + zd * (xy * xz - xx * yz)) / det,
                -(xd * cc + yd * (xy * xz - xx * yz) + zd * (xx * yy - xy * xy)) / det,
            )
            reach = sum((g - h) ** 2 for g, h in zip(p[i], p[j]))
            if sum((g - h) ** 2 for g, h in zip(best, mid)) < 4 * reach:
                choices.append(best)
        price, at = min((max(off(v), 0.0), k) for k, v in enumerate(choices))
        return price, choices[at]

    heap = []
    for i, j in edges:
        if on_rim[i] and on_rim[j] and len(edges[(i, j)]) == 2:
            continue
        price, at = cost(i, j)
        heap.append((price, i, j, 0, 0, at))
    heapq.heapify(heap)
    left, out = len(tri), []
    goals = list(goals)

    def keep():
        f = np.array([t for t, a in zip(tri, alive) if a])
        used = np.unique(f)
        to = np.full(len(p), -1)
        to[used] = np.arange(len(used))
        return np.array([p[i] for i in used]), to[f], np.array([on_rim[i] for i in used])

    while heap and goals:
        price, i, j, si, sj, at = heapq.heappop(heap)
        if stamp[i] != si or stamp[j] != sj:
            continue
        both = of[i] & of[j]
        if not both or len(around(i) & around(j)) != len(both):
            continue  # taking it would pinch the surface together
        spoils = False
        for v in (i, j):
            for t in of[v] - both:
                f = tri[t]
                k = f.index(v)
                (bx, by, bz), (cx, cy, cz), (ox, oy, oz) = p[f[(k + 1) % 3]], p[f[(k + 2) % 3]], p[v]
                ex, ey, ez = cx - bx, cy - by, cz - bz
                gx, gy, gz = ox - bx, oy - by, oz - bz
                hx, hy, hz = at[0] - bx, at[1] - by, at[2] - bz
                wx, wy, wz = ey * gz - ez * gy, ez * gx - ex * gz, ex * gy - ey * gx
                nx, ny, nz = ey * hz - ez * hy, ez * hx - ex * hz, ex * hy - ey * hx
                was, now = (wx * wx + wy * wy + wz * wz) ** 0.5, (nx * nx + ny * ny + nz * nz) ** 0.5
                if now < 1e-10 or (wx * nx + wy * ny + wz * nz) < 0.25 * was * now:
                    spoils = True
                    break
            if spoils:
                break
        if spoils:
            continue
        p[i] = at
        q[i] = tuple(g + h for g, h in zip(q[i], q[j]))
        on_rim[i] = on_rim[i] or on_rim[j]
        for t in both:
            alive[t] = False
            for v in tri[t]:
                of[v].discard(t)
        for t in list(of[j]):
            tri[t] = tuple(i if v == j else v for v in tri[t])
            of[i].add(t)
        of[j].clear()
        left -= len(both)
        stamp[i] += 1
        stamp[j] += 1
        for v in around(i):
            if on_rim[i] and on_rim[v] and len(of[i] & of[v]) == 2:
                continue
            price, at = cost(i, v)
            a_, b_ = (i, v) if i < v else (v, i)
            heapq.heappush(heap, (price, a_, b_, stamp[a_], stamp[b_], at))
        while goals and left <= goals[0]:
            out.append(keep())
            goals.pop(0)
    return out


def sew(head, rim, ring_points):
    """One row of triangles from the head's open edge down to the body's ring. Both go round the neck: each step takes the nearer next point."""
    centre = ring_points.mean(0)
    turn = lambda v: np.arctan2(v[:, 0] - centre[0], v[:, 2] - centre[2])
    upper = np.nonzero(rim)[0]
    upper = upper[np.argsort(turn(head[upper]))]
    lower = np.argsort(turn(ring_points))
    at_u, at_l = turn(head[upper]), turn(ring_points[lower])
    start = int(np.argmin(np.abs(np.angle(np.exp(1j * (at_l - at_u[0]))))))
    lower, at_l = np.roll(lower, -start), np.unwrap(np.roll(at_l, -start))
    at_u = np.unwrap(at_u)
    at_l += 2 * np.pi * np.round((at_u[0] - at_l[0]) / (2 * np.pi))
    u, l, faces = 0, 0, []
    m, n = len(upper), len(lower)
    while u < m or l < n:
        next_u = at_u[u + 1] if u + 1 < m else at_u[0] + 2 * np.pi if u < m else np.inf
        next_l = at_l[l + 1] if l + 1 < n else at_l[0] + 2 * np.pi if l < n else np.inf
        top, foot = upper[u % m], len(head) + lower[l % n]
        if next_u <= next_l:
            faces.append((top, foot, upper[(u + 1) % m]))
            u += 1
        else:
            faces.append((top, foot, len(head) + lower[(l + 1) % n]))
            l += 1
    return np.array(faces)


def largest(points, faces):
    """Only the head itself: a scan leaves single hairs hanging about it as pieces of their own."""
    count = len(points)
    links = coo_matrix((np.ones(len(faces) * 3), (faces.reshape(-1), np.roll(faces, -1, 1).reshape(-1))), shape=(count, count))
    _, piece = connected_components(links, directed=False)
    return faces[piece[faces[:, 0]] == np.argmax(np.bincount(piece[faces[:, 0]]))]


def close(points, faces):
    """The mesh with a lid over its open edge at the neck, so that it has an inside."""
    edges = np.concatenate((faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]))
    count = {}
    for a, b in edges:
        count[(min(a, b), max(a, b))] = count.get((min(a, b), max(a, b)), 0) + 1
    rim = [(a, b) for a, b in edges if count[(min(a, b), max(a, b))] == 1]
    middle = int(np.argmin(np.linalg.norm(points - points[np.unique(rim)].mean(0), axis=1)))
    return np.concatenate((faces, np.array([(b, a, middle) for a, b in rim])))


def make(who):
    fine = dict(np.load(os.path.join(WORK, f"{who}_fine.npz")))
    fine["faces"] = largest(fine["scan"], fine["faces"])
    points, faces = fine["points"], fine["faces"]
    kinds = kinds_of(fine)
    if who in WOVEN:
        points, faces = solid(points, close(points, faces), kinds[:, HAIR], *WOVEN[who])
        faces = largest(points, faces)
        nearest = cKDTree(fine["points"]).query(points)[1]
        ((points, faces, _),) = thin(points, faces, worth(points, kinds[nearest], fine["marks"]), (WOVEN_GOAL,), np.zeros(len(points), bool))
        old, corner, share, _ = onto(points, fine["points"], fine["faces"])
        carry = lambda v: np.einsum("nk,nkc->nc", share, v[fine["faces"][corner]])
        fine["scan"] = carry(fine["scan"]) + (points - old) / (fine["true"] * fine["size"])
        fine["uv"], kinds = carry(fine["uv"]), carry(kinds)
        fine["points"], fine["faces"] = points, faces
        say(who, f"hair built again: {len(faces)} triangles")
    heavy = worth(points, kinds, fine["marks"])
    carried = {"POSITION": points, "NORMAL": normals(points, faces), "heavy": heavy[:, None], "index": faces, "JOINTS_0": np.zeros((len(points), 4), int), "WEIGHTS_0": np.tile((1.0, 0, 0, 0), (len(points), 1))}
    top = neck.cut(carried, SEWN, keep_below=False)
    top["index"] = largest(top["POSITION"], top["index"])
    top = neck.tidy(top)
    edges = np.sort(np.concatenate((top["index"][:, [0, 1]], top["index"][:, [1, 2]], top["index"][:, [2, 0]])), 1)
    pair, times = np.unique(edges, axis=0, return_counts=True)
    rim = np.zeros(len(top["POSITION"]), bool)
    rim[pair[times == 1].reshape(-1)] = True
    meshes = thin(top["POSITION"], top["index"], top["heavy"][:, 0], GOALS[KIND.get(who, "usual")], rim)
    out = {"kinds": kinds, "fine": points, "fine_scan": fine["scan"], "fine_faces": faces, "fine_uv": fine["uv"]}
    for level, ((_, skin), (head, tri, edge)) in enumerate(zip(neck.bodies(os.path.join(ATHLETE, "athlete_raw.glb"))[0], meshes)):
        body = neck.cut(skin, 0.0)
        ring_points = body["POSITION"][neck.ring(body, 0.0)]
        seam = sew(head, edge, ring_points)
        whole = np.concatenate((head, ring_points))
        out[f"points_{level}"], out[f"faces_{level}"] = whole, np.concatenate((tri, seam))
        out[f"ring_{level}"] = np.arange(len(head), len(whole))
        say(who, f"mesh {level}: {len(whole)} points, {len(tri)} triangles and {len(seam)} to sew it on")
    np.savez_compressed(os.path.join(WORK, f"{who}_thin.npz"), **out)


if __name__ == "__main__":
    for who in [a for a in sys.argv[1:] if not a.startswith("--")]:
        make(who)
