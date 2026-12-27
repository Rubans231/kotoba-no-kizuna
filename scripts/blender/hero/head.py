"""The hero's head: its shape, and the features the game draws on it.

The eyes, brows and mouth aren't modelled: the game paints them on the face
from the pieces drawn here (`paint_features`), so that it can move the eyes,
close the lids and change the mouth at any size without a seam.
"""

import numpy as np

from .paint import Canvas, Ink, bend
from .shapes import around, bump, smoothstep, through, unit

CENTRE = np.array([0, 0.012, 1.592])
EYE = (0.0355, 1.5705)

# From the crown to the neck: how far down, then the ring there by its front (y, z), its side (half width, y, z) and its back (y, z).
PROFILE = [
    (0.00, -0.004, 1.7120, 0.004, 0.006, 1.7120, 0.016, 1.7118),
    (0.06, -0.044, 1.7035, 0.042, 0.009, 1.7025, 0.060, 1.7005),
    (0.16, -0.073, 1.6810, 0.0655, 0.012, 1.6780, 0.090, 1.6740),
    (0.28, -0.0872, 1.6480, 0.0765, 0.014, 1.6440, 0.1045, 1.6370),
    (0.40, -0.0898, 1.6120, 0.0790, 0.016, 1.6080, 0.1050, 1.5980),
    (0.50, -0.0868, 1.5820, 0.0772, 0.016, 1.5800, 0.0985, 1.5660),
    (0.58, -0.0862, 1.5580, 0.0742, 0.015, 1.5590, 0.0880, 1.5380),
    (0.66, -0.0876, 1.5340, 0.0690, 0.014, 1.5390, 0.0770, 1.5140),
    (0.74, -0.0868, 1.5120, 0.0606, 0.014, 1.5220, 0.0690, 1.4960),
    (0.81, -0.0848, 1.4930, 0.0488, 0.015, 1.5080, 0.0640, 1.4820),
    (0.86, -0.0800, 1.4815, 0.0420, 0.017, 1.4990, 0.0620, 1.4740),
    (0.89, -0.0700, 1.4775, 0.0392, 0.019, 1.4940, 0.0610, 1.4700),
    (0.93, -0.0480, 1.4800, 0.0378, 0.020, 1.4860, 0.0600, 1.4640),
    (0.97, -0.0290, 1.4760, 0.0372, 0.020, 1.4740, 0.0590, 1.4560),
    (1.00, -0.0290, 1.4250, 0.0390, 0.020, 1.4240, 0.0600, 1.4200),
]


def face_uv(x, z):
    """Where a point of the face is in its texture space: flat, from the front, 20 cm each way, the top at 1.66 m."""
    return np.stack([0.5 + x / 0.2, (1.66 - z) / 0.2], -1)


def skull(rows=64, columns=72):
    t = np.linspace(0, 1, rows)
    fy, fz, w, sy, sz, by, bz = (v[:, None] for v in through(PROFILE, at=t).T)
    # More columns where the face is.
    a = around(columns)
    a = a - 0.42 * np.sin(a)
    front = np.cos(a) >= 0
    s, c = np.sin(a), np.cos(a)
    # The front is a little flatter than an oval; the jaw, seen from below, comes to a point.
    flat = 0.90 + 0.22 * smoothstep(0.66, 0.86, t)[:, None]
    k = np.where(front, np.abs(c) ** flat, np.abs(c))
    x = w * s
    y = np.where(front, sy + (fy - sy) * k, sy + (by - sy) * k)
    z = np.where(front, sz + (fz - sz) * k**1.25, sz + (bz - sz) * k)
    ahead = smoothstep(0.1, 0.6, c) * np.ones_like(t)[:, None]
    # A small nose with a straight bridge, hollows for the eyes, lips that barely are, full cheeks.
    nose = 0.0150 * np.exp(-((x / 0.0072) ** 2)) * np.where(z > 1.5345, bump(z, 1.5345, 0.0125), bump(z, 1.5345, 0.0062))
    bridge = 0.0046 * np.exp(-((x / 0.0085) ** 2)) * bump(z, 1.556, 0.02)
    hollow = 0.0042 * bump(np.abs(x), EYE[0], 0.019) * bump(z, EYE[1] + 0.002, 0.0135)
    brow = 0.0016 * bump(np.abs(x), 0.03, 0.03) * bump(z, 1.597, 0.010)
    lips = 0.0020 * bump(x, 0, 0.012) * (bump(z, 1.5125, 0.004) + bump(z, 1.5035, 0.004)) - 0.0016 * bump(x, 0, 0.014) * bump(z, 1.497, 0.004)
    cheek = 0.0026 * bump(np.abs(x), 0.045, 0.018) * bump(z, 1.541, 0.016)
    y = y - ahead * (nose + bridge + brow + lips + cheek - hollow)
    return np.stack(np.broadcast_arrays(x, y, z), -1), t


