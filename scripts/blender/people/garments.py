"""Clothes for anyone of the cast, from the same body: shells round the trunk, sleeves, skirts, trousers, shoes, and what is put on them.

Each piece is named, and painted by that name (a `Sheet` packs the pieces of
one character into a texture). Rows go down, columns from the front round by
the left, as everywhere.
"""

import math

import numpy as np

from . import rig
from .pieces import LEG, at_hand, block, down, edged, folds, put, spread, turned_in
from .paint import Canvas, half
from .rig import ARM, SHOULDER, mirrored
from .shapes import around, bump, curve, push, rings, smoothstep, through, tube

__all__ = ["Sheet", "Shell", "block", "folds", "mirrored"]


class Sheet:
    """One character's cloth texture: pieces, a pixel to the millimetre, and plain colours.

    `pieces`: {name: (width, height, paint)}; `paint(canvas, w, h)` draws it.
    `plain`: {name: Ink}.
    """

    WIDTH = 1600
    GAP = 6
    SWATCH = 40

    def __init__(self, pieces, plain):
        self.pieces, self.plain, self.at = pieces, plain, {}
        x = y = row = self.GAP
        row = 0
        for name, (w, h, _) in sorted(pieces.items(), key=lambda p: -p[1][1]):
            if x + w + self.GAP > self.WIDTH:
                x, y, row = self.GAP, y + row + self.GAP, 0
            self.at[name] = (x, y, w, h)
            x, row = x + w + self.GAP, max(row, h)
        y += row + self.GAP
        for k, name in enumerate(plain):
            self.at[name] = (self.GAP + k * self.SWATCH, y, self.SWATCH, self.SWATCH)
        self.height = int(math.ceil((y + self.SWATCH + self.GAP) / 32) * 32)

    def atlas(self, name, u, v):
        x, y, w, h = self.at[name]
        u, v = np.broadcast_arrays(np.clip(u, 0.6 / w, 1 - 0.6 / w), np.clip(v, 0.6 / h, 1 - 0.6 / h))
        return np.stack([(x + u * w) / self.WIDTH, (y + v * h) / self.height], -1)

    def paint(self):
        ground = next(iter(self.plain.values()))
        c = Canvas(self.WIDTH, self.height, ground)
        for name, ink in self.plain.items():
            c.window(*self.at[name], 1.0).wash(ink, lambda x, y: np.ones_like(x))
        for name, (w, h, paint) in self.pieces.items():
            x, y, _, _ = self.at[name]
            # A little beyond its edge, so that a neighbour never shows.
            paint(c.window(x, y, w, h, 1.0), w, h)
        return c.rgba()[..., :3], half(c.kinds())


def plain(ink, shade=None, fold=0.5):
    """A piece of one colour, darker to its hem."""

    def paint(c, w, h):
        c.wash(ink, lambda x, y: np.ones_like(x))
        if shade:
            c.wash(shade, lambda x, y: fold * smoothstep(0.45, 1.0, y / h))

    return paint


