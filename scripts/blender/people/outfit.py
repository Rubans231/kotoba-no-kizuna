"""What the hero wears, piece by piece, and their hands.

A fitted high-necked top, a short white jacket with full sleeves, a coat's
tails from a belt, slim trousers, tall boots, fingerless gloves, headphones
round the neck and a case of word cards on the thigh. The shapes are here;
what is painted on them is in cloth.py, by the same names.
"""

import math

import numpy as np

from . import rig
from .rig import ARM, KNUCKLES, SHOULDER, WRIST, mirrored
from .shapes import around, bump, curve, push, rings, smoothstep, through, tube


def spread(points, angles):
    """A grid's own UV: round it by angle, down it by how far it is."""
    down = np.linalg.norm(np.diff(points, axis=0), axis=2).mean(1)
    v = np.concatenate([[0], np.cumsum(down)])
    v = v / v[-1]
    return np.broadcast_to(np.asarray(angles) / math.tau, points.shape[:2]), np.broadcast_to(v[:, None], points.shape[:2])


def turned_in(points, by=0.012, up=0.02):
    """A hem with thickness: the cloth's last row folded inside."""
    last, middle = points[-1], points[-1, :-1].mean(0)
    inward = middle - last
    inward = inward / np.linalg.norm(inward, axis=1, keepdims=True)
    lift = points[-2] - last
    lift = lift / np.linalg.norm(lift, axis=1, keepdims=True)
    return np.concatenate([points, [last + inward * by * 0.5 - lift * 0.001, last + inward * by + lift * up]])


def folds(v, a, *creases):
    """How far cloth stands out: soft creases across it. Each: (where down it, how wide, how high, which side they're deepest, slant)."""
    out = np.zeros(np.broadcast(v, a).shape)
    for at, width, high, side, slant in creases:
        out = out + high * bump(v, at + slant * np.sin(a - side), width) * (0.55 + 0.45 * np.cos(a - side))
    return out


def add_outfit(m):
    top(m)
    jacket(m)
    trousers(m)
    belts(m)
    coat(m)
    headphones(m)
    for side, s in rig.SIDES:
        sleeve(m, side, s)
        hand(m, side, s)
        leg(m, side, s)
        boot(m, side, s)
    cards(m)


def block(m, material_uv, at, size, bones, turn=0.0, round_by=0.42, tilt=0.0, **how):
    """A soft-edged box: `size` across, deep, high; turned about z."""
    w, d, h = (v / 2 for v in size)
    e = min(w, d, h) * 0.35
    rows = [(0, 0, h, w - e * 1.6, d - e * 1.6, d - e * 1.6), (0, 0, h - e * 0.3, w - e * 0.4, d - e * 0.4, d - e * 0.4), (0, 0, h - e, w, d, d), (0, 0, -h + e, w, d, d), (0, 0, -h + e * 0.3, w - e * 0.4, d - e * 0.4, d - e * 0.4), (0, 0, -h, w - e * 1.6, d - e * 1.6, d - e * 1.6)]
    a = around(24)
    p = rings(rows, a, power=round_by)
    ct, st = math.cos(tilt), math.sin(tilt)
    p = np.stack([p[..., 0], p[..., 1] * ct - p[..., 2] * st, p[..., 1] * st + p[..., 2] * ct], -1)
    c, s = math.cos(turn), math.sin(turn)
    p = np.stack([p[..., 0] * c - p[..., 1] * s, p[..., 0] * s + p[..., 1] * c, p[..., 2]], -1) + np.asarray(at, float)
    uv = material_uv if not isinstance(material_uv, str) else (material_uv, *spread(p, a))
    m.add("cloth", p, uv, bones(p) if callable(bones) else bones, caps=(True, True), **how)


# --- The body, from the top. ---

