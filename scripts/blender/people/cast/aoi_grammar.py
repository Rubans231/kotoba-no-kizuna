"""Aoi: a quiet reader. Long slate hair with a braid, round glasses, a sage cardigan over lace, a long brown skirt."""

import math

import numpy as np

from ..garments import BARE_LEG, Sheet, Shell, SLEEVE_FOLDS, chest_skin, cord, disc, hands, legs, plain, shoes, skirt, sleeves, tails
from ..hair import beside, braid, chain_weights, comb, hang, lock, on_head, scalp, wisp
from ..head import Face
from ..cloth import line, stitched
from ..paint import Ink
from ..shapes import around, curve, smoothstep, tube

NAME = "Aoi"
FACE = Face(iris=("#7a3510", "#d97a2b", "#ffd27a"), lash="#2f2836", brow="#4a5270", tilt=-0.01, open=0.95)
LOOK = {"hair": "#5c6a90", "ends": "#8fa3c4", "skin": "#ffece1", "accent": "#c3ceaa"}

SAGE, SAGE_DEEP, BROWN, BROWN_DEEP, CREAM = (Ink.of(v) for v in ("#c3ceaa", "#a3b18c", "#7a5847", "#5f4336", "#fbf6ee"))
BOOT, GOLD = Ink.of("#6d4634"), Ink.of("#d9b27a", metal=1)


def _knit(c, w, h):
    c.wash(SAGE, lambda x, y: np.ones_like(x))
    c.wash(SAGE_DEEP, lambda x, y: 0.30 * (np.sin(x * 2 * np.pi / 7) > 0.2) * (0.5 + 0.5 * np.sin(y * 2 * np.pi / 5)))


def _rib(c, w, h):
    c.wash(SAGE, lambda x, y: np.ones_like(x))
    c.wash(SAGE_DEEP, lambda x, y: 0.85 * (np.sin(x * 2 * np.pi / 11) > 0.15))


def _cardigan(c, w, h):
    _knit(c, w, h)
    for s in (0, 1):
        at = lambda d: s * w + (1 - 2 * s) * d  # noqa: B023, E731
        c.stroke([(at(11), 0), (at(11), h)], 24, SAGE)
        for x in range(3, 24, 5):
            c.stroke([(at(x), 0), (at(x), h)], 1.6, SAGE_DEEP)


def _cardigan_low(c, w, h):
    _cardigan(c, w, h)
    # The ribbed hem, and pockets.
    c.fill([(-9, h - 62), (w + 9, h - 62), (w + 9, h + 9), (-9, h + 9)], SAGE)
    for x in range(4, w, 11):
        c.stroke([(x, h - 60), (x, h)], 4, SAGE_DEEP)
    for x in (120, w - 120):
        c.fill([(x - 52, 96), (x + 52, 96), (x + 50, 206), (x - 50, 206)], SAGE, 0.8)
        c.stroke([(x - 52, 96), (x + 52, 96), (x + 50, 206), (x - 50, 206)], 2.4, SAGE_DEEP, closed=True)
        c.stroke([(x - 52, 108), (x + 52, 108)], 2, SAGE_DEEP)


def _blouse(c, w, h):
    c.wash(CREAM, lambda x, y: np.ones_like(x))
    lace = Ink.of("#e2d6c6")
    for y in (40, 66, 92):
        for x in range(0, w, 22):
            a = np.linspace(0, np.pi, 10)
            c.stroke(np.stack([x + 11 - np.cos(a) * 11, y + np.sin(a) * 9], 1), 2.4, lace)
            c.dot(x + 11, y + 3, 2.4, lace)
    for x in (0, w):
        c.stroke([(x, 30), (x, h)], 3, lace)
        for y in range(120, h, 44):
            c.dot(x, y, 4.2, Ink.of("#efe3d2"))


def _skirt(c, w, h):
    c.wash(BROWN, lambda x, y: np.ones_like(x))
    c.wash(BROWN_DEEP, lambda x, y: 0.55 * smoothstep(0.2, 1.0, np.cos(x / w * 2 * np.pi * 14)) * smoothstep(0.02, 0.2, y / h))
    c.stroke([(0, 13), (w, 13)], 26, BROWN_DEEP)
    stitched(c, [(0, h - 22), (w, h - 22)], Ink.of("#9a7663"))


