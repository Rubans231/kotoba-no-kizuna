"""The hero's hair: layered locks over a cap, and a long thin tail tied with a knotted cord.

Each lock is one clean, pointed shape, as hair is drawn in anime: wide where
it falls over the head, with a crease down its middle. The free ends follow
their own bones, which the game lets swing.
"""

import math

import numpy as np

from .shapes import around, curve, rings, smoothstep, through, tube, unit

MIDDLE = np.array([0, 0.014, 1.612])
SIZE = np.array([0.0865, 0.1065, 0.1120])
TIE = np.array([0.0, 0.128, 1.585])

#: The tail's joints, from the tie down (its last one is where it ends).
TAIL = [(0, 0.130, 1.585), (0, 0.176, 1.535), (0, 0.192, 1.445), (0, 0.190, 1.345), (0, 0.184, 1.245), (0, 0.180, 1.150), (0, 0.180, 1.060)]
CORDS = {s: [(0.012 * s, 0.140, 1.575), (0.042 * s, 0.170, 1.520), (0.050 * s, 0.184, 1.440), (0.050 * s, 0.186, 1.360)] for s in (1, -1)}
FRINGE = {"M": [(0.0, -0.098, 1.655), (0.0, -0.118, 1.605)], "L": [(0.055, -0.083, 1.640), (0.074, -0.086, 1.580)], "R": [(-0.055, -0.083, 1.640), (-0.074, -0.086, 1.580)]}
SIDE = {s: [(0.084 * s, -0.045, 1.600), (0.086 * s, -0.052, 1.545), (0.080 * s, -0.050, 1.490)] for s in (1, -1)}
BACK = {"L": [(0.075, 0.075, 1.545), (0.084, 0.088, 1.495)], "M": [(0, 0.118, 1.530), (0, 0.122, 1.480)], "R": [(-0.075, 0.075, 1.545), (-0.084, 0.088, 1.495)]}

SECTION = np.array([(-1, 0), (-0.66, 0.62), (-0.26, 1.0), (0, 0.80), (0.26, 1.0), (0.66, 0.62), (1, 0), (0.45, -0.45), (-0.45, -0.45), (-1, 0)])


def on_head(turn, down, lift=0.0):
    """A point over the head: `turn` degrees from the front to the left, `down` degrees from the crown."""
    a, d = math.radians(turn), math.radians(down)
    way = np.array([math.sin(d) * math.sin(a), -math.sin(d) * math.cos(a), math.cos(d)])
    return MIDDLE + way * (SIZE + lift)


def lock(m, points, width, thick, outward=None, bones=None, tip=0.0, root=0.5, rows=16, shade=0.5, round_to=MIDDLE, sharp=2.4, soft=0.55):
    """One lock along a curve. `bones(t)`: what it follows, from root (0) to tip (1); `tip`: how much the ends take the second colour."""
    path = curve(points, rows)
    t = np.linspace(0, 1, rows)
    along = unit(np.gradient(path, axis=0))
    out = path - round_to if outward is None else np.broadcast_to(np.asarray(outward, float), path.shape)
    side = unit(np.cross(along, out))
    out = unit(np.cross(side, along))
    w = width * (root + (1 - root) * smoothstep(0, 0.4, t)) * np.maximum(1 - t**sharp, 0.012)
    d = thick * (0.6 + 0.4 * smoothstep(0, 0.3, t)) * np.maximum(1 - t**1.8, 0.03)
    grid = path[:, None] - side[:, None] * (SECTION[:, 0] * w[:, None])[..., None] + out[:, None] * (SECTION[:, 1] * d[:, None])[..., None]
    across = np.gradient(grid, axis=1)
    across[:, 0] = across[:, -1] = grid[:, 1] - grid[:, -2]
    normal = unit(np.cross(np.gradient(grid, axis=0), across))
    normal = unit(normal * (1 - soft) + unit(grid - round_to) * soft * np.where(SECTION[:, 1] < 0, -1, 1)[:, None])
    uv = np.stack(np.broadcast_arrays(np.linspace(0, 1, len(SECTION)), t[:, None]), -1)
    groove = 0.06 * (np.abs(SECTION[:, 0]) < 0.05) + 0.22 * (SECTION[:, 1] < 0)
    follow = (bones or (lambda t: {"head": np.ones_like(t)}))(t)
    m.add("hair", grid, uv, {b: v[:, None] for b, v in follow.items()}, ink=(0.35 + 0.65 * (1 - t))[:, None], shade=shade - groove, lining=tip, normals=normal)