TOP = [
    #  z,     y,     half width, front, back
    (1.4550, 0.0200, 0.0425, 0.0435, 0.0430), (1.4330, 0.0190, 0.0455, 0.0460, 0.0460), (1.4140, 0.0170, 0.0560, 0.0500, 0.0540), (1.3980, 0.0150, 0.0900, 0.0570, 0.0660),
    (1.3720, 0.0120, 0.1220, 0.0760, 0.0820), (1.3250, 0.0080, 0.1330, 0.0950, 0.0900), (1.2600, 0.0060, 0.1380, 0.1020, 0.0880), (1.1800, 0.0080, 0.1235, 0.0930, 0.0830),
    (1.1000, 0.0100, 0.1080, 0.0850, 0.0800), (1.0450, 0.0100, 0.1060, 0.0830, 0.0820), (0.9900, 0.0080, 0.1200, 0.0880, 0.0940), (0.9400, 0.0060, 0.1350, 0.0930, 0.1050),
]


def down(keys, n):
    """Rows of a standing piece, from (z, y, half width, front, back), top first."""
    k = np.asarray(keys, float)
    z = np.linspace(k[0, 0], k[-1, 0], n)
    got = through([(-r[0], *r[1:]) for r in keys], at=-z)
    return np.column_stack([np.zeros(n), got[:, 0], z, got[:, 1:]])


def top(m):
    a = around(40)
    p = rings(down(TOP, 30), a, power=0.94)
    x, z = p[..., 0], p[..., 2]
    chest = 0.006 * bump(np.abs(x), 0.058, 0.042) * bump(z, 1.290, 0.055) * (np.cos(a) > 0)
    p[..., 1] -= chest
    shade = 0.5 - 0.18 * smoothstep(0.06, 0.11, np.abs(x)) * smoothstep(1.06, 1.12, z)
    m.add("cloth", p, ("top", *spread(p, a)), rig.torso(p), shade=shade, ink=0.8)


JACKET = [
    (1.4360, 0.0170, 0.0640, 0.0560, 0.0600), (1.4250, 0.0160, 0.0880, 0.0640, 0.0740), (1.4120, 0.0140, 0.1180, 0.0780, 0.0880), (1.3930, 0.0120, 0.1430, 0.0900, 0.0980),
    (1.3550, 0.0080, 0.1570, 0.1040, 0.1060), (1.2900, 0.0060, 0.1590, 0.1150, 0.1090), (1.2150, 0.0060, 0.1580, 0.1170, 0.1110), (1.1550, 0.0060, 0.1580, 0.1170, 0.1150), (1.1180, 0.0060, 0.1530, 0.1130, 0.1120), (1.1020, 0.0060, 0.1430, 0.1060, 0.1040),
]


