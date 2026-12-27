"""The main character: for whom words are bonds. Her outfit is in ../outfit.py, what is painted on it in ../cloth.py."""

import math

import numpy as np

from .. import cloth, outfit
from ..hair import beside, chain_weights, comb, hang, lock, on_head, rope, scalp, wisp
from ..head import Face
from ..shapes import around, curve, rings, smoothstep, tube

NAME = "hero"
FACE = Face(iris=("#262a70", "#3f6fd0", "#86e4f0"), brow="#3a4378", tilt=0.040, open=0.92)
#: What the game's shader needs of her (cast.json).
LOOK = {"hair": "#3a4780", "ends": "#5c9fdd", "skin": "#ffe6da"}

PIECES, SWATCHES, SIZE_PX = cloth.PIECES, cloth.SWATCHES, (cloth.WIDTH, cloth.HEIGHT)
paint_cloth = cloth.paint_cloth
atlas = cloth.atlas

PART = -18
TIE = np.array([0.0, 0.134, 1.600])


def hair(m):
    scalp(m, [(0, 54), (20, 57), (48, 82), (78, 97), (108, 124), (180, 132)])
    _back(m)
    _sides(m)
    _fringe(m)
    _tail(m)
    _clip(m)


def _back(m):
    crown = lambda turn: on_head(PART + (turn - PART) * 0.25, 7, 0.004)  # noqa: E731
    #: Down the back of the head, and hanging from there: how far out, how low, the ends turned out.
    def fall(turn, lift, low, flick, out=0.0):
        return [crown(turn), on_head(turn, 30, lift), on_head(turn, 62, lift * 1.2), on_head(turn, 90, lift), beside(turn, 0.0915 + out, 0.108 + out, low + (1.552 - low) * 0.45), beside(turn, 0.0900 + out + flick, 0.102 + out + flick, low)]

    turns = (74, 100, 132, 164, 196, 228, 260, 286)
    u = np.linspace(0, 1, len(turns))
    names = {}
    for k, (turn, name) in enumerate(((84, "backA"), (132, "backB"), (180, "backC"), (228, "backD"), (276, "backE"))):
        hang(m, name, fall(turn, 0.012, 1.455, 0.012), 3, 0.60)
        names[name] = [f"{name}{j}" for j in range(3)]
    chains = [(x, names[n]) for x, n in ((0.05, "backA"), (0.27, "backB"), (0.5, "backC"), (0.73, "backD"), (0.95, "backE"))]
    # The under layer, longest, in the second colour; then two over it, each shorter.
    comb(m, [(x, fall(t, 0.009, 1.436, 0.008)) for x, t in zip(u, turns)], 8, split=0.70, points=2, bulge=0.008, tip=0.85, shade=0.42, chains=chains, start=0.60, seed=3, uneven=0.10)
    comb(m, [(x, fall(t, 0.014, 1.478, 0.014, 0.006)) for x, t in zip(u, turns)], 8, split=0.68, points=2, bulge=0.010, tip=0.45, shade=0.47, chains=chains, start=0.62, seed=5, uneven=0.14, sway=0.8)
    comb(m, [(x, fall(t, 0.019, 1.530, 0.018, 0.010)) for x, t in zip(u, turns)], 7, split=0.66, points=3, bulge=0.012, tip=0.12, chains=chains, start=0.72, seed=8, uneven=0.20, sway=0.9)
    # A few that stand off.
    for turn, d, swerve in ((70, 46, 8), (118, 34, -10), (158, 52, 10), (205, 36, -8), (246, 50, 10), (292, 44, -8)):
        wisp(m, [on_head(turn, d, 0.022), on_head(turn + swerve * 0.5, d + 22, 0.030), on_head(turn + swerve, d + 40, 0.034), on_head(turn + swerve * 1.8, d + 54, 0.036)], 0.0030)


