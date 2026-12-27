"""Painting the hero's textures: smooth shapes, strokes and gradients on a canvas, and a PNG of it.

Only numpy, which Blender brings along. A shape is filled and a stroke drawn
by the distance to it, so edges are smooth at any size. Each colour also says
how it is drawn by the game (an `Ink`): in the city's accent, glowing, metal.
"""

import struct
import zlib
from dataclasses import dataclass

import numpy as np


@dataclass(frozen=True)
class Ink:
    """A colour (sRGB, 0..1), and what else it is: the city's accent tints it, it glows, it shines like metal."""

    rgb: tuple
    accent: float = 0.0
    glow: float = 0.0
    metal: float = 0.0

    @staticmethod
    def of(text, **kinds):
        return Ink(tuple(int(text[i : i + 2], 16) / 255 for i in (1, 3, 5)), **kinds)

    def channels(self):
        return np.array([*self.rgb, self.accent, self.glow, self.metal])


class Canvas:
    """Pixels to paint on. Coordinates are the caller's: `origin` and `scale` place them; y goes down."""

    def __init__(self, width, height, ground=None):
        self.pixels = np.zeros((height, width, 6))
        self.alpha = np.zeros((height, width))
        if ground:
            self.pixels[:] = ground.channels()
            self.alpha[:] = 1
        self.window(0, 0, width, height, 1.0)

    def window(self, x, y, w, h, scale):
        """Paint only in this rectangle of pixels from now on, its corner at (0, 0), `scale` pixels to a unit."""
        self.box, self.scale = (int(x), int(y), int(w), int(h)), scale
        return self

    def _cover(self, x0, y0, x1, y1):
        """The pixels within these bounds: their slice, and their coordinates."""
        bx, by, bw, bh = self.box
        s = self.scale
        ax, ay = max(0, int(np.floor(x0 * s)) - 2), max(0, int(np.floor(y0 * s)) - 2)
        ex, ey = min(bw, int(np.ceil(x1 * s)) + 2), min(bh, int(np.ceil(y1 * s)) + 2)
        if ex <= ax or ey <= ay:
            return None
        ys, xs = np.mgrid[ay:ey, ax:ex]
        return (slice(by + ay, by + ey), slice(bx + ax, bx + ex)), np.stack([(xs + 0.5) / s, (ys + 0.5) / s], -1)

    def _lay(self, where, amount, ink):
        amount = amount[..., None]
        under = self.alpha[where][..., None]
        out = amount + under * (1 - amount)
        colour = ink.channels() if isinstance(ink, Ink) else ink
        mixed = colour * amount + self.pixels[where] * under * (1 - amount)
        self.pixels[where] = np.where(out > 1e-6, mixed / np.maximum(out, 1e-6), self.pixels[where])
        self.alpha[where] = out[..., 0]

    def wash(self, ink, amount):
        """Over everything, as much as `amount(x, y)` says."""
        bx, by, bw, bh = self.box
        where, at = self._cover(0, 0, bw / self.scale, bh / self.scale)
        self._lay(where, np.clip(np.broadcast_to(amount(at[..., 0], at[..., 1]), at.shape[:2]), 0, 1), ink)

    def fill(self, points, ink, opacity=1.0, soft=0.0, within=None):
        """A closed shape. `soft`: how far its edge is blurred, in units. `within(x, y)`: fades it further."""
        p = np.asarray(points, float)
        edge = max(soft, 0.7 / self.scale)
        got = self._cover(*(p.min(0) - edge), *(p.max(0) + edge))
        if not got:
            return
        where, at = got
        away, inside = np.full(at.shape[:2], np.inf), np.zeros(at.shape[:2], bool)
        for a, b in zip(p, np.roll(p, -1, 0)):
            away = np.minimum(away, _to_segment(at, a, b)[0])
            if a[1] != b[1]:
                across = (a[1] > at[..., 1]) != (b[1] > at[..., 1])
                inside ^= across & (at[..., 0] < (b[0] - a[0]) * (at[..., 1] - a[1]) / (b[1] - a[1]) + a[0])
        amount = np.clip(0.5 + np.where(inside, away, -away) / (2 * edge) * (1 if soft else 1.4), 0, 1)
        if soft:
            amount = amount * amount * (3 - 2 * amount)
        if within is not None:
            amount = amount * np.clip(within(at[..., 0], at[..., 1]), 0, 1)
        self._lay(where, amount * opacity, ink)

    def stroke(self, points, width, ink, opacity=1.0, soft=0.0, closed=False):
        """A line, as wide as `width` (one number, or one at each point)."""
        p = np.asarray(points, float)
        w = np.broadcast_to(np.asarray(width, float), len(p)) / 2
        if closed:
            p, w = np.vstack([p, p[:1]]), np.append(w, w[0])
        edge = max(soft, 0.7 / self.scale)
        got = self._cover(*(p.min(0) - w.max() - edge), *(p.max(0) + w.max() + edge))
        if not got:
            return
        where, at = got
        inside = np.full(at.shape[:2], -np.inf)
        for a, b, wa, wb in zip(p, p[1:], w, w[1:]):
            away, t = _to_segment(at, a, b)
            inside = np.maximum(inside, wa + (wb - wa) * t - away)
        self._lay(where, np.clip(0.5 + inside / (2 * edge) * (1 if soft else 1.4), 0, 1) * opacity, ink)

    def dot(self, x, y, rx, ink, ry=None, **how):
        a = np.linspace(0, np.pi * 2, 40, endpoint=False)
        self.fill(np.stack([x + np.cos(a) * rx, y + np.sin(a) * (rx if ry is None else ry)], 1), ink, **how)

    def rgba(self):
        return np.dstack([self.pixels[..., :3], self.alpha])

    def kinds(self):
        return self.pixels[..., 3:6]


