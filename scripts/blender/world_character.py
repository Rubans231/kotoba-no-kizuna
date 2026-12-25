"""Models and rigs the world's main character in Blender, from code.

    blender -b --factory-startup --python scripts/blender/world_character.py

Writes public/world/hero.glb: an original anime-proportioned student, 1.7 m,
with a face, layered hair, an open jacket, cargo trousers, sneakers,
headphones and a backpack, skinned to bones. Each material is named after its
role; the game colours them (the trim and emblem in the city's accent) and
moves the bones (src/features/world/city/character.ts).

Every bone points straight up, so in the game each one's rest rotation is
none: a rotation about x is simply a swing forwards or back.
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from modelling import Model, export  # noqa: E402

OUT = os.path.normpath(os.path.join(HERE, "..", "..", "public", "world", "hero.glb"))

HEAD = Vector((0, -0.005, 1.555))
HEAD_R = Vector((0.112, 0.122, 0.132))
SIDES = (("L", 1), ("R", -1))

BONES = {"hips": (None, (0, 0, 0.91)), "spine": ("hips", (0, 0, 1.03)), "chest": ("spine", (0, 0, 1.19)), "neck": ("chest", (0, 0, 1.38)), "head": ("neck", (0, 0, 1.44))}
BONES["tail"] = ("head", (0, 0.115, 1.52))
for side, s in SIDES:
    BONES["arm" + side] = ("chest", (0.17 * s, 0, 1.33))
    BONES["elbow" + side] = ("arm" + side, (0.225 * s, 0.005, 1.07))
    BONES["hand" + side] = ("elbow" + side, (0.262 * s, -0.01, 0.83))
    BONES["leg" + side] = ("hips", (0.088 * s, 0, 0.88))
    BONES["knee" + side] = ("leg" + side, (0.095 * s, -0.005, 0.49))
    BONES["foot" + side] = ("knee" + side, (0.1 * s, 0.01, 0.1))
    BONES["eye" + side] = ("head", (0.047 * s, -0.11, 1.535))


def narrowing(t):
    """How much narrower the head is at height t (-1 chin, 1 crown): cheeks, then a small chin."""
    return 1 - 0.36 * (max(0.0, -t) ** 2.1)


def head_front(x, z):
    """The y of the head's front at (x, z): where the face is painted."""
    t = max(-0.999, min(0.999, (z - HEAD.z) / HEAD_R.z))
    side = x / (HEAD_R.x * narrowing(t))
    return HEAD.y - HEAD_R.y * math.sqrt(max(0.0, 1 - t * t - side * side))


def head(m):
    verts = bmesh.ops.create_uvsphere(m.bm, u_segments=32, v_segments=22, radius=1.0)["verts"]
    for v in verts:
        x, y, z = v.co
        back = 1 + 0.08 * max(0.0, y) * max(0.0, z + 0.3)
        v.co = HEAD + Vector((x * HEAD_R.x * narrowing(z), y * HEAD_R.y * back, z * HEAD_R.z))
    m.tag(verts, "skin", True, "head")
    for _, s in SIDES:
        m.ball("skin", (0.11 * s, 0.008, 1.53), (0.016, 0.025, 0.032), bones="head")


def paint(m, role, points, layer, bones="head"):
    """A shape painted on the face, following its curve."""
    cx = sum(p[0] for p in points) / len(points)
    cz = sum(p[1] for p in points) / len(points)
    rings = []
    for f in (0.34, 0.68, 1.0):
        ring = []
        for px, pz in points:
            x, z = cx + (px - cx) * f, cz + (pz - cz) * f
            ring.append(m.bm.verts.new((x, head_front(x, z) - 0.0022 - layer * 0.0009, z)))
        rings.append(ring)
    middle = m.bm.verts.new((cx, head_front(cx, cz) - 0.0022 - layer * 0.0009, cz))
    n = len(points)
    faces = [m.bm.faces.new((middle, rings[0][i], rings[0][(i + 1) % n])) for i in range(n)]
    for a, b in zip(rings, rings[1:]):
        faces += [m.bm.faces.new((a[i], b[i], b[(i + 1) % n], a[(i + 1) % n])) for i in range(n)]
    for f in faces:
        f.normal_update()
        if f.normal.y > 0:
            f.normal_flip()
    m.tag([middle] + [v for ring in rings for v in ring], role, True, bones)


def ellipse(cx, cz, rx, rz, n=16):
    return [(cx + math.cos(i / n * math.tau) * rx, cz + math.sin(i / n * math.tau) * rz) for i in range(n)]


def band(points, low, high):
    return [(x, z + low) for x, z in points] + [(x, z + high) for x, z in reversed(points)]


