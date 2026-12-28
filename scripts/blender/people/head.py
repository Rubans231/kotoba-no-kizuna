"""A head: its shape, and the features the game draws on it.

The eyes, brows and mouth aren't modelled: the game paints them on the face
from the pieces drawn here (`paint_features`), so that it can move the eyes,
close the lids and change the mouth at any size without a seam. The lashes
are (`add_lashes`), and the game lets them down with the lids. What makes
one face another's is a `Face`: its colours, and the set of its eyes.
"""

from dataclasses import dataclass

import numpy as np

from .paint import Canvas, Ink, bend
from .shapes import around, bump, smoothstep, through, unit

CENTRE = np.array([0, 0.012, 1.600])
#: Between the eyes, and how high they are: low on the face, and apart. The game's material knows them too.
EYE = (0.0395, 1.5510)
#: As large as an eye's cell of the sheet is on the face: across, down.
EYE_CELL = (0.0500, 0.0480)


@dataclass(frozen=True)
class Face:
    """Colours (sRGB), and how the eyes are set."""

    iris: tuple = ("#2b2a6e", "#4a62c8", "#7fd6ee")  # above, middle, below
    lash: str = "#2b1e30"
    brow: str = "#3d4270"
    lip: str = "#c0625f"
    #: Small lights in the iris, of another colour.
    fleck: str = "#fff0d8"
    #: How much of the iris's upper half is its deep colour; how large the pupil is.
    dusk: float = 0.0
    pupil: float = 1.0
    #: How large her eyes are.
    size: float = 1.0
    #: The outer corner up (a cat's) or down (gentle); how far the lid is open.
    tilt: float = 0.0
    open: float = 1.0
    #: The eye's opening, and how full its lashes are: past 1 they are a dark feathered shape that sweeps out beyond the eye.
    upper: tuple = ()
    lower: tuple = ()
    lush: float = 1.0
    #: How far from the middle each eye is, how large its iris is in the eye's cell, where the lower lid is in it, and how much higher the brows are.
    apart: float = 0.0395
    iris_size: float = 0.55
    low: float = 0.700
    brow_up: float = 0.0
    #: How large her mouth is.
    mouth: float = 1.0
    #: How wide the head is at places down its profile, to the one they share: [(how far down, how wide)]. Below 1 under the cheeks, the face runs into a small pointed chin.
    sides: tuple = ((0.0, 1.0), (1.0, 1.0))
    #: Her profile, if she has her own: (height, how far forward the broad face is there, how much further the line of the nose and lips, how wide that is), m, from above down.
    profile: tuple = ()
    #: Her ear: lower and further back than the one they share, m.
    ear: tuple = (0.0, 0.0)
    #: How much higher than the chin the jaw is at its sides, beyond the one they share, and how much fuller the cheeks are, m.
    jaw: float = 0.0
    cheek: float = 0.0


# From the crown to the neck: how far down, then the ring there by its front (y, z), its side (half width, y, z) and its back (y, z).
PROFILE = [
    (0.00, -0.002, 1.7180, 0.004, 0.008, 1.7180, 0.018, 1.7178),
    (0.06, -0.036, 1.7105, 0.036, 0.011, 1.7080, 0.062, 1.7060),
    (0.16, -0.063, 1.6900, 0.0600, 0.014, 1.6820, 0.086, 1.6800),
    (0.28, -0.0825, 1.6560, 0.0745, 0.016, 1.6470, 0.1035, 1.6440),
    (0.40, -0.0895, 1.6150, 0.0805, 0.018, 1.6110, 0.1085, 1.6000),
    (0.49, -0.0878, 1.5830, 0.0806, 0.018, 1.5830, 0.1030, 1.5690),
    (0.56, -0.0846, 1.5590, 0.0790, 0.016, 1.5630, 0.0940, 1.5430),
    # One soft curve from the temple over the cheek to a small chin: no corner anywhere on it.
    (0.63, -0.0840, 1.5340, 0.0762, 0.013, 1.5450, 0.0820, 1.5190),
    (0.70, -0.0842, 1.5110, 0.0716, 0.010, 1.5300, 0.0720, 1.5030),
    (0.745, -0.0834, 1.4970, 0.0674, 0.005, 1.5165, 0.0670, 1.4930),
    (0.785, -0.0804, 1.4860, 0.0590, -0.007, 1.5030, 0.0640, 1.4900),
    (0.820, -0.0772, 1.4778, 0.0432, -0.028, 1.4895, 0.0620, 1.4860),
    (0.848, -0.0722, 1.4722, 0.0205, -0.050, 1.4790, 0.0610, 1.4800),
    (0.875, -0.0660, 1.4722, 0.0190, -0.034, 1.4810, 0.0600, 1.4760),
    (0.915, -0.0380, 1.4800, 0.0310, 0.006, 1.4840, 0.0580, 1.4690),
    (0.96, -0.0160, 1.4760, 0.0335, 0.020, 1.4700, 0.0560, 1.4560),
    (1.00, -0.0170, 1.4250, 0.0360, 0.020, 1.4240, 0.0570, 1.4200),
]
#: The neck where the jaw is over it: half its width.
NECK = 0.0335


def face_uv(x, z):
    """Where a point of the face is in its texture space: flat, from the front, 20 cm each way, the top at 1.66 m."""
    return np.stack([0.5 + x / 0.2, (1.66 - z) / 0.2], -1)


