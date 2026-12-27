"""A head: its shape, and the features the game draws on it.

The eyes, brows and mouth aren't modelled: the game paints them on the face
from the pieces drawn here (`paint_features`), so that it can move the eyes,
close the lids and change the mouth at any size without a seam. What makes
one face another's is a `Face`: its colours, and the set of its eyes.
"""

from dataclasses import dataclass

import numpy as np

from .paint import Canvas, Ink, bend
from .shapes import around, bump, smoothstep, through, unit

CENTRE = np.array([0, 0.012, 1.600])
#: Between the eyes, and how high they are: low on the face, and apart. The game's material knows them too.
EYE = (0.0350, 1.5510)


@dataclass(frozen=True)
class Face:
    """Colours (sRGB), and how the eyes are set."""

    iris: tuple = ("#2b2a6e", "#4a62c8", "#7fd6ee")  # above, middle, below
    lash: str = "#2b1e30"
    brow: str = "#3d4270"
    lip: str = "#c0625f"
    #: The outer corner up (a cat's) or down (gentle); how far the lid is open.
    tilt: float = 0.0
    open: float = 1.0


# From the crown to the neck: how far down, then the ring there by its front (y, z), its side (half width, y, z) and its back (y, z).
PROFILE = [
    (0.00, -0.002, 1.7180, 0.004, 0.008, 1.7180, 0.018, 1.7178),
    (0.06, -0.044, 1.7090, 0.043, 0.011, 1.7080, 0.062, 1.7060),
    (0.16, -0.074, 1.6850, 0.0675, 0.014, 1.6820, 0.093, 1.6780),
    (0.28, -0.0885, 1.6500, 0.0785, 0.016, 1.6470, 0.1080, 1.6400),
    (0.40, -0.0905, 1.6130, 0.0815, 0.018, 1.6110, 0.1085, 1.6000),
    (0.49, -0.0882, 1.5830, 0.0806, 0.018, 1.5830, 0.1030, 1.5690),
    (0.56, -0.0845, 1.5590, 0.0790, 0.016, 1.5620, 0.0940, 1.5430),
    # From the cheekbone nearly straight down to the corner of the jaw, and from there straight to the chin.
    (0.63, -0.0848, 1.5340, 0.0752, 0.013, 1.5410, 0.0820, 1.5190),
    (0.70, -0.0856, 1.5110, 0.0686, 0.009, 1.5215, 0.0725, 1.5000),
    (0.745, -0.0852, 1.4970, 0.0626, 0.005, 1.5075, 0.0680, 1.4885),
    (0.785, -0.0838, 1.4860, 0.0490, -0.008, 1.4960, 0.0655, 1.4820),
    (0.820, -0.0812, 1.4775, 0.0330, -0.024, 1.4860, 0.0638, 1.4775),
    (0.848, -0.0772, 1.4725, 0.0215, -0.038, 1.4795, 0.0625, 1.4740),
    (0.875, -0.0680, 1.4708, 0.0240, -0.026, 1.4780, 0.0610, 1.4710),
    (0.915, -0.0440, 1.4725, 0.0325, 0.008, 1.4775, 0.0585, 1.4650),
    (0.96, -0.0230, 1.4700, 0.0345, 0.020, 1.4690, 0.0565, 1.4560),
    (1.00, -0.0200, 1.4250, 0.0365, 0.020, 1.4240, 0.0580, 1.4200),
]


def face_uv(x, z):
    """Where a point of the face is in its texture space: flat, from the front, 20 cm each way, the top at 1.66 m."""
    return np.stack([0.5 + x / 0.2, (1.66 - z) / 0.2], -1)


