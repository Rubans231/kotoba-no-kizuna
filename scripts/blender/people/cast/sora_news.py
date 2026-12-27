"""Sora: the newsreader. Silver waves swept to one side; a navy suit, a black bow with a blue stone, a white flower."""

import math

import numpy as np

from ..cloth import stitched
from ..garments import BARE_LEG, SLEEVE_FOLDS, Sheet, Shell, bow, chest_skin, disc, down, hands, legs, plain, shoes, sleeves, spread
from ..hair import beside, comb, hang, on_head, scalp, wisp
from ..head import Face
from ..outfit import turned_in
from ..paint import Ink
from ..shapes import around, rings, smoothstep, tube

NAME = "Sora"
FACE = Face(iris=("#4a2a20", "#9a6248", "#e0b088"), lash="#33252b", brow="#8e8488", lip="#c65f60", tilt=0.02, open=0.92)
LOOK = {"hair": "#cfc9cb", "ends": "#e9e4e6", "skin": "#ffeadd", "accent": "#7cc3ee"}

NAVY, NAVY_DEEP, WHITE, BLACK = (Ink.of(v) for v in ("#3a4a78", "#2a375e", "#fcfbfa", "#22222a"))
TIGHTS = Ink.of("#c9a08c")


def _blazer(c, w, h):
    c.wash(NAVY, lambda x, y: np.ones_like(x))
    for x in (w * 0.24, w * 0.5, w * 0.76):
        c.stroke([(x, 110 if x != w * 0.5 else 40), (x, h)], 2.4, NAVY_DEEP)
    for s in (0, 1):
        at = lambda d: s * w + (1 - 2 * s) * d  # noqa: B023, E731
        c.stroke([(at(98), h * 0.72), (at(178), h * 0.76)], 9, NAVY_DEEP)
        stitched(c, [(at(7), h * 0.5), (at(7), h)], NAVY_DEEP)
    c.fill([(w - 168, 178), (w - 108, 172), (w - 107, 184), (w - 167, 190)], NAVY_DEEP)


def _blouse(c, w, h):
    c.wash(WHITE, lambda x, y: np.ones_like(x))
    for x0 in (0, w):
        for k in range(-5, 6):
            c.stroke([(x0 + k * 11, 40), (x0 + k * 11, h)], 1.8, Ink.of("#d8d8e2"))


def _skirt(c, w, h):
    c.wash(NAVY_DEEP, lambda x, y: np.ones_like(x))
    c.stroke([(0, 9), (w, 9)], 18, NAVY)
    c.stroke([(w / 2, 0), (w / 2, h)], 2.4, Ink.of("#1e2848"))


SHEET = Sheet(
    {"blazer": (840, 450, _blazer), "sleeve": (320, 500, plain(NAVY, NAVY_DEEP)), "blouse": (680, 440, _blouse), "skirt": (760, 400, _skirt), "lapel": (110, 240, plain(NAVY, NAVY_DEEP)), "tights": (300, 840, plain(TIGHTS, Ink.of("#b98b78"))), "pump": (300, 110, plain(Ink.of("#2b3356"), Ink.of("#1c2340")))},
    {"navy": NAVY, "white": WHITE, "black": BLACK, "blue": Ink.of("#7cc3ee", glow=0.12), "silver": Ink.of("#d6d9df", metal=1), "petal": Ink.of("#ffffff"), "pearl": Ink.of("#f3ead8"), "sole": Ink.of("#1a1f36")},
)
atlas, paint_cloth = SHEET.atlas, SHEET.paint