def jacket(m):
    """Short, open, full; gathered into a band at the waist."""
    rows = down(JACKET, 26)
    z = rows[:, 2:3]
    gap = through([(-1.44, 0.74), (-1.38, 0.52), (-1.25, 0.44), (-1.05, 0.50)], at=-z[:, 0])
    a = gap + np.linspace(0, 1, 45) * (math.tau - 2 * gap)
    v = np.linspace(0, 1, len(rows))[:, None]
    p = rings(rows, a, power=0.90)
    p = push(p, folds(v, a, (0.86, 0.055, 0.0075, 1.9, 0.05), (0.88, 0.050, 0.0075, 4.4, -0.05), (0.66, 0.050, 0.0055, 2.2, 0.10), (0.68, 0.050, 0.0055, 4.1, -0.10), (0.93, 0.030, 0.0050, 3.14, 0.02), (0.40, 0.05, 0.0035, 1.5, 0.16), (0.40, 0.05, 0.0035, 4.78, -0.16)))
    p = _edged(p)
    _, down_it = spread(p, around(p.shape[1] - 1))
    m.add("cloth", p, ("jacket", _edge_to_edge(p), down_it), rig.torso(p), shade=0.5 - 0.10 * bump(p[..., 2], 1.108, 0.018))
    # The band.
    rows = down([(1.1080, 0.0060, 0.1420, 0.1050, 0.1030), (1.0900, 0.0060, 0.1460, 0.1080, 0.1060), (1.0650, 0.0060, 0.1440, 0.1070, 0.1050)], 6)
    gap = 0.50
    a = gap + np.linspace(0, 1, 45) * (math.tau - 2 * gap)
    p = rings(rows, a, power=0.90)
    _, down_it = spread(p, a)
    p = np.concatenate([p, [p[-1] * (0.94, 0.94, 1), p[-1] * (0.93, 0.93, 1) + (0, 0, 0.02)]])
    down_it = np.concatenate([down_it, down_it[-1:], down_it[-1:]])
    m.add("cloth", p, ("band", _edge_to_edge(p), down_it), rig.torso(p))
    # The collar: standing, and falling open.
    gap = np.linspace(0.50, 0.66, 8)[::-1, None]
    a = gap + np.linspace(0, 1, 37) * (math.tau - 2 * gap)
    rows = down([(1.4740, 0.0250, 0.0860, 0.0800, 0.0720), (1.4560, 0.0210, 0.0800, 0.0720, 0.0670), (1.4280, 0.0170, 0.0680, 0.0590, 0.0620)], 8)
    p = rings(rows, a)
    p[..., 2] += 0.012 * np.cos(a) ** 2 * (np.cos(a) < 0) * np.linspace(1, 0, 8)[:, None] - 0.016 * np.clip(np.cos(a), 0, 1) * np.linspace(1, 0, 8)[:, None]
    inside = [p[0] * (0.90, 0.90, 1) + (0, 0.002, -0.030), p[0] * (0.955, 0.955, 1) + (0, 0.001, 0.0005)]
    p = np.concatenate([inside, p])
    _, down_it = spread(p[2:], a)
    down_it = np.concatenate([down_it[:1], down_it[:1], down_it])
    m.add("cloth", p, ("collar", _edge_to_edge(p), down_it), {"chest": 0.65, "neck": 0.35}, ink=0.8)


def _edge_to_edge(p):
    return np.broadcast_to(np.linspace(0, 1, p.shape[1]), p.shape[:2])


def _edged(p, by=0.94):
    """The open edges of a garment, turned in."""
    return np.concatenate([p[:, :1] * (by, by, 1) + (0, 0.004, 0), p, p[:, -1:] * (by, by, 1) + (0, 0.004, 0)], axis=1)


def sleeve(m, side, s):
    a = around(32)
    t = np.linspace(0, 1, 40)
    along = -0.050 + t * 0.505
    r = through([(-0.050, 0.0300, 0.0380), (-0.020, 0.0500, 0.0560), (0.020, 0.0570, 0.0620), (0.060, 0.0590, 0.0640), (0.120, 0.0600, 0.0635), (0.215, 0.0600, 0.0610), (0.275, 0.0625, 0.0635), (0.350, 0.0690, 0.0700), (0.405, 0.0690, 0.0700), (0.440, 0.0560, 0.0570), (0.455, 0.0420, 0.0430)], at=along)
    path = SHOULDER + along[:, None] * ARM + np.stack([0 * t, -0.008 * smoothstep(0.2, 0.5, along), 0 * t], 1)
    p = tube(path, np.column_stack([r[:, 0], r[:, 1], r[:, 1]]), a)
    v = t[:, None]
    out = folds(v, a, (0.54, 0.030, 0.0070, 0.3, 0.045), (0.61, 0.026, 0.0070, -0.4, -0.04), (0.47, 0.026, 0.0045, 0.9, 0.05), (0.84, 0.032, 0.0080, 1.2, 0.035), (0.90, 0.026, 0.0070, 3.6, -0.03), (0.77, 0.034, 0.0060, 4.6, 0.05), (0.20, 0.035, 0.0045, 4.4, 0.05), (0.30, 0.035, 0.0040, 4.2, -0.05))
    p = push(p, out)
    _put(m, p, ("sleeve", *spread(p, a)), lambda q: rig.arm(q, side, s), s, caps=(True, False))
    # The cuff, ribbed.
    along = np.linspace(0.448, 0.496, 7)
    path = SHOULDER + along[:, None] * ARM + (0, -0.008, 0)
    r = through([(0.448, 0.0405, 0.0415), (0.458, 0.0425, 0.0435), (0.488, 0.0400, 0.0415), (0.496, 0.0370, 0.0390)], at=along)
    p = turned_in(tube(path, np.column_stack([r[:, 0], r[:, 1], r[:, 1]]), a))
    _put(m, p, ("cuff", *spread(p, a)), lambda q: rig.arm(q, side, s), s)


