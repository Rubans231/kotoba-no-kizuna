"""The main character, after her sheet: silver hair tied high, gold eyes, an armoured jacket over a harness, a pleated skirt, boots. Her clothes are in ../armour.py."""

import math

import numpy as np

from .. import armour
from ..armour import BUILD  # noqa: F401  (world_character.py reads it here)
from ..hair import MIDDLE, SIZE, braid, chain_weights, hang, over_head, rope, scalp, tress
from ..head import LENS_LOWER, LENS_UPPER, Face, side_view
from ..rig import moved
from ..shapes import around, bump, curve, smoothstep, tube, unit

NAME = "hero"
#: Traced from two pictures of a head from the side, one from each: the forehead before the eyes, the nose up, the lips small but there, the chin a little back.
FROM_THE_SIDE = side_view((
    (-0.95, 0.125, 0.125, 0.02), (-0.7, 0.14, 0.14, 0.02), (-0.45, 0.122, 0.122, 0.02), (-0.25, 0.084, 0.084, 0.02), (-0.1, 0.032, 0.032, 0.02),
    (0, -0.004, -0.002, 0.01), (0.05, -0.006, 0, 0.008), (0.1, 0, 0.004, 0.007), (0.16, 0.01, 0.026, 0.0066), (0.21, 0.018, 0.064, 0.0068),
    (0.255, 0.024, 0.118, 0.0072), (0.29, 0.028, 0.182, 0.0078), (0.315, 0.03, 0.24, 0.008), (0.335, 0.032, 0.258, 0.008), (0.36, 0.034, 0.25, 0.0084),
    (0.39, 0.038, 0.222, 0.0088), (0.42, 0.042, 0.18, 0.009), (0.455, 0.047, 0.14, 0.0094), (0.49, 0.052, 0.116, 0.01), (0.53, 0.055, 0.116, 0.0112),
    (0.56, 0.055, 0.112, 0.012), (0.585, 0.054, 0.074, 0.013), (0.6, 0.052, 0.042, 0.014), (0.62, 0.048, 0.054, 0.013), (0.655, 0.038, 0.044, 0.012),
    (0.69, 0.02, 0.01, 0.013), (0.73, -0.002, -0.018, 0.014), (0.79, -0.026, -0.036, 0.014), (0.86, -0.05, -0.052, 0.014), (0.93, -0.07, -0.066, 0.014),
    (1, -0.092, -0.086, 0.014),
))
FACE = Face(iris=("#54343f", "#c98d16", "#ffe53b"), lash="#34201f", brow="#6d6467", lip="#cf6f66", fleck="#fff6b0", tilt=0.0, open=1.0, dusk=0.95, pupil=0.62, size=1.35, upper=LENS_UPPER, lower=LENS_LOWER, lush=1.55, profile=FROM_THE_SIDE, ear=(0.0075, 0.0040), apart=0.0375, iris_size=0.425, low=0.655, brow_up=0.0005, mouth=0.76,
            sides=((0.0, 1.0), (0.40, 0.985), (0.49, 0.957), (0.56, 0.937), (0.63, 0.928), (0.70, 0.912), (0.745, 0.885), (0.785, 0.857), (0.82, 0.885), (0.848, 0.87), (0.875, 0.95), (0.915, 1.0), (1.0, 1.0)))
LOOK = {"hair": "#cdc9d0", "ends": "#ada1cb", "skin": "#ffe3d7", "accent": "#35e4ee"}
atlas, paint_cloth = armour.SHEET.atlas, armour.SHEET.paint

#: The portrait on the sheet: its middle, the height of the eyes, and metres to a pixel.
MID, EYES, PIXEL = 765, 810, 0.000258
#: The skull it was traced over: hers is higher (BUILD), and what is traced rises with it.
TRACED = ((1.400, 1.400), (1.4708, 1.4708), (1.5110, 1.5150), (1.5510, 1.5585), (1.6000, 1.6010), (1.6600, 1.6480), (1.7180, 1.6890), (1.8000, 1.7450))


def at(px, py, lift=0.0):
    """A spot of the portrait, on the hair as it lies there: over the head, and below it before the face. `lift`: off it."""
    x = (px - MID) * PIXEL
    z = float(moved(TRACED, 1.5585 - (py - EYES) * PIXEL, back=True))
    out = np.clip(1 - (x / 0.104) ** 2, 0.02, 1)
    high = max(0.0, (z - 1.612) / 0.128)
    face = 0.107 * math.sqrt(out)
    over = 0.122 * math.sqrt(max(0.0, 1 - (x / 0.108) ** 2 - high**2))
    return np.array([x, MIDDLE[1] - (over if z > 1.612 else face + 0.007 * smoothstep(1.52, 1.612, z)) - lift, z])