def hair(m):
    scalp(m, [(0, 57), (20, 61), (48, 87), (78, 97), (108, 124), (180, 134)], lift=0.002)
    part = -26
    crown = lambda turn: on_head(part + (turn - part) * 0.2, 8, 0.006)  # noqa: E731

    def waved(turn, lift, low, out, phase=0.0):
        """Down to the shoulders in three waves, wider each time."""
        t = turn if turn < 180 else turn - 360
        points = [crown(t), on_head(turn, 30, lift), on_head(turn, 62, lift * 1.25), on_head(turn, 88, lift * 1.1)]
        z0 = 1.560
        for k in range(6):
            f = (k + 1) / 6
            w = 0.013 * math.sin(f * math.pi * 3.1 + phase) * (0.4 + f)
            points.append(beside(turn + 9 * math.sin(f * 7 + phase), 0.102 + out + 0.030 * f + w, 0.112 + out + 0.024 * f + w, z0 + (low - z0) * f))
        return points

    turns = (70, 98, 126, 154, 180, 206, 234, 262, 290)
    u = np.linspace(0, 1, len(turns))
    chains = []
    for k, (x, turn) in enumerate(((0.04, 78), (0.27, 128), (0.5, 180), (0.73, 232), (0.96, 282))):
        name = f"back{'ABCDE'[k]}"
        hang(m, name, waved(turn, 0.014, 1.370, 0.004), 4, 0.48)
        chains.append((x, [f"{name}{j}" for j in range(4)]))
    comb(m, [(x, waved(t, 0.006, 1.372, -0.008, 0.5)) for x, t in zip(u, turns)], 11, split=0.80, points=2, bulge=0.008, tip=0.7, shade=0.40, chains=chains, start=0.48, seed=3, uneven=0.08, rows=40)
    comb(m, [(x, waved(t, 0.015, 1.385, 0.004)) for x, t in zip(u, turns)], 10, split=0.74, points=2, bulge=0.012, tip=0.5, chains=chains, start=0.48, seed=5, uneven=0.09, sway=0.9, rows=44)
    comb(m, [(x, waved(t, 0.022, 1.440, 0.012, 0.9)) for x, t in zip(u, turns)], 8, split=0.70, points=2, bulge=0.013, chains=chains, start=0.50, seed=8, uneven=0.16, sway=0.9, rows=40)
    # Swept over the brow from the parting, long to her left.
    left = [(u_, [crown(turn), on_head(turn - 4, 34, 0.018), on_head(turn + 4, 60, 0.020), p, q, tip]) for u_, turn, p, q, tip in (
        (0, -26, (-0.0260, -0.1240, 1.634), (0.0100, -0.1260, 1.592), (0.0600, -0.1140, 1.5580)), (0.35, 4, (0.0260, -0.1230, 1.634), (0.0600, -0.1130, 1.594), (0.0900, -0.0880, 1.5420)),
        (0.7, 32, (0.0600, -0.1080, 1.626), (0.0880, -0.0880, 1.582), (0.1020, -0.0620, 1.5120)), (1, 62, (0.0920, -0.0720, 1.616), (0.1060, -0.0500, 1.566), (0.1120, -0.0380, 1.4900)))]
    right = [(u_, [crown(turn), on_head(turn, 34, 0.018), on_head(turn, 60, 0.019), p, tip]) for u_, turn, p, tip in ((0, -80, (-0.1020, -0.0480, 1.606), (-0.1080, -0.0440, 1.5100)), (0.5, -56, (-0.0820, -0.0900, 1.616), (-0.0980, -0.0720, 1.5360)), (1, -24, (-0.0340, -0.1190, 1.636), (-0.0700, -0.1050, 1.5700)))]
    hang(m, "fringeL", left[1][1], 2, 0.6)
    hang(m, "fringeR", right[1][1], 2, 0.6)
    L, R = (["fringe" + k + str(j) for j in range(2)] for k in "LR")
    comb(m, [(u_, [np.array(p) + (0, 0.005, -0.002) for p in g]) for u_, g in left], 6, split=0.92, points=1, bulge=0.004, shade=0.38, seed=60, uneven=0.03, ink=0.4)
    comb(m, [(u_, [np.array(p) + (0, 0.005, -0.002) for p in g]) for u_, g in right], 4, split=0.92, points=1, bulge=0.004, shade=0.38, seed=61, uneven=0.03, ink=0.4)
    comb(m, left, 4, split=0.88, points=2, bulge=0.010, chains=[(0, L), (1, L)], start=0.6, seed=21, uneven=0.05, sway=0.5, rows=30, columns=6)
    comb(m, right, 2, split=0.86, points=2, bulge=0.009, chains=[(0, R), (1, R)], start=0.6, seed=31, uneven=0.06, sway=0.5, rows=28, columns=6)
    for s in (1, -1):
        wisp(m, [on_head(60 * s, 50, 0.020), (0.0980 * s, -0.050, 1.580), (0.1000 * s, -0.060, 1.500), (0.0920 * s, -0.074, 1.440), (0.1020 * s, -0.080, 1.400)], 0.0028)
    # A comb of small white flowers, over her left ear.
    rng = np.random.default_rng(6)
    for k in range(15):
        f = k / 14
        at = np.array((0.0980 + 0.016 * math.sin(f * 3.0), -0.048 + 0.020 * f, 1.640 - 0.105 * f)) + rng.uniform(-0.006, 0.006, 3)
        _flower(m, at, (0.9, -0.35, 0.1), rng.uniform(0.0065, 0.0100), "head", petals=6)


