"""Hair: combed from guide curves, as one mass that parts into locks.

A style is a few `comb`s: surfaces from the crown down, between guides that
say where the hair lies at some places round the head. Towards the ends each
one parts into locks, and every lock into finer points, so it is smooth over
the head and light at its edges. Over them, single `lock`s and `wisp`s, tails
and braids. Or it is built of `tress`es: thick locks with an inner side, each
laid by hand. The ends hang on chains of bones, made where the hair is, which
the game lets swing.
"""

import math

import numpy as np

from .shapes import around, curve, smoothstep, through, tube, unit

MIDDLE = np.array([0, 0.016, 1.612])
SIZE = np.array([0.0875, 0.1095, 0.1130])


def on_head(turn, down, lift=0.0):
    """A point over the head: `turn` degrees from the front to the left, `down` degrees from the crown."""
    a, d = math.radians(turn), math.radians(down)
    way = np.array([math.sin(d) * math.sin(a), -math.sin(d) * math.cos(a), math.cos(d)])
    return MIDDLE + way * (SIZE + lift)


def beside(turn, across, deep, z):
    """A point hanging beside the head, so far out to the side and to the front or back."""
    a = math.radians(turn)
    return np.array([math.sin(a) * across, MIDDLE[1] - math.cos(a) * deep, z])


def chain_weights(t, names, start, end=1.0, root="head"):
    """Fixed to `root` up to `start`, then handed from bone to bone down a chain."""
    at = np.clip((np.asarray(t, float) - start) / (end - start), 0, 1) * len(names)
    out = {root: 1 - smoothstep(0, 1, at)}
    for k, name in enumerate(names):
        out[name] = out.get(name, 0) + smoothstep(k, k + 1, at) - (smoothstep(k + 1, k + 2, at) if k + 1 < len(names) else 0)
    return out


def hang(m, name, path, joints, start, parent="head"):
    """A chain of bones along a path, from `start` of the way down it; what follows it gives `name` and `start`."""
    path = curve(path, 60)
    at = start + (1 - start) * np.arange(joints) / joints
    m.chains[name] = (parent, [path[int(round(a * 59))] for a in at])


class Comb:
    """The surface between guides. `guides`: (across 0..1, points from the root to the tip) each."""

    def __init__(self, guides, rows=24):
        self.across = np.array([g[0] for g in guides], float)
        self.paths = np.array([curve(g[1], rows) for g in guides])  # guide, row, xyz
        self.rows = rows

    def at(self, u, t):
        """Points: `u` across, `t` of the way down, both arrays of one shape."""
        u, t = np.broadcast_arrays(np.asarray(u, float), np.asarray(t, float))
        rows = np.linspace(0, 1, self.rows)
        flat_u, flat_t = np.clip(u.ravel(), -0.05, 1.05), np.clip(t.ravel(), 0, 1)
        i = np.clip(np.searchsorted(rows, flat_t, side="right") - 1, 0, self.rows - 2)
        f = ((flat_t - rows[i]) * (self.rows - 1))[:, None]
        # Down each guide, then smoothly from guide to guide.
        lines = self.paths[:, i] * (1 - f) + self.paths[:, i + 1] * f
        out = np.zeros((len(flat_u), 3))
        a = self.across
        n = len(a)
        k = np.clip(np.searchsorted(a, flat_u, side="right") - 1, 0, n - 2)
        s = (flat_u - a[k]) / (a[k + 1] - a[k])
        every = np.arange(len(flat_u))
        p1, p2 = lines[k, every], lines[k + 1, every]
        p0 = np.where((k > 0)[:, None], lines[np.maximum(k - 1, 0), every], 2 * p1 - p2)
        p3 = np.where((k < n - 2)[:, None], lines[np.minimum(k + 2, n - 1), every], 2 * p2 - p1)
        s = s[:, None]
        out = 0.5 * (2 * p1 + (p2 - p0) * s + (2 * p0 - 5 * p1 + 4 * p2 - p3) * s**2 + (3 * p1 - p0 - 3 * p2 + p3) * s**3)
        return out.reshape(*u.shape, 3)

    def normal(self, u, t):
        e = 0.004
        return unit(np.cross(self.at(u, t + e) - self.at(u, t - e), self.at(u + e, t) - self.at(u - e, t)))

    def width(self):
        """Across it, in metres, about half way down."""
        p = self.at(np.linspace(0, 1, 40), np.full(40, 0.55))
        return float(np.linalg.norm(np.diff(p, axis=0), axis=1).sum())