def _put(m, p, uv, bones, s, **how):
    """On the left as modelled; on the right mirrored."""
    p = p if s > 0 else p * np.array([-1, 1, 1])
    m.add("cloth" if "material" not in how else how.pop("material"), p, uv, bones(p) if callable(bones) else bones, flip=s < 0, **how)


# --- Hands. ---

OUTWARD = np.array([math.cos(rig.ARM_OUT), 0, math.sin(rig.ARM_OUT)])


def at_hand(along, front, out):
    """In the left hand: along it from the wrist, to the thumb's side, to its back."""
    return WRIST + np.asarray(along)[..., None] * ARM + np.asarray(front)[..., None] * np.array([0, -1, 0]) + np.asarray(out)[..., None] * OUTWARD


def hand(m, side, s):
    a = around(20)
    # The wrist and palm, gloved.
    k = through([(-0.040, 0.000, 0.0215, 0.0265), (-0.005, 0.000, 0.0200, 0.0265), (0.020, 0.002, 0.0185, 0.0330), (0.055, 0.002, 0.0170, 0.0405), (0.078, 0.001, 0.0150, 0.0395), (0.090, 0.000, 0.0100, 0.0350)], n=16)
    along = np.linspace(-0.040, 0.090, 16)
    p = tube(at_hand(along, k[:, 0], 0 * along), np.column_stack([k[:, 1], k[:, 2], k[:, 2]]), a, power=0.85)
    _put(m, p, ("glove", *spread(p, a)), {"hand" + side: 1.0}, s, ink=0.7, caps=(False, True))
    for index, (front, length, r) in enumerate(((0.0292, 0.070, 0.0084), (0.0098, 0.079, 0.0087), (-0.0098, 0.073, 0.0084), (-0.0280, 0.057, 0.0076))):
        t = np.linspace(0, 1, 14)
        curl = 0.30 + 0.07 * index
        d = 0.070 + t * (length + 0.012)
        bow = -curl * length * t**2 * 0.55
        path = at_hand(d - 0.004 * t**2, front * (1 - 0.10 * t), bow + 0.001)
        tip = np.sqrt(np.maximum(1 - smoothstep(0.82, 1.0, t) * 0.97, 0.02))
        p = tube(path, np.repeat((r * (1.04 - 0.16 * t) * tip)[:, None], 3, 1), around(12))
        knuckle = smoothstep(0.070, 0.095, d)[:, None]
        bent = smoothstep(0.108, 0.130, d)[:, None]
        bones = {"hand" + side: 1 - knuckle, "fingers" + side: knuckle * (1 - bent), "tips" + side: knuckle * bent}
        # No skin under the glove: from afar it would show through.
        bare = t > 0.30
        _put(m, p[bare], (0, 0), {b: w[bare] for b, w in bones.items()}, s, material="skin", ink=0.45, caps=(False, True))
        # The glove, to the middle of each finger.
        g = t < 0.40
        q = tube(path[g], np.repeat((r * 1.14 * np.ones(g.sum()))[:, None], 3, 1), around(12))
        _put(m, turned_in(q, by=0.003, up=0.004), ("ink", 0.5, 0.5), {b: np.concatenate([w[g], w[g][-1:], w[g][-1:]]) for b, w in bones.items()}, s, ink=0.5)
    t = np.linspace(0, 1, 14)
    path = curve([at_hand(0.006, 0.014, -0.004), at_hand(0.030, 0.034, -0.011), at_hand(0.056, 0.047, -0.019), at_hand(0.083, 0.051, -0.026)], 14)
    r = (0.0135 - 0.0050 * t) * np.sqrt(np.maximum(1 - smoothstep(0.85, 1.0, t) * 0.97, 0.02))
    into = smoothstep(0.20, 0.45, t)[:, None]
    bones = {"hand" + side: 1 - into, "thumb" + side: into}
    bare = t > 0.53
    p = tube(path, np.repeat(r[:, None], 3, 1), around(12))
    _put(m, p[bare], (0, 0), {b: w[bare] for b, w in bones.items()}, s, material="skin", ink=0.45, caps=(False, True))
    g = t < 0.62
    q = tube(path[g], np.repeat(((0.0135 - 0.0050 * t) * 1.12)[g][:, None], 3, 1), around(12))
    _put(m, turned_in(q, by=0.003, up=0.004), ("ink", 0.5, 0.5), {b: np.concatenate([w[g], w[g][-1:], w[g][-1:]]) for b, w in bones.items()}, s, ink=0.5)