class Shell:
    """A piece round the trunk. `keys`: (z, y, half width, front, back), top first; `gap`: how far it stands open in front, radians, at each z."""

    def __init__(self, keys, rows=28, gap=None, power=0.93):
        self.keys, self.rows, self.power = keys, down(keys, rows), power
        self.gap = (lambda z: np.zeros_like(z)) if gap is None else (lambda z: through([(-k, g) for k, g in gap], at=-np.asarray(z, float).ravel())[:, 0].reshape(np.shape(z)))

    def at(self, a, z, lift=0.0):
        """A point on it, `lift` over it: round by angle `a` (0 the front), at height z."""
        a, z = np.broadcast_arrays(np.asarray(a, float), np.asarray(z, float))
        got = through([(-r[0], *r[1:]) for r in self.keys], at=-z.ravel())
        s, c = np.sin(a).ravel(), np.cos(a).ravel()
        s, c = np.sign(s) * np.abs(s) ** self.power, np.sign(c) * np.abs(c) ** self.power
        w, f, b = (got[:, 1] + lift), (got[:, 2] + lift), (got[:, 3] + lift)
        return np.stack([w * s, got[:, 0] - np.where(c > 0, f, b) * c, z.ravel()], -1).reshape(*a.shape, 3)

    def add(self, m, name, bones=rig.torso, creases=(), columns=44, hem=True, **how):
        z = self.rows[:, 2:3]
        gap = self.gap(z)
        open_ = bool(gap.max() > 0.001)
        a = gap + np.linspace(0, 1, columns + 1) * (math.tau - 2 * gap)
        p = rings(self.rows, a, power=self.power)
        v = np.linspace(0, 1, len(self.rows))[:, None]
        if creases:
            p = push(p, folds(v, a, *creases))
        if open_:
            p = edged(p)
        u = np.linspace(0, 1, p.shape[1]) if open_ else a[0] / math.tau
        long = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=2).mean(1))])
        v = (long / long[-1])[:, None]
        if hem:
            p = turned_in(p, by=0.007, up=0.012)
            v = np.concatenate([v, v[-1:], v[-1:]])
        m.add("cloth", p, (name, np.broadcast_to(u, p.shape[:2]), np.broadcast_to(v, p.shape[:2])), bones(p) if callable(bones) else bones, **how)
        return self

    def flap(self, m, name, z0, z1, inner, outer, lift=(0.004, 0.009), rows=14, columns=6, both=True, **how):
        """Something lying on it, a lapel or a collar's point: between two edges, each [(how far down 0..1, angle)]."""
        t = np.linspace(0, 1, rows)
        z = z0 + (z1 - z0) * t
        a0, a1 = through(inner, at=t)[:, 0], through(outer, at=t)[:, 0]
        q = np.linspace(0, 1, columns)[None]
        a = a0[:, None] + (a1 - a0)[:, None] * q
        up = lift[0] + (lift[1] - lift[0]) * np.sin(q * math.pi * 0.62)
        for s in (1, -1) if both else (1,):
            p = self.at(a, np.broadcast_to(z[:, None], a.shape), 0.0)
            out = p - np.stack([np.zeros_like(a), np.full_like(a, 0.008), p[..., 2]], -1)
            p = p + out / np.linalg.norm(out, axis=-1, keepdims=True) * up[..., None]
            uv = (name, np.broadcast_to(q, a.shape), np.broadcast_to(t[:, None], a.shape)) if m.painted(name) else (name, 0.5, 0.5)
            put(m, p, uv, rig.torso, s, **{"ink": 0.8, **how})


# --- Arms. ---


def sleeves(m, name, keys, creases=(), columns=28, rows=36, hem=True, **how):
    """Both. `keys`: (how far along the arm from the shoulder, how wide, how deep), in metres."""
    a = around(columns)
    along = np.linspace(keys[0][0], keys[-1][0], rows)
    r = through(keys, at=along)
    path = SHOULDER + along[:, None] * ARM + np.stack([0 * along, -0.008 * smoothstep(0.2, 0.5, along), 0 * along], 1)
    p = tube(path, np.column_stack([r[:, 0], r[:, 1], r[:, 1]]), a)
    v = np.linspace(0, 1, rows)[:, None]
    if creases:
        p = push(p, folds(v, a, *creases))
    uv = spread(p, a)
    if hem:
        p = turned_in(p, by=0.006, up=0.012)
        uv = tuple(np.concatenate([c, c[-1:], c[-1:]]) for c in uv)
    for side, s in rig.SIDES:
        put(m, p, (name, *uv), lambda q, side=side, s=s: rig.arm(q, side, s), s, caps=(True, False), **how)


#: A sleeve's folds, at the elbow and above the cuff.
SLEEVE_FOLDS = ((0.50, 0.030, 0.0042, 0.3, 0.045), (0.57, 0.026, 0.0042, -0.4, -0.04), (0.85, 0.030, 0.0036, 1.2, 0.035), (0.91, 0.024, 0.0036, 3.6, -0.03), (0.20, 0.035, 0.0032, 4.4, 0.05), (0.30, 0.035, 0.0030, 4.2, -0.05))


