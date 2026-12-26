# Geometry for a venue, kept as plain lists so that the same faces go to Blender (to be lit and
# baked) and to the game file (written here, byte for byte, with nothing the game does not use).
#
# Everything is in the game's own axes: x across the court, y up, z along it, metres, origin at
# the centre spot. Blender stands the same scene up as (x, -z, y).
import json
import math
import struct

import numpy as np


def to_blender(p):
    return (p[0], -p[2], p[1])


def sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def add(a, b):
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def scale(a, k):
    return (a[0] * k, a[1] * k, a[2] * k)


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def length(a):
    return math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])


def unit(a):
    n = length(a) or 1.0
    return (a[0] / n, a[1] / n, a[2] / n)


class Face:
    __slots__ = ("points", "uv", "tint", "density", "light_uv")

    def __init__(self, points, uv, tint, density):
        self.points, self.uv, self.tint, self.density = points, uv, tint, density
        self.light_uv = None  # where it sits in the light map, once packed


class Bucket:
    """Faces drawn together in one call: they share a picture and a way of being lit.

    kind "lit":   a picture (one that repeats, one laid once, or the shared sheet of small
                  pictures), times a tint at each corner, times the venue's baked light map.
    kind "floor": the lot inside the fence: one picture with its light baked into it.
    kind "fence": see-through wire, repeated. It casts its share of shadow and takes no bake.
    kind "probe": a white patch out in the open, to check the baked light. Never shipped.
    """

    def __init__(self, name, kind, tile=1.0, density=6.0):
        self.name, self.kind, self.tile, self.density = name, kind, tile, density
        self.faces = []

    @property
    def triangles(self):
        return sum(len(f.points) - 2 for f in self.faces)