def aside(px, py, x=0.0):
    """A spot of the side view on the sheet (its own pixels: the eye is at 205, 370), `x` to her left."""
    return np.array([x, -0.063 + (px - 205) * 0.000500, float(moved(TRACED, 1.5585 - (py - 370) * 0.000501, back=True))])


def hair(m):
    scalp(m, [(0, 50), (20, 54), (46, 84), (66, 104), (84, 98), (100, 112), (116, 138), (180, 146)], lift=0.0015)
    _swept(m)
    _braids(m)
    _fringe(m)
    _sides(m)
    _tail(m)
    _clips(m)
    _volume(m)


def _volume(m):
    """It stands up off the front of the crown, in one round line from the fringe to the tie."""
    for _, part in m.parts:
        away = part.points - MIDDLE
        way = unit(away)
        over = bump(way @ unit(np.array([0, -0.72, 0.70])), 1, 0.26) * smoothstep(0.095, 0.118, np.linalg.norm(away, axis=1))
        part.points = part.points + way * (0.010 * over)[:, None]


def _along(names, start):
    return lambda t: chain_weights(t, names, start)


def _strand(m, group, path, joints, start):
    """Bones of its own for one lock, and what of it follows them. `group`: which it keeps together with (the game's: src/features/world/cast/strands.ts)."""
    name = f"hair{group}{'abcdefghijklmnopqrstuvwxyz'[sum(chain.startswith('hair' + group) for chain in m.chains)]}"
    hang(m, name, path, joints, start)
    return _along([f"{name}{k}" for k in range(joints)], start)


TIED = (180, 33)
TIE = over_head((180, 60), TIED, 0.016, 0.0)[-1]
AWAY, UPWARD = unit(np.array([0, 0.50, 0.86])), unit(np.array([0, -0.86, 0.50]))


def _swept(m):
    """The upper half, drawn up smooth to the tie."""
    for k, turn in enumerate((180, 158, 202, 136, 224, 116, 244)):
        a = math.radians(turn)
        path = over_head((turn, 92), TIED, 0.014, 0.005 + 0.0015 * (k % 2), 8)
        path[-1] = TIE + (0.010 * math.sin(a), 0.002, 0.004 * math.cos(a))
        tress(m, path, 0.0300, thick=0.10, root=0.55, end=0.30, full=0.35, sharp=1.25, cup=0.24, tip=0.0, inner=0.4, rows=20, shade=0.47, ink=0.45)
    # From over the ears and the top.
    for k, (turn, down) in enumerate(((98, 80), (262, 80), (90, 62), (270, 62), (80, 46), (280, 46), (64, 33), (296, 33), (44, 24), (316, 24), (18, 18), (342, 18))):
        a = math.radians(turn)
        path = over_head((turn, down), TIED, 0.012, 0.004 + 0.0015 * (k % 2), 8)
        path[-1] = TIE + (0.010 * math.sin(a), 0.002, 0.004 * math.cos(a))
        tress(m, path, 0.0240, thick=0.10, root=0.62, end=0.34, full=0.40, sharp=1.25, cup=0.24, tip=0.0, inner=0.4, rows=18, shade=0.48)


def _braids(m):
    """One on each side, out of the cut behind the ear and up to the tie."""
    for s in (1, -1):
        path = over_head((118 * s, 66), (160 * s, 47), 0.032, 0.003, 7)
        # Its first turn comes up from under the hair.
        path[0] = path[0] - unit(path[0] - MIDDLE) * 0.010
        braid(m, path, 0.0098, lambda t: {"head": np.ones_like(t)}, turns=5)