def add_head(m):
    points, t = skull()
    x, z = points[..., 0], points[..., 2]
    t = t[:, None] * np.ones(points.shape[1])
    # The light falls on a simpler face than this one: an egg, so that shadows are clean shapes.
    egg = unit((points - CENTRE) / np.array([0.083, 0.105, 0.125]) ** 2)
    nape = smoothstep(0.84, 0.95, t)
    down = unit(np.stack([x, (points[..., 1] - 0.02), np.zeros_like(x)], -1))
    normals = unit(egg * (1 - nape[..., None]) + down * nape[..., None])
    neck = smoothstep(0.93, 1.0, t) * 0.5
    # Under the chin, in its shadow.
    shade = 0.56 - 0.44 * smoothstep(0.865, 0.91, t)
    m.add("face", points, face_uv(x, z), {"head": 1 - neck, "neck": neck}, ink=0.62 - 0.2 * smoothstep(0.8, 0.9, t), shade=shade, normals=normals, caps=(True, False))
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
        points.append(np.stack([np.full(columns + 1, 0.0765 + out) + rim[:, 0] * size * 0.42, 0.021 + rim[:, 0] * size, 1.5625 + rim[:, 1] * size], -1))
    points = np.array(points) * np.array([s, 1, 1])
    m.add("skin", points, (0, 0), "head", ink=0.5, shade=0.46, flip=s > 0)


# --- What the game paints on the face. ---

LINE = Ink.of("#2a1d2e")
CELL = 512
#: In the order of the sheet, four to a row. The game's material (features/world/hero/material.ts) knows them by place.
CELLS = ("white", "iris", "lids", "closed", "brow", "calm", "smile", "open")


def paint_features():
    """The sheet: each piece in its own cell, drawn for the character's left eye as seen (outer corner to the right)."""
    sheet = Canvas(CELL * 4, CELL * 2)
    for k, name in enumerate(CELLS):
        sheet.window(k % 4 * CELL, k // 4 * CELL, CELL, CELL, CELL)
        # What isn't covered has the line's colour too, so no pale edge shows when it's drawn small.
        x, y = k % 4 * CELL, k // 4 * CELL
        sheet.pixels[y : y + CELL, x : x + CELL] = (Ink.of("#ffffff") if name == "white" else LINE).channels()
        globals()[f"_{name}"](sheet)
    return sheet.rgba()


# The eye's opening, in its cell (0..1, y down): over and under.
UPPER = [(0.135, 0.600), (0.170, 0.470), (0.265, 0.345), (0.420, 0.275), (0.590, 0.275), (0.740, 0.345), (0.845, 0.470), (0.885, 0.560)]
LOWER = [(0.885, 0.560), (0.840, 0.665), (0.740, 0.745), (0.590, 0.785), (0.420, 0.780), (0.270, 0.725), (0.175, 0.655), (0.135, 0.600)]


def _white(c):
    opening = np.vstack([bend(UPPER), bend(LOWER)[1:-1]])
    c.fill(opening, Ink.of("#fbf9fb"))
    # The lid's shadow over it.
    upper = bend(UPPER)
    c.fill(np.vstack([upper, upper[::-1] + (0, 0.125)]), Ink.of("#b9b3d2"), 0.85, soft=0.018, within=lambda x, y: inside(opening, x, y))


def inside(opening, x, y):
    within = np.zeros(x.shape, bool)
    for a, b in zip(opening, np.roll(opening, -1, 0)):
        if a[1] != b[1]:
            within ^= ((a[1] > y) != (b[1] > y)) & (x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0])
    return within.astype(float)


