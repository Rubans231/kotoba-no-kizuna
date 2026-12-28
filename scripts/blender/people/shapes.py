"""Curves, grids of points and the mesh they add up to: what the hero is sculpted with.

Everything is a grid: rows of points along a limb, a garment or a lock of
hair, columns around or across it. A grid has clean edge loops, so it bends
well, and a UV for free, so it can be painted (paint.py). Rows go down (from
the head to the toes, from the shoulder to the hand, from root to tip) and
columns from the front round by the left: then the outside is out. Blender's axes:
x to the character's left, y back (the face looks to -y), z up; metres.
"""

import math

import numpy as np


def smoothstep(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bump(x, at, width):
    """1 at `at`, fading to 0 over about `width` on either side."""
    return np.exp(-(((np.asarray(x, float) - at) / width) ** 2))


def through(keys, n=None, at=None):
    """A smooth curve through rows of numbers, without overshooting them (monotone cubic).

    `keys`: (t, a, b, c...) with t rising. Read at `n` even steps, or at each of `at`.
    """
    keys = np.asarray(keys, float)
    t, y = keys[:, 0], keys[:, 1:]
    at = np.linspace(t[0], t[-1], n) if at is None else np.asarray(at, float)
    h = np.diff(t)[:, None]
    slope = np.diff(y, axis=0) / h
    m = np.zeros_like(y)
    if len(t) > 2:
        w1, w2 = 2 * h[1:] + h[:-1], h[1:] + 2 * h[:-1]
        same = slope[:-1] * slope[1:] > 0
        with np.errstate(divide="ignore", invalid="ignore"):
            inner = (w1 + w2) / (w1 / slope[:-1] + w2 / slope[1:])
        m[1:-1] = np.where(same, inner, 0)
    m[0], m[-1] = slope[0], slope[-1]
    i = np.clip(np.searchsorted(t, at, side="right") - 1, 0, len(t) - 2)
    s = ((at - t[i]) / np.diff(t)[i])[:, None]
    return (2 * s**3 - 3 * s**2 + 1) * y[i] + (s**3 - 2 * s**2 + s) * h[i] * m[i] + (3 * s**2 - 2 * s**3) * y[i + 1] + (s**3 - s**2) * h[i] * m[i + 1]


def curve(points, n):
    """A flowing curve through points in space (Catmull-Rom), `n` points evenly along it."""
    p = np.asarray(points, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    fine = []
    for k in range(1, len(p) - 2):
        s = np.linspace(0, 1, 24, endpoint=k == len(p) - 3)[:, None]
        a, b, c, d = p[k - 1 : k + 3]
        fine.append(0.5 * (2 * b + (c - a) * s + (2 * a - 5 * b + 4 * c - d) * s**2 + (3 * b - a - 3 * c + d) * s**3))
    fine = np.vstack(fine)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(fine, axis=0), axis=1))])
    return np.stack([np.interp(np.linspace(0, along[-1], n), along, fine[:, k]) for k in range(3)], 1)


def unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def around(columns, start=0.0, end=math.tau):
    """Angles round a ring: 0 is the front, a quarter turn the character's left (+x)."""
    return np.linspace(start, end, columns + 1)


def rings(rows, angles, power=1.0):
    """Rings standing one over the other. `rows`: (x, y, z, half width, front, back) each; power under 1 squares them."""
    rows = np.asarray(rows, float)
    s, c = np.sin(angles), np.cos(angles)
    s, c = np.sign(s) * np.abs(s) ** power, np.sign(c) * np.abs(c) ** power
    x, y, z, w, f, b = (rows[:, k : k + 1] for k in range(6))
    return np.stack([x + w * s, y - np.where(c > 0, f, b) * c, np.broadcast_to(z, (len(rows), np.shape(angles)[-1]))], -1)


def tube(path, radii, angles, front=(0, -1, 0), power=1.0):
    """Rings across a curved path: limbs and sleeves. `radii`: (across, to the front, to the back) for each of its points."""
    path, radii = np.asarray(path, float), np.asarray(radii, float)
    along = unit(np.gradient(path, axis=0))
    front = np.asarray(front, float) - along * (along @ np.asarray(front, float))[:, None]
    front = unit(front)
    side = np.cross(along, front)
    # The same way round as `rings`, for a path going down.
    s, c = np.sin(angles), np.cos(angles)
    s, c = np.sign(s) * np.abs(s) ** power, np.sign(c) * np.abs(c) ** power
    depth = np.where(c > 0, radii[:, 1:2], radii[:, 2:3])
    return path[:, None] - side[:, None] * (radii[:, 0:1] * s)[..., None] + front[:, None] * (depth * c)[..., None]


