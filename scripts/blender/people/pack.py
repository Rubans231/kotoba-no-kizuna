"""A model's file made smaller: what needs no more than a byte or two is given no more.

Blender writes colours, weights and normals as 32-bit numbers. As the glTF
format allows (KHR_mesh_quantization, for the normals), colours, weights,
normals and tangents become bytes, and coordinates within 0 and 1 two bytes.
Only hair keeps its tangents: the game shades it along its strands.
"""

import json
import struct

import numpy as np

TYPES = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def _weights(w):
    """Bytes that add up to exactly 255: what rounding leaves goes to the strongest."""
    w = w / w.sum(1, keepdims=True)
    b = np.round(w * 255).astype(int)
    b[np.arange(len(b)), b.argmax(1)] += 255 - b.sum(1)
    return b.astype(np.uint8), 5121


def _normals(n):
    n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    # Each point's data starts at a multiple of four bytes.
    return np.column_stack([np.round(n * 127).astype(np.int8), np.zeros(len(n), np.int8)]), 5120


def _tangents(t):
    return np.round(np.clip(np.nan_to_num(t), -1, 1) * 127).astype(np.int8), 5120


def _colours(c):
    return np.round(np.clip(c, 0, 1) * 255).astype(np.uint8), 5121


def _coordinates(t):
    return (np.round(t * 65535).astype(np.uint16), 5123) if t.min() >= 0 and t.max() <= 1 else (t, 5126)


SMALLER = {"WEIGHTS_0": _weights, "NORMAL": _normals, "TANGENT": _tangents, "COLOR_0": _colours, "TEXCOORD_0": _coordinates}


def pack(path):
    with open(path, "rb") as f:
        data = f.read()
    size = struct.unpack("<I", data[12:16])[0]
    doc, blob = json.loads(data[20 : 20 + size]), data[28 + size :]

    def read(a):
        view = doc["bufferViews"][a["bufferView"]]
        start = view.get("byteOffset", 0) + a.get("byteOffset", 0)
        return np.frombuffer(blob, TYPES[a["componentType"]], a["count"] * WIDTH[a["type"]], start).reshape(a["count"], -1)

    for mesh in doc["meshes"]:
        for p in mesh["primitives"]:
            if doc["materials"][p["material"]]["name"] != "hair":
                p["attributes"].pop("TANGENT", None)
    users = [(p["attributes"], name) for mesh in doc["meshes"] for p in mesh["primitives"] for name in p["attributes"]]
    users += [(p, "indices") for mesh in doc["meshes"] for p in mesh["primitives"]] + [(skin, "inverseBindMatrices") for skin in doc["skins"]]
    kept = sorted({holder[name] for holder, name in users})
    doc["accessors"] = [doc["accessors"][i] for i in kept]
    for holder, name in users:
        holder[name] = kept.index(holder[name])
    how = {i: SMALLER[name] for mesh in doc["meshes"] for p in mesh["primitives"] for name, i in p["attributes"].items() if name in SMALLER}
    out, views = bytearray(), []
    for i, a in enumerate(doc["accessors"]):
        values, old = read(a), doc["bufferViews"][a["bufferView"]]
        view = {"buffer": 0, "byteOffset": len(out)}
        if i in how:
            values, kind = how[i](values)
            if kind != 5126:
                a["componentType"], a["normalized"] = kind, True
                a.pop("min", None)
                a.pop("max", None)
            view["byteStride"] = values.dtype.itemsize * values.shape[1]
        raw = values.tobytes()
        out += raw + b"\0" * (-len(raw) % 4)
        view["byteLength"] = len(raw)
        if "target" in old:
            view["target"] = old["target"]
        a["bufferView"] = len(views)
        a.pop("byteOffset", None)
        views.append(view)
    doc["bufferViews"], doc["buffers"] = views, [{"byteLength": len(out)}]
    for key in ("extensionsUsed", "extensionsRequired"):
        doc[key] = sorted({*doc.get(key, []), "KHR_mesh_quantization"})
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(out)) + struct.pack("<I4s", len(text), b"JSON") + text + struct.pack("<I4s", len(out), b"BIN\0") + bytes(out))
