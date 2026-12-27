"""Yui: a detective of characters. A sharp dark bob, half-closed violet eyes; a long teal coat over a waistcoat and tie, white gloves."""

import math

import numpy as np

from .. import rig
from ..cloth import stitched
from ..garments import SLEEVE_FOLDS, TROUSERS, TROUSER_FOLDS, Sheet, Shell, block, disc, hands, legs, pelvis, plain, shoes, sleeves, tails
from ..hair import beside, comb, hang, on_head, scalp, wisp
from ..head import Face
from ..paint import Ink
from ..rig import SHOULDER
from ..shapes import around, rings, smoothstep, tube

NAME = "Yui"
FACE = Face(iris=("#3a1a78", "#7e4fd0", "#c9a6ff"), lash="#141a26", brow="#143641", lip="#b85d66", tilt=0.095, open=0.58)
LOOK = {"hair": "#0f3d4c", "ends": "#17586a", "skin": "#ffefe8", "accent": "#1289a0"}

COAT, COAT_DEEP, LAPEL, VEST, STRIPE, SHIRT, TIE, DARK = (Ink.of(v) for v in ("#5a7478", "#415a5f", "#0f6f82", "#35545a", "#b9bcc8", "#f5f5f7", "#14707f", "#223438"))
SILVER = Ink.of("#c8ccd2", metal=1)


def _coat(c, w, h):
    c.wash(COAT, lambda x, y: np.ones_like(x))
    c.stroke([(w / 2, 60), (w / 2, h)], 2.4, COAT_DEEP)
    for x in (w * 0.26, w * 0.74):
        c.stroke([(x, 120), (x, h)], 2.4, COAT_DEEP)
    for s in (0, 1):
        stitched(c, [(abs(s * w - 9), 0), (abs(s * w - 9), h)], COAT_DEEP)


def _low(c, w, h):
    c.wash(COAT, lambda x, y: np.ones_like(x))
    c.wash(COAT_DEEP, lambda x, y: 0.5 * smoothstep(0.55, 1.0, y / h))
    c.stroke([(w / 2, 0), (w / 2, h)], 3, COAT_DEEP)
    c.stroke([(0, h - 16), (w, h - 16)], 2.4, COAT_DEEP)
    for s in (0, 1):
        at = lambda d: s * w + (1 - 2 * s) * d  # noqa: B023, E731
        stitched(c, [(at(12), 0), (at(12), h)], COAT_DEEP)
        for y in (70, 190, 310):
            c.dot(at(34), y, 7, SILVER)
        c.fill([(at(170), 70), (at(262), 92), (at(260), 112), (at(168), 92)], COAT_DEEP)


def _vest(c, w, h):
    c.wash(VEST, lambda x, y: np.ones_like(x))
    for x0 in (0, w):
        c.stroke([(x0, 0), (x0, h)], 3, DARK)
        for y in range(70, h, 52):
            c.dot(x0 + (9 if x0 == 0 else -9), y, 5.4, SILVER)
    for x in (92, w - 92):
        c.stroke([(x - 34, h * 0.70), (x + 34, h * 0.66)], 5, DARK)


def _shirt(c, w, h):
    c.wash(SHIRT, lambda x, y: np.ones_like(x))
    for x in np.arange(5, w, 11):
        c.stroke([(x, 0), (x, h)], 1.8, STRIPE)


def _trousers(c, w, h):
    c.wash(VEST, lambda x, y: np.ones_like(x))
    for x in (1, w - 1):
        c.stroke([(x, 0), (x, h)], 3, Ink.of("#4a6c72"))
    c.stroke([(w / 4, 0), (w / 4, h)], 2.4, DARK)


SHEET = Sheet(
    {
        "coat": (860, 400, _coat), "low": (1000, 660, _low), "sleeve": (340, 500, plain(COAT, COAT_DEEP)), "cuff": (280, 80, plain(COAT_DEEP)), "vest": (680, 330, _vest), "shirt": (680, 420, _shirt), "trousers": (380, 860, _trousers),
        "lapel": (120, 260, plain(LAPEL, Ink.of("#0a5362"))), "shoe": (300, 130, plain(Ink.of("#2a2a30"), Ink.of("#17171c"))),
    },
    {"dark": DARK, "teal": LAPEL, "tie": TIE, "white": Ink.of("#fafafc"), "shirtplain": SHIRT, "silver": SILVER, "fringe": Ink.of("#123b44"), "trouser": VEST, "sole": Ink.of("#141418"), "coatplain": COAT},
)
atlas, paint_cloth = SHEET.atlas, SHEET.paint