def _fringe(m):
    """Swept from a parting over her left eye: long curved locks to her right, shorter ones to her left, each drawn out to a fine tip; thin ones by themselves among them."""
    laid = (  # Its way on the portrait; how far off; how wide (pixels); what leaves it.
        # Under, to fill.
        ([(690, 290), (560, 420), (500, 560), (490, 740)], 0.000, 104, ()),
        ([(760, 298), (660, 430), (606, 560), (584, 690)], 0.000, 108, ()),
        ([(820, 300), (790, 430), (770, 550), (752, 650)], 0.000, 108, ()),
        ([(850, 296), (900, 430), (920, 560), (924, 660)], 0.000, 108, ()),
        ([(880, 290), (990, 410), (1040, 560), (1050, 740)], 0.000, 104, ()),
        ([(724, 294), (612, 420), (552, 560), (538, 700)], 0.002, 100, ()),
        ([(866, 293), (950, 415), (988, 555), (994, 700)], 0.002, 104, ()),
        # To her right, the furthest first: broad, in one bow, and turned in at their tips.
        ([(800, 290), (650, 376), (548, 506), (508, 660), (530, 826)], 0.006, 92, ()),
        ([(812, 292), (690, 386), (596, 512), (556, 660), (596, 806)], 0.011, 92, ((0.62, 0.5, 0.34, 0.9),)),
        ([(822, 294), (736, 396), (662, 524), (632, 660), (684, 782)], 0.015, 84, ()),
        ([(830, 297), (782, 408), (736, 534), (724, 654), (784, 752)], 0.019, 66, ((0.60, 0.5, 0.34, 0.9),)),
        # To her left.
        ([(844, 290), (962, 378), (1036, 506), (1058, 660), (1030, 826)], 0.007, 88, ()),
        ([(838, 293), (918, 392), (974, 520), (988, 660), (946, 796)], 0.012, 84, ((0.62, -0.5, 0.34, 0.9),)),
        ([(832, 297), (868, 404), (892, 526), (888, 644), (832, 742)], 0.017, 60, ()),
        # Fine ones.
        ([(818, 296), (760, 420), (700, 560), (690, 690), (734, 820)], 0.022, 11, ()),
        ([(836, 298), (896, 420), (930, 560), (920, 690), (874, 804)], 0.020, 10, ()),
    )
    for k, (way, off, wide, forks) in enumerate(laid):
        under = k < 7
        path = [at(*p, off * smoothstep(290, 400, p[1])) for p in way]
        tress(m, path, wide * PIXEL, thick=0.20, bones=_strand(m, "fringe", path, 2, 0.5), tip=0.30, inner=0.8, root=0.62, full=0.42, sharp=1.55, cup=0.22, forks=forks, rows=28, shade=0.42 if under else 0.51 - 0.02 * (k % 2), ink=0.5)
    # Where it rises at the parting.
    for s in (1, -1):
        p = lambda x, y, up=0.0: at(828 + s * x, y, up)  # noqa: B023, E731
        tress(m, [p(2, 286), p(46, 262, 0.006), p(130, 296, 0.008), p(214, 392, 0.008), p(258, 512, 0.004)], 0.0160, thick=0.24, root=0.30, full=0.45, sharp=1.8, cup=0.2, tip=0.2, rows=20, ink=0.45)


def _round(turn, out, heights, start=30.0):
    """A lock of the cut that is round the head: from the crown at `turn` out over the side, and down by `heights`: [(modelled height, how far out to the hair's own width)]. `out`: off the head."""
    a = math.radians(turn)
    wide = (SIZE + out)[:2] * (math.sin(a), -math.cos(a))
    path = [over_head((turn, start), (turn, 94), out, 0.0, 6)[k] for k in (0, 1, 2, 3, 4)]
    return path + [np.array([wide[0] * f, MIDDLE[1] + wide[1] * f, z]) for z, f in heights]


