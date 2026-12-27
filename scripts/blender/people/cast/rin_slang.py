"""Rin: loud and bright. Short wild hair, orange over green, pinned; a printed hoodie with a white hood, shorts, big sneakers."""

import math

import numpy as np

from .. import rig
from ..garments import BARE_LEG, SLEEVE_FOLDS, Sheet, Shell, chest_skin, cord, hands, legs, pelvis, plain, shoes, sleeves
from ..hair import beside, chain_weights, comb, hang, lock, on_head, scalp
from ..head import Face
from ..paint import Ink, bend
from ..shapes import around, curve, rings, smoothstep, tube

NAME = "Rin"
FACE = Face(iris=("#7a1f08", "#ea6a1e", "#ffc45c"), lash="#2b1820", brow="#b8381c", lip="#c4584e", tilt=0.075, open=0.94)
LOOK = {"hair": "#f2501c", "ends": "#1fa87c", "skin": "#ffe8d8", "accent": "#f5d61e"}

COAL, COAL_DEEP, WHITE, YELLOW, GREEN, PINK, BLACK = (Ink.of(v) for v in ("#43464f", "#33353d", "#f6f4f1", "#f5d61e", "#12a577", "#ec2f77", "#26262c"))


def _leaf(c, x, y, angle, size, ink):
    """A fern's frond, as on her sleeves."""
    d = np.array([math.cos(angle), math.sin(angle)])
    n = np.array([-d[1], d[0]])
    p = np.array([x, y], float)
    c.stroke([p, p + d * size], (size * 0.035, 1), ink)
    for k in range(9):
        at = p + d * size * (0.08 + k * 0.10)
        long = size * (0.34 - abs(k - 3.2) * 0.032)
        for s in (1, -1):
            tip = at + (d * 0.75 + n * s) * long * 0.8
            c.fill([at, at + d * size * 0.05 + n * s * long * 0.35, tip, at + d * size * 0.095], ink)


def _jungle(c, w, h, from_y=0.0):
    rng = np.random.default_rng(5)
    for k in range(18):
        x, y = rng.uniform(0, w), h * (from_y + (1 - from_y) * rng.uniform(0.0, 0.62))
        _leaf(c, x, y, rng.uniform(0.7, 2.4), rng.uniform(90, 150), GREEN)
    for k in range(14):
        _leaf(c, rng.uniform(0, w), h * rng.uniform(0.66, 0.98), rng.uniform(-2.4, -0.7), rng.uniform(70, 120), PINK)


def _sleeve(c, w, h):
    c.wash(COAL, lambda x, y: np.ones_like(x))
    _jungle(c, w, h, 0.06)
    # A patch: a shout, in scrawled strokes.
    c.fill([(62, 150), (140, 142), (144, 214), (66, 220)], BLACK)
    for k, x in enumerate((74, 92, 112, 128)):
        c.stroke([(x, 158 + k % 2 * 6), (x + 8, 182), (x - 2, 204)], 6, PINK)


def _body(c, w, h):
    c.wash(COAL, lambda x, y: np.ones_like(x))
    c.wash(COAL_DEEP, lambda x, y: 0.5 * smoothstep(0.6, 1.0, y / h))
    for s in (0, 1):
        at = lambda d: s * w + (1 - 2 * s) * d  # noqa: B023, E731
        c.stroke([(at(5), 0), (at(5), h)], 11, YELLOW)
        for y in range(2, h, 7):
            c.stroke([(at(1), y), (at(6), y)], 2.6, Ink.of("#b89c10"))
        c.stroke([(at(92), h * 0.66), (at(70), h * 0.88)], 10, YELLOW)
        for k in range(4):
            _leaf(c, at(150 + k * 26), h * 1.02, -1.9 + 0.3 * k * (1 - 2 * s), 96, PINK)


def _tee(c, w, h):
    c.wash(WHITE, lambda x, y: np.ones_like(x))
    for x0 in (0, w):
        for k in range(-3, 4):
            x = x0 + k * 17
            c.stroke([(x - 5, 104), (x, 132), (x + 5, 106)], 6, PINK)
            c.stroke([(x - 5, 104), (x, 132), (x + 5, 106)], 2, Ink.of("#3f7fb8"))
        rng = np.random.default_rng(3)
        for _ in range(34):
            x, y = x0 + rng.uniform(-58, 58), rng.uniform(146, 230)
            c.dot(x, y, rng.uniform(3, 9), (PINK, Ink.of("#3f7fb8"), BLACK, Ink.of("#f2b8c6"))[int(rng.integers(0, 4))])