def hands(m, glove=None, fingers=True):
    """Bare; or gloved in `glove` (a plain colour's name): to the middle of the fingers, or all of them (`fingers` False)."""
    a = around(18)
    k = through([(-0.050, 0.000, 0.0205, 0.0255), (-0.005, 0.000, 0.0188, 0.0250), (0.020, 0.002, 0.0172, 0.0305), (0.055, 0.002, 0.0158, 0.0375), (0.078, 0.001, 0.0140, 0.0365), (0.092, 0.000, 0.0085, 0.0320)], n=16)
    along = np.linspace(-0.050, 0.092, 16)
    palm = tube(at_hand(along, k[:, 0], 0 * along), np.column_stack([k[:, 1], k[:, 2], k[:, 2]]), a, power=0.86)
    full = glove and not fingers
    for side, s in rig.SIDES:
        where = {"hand" + side: 1.0}
        if glove:
            put(m, palm, (glove, 0.5, 0.5), where, s, ink=0.6, caps=(False, True))
        else:
            put(m, palm, (0, 0), where, s, material="skin", ink=0.5, caps=(False, True))
        tubes = []
        for index, (front, length, r) in enumerate(((0.0265, 0.068, 0.0078), (0.0090, 0.077, 0.0081), (-0.0090, 0.071, 0.0078), (-0.0258, 0.055, 0.0070))):
            t = np.linspace(0, 1, 14)
            d = 0.070 + t * (length + 0.012)
            path = at_hand(d - 0.004 * t**2, front * (1 - 0.10 * t), -(0.30 + 0.07 * index) * length * t**2 * 0.55 + 0.001)
            tip = np.sqrt(np.maximum(1 - smoothstep(0.80, 1.0, t) * 0.97, 0.02))
            knuckle, bent = smoothstep(0.070, 0.095, d)[:, None], smoothstep(0.108, 0.130, d)[:, None]
            tubes.append((t, path, r * (1.04 - 0.20 * t) * tip, {"hand" + side: 1 - knuckle, "fingers" + side: knuckle * (1 - bent), "tips" + side: knuckle * bent}, 0.40))
        t = np.linspace(0, 1, 14)
        into = smoothstep(0.20, 0.45, t)[:, None]
        tubes.append((t, curve([at_hand(0.006, 0.013, -0.004), at_hand(0.030, 0.032, -0.011), at_hand(0.055, 0.044, -0.019), at_hand(0.080, 0.048, -0.026)], 14), (0.0125 - 0.0048 * t) * np.sqrt(np.maximum(1 - smoothstep(0.83, 1.0, t) * 0.97, 0.02)), {"hand" + side: 1 - into, "thumb" + side: into}, 0.62))
        for t, path, r, bones, to in tubes:
            if full:
                put(m, tube(path, np.repeat((r * 1.10)[:, None], 3, 1), around(12)), (glove, 0.5, 0.5), bones, s, ink=0.5, caps=(False, True))
                continue
            bare = t > (to - 0.10 if glove else -1)
            put(m, tube(path, np.repeat(r[:, None], 3, 1), around(12))[bare], (0, 0), {b: w[bare] for b, w in bones.items()}, s, material="skin", ink=0.45, caps=(False, True))
            if glove:
                g = t < to
                put(m, turned_in(tube(path[g], np.repeat((r[g] * 1.14)[:, None], 3, 1), around(12)), by=0.003, up=0.004), (glove, 0.5, 0.5), {b: np.concatenate([w[g], w[g][-1:], w[g][-1:]]) for b, w in bones.items()}, s, ink=0.5)


# --- Skin under it all. ---