def push(points, amount):
    """Each point of a grid moved along its normal: folds."""
    across, down = np.gradient(points, axis=1), np.gradient(points, axis=0)
    if np.allclose(points[:, 0], points[:, -1]):
        ends = (points[:, 1] - points[:, -2]) / 2
        across[:, 0] = across[:, -1] = ends
    normal = unit(np.cross(down, across))
    return points + normal * np.asarray(amount)[..., None]


class Part:
    """A grid in the mesh: points, where it is in the texture, the bones it follows, and how it is inked and shaded."""

    def __init__(self, points, uv, bones, ink=1.0, shade=0.5, lining=0.0, normals=None, flip=False, caps=(False, False)):
        r, c = points.shape[:2]
        self.points = points.reshape(-1, 3)
        self.uv = np.broadcast_to(uv, (r, c, 2)).reshape(-1, 2)
        self.bones = {name: np.broadcast_to(w, (r, c)).reshape(-1) for name, w in bones.items()}
        # What the game reads from the vertex colours: the outline's width, the shade (0.5: as lit; less: sooner in shadow), the lining.
        self.colour = np.stack([np.broadcast_to(np.asarray(v, float), (r, c)).reshape(-1) for v in (ink, shade, lining)] + [np.ones(r * c)], 1)
        self.normals = None if normals is None else normals.reshape(-1, 3)
        i = np.arange(r * c).reshape(r, c)
        faces = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4)
        self.faces = (faces[:, ::-1] if flip else faces).tolist()
        for end, wanted in ((0, caps[0]), (-1, caps[1])):
            if wanted:
                loop = i[end, :-1].tolist()
                loop = loop if (end == 0) != flip else loop[::-1]
                # In triangles: tangents are only made for those and squares.
                self.faces += [[loop[0], loop[k], loop[k + 1]] for k in range(1, len(loop) - 1)]


class Sculpture:
    """The parts of one mesh, by material. `atlas(name, u, v)`: where a painted piece of cloth is in its texture."""

    def __init__(self, atlas):
        self.parts = []
        self.atlas = atlas
        #: What hangs and swings: {name: (the bone it hangs on, its joints)}. Bones name0, name1...
        self.chains = {}
        #: What is soft: {name: (the bone it hangs on, its two layers' places)}. Bones name0 and name1.
        self.soft = {}
        #: Places others keep out of: {name: (the bone it goes with, [where])}. Bones name0, which move nothing.
        self.marks = {}

    def painted(self, name):
        """Whether a name is a painted piece of cloth, not a plain colour."""
        return name in getattr(getattr(self.atlas, "__self__", None), "pieces", ())

    def add(self, material, points, uv=(0.0, 0.0), bones="hips", **how):
        """`uv`: its place in the texture, or (a painted piece's name, across it, down it)."""
        bones = {bones: 1.0} if isinstance(bones, str) else bones
        if isinstance(uv[0], str):
            uv = self.atlas(*uv)
        self.parts.append((material, Part(np.asarray(points, float), np.asarray(uv, float), bones, **how)))

    def arrays(self):
        """One set of arrays: points, faces, each face's material, UVs, colours, normals, and the weights as {bone: per point}."""
        points, uv, colour, faces, owner = [], [], [], [], []
        materials = sorted({m for m, _ in self.parts})
        bones, given, total = {}, [], sum(len(p.points) for _, p in self.parts)
        start = 0
        for material, p in self.parts:
            n = len(p.points)
            points.append(p.points)
            uv.append(p.uv)
            colour.append(p.colour)
            faces += [[v + start for v in f] for f in p.faces]
            owner += [materials.index(material)] * len(p.faces)
            for name, w in p.bones.items():
                bones.setdefault(name, np.zeros(total))[start : start + n] += w
            given.append(np.full((n, 3), np.nan) if p.normals is None else p.normals)
            start += n
        points, given = np.vstack(points), np.vstack(given)
        normals = soft_normals(points, faces)
        normals = np.where(np.isnan(given), normals, unit(np.nan_to_num(given)))
        return points, faces, owner, materials, np.vstack(uv), np.vstack(colour), normals, bones


def soft_normals(points, faces):
    """Smooth everywhere, over the seams too: points at the same place share theirs."""
    normal = np.zeros_like(points)
    for size in {len(f) for f in faces}:
        f = np.array([g for g in faces if len(g) == size])
        p = points[f]
        n = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]) if size == 3 else np.cross(p[:, 2] - p[:, 0], p[:, size // 2 + size // 4] - p[:, size // 4])
        for k in range(size):
            np.add.at(normal, f[:, k], n)
    _, same = np.unique(np.round(points, 5), axis=0, return_inverse=True)
    same = same.reshape(-1)
    shared = np.zeros((same.max() + 1, 3))
    np.add.at(shared, same, normal)
    return unit(shared[same])
