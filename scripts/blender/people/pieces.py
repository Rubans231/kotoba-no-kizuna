"""What every garment is made of: a grid's place in its texture, hems and folds, soft boxes, and the way onto both sides of the body."""

import math

import numpy as np

from . import rig
from .rig import ARM, WRIST
from .shapes import around, bump, rings, through


def spread(points, angles):
    """A grid's own UV: round it by angle, down it by how far it is."""
    down = np.linalg.norm(np.diff(points, axis=0), axis=2).mean(1)
    v = np.concatenate([[0], np.cumsum(down)])
    v = v / v[-1]
    return np.broadcast_to(np.asarray(angles) / math.tau, points.shape[:2]), np.broadcast_to(v[:, None], points.shape[:2])


def turned_in(points, by=0.012, up=0.02):
    """A hem with thickness: the cloth's last row folded inside."""
    last, middle = points[-1], points[-1, :-1].mean(0)
    inward = middle - last
    inward = inward / np.linalg.norm(inward, axis=1, keepdims=True)
    lift = points[-2] - last
    lift = lift / np.linalg.norm(lift, axis=1, keepdims=True)
    return np.concatenate([points, [last + inward * by * 0.5 - lift * 0.001, last + inward * by + lift * up]])


def folds(v, a, *creases):
    """How far cloth stands out: soft creases across it. Each: (where down it, how wide, how high, which side they're deepest, slant)."""
    out = np.zeros(np.broadcast(v, a).shape)
    for at, width, high, side, slant in creases:
        out = out + high * bump(v, at + slant * np.sin(a - side), width) * (0.55 + 0.45 * np.cos(a - side))
    return out


def block(m, material_uv, at, size, bones, turn=0.0, round_by=0.42, tilt=0.0, **how):
    """A soft-edged box: `size` across, deep, high; turned about z."""
    w, d, h = (v / 2 for v in size)
    e = min(w, d, h) * 0.35
    rows = [(0, 0, h, w - e * 1.6, d - e * 1.6, d - e * 1.6), (0, 0, h - e * 0.3, w - e * 0.4, d - e * 0.4, d - e * 0.4), (0, 0, h - e, w, d, d), (0, 0, -h + e, w, d, d), (0, 0, -h + e * 0.3, w - e * 0.4, d - e * 0.4, d - e * 0.4), (0, 0, -h, w - e * 1.6, d - e * 1.6, d - e * 1.6)]
    a = around(24)
    p = rings(rows, a, power=round_by)
    ct, st = math.cos(tilt), math.sin(tilt)
    p = np.stack([p[..., 0], p[..., 1] * ct - p[..., 2] * st, p[..., 1] * st + p[..., 2] * ct], -1)
    c, s = math.cos(turn), math.sin(turn)
    p = np.stack([p[..., 0] * c - p[..., 1] * s, p[..., 0] * s + p[..., 1] * c, p[..., 2]], -1) + np.asarray(at, float)
    uv = material_uv if not isinstance(material_uv, str) else (material_uv, *spread(p, a))
    m.add("cloth", p, uv, bones(p) if callable(bones) else bones, caps=(True, True), **how)


def down(keys, n):
    """Rows of a standing piece, from (z, y, half width, front, back), top first."""
    k = np.asarray(keys, float)
    z = np.linspace(k[0, 0], k[-1, 0], n)
    got = through([(-r[0], *r[1:]) for r in keys], at=-z)
    return np.column_stack([np.zeros(n), got[:, 0], z, got[:, 1:]])


def edged(p, by=0.94):
    """The open edges of a garment, turned in."""
    return np.concatenate([p[:, :1] * (by, by, 1) + (0, 0.004, 0), p, p[:, -1:] * (by, by, 1) + (0, 0.004, 0)], axis=1)


def put(m, p, uv, bones, s, **how):
    """On the left as modelled; on the right mirrored."""
    p = p if s > 0 else p * np.array([-1, 1, 1])
    m.add("cloth" if "material" not in how else how.pop("material"), p, uv, bones(p) if callable(bones) else bones, flip=s < 0, **how)


OUTWARD = np.array([math.cos(rig.ARM_OUT), 0, math.sin(rig.ARM_OUT)])


def at_hand(along, front, out):
    """In the left hand: along it from the wrist, to the thumb's side, to its back."""
    return WRIST + np.asarray(along)[..., None] * ARM + np.asarray(front)[..., None] * np.array([0, -1, 0]) + np.asarray(out)[..., None] * OUTWARD


#: A leg in trousers: z, x, y, across, front, back.
LEG = [
    (0.9300, 0.0700, 0.0040, 0.0700, 0.0860, 0.1000), (0.8600, 0.0770, 0.0060, 0.0770, 0.0870, 0.1020), (0.7900, 0.0800, 0.0060, 0.0745, 0.0830, 0.0900), (0.6800, 0.0830, 0.0020, 0.0660, 0.0750, 0.0760), (0.5700, 0.0860, -0.0040, 0.0575, 0.0640, 0.0620),
    (0.4800, 0.0880, -0.0060, 0.0525, 0.0575, 0.0550), (0.4100, 0.0890, 0.0000, 0.0535, 0.0540, 0.0620), (0.3400, 0.0900, 0.0060, 0.0570, 0.0560, 0.0670), (0.2900, 0.0910, 0.0080, 0.0500, 0.0500, 0.0580),
]
