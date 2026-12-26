# Step 3 for a head: its two pictures, and where on them each point of its three meshes lies.
#
# The head is laid out on six flat charts, as if photographed straight on from the front, both sides,
# behind, above and below. Each dot of a chart is a place on the scan, and its colour is what the
# photographs that see that place best have there. The studio's own light is taken out again, so the
# game can light him, and towards the neck his skin turns into the skin of the body he stands on. The
# second picture says which way the surface leans where the mesh is too coarse to show it, and
# whether it is skin or something dull: hair, a beard, a headband.
#
#   assets-src/heads/venv/Scripts/python tools/art/heads/paint.py p0 [p1 ...]     writes work/<who>_head.npz, _colour.png and _lie.png
import os
import sys

import cv2
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt
from scipy.spatial import cKDTree

import neck
from scan import SHAVED, filled, load, person_in
from shared import ATHLETE, HEADS, LIGHT, PUBLIC, SIDES, UP, WORK, at_dots, draw, links_of, normals, printed, sample, say, smooth, spread, unit
from thin import BAND, CLOTH, FACE, HAIR, NECK, fronts, in_sight, seen_from

PICTURE, OVER = 512, 2  # dots to a side, and how many times finer it is worked out
# which way is right in each chart, which way is up, and its place in the picture: left, top, right and foot
CHARTS = {
    "front": (SIDES["front"][0], UP, (0, 0, 256, 512)),
    "left": (SIDES["left"][0], UP, (256, 0, 384, 264)),
    "right": (SIDES["right"][0], UP, (384, 0, 512, 264)),
    "back": (SIDES["back"][0], UP, (256, 264, 408, 512)),
    "top": (np.array((1.0, 0, 0)), np.array((0, 0, -1.0)), (408, 264, 512, 404)),
    "under": (np.array((1.0, 0, 0)), np.array((0, 0, 1.0)), (408, 404, 512, 512)),
}
NAMES = list(CHARTS)
EYE = np.array([np.cross(right, up) for right, up, _ in CHARTS.values()])
MARGIN = 3  # dots between a chart's edge and what is drawn on it
SEAM = 0.06  # metres over the cut by which his skin is all his own
HEAD = 6  # the part's number (src/render/look.ts)
LOOSE = {"p2": (1.835, 0.05)}  # whose hair hangs: from how high up it swings, and how far down it swings freely
HANGS = 1.875  # metres up: no hair hangs clear of a neck above this
DYED = {"p7": (0.0110, 0.0350, 0.0860)}  # a headband whose own colour goes with one strip only is dyed one that goes with both: navy, in linear light


def liking(points, way, soft, hair, marks):
    """How well each chart would show each point: the more squarely the better, with a word in for the face."""
    score = way * (1 - hair[:, None]) + soft * hair[:, None]
    chin = marks[152]
    face = smooth((points[:, 2] - 0.055) / 0.03) * smooth((points[:, 1] - chin[1] + 0.012) / 0.012)
    score[:, 0] += 0.06 + 0.34 * face
    score[:, 4] -= np.where(points[:, 1] > marks[10][1] - 0.02, 0.12, 3.0)  # from above only the crown is seen
    below = (points[:, 1] < chin[1] + 0.012) & (points[:, 2] > 0.03)
    score[:, 5] -= np.where(below, 0.22, 3.0)
    return score


def choose(points, faces, score_at, hair_at):
    """Which chart each triangle of a mesh goes on. A stray one goes with its neighbours, so there are few edges."""
    score = score_at[faces].mean(1)
    own = unit(np.cross(points[faces[:, 1]] - points[faces[:, 0]], points[faces[:, 2]] - points[faces[:, 0]])) @ EYE.T
    bare = hair_at[faces].mean(1) < 0.4
    score = np.where(bare[:, None] & (own < 0.1), score - 1.5, score)
    best = score.argmax(1)
    edge = {}
    for t, f in enumerate(faces):
        for i, j in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0])):
            edge.setdefault((min(i, j), max(i, j)), []).append(t)
    beside = [[] for _ in faces]
    for pair in edge.values():
        if len(pair) == 2:
            beside[pair[0]].append(pair[1])
            beside[pair[1]].append(pair[0])
    for _ in range(6):
        for t, around in enumerate(beside):
            seen = np.bincount(best[around], minlength=6) if around else np.zeros(6)
            most = int(seen.argmax())
            if seen[most] >= 2 and most != best[t] and score[t, best[t]] - score[t, most] < 0.45:
                best[t] = most
    return best