def skull(rows=76, columns=80):
    t = np.linspace(0, 1, rows)
    fy, fz, w, sy, sz, by, bz = (v[:, None] for v in through(PROFILE, at=t).T)
    # More columns where the face is.
    a = around(columns)
    a = a - 0.46 * np.sin(a)
    front = np.cos(a) >= 0
    s, c = np.sin(a), np.cos(a)
    # The front is a little flatter than an oval, the cheeks round; the chin, seen from below, small and soft.
    flat = 0.86 + 0.20 * smoothstep(0.62, 0.84, t)[:, None]
    k = np.where(front, np.abs(c) ** flat, np.abs(c))
    x = w * s
    y = np.where(front, sy + (fy - sy) * k, sy + (by - sy) * k)
    z = np.where(front, sz + (fz - sz) * k**1.5, sz + (bz - sz) * k)
    ahead = smoothstep(0.1, 0.6, c) * np.ones_like(t)[:, None]
    # A small, straight nose; hollows for the eyes; lips that barely are; the cheekbone, and the flat of the cheek under it.
    nose = 0.0108 * np.exp(-((x / 0.0056) ** 2)) * np.where(z > 1.5245, bump(z, 1.5245, 0.0110), bump(z, 1.5245, 0.0052))
    bridge = 0.0040 * np.exp(-((x / 0.0066) ** 2)) * bump(z, 1.5440, 0.016)
    hollow = 0.0046 * bump(np.abs(x), EYE[0] + 0.001, 0.018) * bump(z, EYE[1] + 0.001, 0.0130)
    lips = 0.0018 * bump(x, 0, 0.0085) * bump(z, 1.4985, 0.0045) - 0.0016 * bump(x, 0, 0.012) * bump(z, 1.4890, 0.0035)
    cheek = 0.0034 * bump(np.abs(x), 0.049, 0.015) * bump(z, 1.5350, 0.0090) - 0.0026 * bump(np.abs(x), 0.046, 0.014) * bump(z, 1.5110, 0.0110)
    y = y - ahead * (nose + bridge + lips + cheek - hollow)
    return np.stack(np.broadcast_arrays(x, y, z), -1), t


def add_head(m):
    points, t = skull()
    x, z = points[..., 0], points[..., 2]
    t = t[:, None] * np.ones(points.shape[1])
    # The light falls on a simpler face than this one: an egg, so that shadows are clean shapes.
    egg = unit((points - CENTRE) / np.array([0.086, 0.108, 0.128]) ** 2)
    nape = smoothstep(0.84, 0.95, t)
    down = unit(np.stack([x, (points[..., 1] - 0.02), np.zeros_like(x)], -1))
    normals = unit(egg * (1 - nape[..., None]) + down * nape[..., None])
    neck = smoothstep(0.93, 1.0, t) * 0.5
    # Under the chin, in its shadow.
    shade = 0.54 - 0.46 * smoothstep(0.850, 0.900, t) * (1 - 0.35 * smoothstep(0.975, 1.0, t))
    m.add("face", points, face_uv(x, z), {"head": 1 - neck, "neck": neck}, ink=(0.75 - 0.2 * smoothstep(0.8, 0.9, t)) * (1 - bump(x, 0, 0.012) * bump(z, 1.5280, 0.016) * (points[..., 1] < 0)), shade=shade, normals=normals, caps=(True, False))
    for s in (1, -1):
        add_ear(m, s)


def add_ear(m, s):
    """A shell, cupped to the front."""
    rows, columns = 10, 14
    a = np.linspace(0, np.pi * 2, columns + 1)
    rim = np.stack([np.cos(a) * (0.0125 + 0.003 * np.sin(a)), np.sin(a) * 0.0225 + 0.004 * np.cos(a)], -1)
    points = []
    for f in np.linspace(0, 1, rows):
        size = [0.15, 0.7, 1.0, 1.04, 0.95, 0.8, 0.6, 0.45, 0.3, 0.1][int(round(f * (rows - 1)))]
        out = [0.004, 0.004, 0.0, 0.0035, 0.0075, 0.0075, 0.0045, 0.003, 0.002, 0.002][int(round(f * (rows - 1)))]
        points.append(np.stack([np.full(columns + 1, 0.0755 + out) + rim[:, 0] * size * 0.34, 0.026 + rim[:, 0] * size, 1.5480 + rim[:, 1] * size], -1))
    points = np.array(points) * np.array([s, 1, 1])
    m.add("skin", points, (0, 0), "head", ink=0.5, shade=0.38, flip=s > 0)


# --- What the game paints on the face. ---

CELL = 512
#: In the order of the sheet, four to a row. The game's material (features/world/cast/material.ts) knows them by place.
CELLS = ("white", "iris", "lids", "closed", "brow", "calm", "smile", "open")


def paint_features(face):
    """The sheet: each piece in its own cell, drawn for the character's left eye as seen (outer corner to the right)."""
    sheet = Canvas(CELL * 4, CELL * 2)
    for k, name in enumerate(CELLS):
        x, y = k % 4 * CELL, k // 4 * CELL
        sheet.window(x, y, CELL, CELL, CELL)
        # What isn't covered has the line's colour too, so no pale edge shows when it's drawn small.
        ground = {"white": "#f4f0f6", "brow": face.brow, "iris": face.iris[0]}.get(name, face.lash if k < 4 else face.lip)
        sheet.pixels[y : y + CELL, x : x + CELL] = Ink.of(ground).channels()
        globals()[f"_{name}"](sheet, face)
    return sheet.rgba()


