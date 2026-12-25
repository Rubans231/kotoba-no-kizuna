"""Builds the 3D world's asset kit in Blender, from code.

    blender -b --factory-startup --python scripts/blender/world_assets.py

Writes public/world/kit.glb (every asset, one node each), and
src/data/worldKit.json: what each one is, its size, and where it grows,
which the world generator reads (src/lib/world/).
Run it again after a change; the same seeds give the same shapes.

Style, to sit with the app's anime backgrounds (soft light, painted, warm):
low-poly but smooth-shaded organic shapes, no textures. Each face has a
material named after its *role* (leaf, bark, roof, wall, window, ...), which
the game colours from the biome's palette (src/lib/world/biomes.ts), so one
tree is green in spring and orange in autumn. The vertex colour is only a
shade, 0 to 1, baked in here: darker underneath, inside canopies and near
the ground, lighter on top, with a little noise, like light painted on.
"""

import json
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
OUT = os.path.join(ROOT, "public", "world")
MANIFEST = os.path.join(ROOT, "src", "data", "worldKit.json")

# Roles a face can have; the game maps each to a colour (and windows and flames glow).
ROLES = ["bark", "leaf", "blossom", "grass", "flower", "stone", "wood", "wall", "roof", "window", "accent", "cloth", "skin", "glow", "sand"]


# ---------------------------------------------------------------------------
# Building meshes
# ---------------------------------------------------------------------------


class Asset:
    """One asset being built: a bmesh, faces tagged with roles, and how to shade each role."""

    def __init__(self, name, seed=0):
        self.name = name
        self.bm = bmesh.new()
        self.rng = random.Random(f"{name}:{seed}")
        self.smooth_roles = set()

    def _tag(self, verts, role, smooth):
        faces = {f for v in verts for f in v.link_faces}
        for face in faces:
            face.material_index = ROLES.index(role)
            face.smooth = smooth
        if smooth:
            self.smooth_roles.add(role)
        return faces

    def cone(self, role, r1, r2, depth, at=(0, 0, 0), segments=8, rot=None, smooth=False):
        """A cone or cylinder standing on `at` (its base), `depth` tall."""
        m = Matrix.Translation(Vector(at) + Vector((0, 0, depth / 2)))
        if rot:
            m = Matrix.Translation(Vector(at)) @ rot @ Matrix.Translation((0, 0, depth / 2))
        out = bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=segments, radius1=r1, radius2=r2, depth=depth, matrix=m)
        return self._tag(out["verts"], role, smooth)

    def blob(self, role, radius, at, squash=(1, 1, 1), bumps=0.18, subdivisions=2, smooth=True):
        """A lumpy sphere: a canopy, a bush, a rock."""
        m = Matrix.Translation(at) @ Matrix.Diagonal((*squash, 1))
        out = bmesh.ops.create_icosphere(self.bm, subdivisions=subdivisions, radius=radius, matrix=m)
        offset = Vector((self.rng.random() * 100, self.rng.random() * 100, self.rng.random() * 100))
        for v in out["verts"]:
            d = v.co - Vector(at)
            n = d.normalized() if d.length > 1e-6 else Vector((0, 0, 1))
            v.co += n * noise.noise(v.co * 1.7 + offset) * radius * bumps
        return self._tag(out["verts"], role, smooth)

    def box(self, role, size, at, rot_z=0.0):
        """A box standing on `at`, size (x, y, z)."""
        m = Matrix.Translation(Vector(at) + Vector((0, 0, size[2] / 2))) @ Matrix.Rotation(rot_z, 4, "Z") @ Matrix.Diagonal((*size, 1))
        out = bmesh.ops.create_cube(self.bm, size=1.0, matrix=m)
        return self._tag(out["verts"], role, False)

    def gable(self, role, width, depth, height, at, overhang=0.25):
        """A gable roof (a triangular prism along Y) sitting on `at`."""
        w, d = width / 2 + overhang, depth / 2 + overhang
        x, y, z = at
        bm = self.bm
        pts = [(-w, -d, 0), (w, -d, 0), (0, -d, height), (-w, d, 0), (w, d, 0), (0, d, height)]
        vs = [bm.verts.new((x + px, y + py, z + pz)) for px, py, pz in pts]
        faces = [(0, 1, 2), (5, 4, 3), (0, 2, 5, 3), (1, 4, 5, 2), (0, 3, 4, 1)]
        for f in faces:
            bm.faces.new([vs[i] for i in f])
        return self._tag(vs, role, False)

    def finish(self, shade):
        """Into a Blender object, with roles as materials and `shade(v, role)` baked as vertex colour."""
        bm = self.bm
        bm.normal_update()
        # Only the roles used, as the material slots: unused ones would be empty primitives.
        # (Renumbered here, in the bmesh: removing slots afterwards renumbers the faces again.)
        used = sorted({f.material_index for f in bm.faces})
        remap = {old: new for new, old in enumerate(used)}
        for f in bm.faces:
            f.material_index = remap[f.material_index]
        mesh = bpy.data.meshes.new(self.name)
        bm.to_mesh(mesh)
        bm.free()
        for index in used:
            mesh.materials.append(material(ROLES[index]))
        # Float, so stored as it is (linear): a byte colour is taken as sRGB and would come out much darker.
        colours = mesh.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
        zs = [v.co.z for v in mesh.vertices] or [0]
        bounds = (min(zs), max(zs))
        for poly in mesh.polygons:
            role = mesh.materials[poly.material_index].name
            for li in poly.loop_indices:
                v = mesh.vertices[mesh.loops[li].vertex_index]
                s = max(0.0, min(1.0, shade(v, role, bounds, self.rng)))
                colours.data[li].color = (s, s, s, 1.0)
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        return obj