def face(m):
    for side, s in SIDES:
        ex, ez, eye = 0.047 * s, 1.532, "eye" + side
        upper = [(ex + u * 0.025 * s, ez + 0.019 * math.sqrt(max(0, 1 - u * u)) + 0.002 * u) for u in (-1, -0.6, -0.2, 0.2, 0.6, 1)]
        lower = [(ex + u * 0.022 * s, ez - 0.021 * math.sqrt(max(0, 1 - u * u))) for u in (0.8, 0.4, 0, -0.4, -0.8)]
        paint(m, "white", upper + lower, 0, eye)
        paint(m, "iris", ellipse(ex, ez - 0.001, 0.0155, 0.0195), 1, eye)
        paint(m, "irislight", ellipse(ex, ez - 0.010, 0.0105, 0.0085), 2, eye)
        paint(m, "pupil", ellipse(ex, ez + 0.002, 0.0075, 0.0105), 3, eye)
        paint(m, "white", ellipse(ex - 0.006, ez + 0.009, 0.0052, 0.0058, 10), 4, eye)
        paint(m, "white", ellipse(ex + 0.007, ez - 0.008, 0.0022, 0.0025, 8), 4, eye)
        paint(m, "line", band(upper, -0.002, 0.005), 5, eye)
        brow = [(ex + u * 0.024 * s, 1.581 + 0.005 * (1 - u * u)) for u in (-1, -0.5, 0, 0.5, 1)]
        paint(m, "hair", band(brow, -0.002, 0.0025), 1)
        paint(m, "blush", ellipse(0.062 * s, 1.495, 0.014, 0.006), 0)
    smile = [(u * 0.017, 1.466 + 0.005 * u * u) for u in (-1, -0.5, 0, 0.5, 1)]
    paint(m, "mouth", band(smile, -0.0018, 0.0018), 1)
    paint(m, "blush", ellipse(0, 1.498, 0.0035, 0.0025, 8), 1)


def hair(m):
    verts = bmesh.ops.create_uvsphere(m.bm, u_segments=32, v_segments=22, radius=1.0)["verts"]
    away = []
    for v in verts:
        x, y, z = v.co
        # The hairline: high at the forehead, over the ears, down to the nape.
        line = 0.5 if y < -0.45 else 0.5 - (y + 0.45) * 0.95
        if z < max(-0.62, line):
            away.append(v)
        else:
            v.co = HEAD + Vector((x * HEAD_R.x * 1.09, y * HEAD_R.y * 1.12 + 0.004, z * HEAD_R.z * 1.09 + 0.006))
    kept = [v for v in verts if v not in away]
    bmesh.ops.delete(m.bm, geom=away, context="VERTS")
    m.tag([v for v in kept if v.is_valid], "hair", True, "head")

    crown = Vector((0.012, 0.0, 1.696))
    # The fringe: uneven locks, parted a little to one side.
    for x, low, sweep, width in ((-0.094, 1.535, -0.012, 0.028), (-0.066, 1.566, -0.016, 0.03), (-0.035, 1.582, -0.012, 0.028),
                                 (-0.006, 1.566, 0.01, 0.024), (0.026, 1.586, 0.016, 0.027), (0.058, 1.572, 0.02, 0.03), (0.09, 1.54, 0.012, 0.028)):
        m.strand("hair", (crown, (x * 0.9, -0.13, 1.715), (x * 1.15, -0.155, 1.63), (x + sweep, -0.118, low)), width, 0.017, (x * 3, -1, 0.3), "head")
    for _, s in SIDES:
        m.strand("hair", ((0.06 * s, -0.02, 1.675), (0.14 * s, -0.06, 1.63), (0.135 * s, -0.085, 1.53), (0.098 * s, -0.075, 1.44)), 0.026, 0.014, (s, -0.4, 0), "head")
    # Layers round the back, and a few flicked out.
    for i in range(15):
        angle = math.radians(-8 + i * 14)
        out = Vector((math.cos(angle), math.sin(angle), 0))
        flick = 0.02 if i % 3 == 0 else 0.0
        low = 1.43 + (i % 2) * 0.035
        m.strand("hair", (crown, out * 0.12 + Vector((0, 0, 1.71)), out * 0.165 + Vector((0, 0, 1.57)), out * (0.112 + flick) + Vector((0, 0, low))), 0.04, 0.02, out + Vector((0, 0, 0.2)), "head")
    m.strand("hair", (crown, (0.03, -0.02, 1.77), (-0.04, -0.06, 1.775), (-0.05, -0.03, 1.735)), 0.014, 0.008, (0, -1, 0.4), "head")
    for dx in (-0.03, 0.0, 0.03):
        m.strand("hair", ((0, 0.12, 1.53), (dx, 0.2, 1.54), (dx * 1.5, 0.22, 1.42), (dx * 1.8, 0.17, 1.3)), 0.028, 0.018, (0, 1, 0.2), "tail")
    m.ball("trim", (0, 0.14, 1.525), (0.028, 0.022, 0.022), bones="tail")