def hair(m):
    scalp(m, [(0, 61), (20, 65), (48, 91), (78, 99), (108, 122), (180, 128)], lift=0.002)
    crown = lambda turn: on_head(turn * 0.15, 6, 0.006)  # noqa: E731

    def fall(turn, lift, low, out=0.0, in_=0.0):
        t = turn if turn < 180 else turn - 360
        return [crown(t), on_head(turn, 30, lift), on_head(turn, 62, lift * 1.3), on_head(turn, 90, lift * 1.5), beside(turn, 0.112 + out, 0.120 + out, low + (1.560 - low) * 0.45), beside(turn, 0.116 + out - in_, 0.118 + out - in_, low)]

    turns = (56, 84, 116, 148, 180, 212, 244, 276, 304)
    u = np.linspace(0, 1, len(turns))
    #: Cut at a slant: longer to the front.
    low = lambda turn: 1.452 + 0.022 * (0.5 - 0.5 * math.cos(math.radians(turn))) + 0.004  # noqa: E731
    chains = []
    for k, (x, turn) in enumerate(((0.03, 66), (0.27, 120), (0.5, 180), (0.73, 240), (0.97, 294))):
        name = f"back{'ABCDE'[k]}"
        hang(m, name, fall(turn, 0.014, low(turn)), 3, 0.56)
        chains.append((x, [f"{name}{j}" for j in range(3)]))
    comb(m, [(x, fall(t, 0.006, low(t) - 0.006, -0.008)) for x, t in zip(u, turns)], 14, split=0.88, points=1, bulge=0.004, shade=0.38, chains=chains, start=0.56, seed=3, uneven=0.03)
    comb(m, [(x, fall(t, 0.014, low(t), 0.006, -0.004)) for x, t in zip(u, turns)], 13, split=0.84, points=2, bulge=0.007, tip=0.6, chains=chains, start=0.56, seed=5, uneven=0.045, sway=0.4, rows=30)
    comb(m, [(x, fall(t, 0.020, low(t) + 0.018, 0.010, -0.006)) for x, t in zip(u, turns)], 9, split=0.80, points=3, bulge=0.009, tip=0.2, chains=chains, start=0.60, seed=8, uneven=0.10, sway=0.5, rows=30)
    fringe = [(u, [crown(turn), on_head(turn * 0.94, 34, 0.016), on_head(turn, 62, 0.018), p, tip]) for u, turn, p, tip in ((0, -70, (-0.0940, -0.0700, 1.606), (-0.0990, -0.0760, 1.5260)), (0.18, -48, (-0.0700, -0.1010, 1.610), (-0.0740, -0.1020, 1.5660)), (0.4, -16, (-0.0250, -0.1230, 1.612), (-0.0260, -0.1190, 1.5675)), (0.6, 16, (0.0250, -0.1230, 1.612), (0.0260, -0.1190, 1.5675)), (0.82, 48, (0.0700, -0.1010, 1.610), (0.0740, -0.1020, 1.5660)), (1, 70, (0.0940, -0.0700, 1.606), (0.0990, -0.0760, 1.5260)))]
    hang(m, "fringeM", fringe[2][1], 2, 0.62)
    hang(m, "fringeL", fringe[4][1], 2, 0.62)
    hang(m, "fringeR", fringe[1][1], 2, 0.62)
    M, L, R = (["fringe" + k + str(j) for j in range(2)] for k in "MLR")
    comb(m, [(u, [np.array(p) + (0, 0.004, 0) for p in g]) for u, g in fringe], 12, split=0.90, points=1, bulge=0.004, shade=0.36, seed=40, uneven=0.02, sway=0.2, ink=0.5)
    comb(m, fringe, 10, split=0.90, points=2, bulge=0.006, chains=[(0.05, R), (0.5, M), (0.95, L)], start=0.62, seed=22, uneven=0.022, sway=0.25, rows=30, columns=6)
    for turn, d in ((70, 50), (130, 40), (220, 44), (300, 48)):
        wisp(m, [on_head(turn, d, 0.024), on_head(turn + 4, d + 24, 0.036), beside(turn + 6, 0.124, 0.130, 1.520)], 0.0026)