_materials = {}


def material(role):
    if role not in _materials:
        m = bpy.data.materials.new(role)
        m.diffuse_color = (1, 1, 1, 1)
        _materials[role] = m
    return _materials[role]


def smoothstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a if b != a else 1)))
    return t * t * (3 - 2 * t)


def painted(v, role, bounds, rng):
    """Light painted on: darker low and inside, lighter high, a little noise; the ground darkens what touches it."""
    z0, z1 = bounds
    up = max(0.0, v.normal.z)
    grain = noise.noise(v.co * 3.1) * 0.06
    ground = 0.72 + 0.28 * smoothstep(0.0, 0.6, v.co.z)
    if role in ("leaf", "blossom", "grass", "flower"):
        height = smoothstep(z0, z1, v.co.z)
        return (0.5 + 0.38 * height + 0.17 * up + grain) * ground
    if role in ("window", "glow"):
        return 1.0
    return (0.78 + 0.14 * up + 0.08 * smoothstep(z0, z1, v.co.z) + grain) * ground


# ---------------------------------------------------------------------------
# The kit
# ---------------------------------------------------------------------------

KIT = []


def asset(name, category, biomes, collide=True, seed=0):
    """Registers a builder: `fn(a)` fills the Asset."""

    def wrap(fn):
        KIT.append((name, category, biomes, collide, seed, fn))
        return fn

    return wrap


NATURE = ["meadow", "sakura", "forest", "coast", "autumn", "snow"]


def broadleaf(a, canopy_role="leaf"):
    h = a.rng.uniform(2.2, 3.2)
    lean = Matrix.Rotation(a.rng.uniform(-0.08, 0.08), 4, "X") @ Matrix.Rotation(a.rng.uniform(-0.08, 0.08), 4, "Y")
    a.cone("bark", 0.28, 0.16, h, segments=7, rot=lean, smooth=True)
    top = lean @ Vector((0, 0, h))
    for i in range(a.rng.randint(3, 5)):
        angle = a.rng.uniform(0, math.tau)
        spread = a.rng.uniform(0.4, 1.0) if i else 0.0
        at = top + Vector((math.cos(angle) * spread, math.sin(angle) * spread, a.rng.uniform(0.1, 0.9)))
        a.blob(canopy_role, a.rng.uniform(1.0, 1.45), at, squash=(1, 1, 0.85))


for i in range(4):
    asset(f"tree_broad_{i}", "tree", ["meadow", "autumn", "coast", "sakura"], seed=i)(lambda a: broadleaf(a))
for i in range(3):
    asset(f"tree_blossom_{i}", "tree", ["sakura"], seed=i)(lambda a: broadleaf(a, "blossom"))


def pine(a):
    h = a.rng.uniform(0.8, 1.2)
    a.cone("bark", 0.22, 0.16, h + 0.6, segments=6, smooth=True)
    tiers = a.rng.randint(3, 4)
    for t in range(tiers):
        r = 1.5 * (1 - t / (tiers + 0.6)) * a.rng.uniform(0.9, 1.1)
        a.cone("leaf", r, 0.05, 1.6, at=(a.rng.uniform(-0.05, 0.05), a.rng.uniform(-0.05, 0.05), h + t * 0.95), segments=8, smooth=True)


