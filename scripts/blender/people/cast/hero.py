"""The main character: for whom words are bonds. Her outfit is in ../outfit.py, what is painted on it in ../cloth.py."""

import math

import numpy as np

from .. import cloth, outfit
from ..hair import beside, chain_weights, hang, on_head, over_head, rope, scalp, tress
from ..head import Face
from ..shapes import around, curve, rings, smoothstep, tube, unit

NAME = "hero"
FACE = Face(iris=("#262a70", "#3f6fd0", "#86e4f0"), fleck="#ffe2a0", lash="#1d1a36", brow="#3a4378", tilt=0.040, open=0.92)
#: What the game's shader needs of her (cast.json).
LOOK = {"hair": "#3a4780", "ends": "#5c9fdd", "skin": "#ffe6da"}

PIECES, SWATCHES, SIZE_PX = cloth.PIECES, cloth.SWATCHES, (cloth.WIDTH, cloth.HEIGHT)
paint_cloth = cloth.paint_cloth
atlas = cloth.atlas

PART = -18
#: Where the hair is tied, high at the back, and the way the tail leaves it.
TIED = (180, 50)
TIE = on_head(*TIED, 0.020)
AWAY, UPWARD = np.array([0, 0.82, 0.57]), np.array([0, -0.57, 0.82])


def hair(m):
    scalp(m, [(0, 53), (20, 56), (46, 80), (64, 98), (80, 112), (108, 130), (180, 142)], lift=0.0015)
    _fallen(m)
    _swept(m)
    _sides(m)
    _fringe(m)
    _tail(m)
    _cord(m)
    _clip(m)


def _along(names, start):
    return lambda t: chain_weights(t, names, start)


def _fallen(m):
    """What is too short for the tie: from behind the ears and the nape down to the shoulders, in three layers, turned out at the ends."""
    rng = np.random.default_rng(12)
    chains = []
    for name, turn in (("backA", 100), ("backB", 140), ("backC", 180), ("backD", 220), ("backE", 260)):
        hang(m, name, [on_head(turn, 84, 0.010), beside(turn, 0.098, 0.116, 1.535), beside(turn, 0.106, 0.122, 1.465), beside(turn, 0.124, 0.140, 1.405)], 3, 0.25)
        chains.append((turn, [f"{name}{j}" for j in range(3)]))

    def follows(turn, start):
        at = np.interp(turn, [c[0] for c in chains], np.arange(len(chains)))

        def bones(t):
            out = {}
            for k, (_, names) in enumerate(chains):
                share = max(0.0, 1 - abs(at - k))
                if share > 0:
                    for bone, w in chain_weights(t, names, start).items():
                        out[bone] = out.get(bone, 0) + share * w
            return out

        return bones

    # Close to the neck, all in the second colour; then the long ones; then shorter ones over them, that stand out more.
    for k, turn in enumerate(np.linspace(98, 262, 11)):
        low = 1.418 + rng.uniform(-0.012, 0.012)
        tress(m, [on_head(turn, 84, 0.002), on_head(turn, 104, 0.003), beside(turn, 0.088, 0.100, 1.500), beside(turn, 0.100, 0.112, 1.455), beside(turn + 4 * (-1) ** k, 0.110, 0.122, low)], 0.0200, bones=follows(turn, 0.35), tip=1.0, shade=0.40, sharp=2.4, rows=14, ink=0.5)
    for turn in np.linspace(92, 268, 11):
        swing = (9 if turn > 180 else -9) * rng.uniform(0.3, 1.3)
        low, flick = 1.392 + rng.uniform(-0.026, 0.022), rng.uniform(0.020, 0.042)
        path = [on_head(turn, 72, 0.006), on_head(turn, 94, 0.013), beside(turn, 0.101, 0.119, 1.530), beside(turn + swing * 0.3, 0.105, 0.122, 1.470), beside(turn + swing, 0.116 + flick * 0.5, 0.130 + flick * 0.5, low + 0.028), beside(turn + swing * 2, 0.122 + flick, 0.138 + flick, low + 0.006)]
        tress(m, path, 0.0230 + rng.uniform(-0.002, 0.004), bones=follows(turn, 0.35), tip=0.95, lean=rng.uniform(-0.5, 0.5), forks=((0.40, rng.choice((-1, 1)) * 0.9, 0.50, 0.92),), sharp=2.0)
    for turn in np.linspace(96, 264, 9):
        swing = rng.uniform(-14, 14)
        low, flick = 1.458 + rng.uniform(-0.020, 0.018), rng.uniform(0.028, 0.050)
        path = [on_head(turn, 64, 0.012), on_head(turn, 84, 0.022), beside(turn, 0.109, 0.128, 1.548), beside(turn + swing * 0.5, 0.112 + flick * 0.35, 0.130 + flick * 0.35, low + 0.026), beside(turn + swing * 1.5, 0.112 + flick, 0.130 + flick, low)]
        tress(m, path, 0.0185 + rng.uniform(-0.002, 0.003), bones=follows(turn, 0.45), tip=0.65, lean=rng.uniform(-0.6, 0.6), forks=((0.45, rng.choice((-1, 1)) * 1.0, 0.45, 0.9),))