def swinging(*names, start=0.3, end=1.0):
    """Fixed to the head up to `start`, then handed from bone to bone down a chain."""

    def weights(t):
        at = np.clip((t - start) / (end - start), 0, 1) * len(names)
        out = {"head": 1 - smoothstep(0, 1, at)}
        for k, name in enumerate(names):
            out[name] = smoothstep(k, k + 1, at) - (smoothstep(k + 1, k + 2, at) if k + 1 < len(names) else 0)
        return out

    return weights


def add_hair(m):
    cap(m)
    fringe(m)
    sides(m)
    back(m)
    tail(m)
    clip(m)


def cap(m):
    """Under the locks, so that no skin shows between them: to the hairline, over the ears, down to the nape."""
    a = around(48)
    line = through([(0, 50), (0.35, 58), (0.9, 84), (1.35, 96), (1.9, 124), (math.pi, 132)], at=np.minimum(a, math.tau - a))[:, 0]
    down = np.radians(np.linspace(0.02, 1, 16)[:, None] * line)
    way = np.stack([np.sin(down) * np.sin(a), -np.sin(down) * np.cos(a), np.cos(down)], -1)
    grid = MIDDLE + way * SIZE
    m.add("hair", grid, (0.5, 0.1), "head", ink=0.5, shade=0.40, normals=way)


def fringe(m):
    """Parted over the right eye: broad locks swept to the left, shorter ones to the right, one between the eyes."""
    M, L, R = (swinging(f"fringe{k}0", f"fringe{k}1", start=0.4) for k in "MLR")
    part = -20
    #     turn, down of two points over the head; then two free points; width, thickness, bones
    locks = [
        ((-2, 34), (6, 64), (0.006, -0.121, 1.622), (-0.0065, -0.117, 1.562), 0.0250, M),
        ((8, 30), (26, 60), (0.035, -0.119, 1.624), (0.0150, -0.116, 1.581), 0.0290, M),
        ((20, 30), (46, 60), (0.068, -0.102, 1.620), (0.0580, -0.108, 1.573), 0.0320, L),
        ((34, 32), (68, 62), (0.091, -0.070, 1.610), (0.0850, -0.090, 1.534), 0.0320, L),
        ((-16, 32), (-15, 63), (-0.022, -0.121, 1.624), (-0.0225, -0.118, 1.590), 0.0210, M),
        ((-28, 32), (-36, 62), (-0.046, -0.115, 1.624), (-0.0400, -0.114, 1.588), 0.0270, M),
        ((-40, 32), (-58, 62), (-0.077, -0.091, 1.618), (-0.0670, -0.102, 1.568), 0.0310, R),
        ((-56, 34), (-78, 64), (-0.095, -0.058, 1.606), (-0.0870, -0.083, 1.532), 0.0300, R),
    ]
    for k, ((t0, d0), (t1, d1), p2, p3, width, bones) in enumerate(locks):
        lift = 0.003 * (k % 2)
        lock(m, [on_head(part, 12, 0.006 + lift), on_head(t0, d0, 0.017 + lift), on_head(t1, d1, 0.014 + lift), p2, p3], width, 0.0110, bones=bones, root=0.5, sharp=3.6)
    # Fine ones over them, for a broken edge.
    for (t0, d0), p2, p3, width, bones in (
        ((20, 56), (0.026, -0.125, 1.620), (0.0360, -0.118, 1.578), 0.0085, M), ((-30, 58), (-0.030, -0.123, 1.620), (-0.0540, -0.113, 1.575), 0.0090, R),
        ((56, 58), (0.083, -0.090, 1.612), (0.0740, -0.100, 1.548), 0.0090, L),
    ):
        lock(m, [on_head(part, 14, 0.012), on_head((part + t0) / 2, 36, 0.023), on_head(t0, d0, 0.020), p2, p3], width, 0.0065, bones=bones, root=0.4, sharp=2.4)


def sides(m):
    for s, name in ((1, "L"), (-1, "R")):
        S = swinging(*(f"side{name}{k}" for k in range(3)), start=0.42)
        # Before the ear, down past the jaw, turning in at the end.
        lock(m, [on_head(-10 + 40 * s, 18, 0.008), on_head(80 * s, 56, 0.018), (0.1000 * s, -0.040, 1.596), (0.0990 * s, -0.054, 1.528), (0.0830 * s, -0.070, 1.472), (0.0700 * s, -0.076, 1.428)], 0.0270, 0.0110, bones=S, tip=0.6, sharp=2.9)
        lock(m, [on_head(-10 + 48 * s, 18, 0.007), on_head(92 * s, 60, 0.017), (0.1030 * s, -0.010, 1.590), (0.1020 * s, -0.022, 1.520), (0.0930 * s, -0.040, 1.458)], 0.0300, 0.0100, bones=S, tip=0.45, sharp=3.0, shade=0.47)
        lock(m, [on_head(-10 + 56 * s, 20, 0.007), on_head(104 * s, 62, 0.018), (0.1060 * s, 0.022, 1.580), (0.1080 * s, 0.018, 1.520), (0.1060 * s, -0.002, 1.470)], 0.0320, 0.0110, bones=S, tip=0.3, sharp=3.0)