# --- Below the belt. ---


def trousers(m):
    a = around(40)
    keys = [(1.0250, 0.0090, 0.1120, 0.0870, 0.0860), (0.9800, 0.0080, 0.1260, 0.0920, 0.0990), (0.9300, 0.0070, 0.1420, 0.0970, 0.1110), (0.8850, 0.0070, 0.1500, 0.0970, 0.1150), (0.8500, 0.0080, 0.1400, 0.0900, 0.1060), (0.8250, 0.0090, 0.0950, 0.0720, 0.0840), (0.8120, 0.0090, 0.0400, 0.0400, 0.0480)]
    p = rings(down(keys, 20), a, power=0.92)
    m.add("cloth", p, ("denim", 0.5, 0.5), "hips", shade=0.5 - 0.2 * (1 - smoothstep(0.81, 0.87, p[..., 2])), caps=(False, True), ink=0.8)


LEG = [
    #  z,     x,      y,    across, front,  back
    (0.9300, 0.0700, 0.0040, 0.0700, 0.0860, 0.1000), (0.8600, 0.0770, 0.0060, 0.0770, 0.0870, 0.1020), (0.7900, 0.0800, 0.0060, 0.0745, 0.0830, 0.0900), (0.6800, 0.0830, 0.0020, 0.0660, 0.0750, 0.0760), (0.5700, 0.0860, -0.0040, 0.0575, 0.0640, 0.0620),
    (0.4800, 0.0880, -0.0060, 0.0525, 0.0575, 0.0550), (0.4100, 0.0890, 0.0000, 0.0535, 0.0540, 0.0620), (0.3400, 0.0900, 0.0060, 0.0570, 0.0560, 0.0670), (0.2900, 0.0910, 0.0080, 0.0500, 0.0500, 0.0580),
]


def leg(m, side, s):
    a = around(28)
    z = np.linspace(LEG[0][0], LEG[-1][0], 44)
    k = through([(-r[0], *r[1:]) for r in LEG], at=-z)
    p = rings(np.column_stack([k[:, 0], k[:, 1], z, k[:, 2:]]), a, power=0.97)
    v = ((LEG[0][0] - z) / (LEG[0][0] - LEG[-1][0]))[:, None]
    p = push(p, folds(v, a, (0.65, 0.016, 0.0050, 3.14, 0.015), (0.71, 0.016, 0.0055, 3.0, -0.016), (0.77, 0.018, 0.0045, 3.3, 0.02), (0.90, 0.018, 0.0065, 0.8, 0.02), (0.945, 0.014, 0.0060, 3.8, -0.015), (0.85, 0.020, 0.0040, 2.0, 0.03), (0.16, 0.025, 0.0045, 0.3, 0.05), (0.22, 0.022, 0.0035, -0.4, -0.05)))
    inner = 0.14 * smoothstep(0.2, 0.9, np.cos(a + math.pi / 2)) * smoothstep(0.5, 0.85, z)[:, None]
    _put(m, p, ("leg", *spread(p, a)), lambda q: rig.leg(q, side), s, shade=0.5 - inner, ink=0.9)