def _swept(m):
    """From the hairline up and back into the tie, lock over lock, with air under them."""
    # (turn, down), how far off the head, how wide.
    laid = (
        (180, 104, 0.012, 0.024), (160, 102, 0.013, 0.023), (200, 102, 0.013, 0.023), (140, 96, 0.014, 0.023), (220, 96, 0.014, 0.023),
        (122, 86, 0.015, 0.022), (238, 86, 0.015, 0.022), (104, 74, 0.017, 0.022), (256, 74, 0.017, 0.022), (88, 60, 0.019, 0.023), (272, 60, 0.019, 0.023),
        (70, 46, 0.021, 0.023), (290, 46, 0.020, 0.023), (50, 33, 0.021, 0.023), (312, 34, 0.020, 0.023), (24, 24, 0.022, 0.023), (-36, 23, 0.022, 0.023), (-6, 17, 0.025, 0.022),
    )
    rng = np.random.default_rng(3)
    for k, (turn, down, lift, width) in enumerate(laid):
        a = math.radians(turn)
        path = over_head((turn, down), TIED, lift, 0.008 + 0.002 * (k % 3))
        path[-1] = TIE + (0.007 * math.sin(a), 0.002, 0.003 * math.cos(a))
        # Not straight: each sags or lifts a little on its way.
        path[2:5] += np.array([0, 0, 1]) * rng.uniform(-0.002, 0.003)
        tress(m, path, width * 1.25, thick=0.12, root=0.50, end=0.36, full=0.45, sharp=1.3, cup=0.30, tip=0.0, inner=0.7, rows=18)