def chart_boxes(meshes, chosen):
    """What of the head each chart has to show, in metres: its left, right, foot and top."""
    out = {}
    for c, (right, up, _) in enumerate(CHARTS.values()):
        p = np.concatenate([points[np.unique(faces[pick == c])] for (points, faces), pick in zip(meshes, chosen)])
        x, y = p @ right, p @ up
        out[c] = (x.min(), x.max(), y.min(), y.max()) if len(p) else (0, 1, 0, 1)
    return out


def on_chart(points, c, boxes):
    """Where points fall in the picture, in its dots, by way of chart `c`."""
    right, up, (left, top, end, foot) = CHARTS[NAMES[c]]
    x0, x1, y0, y1 = boxes[c]
    wide, tall = end - left - 2 * MARGIN, foot - top - 2 * MARGIN
    return left + MARGIN + (points @ right - x0) / (x1 - x0) * wide, top + MARGIN + (y1 - points @ up) / (y1 - y0) * tall


def lay_out(points, faces, pick, boxes):
    """Splits points on the edge between two charts: one for each. Gives where each came from, its place in the picture and the new triangles."""
    keys, faces_ = {}, np.empty_like(faces)
    for t, f in enumerate(faces):
        for k, i in enumerate(f):
            faces_[t, k] = keys.setdefault((int(i), int(pick[t])), len(keys))
    source, chart = np.array(list(keys)).T
    at = np.empty((len(source), 2))
    for c in range(6):
        mine = chart == c
        at[mine] = np.stack(on_chart(points[source[mine]], c, boxes), -1)
    return source, at / PICTURE, faces_


def middle(values, weight):
    """The middle of some colours, leaving out the odd ones."""
    keep = weight > 0.05
    return np.median(values[keep], axis=0) if keep.sum() > 30 else None


