"""The main character, after her sheet: silver hair tied high, gold eyes, an armoured jacket over a harness, a pleated skirt, boots. Her clothes are in ../armour.py."""

import math

import numpy as np

from .. import armour
from ..armour import BUILD  # noqa: F401  (world_character.py reads it here)
from ..hair import MIDDLE, braid, chain_weights, hang, over_head, rope, scalp, tress
from ..head import LENS_LOWER, LENS_UPPER, Face
from ..rig import moved
from ..shapes import around, bump, curve, smoothstep, tube, unit

NAME = "hero"
FACE = Face(iris=("#54343f", "#c98d16", "#ffe53b"), lash="#34201f", brow="#6d6467", lip="#cf6f66", fleck="#fff6b0", tilt=0.0, open=1.0, dusk=0.95, pupil=0.62, size=1.2875, upper=LENS_UPPER, lower=LENS_LOWER, lush=1.55, apart=0.0375, iris_size=0.411, low=0.655, brow_up=0.0045,
            sides=((0.0, 1.0), (0.40, 0.985), (0.49, 0.957), (0.56, 0.937), (0.63, 0.928), (0.70, 0.912), (0.745, 0.885), (0.785, 0.857), (0.82, 0.885), (0.848, 0.87), (0.875, 0.95), (0.915, 1.0), (1.0, 1.0)))
LOOK = {"hair": "#c8c5c8", "ends": "#b7aeca", "skin": "#ffe9de", "accent": "#35e4ee"}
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
    face = 0.124 * math.sqrt(out)
    over = 0.131 * math.sqrt(max(0.0, 1 - (x / 0.108) ** 2 - high**2))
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
        part.points = part.points + way * (0.014 * over)[:, None]


def _along(names, start):
    return lambda t: chain_weights(t, names, start)


TIED = (180, 33)
TIE = over_head((180, 60), TIED, 0.016, 0.0)[-1]
AWAY, UPWARD = unit(np.array([0, 0.50, 0.86])), unit(np.array([0, -0.86, 0.50]))


def _swept(m):
    """All that isn't before the ears, drawn up smooth to the tie."""
    # From the nape and behind the ears: where it begins there, and where it is half way.
    nape = ((0.000, 0.074, 1.500, 180), (0.020, 0.073, 1.500, 168), (0.038, 0.064, 1.502, 156), (0.054, 0.050, 1.508, 143), (0.067, 0.041, 1.524, 128), (0.077, 0.040, 1.552, 114), (0.084, 0.036, 1.580, 104))
    starts = [((x * s, y, z), turn if s > 0 else 360 - turn) for x, y, z, turn in nape for s in ((1, -1) if x else (1,))]
    for k, (start, turn) in enumerate(starts):
        a = math.radians(turn)
        path = [np.array(start), *over_head((turn, 104), TIED, 0.012, 0.004 + 0.0015 * (k % 2), 6)]
        path[-1] = TIE + (0.010 * math.sin(a), 0.002, 0.004 * math.cos(a))
        tress(m, path, 0.0290, thick=0.09, root=0.50, end=0.30, full=0.30, sharp=1.25, cup=0.24, tip=0.0, inner=0.4, rows=20, shade=0.47)
    # From over the ears and the top.
    for k, (turn, down) in enumerate(((98, 80), (262, 80), (90, 62), (270, 62), (80, 46), (280, 46), (64, 33), (296, 33), (44, 24), (316, 24), (18, 18), (342, 18))):
        a = math.radians(turn)
        path = over_head((turn, down), TIED, 0.012, 0.004 + 0.0015 * (k % 2), 8)
        path[-1] = TIE + (0.010 * math.sin(a), 0.002, 0.004 * math.cos(a))
        tress(m, path, 0.0240, thick=0.10, root=0.62, end=0.34, full=0.40, sharp=1.25, cup=0.24, tip=0.0, inner=0.4, rows=18, shade=0.48)
    # Fine hairs at the nape, too short for it.
    for x, dx in ((0.030, 0.006), (0.008, -0.004), (-0.014, 0.004), (-0.034, -0.007)):
        tress(m, [(x, 0.070, 1.520), (x, 0.078, 1.504), (x + dx, 0.088, 1.494), (x + dx * 1.6, 0.092, 1.499)], 0.0034, root=0.7, sharp=1.5, rows=10, ink=0.4)