def chest_skin(m, low=1.24):
    """The throat and the chest, where a neckline shows them."""
    keys = [(1.4560, 0.0200, 0.0385, 0.0385, 0.0400), (1.4330, 0.0190, 0.0420, 0.0415, 0.0430), (1.4140, 0.0170, 0.0540, 0.0440, 0.0520), (1.3980, 0.0150, 0.0860, 0.0500, 0.0640), (1.3720, 0.0120, 0.1170, 0.0700, 0.0800), (1.3250, 0.0080, 0.1270, 0.0910, 0.0880), (low, 0.0060, 0.1300, 0.0990, 0.0860)]
    p = rings(down(keys, 24), around(36), power=0.95)
    x, z = p[..., 0], p[..., 2]
    # The collarbones.
    p[..., 1] -= 0.0026 * np.exp(-(((z - 1.4030 - 0.10 * np.abs(x)) / 0.0050) ** 2)) * (np.abs(x) > 0.008) * (np.abs(x) < 0.085) * (np.cos(around(36)) > 0)
    m.add("skin", p, (0, 0), rig.torso(p), ink=0.5, shade=0.5 - 0.22 * smoothstep(1.425, 1.450, z))


BARE_LEG = [
    (0.9200, 0.0740, 0.0060, 0.0700, 0.0800, 0.0960), (0.8600, 0.0780, 0.0060, 0.0745, 0.0820, 0.0960), (0.7900, 0.0800, 0.0050, 0.0715, 0.0780, 0.0840), (0.6800, 0.0825, 0.0010, 0.0615, 0.0690, 0.0690), (0.5700, 0.0850, -0.0040, 0.0520, 0.0575, 0.0560),
    (0.5000, 0.0865, -0.0070, 0.0465, 0.0510, 0.0480), (0.4600, 0.0870, -0.0060, 0.0455, 0.0480, 0.0480), (0.4000, 0.0880, 0.0000, 0.0465, 0.0440, 0.0560), (0.3300, 0.0890, 0.0050, 0.0460, 0.0420, 0.0610), (0.2400, 0.0900, 0.0110, 0.0385, 0.0370, 0.0480),
    (0.1500, 0.0910, 0.0130, 0.0300, 0.0310, 0.0340), (0.1000, 0.0920, 0.0120, 0.0310, 0.0340, 0.0360),
]


def legs(m, name=None, keys=BARE_LEG, top=None, low=None, creases=(), grow=0.0, rows=44, hem=False, follow=rig.leg, **how):
    """Both legs: bare (no name), or in tights, socks or trousers of these keys (z, x, y, across, front, back)."""
    z = np.linspace(top or keys[0][0], low or keys[-1][0], rows)
    k = through([(-r[0], *r[1:]) for r in keys], at=-z)
    a = around(28)
    p = rings(np.column_stack([k[:, 0], k[:, 1], z, k[:, 2:] + grow]), a, power=0.98)
    if not name:
        # The knee.
        p[..., 1] -= 0.0035 * np.exp(-(((p[..., 2] - 0.485) / 0.022) ** 2)) * np.clip(np.cos(a), 0, 1) ** 3
    v = np.linspace(0, 1, rows)[:, None]
    if creases:
        p = push(p, folds(v, a, *creases))
    uv = spread(p, a)
    if hem:
        p = turned_in(p, by=0.006, up=0.012)
        uv = tuple(np.concatenate([c, c[-1:], c[-1:]]) for c in uv)
    inner = 0.10 * smoothstep(0.2, 0.9, np.cos(a + math.pi / 2)) * smoothstep(0.5, 0.85, p[..., 2])
    for side, s in rig.SIDES:
        if name:
            put(m, p, (name, *uv), lambda q, side=side: follow(q, side), s, shade=0.5 - inner, **{"ink": 0.8, **how})
        else:
            put(m, p, (0, 0), lambda q, side=side: follow(q, side), s, material="skin", shade=0.5 - inner, **{"ink": 0.7, **how})