def _sides(m):
    """A layered cut, full at the height of the eyes and turned in under the jaw, over the cheeks at its front; before it a long lock to the chest on each side."""
    for s, name in ((1, "L"), (-1, "R")):
        side, near = f"side{name}", f"cheek{name}"

        def q(x, y, deep=None):
            """A spot of the portrait on this side, and how far forward it is in the side view."""
            p = at(MID + s * x, y)  # noqa: B023
            return p if deep is None else np.array([p[0], deep, p[2]])

        lower = 0 if s > 0 else 40
        # Round the side in layers, from behind the ear to the temple: the further forward the shorter, and every tip sweeps to the front.
        for k, (turn, off, wide, tip, sweep) in enumerate(((126, 0.022, 0.0320, 1.436, 0.018), (109, 0.024, 0.0320, 1.446, 0.024), (94, 0.026, 0.0290, 1.464, 0.026), (81, 0.028, 0.0240, 1.494, 0.022), (69, 0.028, 0.0190, 1.524, 0.016))):
            mid = (1.556 + tip) / 2
            path = _round(turn * s, off, ((1.556, 1.00), (mid + 0.012, 0.97), (mid - 0.022, 0.88), (tip + 0.012, 0.76), (tip, 0.68)), 24)
            forward = smoothstep(0, 1, (1.560 - np.array([p[2] for p in path[-5:]])) / (1.560 - tip)) ** 1.5
            path[-5:] = [p - np.array([0, sweep * f, 0]) for p, f in zip(path[-5:], forward)]
            tress(m, path, wide, thick=0.26, bones=_strand(m, near, path, 3, 0.52), tip=0.75, lean=0.18 * s, forks=((0.56, 0.7 * s * (-1) ** k, 0.42, 0.90), (0.68, -0.6 * s * (-1) ** k, 0.34, 0.94)), rows=36, sharp=1.7, full=0.46, shade=0.43 + 0.02 * k, ink=0.5)
        # Over the cheek: its inner edge is the side of the face as it is seen. It swells out beside the eye and comes in to the jaw.
        cheek = [q(66, 286), q(212, 396, -0.074), q(300, 550, -0.050), q(336, 720, -0.022), q(324, 880, -0.004), q(280, 1012, -0.004), q(214, 1108 + lower * 0.4, -0.022)]
        tress(m, cheek, 74 * PIXEL, thick=0.22, bones=_strand(m, near, cheek, 3, 0.46), tip=0.55, lean=0.25 * s, forks=((0.54, -0.6 * s, 0.40, 0.86),), rows=34, sharp=2.0, full=0.54, ink=0.5)
        over = [q(58, 282), q(190, 390, -0.084), q(270, 540, -0.064), q(306, 690, -0.040), q(300, 810, -0.028), q(262, 912 + lower * 0.5, -0.036)]
        tress(m, over, 38 * PIXEL, thick=0.24, bones=_strand(m, near, over, 3, 0.50), tip=0.4, lean=0.2 * s, rows=28, sharp=1.6, full=0.5, ink=0.5)
        # Long, out from under it: in a slow curve to the chest.
        long = [q(150, 300), q(296, 430, -0.036), q(326, 610, -0.026), q(326, 820, -0.026), q(290, 1020, -0.042), q(232, 1210, -0.104), q(272, 1400 + lower, -0.130), q(344, 1580 + lower, -0.146), q(318, 1760 + lower, -0.158), q(258, 1880 + lower, -0.160)]
        tress(m, long, 60 * PIXEL, thick=0.26, bones=_strand(m, side, long, 7, 0.30), tip=0.95, lean=0.6 * s, forks=((0.52, 0.6 * s, 0.36, 0.72),), rows=46, sharp=1.7, full=0.40, ink=0.5)
        thin = [q(160, 306), q(300, 440, -0.042), q(330, 640, -0.034), q(328, 860, -0.036), q(290, 1070, -0.060), q(246, 1270, -0.118), q(388, 1460 + lower, -0.128), q(372, 1640 + lower, -0.156)]
        tress(m, thin, 17 * PIXEL, thick=0.4, bones=_strand(m, side, thin, 6, 0.30), tip=1.0, lean=0.5 * s, rows=40, sharp=2.0, full=0.45, ink=0.4)
        # An end that stands out.
        flick = _round(74 * s, 0.034, ((1.560, 1.02), (1.526, 1.02), (1.502, 1.08), (1.490, 1.18)), 30)
        tress(m, flick, 0.0105, thick=0.3, bones=_strand(m, near, flick, 3, 0.6), tip=0.5, rows=26, sharp=1.7, full=0.5, ink=0.4)
    _nape(m)


def _nape(m):
    """The lower half, behind: it falls over the collar, in two layers."""
    for k, (turn, off, low) in enumerate(((142, 0.018, 0.010), (218, 0.018, 0.010), (164, 0.020, 0.0), (196, 0.020, 0.0), (180, 0.024, -0.012), (152, 0.027, -0.004), (208, 0.027, -0.004), (130, 0.024, 0.006), (230, 0.024, 0.006))):
        a = math.radians(turn)
        wide = (SIZE + off)[:2] * (math.sin(a), -math.cos(a))
        # Out from under what is swept up.
        top = [over_head((turn, 80), (turn, 100), off * f, 0.0, 4)[j] for j, f in ((0, 0.10), (1, 0.25), (2, 0.55), (3, 0.85))]
        path = top + [np.array([wide[0] * f, MIDDLE[1] + wide[1] * f, z + low]) for z, f in ((1.540, 0.99), (1.500, 0.93), (1.460, 0.90), (1.420, 0.93), (1.384, 1.00))]
        tress(m, path, 0.0300, thick=0.20, bones=_strand(m, "nape", path, 3, 0.45), tip=0.75, root=0.8, sharp=1.7, full=0.4, cup=0.24, forks=((0.58, 0.6 * (-1) ** k, 0.42, 0.9),), rows=28, shade=0.45 + 0.02 * (k > 3), ink=0.45)