for i in range(3):
    asset(f"tree_pine_{i}", "tree", ["forest", "snow", "meadow"], seed=i)(pine)


def palm(a):
    bend = a.rng.uniform(0.15, 0.3)
    z = 0.0
    x = 0.0
    for s in range(5):
        a.cone("bark", 0.2 - s * 0.02, 0.18 - s * 0.02, 0.9, at=(x, 0, z), segments=6, smooth=True)
        z += 0.88
        x += bend * s * 0.35
    for f in range(7):
        angle = f / 7 * math.tau + a.rng.uniform(-0.2, 0.2)
        rot = Matrix.Rotation(angle, 4, "Z") @ Matrix.Rotation(math.radians(a.rng.uniform(95, 115)), 4, "Y")
        a.cone("leaf", 0.28, 0.02, 2.3, at=(x, 0, z), segments=4, rot=rot)


for i in range(2):
    asset(f"tree_palm_{i}", "tree", ["coast"], seed=i)(palm)


def bush(a):
    for _ in range(a.rng.randint(2, 3)):
        a.blob("leaf", a.rng.uniform(0.45, 0.7), Vector((a.rng.uniform(-0.4, 0.4), a.rng.uniform(-0.4, 0.4), 0.35)), squash=(1, 1, 0.8))


for i in range(3):
    asset(f"bush_{i}", "bush", NATURE, collide=False, seed=i)(bush)


def rock(a):
    s = a.rng.uniform(0.7, 1.3)
    a.blob("stone", s, Vector((0, 0, s * 0.35)), squash=(a.rng.uniform(1.0, 1.4), a.rng.uniform(0.8, 1.1), 0.65), bumps=0.32, subdivisions=1)


for i in range(4):
    asset(f"rock_{i}", "rock", NATURE, seed=i)(rock)


def grass(a):
    bm = a.bm
    verts = []
    for b in range(7):
        angle = a.rng.uniform(0, math.tau)
        r = a.rng.uniform(0, 0.18)
        bx, by = math.cos(angle) * r, math.sin(angle) * r
        h = a.rng.uniform(0.35, 0.6)
        lean = Vector((a.rng.uniform(-0.15, 0.15), a.rng.uniform(-0.15, 0.15), 0))
        w = 0.05
        side = Vector((math.cos(angle + 1.57) * w, math.sin(angle + 1.57) * w, 0))
        v1 = bm.verts.new(Vector((bx, by, 0)) - side)
        v2 = bm.verts.new(Vector((bx, by, 0)) + side)
        v3 = bm.verts.new(Vector((bx, by, h)) + lean)
        bm.faces.new([v1, v2, v3])
        verts += [v1, v2, v3]
    a._tag(verts, "grass", True)


for i in range(2):
    asset(f"grass_{i}", "grass", NATURE, collide=False, seed=i)(grass)


def flowers(a):
    for _ in range(5):
        x, y = a.rng.uniform(-0.3, 0.3), a.rng.uniform(-0.3, 0.3)
        h = a.rng.uniform(0.2, 0.35)
        a.cone("grass", 0.015, 0.01, h, at=(x, y, 0), segments=3)
        a.blob("flower", 0.07, Vector((x, y, h + 0.03)), squash=(1, 1, 0.6), bumps=0.1, subdivisions=1)


asset("flowers_0", "flower", ["meadow", "sakura", "coast"], collide=False)(flowers)


# --- Buildings and props -----------------------------------------------------

def house(a):
    w, d, h = a.rng.uniform(3.6, 4.6), a.rng.uniform(3.2, 4.0), a.rng.uniform(2.4, 2.9)
    a.box("stone", (w + 0.3, d + 0.3, 0.35), (0, 0, 0))
    a.box("wall", (w, d, h), (0, 0, 0.35))
    # Beams at the corners, like the timber of an old house.
    for sx in (-1, 1):
        for sy in (-1, 1):
            a.box("wood", (0.2, 0.2, h), (sx * (w / 2 - 0.05), sy * (d / 2 - 0.05), 0.35))
    a.gable("roof", w, d, a.rng.uniform(1.3, 1.7), (0, 0, 0.35 + h))
    a.box("wood", (0.9, 0.08, 1.7), (0, -d / 2 - 0.02, 0.35))
    for sx in (-1, 1):
        a.box("window", (0.7, 0.08, 0.7), (sx * w / 3.4, -d / 2 - 0.03, 0.35 + h * 0.45))
        a.box("window", (0.08, 0.7, 0.7), (sx * (w / 2 + 0.03), 0, 0.35 + h * 0.45))