def _rib(ink, deep):
    def paint(c, w, h):
        c.wash(ink, lambda x, y: np.ones_like(x))
        c.wash(deep, lambda x, y: 0.8 * (np.sin(x * 2 * np.pi / 9) > 0.2))

    return paint


def _shorts(c, w, h):
    c.wash(BLACK, lambda x, y: np.ones_like(x))
    for x in (w * 0.25, w * 0.75):
        c.stroke([(x, 0), (x, h)], 7, Ink.of("#3c3d46"))


def _sneaker(c, w, h):
    c.wash(PINK, lambda x, y: np.ones_like(x))
    c.fill(bend([(w * 0.28, -9), (w * 0.36, h * 0.5), (w * 0.30, h + 9), (w * 0.70, h + 9), (w * 0.64, h * 0.5), (w * 0.72, -9)], closed=True), GREEN)
    for x in (0, w):
        c.fill([(x - 26, -9), (x + 26, -9), (x + 22, h * 0.55), (x - 22, h * 0.55)], WHITE)
        for y in range(12, int(h * 0.55), 15):
            c.stroke([(x - 20, y), (x + 20, y + 6)], 5, YELLOW)
        c.fill(bend([(x - 60, h + 9), (x - 44, h * 0.70), (x, h * 0.60), (x + 44, h * 0.70), (x + 60, h + 9)], closed=True), WHITE)


SHEET = Sheet(
    {
        "hoodie": (860, 470, _body), "sleeve": (400, 540, _sleeve), "cuff": (240, 66, _rib(GREEN, Ink.of("#0c7d5a"))), "band": (860, 66, _rib(COAL, COAL_DEEP)), "tee": (680, 440, _tee), "hood": (560, 200, plain(WHITE, Ink.of("#cfd0dc"))),
        "shorts": (640, 260, _shorts), "cuffs": (400, 130, _shorts), "sneaker": (320, 150, _sneaker), "sock": (260, 120, _rib(WHITE, Ink.of("#d5d5dd"))),
    },
    {"black": BLACK, "white": WHITE, "yellow": YELLOW, "green": GREEN, "pink": PINK, "ink": Ink.of("#2a2a33"), "sole": Ink.of("#fbf8f4"), "purple": Ink.of("#8f3fa0")},
)
atlas, paint_cloth = SHEET.atlas, SHEET.paint