def _sides(m):
    """Before and over the ears: a long lock that bends in at the jaw and away again, one that curls to the cheek, one behind."""
    for s, name in ((1, "L"), (-1, "R")):
        at = lambda *p: np.array(p) * (s, 1, 1)  # noqa: B023, E731
        # Her two sides aren't each other's mirror.
        d = 0.0 if s > 0 else 0.016
        long = [on_head(PART * 0.4 + 34 * s, 27, 0.010), on_head(62 * s, 52, 0.022), at(0.0930, -0.0580, 1.590), at(0.0940, -0.0640, 1.535), at(0.0770, -0.0800, 1.474 + d), at(0.0760, -0.0960, 1.426 + d), at(0.0980, -0.1080, 1.385 + d), at(0.1180, -0.1040, 1.372 + d)]
        hang(m, f"side{name}", long, 4, 0.36)
        names = [f"side{name}{k}" for k in range(4)]
        tress(m, long, 0.0175, bones=_along(names, 0.36), tip=0.85, lean=0.5 * s, forks=((0.42, 0.9 * s, 0.50, 0.86), (0.60, -0.8 * s, 0.42, 0.95)), rows=26, sharp=2.1)
        behind = [on_head(84 * s, 50, 0.016), on_head(88 * s, 72, 0.022), at(0.1060, -0.0060, 1.560), at(0.1060, -0.0140, 1.500), at(0.0980, -0.0360, 1.440 + d), at(0.1130, -0.0560, 1.396), at(0.1360, -0.0580, 1.384)]
        tress(m, behind, 0.0200, bones=_along(names, 0.38), tip=0.8, lean=0.4 * s, forks=((0.45, -0.9 * s, 0.50, 0.9),), rows=24, sharp=2.1)
        cheek = [on_head(PART * 0.3 + 44 * s, 36, 0.014), on_head(58 * s, 60, 0.024), at(0.0890, -0.0740, 1.572), at(0.0830, -0.0830, 1.528 + d), at(0.0640, -0.0960, 1.500 + d * 0.6), at(0.0520, -0.1020, 1.4985 + d * 0.6)]
        tress(m, cheek, 0.0095, bones=_along(names[:2], 0.5), tip=0.45, lean=-0.4 * s, rows=20, sharp=1.8)
        temple = [on_head(66 * s, 40, 0.010), on_head(72 * s, 62, 0.014), at(0.0910, -0.0300, 1.588), at(0.0890, -0.0340, 1.540), at(0.0800, -0.0460, 1.492), at(0.0820, -0.0560, 1.462)]
        tress(m, temple, 0.0190, bones=_along(names, 0.45), tip=0.8, lean=0.3 * s, rows=18, shade=0.44)
        # Short ones that stick out over the ear.
        for turn, down, z, flick, w in ((80, 56, 1.528, 0.026, 0.0130), (98, 62, 1.508, 0.034, 0.0140)):
            tress(m, [on_head(turn * s, down, 0.018), on_head(turn * s, down + 20, 0.030), beside(turn * s, 0.112, 0.124, z + 0.034), beside((turn - 6) * s, 0.114 + flick * 0.5, 0.122, z + 0.006), beside((turn - 14) * s, 0.114 + flick, 0.118, z)], w, bones=_along(names[:2], 0.55), tip=0.5, lean=0.5 * s, rows=16)


