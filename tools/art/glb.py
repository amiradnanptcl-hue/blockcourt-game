# Reading and writing the model file the game loads, and packing a mesh's numbers into bytes. Used by
# Blender's own Python (export.py) and by plain Python (heads/join.py), so it needs only numpy.
import json
import struct

import numpy as np

FLOAT, SHORT, WORD, BYTE, SIGNED = 5126, 5122, 5123, 5121, 5120
KINDS = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDE = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def read_glb(path):
    data = open(path, "rb").read()
    length = struct.unpack_from("<4sII", data, 0)[2]
    parts, at = [], 12
    while at < length:
        size = struct.unpack_from("<I", data, at)[0]
        parts.append(data[at + 8 : at + 8 + size])
        at += 8 + size
    return json.loads(parts[0]), bytearray(parts[1])


def write_glb(path, doc, blob):
    blob.extend(b"\0" * (-len(blob) % 4))
    doc["buffers"] = [{"byteLength": len(blob)}]
    text = json.dumps(doc, separators=(",", ":")).encode("utf-8")
    text += b" " * (-len(text) % 4)
    with open(path, "wb") as file:
        file.write(struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(text) + 8 + len(blob)))
        file.write(struct.pack("<I4s", len(text), b"JSON") + text)
        file.write(struct.pack("<I4s", len(blob), b"BIN\0") + bytes(blob))


def held(doc, blob, index):
    """The numbers behind one accessor, just as they are stored."""
    accessor = doc["accessors"][index]
    view = doc["bufferViews"][accessor["bufferView"]]
    kind, wide = KINDS[accessor["componentType"]], WIDE[accessor["type"]]
    start, tight = view.get("byteOffset", 0) + accessor.get("byteOffset", 0), wide * np.dtype(kind).itemsize
    stride = view.get("byteStride", tight)
    raw = np.frombuffer(bytes(blob[start : start + (accessor["count"] - 1) * stride + tight]), np.uint8)
    rows = np.lib.stride_tricks.as_strided(raw, (accessor["count"], tight), (stride, 1)).copy()
    return rows.view(kind).reshape(accessor["count"], wide)


def add(doc, blob, array, kind, component, normalized=False, limits=False):
    blob.extend(b"\0" * (-len(blob) % 4))
    wide = WIDE[kind]
    if kind == "VEC3" and component in (BYTE, SIGNED):  # each point has to start on a fourth byte
        array = np.concatenate((array, np.zeros((len(array), 1), dtype=array.dtype)), axis=1)
    view = {"buffer": 0, "byteOffset": len(blob), "byteLength": array.nbytes}
    if array.ndim == 2 and array.shape[1] != wide:
        view["byteStride"] = 4
    doc["bufferViews"].append(view)
    blob.extend(array.tobytes())
    accessor = {"bufferView": len(doc["bufferViews"]) - 1, "componentType": component, "count": len(array), "type": kind}
    if normalized:
        accessor["normalized"] = True
    if limits:
        accessor["min"], accessor["max"] = [float(v) for v in np.atleast_1d(array.min(axis=0))], [float(v) for v in np.atleast_1d(array.max(axis=0))]
    doc["accessors"].append(accessor)
    return len(doc["accessors"]) - 1


def pack_mesh(doc, blob, mesh):
    """Writes one mesh, each number as small as it can be without anyone seeing it. Where a point is stays exact. Which way
    it faces, its place in the picture, its bones and all that dresses a player go into bytes. Gives its primitive."""
    out = {"POSITION": add(doc, blob, mesh["POSITION"].astype(np.float32), "VEC3", FLOAT, limits=True)}
    out["NORMAL"] = add(doc, blob, np.round(np.clip(mesh["NORMAL"], -1, 1) * 127).astype(np.int8), "VEC3", SIGNED, True)
    uv = mesh["TEXCOORD_0"]
    assert uv.min() > -1e-4 and uv.max() < 1 + 1e-4, "the atlas runs outside its square"
    out["TEXCOORD_0"] = add(doc, blob, np.round(np.clip(uv, 0, 1) * 65535).astype(np.uint16), "VEC2", WORD, True)
    out["JOINTS_0"] = add(doc, blob, mesh["JOINTS_0"].astype(np.uint8), "VEC4", BYTE)
    weights = mesh["WEIGHTS_0"].astype(np.float64)
    weights = np.round(weights / weights.sum(axis=1, keepdims=True) * 255)
    weights[np.arange(len(weights)), weights.argmax(axis=1)] += 255 - weights.sum(axis=1)  # still one whole
    out["WEIGHTS_0"] = add(doc, blob, weights.astype(np.uint8), "VEC4", BYTE, True)
    out["_LOOK"] = add(doc, blob, np.round(np.clip(mesh["_LOOK"], 0, 1) * 255).astype(np.uint8), "VEC4", BYTE, True)
    # where a point of a face goes for each thing a face does, and how light a fold leaves it (heads/express.py)
    for name in sorted(name for name in mesh if name.startswith("_FEEL_")):
        out[name] = add(doc, blob, np.round(np.clip(mesh[name], -1, 1) * 127).astype(np.int8), "VEC4", SIGNED, True)
    index = mesh["index"].reshape(-1, 1)
    assert index.max() < 65535, "too many points for one list of triangles"
    return {"attributes": out, "indices": add(doc, blob, index.astype(np.uint16), "SCALAR", WORD)}