# The eye's opening, in its cell (0..1, y down): wide, its highest over the iris, the lower lid nearly flat.
UPPER = [(0.095, 0.604), (0.150, 0.500), (0.250, 0.404), (0.390, 0.346), (0.545, 0.336), (0.700, 0.370), (0.825, 0.450), (0.915, 0.550)]
LOWER = [(0.915, 0.550), (0.872, 0.640), (0.780, 0.704), (0.640, 0.738), (0.470, 0.738), (0.310, 0.710), (0.185, 0.664), (0.095, 0.604)]
#: Where the lower lid is: the upper one comes down to it.
LID_LOW = 0.700


def eye_lines(face):
    """The upper and the lower lid of this face."""

    def set_so(points):
        p = np.array(points)
        p[:, 1] = LID_LOW - (LID_LOW - p[:, 1]) * np.where(p[:, 1] < LID_LOW, face.open, 1.0)
        p[:, 1] -= (p[:, 0] - 0.42) * face.tilt
        return bend(p, 96)

    return set_so(UPPER), set_so(LOWER)


def inside(opening, x, y):
    within = np.zeros(x.shape, bool)
    for a, b in zip(opening, np.roll(opening, -1, 0)):
        if a[1] != b[1]:
            within ^= ((a[1] > y) != (b[1] > y)) & (x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0])
    return within.astype(float)


def _white(c, face):
    upper, lower = eye_lines(face)
    opening = np.vstack([upper, lower[1:-1]])
    c.fill(opening, Ink.of("#faf6f8"))
    within = lambda x, y: inside(opening, x, y)  # noqa: E731
    # The lid's shadow has an edge, and a softer one under it; warm in the corners.
    c.fill(np.vstack([upper + (0, -0.02), upper[::-1] + (0, 0.150)]), Ink.of("#b9aacb"), 0.55, soft=0.040, within=within)
    c.fill(np.vstack([upper + (0, -0.02), upper[::-1] + (0, 0.074)]), Ink.of("#8577a4"), 0.75, soft=0.010, within=within)
    for x, r in ((0.105, 0.09), (0.905, 0.11)):
        c.dot(x, 0.58, r, Ink.of("#dfa9ad"), r * 1.2, opacity=0.70, soft=0.06, within=within)


def _iris(c, face):
    """Round the middle of its cell, in layers with an edge each: a dark ring, the deep colour, the clear one round the pupil, the light that gathers below."""
    above, middle, below = (Ink.of(v) for v in face.iris)
    x, y, rx, ry = 0.5, 0.5, 0.300, 0.345
    disc = lambda k: lambda px, py: ((px - x) / rx) ** 2 + ((py - y) / ry) ** 2 < k**2  # noqa: E731
    mixed = lambda a, b, t: Ink(tuple(v * (1 - t) + w * t for v, w in zip(a.rgb, b.rgb)))  # noqa: E731
    dark = Ink(tuple(v * 0.34 for v in above.rgb))
    white = Ink.of("#ffffff")
    c.dot(x, y, rx, dark, ry, soft=0.006)
    c.dot(x, y, rx * 0.885, above, ry * 0.895, soft=0.006)
    # The clear colour, from the middle down, and a lighter one in it.
    c.dot(x, y + 0.050, rx * 0.80, middle, ry * 0.76, soft=0.016, within=disc(0.87))
    c.dot(x, y + 0.120, rx * 0.66, mixed(middle, below, 0.55), ry * 0.56, soft=0.022, within=disc(0.85))
    # Facets, out from the pupil: every other one light.
    rng = np.random.default_rng(7)
    for k in range(34):
        a = np.pi * 2 * (k + rng.uniform(-0.25, 0.25)) / 34
        low = 0.5 + 0.5 * np.sin(a)
        r0, r1 = rng.uniform(0.46, 0.54), rng.uniform(0.70, 0.86)
        p = lambda r, a=a: (x + np.cos(a) * rx * r, y + np.sin(a) * ry * r)  # noqa: E731
        c.stroke([p(r0), p((r0 + r1) / 2), p(r1)], (0.013, 0.010, 0.003), below if k % 2 else above, (0.20 + 0.45 * low) if k % 2 else 0.42)
    # What gathers at the bottom: a crescent with a clean upper edge.
    moon = lambda px, py: disc(0.84)(px, py) * (((px - x) / (rx * 0.86)) ** 2 + ((py - y + 0.070) / (ry * 0.92)) ** 2 > 1)  # noqa: E731
    c.dot(x, y, rx, below, ry, opacity=0.95, within=moon)
    c.dot(x, y + 0.262, rx * 0.36, mixed(below, white, 0.7), 0.020, opacity=0.8, soft=0.012, within=disc(0.84))
    # The pupil: a ring of the clear colour, the dark, and a glow in its lower half.
    c.dot(x, y - 0.004, rx * 0.47, mixed(middle, below, 0.35), ry * 0.47, opacity=0.75, soft=0.008)
    c.dot(x, y - 0.004, rx * 0.385, Ink(tuple(v * 0.22 for v in above.rgb)), ry * 0.40, soft=0.006)
    c.dot(x, y + 0.062, rx * 0.21, above, ry * 0.14, opacity=0.9, soft=0.018)
    # The lid's shadow on it, with an edge.
    c.fill([(0.12, 0.08), (0.88, 0.08), (0.88, 0.335), (0.68, 0.372), (0.5, 0.384), (0.32, 0.372), (0.12, 0.335)], dark, 0.62, soft=0.014, within=disc(0.99))
    # Lights: the sky, a small one beside it, and one across from them.
    c.dot(x - 0.108, y - 0.092, 0.052, white, 0.066)
    c.dot(x - 0.040, y - 0.012, 0.018, white, 0.022, opacity=0.9)
    c.dot(x + 0.132, y + 0.122, 0.030, white, 0.036, opacity=0.95)


