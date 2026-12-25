"""Shared by the scripts that model the city and its main character in Blender.

A `Model` is a bmesh whose faces have roles (the game colours a material by
its name), and optionally a UV per corner and bone weights per vertex.
Blender's axes: x right, y back (fronts face -y), z up. Exported y-up, so a
front faces +z in the game.
"""

import math
import random

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

_materials = {}


def material(role):
    if role not in _materials:
        _materials[role] = bpy.data.materials.new(role)
    return _materials[role]


def oval(rx, ry, segments, power=1.0):
    """Points round an oval, anticlockwise from the front; power under 1 squares it off."""
    points = []
    for i in range(segments):
        angle = i / segments * math.tau - math.pi / 2
        c, s = math.cos(angle), math.sin(angle)
        points.append((math.copysign(abs(c) ** power, c) * rx, math.copysign(abs(s) ** power, s) * ry))
    return points


class Model:
    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")
        self.weights = self.bm.verts.layers.deform.new()
        self.bones = []
        self.roles = []
        self.rng = random.Random(name)

    def _role(self, role):
        if role not in self.roles:
            self.roles.append(role)
        return self.roles.index(role)

    def tag(self, verts, role, smooth=False, bones=None):
        for face in {f for v in verts for f in v.link_faces}:
            face.material_index = self._role(role)
            face.smooth = smooth
        if bones:
            for v in verts:
                self.weigh(v, bones)
        return verts

    def weigh(self, vert, bones):
        """`bones`: a bone's name, or {name: weight}."""
        for bone, weight in ({bones: 1.0} if isinstance(bones, str) else bones).items():
            if bone not in self.bones:
                self.bones.append(bone)
            vert[self.weights][self.bones.index(bone)] = weight

    def box(self, role, size, at, turn=0.0, bevel=0.0, bones=None, tilt=0.0):
        """A box standing on `at`; `bevel` softens its edges."""
        m = Matrix.Translation(Vector(at) + Vector((0, 0, size[2] / 2))) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Rotation(tilt, 4, "X") @ Matrix.Diagonal((*size, 1))
        verts = bmesh.ops.create_cube(self.bm, size=1.0, matrix=m)["verts"]
        self.tag(verts, role)
        if bevel:
            edges = list({e for v in verts for e in v.link_edges})
            made = bmesh.ops.bevel(self.bm, geom=edges, offset=bevel, segments=2, affect="EDGES", profile=0.5)
            verts = list({v for f in made["faces"] for v in f.verts} | {v for v in verts if v.is_valid})
            self.tag(verts, role, True)
        if bones:
            for v in verts:
                self.weigh(v, bones)
        return verts

    def rod(self, role, start, end, r1, r2=None, segments=10, smooth=True, bones=None):
        """A cylinder or cone between two points."""
        start, end = Vector(start), Vector(end)
        turn = (end - start).to_track_quat("Z", "Y").to_matrix().to_4x4()
        verts = bmesh.ops.create_cone(
            self.bm, cap_ends=True, segments=segments, radius1=r1, radius2=r1 if r2 is None else r2,
            depth=(end - start).length, matrix=Matrix.Translation((start + end) / 2) @ turn,
        )["verts"]
        return self.tag(verts, role, smooth, bones)

    def ball(self, role, at, scale, subdivisions=2, bumps=0.0, bones=None):
        verts = bmesh.ops.create_icosphere(self.bm, subdivisions=subdivisions, radius=1.0)["verts"]
        for v in verts:
            lump = 1 + noise.noise(v.co * 2.1 + Vector(at)) * bumps
            v.co = Vector(at) + Vector((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2])) * lump
        return self.tag(verts, role, True, bones)

    def extrude(self, role, profile, x0, x1, bevel=0.0):
        """A side profile of (y, z) points, extruded along x: a car's body."""
        left = [self.bm.verts.new((x0, y, z)) for y, z in profile]
        right = [self.bm.verts.new((x1, y, z)) for y, z in profile]
        faces = [self.bm.faces.new(left), self.bm.faces.new(list(reversed(right)))]
        for i in range(len(profile)):
            j = (i + 1) % len(profile)
            faces.append(self.bm.faces.new((left[j], left[i], right[i], right[j])))
        bmesh.ops.recalc_face_normals(self.bm, faces=faces)
        verts = left + right
        self.tag(verts, role)
        if bevel:
            edges = list({e for v in verts for e in v.link_edges})
            made = bmesh.ops.bevel(self.bm, geom=edges, offset=bevel, segments=2, affect="EDGES", profile=0.5)
            self.tag(list({v for f in made["faces"] for v in f.verts}), role, True)

    def loft(self, role, rings, segments=16, smooth=True, power=1.0, caps=True):
        """A skin over rings (x, y, z, rx, ry, bones): limbs, torsos, hair. Smooth bends where bones share weights."""
        rows = []
        for x, y, z, rx, ry, bones in rings:
            row = [self.bm.verts.new((x + px, y + py, z)) for px, py in oval(rx, ry, segments, power)]
            if bones:
                for v in row:
                    self.weigh(v, bones)
            rows.append(row)
        faces = []
        for a, b in zip(rows, rows[1:]):
            for i in range(segments):
                j = (i + 1) % segments
                faces.append(self.bm.faces.new((a[i], a[j], b[j], b[i])))
        if caps:
            faces += [self.bm.faces.new(list(reversed(rows[0]))), self.bm.faces.new(rows[-1])]
        bmesh.ops.recalc_face_normals(self.bm, faces=faces)
        verts = [v for row in rows for v in row]
        return self.tag(verts, role, smooth)

    def strand(self, role, points, width, thick, outward, bones):
        """A lock of hair along a curve, wide and flat, tapering to a point."""
        path = []
        ctrl = [Vector(p) for p in points]
        for i in range(9):
            t, ps = i / 8, ctrl
            while len(ps) > 1:
                ps = [a.lerp(b, t) for a, b in zip(ps, ps[1:])]
            path.append(ps[0])
        outward = Vector(outward)
        rows = []
        for i, p in enumerate(path):
            along = (path[min(i + 1, 8)] - path[max(i - 1, 0)]).normalized()
            side = along.cross(outward).normalized()
            out = side.cross(along).normalized()
            t = i / 8
            w = width * (min(1.0, 0.75 + t) * (1 - t ** 2.2) + 0.02)
            d = thick * (1 - t * 0.8)
            rows.append([self.bm.verts.new(p + side * a * w + out * b * d) for a, b in ((-1, 0), (-0.4, 0.8), (0, 1), (0.4, 0.8), (1, 0), (0, -0.6))])
        faces = []
        for a, b in zip(rows, rows[1:]):
            for i in range(6):
                j = (i + 1) % 6
                faces.append(self.bm.faces.new((a[i], a[j], b[j], b[i])))
        faces += [self.bm.faces.new(list(reversed(rows[0]))), self.bm.faces.new(rows[-1])]
        bmesh.ops.recalc_face_normals(self.bm, faces=faces)
        return self.tag([v for row in rows for v in row], role, True, bones)

    def tower(self, role, levels, shape, roof="roof", smooth=False):
        """A building body a metre in every direction: levels of (height 0..1, scale, turn), windows by UV (round it, up it)."""
        rows = []
        for height, scale, turn in levels:
            c, s = math.cos(turn) * scale, math.sin(turn) * scale
            rows.append([self.bm.verts.new((px * c - py * s, px * s + py * c, height)) for px, py in shape])
        n = len(shape)
        lengths = [(Vector(shape[i]) - Vector(shape[(i + 1) % n])).length for i in range(n)]
        around = [sum(lengths[:i]) / sum(lengths) for i in range(n + 1)]
        for (h0, *_), (h1, *_), a, b in zip(levels, levels[1:], rows, rows[1:]):
            for i in range(n):
                j = (i + 1) % n
                face = self.bm.faces.new((a[i], a[j], b[j], b[i]))
                # A step in the body is roof, not windows.
                face.material_index = self._role(roof if h1 == h0 else role)
                face.smooth = smooth
                for loop, uv in zip(face.loops, ((around[i], h0), (around[i + 1], h0), (around[i + 1], h1), (around[i], h1))):
                    loop[self.uv].uv = uv
        top = self.bm.faces.new(rows[-1])
        top.material_index = self._role(roof)

    def build(self):
        """Into a Blender object in the scene."""
        self.bm.normal_update()
        mesh = bpy.data.meshes.new(self.name)
        used = sorted({f.material_index for f in self.bm.faces})
        slot = {old: new for new, old in enumerate(used)}
        for f in self.bm.faces:
            f.material_index = slot[f.material_index]
        # The groups' names come with the object; their weights with the mesh.
        self.bm.to_mesh(mesh)
        self.bm.free()
        for index in used:
            mesh.materials.append(material(self.roles[index]))
        obj = bpy.data.objects.new(self.name, mesh)
        for bone in self.bones:
            obj.vertex_groups.new(name=bone)
        bpy.context.collection.objects.link(obj)
        return obj


def export(path, skins=False):
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", export_yup=True, export_normals=True, export_apply=not skins,
        export_materials="EXPORT", export_colors=False, export_skins=skins, export_animations=False,
    )