TAIL = [TIE, TIE + AWAY * 0.040, *(aside(*p) for p in ((556, 26), (618, 38), (660, 140), (648, 330), (640, 480), (646, 640), (676, 820), (712, 1000), (744, 1180), (752, 1350), (736, 1500), (752, 1630)))]


STIFF = 0.20


def _tail(m):
    """Up out of the tie, over, and down to the waist, wider and looser to its ends."""
    spine = curve(TAIL, 90)
    u = np.linspace(0, 1, 90)
    along = unit(np.gradient(spine, axis=0))
    side = np.array([1.0, 0, 0])
    out = np.cross(along, side)
    fan = np.interp(u, (0, 0.07, 0.16, 0.45, 0.75, 1), (0.45, 1.22, 1.42, 1.30, 1.62, 1.50))
    rng = np.random.default_rng(6)
    laid = [(a, 0.013, 0.026, e) for a, e in ((-150, 0.88), (150, 0.93), (-90, 0.84), (90, 0.88), (180, 0.96), (0, 0.9))]
    laid += [(a, 0.023, 0.031, e) for a, e in ((-118, 0.80), (118, 0.86), (-70, 0.97), (70, 0.90), (-24, 1.0), (24, 0.88))]
    laid += [(a, 0.029, 0.023, e) for a, e in ((-88, 0.70), (86, 0.78), (-44, 0.84), (46, 0.96), (2, 0.74))]
    # Thin ones among them, each by itself.
    laid += [(a, 0.036, w, e) for a, w, e in ((-140, 0.0085, 0.97), (128, 0.0075, 1.0), (-62, 0.0090, 0.90), (64, 0.0080, 0.82), (-14, 0.0070, 0.94), (18, 0.0090, 0.99), (176, 0.0080, 0.88))]
    for k, (angle, far, width, end) in enumerate(laid):
        a = math.radians(angle)
        way = side * math.sin(a) + out * math.cos(a)
        wave = 0.008 * np.sin(u * 5.0 + k * 1.9) * smoothstep(0.35, 0.8, u)
        off = side * math.sin(a) * (far * fan)[:, None] + out * (math.cos(a) * far * 0.80 * fan)[:, None] + side * wave[:, None]
        # The ends turn away from the middle.
        flick = smoothstep(0.74, 1.0, u / end)[:, None] * np.array([math.sin(a) * 0.026 + 0.010 * (-1) ** k, 0.018 * math.cos(a) + 0.008, 0.006])
        p = (spine + off + flick)[u <= end + 0.04]
        # Stiff where it leaves the band.
        tress(m, p, width * 1.16, thick=0.26, bones=_strand(m, "tail", p, 7, STIFF), close=-0.62, tip=0.85, inner=0.9, root=0.62, full=0.30, sharp=2.6, cup=0.24, outward=curve(way[:: 3], 44), round_to=np.array([0, 0.10, 1.40]), lean=rng.uniform(-0.3, 0.3), ink=0.4, forks=((0.70, 0.8 * (-1) ** k, 0.45, 0.98),) if k % 2 and k < 17 else (), rows=44, shade=0.43 if k < 6 else 0.5)
    # Its band.
    ring = np.linspace(0, math.tau, 25)
    for k in range(3):
        m.add("cloth", rope(np.array([TIE + np.array([1, 0, 0]) * math.cos(a) * 0.0285 + UPWARD * math.sin(a) * 0.0250 + AWAY * (0.006 + 0.0055 * k) for a in ring]), 0.0048), ("black", 0.5, 0.5), "head", ink=0.5)


def _clips(m):
    """Two, one under the other, slanting, over her left temple."""
    for (x0, y0), (x1, y1) in (((1008, 524), (1078, 482)), ((1024, 590), (1096, 556))):
        a, b = at(x0, y0, 0.019), at(x1, y1, 0.019)
        t = np.linspace(0, 1, 9)
        path = a + (b - a) * t[:, None]
        r = np.interp(t, (0, 0.08, 0.3, 0.85, 1), (0.0030, 0.0066, 0.0070, 0.0048, 0.0020))
        m.add("cloth", tube(path, np.stack([r, r * 0.5, r * 0.5], 1), around(14), front=unit(a - MIDDLE)), ("gunmetal", 0.5, 0.5), "hairfringef0", ink=0.6, caps=(True, True))
        m.add("cloth", tube(path[1:4] + unit(a - MIDDLE) * 0.0030, np.tile((0.0040, 0.0012, 0.0012), (3, 1)), around(10), front=unit(a - MIDDLE)), ("steel", 0.5, 0.5), "hairfringef0", ink=0.3, caps=(True, True))


def dress(m):
    armour.dress(m)