def _braids(m):
    """One on each side, from above the ear up to the tie."""
    for s in (1, -1):
        path = over_head((95 * s, 97), (160 * s, 50), 0.022, 0.004, 7)
        braid(m, path, 0.0098, lambda t: {"head": np.ones_like(t)}, turns=6)
        # The lock it begins from.
        tress(m, over_head((72 * s, 62), (97 * s, 97), 0.017, 0.004, 5), 0.0130, root=0.4, end=0.7, sharp=1.3, rows=10)


def _fringe(m):
    """Parted in the middle in two arcs; the middle lock comes down between the eyes, another crosses it."""
    hang(m, "fringeM", [at(775, 330), at(790, 560), at(765, 730), at(735, 815)], 2, 0.5)
    hang(m, "fringeL", [at(850, 320), at(960, 520), at(985, 700), at(1000, 760)], 2, 0.5)
    hang(m, "fringeR", [at(690, 320), at(575, 520), at(560, 700), at(555, 760)], 2, 0.5)
    M, L, R = (["fringe" + k + str(j) for j in range(2)] for k in "MLR")
    laid = (  # Its way on the portrait; how far off; how wide (pixels); what it follows; what leaves it.
        # Under, to fill.
        ([(690, 296), (600, 430), (560, 560), (545, 690)], 0.000, 100, R, ()),
        ([(740, 300), (715, 430), (700, 560), (690, 680)], 0.000, 100, R, ()),
        ([(790, 300), (830, 430), (845, 560), (838, 660)], 0.000, 100, M, ()),
        ([(850, 296), (945, 430), (985, 560), (1000, 690)], 0.000, 100, L, ()),
        # The sides of it, away from the parting.
        ([(716, 296), (604, 400), (556, 520), (546, 640), (560, 745)], 0.006, 84, R, ((0.52, -0.6, 0.45, 0.9),)),
        ([(822, 296), (930, 400), (978, 520), (990, 640), (1008, 752)], 0.006, 84, L, ((0.52, 0.6, 0.45, 0.9),)),
        ([(738, 300), (668, 400), (632, 520), (642, 650), (700, 792)], 0.009, 76, R, ((0.58, -0.9, 0.50, 0.88),)),
        ([(806, 300), (868, 400), (900, 520), (884, 650), (806, 786)], 0.009, 76, L, ((0.58, 0.9, 0.50, 0.88),)),
        # The middle one, and the one across it.
        ([(782, 296), (790, 420), (786, 560), (768, 700), (706, 826)], 0.013, 112, M, ((0.62, 0.80, 0.42, 0.98),)),
        ([(756, 298), (722, 420), (726, 540), (768, 632), (832, 684)], 0.019, 34, M, ()),
    )
    for k, (way, off, wide, names, forks) in enumerate(laid):
        under = k < 4
        tress(m, [at(*p, off * smoothstep(290, 400, p[1])) for p in way], wide * PIXEL, thick=0.15, bones=_along(names, 0.5), tip=0.15, inner=0.8, root=0.62, full=0.50, sharp=2.1, cup=0.18, forks=forks, rows=24, shade=0.40 if under else 0.50 - 0.025 * (k % 2))
    # The two arcs it rises in, at the parting.
    for s in (1, -1):
        p = lambda x, y, up=0.0: at(MID + s * x, y, up)  # noqa: B023, E731
        tress(m, [p(8, 285), p(60, 262, 0.004), p(150, 300, 0.006), p(250, 400, 0.006), p(300, 520, 0.004)], 0.0150, thick=0.22, root=0.35, full=0.45, sharp=2.0, cup=0.2, tip=0.2, rows=18)