def _flower(m, at, way, size, bones, petals=14, layers=1):
    way = np.asarray(way, float) / np.linalg.norm(way)
    side = np.cross(way, (0, 0, 1.0))
    side = side / np.linalg.norm(side)
    up = np.cross(side, way)
    for layer in range(layers):
        r = size * (1 - layer * 0.26)
        for k in range(petals):
            a = k / petals * math.tau + layer * 0.2
            d = side * math.cos(a) + up * math.sin(a)
            p = np.array([at + d * r * f + way * (0.001 + layer * size * 0.14 + r * 0.22 * math.sin(f * 2.2)) for f in (0.1, 0.45, 0.8, 1.0)])
            w = np.array([0.10, 0.20, 0.19, 0.05]) * r * (14 / max(petals, 9)) * 0.75
            m.add("cloth", tube(p, np.stack([w, w * 0.25, w * 0.25], 1), around(8), front=way), ("petal", 0.5, 0.5), bones, caps=(True, True), ink=0.25, shade=0.44 + 0.06 * layer)
    disc(m, "pearl", at + way * size * 0.20, way, size * 0.20, size * 0.10, bones, ink=0.2)


def dress(m):
    hands(m)
    chest_skin(m)
    blouse = Shell([(1.4540, 0.0200, 0.0435, 0.0435, 0.0435), (1.4360, 0.0190, 0.0470, 0.0475, 0.0480), (1.4160, 0.0170, 0.0610, 0.0520, 0.0570), (1.3980, 0.0150, 0.0890, 0.0570, 0.0670), (1.3720, 0.0120, 0.1190, 0.0770, 0.0820), (1.3250, 0.0080, 0.1320, 0.1000, 0.0900), (1.2700, 0.0060, 0.1330, 0.1120, 0.0890), (1.1800, 0.0080, 0.1160, 0.0950, 0.0820), (1.0500, 0.0100, 0.1060, 0.0840, 0.0810)])
    blouse.add(m, "blouse", hem=False, ink=0.6)
    blouse.flap(m, "white", 1.456, 1.408, [(0, 0.10), (1, 0.55)], [(0, 2.6), (0.35, 1.7), (1, 0.66)], lift=(0.003, 0.006), rows=10, ink=0.6)
    # The bow, and its stone.
    follow = {"chest": 0.75, "neck": 0.25}
    bow(m, "black", (0, -0.0480, 1.410), 0.060, follow, ends=0.052)
    disc(m, "silver", (0, -0.0640, 1.410), (0, -1, 0.15), 0.0120, 0.003, follow)
    disc(m, "blue", (0, -0.0665, 1.410), (0, -1, 0.15), 0.0092, 0.003, follow)
    # The suit: shaped at the waist.
    gap = [(1.44, 0.72), (1.38, 0.56), (1.26, 0.30), (1.14, 0.04), (1.05, 0.03), (0.96, 0.20), (0.93, 0.34)]
    blazer = Shell([(1.4340, 0.0170, 0.0620, 0.0550, 0.0600), (1.4200, 0.0155, 0.0920, 0.0660, 0.0750), (1.4030, 0.0130, 0.1270, 0.0830, 0.0910), (1.3660, 0.0090, 0.1430, 0.0990, 0.1010), (1.3000, 0.0065, 0.1450, 0.1190, 0.1020), (1.2200, 0.0070, 0.1330, 0.1120, 0.0950), (1.1200, 0.0095, 0.1180, 0.0950, 0.0900), (1.0400, 0.0095, 0.1300, 0.0990, 0.1040), (0.9600, 0.0080, 0.1560, 0.1090, 0.1260), (0.9250, 0.0080, 0.1610, 0.1120, 0.1300)], rows=34, gap=gap)
    blazer.add(m, "blazer", creases=((0.62, 0.03, 0.0026, 1.9, 0.04), (0.66, 0.03, 0.0026, 4.4, -0.04)))
    blazer.flap(m, "lapel", 1.416, 1.170, [(0, 0.68), (0.4, 0.52), (1, 0.12)], [(0, 1.15), (0.24, 1.10), (0.30, 0.90), (0.36, 1.02), (1, 0.16)], lift=(0.004, 0.009), rows=22)
    disc(m, "silver", blazer.at(0.05, 1.130, 0.003), (0.05, -1, 0), 0.0075, 0.003, "spine")
    at = blazer.at(0.66, 1.318, 0.010)
    _flower(m, at, (0.52, -0.86, 0.10), 0.0330, "chest", petals=16, layers=3)
    sleeves(m, "sleeve", [(-0.050, 0.028, 0.036), (-0.020, 0.046, 0.052), (0.020, 0.0510, 0.0560), (0.120, 0.0480, 0.0510), (0.215, 0.0430, 0.0450), (0.300, 0.0420, 0.0440), (0.440, 0.0380, 0.0400), (0.462, 0.0375, 0.0395)], SLEEVE_FOLDS)
    sleeves(m, "white", [(0.452, 0.0320, 0.0345), (0.478, 0.0320, 0.0345), (0.486, 0.0300, 0.0325)], rows=5)
    _pencil_skirt(m)
    legs(m, "tights", BARE_LEG, top=0.720, low=0.060, grow=0.0008, ink=0.6)
    shoes(m, "pump", "sole", collar=0.096, toe=0.22, thick=0.034, heel=0.022, open_=0.036)


def _pencil_skirt(m):
    """Close to the thighs: it goes with them, a little of each across the middle."""
    keys = [(1.0500, 0.0095, 0.1080, 0.0860, 0.0840), (0.9900, 0.0085, 0.1240, 0.0930, 0.1000), (0.9200, 0.0075, 0.1520, 0.1030, 0.1190), (0.8600, 0.0070, 0.1620, 0.1030, 0.1200), (0.7600, 0.0060, 0.1620, 0.0990, 0.1090), (0.6500, 0.0040, 0.1560, 0.0960, 0.1000)]


    p = rings(down(keys, 30), around(44), power=0.90)
    uv = spread(p, around(44))
    p = turned_in(p, by=0.005, up=0.012)
    uv = tuple(np.concatenate([c, c[-1:], c[-1:]]) for c in uv)
    legs_ = 1 - smoothstep(0.800, 0.930, p[..., 2])
    left = smoothstep(-0.060, 0.060, p[..., 0])
    m.add("cloth", p, ("skirt", *uv), {"hips": 1 - legs_, "legL": legs_ * left, "legR": legs_ * (1 - left)}, ink=0.9)