def comb(m, guides, locks, split=0.5, points=3, bulge=0.006, lift=0.0, uneven=0.12, sway=0.5, tip=0.0, shade=0.5, chains=None, start=0.45, seed=1, rows=26, columns=5, ink=0.8):
    """Hair over a region. `locks`: how many; each ends in about `points`; `split`: where they part.

    `bulge`: how round a lock is; `uneven`: how much shorter some are; `sway`:
    how far ends lean over their neighbours; `chains`: [(across, names)], what
    the ends follow.
    """
    c = Comb(guides)
    rng = np.random.default_rng(seed)
    span = c.width()
    t = np.linspace(0, 1, rows) ** 0.92
    cuts = np.linspace(0, 1, locks + 1)
    cuts[1:-1] += rng.uniform(-0.22, 0.22, locks - 1) / locks
    for i in range(locks):
        left, right = cuts[i], cuts[i + 1]
        middle, half = (left + right) / 2, (right - left) / 2
        lean = rng.uniform(-1, 1) * sway * half
        up = lift + (0.0030 if i % 2 else 0.0) + rng.uniform(0, 0.0015)
        n = max(1, points + int(rng.integers(-1, 2))) if points > 1 else 1
        parts = np.sort(rng.uniform(-0.75, 0.75, n - 1)) if n > 1 else np.array([])
        edges = np.concatenate([[-1], parts, [1]])
        long = 1 - rng.uniform(0, uneven)
        for j in range(n):
            a, b = edges[j], edges[j + 1]
            if b - a < 0.16:
                continue
            reach = long * (1 - rng.uniform(0, uneven) * (0.6 if n > 1 else 0))
            own_split = split + rng.uniform(0.10, 0.26) if n > 1 else split
            s1 = np.clip((t - split) / (1 - split), 0, 1)[:, None]
            s2 = np.clip((t - own_split) / (1 - own_split), 0, 1)[:, None]
            # Each lock draws together, and each point in it more.
            whole = 1 - 0.42 * s1**1.4
            fine = np.maximum(1 - s2**1.9, 0.015)
            q = np.linspace(-1, 1, columns)[None]
            mid, wide = (a + b) / 2, (b - a) / 2
            local = (mid + wide * fine * q) * whole
            drift = lean * s1**2 + rng.uniform(-0.35, 0.35) * half * s2**2
            u = middle + half * local * 1.04 + drift
            tt = t[:, None] * reach * np.ones_like(q)
            base = c.at(u, tt)
            out = c.normal(u, tt)
            round_it = bulge * (1 - np.clip(local, -1, 1) ** 2) * smoothstep(0.06, 0.5, t)[:, None] * (1 - 0.75 * s2**2)
            each = bulge * 0.45 * (1 - q**2) * s2 * (1 - s2**3)
            points3 = base + out * (up * smoothstep(0.02, 0.25, t)[:, None] + round_it + each)[..., None]
            across = np.gradient(points3, axis=1)
            real = unit(np.cross(np.gradient(points3, axis=0), across))
            real = np.where((real * out).sum(-1, keepdims=True) < 0, -real, real)
            normal = unit(out * 0.62 + real * 0.38)
            follow = {"head": np.ones((rows, 1))}
            if chains:
                follow = {}
                at = np.array([x for x, _ in chains])
                near = np.interp(middle, at, np.arange(len(chains)))
                for k, (_, names) in enumerate(chains):
                    share = max(0.0, 1 - abs(near - k))
                    if share > 0:
                        for bone, w in chain_weights(t * reach, names, start).items():
                            follow[bone] = follow.get(bone, 0) + share * w[:, None]
            uv = np.stack([u * span, np.broadcast_to(t[:, None], u.shape)], -1)
            groove = 0.10 * np.clip(np.abs(local), 0, 1) ** 6 * smoothstep(0.25, 0.6, t)[:, None]
            m.add("hair", points3, uv, follow, ink=ink * (0.30 + 0.70 * (1 - s2)) * np.ones_like(q), shade=shade - groove, lining=tip, normals=normal)
    return c