def _sides(m):
    """They frame the face: a lock on each side lies over the cheek and turns in to the jaw, one falls before the shoulder to the chest with a thin one beside it, and the ears are mostly under the rest."""
    for s, name in ((1, "L"), (-1, "R")):

        def q(x, y, deep=None):
            """A spot of the portrait on this side, and how far forward it is in the side view."""
            p = at(MID + s * x, y)  # noqa: B023
            return p if deep is None else np.array([p[0], deep, p[2]])

        # The sheet's left and right aren't each other's mirror: a little lower on her right.
        lower = 0 if s > 0 else 46
        long = [q(112, 272), q(286, 400, -0.052), q(346, 560, -0.050), q(356, 780, -0.050), q(334, 1000, -0.056), q(290, 1220, -0.082), q(280, 1430 + lower, -0.118), q(312, 1610 + lower, -0.142), q(276, 1770 + lower, -0.156)]
        hang(m, f"side{name}", long, 6, 0.24)
        names = [f"side{name}{k}" for k in range(6)]
        follows = _along(names, 0.24)
        # Full to the chin, and then drawn out.
        tress(m, long, 92 * PIXEL, thick=0.20, bones=follows, tip=0.85, lean=0.30 * s, forks=((0.34, -0.7 * s, 0.45, 0.62), (0.52, 0.7 * s, 0.40, 0.72)), rows=44, sharp=1.5, full=0.30)
        thin = [q(128, 276), q(310, 410, -0.060), q(356, 600, -0.064), q(350, 820, -0.068), q(316, 1040, -0.078), q(352, 1270, -0.110), q(392, 1490 + lower, -0.134), q(352, 1710 + lower, -0.166), q(384, 1900 + lower, -0.172)]
        tress(m, thin, 30 * PIXEL, thick=0.34, bones=follows, tip=1.0, lean=0.5 * s, rows=44, sharp=2.4, full=0.45)
        # Over the cheek: its inner edge is the side of the face as it is seen.
        cheek = [q(84, 286), q(222, 400, -0.078), q(286, 560, -0.074), q(300, 740, -0.064), q(280, 890, -0.062), q(234, 1020, -0.066), q(168, 1112 + lower * 0.4, -0.076)]
        # On bones of their own, held closer: at a run the rest flies, and these still frame the face.
        hang(m, f"cheek{name}", cheek, 3, 0.46)
        near = [f"cheek{name}{k}" for k in range(3)]
        tress(m, cheek, 84 * PIXEL, thick=0.18, bones=_along(near, 0.46), tip=0.45, lean=0.25 * s, forks=((0.50, -0.7 * s, 0.42, 0.80), (0.62, 0.6 * s, 0.36, 0.9)), rows=32, sharp=2.2, full=0.55)
        over = [q(70, 280), q(190, 390, -0.088), q(254, 540, -0.088), q(272, 700, -0.080), q(254, 838, -0.078), q(212, 936 + lower * 0.6, -0.084)]
        tress(m, over, 42 * PIXEL, thick=0.22, bones=_along(near, 0.50), tip=0.35, lean=0.2 * s, rows=26, sharp=2.0, full=0.5)
        # Beside and behind it, to the shoulder.
        outer = [q(140, 262), q(318, 400, -0.026), q(372, 600, -0.018), q(376, 860, -0.016), q(358, 1090, -0.022), q(318, 1300, -0.040)]
        tress(m, outer, 78 * PIXEL, thick=0.20, bones=_along(names[:4], 0.34), tip=0.7, lean=0.35 * s, forks=((0.55, 0.8 * s, 0.4, 0.9),), rows=32, shade=0.46, sharp=2.2)
        back = [over_head((70 * s, 36), (78 * s, 70), 0.016, 0.0, 4)[k] for k in (0, 2, 3)]
        behind = [*back, q(374, 700, 0.008), q(372, 900, 0.008), q(352, 1090, 0.004), q(326, 1260, -0.004)]
        tress(m, behind, 84 * PIXEL, thick=0.18, bones=_along(names[:4], 0.40), tip=0.75, rows=28, shade=0.43, sharp=2.2)
        # Ends that stand out a little.
        flick = [q(250, 330), q(350, 480, -0.036), q(388, 620, -0.030), q(424, 740 + lower, -0.028), q(478, 806 + lower, -0.032)]
        tress(m, flick, 40 * PIXEL, thick=0.24, bones=_along(names[:2], 0.60), tip=0.4, rows=24, sharp=1.9, full=0.55)
    _nape(m)
    # A thin one on her right, standing off by itself.
    tress(m, [at(430, 430), at(352, 590), at(326, 740), at(330, 860), at(360, 942)], 11 * PIXEL, bones=_along(["sideR0", "sideR1"], 0.5), tip=0.7, rows=18, ink=0.6)


def _nape(m):
    """What is too short for the tie: to the collar, behind the neck and under the ears."""
    for k, turn in enumerate((104, 126, 150, 180, 210, 234, 256)):
        a = math.radians(turn)
        spot = lambda wide, deep, z: np.array([math.sin(a) * wide, MIDDLE[1] - math.cos(a) * deep, z])  # noqa: B023, E731
        path = [spot(0.070, 0.066, 1.560), spot(0.074, 0.068, 1.526), spot(0.067, 0.062, 1.496), spot(0.062, 0.056, 1.470), spot(0.062, 0.054, 1.448 - 0.008 * (k % 2))]
        chain = f"nape{'abcdefg'[k]}"
        hang(m, chain, path, 2, 0.40)
        tress(m, path, 0.0200, thick=0.20, bones=_along([f"{chain}{j}" for j in range(2)], 0.40), tip=0.6, root=0.7, sharp=2.0, full=0.4, cup=0.2, rows=18, shade=0.40, ink=0.6)