#: From the bridge of the nose to the tip, m, and how far down the face is where, drawn from the side: the eye at 0, the chin at 1.
BRIDGE, EYE_TO_CHIN = -0.0790, 0.0843


def side_view(points, soft=1.0):
    """A profile measured on a drawing: (how far down, from the eye at 0 to the chin at 1; how far before the bridge of the nose, the broad face and then its middle line; how wide nose or lips are there, m), in that distance. `soft`: how much of the nose and lips is kept."""
    return tuple((1.5492 - v * (0.0771 if v > 0 else 0.0905), BRIDGE - broad * EYE_TO_CHIN, (line - broad) * soft * EYE_TO_CHIN, wide) for v, broad, line, wide in points)


def skull(face, rows=76, columns=80):
    t = np.linspace(0, 1, rows)
    if face.profile:
        # Close together from the nose to the chin: lips are small.
        rows, columns = 150, 116
        t = np.interp(np.linspace(0, 1, rows), (0, 0.26, 0.82, 1), (0, 0.54, 0.875, 1))
    fy, fz, w, sy, sz, by, bz = (v[:, None] for v in through(PROFILE, at=t).T)
    w = w * through(face.sides, at=t)
    if face.profile:
        keys = np.array([(-z, y, line, wide) for z, y, line, wide in face.profile])
        own = through(keys, at=np.clip(-fz[:, 0], keys[0, 0], keys[-1, 0]))
        # Hers from the forehead to the chin, and what they share above and below.
        share = (smoothstep(0.20, 0.42, t) * (1 - smoothstep(0.838, 0.872, t)))[:, None]
        fy = fy + (own[:, 0:1] - fy) * share
    # From a small chin the jaw goes up at once, and not along level to the ear.
    sz = sz + face.jaw * (smoothstep(0.62, 0.80, t) * (1 - smoothstep(0.855, 0.925, t)))[:, None]
    # More columns where the face is.
    a = around(columns)
    a = a - 0.46 * np.sin(a)
    front = np.cos(a) >= 0
    s, c = np.sin(a), np.cos(a)
    # The front is nearly flat across the eyes, so that the far one is still seen from aside; the chin, seen from below, small and soft.
    flat = 0.86 - 0.26 * smoothstep(0.30, 0.48, t)[:, None] + 0.40 * smoothstep(0.50, 0.86, t)[:, None]
    k = np.where(front, np.abs(c) ** flat, np.abs(c))
    # Behind the line of the jaw it goes in to the neck at once: that makes the line.
    under = smoothstep(0.68, 0.75, t)[:, None] * (1 - smoothstep(0.90, 0.94, t)[:, None])
    w = np.where(front, w, w + (np.minimum(w, NECK) - w) * under * smoothstep(0.02, 0.30, np.abs(c)))
    x = w * s
    y = np.where(front, sy + (fy - sy) * k, sy + (by - sy) * k)
    z = np.where(front, sz + (fz - sz) * k**1.5, sz + (bz - sz) * k)
    ahead = smoothstep(0.1, 0.6, c) * np.ones_like(t)[:, None]
    # A small, straight nose; hollows for the eyes; lips that barely are; the cheek a little full, under the eye.
    nose = 0.0138 * np.exp(-((x / 0.0058) ** 2)) * np.where(z > 1.5245, bump(z, 1.5245, 0.0120), bump(z, 1.5245, 0.0050))
    bridge = 0.0040 * np.exp(-((x / 0.0066) ** 2)) * bump(z, 1.5440, 0.016)
    hollow = 0.0046 * bump(np.abs(x), face.apart + 0.001, 0.018) * bump(z, EYE[1] + 0.001, 0.0130)
    lips = 0.0022 * bump(x, 0, 0.0100) * bump(z, 1.5045, 0.0050) - 0.0020 * bump(x, 0, 0.013) * bump(z, 1.4930, 0.0045)
    cheek = 0.0016 * bump(np.abs(x), 0.044, 0.020) * bump(z, 1.5290, 0.0150)
    if face.profile:
        own = through(keys, at=np.clip(-np.broadcast_to(z, np.broadcast(x, y, z).shape).ravel(), keys[0, 0], keys[-1, 0])).reshape(*np.broadcast(x, y, z).shape, 3)
        nose, bridge, lips = own[..., 1] * np.exp(-np.abs(x / own[..., 2]) ** 1.7), 0.0, 0.0
    # Round, from under the eye to beside the mouth: from aside the far cheek is a curve.
    full = face.cheek * bump(np.abs(x), 0.047, 0.024) * bump(z, 1.5235, 0.0190) * ahead
    x, y = x + np.sign(x) * full * 0.55, y - full * 0.60
    y = y - ahead * (nose + bridge + lips + cheek - hollow)
    return np.stack(np.broadcast_arrays(x, y, z), -1), t, np.broadcast_to(np.where(front, 0, under * smoothstep(0.02, 0.25, np.abs(c))), np.broadcast(x, y).shape)