BOOT = [
    #  z,     y,    half width, front, back
    (0.3520, 0.0070, 0.0630, 0.0620, 0.0700), (0.3350, 0.0080, 0.0625, 0.0610, 0.0690), (0.2700, 0.0100, 0.0560, 0.0540, 0.0620), (0.2000, 0.0120, 0.0480, 0.0470, 0.0530), (0.1500, 0.0130, 0.0450, 0.0480, 0.0490),
    (0.1200, 0.0120, 0.0455, 0.0610, 0.0500), (0.0950, 0.0080, 0.0470, 0.0900, 0.0510), (0.0700, 0.0040, 0.0490, 0.1250, 0.0520), (0.0480, 0.0020, 0.0500, 0.1440, 0.0530), (0.0280, 0.0020, 0.0500, 0.1470, 0.0530),
]


def boot(m, side, s):
    a = around(36)
    rows = down(BOOT, 34)
    rows[:, 0] = 0.092
    p = rings(rows, a, power=0.92)
    # Narrower at the toes, the inner side straighter.
    toe = smoothstep(0.05, 0.15, -p[..., 1])
    p[..., 0] = 0.092 - 0.006 * toe + (p[..., 0] - 0.092) * (1 - 0.16 * toe)
    v = np.linspace(0, 1, len(rows))[:, None]
    p = push(p, folds(v, a, (0.60, 0.018, 0.0045, 0.0, 0.0), (0.655, 0.016, 0.0040, 0.4, 0.01), (0.53, 0.018, 0.0030, 2.8, 0.02)))
    collar = [p[0] * (1, 1, 1) + (p[:1, :-1].mean(1) - p[0]) * 0.16 + (0, 0, -0.03), p[0] + (p[:1, :-1].mean(1) - p[0]) * 0.07]
    p = np.concatenate([collar, p])
    u, down_it = spread(p[2:], a)
    _put(m, p, ("boot", np.concatenate([u[:2], u]), np.concatenate([down_it[:1], down_it[:1], down_it])), lambda q: rig.leg(q, side), s)
    # The sole: thick, its edge lit.
    keys = [(0.0400, 0.0020, 0.0530, 0.1510, 0.0560), (0.0360, 0.0020, 0.0560, 0.1545, 0.0590), (0.0140, 0.0020, 0.0560, 0.1545, 0.0590), (0.0060, 0.0020, 0.0540, 0.1510, 0.0570), (0.0000, 0.0020, 0.0500, 0.1440, 0.0530)]
    rows = down(keys, 9)
    rows[:, 0] = 0.092
    p = rings(rows, a, power=0.90)
    toe = smoothstep(0.05, 0.15, -p[..., 1])
    p[..., 0] = 0.092 - 0.006 * toe + (p[..., 0] - 0.092) * (1 - 0.14 * toe)
    p[..., 2] += 0.010 * smoothstep(0.10, 0.16, -p[..., 1])
    _put(m, p, ("sole", *spread(p, a)), lambda q: rig.leg(q, side), s, caps=(True, True))
    # A strap over the ankle, and its buckle.
    ring = rings([(0.092, 0.0110, z, w, f, b) for z, w, f, b in ((0.1640, 0.0480, 0.0510, 0.0525), (0.1610, 0.0505, 0.0535, 0.0550), (0.1430, 0.0505, 0.0560, 0.0545), (0.1400, 0.0480, 0.0540, 0.0520))], a)
    _put(m, ring, ("ink", 0.5, 0.5), lambda q: rig.leg(q, side), s, ink=0.6)
    block(m, ("gold", 0.5, 0.5), mirrored((0.1415, 0.006, 0.152), s), (0.008, 0.024, 0.026), "knee" + side, ink=0.6)