TAIL = [TIE, TIE + AWAY * 0.040, *(aside(*p) for p in ((556, 26), (618, 38), (660, 140), (648, 330), (640, 480), (646, 640), (676, 820), (712, 1000), (744, 1180), (752, 1350), (736, 1500), (752, 1630)))]


STIFF = 0.20


def _tail(m):
    """Up out of the tie, over, and down to the waist, wider and looser to its ends."""
    # Stiff where it leaves the band.
    hang(m, "tail", TAIL, 8, STIFF)
    names = [f"tail{k}" for k in range(8)]

    def bones(t):
        return chain_weights(np.clip(t, 0, 1), names, STIFF)

    spine = curve(TAIL, 20)
    u = np.linspace(0, 1, 20)
    along = unit(np.gradient(spine, axis=0))
    side = np.array([1.0, 0, 0])
    out = np.cross(along, side)
    fan = np.interp(u, (0, 0.07, 0.16, 0.45, 0.75, 1), (0.45, 1.22, 1.42, 1.30, 1.62, 1.50))
    rng = np.random.default_rng(6)
    laid = [(a, 0.013, 0.026, e) for a, e in ((-150, 0.88), (150, 0.93), (-90, 0.84), (90, 0.88), (180, 0.96), (0, 0.9))]
    laid += [(a, 0.023, 0.031, e) for a, e in ((-118, 0.80), (118, 0.86), (-70, 0.97), (70, 0.90), (-24, 1.0), (24, 0.88))]
    laid += [(a, 0.029, 0.023, e) for a, e in ((-88, 0.70), (86, 0.78), (-44, 0.84), (46, 0.96), (2, 0.74))]
    for k, (angle, far, width, end) in enumerate(laid):
        a = math.radians(angle)
        way = side * math.sin(a) + out * math.cos(a)
        wave = 0.008 * np.sin(u * 5.0 + k * 1.9) * smoothstep(0.35, 0.8, u)
        off = side * math.sin(a) * (far * fan)[:, None] + out * (math.cos(a) * far * 0.80 * fan)[:, None] + side * wave[:, None]
        # The ends turn away from the middle.
        flick = smoothstep(0.74, 1.0, u / end)[:, None] * np.array([math.sin(a) * 0.026 + 0.010 * (-1) ** k, 0.018 * math.cos(a) + 0.008, 0.006])
        p = (spine + off + flick)[u <= end + 0.04]
        tress(m, p, width * 1.16, thick=0.26, bones=lambda t, e=end: bones(t * e), tip=0.85, inner=0.9, root=0.62, full=0.30, sharp=2.6, cup=0.24, outward=curve(way, 30), round_to=np.array([0, 0.10, 1.40]), lean=rng.uniform(-0.3, 0.3), ink=0.5, forks=((0.70, 0.8 * (-1) ** k, 0.45, 0.98),) if k % 2 else (), rows=30, shade=0.43 if k < 6 else 0.5)
    # Its band.
    ring = np.linspace(0, math.tau, 25)
    for k in range(3):
        m.add("cloth", rope(np.array([TIE + np.array([1, 0, 0]) * math.cos(a) * 0.0285 + UPWARD * math.sin(a) * 0.0250 + AWAY * (0.006 + 0.0055 * k) for a in ring]), 0.0048), ("black", 0.5, 0.5), "head", ink=0.5)


def _clips(m):
    """Two, one under the other, slanting, over her left temple."""
    for (x0, y0), (x1, y1) in (((1008, 524), (1078, 482)), ((1024, 590), (1096, 556))):
        a, b = at(x0, y0, 0.022), at(x1, y1, 0.022)
        t = np.linspace(0, 1, 9)
        path = a + (b - a) * t[:, None]
        r = np.interp(t, (0, 0.08, 0.3, 0.85, 1), (0.0030, 0.0066, 0.0070, 0.0048, 0.0020))
        m.add("cloth", tube(path, np.stack([r, r * 0.5, r * 0.5], 1), around(14), front=unit(a - MIDDLE)), ("gunmetal", 0.5, 0.5), "fringeL0", ink=0.6, caps=(True, True))
        m.add("cloth", tube(path[1:4] + unit(a - MIDDLE) * 0.0030, np.tile((0.0040, 0.0012, 0.0012), (3, 1)), around(10), front=unit(a - MIDDLE)), ("steel", 0.5, 0.5), "fringeL0", ink=0.3, caps=(True, True))


def dress(m):
    armour.dress(m)