def _lids(c, face):
    lash = Ink.of(face.lash)
    warm = Ink(tuple(0.45 * v + 0.55 * w for v, w in zip(lash.rgb, (0.62, 0.30, 0.30))))
    upper, lower = eye_lines(face)
    t = np.linspace(0, 1, len(upper))
    # The lid itself, rosy, from the lashes up to the fold and past the outer corner.
    rose = Ink.of("#d8695f")
    above_it = upper + np.stack([0.030 * smoothstep(0.6, 1, t), -0.040 - 0.070 * np.sin(np.clip(t, 0, 1) * np.pi) ** 0.7], 1)
    c.fill(np.vstack([upper, above_it[::-1]]), rose, 0.50, soft=0.026)
    c.dot(0.905, 0.520, 0.075, rose, 0.060, opacity=0.50, soft=0.05)
    # The upper lashes as one dark shape: thin at the nose, full over the iris and past the outer corner.
    thick = 0.013 + 0.056 * smoothstep(0.02, 0.42, t) + 0.016 * smoothstep(0.55, 0.95, t)
    c.stroke(upper - np.stack([0 * t, thick * 0.40], 1), thick, lash)
    # Single lashes out of it, longer to the outside, swept back.
    for at, dx, dy, w in ((0.34, 0.010, -0.050, 0.016), (0.46, 0.020, -0.052, 0.017), (0.60, 0.034, -0.050, 0.019), (0.73, 0.050, -0.048, 0.021), (0.84, 0.066, -0.040, 0.024), (0.93, 0.078, -0.024, 0.027)):
        p = upper[int(at * (len(upper) - 1))]
        c.fill(bend([p + (-w, -0.022), p + (dx * 0.45, -0.030 + dy * 0.55), p + (dx, dy - 0.012), p + (dx * 0.55 + w * 0.5, -0.010 + dy * 0.35), p + (w, 0.004)], closed=True), lash)
    end = upper[-1]
    c.fill(bend([end + (-0.060, -0.075), end + (0.012, -0.052), end + (0.080, -0.040), end + (0.038, 0.002), end + (-0.004, 0.034), end + (-0.036, -0.016)], closed=True), lash)
    # Warm where the light comes through, at both ends and under it.
    for a, b in ((0.02, 0.24), (0.78, 0.97)):
        part = upper[(t > a) & (t < b)]
        c.stroke(part + (0, 0.006), np.sin(np.linspace(0, np.pi, len(part))) * 0.016 + 0.002, warm, 0.9)
    # The fold over it, fine.
    high = upper[(t > 0.16) & (t < 0.90)]
    c.stroke(high - (0, 0.088), np.sin(np.linspace(0.05, np.pi, len(high))) * 0.010 + 0.002, Ink.of("#9c4f50"), 0.90)
    # The lower lid: a soft line, darker to the outside, with two small lashes.
    s = np.linspace(0, 1, len(lower))
    outer = lower[(s > 0.04) & (s < 0.46)]
    c.stroke(outer, np.linspace(0.018, 0.003, len(outer)), warm, 0.95)
    inner = lower[(s > 0.42) & (s < 0.92)]
    c.stroke(inner, 0.0045, Ink.of("#cf9291"), 0.8)
    for at, dx, dy in ((0.13, 0.026, 0.026), (0.22, 0.018, 0.030)):
        p = lower[int(at * (len(lower) - 1))]
        c.stroke([p, p + (dx, dy)], (0.011, 0.002), warm, 0.9)