def add_head(m, face, build):
    points, t, under = skull(face)
    x, z = points[..., 0], points[..., 2]
    t = t[:, None] * np.ones(points.shape[1])
    # The light falls on a simpler face than this one: an egg, so that shadows are clean shapes.
    egg = unit((points - CENTRE) / np.array([0.086, 0.108, 0.128]) ** 2)
    nape = np.maximum(smoothstep(0.84, 0.95, t), under)
    down = unit(np.stack([x, (points[..., 1] - 0.02), np.zeros_like(x)], -1))
    normals = unit(egg * (1 - nape[..., None]) + down * nape[..., None])
    neck = smoothstep(0.93, 1.0, t) * 0.5
    # Under the chin, in its shadow.
    shade = 0.54 - 0.40 * np.maximum(smoothstep(0.850, 0.900, t), under) * (1 - smoothstep(0.960, 0.998, t))
    m.add("face", points, face_uv(x, z), {"head": 1 - neck, "neck": neck}, ink=0.55 * (1 - np.maximum(under > 0, (t > 0.80) & (t < 0.95))) * (1 - bump(x, 0, 0.022) * bump(z, 1.5280, 0.024) * (points[..., 1] < 0)), shade=shade, normals=normals, caps=(True, False))
    beside = float(through(face.sides, at=[0.58])[0, 0])
    for s in (1, -1):
        add_ear(m, s, beside, face.ear)
    add_lashes(m, face, points, build)


def _near(p, way):
    """How far each point of a plane is from a drawn line."""
    way = bend(way, 40)
    return np.min(np.linalg.norm(p[..., None, :] - way, axis=-1), axis=-1)


#: An ear, drawn from the side in halves of its own height and width (back, up): the roll of its rim, the fold inside it that forks above, and the edge of the bowl.
RIM = [(-0.62, -0.02), (-0.74, 0.40), (-0.34, 0.82), (0.22, 0.86), (0.66, 0.52), (0.74, 0.02), (0.52, -0.44), (0.20, -0.70)]
FOLD = [(0.02, 0.52), (0.34, 0.24), (0.38, -0.12), (0.16, -0.44), (-0.12, -0.52)]
FORK = [(-0.36, 0.30), (-0.02, 0.34), (0.26, 0.24)]
BOWL = [(-0.44, 0.04), (-0.12, 0.10), (0.10, -0.10), (0.04, -0.32), (-0.22, -0.40), (-0.42, -0.26)]


def add_ear(m, s, beside=1.0, moved=(0.0, 0.0)):
    """From the height of the eye to the mouth's: a rolled rim, a fold that forks under it, a bowl with its flap in front, and a lobe; leaning back, standing off a little behind."""
    a = np.linspace(0, np.pi * 2, 57)
    r = np.concatenate([[1.00, 1.00, 0.985], np.linspace(0.95, 0.02, 26)])[:, None]
    # An egg, wide above and narrow to the lobe.
    p = np.stack([r * np.sin(a), r * np.cos(a)], -1)
    high = np.broadcast_to(smoothstep(0, 0.05, 1 - r), p.shape[:2]).copy()
    raised = 0.0068 * np.exp(-((_near(p, RIM) / 0.17) ** 2)) + 0.0048 * np.exp(-((_near(p, FOLD) / 0.13) ** 2)) + 0.0030 * np.exp(-((_near(p, FORK) / 0.12) ** 2))
    flap = np.exp(-(((p[..., 0] + 0.60) / 0.15) ** 2) - ((p[..., 1] + 0.16) / 0.17) ** 2)
    lobe = np.exp(-((p[..., 0] - 0.02) ** 2 + (p[..., 1] + 0.84) ** 2) / 0.07)
    bowl = np.exp(-(((p[..., 0] + 0.18) / 0.26) ** 2) - ((p[..., 1] + 0.16) / 0.24) ** 2)
    out = 0.0040 + high * (raised + 0.0052 * flap + 0.0040 * lobe - 0.0050 * bowl)
    out[0] = -0.0060
    # The lines an ear is drawn with: deep under the rim and round the bowl.
    line = np.exp(-((_near(p, [(x * 0.76, y * 0.80) for x, y in RIM[1:]]) / 0.075) ** 2)) * 0.9 + np.exp(-((_near(p, BOWL) / 0.075) ** 2)) + 0.55 * bowl
    shade = 0.52 - 0.34 * np.clip(line, 0, 1) * smoothstep(0.02, 0.10, 1 - r)
    x, up = p[..., 0] * (0.0158 + 0.0036 * p[..., 1]) + 0.0020 * p[..., 1], p[..., 1] * 0.0262
    lean = np.stack([x * 0.97 + up * 0.24, up * 0.97 - x * 0.24], -1)
    off = 0.0790 * beside + out * (0.80 + 0.20 * p[..., 1]) + lean[..., 0] * 0.40
    m.add("skin", np.stack([off * s, 0.0230 + moved[1] + lean[..., 0], 1.5430 - moved[0] + lean[..., 1]], -1), (0, 0), "head", ink=0.5, shade=shade, flip=s < 0)


# --- The lashes. ---

#: What the game reads to close them (in the UV): how far the lid goes down here, and how high a lash stands over its root; each from 0 to 1 over so many metres.
DOWN, STANDS = 0.02, 0.03