TROUSER_FOLDS = ((0.55, 0.016, 0.0036, 3.14, 0.015), (0.60, 0.016, 0.0040, 3.0, -0.016), (0.90, 0.020, 0.0050, 0.8, 0.02), (0.95, 0.016, 0.0050, 3.8, -0.015), (0.12, 0.025, 0.0036, 0.3, 0.05))
TROUSERS = [*LEG[:-2], (0.3400, 0.0900, 0.0060, 0.0520, 0.0520, 0.0620), (0.2000, 0.0910, 0.0100, 0.0480, 0.0520, 0.0560), (0.1050, 0.0920, 0.0080, 0.0490, 0.0620, 0.0560)]


def pelvis(m, name, low=0.812, grow=0.0, seat=0.0, bones="hips", **how):
    """`seat`: how much fuller it is behind."""
    keys = [(1.0250, 0.0090, 0.1100, 0.0860, 0.0850), (0.9800, 0.0080, 0.1260, 0.0920, 0.0990), (0.9300, 0.0070, 0.1420, 0.0970, 0.1110), (0.8850, 0.0070, 0.1500, 0.0970, 0.1150), (0.8500, 0.0080, 0.1400, 0.0900, 0.1060), (0.8250, 0.0090, 0.0950, 0.0720, 0.0840), (low, 0.0090, 0.0400, 0.0400, 0.0480)]
    a = around(40)
    rows = down(keys, 20)
    rows[:, 3:] += grow
    p = rings(rows, a, power=0.93)
    p[..., 1] += seat * bump(np.abs(p[..., 0]), 0.062, 0.050) * bump(p[..., 2], 0.895, 0.062) * smoothstep(0.1, 0.7, -np.cos(a))
    m.add("cloth", p, (name, *spread(p, a)), bones(p) if callable(bones) else bones, shade=0.5 - 0.2 * (1 - smoothstep(0.81, 0.87, p[..., 2])), caps=(False, True), **{"ink": 0.8, **how})


# --- Skirts. ---


def skirt(m, name, top, low, widths, pleats=0, deep=0.0, chains=8, joints=3, wave=0.0, lining=0.0):
    """All round, from `top` to `low`, hanging on chains of bones. `widths`: (how far down 0..1, half width, front, back)."""
    columns, rows = max(48, pleats * 4), 26
    a = around(columns)
    t = np.linspace(0, 1, rows)

    def surface(a, t):
        a, t = np.broadcast_arrays(a, t)
        k = through(widths, at=t.ravel()).reshape(*t.shape, 3)
        out = deep * smoothstep(0.0, 0.35, t) * np.abs(((a / math.tau * pleats) % 1) * 2 - 1) if pleats else wave * t**1.2 * np.sin(a * 7 + 0.5)
        s, c = np.sin(a), np.cos(a)
        return np.stack([s * (k[..., 0] + out), 0.008 - c * (np.where(c > 0, k[..., 1], k[..., 2]) + out), top + (low - top) * t], -1)

    p = surface(a[None], t[:, None])
    names = [f"skirt{'abcdefghijkl'[k]}" for k in range(chains)]
    start = 0.10
    for k, chain in enumerate(names):
        at = start + (1 - start) * np.arange(joints) / joints
        m.chains[chain] = ("hips", [surface(np.array(k * math.tau / chains), np.array(x)) for x in at])
    round_ = (a / math.tau * chains) % chains
    along = np.interp(t, start + (1 - start) * np.arange(joints + 1) / joints, np.arange(joints + 1))
    hips = (1 - smoothstep(0.0, start * 2.2, t))[:, None] * np.ones((1, columns + 1))
    bones = {"hips": hips}
    for k, chain in enumerate(names):
        away = np.abs(round_ - k)
        beside = np.clip(1 - np.minimum(away, chains - away), 0, 1)[None]
        for j in range(joints):
            share = (smoothstep(j - 0.5, j + 0.5, along) if j else np.ones(rows)) - (smoothstep(j + 0.5, j + 1.5, along) if j < joints - 1 else 0)
            bones[f"{chain}{j}"] = beside * share[:, None] * (1 - hips)
    uv = spread(p, a)
    p2 = turned_in(p, by=0.004, up=0.010)
    keep = lambda w: np.concatenate([w, w[-1:], w[-1:]])  # noqa: E731
    m.add("cloth", p2, (name, *(keep(c) for c in uv)), {b: keep(np.broadcast_to(w, p.shape[:2])) for b, w in bones.items()}, lining=lining, ink=0.9)
    return surface