def _sides(m):
    for s, name in ((1, "L"), (-1, "R")):
        # A long lock before each ear: out over the cheek, in at the jaw, and away to the front.
        inner = [on_head(PART + 10 * s, 12, 0.006), on_head(44 * s, 48, 0.014), (0.0810 * s, -0.068, 1.604), (0.0795 * s, -0.074, 1.548), (0.0700 * s, -0.080, 1.490), (0.0660 * s, -0.090, 1.436), (0.0790 * s, -0.098, 1.396)]
        outer = [on_head(PART + 20 * s, 12, 0.006), on_head(72 * s, 56, 0.016), (0.0950 * s, -0.020, 1.600), (0.0965 * s, -0.026, 1.540), (0.0880 * s, -0.044, 1.478), (0.0810 * s, -0.064, 1.424), (0.0890 * s, -0.080, 1.384)]
        guides = [(0, inner), (0.5, [(np.array(a) + b) / 2 + (0.003 * s, -0.002, 0) for a, b in zip(inner, outer)]), (1, outer)]
        hang(m, f"side{name}", guides[1][1], 4, 0.38)
        chains = [(0.0, [f"side{name}{k}" for k in range(4)]), (1.0, [f"side{name}{k}" for k in range(4)])]
        if s < 0:
            # Across from its left to its right, as every comb: the outside is out.
            guides = [(1 - u, g) for u, g in reversed(guides)]
        comb(m, guides, 2, split=0.62, points=2, bulge=0.010, tip=0.75, chains=chains, start=0.38, seed=11 + s, uneven=0.22, sway=0.7, rows=30)
        back = [on_head(100 * s, 40, 0.016), (0.0990 * s, 0.020, 1.596), (0.1010 * s, 0.014, 1.540), (0.0960 * s, -0.004, 1.480), (0.1000 * s, -0.016, 1.446)]
        lock(m, back, 0.0190, 0.0070, bones=lambda t, n=name: chain_weights(t, [f"side{n}{k}" for k in range(4)], 0.5), tip=0.5, sharp=2.2)
        wisp(m, [on_head(52 * s, 52, 0.018), (0.0840 * s, -0.078, 1.590), (0.0830 * s, -0.084, 1.530), (0.0740 * s, -0.094, 1.480), (0.0820 * s, -0.104, 1.452)], 0.0028, bones=lambda t, n=name: chain_weights(t, [f"side{n}{k}" for k in range(4)], 0.4), tip=0.4)