def add_lashes(m, face, skull_points, build):
    """Off the lids, before the face: along the upper one a dark edge, and out of it lashes that curve up and away to the outside; a few below."""
    front = skull_points[skull_points[..., 1] < -0.02]

    def on_face(x, z):
        """The face's surface there."""
        far = (front[:, 0] - x) ** 2 + (front[:, 2] - z) ** 2
        near = np.argsort(far)[:6]
        w = 1 / (far[near] + 1e-8)
        return float((front[near, 1] * w).sum() / w.sum())

    upper, lower = eye_lines(face)
    shut = closed_line(face)
    cell = (EYE_CELL[0] * face.size, EYE_CELL[1] * face.size)
    height = lambda y: EYE[1] - (y - 0.5) * cell[1]  # noqa: E731

    def add(s, line, width, rise, stands, colour, flip):
        """A strip: `line` along it, each point with the lid's fall there; its two edges `width` apart."""
        fall = np.interp(line[:, 0], shut[:, 0], height(shut[:, 1]))
        high = lambda z: build.sized(np.stack([0 * z, 0 * z, z], -1))[:, 2]  # noqa: E731
        down = np.clip((high(height(line[:, 1])) - high(fall)) / DOWN, 0, 1) if rise else np.zeros(len(line))
        root = np.array([[s * (face.apart + (x - 0.5) * cell[0]), 0, height(y)] for x, y in line])
        root[:, 1] = [on_face(p[0], p[2]) for p in root]
        points = root[:, None] + width * (s, 1, 1)
        uv = np.stack([np.broadcast_to(down[:, None], stands.shape), 0.5 + stands * build.head / STANDS], -1)
        m.add("lash", points, uv, "head", ink=0.0, shade=0.5, lining=colour, flip=flip)

    for s in (1, -1):
        # The edge: a band standing forward off the lid, thin at the nose, full over the iris and at the outer corner.
        t = np.linspace(0, 1, len(upper))
        keep = slice(2, None, 5)
        at, line = t[keep], upper[keep]
        full = (0.0007 + 0.0017 * smoothstep(0.02, 0.42, at) + 0.0007 * smoothstep(0.6, 0.95, at)) * face.lush
        out = 0.0010 + 0.0026 * smoothstep(0.0, 0.35, at)
        z = np.stack([-0.0006 * np.ones_like(at), full * 0.35, full * 1.1, full * 1.35], 1)
        y = np.stack([-0.0006 * np.ones_like(at), -out, -out * 0.75, 0.0 * at], 1)
        add(s, line, np.stack([np.zeros_like(z), y, z], -1), True, z, np.broadcast_to(np.array([0.0, 0.15, 0.35, 0.1]), z.shape), s < 0)
        # Lashes: (where on the lid, to the outside, up, forward, how wide at the root), in mm.
        for where, dx, dz, dy, wide in LUSH if face.lush > 1 else (
            (0.22, 0.3, 2.0, 2.0, 3.2), (0.34, 1.3, 3.3, 2.8, 3.8), (0.45, 2.0, 2.9, 3.0, 3.8), (0.55, 3.2, 4.2, 3.6, 4.2), (0.65, 4.0, 3.3, 3.4, 4.2),
            (0.75, 5.4, 4.1, 3.6, 4.4), (0.84, 6.0, 2.9, 3.2, 4.2), (0.92, 7.4, 2.7, 2.8, 4.2), (0.985, 7.0, 0.7, 2.2, 3.6),
        ):
            i = int(round(where * (len(upper) - 1)))
            _lash(add, s, upper[i], np.array([dx, -dy, dz]) / 1000, wide / 1000, 0.0010, True)
        for where, dx, dz, dy, wide in ((0.05, 5.2, 0.2, 1.2, 2.0), (0.11, 5.0, -1.4, 1.2, 2.0), (0.19, 3.6, -2.4, 1.2, 1.8), (0.44, 1.0, -1.7, 0.9, 1.1), (0.53, 0.4, -2.0, 0.9, 1.2), (0.62, -0.6, -1.6, 0.8, 1.0)) if face.lush > 1 else ((0.10, 2.3, -1.0, 1.2, 1.5), (0.20, 1.6, -1.5, 1.3, 1.3), (0.31, 0.9, -1.2, 1.2, 1.1)):
            i = int(round(where * (len(lower) - 1)))
            _lash(add, s, lower[i], np.array([dx, -dy, dz]) / 1000, wide / 1000, 0.0002, False)


#: Full lashes, overlapping like feathers: each as (where on the lid, to the outside, up, forward, how wide at the root), in mm. Short and upright over the iris, long and swept back at the outer corner.
LUSH = (
    (0.26, 0.2, 1.6, 1.8, 3.2), (0.35, 1.0, 3.0, 2.4, 3.6), (0.43, 1.5, 2.6, 2.6, 4.0), (0.50, 1.9, 4.4, 3.0, 4.2), (0.57, 2.9, 3.4, 3.0, 4.4), (0.64, 4.0, 4.5, 3.2, 4.4), (0.71, 5.0, 3.4, 3.0, 4.4),
    (0.78, 5.6, 3.9, 2.8, 4.2), (0.84, 5.9, 3.1, 2.6, 4.0), (0.89, 6.8, 3.1, 2.4, 3.8), (0.94, 6.7, 2.1, 2.0, 3.4), (0.98, 6.4, 1.3, 1.6, 3.0),
)


def _lash(add, s, root, tip, wide, off, upper):
    """One: a leaf with a ridge, bent up from its root to its tip."""
    n = 6
    t = np.linspace(0, 1, n)
    # Forward and out first, then up.
    path = np.stack([tip[0] * t**1.25, -off + tip[1] * np.sin(t * 1.35) / np.sin(1.35), tip[2] * t**1.5], 1)
    across = np.array([1.0, 0, -0.35 * np.sign(tip[2])])
    w = wide * 0.5 * (1 - t**1.5)
    width = np.stack([path - across * w[:, None], path + np.stack([0 * t, -0.35 * w, 0.25 * w], 1), path + across * w[:, None]], 1)
    colour = np.stack([0.05 + 0.15 * t, 0.45 + 0.55 * np.sin(t * np.pi * 0.8), 0.10 + 0.25 * t], 1)
    line = np.repeat(root[None], n, 0)
    add(s, line, width, upper, width[..., 2] if upper else np.zeros((n, 3)), colour, s < 0)