SECTION = np.array([(-1, 0), (-0.72, 0.55), (-0.36, 0.90), (0, 1.0), (0.36, 0.90), (0.72, 0.55), (1, 0), (0.5, -0.55), (-0.5, -0.55), (-1, 0)])


def lock(m, points, width, thick, outward=None, bones=None, tip=0.0, root=0.5, rows=18, shade=0.5, round_to=MIDDLE, sharp=2.4, soft=0.5, ink=0.8, twist=0.0):
    """One lock along a curve, closed all round. `bones(t)`: what it follows, from root (0) to tip (1); `tip`: how much the ends take the second colour."""
    path = curve(points, rows)
    t = np.linspace(0, 1, rows)
    along = unit(np.gradient(path, axis=0))
    out = path - round_to if outward is None else np.broadcast_to(np.asarray(outward, float), path.shape)
    side = unit(np.cross(along, out))
    out = unit(np.cross(side, along))
    if twist:
        c, s = np.cos(twist * t)[:, None], np.sin(twist * t)[:, None]
        side, out = side * c + out * s, out * c - side * s
    w = width * (root + (1 - root) * smoothstep(0, 0.35, t)) * np.maximum(1 - t**sharp, 0.010)
    d = thick * (0.6 + 0.4 * smoothstep(0, 0.3, t)) * np.maximum(1 - t**1.8, 0.03)
    grid = path[:, None] - side[:, None] * (SECTION[:, 0] * w[:, None])[..., None] + out[:, None] * (SECTION[:, 1] * d[:, None])[..., None]
    across = np.gradient(grid, axis=1)
    across[:, 0] = across[:, -1] = grid[:, 1] - grid[:, -2]
    normal = unit(np.cross(np.gradient(grid, axis=0), across))
    normal = unit(normal * (1 - soft) + unit(grid - round_to) * soft * np.where(SECTION[:, 1] < 0, -1, 1)[:, None])
    uv = np.stack(np.broadcast_arrays(SECTION[:, 0] * width + width * 7, t[:, None]), -1)
    follow = (bones or (lambda t: {"head": np.ones_like(t)}))(t)
    m.add("hair", grid, uv, {b: np.asarray(v)[:, None] for b, v in follow.items()}, ink=(ink * (0.3 + 0.7 * (1 - t**2)))[:, None], shade=shade - 0.16 * (SECTION[:, 1] < 0), lining=tip, normals=normal)


def over_head(start, end, lift=0.016, arch=0.008, n=7):
    """The shortest way over the head between two places, (turn, down) each: `lift` off it, `arch` more in the middle, tucked in at its start."""

    def way(turn, down):
        a, d = math.radians(turn), math.radians(down)
        return np.array([math.sin(d) * math.sin(a), -math.sin(d) * math.cos(a), math.cos(d)])

    a, b = way(*start), way(*end)
    angle = math.acos(float(np.clip(a @ b, -1, 1)))
    t = np.linspace(0, 1, n)[:, None]
    on = (np.sin((1 - t) * angle) * a + np.sin(t * angle) * b) / max(math.sin(angle), 1e-6)
    return MIDDLE + on * (SIZE + lift * smoothstep(-0.15, 0.3, t) + arch * np.sin(t * math.pi))