def belts(m):
    a = around(44)
    waist = [(1.0260, 0.0090, 0.1130, 0.0890, 0.0880), (1.0230, 0.0090, 0.1180, 0.0930, 0.0920), (0.9900, 0.0085, 0.1270, 0.0960, 0.1000), (0.9870, 0.0085, 0.1230, 0.0920, 0.0960)]
    p = rings([(0, y, z, w, f, b) for z, y, w, f, b in waist], a, power=0.92)
    m.add("cloth", p, ("belt", *spread(p, a)), {"hips": 1.0}, ink=0.7)
    block(m, ("gold", 0.5, 0.5), (0, -0.0885, 1.006), (0.052, 0.010, 0.040), "hips", tilt=-0.06, ink=0.7)
    block(m, ("ink", 0.5, 0.5), (0, -0.0935, 1.0055), (0.032, 0.006, 0.021), "hips", tilt=-0.06, ink=0.3)
    # One slung over the hips, low on the right.
    rows = []
    for z, grow in ((0.0150, 0.004), (0.0120, 0.008), (-0.0120, 0.008), (-0.0150, 0.004)):
        rows.append((0, 0.0075, 0.9420 + z, 0.1540 + grow, 0.0985 + grow, 0.1240 + grow))
    p = rings(rows, a, power=0.92)
    p[..., 2] += 0.028 * np.sin(a)
    p[..., :2] *= (1 - 0.10 * np.clip(np.sin(a), 0, 1))[None, :, None]
    m.add("cloth", p, ("sling", *spread(p, a)), {"hips": 1.0}, ink=0.7)
    # A small knot charm hangs from it, in front.
    for k, (x, z) in enumerate(((-0.062, 0.905), (-0.062, 0.888))):
        ring = np.linspace(0, math.tau, 17)
        r = 0.011 if k == 0 else 0.014
        path = np.stack([x + np.cos(ring) * r, np.full(17, -0.0945 - 0.002 * k), z + np.sin(ring) * r], -1)
        m.add("cloth", tube(path, np.full((17, 3), 0.0030), around(8), front=(0, 1, 0)), ("gold" if k == 0 else "glow", 0.5, 0.5), {"hips": 0.6, "legR": 0.4}, ink=0.5)


# --- The coat's tails. ---

COAT_FROM, COAT_TO = math.radians(66), math.radians(176)
COAT_CHAINS = (0.08, 0.50, 0.92)
COAT_JOINTS = (0.03, 0.27, 0.52, 0.77)


def coat_point(across, t):
    """On the left tail: `across` it from the front edge to the back one, `t` of the way down."""
    across, t = np.broadcast_arrays(np.asarray(across, float), np.asarray(t, float))
    a = COAT_FROM + (COAT_TO - COAT_FROM) * across
    # Longest near the back, cut away to the front.
    low = through([(0, 0.640), (0.35, 0.520), (0.72, 0.415), (0.86, 0.390), (1, 0.430)], at=across.reshape(-1))[:, 0].reshape(across.shape)
    z = 0.992 + (low - 0.992) * t
    w = 0.128 + 0.030 * smoothstep(0, 0.22, t) + 0.062 * t
    b = 0.102 + 0.026 * smoothstep(0, 0.22, t) + 0.080 * t
    wave = 0.016 * t**1.3 * np.sin(across * math.tau * 1.75 + 0.6)
    return np.stack([np.sin(a) * (w + wave), 0.008 - np.cos(a) * (b + wave), z], -1)


def coat_chains():
    """The joints of its bones, by chain: three down each side."""
    return {f"coat{side}{'abc'[k]}": [mirrored(coat_point(c, t), s) for t in COAT_JOINTS] for side, s in rig.SIDES for k, c in enumerate(COAT_CHAINS)}


def coat(m):
    rows, columns = 30, 25
    t, across = np.linspace(0, 1, rows)[:, None], np.linspace(0, 1, columns)[None]
    p = coat_point(across, t)
    down_chain = np.interp(t[:, 0], (*COAT_JOINTS, 1.0), (0, 1, 2, 3, 4))[:, None]
    over = np.interp(across[0], COAT_CHAINS, (0, 1, 2))[None]
    for side, s in rig.SIDES:
        bones = {"hips": (1 - smoothstep(0.0, 0.10, t)) * np.ones((1, columns))}
        for k in range(3):
            beside = np.clip(1 - np.abs(over - k), 0, 1)
            for j in range(4):
                at = down_chain
                share = (smoothstep(j - 0.5, j + 0.5, at) if j else 1) - (smoothstep(j + 0.5, j + 1.5, at) if j < 3 else 0)
                bones[f"coat{side}{'abc'[k]}{j}"] = beside * share * (1 - bones["hips"])
        uv = ("coat", np.broadcast_to(across, p.shape[:2]), np.broadcast_to(t, p.shape[:2]))
        _put(m, p, uv, bones, s, lining=1.0, shade=0.5)