# --- What the game paints on the face. ---

CELL = 512
#: In the order of the sheet, four to a row. The game's material (features/world/cast/material.ts) knows them by place.
CELLS = ("white", "iris", "lids", "closed", "brow", "calm", "smile", "open", "pupil", "glow", "shine", "glints")


def paint_features(face):
    """The sheet: each piece in its own cell, drawn for the character's left eye as seen (outer corner to the right)."""
    sheet = Canvas(CELL * 4, CELL * 3)
    for k, name in enumerate(CELLS):
        x, y = k % 4 * CELL, k // 4 * CELL
        sheet.window(x, y, CELL, CELL, CELL)
        # What isn't covered has the line's colour too, so no pale edge shows when it's drawn small.
        ground = {"white": "#f4f0f6", "brow": face.brow, "iris": face.iris[0], "pupil": face.iris[0], "glow": face.iris[2], "shine": "#ffffff", "glints": "#ffffff"}.get(name, face.lash if k < 4 else face.lip)
        sheet.pixels[y : y + CELL, x : x + CELL] = Ink.of(ground).channels()
        globals()[f"_{name}"](sheet, face)
    return sheet.rgba()


# The eye's opening, in its cell (0..1, y down): wide, its highest over the iris, the lower lid nearly flat.
UPPER = [(0.095, 0.604), (0.150, 0.500), (0.250, 0.404), (0.390, 0.346), (0.545, 0.336), (0.700, 0.370), (0.825, 0.450), (0.915, 0.550)]
LOWER = [(0.915, 0.550), (0.872, 0.640), (0.780, 0.704), (0.640, 0.738), (0.470, 0.738), (0.310, 0.710), (0.185, 0.664), (0.095, 0.604)]


def lens(*points):
    """Places on an eye drawn as anime draws it, measured from the middle of its iris: outwards and down, the distance from the eye to the chin being 575."""
    return tuple((0.496 + u / 439, 0.540 + v / 421) for u, v in points)


#: Another: a lens, far wider than high. Pointed at the nose, where the upper lid comes down in a straight slant; cut off outside, and lowest there.
LENS_UPPER = lens((-113, 22), (-97, -1), (-75, -20), (-47, -35), (-22, -47), (3, -54), (33, -57), (66, -53), (93, -42), (118, -29), (141, -14))
LENS_LOWER = lens((141, -14), (138, 6), (131, 25), (121, 43), (109, 57), (86, 66), (53, 65), (28, 59), (-7, 53), (-42, 49), (-72, 45), (-97, 38), (-113, 22))
#: The dark shape of its lashes over it, from the nose out to a point far past the eye and back under the corner.
LENS_LASHES = lens((-138, 26), (-112, -22), (-72, -58), (-32, -81), (10, -91), (60, -88), (108, -72), (146, -52), (172, -40), (192, -35), (172, -18), (154, -3), (147, 14), (139, 32), (127, 46), (117, 50), (124, 34), (131, 14), (135, -8), (118, -29), (93, -42), (66, -53), (33, -57), (3, -54), (-22, -47), (-47, -35), (-75, -20), (-97, -1))
LENS_SHUT = lens((-116, 28), (-76, 46), (-30, 56), (24, 63), (76, 66), (120, 54), (168, 24))
def eye_lines(face):
    """The upper and the lower lid of this face."""

    def set_so(points):
        p = np.array(points)
        p[:, 1] = face.low - (face.low - p[:, 1]) * np.where(p[:, 1] < face.low, face.open, 1.0)
        p[:, 1] -= (p[:, 0] - 0.42) * face.tilt
        return bend(p, 96)

    return set_so(face.upper or UPPER), set_so(face.lower or LOWER)


def closed_line(face):
    """Where the lids meet."""
    keys = LENS_SHUT if face.upper else [(0.090, 0.610), (0.230, 0.690), (0.430, 0.732), (0.640, 0.716), (0.800, 0.654), (0.920, 0.560)]
    lid = bend(keys, 60)
    lid[:, 1] -= (lid[:, 0] - 0.42) * face.tilt
    return lid


def inside(opening, x, y):
    within = np.zeros(x.shape, bool)
    for a, b in zip(opening, np.roll(opening, -1, 0)):
        if a[1] != b[1]:
            within ^= ((a[1] > y) != (b[1] > y)) & (x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0])
    return within.astype(float)