def flowing(points, rows, close=0.30):
    """A curve with its corners rounded off, and how far along it each point is: hair doesn't break where a point was put."""
    p = curve(points, rows * 3)
    ease = np.ones(5) / 5
    for _ in range(6):
        q = np.stack([np.convolve(np.pad(p[:, k], 2, mode="reflect", reflect_type="odd"), ease, mode="valid") for k in range(3)], 1)
        p = np.vstack([p[:1], q[1:-1], p[-1:]])
    # Closer together to its end, where it bends most (`close` below 0: to its root).
    long = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    at = np.linspace(0, 1, rows)
    at = (1 + close) * at - close * at**2
    return np.stack([np.interp(at * long[-1], long, p[:, k]) for k in range(3)], 1), at


def tress(m, points, width, thick=0.34, bones=None, tip=0.6, inner=1.0, root=0.5, end=0.0, full=0.42, sharp=1.9, cup=0.30, outward=None, round_to=MIDDLE, lean=0.0, forks=(), rows=20, shade=0.5, ink=0.8, soft=0.45, since=0.0, close=0.30):
    """A thick lock with two sides: full in the middle, cupped round the head, drawn out to a point.

    `thick`, `cup`: how round its back is and how far its edges turn in, to its width.
    `full`: where it is widest; `end`: how wide it still is at the end (one that goes into a tie).
    `tip`: how much its end takes the second colour; `inner`: how much its inner side has.
    `lean`: how far it turns about itself to its end, radians.
    `close`: where its rows are close together: to the tip, or below 0 to the root.
    `since`: how far down its hair it begins, for what leaves another.
    `forks`: (from where 0..1, to which side and how far in widths, how wide, how long) of each smaller lock that leaves it.
    """
    path, t = flowing(points, rows, close)
    v = since + (1 - since) * t
    along = unit(np.gradient(path, axis=0))
    out = path - round_to if outward is None else np.broadcast_to(np.asarray(outward, float), path.shape)
    side = unit(np.cross(along, out))
    # One direction down the whole lock: it doesn't flip where the path turns sharply.
    for k in range(1, rows):
        if side[k] @ side[k - 1] < 0:
            side[k] = -side[k]
    out = unit(np.cross(side, along))
    if lean:
        turn = lean * smoothstep(0.3, 1, t)[:, None]
        side, out = side * np.cos(turn) + out * np.sin(turn), out * np.cos(turn) - side * np.sin(turn)
    grows = root + (1 - root) * smoothstep(0, full, t)
    falls = end + (1 - end) * np.maximum(1 - np.clip((t - full * 0.6) / (1 - full * 0.6), 0, 1) ** sharp, 0.008)
    w = width * grows * falls
    follow = (bones or (lambda t: {"head": np.ones_like(t)}))(t)
    follow = {b: np.asarray(v)[:, None] for b, v in follow.items()}

    def side_of(q, height, inside):
        high = height * w[:, None]
        grid = path[:, None] - side[:, None] * (q * w[:, None])[..., None] + out[:, None] * high[..., None]
        real = unit(np.cross(np.gradient(grid, axis=0), np.gradient(grid, axis=1)))
        facing = -out[:, None] if inside else out[:, None]
        real = np.where((real * facing).sum(-1, keepdims=True) < 0, -real, real)
        simple = unit(grid - round_to) * (-1 if inside else 1)
        return grid, unit(real * (1 - soft) + simple * soft)

    q = np.linspace(-1, 1, 8)[None]
    # Rounder to its middle, with shallow furrows along it.
    back = thick * (1 - q**2) - cup * q**2 + 0.030 * np.cos(q * math.pi * 3.0) * smoothstep(0.05, 0.4, t)[:, None] * (1 - q**2)
    grid, normal = side_of(q, back, False)
    uv = np.stack(np.broadcast_arrays(q * width + width * 7, v[:, None]), -1)
    dark = 0.20 * np.abs(q) ** 3
    m.add("hair", grid, uv, follow, ink=(ink * (0.35 + 0.65 * (1 - t**2)))[:, None], shade=shade - dark, lining=tip, normals=normal)
    q = np.linspace(1, -1, 4)[None]
    grid, normal = side_of(q, -cup * q**2 - 0.06 * (1 - q**2) * np.ones((rows, 1)), True)
    # As if it were all end: in the second colour.
    uv = np.stack(np.broadcast_arrays(q * width + width * 7, 0.88 + 0.12 * t[:, None]), -1)
    m.add("hair", grid, uv, follow, ink=(ink * (0.35 + 0.65 * (1 - t**2)))[:, None], shade=shade - 0.13, lining=inner * 0.85, normals=normal)
    for at, aside, wide, long in forks:
        # Out of its back, and down beside it: where it begins it lies in the other.
        u = np.linspace(0, 1, 12)
        where = at + (1 - at) * u * long
        line = np.stack([np.interp(where, t, path[:, k]) for k in range(3)], 1)
        away = np.stack([np.interp(where, t, side[:, k]) for k in range(3)], 1)
        up = np.stack([np.interp(where, t, out[:, k]) for k in range(3)], 1)
        line = line - away * (aside * width * u**1.5)[:, None] + up * (width * thick * (0.75 - 0.95 * u))[:, None]
        follows = bones and (lambda u, at=at, long=long: bones(at + (1 - at) * u * long))
        facing = outward
        if outward is not None and np.ndim(outward) == 2:
            facing = np.stack([np.interp(at + (1 - at) * np.linspace(0, 1, 14) * long, t, np.asarray(outward)[:, k]) for k in range(3)], 1)
        tress(m, line, width * wide, thick * 0.7, follows, tip, inner, root=0.06, full=0.40, sharp=1.7, cup=cup, outward=facing, round_to=round_to, lean=lean, rows=14, shade=shade, ink=ink, soft=soft, since=since + (1 - since) * at)