SHEET = Sheet(
    {
        "cardigan": (820, 390, _cardigan), "low": (900, 380, _cardigan_low), "sleeve": (330, 500, _knit), "cuff": (230, 60, _rib), "blouse": (680, 430, _blouse), "skirt": (1100, 560, _skirt),
        "boot": (300, 190, plain(BOOT, Ink.of("#4e3024"))),
    },
    {"brown": BROWN, "sage": SAGE, "cream": CREAM, "gold": GOLD, "ribbon": Ink.of("#2a2a34"), "sole": Ink.of("#3d2a22"), "sock": Ink.of("#4b3c38"), "wire": Ink.of("#a08a76", metal=1)},
)
atlas, paint_cloth = SHEET.atlas, SHEET.paint


def hair(m):
    scalp(m, [(0, 61), (20, 65), (48, 89), (78, 97), (108, 124), (180, 134)], lift=0.002)
    crown = lambda turn: on_head(turn * 0.2, 7, 0.005)  # noqa: E731

    def fall(turn, lift, low, out, flick=0.0):
        a = [crown(turn if turn < 180 else turn - 360), on_head(turn, 30, lift), on_head(turn, 62, lift * 1.15), on_head(turn, 90, lift)]
        return [*a, beside(turn, 0.102 + out, 0.112 + out, 1.480), beside(turn, 0.106 + out, 0.140 + out, 1.360), beside(turn, 0.112 + out, 0.150 + out, 1.180), beside(turn, 0.120 + out + flick, 0.158 + out + flick, low)]

    turns = (92, 120, 150, 180, 210, 240, 268)
    u = np.linspace(0, 1, len(turns))
    chains = []
    for k, (x, turn) in enumerate(((0.04, 98), (0.28, 140), (0.5, 180), (0.72, 220), (0.96, 262))):
        name = f"long{'abcde'[k]}"
        hang(m, name, fall(turn, 0.012, 0.960, 0.0), 6, 0.26)
        chains.append((x, [f"{name}{j}" for j in range(6)]))
    comb(m, [(x, fall(t, 0.006, 0.940, -0.008)) for x, t in zip(u, turns)], 9, split=0.78, points=2, bulge=0.006, tip=1.0, shade=0.40, chains=chains, start=0.26, seed=2, uneven=0.07, rows=40)
    comb(m, [(x, fall(t, 0.014, 0.985, 0.004, 0.008)) for x, t in zip(u, turns)], 9, split=0.74, points=3, bulge=0.009, tip=0.8, chains=chains, start=0.26, seed=6, uneven=0.10, sway=0.6, rows=40)
    # Over the shoulders in front: loose on her left, braided on her right.
    for s, name in ((1, "L"), (-1, "R")):
        inner = [crown(10 * s), on_head(58 * s, 46, 0.015), (0.0940 * s, -0.052, 1.606), (0.0985 * s, -0.058, 1.530), (0.0900 * s, -0.078, 1.430), (0.0960 * s, -0.108, 1.330), (0.0960 * s, -0.122, 1.220)]
        outer = [crown(16 * s), on_head(80 * s, 52, 0.016), (0.1030 * s, -0.014, 1.600), (0.1090 * s, -0.020, 1.524), (0.1060 * s, -0.050, 1.430), (0.1200 * s, -0.092, 1.330), (0.1180 * s, -0.110, 1.205)]
        hang(m, f"side{name}", [(np.array(a) + b) / 2 for a, b in zip(inner, outer)], 5, 0.34)
        names = [f"side{name}{k}" for k in range(5)]
        if s > 0:
            comb(m, [(0, inner), (1, outer)], 2, split=0.72, points=3, bulge=0.008, tip=0.7, chains=[(0, names), (1, names)], start=0.34, seed=13, rows=34)
        else:
            path = curve([(np.array(a) + b) / 2 for a, b in zip(inner, outer)], 30)
            lock(m, path[:16], 0.0230, 0.0080, root=0.8, sharp=8)
            braid(m, path[12:], 0.0155, lambda t: chain_weights(0.40 + 0.60 * t, names, 0.34), turns=8, tip=0.3)
            lock(m, [path[-1] + (0, 0, 0.006), path[-1] + (0.002, -0.004, -0.030), path[-1] + (0, -0.004, -0.062)], 0.0110, 0.0060, bones=lambda t: {names[-1]: np.ones_like(t)}, tip=0.8)
            x, y, z = path[-1]
            a = np.linspace(0, math.tau, 17)
            m.add("cloth", tube(np.stack([x + np.cos(a) * 0.0115, y + np.sin(a) * 0.0085, np.full(17, z)], 1), np.full((17, 3), 0.0036), around(8), front=(0, 0, 1)), ("ribbon", 0.5, 0.5), names[-1], ink=0.5)
            cord(m, "ribbon", [(x + 0.008, y - 0.010, z), (x + 0.016, y - 0.014, z - 0.030), (x + 0.012, y - 0.014, z - 0.060)], 0.0020, {names[-1]: 1.0})
    # A straight fringe, cut above the eyes.
    fringe = [(u, [crown(turn * 0.6), on_head(turn * 0.92, 34, 0.016), on_head(turn, 62, 0.017), p, tip]) for u, turn, p, tip in ((0, -74, (-0.0940, -0.0640, 1.606), (-0.0960, -0.0740, 1.5450)), (0.2, -46, (-0.0680, -0.1020, 1.612), (-0.0710, -0.1030, 1.5690)), (0.4, -16, (-0.0250, -0.1230, 1.614), (-0.0260, -0.1200, 1.5720)), (0.6, 16, (0.0250, -0.1230, 1.614), (0.0260, -0.1200, 1.5720)), (0.8, 46, (0.0680, -0.1020, 1.612), (0.0710, -0.1030, 1.5690)), (1, 74, (0.0940, -0.0640, 1.606), (0.0960, -0.0740, 1.5450)))]
    for k, x in (("L", 4), ("M", 2), ("R", 1)):
        hang(m, f"fringe{k}", fringe[x][1], 2, 0.6)
    L, M, R = (["fringe" + k + str(j) for j in range(2)] for k in "LMR")
    comb(m, [(u, [p + np.array((0, 0.004, 0)) for p in map(np.array, g)]) for u, g in fringe], 11, split=0.88, points=1, bulge=0.004, shade=0.38, seed=40, uneven=0.03, sway=0.3, ink=0.5)
    comb(m, fringe, 10, split=0.86, points=2, bulge=0.0065, chains=[(0.1, R), (0.5, M), (0.9, L)], start=0.6, seed=22, uneven=0.035, sway=0.35, rows=28, columns=6)
    for turn, a, b in ((10, (0.012, -0.127, 1.612), (0.0200, -0.1230, 1.5560)), (-28, (-0.044, -0.119, 1.612), (-0.0360, -0.1190, 1.5580)), (40, (0.066, -0.108, 1.610), (0.0720, -0.1070, 1.5520))):
        wisp(m, [crown(turn), on_head(turn, 36, 0.022), on_head(turn, 60, 0.022), a, b], 0.0024)
    _glasses(m)