def hair(m):
    scalp(m, [(0, 50), (20, 54), (48, 80), (78, 97), (108, 128), (140, 142), (180, 146)])
    crown = lambda turn: on_head(turn * 0.15, 6, 0.008)  # noqa: E731

    def fall(turn, lift, low, out):
        t = turn if turn < 180 else turn - 360
        return [crown(t), on_head(turn, 28, lift * 1.1), on_head(turn, 58, lift * 1.3), on_head(turn, 84, lift * 1.3), beside(turn, 0.104 + out, 0.118 + out, low + 0.030), beside(turn, 0.108 + out * 1.6, 0.118 + out * 1.6, low)]

    turns = (70, 100, 132, 164, 196, 228, 260, 290)
    u = np.linspace(0, 1, len(turns))
    chains = []
    for k, (x, turn) in enumerate(((0.05, 80), (0.27, 132), (0.5, 180), (0.73, 228), (0.95, 280))):
        name = f"back{'ABCDE'[k]}"
        hang(m, name, fall(turn, 0.018, 1.476, 0.002), 2, 0.62)
        chains.append((x, [f"{name}{j}" for j in range(2)]))
    # The undercut, green; then orange over it, shorter and wilder each time.
    comb(m, [(x, fall(t, 0.006, 1.470, 0.000)) for x, t in zip(u, turns)], 13, split=0.62, points=3, bulge=0.006, tip=2.2, shade=0.44, chains=chains, start=0.62, seed=3, uneven=0.14, sway=1.0)
    comb(m, [(x, fall(t, 0.018, 1.528, 0.014)) for x, t in zip(u, turns)], 12, split=0.52, points=3, bulge=0.011, chains=chains, start=0.66, seed=5, uneven=0.22, sway=1.2)
    comb(m, [(x, fall(t, 0.032, 1.590, 0.026)) for x, t in zip(u, turns)], 11, split=0.44, points=3, bulge=0.013, seed=8, uneven=0.30, sway=1.4)
    # Spikes, all over.
    rng = np.random.default_rng(9)
    for k in range(120):
        turn = rng.uniform(-180, 180)
        d = rng.uniform(4, 34 if abs(turn) < 50 else 92)
        swerve = rng.uniform(-16, 16)
        lock(m, [on_head(turn, d, 0.018), on_head(turn + swerve * 0.4, d + 13, 0.034), on_head(turn + swerve, d + 25, 0.050 + rng.uniform(0, 0.014))], rng.uniform(0.009, 0.015), 0.0065, root=0.8, sharp=1.7, rows=10, ink=0.6)
    # Before the ears, green.
    for s, name in ((1, "L"), (-1, "R")):
        path = [on_head(60 * s, 46, 0.018), (0.0940 * s, -0.050, 1.600), (0.0960 * s, -0.058, 1.545), (0.0880 * s, -0.068, 1.522), (0.0920 * s, -0.078, 1.506)]
        hang(m, f"side{name}", path, 2, 0.5)
        for dx, w in ((0, 0.0140), (0.010, 0.0120)):
            lock(m, [np.array(p) + (dx * s, dx * 1.8, 0) for p in path], w, 0.0070, bones=lambda t, n=name: chain_weights(t, [f"side{n}{k}" for k in range(2)], 0.5), tip=2.0, sharp=2.0)
    # The fringe: short, choppy, swept to her left.
    fringe = [(u, [crown(turn), on_head(turn - 6, 30, 0.034), on_head(turn, 56, 0.028), p, tip]) for u, turn, p, tip in ((0, -70, (-0.0920, -0.0700, 1.612), (-0.0930, -0.0800, 1.5560)), (0.25, -40, (-0.0580, -0.1110, 1.620), (-0.0540, -0.1110, 1.5760)), (0.5, -8, (-0.0080, -0.1260, 1.622), (0.0040, -0.1220, 1.5800)), (0.75, 30, (0.0500, -0.1150, 1.618), (0.0620, -0.1090, 1.5720)), (1, 66, (0.0920, -0.0740, 1.608), (0.0970, -0.0800, 1.5460)))]
    hang(m, "fringeM", fringe[2][1], 2, 0.6)
    M = ["fringeM0", "fringeM1"]
    comb(m, [(u, [np.array(p) + (0, 0.005, 0) for p in g]) for u, g in fringe], 9, split=0.74, points=2, bulge=0.005, shade=0.38, seed=44, uneven=0.10, ink=0.5)
    comb(m, fringe, 9, split=0.62, points=2, bulge=0.009, chains=[(0, M), (1, M)], start=0.6, seed=24, uneven=0.20, sway=1.1, rows=26)
    # Pins: two on each side, crossed.
    for s in (1, -1):
        for k, ink in enumerate(("purple", "green")):
            a, b = np.array((0.0700 * s, -0.1040, 1.6080 - k * 0.016)), np.array((0.0960 * s, -0.0800, 1.6200 - k * 0.016))
            q = np.linspace(0, 1, 6)[:, None]
            m.add("cloth", tube(a + (b - a) * q, np.tile((0.0040, 0.0022, 0.0022), (6, 1)), around(10), front=(0.5 * s, -1, 0)), (ink, 0.5, 0.5), "head", caps=(True, True), ink=0.5)