def _white(c, face):
    upper, lower = eye_lines(face)
    opening = np.vstack([upper, lower[1:-1]])
    c.fill(opening, Ink.of("#f6f1f4"))
    within = lambda x, y: inside(opening, x, y)  # noqa: E731
    # The lashes' shadow: brushed, with a ragged edge; a softer one under it; warm in the corners.
    c.fill(np.vstack([upper + (0, -0.02), upper[::-1] + (0, 0.150)]), Ink.of("#b9aacb"), 0.50, soft=0.040, within=within)
    ragged = upper[::-1] + np.stack([0 * upper[:, 0], 0.066 + 0.014 * np.sin(np.arange(len(upper)) * 1.3) * np.sin(np.arange(len(upper)) * 0.37)], 1)
    c.fill(np.vstack([upper + (0, -0.02), ragged]), Ink.of("#85779f"), 0.66, soft=0.012, within=within)
    if face.lush > 1:
        # Between the lashes light falls through: their shadow ends in teeth, long ones at the sides.
        for at, dx, long in ((0.10, 0.016, 0.120), (0.17, 0.020, 0.080), (0.25, 0.018, 0.050), (0.74, -0.022, 0.060), (0.82, -0.026, 0.110), (0.89, -0.024, 0.160)):
            p = upper[int(at * (len(upper) - 1))] + (0, 0.055)
            c.fill([p + (-0.020, -0.02), p + (0.020, -0.02), p + (dx, long)], Ink.of("#85779f"), 0.55, soft=0.004, within=within)
    for at, dx, long in ((0.13, 0.012, 0.070), (0.19, 0.014, 0.048), (0.80, -0.014, 0.060), (0.87, -0.012, 0.082), (0.93, -0.010, 0.050)):
        p = upper[int(at * (len(upper) - 1))] + (0, 0.050)
        c.fill([p + (-0.014, 0), p + (0.014, 0), p + (dx, long)], Ink.of("#85779f"), 0.30, soft=0.010, within=within)
    for x, r in ((0.105, 0.085), (0.905, 0.10)):
        c.dot(x, 0.58, r, Ink.of("#dfa3a8"), r * 1.2, opacity=0.75 if face.lush <= 1 else 0.30, soft=0.05, within=within)


def _iris(c, face):
    """As large as its cell, brushed: a dark ring, the deep colour, fibres from the edge in and from the pupil out, small lights. What lies over it are layers of their own (_pupil, _glow, _shine, _glints)."""
    above, middle, below = (Ink.of(v) for v in face.iris)
    x, y, rx, ry = 0.5, 0.5, 0.430, 0.488
    disc = lambda k: lambda px, py: ((px - x) / rx) ** 2 + ((py - y) / ry) ** 2 < k**2  # noqa: E731
    mixed = lambda a, b, t: Ink(tuple(v * (1 - t) + w * t for v, w in zip(a.rgb, b.rgb)))  # noqa: E731
    dark, white = Ink(tuple(v * 0.30 for v in above.rgb)), Ink.of("#ffffff")
    at = lambda a, r: (x + np.cos(a) * rx * r, y + np.sin(a) * ry * r)  # noqa: E731
    rng = np.random.default_rng(7)
    # The ring, soft to the white and sharp to the inside.
    c.dot(x, y, rx, dark, ry, opacity=0.55, soft=0.020)
    c.dot(x, y, rx * 0.955, dark, ry * 0.960)
    c.dot(x, y, rx * 0.875, mixed(above, middle, 0.25), ry * 0.885)
    # Lighter the lower it is.
    c.dot(x, y + 0.085, rx * 0.82, middle, ry * 0.75, soft=0.050, within=disc(0.875))
    c.dot(x, y + 0.190, rx * 0.70, mixed(middle, below, 0.60), ry * 0.52, soft=0.060, within=disc(0.875))
    # Fibres: dark ones in from the ring, light ones out from the pupil, brightest at the bottom.
    for k in range(64):
        a = np.pi * 2 * (k + rng.uniform(-0.4, 0.4)) / 64
        r0, r1 = rng.uniform(0.84, 0.88), rng.uniform(0.56, 0.76)
        c.stroke([at(a, r0), at(a + rng.uniform(-0.04, 0.04), (r0 + r1) / 2), at(a, r1)], (0.013, 0.009, 0.002), mixed(above, dark, rng.uniform(0, 0.5)), rng.uniform(0.35, 0.75))
    for k in range(90):
        a = np.pi * 2 * (k + rng.uniform(-0.5, 0.5)) / 90
        low = 0.5 + 0.5 * np.sin(a)
        r0, r1 = rng.uniform(0.40, 0.50), rng.uniform(0.56, 0.66 + 0.20 * low)
        ink = mixed(below, white, rng.uniform(0, 0.55) * low) if k % 4 else mixed(middle, above, 0.4)
        c.stroke([at(a, r0), at(a + rng.uniform(-0.05, 0.05), (r0 + r1) / 2), at(a, r1)], (0.004, 0.012, 0.002), ink, 0.30 + 0.60 * low * rng.uniform(0.6, 1))
    # Small lights.
    for _ in range(26):
        a, r = rng.uniform(-0.25, np.pi + 0.25), rng.uniform(0.52, 0.84)
        c.dot(*at(a, r), rng.uniform(0.004, 0.010), Ink.of(face.fleck) if rng.uniform() < 0.6 else mixed(below, white, 0.7), opacity=rng.uniform(0.6, 1))
    if face.dusk:
        if face.lush > 1:
            # Deep above and clear below, with the fibres seen through it: in two washes, and its edge brushed.
            c.fill([(0.02, 0.0), (0.98, 0.0), (0.98, 0.50), (0.5, 0.56), (0.02, 0.50)], above, face.dusk * 0.62, soft=0.16, within=disc(0.90))
            c.fill([(0.02, 0.0), (0.98, 0.0), (0.98, 0.34), (0.5, 0.30), (0.02, 0.34)], above, face.dusk * 0.80, soft=0.09, within=disc(0.90))
            for k in range(46):
                a = np.pi * (1.02 + 0.96 * (k + rng.uniform(-0.4, 0.4)) / 45)
                r0, r1 = rng.uniform(0.80, 0.87), rng.uniform(0.40, 0.66)
                c.stroke([at(a, r0), at(a + rng.uniform(-0.05, 0.05), (r0 + r1) / 2), at(a, r1)], (0.006, 0.011, 0.002), mixed(middle, below, rng.uniform(0, 0.5)) if k % 3 else dark, rng.uniform(0.18, 0.42))
        else:
            c.fill([(0.02, 0.0), (0.98, 0.0), (0.98, 0.54), (0.5, 0.58), (0.02, 0.54)], above, face.dusk, soft=0.085, within=disc(0.90))