def _fringe(m):
    """From the parting, each lock its own way: over her left eye, short in the middle, swept to the right."""
    hang(m, "fringeM", [on_head(0, 30, 0.02), on_head(2, 56, 0.02), (0.010, -0.124, 1.600), (0.014, -0.120, 1.552)], 2, 0.5)
    hang(m, "fringeL", [on_head(40, 34, 0.02), on_head(44, 58, 0.02), (0.068, -0.102, 1.595), (0.074, -0.094, 1.530)], 2, 0.5)
    hang(m, "fringeR", [on_head(-46, 34, 0.02), on_head(-50, 58, 0.02), (-0.066, -0.102, 1.598), (-0.076, -0.092, 1.530)], 2, 0.5)
    M, L, R = (["fringe" + k + str(j) for j in range(2)] for k in "MLR")
    # Turn at the root, and at the brow; how far off the head; then a point before the brow, one at the bend, and the tip; how wide.
    laid = (
        # Under, to fill.
        (-34, -28, 0.011, (-0.0420, -0.1100, 1.612), (-0.0480, -0.1080, 1.590), (-0.0560, -0.1040, 1.5660), 0.0190, R),
        (-4, 2, 0.011, (0.0080, -0.1160, 1.614), (0.0130, -0.1150, 1.594), (0.0200, -0.1120, 1.5720), 0.0190, M),
        (34, 36, 0.011, (0.0540, -0.1030, 1.610), (0.0620, -0.1000, 1.586), (0.0700, -0.0950, 1.5580), 0.0190, L),
        (-62, -58, 0.011, (-0.0720, -0.0880, 1.606), (-0.0780, -0.0850, 1.580), (-0.0820, -0.0820, 1.5500), 0.0170, R),
        (62, 60, 0.011, (0.0760, -0.0840, 1.606), (0.0820, -0.0820, 1.580), (0.0850, -0.0800, 1.5480), 0.0170, L),
        # Over them, from the outside in: away from the parting, then in again at the tip.
        (-74, -68, 0.020, (-0.0880, -0.0780, 1.604), (-0.0955, -0.0780, 1.562), (-0.0900, -0.0870, 1.5160), 0.0170, R),
        (70, 62, 0.020, (0.0860, -0.0820, 1.604), (0.0945, -0.0810, 1.560), (0.0900, -0.0890, 1.5120), 0.0170, L),
        (-54, -48, 0.022, (-0.0660, -0.1060, 1.610), (-0.0790, -0.1020, 1.570), (-0.0790, -0.1000, 1.5290), 0.0195, R),
        (46, 42, 0.023, (0.0610, -0.1100, 1.610), (0.0760, -0.1060, 1.568), (0.0770, -0.1030, 1.5230), 0.0200, L),
        (-36, -30, 0.022, (-0.0430, -0.1210, 1.613), (-0.0560, -0.1180, 1.578), (-0.0590, -0.1140, 1.5440), 0.0175, R),
        (22, 22, 0.025, (0.0330, -0.1260, 1.612), (0.0500, -0.1220, 1.570), (0.0550, -0.1170, 1.5280), 0.0205, M),
        (-24, -20, 0.021, (-0.0270, -0.1255, 1.616), (-0.0350, -0.1230, 1.588), (-0.0370, -0.1190, 1.5620), 0.0120, R),
        (0, 3, 0.026, (0.0080, -0.1310, 1.614), (0.0230, -0.1270, 1.576), (0.0310, -0.1210, 1.5400), 0.0185, M),
    )
    for k, (start, turn, lift, a, b, tip, width, names) in enumerate(laid):
        lean = 0.20 * (1 if turn > PART else -1)
        forks = () if k < 5 else ((0.52, 0.9 * (-1) ** k, 0.48, 0.90),)
        tress(m, [on_head(PART + (start - PART) * 0.70, 19, 0.010), on_head(PART + (turn - PART) * 0.90, 38, lift), a, b, tip], width, thick=0.24, bones=_along(names, 0.5), tip=0.12, inner=0.8, root=0.62, full=0.40, sharp=2.3, lean=lean, forks=forks, rows=22, shade=0.42 if k < 5 else 0.5, cup=0.22)
    # Thin ones, crossing.
    for turn, a, b, tip, names in ((14, (0.022, -0.131, 1.610), (0.0300, -0.1290, 1.570), (0.0230, -0.1230, 1.5320), M), (-38, (-0.056, -0.117, 1.608), (-0.0600, -0.1150, 1.570), (-0.0480, -0.1170, 1.5360), R), (50, (0.076, -0.104, 1.602), (0.0900, -0.0990, 1.560), (0.0970, -0.0960, 1.5160), L), (-12, (-0.010, -0.129, 1.614), (-0.0060, -0.1270, 1.584), (-0.0130, -0.1220, 1.5540), M)):
        tress(m, [on_head(PART + (turn - PART) * 0.5, 18, 0.010), on_head(PART + (turn - PART) * 0.9, 38, 0.026), a, b, tip], 0.0042, bones=_along(names, 0.5), tip=0.2, root=0.6, sharp=1.6, rows=16, ink=0.4)
    # The lock at the crown that won't lie down.
    tress(m, [on_head(-6, 12, 0.012), on_head(-14, 12, 0.038), (-0.022, -0.036, 1.764), (-0.046, -0.056, 1.757), (-0.058, -0.068, 1.742)], 0.0080, root=0.7, full=0.3, sharp=1.6, tip=0.35, rows=16)


TAIL = [TIE, TIE + AWAY * 0.046, TIE + (0, 0.084, 0.022), TIE + (0, 0.112, -0.040), TIE + (0, 0.116, -0.150), TIE + (0, 0.100, -0.290), TIE + (0, 0.086, -0.430), TIE + (0, 0.100, -0.560), TIE + (0, 0.130, -0.650)]