def _glasses(m):
    """Large and round, of thin wire."""
    for s in (1, -1):
        a = np.linspace(0, math.tau, 33)
        x, z = 0.0385 * s + np.cos(a) * 0.0285, 1.5475 + np.sin(a) * 0.0255
        y = -0.1000 + (np.abs(x) - 0.02) * 0.20 + 0.0 * z
        m.add("cloth", tube(np.stack([x, y, z], 1), np.full((33, 3), 0.0011), around(8), front=(0, 0.1, 1)), ("wire", 0.5, 0.5), "head", ink=0.35)
        cord(m, "wire", [(0.0668 * s, -0.0905, 1.5510), (0.0820 * s, -0.0600, 1.5530), (0.0850 * s, -0.0100, 1.5520), (0.0840 * s, 0.0200, 1.5450)], 0.0010, {"head": 1.0}, ink=0.35)
    cord(m, "wire", [(-0.0102, -0.1010, 1.5500), (0, -0.1040, 1.5530), (0.0102, -0.1010, 1.5500)], 0.0011, {"head": 1.0}, ink=0.35)


def dress(m):
    hands(m)
    chest_skin(m)
    Shell([(1.4100, 0.0165, 0.0640, 0.0480, 0.0560), (1.3960, 0.0150, 0.0900, 0.0540, 0.0670), (1.3720, 0.0120, 0.1200, 0.0740, 0.0820), (1.3250, 0.0080, 0.1310, 0.0960, 0.0900), (1.2700, 0.0060, 0.1310, 0.1060, 0.0890), (1.1800, 0.0080, 0.1180, 0.0940, 0.0830), (1.1000, 0.0100, 0.1060, 0.0850, 0.0800), (1.0200, 0.0100, 0.1120, 0.0870, 0.0860)]).add(m, "blouse", hem=False, ink=0.6)
    # The skirt: gathered at the waist, nearly to the ankles.
    skirt(m, "skirt", 1.045, 0.235, [(0, 0.110, 0.087, 0.087), (0.10, 0.134, 0.100, 0.110), (0.3, 0.154, 0.116, 0.134), (0.5, 0.172, 0.138, 0.156), (1.0, 0.232, 0.196, 0.222)], wave=0.010, chains=10, joints=5)
    # The cardigan, open, to the middle of the thigh.
    open_ = [(1.44, 0.62), (1.36, 0.50), (1.20, 0.52), (1.00, 0.60)]
    body = Shell([(1.4280, 0.0170, 0.0620, 0.0540, 0.0600), (1.4140, 0.0155, 0.0930, 0.0640, 0.0740), (1.3960, 0.0130, 0.1260, 0.0800, 0.0890), (1.3600, 0.0090, 0.1440, 0.0970, 0.1000), (1.3000, 0.0070, 0.1470, 0.1110, 0.1040), (1.2200, 0.0070, 0.1400, 0.1090, 0.1020), (1.1300, 0.0080, 0.1360, 0.1050, 0.1040), (1.0400, 0.0090, 0.1450, 0.1100, 0.1120)], gap=open_)
    body.add(m, "cardigan", creases=((0.80, 0.05, 0.0035, 1.9, 0.05), (0.88, 0.045, 0.0035, 4.4, -0.05)), hem=False)

    def low(a, t):
        a, t = np.broadcast_arrays(np.asarray(a, float), np.asarray(t, float))
        s, c = np.sin(a), np.cos(a)
        w, f, b = 0.145 + 0.036 * smoothstep(0, 0.4, t) + 0.026 * t, 0.110 + 0.034 * smoothstep(0, 0.4, t) + 0.018 * t, 0.112 + 0.040 * smoothstep(0, 0.4, t) + 0.028 * t
        wave = 0.006 * t * np.sin(a * 6)
        return np.stack([s * (w + wave), 0.009 - c * (np.where(c > 0, f, b) + wave), 1.044 - 0.345 * t], -1)

    tails(m, "low", low, 0.60, chains=7, joints=3, lining=0.0)
    for z in (1.19, 1.10):
        disc(m, "cream", body.at(0.50, z, 0.003), (0.45, -0.9, 0), 0.0068, 0.003, "spine")
    sleeves(m, "sleeve", [(-0.050, 0.028, 0.036), (-0.020, 0.046, 0.052), (0.020, 0.0510, 0.0560), (0.120, 0.0490, 0.0520), (0.215, 0.0450, 0.0470), (0.275, 0.0460, 0.0480), (0.380, 0.0450, 0.0470), (0.440, 0.0400, 0.0420)], SLEEVE_FOLDS)
    sleeves(m, "cuff", [(0.432, 0.0350, 0.0370), (0.440, 0.0355, 0.0375), (0.478, 0.0320, 0.0345), (0.488, 0.0300, 0.0325)], rows=8)
    legs(m, "sock", BARE_LEG, top=0.60, low=0.13, grow=0.0012, ink=0.6)
    shoes(m, "boot", "sole", tall=0.215, thick=0.034, heel=0.022)