def _fringe(m):
    root = lambda turn: on_head(PART + (turn - PART) * 0.18, 10, 0.006)  # noqa: E731
    fall = lambda turn, down, lift, p, tip: [root(turn), on_head(turn, 34, lift), on_head(turn, down, lift), p, tip]  # noqa: E731
    # Swept from the parting to her left, over that eye and past it; on the right shorter, its inner end over the other.
    left = [
        (0.00, fall(-16, 58, 0.012, (-0.0120, -0.1235, 1.616), (0.0080, -0.1170, 1.5270))),
        (0.25, fall(4, 58, 0.013, (0.0120, -0.1240, 1.613), (0.0360, -0.1130, 1.5180))),
        (0.50, fall(26, 58, 0.014, (0.0410, -0.1160, 1.608), (0.0640, -0.1010, 1.5090))),
        (0.76, fall(48, 58, 0.014, (0.0690, -0.0970, 1.603), (0.0820, -0.0860, 1.5020))),
        (1.00, fall(70, 58, 0.014, (0.0885, -0.0700, 1.596), (0.0870, -0.0740, 1.4980))),
    ]
    right = [
        (0.00, fall(-72, 58, 0.014, (-0.0885, -0.0700, 1.596), (-0.0870, -0.0740, 1.5000))),
        (0.30, fall(-54, 58, 0.014, (-0.0730, -0.0930, 1.604), (-0.0800, -0.0880, 1.5080))),
        (0.66, fall(-36, 58, 0.013, (-0.0500, -0.1120, 1.610), (-0.0600, -0.1040, 1.5200))),
        (1.00, fall(-8, 58, 0.0115, (-0.0200, -0.1220, 1.616), (-0.0370, -0.1130, 1.5330))),
    ]
    # Under it, shorter and in shadow, from side to side.
    under = [(u, [on_head(turn * 0.4, 12, 0.006), on_head(turn, 34, 0.010), on_head(turn, 60, 0.010), p, tip]) for u, turn, p, tip in ((0, -66, (-0.0860, -0.0790, 1.604), (-0.0860, -0.0860, 1.5400)), (0.25, -34, (-0.0500, -0.1100, 1.620), (-0.0540, -0.1080, 1.5760)), (0.5, 0, (-0.0020, -0.1200, 1.624), (-0.0040, -0.1160, 1.5800)), (0.75, 34, (0.0500, -0.1100, 1.620), (0.0520, -0.1090, 1.5720)), (1, 66, (0.0860, -0.0790, 1.604), (0.0870, -0.0860, 1.5380)))]
    comb(m, under, 7, split=0.72, points=2, bulge=0.005, shade=0.36, seed=50, uneven=0.10, sway=0.6, ink=0.5)
    hang(m, "fringeM", left[1][1], 2, 0.55)
    hang(m, "fringeL", left[3][1], 2, 0.55)
    hang(m, "fringeR", right[1][1], 2, 0.55)
    M, L, R = (["fringe" + k + str(j) for j in range(2)] for k in "MLR")
    comb(m, left, 6, split=0.60, points=2, bulge=0.0080, chains=[(0.1, M), (0.8, L)], start=0.55, seed=21, uneven=0.13, sway=1.0, rows=28, columns=6)
    comb(m, right, 4, split=0.60, points=2, bulge=0.0080, chains=[(0.0, R), (0.95, M)], start=0.55, seed=34, uneven=0.13, sway=1.0, rows=28, columns=6)
    # Fine hairs over them, crossing.
    for turn, a, b, bones in ((2, (0.020, -0.127, 1.620), (0.0320, -0.1210, 1.5560), M), (20, (0.022, -0.127, 1.622), (0.0050, -0.1220, 1.5650), M), (44, (0.074, -0.102, 1.612), (0.0640, -0.1080, 1.5500), L), (-30, (-0.036, -0.123, 1.622), (-0.0200, -0.1190, 1.5660), M), (-48, (-0.072, -0.103, 1.615), (-0.0840, -0.1000, 1.5420), R)):
        wisp(m, [root(turn), on_head(turn, 36, 0.024), on_head(turn, 58, 0.024), a, b], 0.0026, bones=lambda t, n=bones: chain_weights(t, n, 0.55))
    # The lock at the crown that won't lie down.
    lock(m, [on_head(-10, 8, 0.012), on_head(-30, 14, 0.034), (-0.020, -0.030, 1.752), (-0.040, -0.050, 1.746)], 0.0070, 0.0032, root=0.8, sharp=1.7)