def _parts(face):
    """What the layers over the iris share: their colours, and the iris's place and size in its cell. Each moves by itself in the game."""
    above, middle, below = (Ink.of(v) for v in face.iris)
    mixed = lambda a, b, t: Ink(tuple(v * (1 - t) + w * t for v, w in zip(a.rgb, b.rgb)))  # noqa: E731
    return above, middle, below, mixed, (0.5, 0.5, 0.430, 0.488)


def _pupil(c, face):
    """Behind the rest: round or standing, its edge uneven, with a lit rim."""
    above, middle, below, mixed, (x, y, rx, ry) = _parts(face)
    size, tall = face.pupil, 1.0 + 1.15 * (face.lush > 1)
    c.dot(x, y, rx * 0.47 * size, mixed(above, middle, 0.35), ry * 0.47 * size * tall, opacity=0.75, soft=0.022)
    if face.lush > 1:
        c.dot(x, y, rx * 0.405 * size, mixed(middle, below, 0.55), ry * 0.405 * size * tall, opacity=0.90, soft=0.012)
    else:
        c.dot(x, y, rx * 0.455 * size, mixed(middle, below, 0.55), ry * 0.455 * size, opacity=0.70, soft=0.014)
    a = np.linspace(0, np.pi * 2, 72, endpoint=False)
    uneven = 0.345 * size + 0.012 * np.sin(a * 17) * np.sin(a * 5 + 1)
    c.fill(np.stack([x + np.cos(a) * rx * uneven, y + np.sin(a) * ry * uneven * tall], 1), Ink(tuple(v * (0.20 + 0.25 * face.dusk) for v in above.rgb)))
    c.dot(x, y + 0.100 * size * tall, rx * 0.18 * size, above, ry * 0.13 * size, opacity=0.9, soft=0.026)


def _glow(c, face):
    """Light that gathers at the bottom of the iris, brushed."""
    above, middle, below, mixed, (x, y, rx, ry) = _parts(face)
    at = lambda a, r: (x + np.cos(a) * rx * r, y + np.sin(a) * ry * r)  # noqa: E731
    rng, white = np.random.default_rng(9), Ink.of("#ffffff")
    n = 24 if face.lush <= 1 else 34
    for k in range(n):
        side = (k - (n - 1) / 2) / ((n - 1) / 2)
        a = np.pi * (0.5 + 0.38 * side)
        r0, r1 = rng.uniform(0.58, 0.72), rng.uniform(0.80, 0.865)
        c.stroke([at(a, r0), at(a, (r0 + r1) / 2), at(a, r1)], (0.003, rng.uniform(0.014, 0.024), 0.006), mixed(below, white, rng.uniform(0.15, 0.85)), 0.9 - 0.5 * abs(side))
    c.dot(x, y + ry * 0.66, rx * 0.42, mixed(below, white, 0.35), ry * 0.15, opacity=0.40, soft=0.05)


def _shine(c, face):
    """The sky in the eye: the large light."""
    _, _, _, _, (x, y, rx, ry) = _parts(face)
    white = Ink.of("#ffffff")
    if face.lush > 1:
        c.dot(x - 0.150, y - 0.120, 0.092, white, 0.118, opacity=0.28, soft=0.030)
        c.fill(bend([(x - 0.225, y - 0.130), (x - 0.170, y - 0.225), (x - 0.085, y - 0.190), (x - 0.085, y - 0.090), (x - 0.150, y - 0.030), (x - 0.210, y - 0.060)], 50, closed=True), white)
    else:
        c.dot(x - 0.155, y - 0.135, 0.070, white, 0.088)