class Set:
    def __init__(self):
        self.buckets = {}
        self.spin = 0  # steps through the sheet's strips so that neighbours do not match

    def bucket(self, name, kind, tile=1.0, density=6.0):
        self.buckets[name] = Bucket(name, kind, tile, density)
        return self.buckets[name]

    # ---- faces -----------------------------------------------------------------------

    def face(self, bucket, points, tint=(1.0, 1.0, 1.0), uv=None, rect=None, along=None, density=None):
        """One flat face, corners anticlockwise seen from its front, the first edge along its foot."""
        b = self.buckets[bucket]
        points = [tuple(float(c) for c in p) for p in points]
        if uv is None and rect is not None:
            uv = self.sheet_uv(points, rect, along)
        if uv is None:
            uv = self.repeat_uv(points, b.tile)
        b.faces.append(Face(points, [tuple(t) for t in uv], tuple(float(c) for c in tint), b.density if density is None else density))

    @staticmethod
    def repeat_uv(points, tile):
        """A repeating picture laid by where the face is in the world, so that courses of brick
        run level and carry on unbroken from one face to the next."""
        n = unit(cross(sub(points[1], points[0]), sub(points[-1], points[0])))
        ax, ay, az = abs(n[0]), abs(n[1]), abs(n[2])
        if ay >= 0.9:
            return [(p[0] / tile, -p[2] / tile) for p in points]
        if ax >= 0.9 and ay < 0.2:
            return [(-p[2] / tile, p[1] / tile) for p in points]
        if az >= 0.9 and ay < 0.2:
            return [(p[0] / tile, p[1] / tile) for p in points]
        # Anything set at an angle: measured along its own foot and up its own side.
        u_axis = unit(sub(points[1], points[0]))
        v_axis = unit(cross(n, u_axis))
        return [(sum(a * b for a, b in zip(sub(p, points[0]), u_axis)) / tile, sum(a * b for a, b in zip(sub(p, points[0]), v_axis)) / tile) for p in points]

    def sheet_uv(self, points, rect, along):
        """A piece of the shared sheet. `rect` is (u0, v0, u1, v1). With `along`, the piece is a
        strip that many metres long: it is laid along the face's longer way, and the face takes
        as much of it as its own length, from a different place each time."""
        u0, v0, u1, v1 = rect
        turn = False
        if along:
            first, second = length(sub(points[1], points[0])), length(sub(points[2], points[1]))
            turn = len(points) == 4 and second > first
            run = min(1.0, (second if turn else first) / along)
            self.spin += 1
            start = u0 + (u1 - u0) * (1.0 - run) * ((self.spin * 0.61803) % 1.0)
            u0, u1 = start, start + (u1 - u0) * run
        corners = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
        if turn:
            corners = corners[3:] + corners[:3]
        return corners if len(points) == 4 else [(u0, v0), (u1, v0), ((u0 + u1) / 2, v1)]

    def box(self, bucket, lo, hi, tint=(1.0, 1.0, 1.0), skip="", density=None, rect=None, along=None, top_tint=None):
        """A box with its sides square to the court. `skip` names faces to leave out:
        E and W (towards +x and -x), U and D (up and down), S and N (towards +z and -z)."""
        x0, y0, z0 = lo
        x1, y1, z1 = hi
        sides = {
            "E": [(x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1)],
            "W": [(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)],
            "U": [(x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)],
            "D": [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)],
            "S": [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)],
            "N": [(x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)],
        }
        for name, points in sides.items():
            if name in skip:
                continue
            self.face(bucket, points, top_tint if (name == "U" and top_tint) else tint, rect=rect, along=along, density=density)

    def beam(self, bucket, a, b, width, depth, tint=(1.0, 1.0, 1.0), rect=None, along=None, ends=True, up=(0.0, 1.0, 0.0)):
        """A bar of `width` by `depth` from a to b, at any angle."""
        axis = unit(sub(b, a))
        if abs(sum(x * y for x, y in zip(axis, up))) > 0.99:
            up = (1.0, 0.0, 0.0)
        side = unit(cross(axis, up))
        top = unit(cross(side, axis))
        s, t = scale(side, width / 2), scale(top, depth / 2)
        ring = [add(sub((0, 0, 0), s), sub((0, 0, 0), t)), sub(s, t), add(s, t), sub(t, s)]
        for i in range(4):
            p, q = ring[i], ring[(i + 1) % 4]
            self.face(bucket, [add(a, p), add(b, p), add(b, q), add(a, q)], tint, rect=rect, along=along)
        if ends:
            self.face(bucket, [add(a, ring[0]), add(a, ring[1]), add(a, ring[2]), add(a, ring[3])], tint, rect=rect, along=along)
            self.face(bucket, [add(b, ring[3]), add(b, ring[2]), add(b, ring[1]), add(b, ring[0])], tint, rect=rect, along=along)

    def prism(self, bucket, cx, cz, radius, y0, y1, sides=8, tint=(1.0, 1.0, 1.0), rect=None, along=None, cap=True, radius_top=None, turn=0.0):
        """An upright post with `sides` flat sides, narrower at the top if asked."""
        top = radius if radius_top is None else radius_top
        ring = [(math.cos(turn + 2 * math.pi * i / sides), math.sin(turn + 2 * math.pi * i / sides)) for i in range(sides)]
        for i in range(sides):
            (ca, sa), (cb, sb) = ring[(i + 1) % sides], ring[i]
            self.face(
                bucket,
                [(cx + ca * radius, y0, cz + sa * radius), (cx + cb * radius, y0, cz + sb * radius), (cx + cb * top, y1, cz + sb * top), (cx + ca * top, y1, cz + sa * top)],
                tint,
                rect=rect,
                along=along,
            )
        if cap:
            rim = [(cx + c * top, y1, cz + s * top) for c, s in reversed(ring)]
            for i in range(1, sides - 1, 2):
                points = [rim[0], rim[i], rim[i + 1]] + ([rim[i + 2]] if i + 2 < sides else [])
                self.face(bucket, points, tint, rect=rect, along=along)

    # ---- the light map ---------------------------------------------------------------

    def pack_light(self, size, pad=2):
        """Gives every face that takes baked light its own patch of one square picture. Each
        face asks for so many pixels a metre; all are scaled together until the picture is full."""
        faces = [f for b in self.buckets.values() if b.kind in ("lit", "probe") for f in b.faces]

        def lay(k):
            boxes = []
            for f in faces:
                w = length(sub(f.points[1], f.points[0]))
                h = length(sub(f.points[-1], f.points[0]))
                boxes.append((max(2, round(w * f.density * k)), max(2, round(h * f.density * k)), f))
            boxes.sort(key=lambda b: (-b[1], -b[0]))
            x = y = shelf = 0
            placed = []
            for w, h, f in boxes:
                if w + 2 * pad > size:
                    return None
                if x + w + 2 * pad > size:
                    x, y, shelf = 0, y + shelf, 0
                if y + h + 2 * pad > size:
                    return None
                placed.append((x + pad, y + pad, w, h, f))
                x += w + 2 * pad
                shelf = max(shelf, h + 2 * pad)
            return placed

        low, high, best = 0.02, 8.0, None
        for _ in range(28):
            mid = (low + high) / 2
            placed = lay(mid)
            if placed:
                low, best = mid, placed
            else:
                high = mid
        if not best:
            raise SystemExit("The light map cannot hold the venue's faces")
        for x, y, w, h, f in best:
            corners = [(x + 0.5, y + 0.5), (x + w - 0.5, y + 0.5), (x + w - 0.5, y + h - 0.5), (x + 0.5, y + h - 0.5)]
            f.light_uv = [(u / size, v / size) for u, v in corners[: len(f.points)]]
        used = sum((w + 2 * pad) * (h + 2 * pad) for _, _, w, h, _ in best) / (size * size)
        return low, used