class Head:
    def __init__(self, who):
        self.who = who
        fine, thin = dict(np.load(os.path.join(WORK, f"{who}_fine.npz"))), dict(np.load(os.path.join(WORK, f"{who}_thin.npz")))
        self.fields = {side: fine[f"field_{side}"] for side in SIDES}
        self.marks = fine["marks"]
        self.points, self.scan, self.faces = thin["fine"], thin["fine_scan"], thin["fine_faces"]
        self.kinds = thin["kinds"]
        self.meshes = [(thin[f"points_{n}"], thin[f"faces_{n}"]) for n in range(3)]
        self.rings = [thin[f"ring_{n}"] for n in range(3)]
        self.links = links_of(len(self.points), self.faces)
        if who in LOOSE:
            # the ends of his hair hang clear of the neck. The photographs show skin behind and beside them, but there is none on them
            self.hangs = self.hanging()
            self.kinds[self.hangs] = np.eye(6)[HAIR]
        self.hair = np.clip(spread(self.kinds[:, HAIR], self.links, 4), 0, 1)
        self.cloth = np.clip(self.kinds[:, BAND] + self.kinds[:, CLOTH], 0, 1)
        self.way = unit(spread(normals(self.points, self.faces), self.links, 2, 0.5))
        self.scan_way = normals(self.scan, self.faces)
        self.soft = unit(spread(self.way, self.links, 60))  # the way the whole of the hair faces, not each lock
        (_, *_), self.bones = neck.bodies(os.path.join(ATHLETE, "athlete_raw.glb"))
        self.bodies = [neck.cut(skin, 0.0) for _, skin in neck.bodies(os.path.join(ATHLETE, "athlete_raw.glb"))[0]]
        self.photos = {}
        for side in SIDES:
            photo = Image.open(os.path.join(HEADS, "views", f"{who}_{side}.jpg"))
            shrink = 1 if side == "front" else 2  # the face is wanted at its sharpest. The other pictures have more than enough
            photo = np.asarray(photo.convert("RGB").reduce(shrink) if shrink > 1 else photo.convert("RGB"))
            hair = cv2.resize(fine[f"kinds_{side}"][..., HAIR], photo.shape[1::-1], interpolation=cv2.INTER_LINEAR) / 255 if who not in SHAVED else None
            self.photos[side] = (LIGHT[filled(photo, person_in(photo), hair)].astype(np.float32), 1 / shrink)
        self.fronts = {side: fronts(self.scan, self.faces, side) for side in SIDES}
        self.ink = self.dabs(*load(who))

    def hanging(self):
        """Which points are on hair that hangs clear of the neck: behind it, and further out than what else there is at that height on that side."""
        x, y, z = self.points.T
        back = 0.03 - z  # from the middle of the neck
        out = np.hypot(x, back)
        round_ = np.arctan2(x, back)
        some = np.nonzero((y < HANGS) & (back > 0.01) & (neck.above(self.points) > 0.02))[0]
        tree = cKDTree(np.stack((round_[some] * 0.07, y[some]), 1))
        near = tree.query_ball_point(tree.data, 0.009)
        inner = np.array([out[some[n]].min() for n in near])
        found = np.zeros(len(y), bool)
        found[some[out[some] > inner + 0.007]] = True
        return found

    def dabs(self, points, uv, faces, ink):
        """The scan's own colours, as half a million dabs of paint all over it. Its picture is cut up into patches, so there is no reading it by way of a mesh that has been joined up."""
        rng = np.random.default_rng(int(self.who[1:]) + 1)
        a, b, c = (points[faces[:, k]] for k in range(3))
        size = np.linalg.norm(np.cross(b - a, c - a), axis=1)
        pick = rng.choice(len(faces), 500_000, p=size / size.sum())
        u, v = np.sqrt(rng.random(len(pick))), rng.random(len(pick))
        share = np.stack((1 - u, u * (1 - v), u * v), 1)
        place, at = (np.einsum("nk,nkc->nc", share, values[faces[pick]]) for values in (points, uv))
        return cKDTree(place), sample(LIGHT[ink].astype(np.float32), at[:, 0] * ink.shape[1], at[:, 1] * ink.shape[0])

    def own_colour(self, scan):
        """What the scan itself has at places on it."""
        tree, ink = self.ink
        flat = scan.reshape(-1, 3)
        out = np.zeros_like(flat)
        real = np.abs(flat).sum(1) > 0
        out[real] = ink[tree.query(flat[real], k=3, workers=2)[1]].mean(1)
        return out.reshape(scan.shape)

    def looks(self, scan, way, face):
        """What each photograph has at places on the scan, and how much each is to be believed there."""
        colours, weights = [], []
        for side, (_, eye) in SIDES.items():
            photo, size = self.photos[side]
            at = seen_from(scan, side, self.fields[side]) * size
            colours.append(sample(photo, at[..., 0], at[..., 1]))
            square = np.clip(way @ eye - 0.08, 0, 1)
            w = square**3 * in_sight(scan, side, self.fronts[side])
            if side == "front":
                w = w * (1 + 10 * face * smooth((square - 0.12) / 0.25))
            weights.append(w)
        return np.stack(colours), np.stack(weights)

    def on_face(self, points):
        """How much the front photograph has the last word: all of it inside the face, none at the edge of the points the face finder gives."""
        dot, low = 0.0005, self.marks[:, :2].min(0) - 0.01
        high = np.ceil((self.marks[:, :2].max(0) + 0.01 - low) / dot).astype(int)
        hull = cv2.convexHull(((self.marks[:, :2] - low) / dot).astype(np.int32))
        inside = cv2.distanceTransform(cv2.fillConvexPoly(np.zeros(high[::-1], np.uint8), hull, 1), cv2.DIST_L2, 5) * dot
        flat = points.reshape(-1, 3)
        far = sample(inside.astype(np.float32), (flat[:, 0] - low[0]) / dot, (flat[:, 1] - low[1]) / dot).reshape(-1)
        return (smooth(far / 0.022) * smooth((flat[:, 2] - 0.05) / 0.02)).reshape(points.shape[:-1])

    def even_out(self):
        """The four photographs were not lit quite alike. Each is brought to what they all say together, place by place, so that nobody sees where one takes over from another."""
        colours, weights = self.looks(self.scan, self.scan_way, self.on_face(self.points))
        skin = self.kinds[:, FACE] + self.kinds[:, NECK]
        sides, whole = list(SIDES), {"front": np.ones(3)}
        for side, others in (("left", ("front",)), ("right", ("front",)), ("back", ("left", "right"))):
            n, ratio, heavy = sides.index(side), [], []
            for other in others:
                m = sides.index(other)
                both = np.minimum(weights[n], weights[m]) * skin
                ratio.append(colours[m] * whole[other] / np.maximum(colours[n], 1e-3))
                heavy.append(both / max(both.max(), 1e-6))
            found = middle(np.concatenate(ratio), np.concatenate(heavy))
            whole[side] = np.clip(found, 0.6, 1.6) if found is not None else np.ones(3)
        own = np.stack([whole[side] for side in sides])[:, None] * colours
        heavy = np.stack([spread(w, self.links, 50) for w in weights])
        light = np.stack([spread(w[:, None] * c, self.links, 50) for w, c in zip(weights, own)])
        agreed = light.sum(0) / np.maximum(heavy.sum(0), 1e-6)[:, None]
        self.gain = []
        for k, side in enumerate(sides):
            local = (agreed + 0.004) / (light[k] / np.maximum(heavy[k], 1e-6)[:, None] + 0.004)
            sure = smooth(heavy[k] / 0.02)[:, None]
            self.gain.append(whole[side] * (np.clip(local, 0.55, 1.8) * sure + 1 - sure))
        say(self.who, "photographs evened by", ", ".join(f"{side} {np.round(whole[side], 2)}" for side in sides[1:]))

    def colour(self, scan, way, points, hair, gains):
        """The colour of places on the head, in linear light."""
        colours, weights = self.looks(scan, way, self.on_face(points))
        seen = weights.sum(0)
        blend = (colours * gains * weights[..., None]).sum(0)
        weak, unseen = 0.012, seen < 0.3
        own = np.zeros_like(blend)
        own[unseen] = self.own_colour(scan[unseen]) * (self.own[0] * (1 - hair[unseen][:, None]) + self.own[1] * hair[unseen][:, None])
        own[~unseen] = blend[~unseen] / seen[~unseen][:, None]
        return (blend + own * weak) / (seen + weak)[..., None]

    def paint(self):
        size = PICTURE * OVER
        near = lambda p: cKDTree(self.points).query(p)[1]
        n = self.way @ EYE.T
        self.score = liking(self.points, spread(n, self.links, 5), spread(self.soft @ EYE.T, self.links, 20), self.hair, self.marks)
        picks = [choose(p, f, self.score[near(p)], self.hair[near(p)]) for p, f in self.meshes]
        boxes = chart_boxes(self.meshes, picks)
        self.even_out()
        # what no photograph sees takes the scan's own colours, brought to the photographs' level: once for skin and once for hair
        self.own = np.ones((2, 3))
        colours, weights = self.looks(self.scan, self.scan_way, 0)
        seen = (colours * np.stack(self.gain) * weights[..., None]).sum(0) / np.maximum(weights.sum(0), 1e-6)[:, None]
        own = self.own_colour(self.scan)
        for k, which in enumerate((self.kinds[:, FACE] + self.kinds[:, NECK], self.kinds[:, HAIR])):
            some = (weights.sum(0) > 0.3) & (which > 0.7)
            if some.sum() > 50:
                self.own[k] = np.clip(np.median(seen[some], 0) / np.maximum(np.median(own[some], 0), 1e-3), 0.3, 3)
        shape = (size, size)
        colour, way, place = np.zeros(shape + (3,)), np.zeros(shape + (3,)), np.zeros(shape + (3,))
        hair, cloth, skin, solid = np.zeros(shape), np.zeros(shape), np.zeros(shape), np.zeros(shape, bool)
        chart = np.full(shape, -1)
        for c, (_, _, (left, top, end, foot)) in enumerate(CHARTS.values()):
            wanted = self.score[self.faces].mean(1)
            x, y = on_chart(self.points, c, boxes)
            wide, tall = (end - left) * OVER, (foot - top) * OVER
            some, first = self.faces, wanted[:, c] > wanted.max(1) - 0.55
            flat = ((x - left) * OVER, (y - top) * OVER, self.points @ EYE[c])
            which, share, _ = draw(*flat, some[first], wide, tall)
            which = np.where(which >= 0, np.nonzero(first)[0][which], -1)
            behind, behind_share, _ = draw(*flat, some, wide, tall)
            gap = (which < 0) & (behind >= 0)
            which[gap], share[gap] = behind[gap], behind_share[gap]
            got = lambda v: at_dots(v, some, which, share)
            block = (slice(top * OVER, foot * OVER), slice(left * OVER, end * OVER))
            ok = which >= 0
            h, p, w = got(self.hair), got(self.points), unit(got(self.way))
            made = np.zeros((tall, wide, 3))
            made[ok] = self.colour(got(self.scan)[ok], unit(got(self.scan_way))[ok], p[ok], h[ok], np.stack([got(g)[ok] for g in self.gain]))
            rows, columns = distance_transform_edt(~ok, return_distances=False, return_indices=True)
            for whole, part in ((colour, made), (way, w), (place, p), (hair, h), (cloth, got(self.cloth)), (skin, got(np.clip(self.kinds[:, FACE] + self.kinds[:, NECK], 0, 1)))):
                whole[block] = part[rows, columns]
            solid[block], chart[block] = ok, c
        self.boxes, self.picks = boxes, picks
        self.shown = place, hair, solid
        return colour, way, place, hair, cloth, skin, solid, chart

    def daylight(self, colour, way, hair, cloth, skin, solid):
        """Takes the studio's light out: how bright the skin is by which way it faces, and that much less of it."""
        light = colour @ (0.2126, 0.7152, 0.0722)
        some = solid & (skin > 0.8) & (hair < 0.15) & (cloth < 0.1)
        some[::2] = False
        terms = lambda w: np.stack((np.ones(w.shape[:-1]), w[..., 0], w[..., 1], w[..., 2], w[..., 0] ** 2, w[..., 1] ** 2, w[..., 0] * w[..., 2], w[..., 1] * w[..., 2]), -1)
        a, b = terms(way[some]), np.log(np.maximum(light[some], 1e-4))
        keep = b > np.median(b) - 0.9  # not brows, beard and nostrils
        for _ in range(6):
            k = np.linalg.lstsq(a[keep], b[keep], rcond=None)[0]
            off = b - a @ k
            keep = (off > -0.28) & (off < 0.45)
        shade = terms(way) @ k
        level = np.median(shade[some])
        fix = np.exp(np.clip(level - shade, -0.45, 0.6) * (0.8 - 0.35 * np.clip(hair + cloth, 0, 1)))
        say(self.who, "studio light: from", np.round(np.exp(np.percentile(shade[some] - level, (3, 97))), 2), "of the middle, taken out")
        return colour * fix[..., None]

    def tone_of(self, colour, hair, cloth, skin, solid):
        """The colour of his skin: the middle of it, neither shine nor stubble."""
        some = solid & (skin > 0.85) & (hair < 0.1) & (cloth < 0.05)
        c = colour[some]
        light = c @ (0.2126, 0.7152, 0.0722)
        low, high = np.percentile(light, (40, 80))
        return c[(light > low) & (light < high)].mean(0)

    def meet_the_body(self, colour, place):
        """Brings the foot of the neck to the body's own colour, so nobody sees where one ends and the other begins."""
        kit = LIGHT[np.asarray(Image.open(os.path.join(PUBLIC, "athlete.webp")).convert("RGB"))].astype(np.float32)
        body = self.bodies[0]
        ring = neck.ring(body, 0.0)
        uv = body["TEXCOORD_0"][ring]
        there = np.stack([sample(kit, uv[:, 0] * kit.shape[1] + dx, uv[:, 1] * kit.shape[0] + dy) for dx in (-2, 0, 2) for dy in (-2, 0, 2)]).mean(0)
        base = there.mean(0)
        self.tone = self.skin * (1 - base) / (base * (1 - self.skin))
        toned = self.tone * there / (1 + (self.tone - 1) * there)
        points = body["POSITION"][ring]
        centre = points.mean(0)
        turn = lambda p: np.arctan2(p[..., 0] - centre[0], p[..., 2] - centre[2])
        order = np.argsort(turn(points))
        at, high = turn(place), neck.above(place)
        wanted = np.stack([np.interp(at, turn(points)[order], toned[order, k], period=2 * np.pi) for k in range(3)], -1)
        # his own colour just over the cut, going round
        low = (high > 0.004) & (high < 0.02) & (np.hypot(place[..., 0] - centre[0], place[..., 2] - centre[2]) < 0.1)
        steps, there_at, there_is = np.linspace(-np.pi, np.pi, 37), at[low], colour[low]
        close = [np.abs(np.angle(np.exp(1j * (there_at - s)))) < 0.2 for s in steps]
        mine = np.array([np.median(there_is[c], axis=0) if c.sum() > 20 else [np.nan] * 3 for c in close])
        good = ~np.isnan(mine[:, 0])
        own = np.stack([np.interp(at, steps[good], mine[good, k], period=2 * np.pi) for k in range(3)], -1)
        far = np.hypot(place[..., 0] - centre[0], place[..., 2] - centre[2])
        is_neck = 1 - smooth((far - 0.075) / 0.02)
        ease = (1 - smooth(high / SEAM)) * is_neck
        out = colour * np.clip(wanted / np.maximum(own, 1e-4), 0.3, 3) ** ease[..., None]
        last = (1 - smooth((high - 0.002) / 0.014)) * is_neck
        return out * (1 - last[..., None]) + wanted * last[..., None]

    def lie(self, colour, way, place, hair, cloth, chart):
        """Which way the surface leans off the close mesh, as the renderer will read it, and how dull it is."""
        points, faces = self.meshes[0]
        size = PICTURE * OVER
        facing = self.facing(0)
        base = np.zeros((size, size, 3))
        near = np.full((size, size), -np.inf)
        for c in range(6):
            mine = faces[self.picks[0] == c]
            if not len(mine):
                continue
            x, y = on_chart(points, c, self.boxes)
            which, share, front = draw(x * OVER, y * OVER, points @ EYE[c], mine, size, size)
            closer = (which >= 0) & (front > near) & (chart == c)
            base[closer] = unit(at_dots(facing, mine, which, share))[closer]
            near[closer] = front[closer]
        # locks, stubble and creases stand out as much as they catch the light in the photographs
        light = np.log(np.maximum(colour @ (0.2126, 0.7152, 0.0722), 2e-3)).astype(np.float32)
        fine = light - cv2.GaussianBlur(light, (0, 0), 5)
        height = np.clip(cv2.GaussianBlur(fine, (0, 0), 0.8), -1, 1) * (0.00012 + 0.00018 * hair + 0.00015 * cloth)
        out = np.zeros((size, size, 3))
        for c, (right, up, (left, top, end, foot)) in enumerate(CHARTS.values()):
            block = (slice(top * OVER, foot * OVER), slice(left * OVER, end * OVER))
            x0, x1, y0, y1 = self.boxes[c]
            dots = np.array(((end - left - 2 * MARGIN) / (x1 - x0), (foot - top - 2 * MARGIN) / (y1 - y0))) * OVER  # to the metre
            h = height[block]
            dx, dy = np.gradient(h, axis=1) * dots[0], np.gradient(h, axis=0) * dots[1]
            true = unit(way[block] - dx[..., None] * right + dy[..., None] * up)
            n = base[block]
            ok = (n**2).sum(-1) > 0.5
            much = (smooth((neck.above(place[block]) - 0.004) / 0.03) * (1 - 0.6 * hair[block]))[..., None]
            true = unit(true * much + n * (1 - much))
            # the renderer's own two ways along the surface: to the right in the picture and down it, both the same length at most
            flat = lambda v: v - (n @ v)[..., None] * n
            t, b = flat(right) * dots[0], flat(-up) * dots[1]
            most = 1 / np.sqrt(np.maximum(np.maximum((t * t).sum(-1), (b * b).sum(-1)), 1e-12))
            t, b = t * most[..., None], b * most[..., None]
            side = true - (true * n).sum(-1, keepdims=True) * n
            tt, bb, tb, st, sb = (t * t).sum(-1), (b * b).sum(-1), (t * b).sum(-1), (side * t).sum(-1), (side * b).sum(-1)
            det = np.maximum(tt * bb - tb * tb, 1e-3)
            m = np.stack(((st * bb - sb * tb) / det, (sb * tt - st * tb) / det, np.maximum((true * n).sum(-1), 0.25)), -1)
            rows, columns = distance_transform_edt(~ok, return_distances=False, return_indices=True)  # and on past the edge, so no seam shows
            out[block] = unit(m)[rows, columns]
        lean = out[..., :2]
        long = np.linalg.norm(lean, axis=-1, keepdims=True)
        lean = lean * np.minimum(1, 0.8 / np.maximum(long, 1e-6))
        return lean * (1, -1)  # the material turns the second round again

    def facing(self, level):
        """Which way each point of a mesh faces: as the scan does there, hair more as a whole than lock by lock, and at the ring as the body does."""
        points, _ = self.meshes[level]
        far, near = cKDTree(self.points).query(points, k=5)
        w = 1 / (far + 5e-4)
        w /= w.sum(1, keepdims=True)
        carry = lambda v: np.einsum("nk,nkc->nc", w, v[near])
        hair = (w * self.hair[near]).sum(1, keepdims=True)
        n = unit(unit(carry(self.way)) * (1 - 0.55 * hair) + unit(carry(self.soft)) * 0.55 * hair)
        body = self.bodies[level]
        n[self.rings[level]] = body["NORMAL"][neck.ring(body, 0.0)]
        return n

    def behind(self, points, source, uv, faces):
        """
        A chart shows only what is nearest, so a lock behind another, or behind the neck, would be given that one's colour.
        Triangles of hair that this befalls are given one dot instead: the nearest that is hair.
        """
        place, hair, solid = self.shown
        size = PICTURE * OVER
        middle_, dot = points[source[faces]].mean(1), np.clip((uv[faces].mean(1) * size).astype(int), 0, size - 1)
        _, near = cKDTree(self.points).query(middle_)
        lost = np.nonzero((np.linalg.norm(place[dot[:, 1], dot[:, 0]] - middle_, axis=1) > 0.007) & (self.hair[near] > 0.8))[0]
        if not len(lost):
            return source, uv, faces
        rows, columns = np.nonzero(solid & (hair > 0.85))
        _, best = cKDTree(place[rows, columns]).query(middle_[lost])
        faces = faces.copy()
        corners = source[faces[lost]].reshape(-1)
        there = np.repeat(np.stack((columns[best] + 0.5, rows[best] + 0.5), 1) / size, 3, 0)
        faces[lost] = len(source) + np.arange(len(corners)).reshape(-1, 3)
        used, faces = np.unique(faces, return_inverse=True)
        return np.concatenate((source, corners))[used], np.concatenate((uv, there))[used], faces.reshape(-1, 3)

    def dress(self, level):
        """Everything the game wants to know of each point of one mesh."""
        points, faces = self.meshes[level]
        body = self.bodies[level]
        ring = neck.ring(body, 0.0)
        source, uv, faces = self.behind(points, *lay_out(points, faces, self.picks[level], self.boxes))
        at = body["POSITION"][ring]
        centre = at.mean(0)
        turn = lambda p: np.arctan2(p[:, 0] - centre[0], p[:, 2] - centre[2])
        beside = np.abs(np.angle(np.exp(1j * (turn(points)[:, None] - turn(at)[None])))).argmin(1)
        beside[self.rings[level]] = np.arange(len(ring))
        high = np.maximum(neck.above(points), 0)
        high[self.rings[level]] = 0
        far = np.hypot(points[:, 0] - centre[0], points[:, 2] - centre[2]) / np.maximum(np.hypot(at[beside, 0] - centre[0], at[beside, 2] - centre[2]), 1e-6)
        off = smooth((far - 1.15) / 0.3) * smooth(high / 0.02)  # chin, beard and what hangs behind: they go with the head
        to_neck, to_head = smooth(high / 0.05), np.maximum(smooth(high / 0.105), off)
        head, stem = self.bones.index("head"), self.bones.index("neck_01")
        joints, weights = np.zeros((len(points), 4), int), np.zeros((len(points), 4))
        for i in range(len(points)):
            held = {}
            for j, w in zip(body["JOINTS_0"][ring[beside[i]]], body["WEIGHTS_0"][ring[beside[i]]]):
                held[int(j)] = held.get(int(j), 0) + w * (1 - to_neck[i]) * (1 - to_head[i])
            held[stem] = held.get(stem, 0) + to_neck[i] * (1 - to_head[i])
            held[head] = held.get(head, 0) + to_head[i]
            most = sorted(held.items(), key=lambda jw: -jw[1])[:4]
            whole = sum(w for _, w in most)
            for k, (j, w) in enumerate(most):
                joints[i, k], weights[i, k] = j, w / whole
        look = np.zeros((len(points), 4))
        look[:, 0] = (HEAD * 16 + 8) / 255
        if self.who in LOOSE:
            top, free = LOOSE[self.who]
            _, near = cKDTree(self.points).query(points)
            look[:, 1] = smooth((top - points[:, 1]) / free) * self.hangs[near]
        look[:, 2] = body["_LOOK"][ring[beside], 2] * (1 - smooth(high / 0.065)) * (1 - off)
        look[:, 3] = (int(self.who[1:]) * 16 + 8) / 255
        pick = lambda v: v[source]
        return {"POSITION": pick(points), "NORMAL": pick(self.facing(level)), "TEXCOORD_0": uv, "JOINTS_0": pick(joints), "WEIGHTS_0": pick(weights), "_LOOK": pick(look), "index": faces}