def _glints(c, face):
    """The small lights: by the large one, across, and on the rim."""
    _, _, _, _, (x, y, rx, ry) = _parts(face)
    white = Ink.of("#ffffff")
    c.dot(x - 0.052, y - 0.030, 0.022, white, 0.027, opacity=0.92)
    c.dot(x + 0.190, y + 0.185, 0.038 * (1.25 if face.lush > 1 else 1), white, 0.045 * (1.25 if face.lush > 1 else 1), opacity=0.95)
    if face.lush > 1:
        c.dot(x + 0.120, y + 0.275, 0.018, white, 0.020, opacity=0.90)
        c.dot(x + 0.265, y + 0.070, 0.015, white, 0.022, opacity=0.75)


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
    if face.upper:
        # One dark shape, heavier than the eye is high outside it; rose where it ends, and warm streaks in it as in a feather.
        c.fill(bend(lens((60, -96), (126, -76), (174, -54), (200, -34), (172, 14), (144, 56), (114, 66), (120, 36), (136, -10)), 60, closed=True), rose, 0.42, soft=0.022)
        c.fill(bend(LENS_LASHES, 220, closed=True), lash)
        streak = Ink(tuple(0.62 * v + 0.38 * w for v, w in zip(lash.rgb, (0.78, 0.42, 0.30))))
        for u0, v0, u1, v1, u2, v2 in ((-84, -26, -56, -52, -24, -70), (-50, -42, -14, -66, 26, -80), (-18, -53, 24, -72, 66, -80), (18, -60, 62, -72, 100, -68), (56, -60, 98, -60, 136, -50), (90, -46, 126, -44, 160, -36), (116, -30, 144, -30, 174, -32)):
            c.stroke(bend(lens((u0, v0), (u1, v1), (u2, v2)), 24), np.sin(np.linspace(0.1, np.pi, 24)) * 0.016 + 0.001, streak, 0.75)
    else:
        thick = 0.012 + 0.048 * smoothstep(0.02, 0.42, t) + 0.018 * smoothstep(0.55, 0.95, t)
        c.stroke(upper - np.stack([0 * t, thick * 0.40], 1), thick, lash)
    # (The lashes themselves are modelled.)
    # Warm where the light comes through, at both ends and under it.
    for a, b in ((0.02, 0.24), (0.78, 0.97)):
        part = upper[(t > a) & (t < b)]
        c.stroke(part + (0, 0.006), np.sin(np.linspace(0, np.pi, len(part))) * 0.016 + 0.002, warm, 0.9)
    # The fold over it, fine.
    high = bend(lens((-120, -44), (-74, -84), (-20, -108), (34, -114), (92, -102), (150, -76), (196, -50)), 60) + (0, 0.088) if face.upper else upper[(t > 0.16) & (t < 0.90)]
    c.stroke(high - (0, 0.088), np.sin(np.linspace(0.05, np.pi, len(high))) * 0.010 + 0.002, Ink.of("#9c4f50"), 0.90)
    # The lower lid: a soft line, darker to the outside, with two small lashes.
    s = np.linspace(0, 1, len(lower))
    outer = lower[(s > 0.04) & (s < 0.46)]
    c.stroke(outer, np.linspace(0.018, 0.003, len(outer)), warm, 0.95)
    inner = lower[(s > 0.42) & (s < 0.92)]
    c.stroke(inner, 0.0045, Ink.of("#cf9291"), 0.8)


def _closed(c, face):
    lash = Ink.of(face.lash)
    lid = closed_line(face)
    t = np.linspace(0, 1, len(lid))
    heavy = 1.35 if face.upper else 1.0
    c.stroke(lid, (0.010 + 0.028 * np.sin(np.clip(t * 1.02, 0, 1) * np.pi) ** 0.8 + 0.010 * t) * heavy, lash)
    high = lid[(t > 0.15) & (t < 0.85)]
    c.stroke(high - (0, 0.105), np.sin(np.linspace(0.05, np.pi, len(high))) * 0.007 + 0.001, Ink.of("#b3706f"), 0.7)


def _brow(c, face):
    """As wide as its cell, from the nose out: fine, thicker at its start."""
    top = bend([(0.02, 0.568), (0.24, 0.474), (0.50, 0.418), (0.74, 0.424), (0.98, 0.530)], 50)
    low = bend([(0.98, 0.530), (0.74, 0.468), (0.50, 0.480), (0.24, 0.530), (0.02, 0.572)], 50)
    c.fill(np.vstack([top, low]), Ink.of(face.brow), soft=0.006)


def _mouth_line(c, line, ink):
    t = np.linspace(-1, 1, len(line))
    c.stroke(line, 0.024 * (1 - 0.6 * np.abs(t) ** 3) + 0.008 * bump(t, 0, 0.28), ink)


def _calm(c, face):
    lip = Ink.of(face.lip)
    _mouth_line(c, bend([(0.30, 0.488), (0.40, 0.512), (0.50, 0.504), (0.60, 0.512), (0.70, 0.488)], 40), Ink(tuple(v * k for v, k in zip(lip.rgb, (0.62, 0.42, 0.40)))))
    c.fill(bend([(0.40, 0.552), (0.50, 0.546), (0.60, 0.552), (0.50, 0.596)], closed=True), lip, 0.34, soft=0.022)


def _smile(c, face):
    lip = Ink.of(face.lip)
    _mouth_line(c, bend([(0.235, 0.448), (0.31, 0.492), (0.40, 0.526), (0.50, 0.530), (0.60, 0.526), (0.69, 0.492), (0.765, 0.448)], 50), Ink(tuple(v * k for v, k in zip(lip.rgb, (0.62, 0.42, 0.40)))))
    c.fill(bend([(0.40, 0.574), (0.50, 0.568), (0.60, 0.574), (0.50, 0.612)], closed=True), lip, 0.30, soft=0.022)


def _open(c, face):
    mouth = np.vstack([bend([(0.285, 0.452), (0.40, 0.470), (0.50, 0.462), (0.60, 0.470), (0.715, 0.452)], 40), bend([(0.715, 0.452), (0.675, 0.575), (0.50, 0.665), (0.325, 0.575), (0.285, 0.452)], 40)[1:-1]])
    c.fill(mouth, Ink.of("#8a3442"))
    within = lambda x, y: inside(mouth, x, y)  # noqa: E731
    c.fill(bend([(0.34, 0.640), (0.42, 0.570), (0.58, 0.570), (0.66, 0.640), (0.50, 0.720)], closed=True), Ink.of("#ea9793"), within=within, soft=0.008)
    c.fill([(0.30, 0.44), (0.70, 0.44), (0.672, 0.496), (0.50, 0.508), (0.328, 0.496)], Ink.of("#fffdfb"), within=within)
    c.stroke(mouth, 0.010, Ink(tuple(v * 0.72 for v in Ink.of(face.lip).rgb)), closed=True)