def dress(m):
    hands(m, glove="white", fingers=False)
    # The shirt with its collar, the tie, the waistcoat.
    shirt = Shell([(1.4560, 0.0200, 0.0440, 0.0440, 0.0440), (1.4380, 0.0190, 0.0480, 0.0480, 0.0490), (1.4160, 0.0170, 0.0620, 0.0530, 0.0580), (1.3980, 0.0150, 0.0900, 0.0590, 0.0680), (1.3720, 0.0120, 0.1180, 0.0760, 0.0820), (1.3250, 0.0080, 0.1300, 0.0960, 0.0890), (1.2200, 0.0060, 0.1240, 0.0980, 0.0850), (1.1000, 0.0100, 0.1040, 0.0840, 0.0790)])
    shirt.add(m, "shirt", hem=False, ink=0.6)
    shirt.flap(m, "shirtplain", 1.458, 1.404, [(0, 0.10), (1, 0.62)], [(0, 2.6), (0.35, 1.7), (1, 0.72)], lift=(0.003, 0.006), rows=10, ink=0.6)
    block(m, ("tie", 0.5, 0.5), (0, -0.0395, 1.428), (0.026, 0.014, 0.026), {"chest": 0.7, "neck": 0.3}, tilt=-0.3, ink=0.5)
    z = np.linspace(1.416, 1.205, 12)
    y = shirt.at(np.zeros(12), z, 0.006)[:, 1]
    half = 0.010 + 0.011 * smoothstep(0, 0.7, np.linspace(0, 1, 12))
    m.add("cloth", tube(np.stack([0 * z, y, z], 1), np.stack([half, 0.003 + 0 * z, 0.003 + 0 * z], 1), around(12), front=(0, -1, 0)), ("tie", 0.5, 0.5), rig.torso(np.stack([0 * z, y, z], 1)[:, None]), caps=(True, True), ink=0.5)
    vest = Shell([(1.4050, 0.0160, 0.0860, 0.0600, 0.0690), (1.3720, 0.0120, 0.1230, 0.0810, 0.0860), (1.3250, 0.0080, 0.1340, 0.1000, 0.0930), (1.2200, 0.0060, 0.1290, 0.1030, 0.0900), (1.1000, 0.0095, 0.1110, 0.0890, 0.0850), (1.0300, 0.0095, 0.1150, 0.0910, 0.0900), (0.9850, 0.0085, 0.1300, 0.0970, 0.1040)], gap=[(1.42, 0.85), (1.34, 0.48), (1.22, 0.05), (1.06, 0.02), (0.98, 0.10)])
    vest.add(m, "vest", ink=0.7)
    pelvis(m, "trouser", grow=0.002)
    legs(m, "trousers", TROUSERS, creases=TROUSER_FOLDS, rows=50, hem=True)
    shoes(m, "shoe", "sole", collar=0.118, toe=0.10, thick=0.026, heel=0.012)
    # The coat, open, to the calves.
    gap = [(1.44, 0.70), (1.36, 0.62), (1.22, 0.66), (1.06, 0.72), (1.00, 0.74)]
    coat = Shell([(1.4320, 0.0170, 0.0660, 0.0580, 0.0640), (1.4180, 0.0155, 0.0980, 0.0700, 0.0800), (1.4010, 0.0130, 0.1340, 0.0880, 0.0960), (1.3620, 0.0090, 0.1530, 0.1060, 0.1090), (1.3000, 0.0070, 0.1560, 0.1190, 0.1120), (1.2100, 0.0070, 0.1480, 0.1170, 0.1090), (1.1200, 0.0080, 0.1420, 0.1110, 0.1080), (1.0300, 0.0090, 0.1500, 0.1150, 0.1170)], gap=gap)
    coat.add(m, "coat", creases=((0.80, 0.05, 0.0032, 1.9, 0.05), (0.86, 0.045, 0.0032, 4.4, -0.05)), hem=False)
    coat.flap(m, "lapel", 1.408, 1.130, [(0, 0.66), (0.5, 0.60), (1, 0.69)], [(0, 1.18), (0.22, 1.28), (0.30, 1.06), (0.36, 1.22), (1, 0.74)], lift=(0.005, 0.015), rows=22)

    def low(a, t):
        a, t = np.broadcast_arrays(np.asarray(a, float), np.asarray(t, float))
        s, c = np.sin(a), np.cos(a)
        grow = smoothstep(0, 0.3, t) * 0.030 + 0.072 * t
        wave = 0.014 * t**1.3 * np.sin(a * 5 + 0.6)
        return np.stack([s * (0.150 + grow + wave), 0.009 - c * (np.where(c > 0, 0.115, 0.117) + grow + wave), 1.034 - 0.640 * t], -1)

    tails(m, "low", low, 0.74, chains=9, joints=5, lining=1.0)
    sleeves(m, "sleeve", [(-0.050, 0.030, 0.038), (-0.020, 0.049, 0.055), (0.020, 0.0560, 0.0610), (0.120, 0.0540, 0.0570), (0.215, 0.0500, 0.0520), (0.300, 0.0500, 0.0520), (0.440, 0.0480, 0.0500)], SLEEVE_FOLDS)
    sleeves(m, "cuff", [(0.400, 0.0510, 0.0530), (0.404, 0.0540, 0.0560), (0.466, 0.0540, 0.0560), (0.470, 0.0510, 0.0530)], rows=8)
    sleeves(m, "shirtplain", [(0.460, 0.0300, 0.0330), (0.480, 0.0290, 0.0320), (0.492, 0.0270, 0.0300)], rows=5)
    _collar(m)
    _epaulettes(m)