def keep_dark(colour, hair, solid, way, parted):
    """
    The grey of the studio comes through at the tips of the hair, and no photograph looks down on the crown:
    what is known of it was seen nearly edge on, with the lamps in it. So the crown is made no lighter than the
    rest of the hair, and nothing in the hair is let be much lighter than the hair is.
    """
    light = colour @ (0.2126, 0.7152, 0.0722)
    much = smooth((hair - 0.45) / 0.3)
    some = solid & (hair > 0.8)
    if some.sum() < 500:
        return colour
    crown = smooth((way[..., 1] - 0.4) / 0.35)
    up, down = some & (crown > 0.8), some & (crown < 0.2)
    if up.sum() > 200 and down.sum() > 200:
        over = np.median(light[down]) / np.median(light[up])
        if over < 1:
            colour = colour * (1 - (crown * much * (1 - over))[..., None])
            light = colour @ (0.2126, 0.7152, 0.0722)
    top = np.percentile(light[some], 88)
    if parted:
        # skin shows along his partings, and it is warm. Whatever is as light as that and is not warm is the studio's grey
        warm = smooth((colour[..., 0] / np.maximum(colour[..., 2], 1e-4) - 1.5) / 0.7)
        top = top * warm + np.percentile(light[some & (warm < 0.3)], 70) * (1 - warm)
    fix = np.where(light > top, (top + (light - top) * 0.12) / np.maximum(light, 1e-6), 1)
    return colour * (1 - much + much * fix)[..., None]