def around_head(turn, out_x, out_y, z, flick=0.0):
    a = math.radians(turn)
    return np.array([math.sin(a) * (out_x + flick), MIDDLE[1] - math.cos(a) * (out_y + flick), z])


def back(m):
    """Cut in layers, each flicked out over the one under it."""
    side_of = lambda turn: "L" if turn < 152 else "R" if turn > 208 else "M"  # noqa: E731
    # At the nape, longest, in the second colour.
    for k in range(9):
        turn = 106 + 148 * k / 8
        odd = k % 2
        lock(m, [on_head(turn, 84, 0.004), on_head(turn, 108, 0.010), around_head(turn, 0.096, 0.094, 1.510), around_head(turn + (7 if odd else -7), 0.094, 0.094, 1.444 + 0.016 * odd, 0.012 + 0.020 * odd)], 0.0290, 0.0105, bones=swinging(f"back{side_of(turn)}0", f"back{side_of(turn)}1", start=0.45), tip=1.0, shade=0.43, sharp=3.0)
    # The middle.
    for k in range(8):
        turn = 98 + 164 * k / 7
        odd = k % 2
        lock(m, [on_head(turn, 26, 0.010), on_head(turn, 64, 0.021), on_head(turn, 92, 0.021), around_head(turn, 0.108, 0.121, 1.552), around_head(turn + (9 if odd else -8), 0.108, 0.120, 1.496 + 0.018 * odd, 0.012 + 0.016 * odd)], 0.0370, 0.0130, bones=swinging(f"back{side_of(turn)}0", f"back{side_of(turn)}1", start=0.6), tip=0.35, sharp=3.2)
    # The top, from the crown over everything: broad, and not all the same way.
    for k, (turn, end, swerve, lift) in enumerate(((58, 82, 12, 0.004), (84, 92, -9, 0), (112, 84, 12, 0.006), (138, 96, -8, 0), (164, 84, 10, 0.005), (190, 95, -11, 0), (216, 83, 9, 0.006), (244, 95, -10, 0), (270, 86, 10, 0.004), (300, 84, -12, 0.002))):
        lock(m, [on_head(10 + 20 * (k % 3), 7, 0.008), on_head(turn, 30, 0.023 + lift), on_head(turn, 58, 0.030 + lift), on_head(turn + swerve, end, 0.030 + lift * 2.2)], 0.0420, 0.0150, root=0.35, sharp=3.2)
    # Tufts that won't lie down, at the crown.
    for p, w in (
        ([on_head(-40, 8, 0.010), on_head(-46, 22, 0.030), on_head(-52, 38, 0.044), on_head(-50, 54, 0.046)], 0.0120),
        ([on_head(40, 8, 0.010), on_head(62, 24, 0.032), on_head(70, 42, 0.046), on_head(82, 56, 0.050)], 0.0135),
        ([on_head(150, 12, 0.012), on_head(150, 26, 0.030), on_head(146, 42, 0.048), on_head(140, 54, 0.058)], 0.0150),
        ([on_head(215, 18, 0.014), on_head(214, 34, 0.034), on_head(220, 50, 0.050), on_head(228, 62, 0.056)], 0.0140),
        ([on_head(0, 3, 0.008), (0.010, 0.010, 1.7500), (-0.006, -0.020, 1.7660), (-0.030, -0.040, 1.7580)], 0.0080),
    ):
        lock(m, p, w, 0.0075, root=0.6, sharp=2.2)