def _tail(m):
    """High, over and down to the waist: big locks, each with its own wave and its own end."""
    hang(m, "tail", TAIL, 7, 0.0)
    names = [f"tail{k}" for k in range(7)]

    def bones(t):
        at = np.clip(t, 0, 1) * 7
        return {n: (smoothstep(k - 1, k, at) if k else np.ones_like(at)) - (smoothstep(k, k + 1, at) if k < 6 else 0) for k, n in enumerate(names)}

    spine = curve(TAIL, 12)
    u = np.linspace(0, 1, 12)
    along = unit(np.gradient(spine, axis=0))
    side = np.array([1.0, 0, 0])
    # Away from the back, or up where the tail goes back.
    out = np.cross(along, side)
    fan = np.interp(u, (0, 0.12, 0.35, 0.6, 0.85, 1), (0.25, 0.85, 1.1, 1.05, 0.95, 1.0))
    rng = np.random.default_rng(6)
    # Inside, all in the second colour; round them the rest; over them the smaller ones. (Where round the tail; how far out; how wide; how long.)
    laid = [(a, 0.016, 0.020, e) for a, e in ((-150, 0.86), (150, 0.92), (-90, 0.80), (90, 0.84), (180, 0.96))]
    laid += [(a, 0.027, 0.024, e) for a, e in ((-112, 0.62), (112, 0.70), (-66, 0.90), (66, 0.82), (-24, 0.98), (24, 0.74))]
    laid += [(a, 0.036, 0.017, e) for a, e in ((-84, 0.48), (80, 0.56), (-40, 0.66), (44, 0.92), (2, 0.58))]
    for k, (angle, far, width, end) in enumerate(laid):
        a = math.radians(angle)
        way = side * math.sin(a) + out * math.cos(a)
        wave = 0.011 * np.sin(u * 6.0 + k * 1.9) * smoothstep(0.2, 0.6, u)
        off = side * math.sin(a) * (far * fan)[:, None] + out * (math.cos(a) * far * 0.72 * fan)[:, None] + side * wave[:, None]
        # The end turns away from the middle.
        flick = smoothstep(0.72, 1.0, u / end)[:, None] * np.array([math.sin(a) * 0.034 + 0.012 * (-1) ** k, 0.020 * math.cos(a) + 0.012, 0.010])
        p = (spine + off + flick)[u <= end + 0.05]
        outward = curve(way, 28)
        tress(m, p, width, thick=0.36, bones=lambda t, e=end: bones(t * e), tip=0.98, inner=1.0, root=0.55, full=0.4, sharp=2.2, cup=0.28, outward=outward, round_to=np.array([0, 0.10, 1.40]), lean=rng.uniform(-0.5, 0.5), forks=((0.55, 0.9 * (-1) ** k, 0.50, 0.92), (0.70, -0.9 * (-1) ** k, 0.40, 1.0)), rows=28, shade=0.42 if k < 5 else 0.5)


def _cord(m):
    """Round the tie, knotted in two loops, its ends with a bead and a tassel."""
    frame = lambda x, away, up: TIE + np.array([1, 0, 0]) * x + AWAY * away + UPWARD * up  # noqa: E731
    ring = np.linspace(0, math.tau, 19)
    for k in range(3):
        m.add("cloth", rope(np.array([frame(math.cos(a) * 0.0245, 0.010 + k * 0.0075, math.sin(a) * 0.0215) for a in ring]), 0.0046), ("glow", 0.5, 0.5), "head", ink=0.6)
    for s, side in ((1, "L"), (-1, "R")):
        loop = curve([frame(*p) for p in ((0.004 * s, 0.018, 0.026), (0.034 * s, 0.022, 0.052), (0.066 * s, 0.020, 0.044), (0.060 * s, 0.020, 0.014), (0.014 * s, 0.018, 0.020))], 22)
        m.add("cloth", rope(loop, 0.0046), ("glow", 0.5, 0.5), "head", ink=0.6)
        name = f"knot{side}"
        ends = np.array([frame(0.018 * s, 0.018, 0.016), TIE + (0.052 * s, 0.056, -0.016), TIE + (0.074 * s, 0.084, -0.074), TIE + (0.080 * s, 0.098, -0.136)])
        m.chains[name] = ("head", list(ends[:-1]))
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
    corner = np.array([0.0800, -0.1080, 1.6260])
    for end in ((0.0500, -0.1250, 1.6330), (0.0900, -0.1010, 1.5880)):
        path = np.linspace(corner + (0, 0, 0.002), np.array(end), 4)
        m.add("cloth", tube(path, np.full((4, 3), 0.0044), around(4, math.pi / 4, math.pi / 4 + math.tau), front=(1, -1, 0)), ("gold", 0.5, 0.5), "fringeL0", ink=0.6, caps=(True, True))


def dress(m):
    outfit.add_outfit(m)
    m.chains.update({name: ("hips", joints) for name, joints in outfit.coat_chains().items()})