def make(who):
    head = Head(who)
    colour, way, place, hair, cloth, skin, solid, chart = head.paint()
    colour = keep_dark(colour, hair, solid, way, who in LOOSE)
    colour = head.daylight(colour, way, hair, cloth, skin, solid)
    if who in DYED:
        light = colour @ (0.2126, 0.7152, 0.0722)
        worn = light / np.median(light[solid & (cloth > 0.9)])
        # the band is told from the skin beside it by its colour: skin is always more red than blue
        band = smooth(cloth / 0.2) * smooth((colour[..., 2] / np.maximum(colour[..., 0], 1e-4) - 0.7) / 0.5)
        colour = colour * (1 - band[..., None]) + np.array(DYED[who]) * (worn * band)[..., None]
    head.skin = head.tone_of(colour, hair, cloth, skin, solid)
    colour = head.meet_the_body(colour, place)
    lean = head.lie(colour, way, place, hair, cloth, chart)
    # a beard, the brows and the lashes are darker than the skin they grow on
    light, own = colour @ (0.2126, 0.7152, 0.0722), head.skin @ (0.2126, 0.7152, 0.0722)
    grown = smooth((0.62 - light / own) / 0.3) * skin * (place[..., 2] > 0.0)
    dull = np.clip(np.maximum(np.maximum(hair, cloth), grown), 0, 1)
    small = lambda v: cv2.resize(v.astype(np.float32), (PICTURE, PICTURE), interpolation=cv2.INTER_AREA)
    Image.fromarray(np.round(printed(small(colour)) * 255).astype(np.uint8)).save(os.path.join(WORK, f"{who}_colour.png"))
    flat = np.concatenate((lean * 0.5 + 0.5, dull[..., None]), -1)
    Image.fromarray(np.round(np.clip(small(flat), 0, 1) * 255).astype(np.uint8)).save(os.path.join(WORK, f"{who}_lie.png"))
    out = {"tone": head.tone, "skin": head.skin, "marks": head.marks}
    for level in range(3):
        for name, v in head.dress(level).items():
            out[f"{name}_{level}"] = v
    np.savez_compressed(os.path.join(WORK, f"{who}_head.npz"), **out)
    say(who, "skin", "#" + "".join(f"{int(round(v * 255)):02x}" for v in printed(head.skin)), "points", [len(out[f"POSITION_{n}"]) for n in range(3)], "dots to the mm, front", round((250 / (head.boxes[0][1] - head.boxes[0][0])) / 1000, 2), "by", round(506 / (head.boxes[0][3] - head.boxes[0][2]) / 1000, 2))


if __name__ == "__main__":
    for who in [a for a in sys.argv[1:] if not a.startswith("--")]:
        make(who)