def tail(m):
    names = [f"tail{k}" for k in range(6)]

    def bones(t):
        at = np.clip(t, 0, 1) * 6
        out = {}
        for k, name in enumerate(names):
            rise = smoothstep(k - 1, k, at) if k else np.ones_like(at)
            out[name] = rise - (smoothstep(k, k + 1, at) if k < 5 else 0)
        return out

    spine = np.array(TAIL)
    #      across, out, where it ends (of the length), width
    for dx, dy, end, width, tip in ((0, 0.010, 1.0, 0.0250, 0.8), (0.015, 0.004, 0.93, 0.0185, 0.9), (-0.015, 0.004, 0.96, 0.0185, 0.9), (0.024, -0.004, 0.80, 0.0135, 0.6), (-0.024, -0.004, 0.84, 0.0135, 0.6), (0.004, -0.010, 0.98, 0.0200, 1.0)):
        fan = np.array([0.25, 0.9, 1.15, 1.1, 1.0, 0.75, 0.35])[:, None]
        path = spine + fan * (dx, dy, 0)
        path = path[:1] + (path - path[:1]) * end
        lock(m, path, width * 1.25, 0.0135, outward=(dx * 14, 1, 0.1), bones=lambda t, end=end: bones(t * end), tip=tip, rows=26, round_to=np.array([0, 0.02, 1.35]), sharp=3.2, soft=0.25)
    # Hair drawn back into the tie.
    for turn, d in ((150, 70), (210, 70), (128, 96), (232, 96), (180, 56)):
        lock(m, [on_head(turn, d - 26, 0.021), on_head(turn * 0.5 + 90, d, 0.026), TIE + (0, 0.004, 0)], 0.0240, 0.0110, root=0.7, sharp=5)
    tie(m, bones)


def tie(m, bones):
    """A cord wound round the tail, knotted in two loops, its ends hanging."""
    angles = around(14)
    for k in range(3):
        at = TIE + (0, 0.010 + k * 0.0075, -0.004 - k * 0.0075)
        ring = np.linspace(0, math.tau, 19)
        path = np.stack([np.cos(ring) * 0.0185, np.sin(ring) * 0.0125, np.sin(ring) * 0.0125], -1) + at
        m.add("cloth", _rope(path, 0.0046, angles), ("glow", 0.5, 0.5), "tail0", ink=0.6)
    for s, name in ((1, "L"), (-1, "R")):
        loop = curve([(0.004 * s, 0.150, 1.582), (0.034 * s, 0.158, 1.606), (0.060 * s, 0.158, 1.592), (0.048 * s, 0.160, 1.566), (0.006 * s, 0.152, 1.578)], 22)
        m.add("cloth", _rope(loop, 0.0046, angles), ("glow", 0.5, 0.5), "tail0", ink=0.6)
        chain = [f"cord{name}{k}" for k in range(3)]
        path = curve(CORDS[s], 20)
        at = np.linspace(0, 1, 20) * 3
        weights = {b: (smoothstep(k - 1, k, at) if k else np.ones(20)) - (smoothstep(k, k + 1, at) if k < 2 else 0) for k, b in enumerate(chain)}
        m.add("cloth", _rope(path, 0.0040, angles), ("glow", 0.5, 0.5), {b: w[:, None] for b, w in weights.items()}, ink=0.6)
        # A gold bead, and a tassel.
        x, y, z = path[-1]
        bead = rings([(x, y, z + 0.010, 0.003, 0.003, 0.003), (x, y, z + 0.006, 0.0075, 0.0075, 0.0075), (x, y, z - 0.004, 0.0075, 0.0075, 0.0075), (x, y, z - 0.008, 0.004, 0.004, 0.004)], angles)
        m.add("cloth", bead, ("gold", 0.5, 0.5), chain[-1], ink=0.6, caps=(True, True))
        fall = rings([(x, y, z - 0.006, 0.004, 0.004, 0.004), (x, y, z - 0.020, 0.0085, 0.0085, 0.0085), (x, y, z - 0.055, 0.0095, 0.0095, 0.0095), (x, y, z - 0.060, 0.002, 0.002, 0.002)], angles)
        m.add("cloth", fall, ("accent", 0.5, 0.5), chain[-1], ink=0.7, caps=(True, True))


def _rope(path, r, angles):
    return tube(path, np.full((len(path), 3), r), angles, front=(0.3, 0.2, 1))


def clip(m):
    """The bracket 「 that begins what someone says, in gold, over the left temple."""
    for a, b in (((0.0830, -0.0905, 1.6300), (0.0560, -0.1120, 1.6350)), ((0.0830, -0.0905, 1.6330), (0.0880, -0.0870, 1.5920))):
        a, b = np.array(a), np.array(b)
        path = np.linspace(a, b, 4)
        m.add("cloth", tube(path, np.full((4, 3), (0.0048, 0.0048, 0.0048)), around(4, math.pi / 4, math.pi / 4 + math.tau), front=(1, -1, 0)), ("gold", 0.5, 0.5), "fringeL0", ink=0.6, caps=(True, True))