def dress(m):
    hands(m, glove="ink")
    chest_skin(m)
    legs(m, None, BARE_LEG)
    Shell([(1.4020, 0.0155, 0.0850, 0.0500, 0.0640), (1.3880, 0.0140, 0.1060, 0.0630, 0.0740), (1.3640, 0.0110, 0.1230, 0.0800, 0.0840), (1.3250, 0.0080, 0.1320, 0.0970, 0.0900), (1.2600, 0.0060, 0.1300, 0.1040, 0.0890), (1.1400, 0.0080, 0.1200, 0.0960, 0.0860), (1.0300, 0.0090, 0.1220, 0.0930, 0.0940)]).add(m, "tee", hem=False, ink=0.7)
    pelvis(m, "shorts", grow=0.004)
    legs(m, "cuffs", [(0.9300, 0.0720, 0.0040, 0.0760, 0.0900, 0.1060), (0.8600, 0.0790, 0.0060, 0.0820, 0.0920, 0.1080), (0.7650, 0.0820, 0.0060, 0.0860, 0.0920, 0.0980)], rows=14, hem=True)
    # The hoodie: big, half open.
    gap = [(1.44, 0.62), (1.36, 0.46), (1.22, 0.26), (1.08, 0.05), (1.00, 0.02)]
    Shell([(1.4340, 0.0170, 0.0640, 0.0560, 0.0620), (1.4200, 0.0155, 0.0960, 0.0680, 0.0780), (1.4020, 0.0130, 0.1310, 0.0860, 0.0950), (1.3640, 0.0090, 0.1540, 0.1060, 0.1100), (1.2900, 0.0070, 0.1600, 0.1210, 0.1160), (1.1900, 0.0070, 0.1600, 0.1220, 0.1190), (1.0900, 0.0080, 0.1620, 0.1210, 0.1230), (1.0100, 0.0090, 0.1600, 0.1170, 0.1220), (0.9850, 0.0090, 0.1480, 0.1060, 0.1130)], gap=gap).add(
        m, "hoodie", creases=((0.88, 0.05, 0.0065, 1.9, 0.05), (0.90, 0.045, 0.0065, 4.4, -0.05), (0.72, 0.05, 0.0050, 2.2, 0.10), (0.72, 0.05, 0.0050, 4.1, -0.10), (0.95, 0.03, 0.0045, 3.14, 0.02)), hem=False)
    Shell([(0.9900, 0.0090, 0.1470, 0.1050, 0.1120), (0.9750, 0.0090, 0.1520, 0.1090, 0.1170), (0.9350, 0.0080, 0.1530, 0.1080, 0.1190)], rows=8).add(m, "band", bones="hips")
    sleeves(m, "sleeve", [(-0.050, 0.030, 0.038), (-0.020, 0.051, 0.057), (0.020, 0.0600, 0.0650), (0.120, 0.0650, 0.0680), (0.215, 0.0680, 0.0700), (0.300, 0.0710, 0.0730), (0.390, 0.0700, 0.0720), (0.435, 0.0560, 0.0580), (0.450, 0.0440, 0.0460)], tuple((at, w, h * 1.8, a, b) for at, w, h, a, b in SLEEVE_FOLDS))
    sleeves(m, "cuff", [(0.442, 0.0400, 0.0420), (0.452, 0.0420, 0.0440), (0.484, 0.0385, 0.0410), (0.494, 0.0350, 0.0375)], rows=8)
    _hood(m)
    legs(m, "sock", BARE_LEG, top=0.190, low=0.105, grow=0.0035, rows=10)
    shoes(m, "sneaker", "sole", collar=0.128, wide=0.006, thick=0.040)


def _hood(m):
    """Down, lying on the shoulders, white; its cords hang in front."""
    a = np.linspace(0.62, math.tau - 0.62, 41)
    back = 0.5 - 0.5 * np.cos(a)
    rows = []
    for out, high in ((0.062, 1.452), (0.078, 1.474), (0.104, 1.474), (0.124, 1.444), (0.128, 1.410), (0.112, 1.392)):
        deep = out * (0.86 + 0.42 * back)
        z = high - 0.050 * np.clip(np.cos(a), 0, 1) ** 1.5 - 0.010 * back - 0.055 * back * smoothstep(0.10, 0.128, out)
        rows.append(np.stack([np.sin(a) * out * (1 - 0.10 * back), 0.020 - np.cos(a) * deep, z], -1))
    p = np.array(rows)
    m.add("cloth", p, ("hood", np.broadcast_to(np.linspace(0, 1, 41), p.shape[:2]), np.broadcast_to(np.linspace(0, 1, 6)[:, None], p.shape[:2])), {"chest": 0.75, "neck": 0.25}, ink=0.9)
    for s, k in rig.SIDES:
        path = [(0.060 * k, -0.098, 1.395), (0.070 * k, -0.128, 1.340), (0.070 * k, -0.136, 1.260), (0.066 * k, -0.136, 1.170)]
        name = f"cord{s}"
        m.chains[name] = ("chest", [np.array(q) for q in path[:-1]])
        cord(m, "yellow", path, 0.0030, lambda t, n=name: chain_weights(t, [f"{n}{j}" for j in range(3)], 0.0, root=f"{n}0"))