def wisp(m, points, width=0.0026, **how):
    """A few hairs by themselves."""
    lock(m, points, width, width * 0.5, root=0.8, sharp=1.6, ink=0.25, soft=0.8, rows=14, **how)


def scalp(m, line, lift=0.0):
    """Under all of it, so that no skin shows: to the hairline. `line`: (turn 0..180, how far down) keys."""
    a = around(48)
    turn = np.degrees(np.minimum(a, math.tau - a))
    low = through(line, at=turn)[:, 0]
    down = np.radians(np.linspace(0.02, 1, 18)[:, None] * low)
    way = np.stack([np.sin(down) * np.sin(a), -np.sin(down) * np.cos(a), np.cos(down)], -1)
    uv = np.stack(np.broadcast_arrays(a * 0.09, np.linspace(0, 0.4, 18)[:, None]), -1)
    # Deeper at the front, where the skull is fuller than the oval.
    full = np.stack([np.zeros_like(way[..., 0]), -0.006 * np.clip(-way[..., 1], 0, 1), 0.002 * np.ones_like(way[..., 0])], -1)
    m.add("hair", MIDDLE + way * (SIZE + lift) + full, uv, "head", ink=0.4, shade=0.36, normals=way)


def braid(m, path, width, bones, turns=9, tip=0.0):
    """Three strands, over and under, along a path."""
    n = turns * 8
    p = curve(path, n)
    t = np.linspace(0, 1, n)
    along = unit(np.gradient(p, axis=0))
    out = unit(np.cross(along, np.cross(p - MIDDLE * (1, 1, 0) - (0, 0, 1) * p[:, 2:3], along)))
    side = np.cross(along, out)
    size = width * (1 - 0.35 * t)
    for k in range(3):
        at = t * turns * math.pi + k * math.tau / 3
        strand = p + side * (np.sin(at) * size)[:, None] + out * (np.sin(2 * at) * size * 0.45)[:, None]
        r = size * 0.62
        m.add("hair", tube(strand, np.stack([r, r * 0.8, r * 0.8], 1), around(8), front=(0.1, -1, 0.2)), np.stack(np.broadcast_arrays(np.linspace(0, 0.03, 9), t[:, None]), -1), {b: np.asarray(w)[:, None] for b, w in bones(t).items()}, ink=0.6, lining=tip, caps=(True, True))


def rope(path, r, angles=None):
    return tube(path, np.full((len(path), 3), r), around(10) if angles is None else angles, front=(0.3, 0.2, 1))