def tails(m, name, surface, gap, columns=49, rows=30, chains=9, joints=4, lining=1.0, hem=True):
    """A coat's skirts, open in front: as a skirt, from one edge of the gap round to the other. `surface(a, t)`."""
    t = np.linspace(0, 1, rows)
    q = np.linspace(0, 1, columns)
    a = gap + q * (math.tau - 2 * gap)
    p = surface(a[None], t[:, None])
    names = [f"coat{'abcdefghijkl'[k]}" for k in range(chains)]
    start = 0.06
    for k, chain in enumerate(names):
        at = start + (1 - start) * np.arange(joints) / joints
        m.chains[chain] = ("hips", [surface(np.array(gap + k / (chains - 1) * (math.tau - 2 * gap)), np.array(x)) for x in at])
    along = np.interp(t, start + (1 - start) * np.arange(joints + 1) / joints, np.arange(joints + 1))
    hips = (1 - smoothstep(0.0, start * 2.4, t))[:, None] * np.ones((1, columns))
    bones = {"hips": hips}
    for k, chain in enumerate(names):
        beside = np.clip(1 - np.abs(q * (chains - 1) - k), 0, 1)[None]
        for j in range(joints):
            share = (smoothstep(j - 0.5, j + 0.5, along) if j else np.ones(rows)) - (smoothstep(j + 0.5, j + 1.5, along) if j < joints - 1 else 0)
            bones[f"{chain}{j}"] = beside * share[:, None] * (1 - hips)
    m.add("cloth", p, (name, np.broadcast_to(q[None], p.shape[:2]), np.broadcast_to(t[:, None], p.shape[:2])), bones, lining=lining)


# --- Shoes. ---


def shoes(m, upper, sole, collar=0.13, toe=0.0, heel=0.0, wide=0.0, thick=0.030, tall=0.0, open_=0.0):
    """A pair. `collar`: how high it reaches; `heel`: how much its heel is raised under it; `toe`: pointed; `thick`: its sole; `open_`: cut low over the foot (a pump)."""
    a = around(34)
    keys = [
        (collar, 0.0125, 0.0400 + wide, 0.0410 + wide, 0.0440 + wide), (0.1250, 0.0110, 0.0410 + wide, 0.0540, 0.0460 + wide), (0.0980, 0.0080, 0.0430 + wide, 0.0860, 0.0480 + wide),
        (0.0720, 0.0040, 0.0455 + wide, 0.1180, 0.0495 + wide), (0.0500, 0.0020, 0.0465 + wide, 0.1360, 0.0500 + wide), (thick - 0.004, 0.0020, 0.0465 + wide, 0.1390, 0.0500 + wide),
    ]
    keys = [k for k in keys if k[0] <= collar]
    if tall:
        keys = [(tall, 0.0110, 0.0460, 0.0460, 0.0560), (tall - 0.015, 0.0112, 0.0450, 0.0450, 0.0540), (0.170, 0.0125, 0.0400, 0.0410, 0.0440), *keys[1:]]
    rows = down(keys, 26)
    rows[:, 0] = 0.092

    def shaped(p):
        front = smoothstep(0.04, 0.145, -p[..., 1])
        p[..., 0] = 0.092 - 0.005 * front + (p[..., 0] - 0.092) * (1 - (0.16 + toe) * front)
        return p

    p = shaped(rings(rows, a, power=0.93))
    if open_:
        # The upper edge dips over the instep.
        edge = smoothstep(0.35, 0.0, np.linspace(0, 1, len(rows)))[:, None]
        p[..., 2] -= open_ * edge * np.clip(np.cos(a), 0, 1) ** 1.5
    inner = [p[0] + (p[:1, :-1].mean(1) - p[0]) * 0.16 + (0, 0, -0.022), p[0] + (p[:1, :-1].mean(1) - p[0]) * 0.07]
    uv = spread(p, a)
    p = np.concatenate([inner, p])
    uv = tuple(np.concatenate([c[:1], c[:1], c]) for c in uv)
    under = []
    for z, g in ((thick, -0.001), (thick - 0.004, 0.003), (0.006, 0.003), (0.0, -0.002)):
        under.append((0.092, 0.0020, z, 0.0470 + wide + g, 0.1395 + g, 0.0505 + wide + g))
    q = shaped(rings(under, a, power=0.92))
    if heel:
        # Hollow under the arch: a heel behind, a thin sole before it.
        arch = np.exp(-(((q[..., 1] + 0.022) / 0.030) ** 2))
        q[..., 2] = np.where(q[..., 2] < thick * 0.5, q[..., 2] + arch * heel, q[..., 2])
    q[..., 2] += 0.006 * smoothstep(0.10, 0.15, -q[..., 1])
    for side, s in rig.SIDES:
        put(m, p, (upper, *uv), lambda g, side=side: rig.leg(g, side), s, ink=0.8)
        put(m, q, (sole, *spread(q, a)) if m.painted(sole) else (sole, 0.5, 0.5), lambda g, side=side: rig.leg(g, side), s, caps=(True, True), ink=0.8)