def _tail(m):
    path = [(0, 0.134, 1.600), (0, 0.176, 1.560), (0, 0.196, 1.480), (0, 0.198, 1.380), (0, 0.190, 1.280), (0, 0.186, 1.180), (0, 0.192, 1.090), (0, 0.206, 1.020)]
    hang(m, "tail", path, 7, 0.0)
    names = [f"tail{k}" for k in range(7)]

    def bones(t):
        at = np.clip(t, 0, 1) * 7
        return {n: (smoothstep(k - 1, k, at) if k else np.ones_like(at)) - (smoothstep(k, k + 1, at) if k < 6 else 0) for k, n in enumerate(names)}

    spine = np.array(path, float)
    fan = np.array([0.2, 0.8, 1.15, 1.2, 1.1, 0.95, 0.7, 0.4])[:, None]
    rng = np.random.default_rng(4)
    for k, (dx, dy, end, width) in enumerate(((0, 0.013, 1.0, 0.0230), (0.015, 0.007, 0.95, 0.0190), (-0.015, 0.007, 0.92, 0.0190), (0.024, -0.003, 0.84, 0.0150), (-0.024, -0.003, 0.88, 0.0150), (0.007, -0.011, 0.98, 0.0180), (-0.009, -0.010, 0.80, 0.0160))):
        wave = np.sin(np.linspace(0, 1, 8) * 5 + k)[:, None] * (0.006, 0.002, 0) * np.linspace(0, 1, 8)[:, None]
        p = spine + fan * (dx, dy, 0) + wave
        lock(m, p[:1] + (p - p[:1]) * end, width, 0.0115, outward=(dx * 16, 1, 0.1), bones=lambda t, e=end: bones(t * e), tip=0.95, rows=30, round_to=np.array([0, 0.02, 1.35]), sharp=2.2, soft=0.35)
    for _ in range(6):
        dx, dy, end = rng.uniform(-0.034, 0.034), rng.uniform(-0.008, 0.022), rng.uniform(0.6, 1.04)
        p = spine + fan * (dx, dy, 0)
        wisp(m, p[:1] + (p - p[:1]) * end, 0.0030, bones=lambda t, e=end: bones(np.minimum(1, t * e)), tip=0.9, outward=(dx * 16, 1, 0.1))
    # Hair drawn back into the tie, and the cord round it, knotted in two loops.
    for turn, d in ((140, 66), (220, 66), (116, 92), (244, 92), (180, 52), (160, 96), (200, 96)):
        lock(m, [on_head(turn, d - 30, 0.024), on_head(turn * 0.5 + 90, d, 0.031), TIE + (0, 0.006, 0)], 0.0230, 0.0085, root=0.7, sharp=6)
    for k in range(3):
        ring = np.linspace(0, math.tau, 19)
        at = TIE + (0, 0.012 + k * 0.0075, -0.006 - k * 0.0075)
        m.add("cloth", rope(np.stack([np.cos(ring) * 0.0195, np.sin(ring) * 0.0135, np.sin(ring) * 0.0135], -1) + at, 0.0044), ("glow", 0.5, 0.5), "tail0", ink=0.6)
    for s, side in ((1, "L"), (-1, "R")):
        loop = curve(TIE + np.array([(0.004 * s, 0.024, -0.006), (0.034 * s, 0.032, 0.020), (0.058 * s, 0.032, 0.006), (0.048 * s, 0.034, -0.020), (0.006 * s, 0.026, -0.010)]), 22)
        m.add("cloth", rope(loop, 0.0044), ("glow", 0.5, 0.5), "tail0", ink=0.6)
        name = f"cord{side}"
        ends = TIE + np.array([(0.012 * s, 0.014, -0.012), (0.040 * s, 0.046, -0.070), (0.048 * s, 0.060, -0.150), (0.050 * s, 0.062, -0.230)])
        m.chains[name] = ("tail0", list(ends[:-1]))
        at = np.linspace(0, 1, 20) * 3
        weights = {f"{name}{k}": ((smoothstep(k - 1, k, at) if k else np.ones(20)) - (smoothstep(k, k + 1, at) if k < 2 else 0))[:, None] for k in range(3)}
        p = curve(ends, 20)
        m.add("cloth", rope(p, 0.0038), ("glow", 0.5, 0.5), weights, ink=0.6)
        x, y, z = p[-1]
        a = around(14)
        m.add("cloth", rings([(x, y, z + 0.010, 0.003, 0.003, 0.003), (x, y, z + 0.006, 0.0075, 0.0075, 0.0075), (x, y, z - 0.004, 0.0075, 0.0075, 0.0075), (x, y, z - 0.008, 0.004, 0.004, 0.004)], a), ("gold", 0.5, 0.5), f"{name}2", ink=0.6, caps=(True, True))
        m.add("cloth", rings([(x, y, z - 0.006, 0.004, 0.004, 0.004), (x, y, z - 0.020, 0.0085, 0.0085, 0.0085), (x, y, z - 0.055, 0.0095, 0.0095, 0.0095), (x, y, z - 0.060, 0.002, 0.002, 0.002)], a), ("accent", 0.5, 0.5), f"{name}2", ink=0.7, caps=(True, True))


def _clip(m):
    """The bracket 「 that begins what someone says, in gold, in the fringe over her left temple."""
    corner = np.array([0.0795, -0.0935, 1.6290])
    for end in ((0.0530, -0.1150, 1.6340), (0.0855, -0.0890, 1.5930)):
        path = np.linspace(corner + (0, 0, 0.002), np.array(end), 4)
        m.add("cloth", tube(path, np.full((4, 3), 0.0044), around(4, math.pi / 4, math.pi / 4 + math.tau), front=(1, -1, 0)), ("gold", 0.5, 0.5), "fringeL0", ink=0.6, caps=(True, True))


def dress(m):
    outfit.add_outfit(m)
    m.chains.update({name: ("hips", joints) for name, joints in outfit.coat_chains().items()})