def body(m):
    m.loft("skin", [(0, 0.01, 1.35, 0.05, 0.048, "chest"), (0, 0.008, 1.4, 0.042, 0.042, "neck"), (0, 0, 1.45, 0.041, 0.043, "head")])
    m.loft("shirt", [
        (0, 0, 0.9, 0.125, 0.092, "hips"), (0, 0, 1.0, 0.118, 0.088, {"hips": 0.4, "spine": 0.6}), (0, 0, 1.12, 0.122, 0.09, {"spine": 0.6, "chest": 0.4}),
        (0, -0.005, 1.24, 0.14, 0.096, "chest"), (0, 0, 1.33, 0.14, 0.082, "chest"), (0, 0.005, 1.385, 0.062, 0.055, "chest"),
    ], 20)
    jacket(m)
    m.loft("pants", [(0, 0, 0.8, 0.155, 0.108, "hips"), (0, 0, 0.88, 0.152, 0.106, "hips"), (0, 0, 0.955, 0.129, 0.096, "hips")], 20)
    m.loft("line", [(0, 0, 0.94, 0.134, 0.1, "hips"), (0, 0, 0.968, 0.131, 0.098, "hips")], 20)


def jacket(m):
    """Open at the front, with a hem band, zip edges and an emblem."""
    levels = (
        (0.86, 0.168, 0.125, "hips"), (0.92, 0.158, 0.118, "hips"), (1.02, 0.15, 0.113, {"hips": 0.4, "spine": 0.6}),
        (1.14, 0.156, 0.114, {"spine": 0.5, "chest": 0.5}), (1.25, 0.17, 0.116, "chest"), (1.33, 0.166, 0.1, "chest"), (1.385, 0.085, 0.07, "chest"),
    )
    n, gap, rows = 22, math.radians(24), []
    for z, rx, ry, bones in levels:
        row = []
        for i in range(n + 1):
            angle = -math.pi / 2 + gap + i / n * (math.tau - 2 * gap)
            v = m.bm.verts.new((math.cos(angle) * rx, math.sin(angle) * ry, z))
            m.weigh(v, bones)
            row.append(v)
        rows.append(row)
    for j, (a, b) in enumerate(zip(rows, rows[1:])):
        for i in range(n):
            f = m.bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
            f.material_index = m._role("trim" if j == 0 or i in (0, n - 1) else "jacket")
            f.smooth = True
    m.loft("jacket", [(0, 0.085, 1.31, 0.12, 0.05, "chest"), (0, 0.09, 1.36, 0.135, 0.062, "chest"), (0, 0.075, 1.4, 0.1, 0.05, "chest")])
    m.box("glow", (0.045, 0.012, 0.045), (0.1, -0.112, 1.21), turn=0.55, bevel=0.004, bones="chest")


def arm(m, side, s):
    upper, elbow, hand = "arm" + side, "elbow" + side, "hand" + side
    m.loft("jacket", [
        (0.135 * s, 0.005, 1.365, 0.03, 0.04, {"chest": 0.7, upper: 0.3}), (0.17 * s, 0.005, 1.335, 0.058, 0.064, {"chest": 0.3, upper: 0.7}),
        (0.19 * s, 0.005, 1.25, 0.058, 0.062, upper), (0.213 * s, 0.005, 1.13, 0.05, 0.052, upper), (0.225 * s, 0.005, 1.07, 0.049, 0.05, {upper: 0.5, elbow: 0.5}),
        (0.237 * s, 0, 0.99, 0.051, 0.052, elbow), (0.252 * s, -0.006, 0.89, 0.046, 0.047, elbow),
    ])
    m.loft("trim", [(0.251 * s, -0.006, 0.9, 0.049, 0.05, elbow), (0.258 * s, -0.009, 0.855, 0.042, 0.043, elbow)])
    m.loft("skin", [(0.258 * s, -0.01, 0.868, 0.022, 0.026, elbow), (0.264 * s, -0.011, 0.835, 0.021, 0.027, hand), (0.268 * s, -0.014, 0.785, 0.017, 0.039, hand), (0.268 * s, -0.014, 0.765, 0.014, 0.035, hand)], 12)
    for k, length in enumerate((0.06, 0.07, 0.064, 0.05)):
        y = -0.043 + k * 0.0195
        m.rod("skin", (0.268 * s, y, 0.775), (0.266 * s, y - 0.004, 0.775 - length * 0.55), 0.0095, 0.0085, 8, bones=hand)
        m.rod("skin", (0.266 * s, y - 0.004, 0.777 - length * 0.55), (0.255 * s, y - 0.01, 0.775 - length), 0.0085, 0.0065, 8, bones=hand)
    m.rod("skin", (0.258 * s, -0.03, 0.825), (0.247 * s, -0.062, 0.765), 0.012, 0.007, 8, bones=hand)