for i in range(3):
    asset(f"house_{i}", "building", ["village"], seed=i)(house)


@asset("library_0", "landmark", ["village"])
def library(a):
    w, d, h = 9.0, 7.0, 5.2
    a.box("stone", (w + 0.6, d + 0.6, 0.5), (0, 0, 0))
    a.box("wall", (w, d, h), (0, 0, 0.5))
    a.gable("roof", w, d, 2.6, (0, 0, 0.5 + h), overhang=0.4)
    # Tall arched windows, warm inside: the library of the chats.
    for i in range(4):
        x = -w / 2 + (i + 0.5) * w / 4
        a.box("window", (1.0, 0.1, 2.4), (x, -d / 2 - 0.04, 1.5))
        a.blob("window", 0.5, Vector((x, -d / 2 - 0.04, 3.9)), squash=(1, 0.12, 1), bumps=0, subdivisions=1, smooth=False)
    a.box("wood", (1.6, 0.12, 2.6), (0, -d / 2 - 0.06, 0.5))
    a.box("stone", (2.4, 1.4, 0.25), (0, -d / 2 - 0.7, 0))


@asset("tower_0", "landmark", ["village"])
def tower(a):
    a.cone("stone", 2.1, 1.8, 8.0, segments=10)
    a.cone("roof", 2.6, 0.05, 3.2, at=(0, 0, 8.0), segments=10)
    for k in range(3):
        ang = k / 3 * math.tau
        a.box("window", (0.5, 0.1, 0.9), (math.cos(ang) * 1.85, math.sin(ang) * 1.85, 4.5 + k), rot_z=ang + math.pi / 2)
    a.box("wood", (1.0, 0.1, 1.8), (0, -2.05, 0))


@asset("shrine_0", "landmark", ["village"])
def shrine(a):
    a.box("stone", (4.2, 3.4, 0.5), (0, 0, 0))
    a.box("wood", (3.0, 2.4, 2.0), (0, 0.2, 0.5))
    for sx in (-1, 1):
        for sy in (-1, 1):
            a.box("accent", (0.22, 0.22, 2.1), (sx * 1.55, sy * 1.25 + 0.2, 0.5))
    a.gable("roof", 3.0, 2.4, 1.2, (0, 0.2, 2.5), overhang=0.6)


@asset("gate_0", "landmark", ["village"])
def gate(a):
    for sx in (-1, 1):
        a.cone("accent", 0.2, 0.18, 3.6, at=(sx * 1.6, 0, 0), segments=8)
        a.cone("stone", 0.3, 0.3, 0.3, at=(sx * 1.6, 0, 0), segments=8)
    a.box("accent", (4.6, 0.35, 0.3), (0, 0, 3.5))
    a.box("roof", (4.9, 0.45, 0.18), (0, 0, 3.8))
    a.box("accent", (3.6, 0.25, 0.22), (0, 0, 2.9))


@asset("lantern_0", "prop", ["village"])
def lantern(a):
    a.box("stone", (0.5, 0.5, 0.25), (0, 0, 0))
    a.cone("stone", 0.12, 0.1, 1.0, at=(0, 0, 0.25), segments=6)
    a.box("window", (0.45, 0.45, 0.45), (0, 0, 1.25))
    a.cone("roof", 0.45, 0.05, 0.35, at=(0, 0, 1.7), segments=4)


@asset("bench_0", "prop", ["village"])
def bench(a):
    a.box("wood", (1.6, 0.45, 0.08), (0, 0, 0.42))
    a.box("wood", (1.6, 0.08, 0.4), (0, 0.2, 0.5))
    for sx in (-1, 1):
        a.box("wood", (0.08, 0.4, 0.42), (sx * 0.7, 0, 0))


@asset("fence_0", "prop", ["village"])
def fence(a):
    for x in (-1.0, 0.0, 1.0):
        a.box("wood", (0.1, 0.1, 0.9), (x, 0, 0))
    for z in (0.35, 0.7):
        a.box("wood", (2.1, 0.06, 0.1), (0, 0, z))