def _iris(c):
    """Round the middle of its cell: deep indigo above, lit from below, a bright ring, and two lights."""
    x, y, rx, ry = 0.5, 0.5, 0.250, 0.305
    c.dot(x, y, rx, Ink.of("#171b3d"), ry)
    c.dot(x, y + 0.006, rx * 0.90, Ink.of("#2c4a9a"), ry * 0.91)
    round_it = lambda px, py: ((px - x) / rx) ** 2 + ((py - y) / ry) ** 2 < 0.86  # noqa: E731
    c.dot(x, y + 0.11, rx * 0.80, Ink.of("#2f8fd0"), ry * 0.66, soft=0.06, within=round_it)
    c.dot(x, y + 0.165, rx * 0.66, Ink.of("#5fe0ee"), ry * 0.42, soft=0.05, within=round_it)
    # Rays, from the pupil out.
    for k in range(22):
        a = np.pi * (0.04 + 0.92 * k / 21)
        r0, r1 = (0.52, 0.84) if k % 2 else (0.58, 0.76)
        c.stroke([(x + np.cos(a) * rx * r0, y + np.sin(a) * ry * r0), (x + np.cos(a) * rx * r1, y + np.sin(a) * ry * r1)], (0.011, 0.003), Ink.of("#c9fbff"), 0.55)
    c.dot(x, y - 0.012, rx * 0.44, Ink.of("#10122b"), ry * 0.46)
    c.dot(x, y + 0.01, rx * 0.27, Ink.of("#27407f"), ry * 0.26, soft=0.03)
    # In the lid's shadow.
    c.fill([(0.2, 0.16), (0.8, 0.16), (0.8, 0.36), (0.5, 0.41), (0.2, 0.36)], Ink.of("#10122f"), 0.72, soft=0.05, within=lambda px, py: ((px - x) / rx) ** 2 + ((py - y) / ry) ** 2 < 0.98)
    c.dot(x - 0.088, y - 0.122, 0.064, Ink.of("#ffffff"), 0.070)
    c.dot(x + 0.100, y + 0.110, 0.030, Ink.of("#ffffff"), 0.034)
    c.dot(x - 0.020, y + 0.225, 0.075, Ink.of("#d6ffff"), 0.024, opacity=0.85, soft=0.02)


def _lids(c):
    upper = bend(UPPER, 80)
    t = np.linspace(0, 1, len(upper))
    # The lashes of the upper lid: thin at the nose, heavy to the outer corner, which they pass in a flick.
    thick = 0.020 + 0.052 * smoothstep(0.0, 0.45, t) - 0.010 * smoothstep(0.75, 1, t)
    c.stroke(upper - np.stack([0 * t, thick * 0.36], 1), thick, LINE)
    c.fill(bend([(0.80, 0.375), (0.90, 0.43), (0.985, 0.425), (0.925, 0.505), (0.885, 0.590), (0.845, 0.500)], closed=True), LINE)
    c.fill(bend([(0.77, 0.335), (0.86, 0.350), (0.935, 0.325), (0.885, 0.400), (0.82, 0.430)], closed=True), LINE)
    # A warmer edge where the light comes through, at both ends.
    for a, b in ((0.04, 0.20), (0.80, 0.95)):
        part = upper[(t > a) & (t < b)]
        c.stroke(part + (0, 0.004), np.sin(np.linspace(0, np.pi, len(part))) * 0.016 + 0.002, Ink.of("#8a4a55"), 0.8)
    # The fold over it.
    fold = bend([(0.215, 0.300), (0.360, 0.205), (0.560, 0.180), (0.730, 0.220), (0.850, 0.300)], 40)
    c.stroke(fold, np.sin(np.linspace(0.05, np.pi, len(fold))) * 0.013 + 0.002, Ink.of("#a4646a"))
    # The lower lid, only towards the outside.
    lower = bend([(0.868, 0.618), (0.800, 0.708), (0.680, 0.765), (0.540, 0.788)], 40)
    c.stroke(lower, np.linspace(0.024, 0.004, len(lower)), LINE, 0.92)
    c.stroke(bend([(0.540, 0.788), (0.400, 0.780), (0.280, 0.734)], 24), 0.006, Ink.of("#b8767a"), 0.9)