# --- What they carry. ---


def headphones(m):
    follow = {"chest": 0.6, "neck": 0.4}
    arc = np.linspace(math.radians(52), math.radians(308), 30)
    path = np.stack([np.sin(arc) * 0.0930, 0.018 - np.cos(arc) * 0.0900, 1.4560 + 0.014 * (1 - np.cos(arc)) / 2 - 0.012 * np.clip(np.cos(arc), 0, 1)], -1)
    m.add("cloth", tube(path, np.tile((0.0100, 0.0065, 0.0065), (30, 1)), around(12), front=(0, 0, 1)), ("white", 0.5, 0.5), follow, ink=0.7, caps=(True, True))
    inner = (path - (0, 0.018, 0)) * (0.935, 0.935, 1) + (0, 0.018, 0)
    m.add("cloth", tube(inner[3:-3], np.tile((0.0085, 0.0050, 0.0050), (24, 1)), around(10), front=(0, 0, 1)), ("ink", 0.5, 0.5), follow, ink=0.4, caps=(True, True))
    for _, s in rig.SIDES:
        centre, way = np.array([0.0740 * s, -0.0560, 1.4390]), np.array([0.74 * s, -0.62, 0.26])
        way = way / np.linalg.norm(way)
        for colour, rows in (
            ("ink", ((-0.022, 0.020), (-0.021, 0.029), (-0.012, 0.033), (-0.004, 0.030))),
            ("white", ((-0.006, 0.030), (-0.004, 0.0365), (0.008, 0.0365), (0.013, 0.032), (0.014, 0.024))),
            ("glow", ((0.0125, 0.0245), (0.0150, 0.0235), (0.0152, 0.0180))),
            ("ink", ((0.0130, 0.0185), (0.0165, 0.0165), (0.0175, 0.0010))),
        ):
            path = np.array([centre + way * d for d, _ in rows])
            p = tube(path, np.repeat(np.array([r for _, r in rows])[:, None], 3, 1), around(28), front=(0, 0, 1))
            m.add("cloth", p, (colour, 0.5, 0.5), follow, ink=0.6, caps=(True, colour != "glow"))


def cards(m):
    """The case of word cards, strapped to the right thigh; and a satin strap on the other."""
    for side, s, z in (("R", -1, 0.715), ("R", -1, 0.655), ("L", 1, 0.690)):
        k = through([(-r[0], *r[1:]) for r in LEG], at=[-z])[0]
        rows = [(k[0], k[1], z + h, *(k[2:] + g)) for h, g in ((0.011, 0.001), (0.009, 0.0055), (-0.009, 0.0055), (-0.011, 0.001))]
        p = rings(rows, around(28), power=0.97)
        _put(m, p, ("ink", 0.5, 0.5), lambda q, side=side: rig.leg(q, side), s, ink=0.6)
    follow = {"legR": 1.0}
    block(m, "case", (-0.1620, -0.004, 0.680), (0.034, 0.084, 0.118), follow, ink=0.9)
    block(m, ("ink", 0.5, 0.5), (-0.1640, -0.004, 0.722), (0.039, 0.089, 0.042), follow, ink=0.7)
    block(m, ("gold", 0.5, 0.5), (-0.1835, -0.004, 0.704), (0.006, 0.020, 0.016), follow, ink=0.5)
    for k, (colour, up) in enumerate((("white", 0.012), ("accent", 0.006), ("white", 0.009))):
        block(m, (colour, 0.5, 0.5), (-0.1540 - 0.0075 * k, -0.004, 0.738 + up), (0.0035, 0.066, 0.030), follow, ink=0.4, round_by=0.25)
    block(m, ("gold", 0.5, 0.5), (0.1525, 0.000, 0.690), (0.006, 0.022, 0.024), {"legL": 1.0}, ink=0.5)