def _closed(c, face):
    lash = Ink.of(face.lash)
    lid = bend([(0.090, 0.610), (0.230, 0.690), (0.430, 0.732), (0.640, 0.716), (0.800, 0.654), (0.920, 0.560)], 60)
    lid[:, 1] -= (lid[:, 0] - 0.42) * face.tilt
    t = np.linspace(0, 1, len(lid))
    c.stroke(lid, 0.010 + 0.028 * np.sin(np.clip(t * 1.02, 0, 1) * np.pi) ** 0.8 + 0.010 * t, lash)
    for at, dx, dy in ((0.62, 0.024, 0.050), (0.73, 0.040, 0.048), (0.83, 0.056, 0.040), (0.92, 0.068, 0.024)):
        p = lid[int(at * (len(lid) - 1))]
        c.stroke([p, p + (dx, dy)], (0.024, 0.003), lash)
    high = lid[(t > 0.15) & (t < 0.85)]
    c.stroke(high - (0, 0.105), np.sin(np.linspace(0.05, np.pi, len(high))) * 0.007 + 0.001, Ink.of("#b3706f"), 0.7)


def _brow(c, face):
    """As wide as its cell, from the nose out: fine, thicker at its start."""
    top = bend([(0.05, 0.530), (0.24, 0.470), (0.50, 0.425), (0.74, 0.430), (0.97, 0.520)], 50)
    low = bend([(0.97, 0.520), (0.74, 0.458), (0.50, 0.468), (0.24, 0.522), (0.05, 0.566)], 50)
    c.fill(np.vstack([top, low]), Ink.of(face.brow), soft=0.006)


def _mouth_line(c, line, ink):
    t = np.linspace(-1, 1, len(line))
    c.stroke(line, 0.020 * (1 - 0.7 * np.abs(t) ** 3) + 0.010 * bump(t, 0, 0.28), ink)


def _calm(c, face):
    lip = Ink.of(face.lip)
    _mouth_line(c, bend([(0.30, 0.488), (0.40, 0.512), (0.50, 0.504), (0.60, 0.512), (0.70, 0.488)], 40), Ink(tuple(v * 0.62 for v in lip.rgb)))
    c.fill(bend([(0.40, 0.552), (0.50, 0.546), (0.60, 0.552), (0.50, 0.596)], closed=True), lip, 0.34, soft=0.022)


def _smile(c, face):
    lip = Ink.of(face.lip)
    _mouth_line(c, bend([(0.235, 0.448), (0.31, 0.492), (0.40, 0.526), (0.50, 0.530), (0.60, 0.526), (0.69, 0.492), (0.765, 0.448)], 50), Ink(tuple(v * 0.62 for v in lip.rgb)))
    c.fill(bend([(0.40, 0.574), (0.50, 0.568), (0.60, 0.574), (0.50, 0.612)], closed=True), lip, 0.30, soft=0.022)


def _open(c, face):
    mouth = np.vstack([bend([(0.285, 0.452), (0.40, 0.470), (0.50, 0.462), (0.60, 0.470), (0.715, 0.452)], 40), bend([(0.715, 0.452), (0.675, 0.575), (0.50, 0.665), (0.325, 0.575), (0.285, 0.452)], 40)[1:-1]])
    c.fill(mouth, Ink.of("#8a3442"))
    within = lambda x, y: inside(mouth, x, y)  # noqa: E731
    c.fill(bend([(0.34, 0.640), (0.42, 0.570), (0.58, 0.570), (0.66, 0.640), (0.50, 0.720)], closed=True), Ink.of("#ea9793"), within=within, soft=0.008)
    c.fill([(0.30, 0.44), (0.70, 0.44), (0.672, 0.496), (0.50, 0.508), (0.328, 0.496)], Ink.of("#fffdfb"), within=within)
    c.stroke(mouth, 0.010, Ink(tuple(v * 0.72 for v in Ink.of(face.lip).rgb)), closed=True)