def triangles_of(faces):
    index, start = [], 0
    for f in faces:
        n = len(f.points)
        for i in range(1, n - 1):
            index += [start, start + i, start + i + 1]
        start += n
    return np.array(index, dtype=np.uint32)


def write_glb(path, meshes, extras):
    """Writes a .glb holding `meshes`, each a dict of name, position, uv, and optionally light_uv,
    normal, colour (numbers from 0 to 1, three to a corner or four) and extras. Pictures are not inside
    it: the game loads them by name. Places on a picture that stay inside it take half the room."""
    blob = bytearray()
    views, accessors, nodes, out = [], [], [], []

    def view(data, target):
        while len(blob) % 4:
            blob.append(0)
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(data), "target": target})
        blob.extend(data)
        return len(views) - 1

    def accessor(array, kind, component, target=34962, normalised=False, bounds=False):
        entry = {"bufferView": view(array.tobytes(), target), "componentType": component, "count": int(array.shape[0]), "type": kind}
        if normalised:
            entry["normalized"] = True
        if bounds:
            entry["min"], entry["max"] = [float(v) for v in array.min(axis=0)], [float(v) for v in array.max(axis=0)]
        accessors.append(entry)
        return len(accessors) - 1

    def on_picture(uv, small):
        if small and uv.min() >= 0 and uv.max() <= 1:
            return accessor(np.round(uv * 65535.0).astype(np.uint16), "VEC2", 5123, normalised=True)
        return accessor(uv.astype(np.float32), "VEC2", 5126)

    for m in meshes:
        small = m.get("small", False)
        attributes = {
            "POSITION": accessor(m["position"].astype(np.float32), "VEC3", 5126, bounds=True),
            "TEXCOORD_0": on_picture(m["uv"], small),
        }
        if m.get("light_uv") is not None:
            attributes["TEXCOORD_1"] = on_picture(m["light_uv"], small)
        if m.get("normal") is not None:
            way = np.concatenate([m["normal"], np.zeros((len(m["normal"]), 1))], axis=1)
            attributes["NORMAL"] = accessor(np.round(np.clip(way, -1.0, 1.0) * 127.0).astype(np.int8), "VEC4", 5120, normalised=True)
        if m.get("colour") is not None:
            colour = m["colour"]
            if colour.shape[1] == 3:
                colour = np.concatenate([colour, np.ones((len(colour), 1))], axis=1)
            attributes["COLOR_0"] = accessor(np.round(np.clip(colour, 0.0, 1.0) * 255.0).astype(np.uint8), "VEC4", 5121, normalised=True)
        index = m["index"]
        small = len(m["position"]) < 65536
        indices = accessor(index.astype(np.uint16 if small else np.uint32), "SCALAR", 5123 if small else 5125, target=34963)
        out.append({"name": m["name"], "primitives": [{"attributes": attributes, "indices": indices}]})
        node = {"name": m["name"], "mesh": len(out) - 1}
        if m.get("extras"):
            node["extras"] = m["extras"]
        nodes.append(node)

    while len(blob) % 4:
        blob.append(0)
    document = {
        "asset": {"version": "2.0", "generator": "BlockCourt tools/art", "extras": extras},
        "scene": 0,
        "scenes": [{"nodes": list(range(len(nodes)))}],
        "nodes": nodes,
        "meshes": out,
        "accessors": accessors,
        "bufferViews": views,
        "buffers": [{"byteLength": len(blob)}],
    }
    text = json.dumps(document, separators=(",", ":")).encode("utf-8")
    text += b" " * (-len(text) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(text) + 8 + len(blob)))
        f.write(struct.pack("<I4s", len(text), b"JSON"))
        f.write(text)
        f.write(struct.pack("<I4s", len(blob), b"BIN\0"))
        f.write(bytes(blob))
    return len(text) + len(blob) + 28