# --- Put on. ---


def cord(m, name, path, r, bones, **how):
    p = curve(path, max(12, len(path) * 5))
    weights = bones(np.linspace(0, 1, len(p))) if callable(bones) else bones
    if isinstance(weights, dict):
        weights = {b: (w[:, None] if np.ndim(w) else w) for b, w in weights.items()}
    m.add("cloth", tube(p, np.full((len(p), 3), r), around(8), front=(0.2, 0.3, 1)), (name, 0.5, 0.5), weights, caps=(True, True), **{"ink": 0.5, **how})


def disc(m, name, at, way, r, thick, bones, dome=0.5, **how):
    """A button, a stone, a badge: round, facing `way`."""
    at, way = np.asarray(at, float), np.asarray(way, float)
    way = way / np.linalg.norm(way)
    rows = [(-0.001, r), (thick * 0.6, r), (thick, r * 0.86), (thick * (1 + dome), r * 0.45), (thick * (1 + dome * 1.15), r * 0.04)]
    p = tube(np.array([at + way * d for d, _ in rows]), np.repeat(np.array([q for _, q in rows])[:, None], 3, 1), around(20), front=(0, 0.1, 1))
    m.add("cloth", p, (name, 0.5, 0.5), bones, caps=(True, True), **{"ink": 0.4, **how})


def bow(m, name, at, size, bones, ends=0.0):
    """Tied in two loops before the throat, with its ends hanging."""
    x, y, z = at
    for s in (1, -1):
        t = np.linspace(0, 1, 12)
        path = np.stack([x + s * size * (0.10 + t * 0.92), y - 0.006 * np.sin(t * math.pi), z + 0.004 * np.sin(t * math.pi)], 1)
        high = size * (0.16 + 0.34 * np.sin(np.clip(t * 1.15, 0, 1) * math.pi * 0.62))
        p = tube(path, np.stack([high, 0.005 + 0.006 * np.sin(t * math.pi), 0.003 * np.ones(12)], 1), around(14), front=(0, -1, 0))
        m.add("cloth", p, (name, *spread(p, around(14))) if m.painted(name) else (name, 0.5, 0.5), bones, caps=(True, True), ink=0.5)
        if ends:
            block(m, (name, 0.5, 0.5), (x + s * size * 0.30, y + 0.003, z - ends * 0.55), (size * 0.46, 0.005, ends), bones, tilt=0.05, ink=0.5, round_by=0.3)
    block(m, (name, 0.5, 0.5), (x, y - 0.006, z), (size * 0.34, 0.016, size * 0.44), bones, ink=0.5)