@asset("well_0", "prop", ["village"])
def well(a):
    a.cone("stone", 0.9, 0.9, 0.8, segments=10)
    for sx in (-1, 1):
        a.box("wood", (0.12, 0.12, 1.6), (sx * 0.75, 0, 0.8))
    a.gable("roof", 1.9, 1.2, 0.5, (0, 0, 2.3), overhang=0.1)


@asset("sign_0", "prop", ["village"])
def sign(a):
    a.box("wood", (0.12, 0.12, 1.5), (0, 0, 0))
    a.box("wood", (1.0, 0.08, 0.5), (0.3, 0, 1.1))


@asset("crate_0", "prop", ["village"])
def crate(a):
    a.box("wood", (0.8, 0.8, 0.8), (0, 0, 0), rot_z=a.rng.uniform(0, 1))


@asset("barrel_0", "prop", ["village"])
def barrel(a):
    a.cone("wood", 0.38, 0.38, 0.95, segments=10, smooth=True)
    for z in (0.15, 0.75):
        a.cone("stone", 0.4, 0.4, 0.06, at=(0, 0, z), segments=10)


@asset("campfire_0", "prop", ["village"])
def campfire(a):
    for k in range(6):
        ang = k / 6 * math.tau
        a.blob("stone", 0.16, Vector((math.cos(ang) * 0.6, math.sin(ang) * 0.6, 0.08)), bumps=0.2, subdivisions=1)
    for k in range(3):
        rot = Matrix.Rotation(k / 3 * math.pi, 4, "Z") @ Matrix.Rotation(1.35, 4, "Y")
        a.cone("wood", 0.07, 0.07, 1.0, at=(-0.5 * math.cos(k / 3 * math.pi), -0.5 * math.sin(k / 3 * math.pi), 0.1), rot=rot, segments=5)
    a.cone("glow", 0.3, 0.02, 0.8, at=(0, 0, 0.1), segments=6, smooth=True)


@asset("bridge_0", "prop", ["village"])
def bridge(a):
    a.box("wood", (2.4, 6.0, 0.2), (0, 0, 0.5))
    for sx in (-1, 1):
        a.box("wood", (0.1, 6.0, 0.1), (sx * 1.15, 0, 1.4))
        for y in (-2.8, -1.4, 0.0, 1.4, 2.8):
            a.box("wood", (0.12, 0.12, 1.4), (sx * 1.15, y, 0))


@asset("traveler", "player", [], collide=False)
def traveler(a):
    """The player, until there is art: a small traveller in a hooded cloak, 1.6 m."""
    a.cone("cloth", 0.42, 0.2, 1.15, segments=10, smooth=True)
    a.blob("skin", 0.19, Vector((0, -0.02, 1.33)), bumps=0, subdivisions=2)
    a.blob("cloth", 0.25, Vector((0, 0.05, 1.38)), squash=(1, 1.05, 1.05), bumps=0.05, subdivisions=2)
    a.box("accent", (0.5, 0.08, 0.08), (0, -0.05, 0.95))
    a.box("wood", (0.5, 0.2, 0.35), (0, 0.28, 0.75))


# ---------------------------------------------------------------------------
# Export
# ---------------------------------------------------------------------------


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    os.makedirs(OUT, exist_ok=True)
    manifest = []
    for name, category, biomes, collide, seed, build in KIT:
        a = Asset(name, seed)
        build(a)
        obj = a.finish(painted)
        xs = [v.co.x for v in obj.data.vertices]
        ys = [v.co.y for v in obj.data.vertices]
        zs = [v.co.z for v in obj.data.vertices]
        manifest.append(
            {
                "name": name,
                "category": category,
                "biomes": biomes,
                "collide": collide,
                # What it covers on the ground (for collisions and spacing), and how tall it is.
                "radius": round(max(max(xs) - min(xs), max(ys) - min(ys)) / 2, 2),
                "height": round(max(zs), 2),
                "triangles": sum(len(p.vertices) - 2 for p in obj.data.polygons),
            }
        )
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, "kit.glb"),
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_normals=True,
        export_materials="EXPORT",
        export_colors=True,
    )
    with open(MANIFEST, "w", encoding="utf-8") as f:
        json.dump({"version": 1, "roles": ROLES, "assets": manifest}, f, indent=1)
        f.write("\n")
    total = sum(m["triangles"] for m in manifest)
    print(f"KIT {len(manifest)} assets, {total} triangles, in {OUT}", flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        import traceback

        traceback.print_exc()
        sys.exit(1)