def _collar(m):
    """Wide, standing behind the neck and falling over the shoulders."""
    a = np.linspace(0.66, math.tau - 0.66, 45)
    back = 0.5 - 0.5 * np.cos(a)
    rows = []
    for out, high, drop in ((0.064, 1.440, 0.0), (0.070, 1.486, 0.010), (0.080, 1.500, 0.022), (0.104, 1.474, 0.030), (0.138, 1.428, 0.036)):
        rows.append(np.stack([np.sin(a) * out * (1 + 0.05 * (1 - back)), 0.018 - np.cos(a) * out * (0.86 + 0.04 * back), high - drop * (1 - back) * 1.4], -1))
    p = np.array(rows)
    m.add("cloth", p, ("teal", 0.5, 0.5), {"chest": 0.8, "neck": 0.2}, ink=0.9)


def _epaulettes(m):
    """A board on each shoulder, and its fringe of cords."""
    rng = np.random.default_rng(2)
    for side, s in rig.SIDES:
        follow = {"shoulder" + side: 0.6, "arm" + side: 0.4}
        for k in range(34):
            a = -1.9 + 3.8 * k / 33
            root = SHOULDER + (0.016 + math.cos(a) * 0.036, math.sin(a) * 0.056 * -1, 0.058 - 0.010 * math.cos(a))
            out = np.array([0.020 * max(0.2, math.cos(a)), -0.016 * math.sin(a), 0])
            p = np.array([root, root + out + (0, 0, -0.010), root + out * 1.3 + (0, 0, -0.040 - rng.uniform(0, 0.010))]) * (s, 1, 1)
            m.add("cloth", tube(p, np.array([(0.0034,) * 3, (0.0036,) * 3, (0.0020,) * 3]), around(6), front=(0.1, -1, 0.1)), ("fringe", 0.5, 0.5), follow, caps=(True, True), ink=0.35)
        at = (SHOULDER + (0.006, 0, 0.060)) * (s, 1, 1)
        block(m, ("fringe", 0.5, 0.5), at, (0.084, 0.104, 0.012), follow, ink=0.6, round_by=0.6)
        disc(m, "silver", at + np.array((-0.030 * s, 0, 0.006)), (0, 0, 1), 0.0080, 0.003, follow)