def _closed(c):
    lid = bend([(0.120, 0.610), (0.270, 0.700), (0.470, 0.745), (0.670, 0.720), (0.840, 0.635), (0.940, 0.560)], 60)
    t = np.linspace(0, 1, len(lid))
    c.stroke(lid, 0.014 + 0.032 * np.sin(np.clip(t * 1.05, 0, 1) * np.pi) ** 0.7, LINE)
    for x, y, dx, dy in ((0.70, 0.715, 0.045, 0.060), (0.79, 0.675, 0.062, 0.050), (0.87, 0.615, 0.075, 0.030)):
        c.stroke([(x, y), (x + dx, y + dy)], (0.030, 0.004), LINE)
    c.stroke(bend([(0.26, 0.560), (0.47, 0.600), (0.70, 0.575)], 30), np.sin(np.linspace(0.1, np.pi, 30)) * 0.010 + 0.001, Ink.of("#b8767a"), 0.8)


def _brow(c):
    """As wide as its cell, from the nose out."""
    top = bend([(0.06, 0.560), (0.20, 0.455), (0.45, 0.390), (0.70, 0.405), (0.95, 0.530)], 50)
    low = bend([(0.95, 0.530), (0.70, 0.465), (0.45, 0.475), (0.20, 0.560), (0.06, 0.615)], 50)
    c.fill(np.vstack([top, low]), Ink.of("#262c4e"))


LIP = Ink.of("#9c4a52")


def _calm(c):
    line = bend([(0.24, 0.485), (0.36, 0.512), (0.50, 0.506), (0.64, 0.512), (0.76, 0.480)], 40)
    c.stroke(line, 0.010 + 0.016 * np.abs(np.linspace(-1, 1, len(line))) ** 3 + 0.006 * bump(np.linspace(-1, 1, len(line)), 0, 0.3), LIP)
    c.stroke(bend([(0.43, 0.655), (0.50, 0.668), (0.57, 0.655)], 16), 0.012, Ink.of("#d58f86"), 0.75, soft=0.008)


def _smile(c):
    line = bend([(0.17, 0.415), (0.24, 0.475), (0.37, 0.527), (0.50, 0.535), (0.63, 0.527), (0.76, 0.475), (0.83, 0.415)], 50)
    c.stroke(line, 0.011 + 0.018 * np.abs(np.linspace(-1, 1, len(line))) ** 3, LIP)
    c.stroke(bend([(0.43, 0.660), (0.50, 0.673), (0.57, 0.660)], 16), 0.012, Ink.of("#d58f86"), 0.75, soft=0.008)


def _open(c):
    mouth = np.vstack([bend([(0.27, 0.44), (0.40, 0.465), (0.50, 0.458), (0.60, 0.465), (0.73, 0.44)], 40), bend([(0.73, 0.44), (0.69, 0.60), (0.50, 0.705), (0.31, 0.60), (0.27, 0.44)], 40)[1:-1]])
    c.fill(mouth, Ink.of("#7a2b3a"))
    within = lambda x, y: inside(mouth, x, y)  # noqa: E731
    c.fill(bend([(0.34, 0.66), (0.42, 0.585), (0.58, 0.585), (0.66, 0.66), (0.5, 0.74)], closed=True), Ink.of("#e08a8c"), within=within)
    c.fill([(0.30, 0.43), (0.70, 0.43), (0.67, 0.495), (0.50, 0.508), (0.33, 0.495)], Ink.of("#ffffff"), within=within)
    c.stroke(mouth, 0.013, LIP, closed=True)