def leg(m, side, s):
    thigh, knee, foot = "leg" + side, "knee" + side, "foot" + side
    m.loft("pants", [
        (0.075 * s, 0, 0.88, 0.07, 0.09, {"hips": 0.5, thigh: 0.5}), (0.09 * s, 0, 0.79, 0.078, 0.088, thigh), (0.093 * s, -0.004, 0.65, 0.068, 0.073, thigh),
        (0.095 * s, -0.008, 0.54, 0.059, 0.062, thigh), (0.095 * s, -0.006, 0.49, 0.058, 0.06, {thigh: 0.5, knee: 0.5}), (0.096 * s, 0, 0.42, 0.061, 0.063, knee),
        (0.098 * s, 0.006, 0.28, 0.057, 0.06, knee), (0.1 * s, 0.01, 0.17, 0.046, 0.05, knee), (0.1 * s, 0.01, 0.125, 0.05, 0.054, knee),
    ])
    m.box("pants", (0.035, 0.115, 0.14), (0.158 * s, 0, 0.6), bevel=0.012, bones=thigh)
    m.box("trim", (0.038, 0.085, 0.022), (0.159 * s, 0, 0.71), bevel=0.006, bones=thigh)
    m.loft("white", [(0.1 * s, -0.035, 0.0, 0.062, 0.132, foot), (0.1 * s, -0.035, 0.04, 0.064, 0.134, foot)], 18, power=0.8)
    m.loft("shoe", [(0.1 * s, -0.033, 0.038, 0.06, 0.128, foot), (0.1 * s, -0.02, 0.075, 0.056, 0.105, foot), (0.1 * s, 0.005, 0.11, 0.05, 0.068, foot), (0.1 * s, 0.01, 0.135, 0.043, 0.05, foot)], 18)
    m.box("trim", (0.118, 0.03, 0.025), (0.1 * s, -0.04, 0.05), bevel=0.006, bones=foot)


def gear(m):
    m.box("pack", (0.23, 0.11, 0.29), (0, 0.17, 1.0), bevel=0.04, bones="chest")
    m.box("trim", (0.16, 0.045, 0.12), (0, 0.225, 1.025), bevel=0.015, bones="chest")
    m.box("glow", (0.1, 0.012, 0.012), (0, 0.252, 1.1), bones="chest")
    for _, s in SIDES:
        path = [(0.085, 0.13, 1.31), (0.105, 0.02, 1.385), (0.11, -0.105, 1.29), (0.14, -0.06, 1.05), (0.12, 0.12, 1.02)]
        for a, b in zip(path, path[1:]):
            m.rod("pack", (a[0] * s, a[1], a[2]), (b[0] * s, b[1], b[2]), 0.016, segments=8, bones="chest")
        # Headphones, round the neck.
        m.rod("line", (0.085 * s, -0.055, 1.385), (0.12 * s, -0.075, 1.375), 0.042, segments=16, bones="chest")
        m.rod("glow", (0.12 * s, -0.075, 1.375), (0.125 * s, -0.077, 1.374), 0.028, segments=16, bones="chest")
    arc = [(math.cos(a) * 0.095, 0.005 + math.sin(a) * 0.075, 1.4) for a in [math.radians(-30 + i * 20) for i in range(13)]]
    for a, b in zip(arc, arc[1:]):
        m.rod("line", a, b, 0.011, segments=8, bones="chest")


def rig(mesh):
    armature = bpy.data.armatures.new("rig")
    obj = bpy.data.objects.new("rig", armature)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    made = {}
    for name, (parent, at) in BONES.items():
        bone = armature.edit_bones.new(name)
        bone.head = at
        bone.tail = Vector(at) + Vector((0, 0, 0.06))
        bone.roll = 0
        if parent:
            bone.parent = made[parent]
        made[name] = bone
    bpy.ops.object.mode_set(mode="OBJECT")
    mesh.parent = obj
    mesh.modifiers.new("Armature", "ARMATURE").object = obj


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    m = Model("hero")
    head(m)
    face(m)
    hair(m)
    body(m)
    for side, s in SIDES:
        arm(m, side, s)
        leg(m, side, s)
    gear(m)
    obj = m.build()
    loose = [v.index for v in obj.data.vertices if not v.groups]
    if loose:
        raise RuntimeError(f"{len(loose)} vertices follow no bone")
    rig(obj)
    export(OUT, skins=True)
    print(f"HERO {sum(len(p.vertices) - 2 for p in obj.data.polygons)} triangles, {len(BONES)} bones", flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        import traceback

        traceback.print_exc()
        sys.exit(1)