def _to_segment(at, a, b):
    d = b - a
    t = np.clip(((at - a) @ d) / max(d @ d, 1e-12), 0, 1)
    return np.linalg.norm(at - a - t[..., None] * d, axis=-1), t


def bend(points, n=48, closed=False):
    """A smooth line through points on the canvas."""
    p = np.asarray(points, float)
    p = np.vstack([p[-1:], p, p[:2]]) if closed else np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    spans = len(p) - 3
    for k in range(spans):
        s = np.linspace(0, 1, max(2, n // spans), endpoint=not closed and k == spans - 1)[:, None]
        a, b, c, d = p[k : k + 4]
        out.append(0.5 * (2 * b + (c - a) * s + (2 * a - 5 * b + 4 * c - d) * s**2 + (3 * b - a - 3 * c + d) * s**3))
    return np.vstack(out)


def line(c, points, width, ink, **how):
    c.stroke(bend(points) if len(points) > 2 else points, width, ink, **how)


def stitched(c, points, ink, width=1.6, dash=7, gap=5):
    p = bend(points, 200) if len(points) > 2 else np.linspace(points[0], points[1], 200)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    for start in np.arange(0, along[-1] - dash, dash + gap):
        ends = np.linspace(start, start + dash, 3)
        c.stroke(np.stack([np.interp(ends, along, p[:, k]) for k in (0, 1)], 1), width, ink)


def half(pixels):
    """At half the size."""
    return (pixels[::2, ::2] + pixels[1::2, ::2] + pixels[::2, 1::2] + pixels[1::2, 1::2]) / 4


def save_png(path, pixels):
    """Three or four channels, 0..1."""
    data = (np.clip(pixels, 0, 1) * 255 + 0.5).astype(np.uint8)
    h, w, channels = data.shape
    # Each row as its difference from the one above: flat colour packs to almost nothing.
    up = np.vstack([data[:1], data[1:] - data[:-1]]).reshape(h, -1)
    raw = np.hstack([np.full((h, 1), 2, np.uint8), up]).tobytes()
    chunk = lambda kind, body: struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))  # noqa: E731
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, {3: 2, 4: 6}[channels], 0, 0, 0)))
        f.write(chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))
