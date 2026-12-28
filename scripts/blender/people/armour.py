"""What the main character wears, after her sheet: a cropped jacket with a plated shoulder over a harness, a pleated skirt over a paler one, belts with pouches, stockings and heeled boots.

The sheet has a ruler: heights and widths here are read off it (`up`, in
metres as she stands), and brought back to the body everything is modelled on.
"""

import math

import numpy as np

from . import rig
from .garments import BARE_LEG, Sheet, Shell, SLEEVE_FOLDS, disc, hands, legs, pelvis, plain
from .paint import Ink, bend, line
from .pieces import OUTWARD, block, down, edged, folds, put, spread, turned_in
from .rig import ARM, SHOULDER, Build, moved
from .shapes import around, bump, curve, push, rings, smoothstep, through, tube, unit

#: Eight heads tall, and in heels.
BUILD = Build(
    heights=((1.400, 1.400), (1.4708, 1.4708), (1.5110, 1.5148), (1.5510, 1.5585), (1.6000, 1.6030), (1.6600, 1.6545), (1.7180, 1.7010), (1.8000, 1.7670)),
    head=1.07, up=0.012, slim=0.9,
    stature=((0.0, 0.0), (0.095, 0.140), (0.480, 0.530), (0.905, 0.948), (1.045, 1.094), (1.175, 1.206), (1.372, 1.384), (1.415, 1.420), (1.6, 1.6)),
)

NAVY, NAVY_DEEP, NAVY_LIT = Ink.of("#484d5f"), Ink.of("#313544"), Ink.of("#6a7087")
SUIT, SUIT_DEEP = Ink.of("#474956"), Ink.of("#32343f")
BLACK, LEATHER, EDGE = Ink.of("#3b3c43"), Ink.of("#585a63"), Ink.of("#1c1d22")
PALE, PALE_DEEP = Ink.of("#e0e1e6"), Ink.of("#adafc0")
UNDER, UNDER_DEEP = Ink.of("#b4b3bf"), Ink.of("#8b8a9c")
STEEL, STEEL_DEEP = Ink.of("#a3a6ae", metal=1), Ink.of("#81848d", metal=1)
GLOW = Ink.of("#f4ffff", accent=1, glow=1)
SHEER, SHEER_DEEP, SHEER_LIT = Ink.of("#7d6762"), Ink.of("#544444"), Ink.of("#a58d83")


# --- Painted. ---


def _jacket(c, w, h):
    c.wash(NAVY, lambda x, y: np.ones_like(x))
    c.wash(NAVY_DEEP, lambda x, y: 0.5 * smoothstep(0.55, 1.0, y / h))
    for s in (0, 1):
        at = lambda d: s * w + (1 - 2 * s) * d  # noqa: B023, E731
        c.stroke([(at(5), 0), (at(5), h)], 8, NAVY_LIT)
        # A seam down the front, its zip, and a slanting pocket.
        c.stroke([(at(74), 80), (at(66), h)], 3, EDGE)
        c.stroke([(at(79), 120), (at(71), h)], 1.6, STEEL)
        c.stroke([(at(96), 168), (at(142), 212)], 9, EDGE)
        c.stroke([(at(98), 170), (at(140), 210)], 4, STEEL_DEEP)
        c.stroke([(at(118), 92), (at(190), 78), (at(w / 2), 84)], 3, EDGE)
        c.stroke([(at(150), 84), (at(160), h)], 2.4, EDGE)
    # A light on her left breast.
    c.stroke([(70, 130), (84, 116)], 11, EDGE)
    c.stroke([(72, 128), (82, 118)], 6, GLOW)


def _band(c, w, h):
    c.wash(NAVY, lambda x, y: np.ones_like(x))
    for y in (3, h - 3):
        c.stroke([(0, y), (w, y)], 3, EDGE)
    for x in np.linspace(70, w - 70, 8):
        c.fill([(x - 9, -2), (x + 9, -2), (x + 9, h + 2), (x - 9, h + 2)], NAVY_LIT)
        for s in (-9, 9):
            c.stroke([(x + s, 0), (x + s, h)], 2, EDGE)


def _sleeve(pale):
    def paint(c, w, h):
        c.wash(NAVY, lambda x, y: np.ones_like(x))
        c.wash(NAVY_DEEP, lambda x, y: 0.45 * smoothstep(0.5, 1.0, y / h))
        # Round it from the front by the outer side: the inner side is the last quarter.
        # Folds, as they are inked: sharp, to and fro, most at the elbow and over the cuff.
        for x, y, long, high, lean in ((0.10, 0.40, 0.26, 26, 18), (0.52, 0.46, 0.24, 24, -16), (0.34, 0.58, 0.30, 34, 22), (0.02, 0.66, 0.24, 30, -20), (0.58, 0.70, 0.28, 34, 20), (0.22, 0.80, 0.30, 30, -18), (0.66, 0.88, 0.24, 24, 14), (0.05, 0.90, 0.22, 22, 12)):
            x, y, long = x * w, y * h, long * w
            c.fill([(x, y), (x + long * 0.45, y - high * 0.35 + lean * 0.4), (x + long, y + lean), (x + long * 0.55, y + high * 0.25 + lean * 0.5), (x + long * 0.2, y + high * 0.6)], NAVY_DEEP, 0.85)
            c.stroke([(x + 4, y - 5), (x + long * 0.45, y - high * 0.35 + lean * 0.4 - 5), (x + long - 6, y + lean - 5)], (1.5, 4, 1), NAVY_LIT, 0.7)
        if pale:
            for x0 in (0, w):
                c.fill([(x0 - w * 0.34, 104), (x0 - w * 0.18, 66), (x0 + w * 0.01, 92), (x0 + w * 0.06, h * 0.5), (x0 + w * 0.05, h + 9), (x0 - w * 0.36, h + 9), (x0 - w * 0.38, h * 0.5)], PALE)
                for y, d in ((0.50, 1), (0.62, -1), (0.74, 1), (0.86, -1)):
                    x = x0 - w * 0.16 + d * w * 0.10
                    c.fill([(x - w * 0.12 * d, h * y - 16), (x + w * 0.10 * d, h * y), (x - w * 0.12 * d, h * y + 22)], PALE_DEEP, 0.8)
                for way in ([(x0 - w * 0.34, 104), (x0 - w * 0.38, h * 0.5), (x0 - w * 0.36, h)], [(x0 + w * 0.01, 92), (x0 + w * 0.06, h * 0.5), (x0 + w * 0.05, h)]):
                    line(c, way, 3.4, EDGE)
            c.stroke([(w * 0.30, 150), (w * 0.30, h)], 9, EDGE)
            c.stroke([(w * 0.30, 150), (w * 0.30, h)], 6, PALE_DEEP)
            # A patch.
            c.fill([(w * 0.21, 70), (w * 0.36, 70), (w * 0.36, 92), (w * 0.21, 92)], EDGE)
            c.fill([(w * 0.22, 73), (w * 0.35, 73), (w * 0.35, 89), (w * 0.22, 89)], STEEL_DEEP)
        else:
            for x in (0.06, 0.56):
                c.stroke(bend([(w * x, 60), (w * (x + 0.02), h * 0.5), (w * x, h)]), 6, EDGE)
                c.stroke(bend([(w * x, 60), (w * (x + 0.02), h * 0.5), (w * x, h)]), 3, PALE_DEEP)

    return paint


def _cuff(c, w, h):
    c.wash(PALE, lambda x, y: np.ones_like(x))
    c.wash(PALE_DEEP, lambda x, y: 0.75 * smoothstep(0.2, 0.6, np.abs((x / w * 3) % 1 - 0.5) * 1.4) * smoothstep(0.1, 0.9, y / h))
    c.stroke([(0, h - 4), (w, h - 4)], 1.8, PALE_DEEP)
    c.stroke([(w * 0.30, 0), (w * 0.27, h)], 3, EDGE)


def _bracer(c, w, h):
    c.wash(LEATHER, lambda x, y: np.ones_like(x))
    c.wash(BLACK, lambda x, y: smoothstep(0.25, 0.5, np.abs((x / w + 0.10) % 0.5 - 0.25) * 2))
    for x in (w * 0.12, w * 0.62):
        c.stroke([(x, 0), (x, h)], 4, EDGE)
        c.stroke([(x, 0), (x, h * 0.8)], 1.6, STEEL)
    c.fill([(w * 0.12 - 5, 6), (w * 0.12 + 5, 6), (w * 0.12 + 3, 26), (w * 0.12 - 3, 26)], STEEL)


def _top(c, w, h):
    c.wash(SUIT, lambda x, y: np.ones_like(x))
    for x0 in (0, w):
        # A lighter place on each side of the breast, a seam below it.
        for s in (-1, 1):
            c.dot(x0 + s * 62, 46, 34, NAVY_LIT, 18, opacity=0.55, soft=16)
            c.stroke(bend([(x0 + s * 112, 20), (x0 + s * 96, 74), (x0 + s * 88, h)]), 2.4, EDGE)
        c.stroke(bend([(x0 - 40, 92), (x0, 98), (x0 + 40, 92)]), 1.8, SUIT_DEEP)
    # Its border, as wide all along.
    c.fill([(0, -9), (w, -9), (w, 17), (0, 17)], BLACK)
    c.stroke([(0, 18), (w, 18)], 2.4, EDGE)


def _suit(c, w, h):
    c.wash(SUIT, lambda x, y: np.ones_like(x))
    for x0 in (0, w):
        for s in (-1, 1):
            c.stroke(bend([(x0 + s * 58, 0), (x0 + s * 52, h * 0.45), (x0 + s * 66, h)]), 2.6, EDGE)
            # Cut out at the sides, in something paler.
            c.fill(bend([(x0 + s * 178, 16), (x0 + s * 118, 34), (x0 + s * 92, 74), (x0 + s * 104, 118), (x0 + s * 178, 132)], 60), LEATHER)
            c.stroke(bend([(x0 + s * 178, 16), (x0 + s * 118, 34), (x0 + s * 92, 74), (x0 + s * 104, 118)], 60), 3, EDGE)
            c.dot(x0 + s * 58, 66, 4, STEEL)
        c.stroke([(x0, 78), (x0, 104)], 3, SUIT_DEEP)


#: How many pleats; the skirt's texture is a pixel to the millimetre round its hem.
PLEATS = 16


def _skirt(c, w, h):
    c.wash(NAVY, lambda x, y: np.ones_like(x))
    c.wash(NAVY_DEEP, lambda x, y: 0.5 * smoothstep(0.30, 1.0, y / h))
    step = w / PLEATS
    for k in range(PLEATS + 1):
        # Each pleat: in shadow where it goes under the next, and its edge.
        c.fill([(k * step - 1, 0), (k * step + step * 0.34, 0), (k * step + step * 0.34, h), (k * step - 1, h)], NAVY_DEEP, 0.75, soft=7)
        c.stroke([(k * step, 0), (k * step, h)], 3, EDGE)
        c.stroke([(k * step - 5, 20), (k * step - 5, h)], 1.6, NAVY_LIT, 0.7)
    at = lambda degrees: (degrees % 360) / 360 * w  # noqa: E731
    # Where it opens on the paler one: netted, at her left in front; plain at her right, and behind.
    a, b = at(26), at(41)
    c.fill([(a + 8, 40), (b - 8, 40), (b + 6, h + 9), (a - 6, h + 9)], UNDER)
    c.fill([(a + 8, 40), (a + 16, 40), (a + 6, h + 9), (a - 6, h + 9)], UNDER_DEEP)
    mid = (a + b) / 2
    for k in range(9):
        y = 60 + k * 30
        c.stroke([(mid - 17, y), (mid, y + 15), (mid + 17, y)], 2.2, UNDER_DEEP)
        c.stroke([(mid - 17, y), (mid, y - 15), (mid + 17, y)], 2.2, UNDER_DEEP)
    for a, b in ((-33, -24), (-167, -158)):
        a, b = at(a), at(b)
        c.fill([((a + b) / 2, 70), (b + 4, h + 9), (a - 4, h + 9)], UNDER)
    # Her sign, and a line of print along the hem of the long panel.
    _sign(c, at(-11), h - 40, 13)
    for from_, to in ((-96, -68), (-150, -126)):
        c.stroke([(at(from_), h - 17), (at(to), h - 17)], 7, PALE_DEEP)
        for x in np.arange(at(from_), at(to), 6):
            c.stroke([(x, h - 22), (x + 1.5, h - 12)], 2, NAVY_DEEP)
    c.stroke([(0, h - 3), (w, h - 3)], 3, EDGE)


def _sign(c, x, y, size):
    """An arrow up through a hook."""
    c.stroke([(x, y - size * 1.5), (x, y + size)], 3, PALE)
    c.dot(x, y - size * 1.6, 4, PALE)
    c.stroke(bend([(x - size, y - size * 0.3), (x - size * 0.5, y - size * 0.8), (x, y - size), (x + size * 0.5, y - size * 0.8), (x + size, y - size * 0.3)]), 3, PALE)
    c.stroke(bend([(x + size * 0.6, y + size * 0.2), (x - size * 0.5, y + size * 0.5), (x - size * 0.2, y + size * 1.2), (x + size * 0.6, y + size * 0.9)]), 3, PALE)


def _under(c, w, h):
    c.wash(UNDER, lambda x, y: np.ones_like(x))
    step = w / PLEATS
    for k in range(PLEATS + 1):
        c.fill([(k * step - 1, 0), (k * step + step * 0.4, 0), (k * step + step * 0.4, h), (k * step - 1, h)], UNDER_DEEP, 0.8, soft=6)
        c.stroke([(k * step, 0), (k * step, h)], 2.4, Ink.of("#5c5b6c"))


def _tights(c, w, h):
    # Round the leg from its front: lighter where it faces you, darker to its sides, at the knee and below.
    c.wash(SHEER, lambda x, y: np.ones_like(x))
    c.wash(SHEER_LIT, lambda x, y: 0.75 * bump(((x / w + 0.5) % 1), 0.5, 0.085) * (1 - smoothstep(0.45, 0.75, y / h)))
    c.wash(SHEER_DEEP, lambda x, y: np.clip(0.75 * (1 - bump(((x / w + 0.5) % 1), 0.5, 0.17) - bump(x / w, 0.5, 0.17)), 0, 1))
    c.wash(SHEER_DEEP, lambda x, y: 0.75 * smoothstep(0.55, 1.0, y / h))
    for x0 in (0, w):
        for s in (-1, 1):
            c.stroke(bend([(x0 + s * 16, h * 0.60), (x0 + s * 25, h * 0.66), (x0 + s * 20, h * 0.73)]), 3, SHEER_DEEP, 0.8)


def _boot(c, w, h):
    c.wash(NAVY_DEEP, lambda x, y: np.ones_like(x))
    c.wash(NAVY, lambda x, y: 0.9 * bump(((x / w + 0.5) % 1), 0.5, 0.14))
    for x0 in (0, w):
        # The shin's plate, to a point, and the light under it.
        for s in (-1, 1):
            c.stroke([(x0 + s * 34, 0), (x0 + s * 34, 62), (x0, 104)], 3, EDGE)
            c.stroke([(x0 + s * 31, 84), (x0, 118)], 7, GLOW)
            c.stroke([(x0 + s * 16, 122), (x0 + s * 12, h * 0.60)], 3, EDGE)
            c.stroke([(x0 + s * 50, 110), (x0 + s * 40, h * 0.60)], 2, NAVY_LIT, 0.6)
        c.fill([(x0 - 17, 30), (x0 + 17, 30), (x0, 54)], STEEL_DEEP)
        # The toe's cap.
        c.stroke([(x0 - 84, h * 0.90), (x0 - 40, h * 0.845), (x0, h * 0.835), (x0 + 40, h * 0.845), (x0 + 84, h * 0.90)], 3, NAVY_LIT)
        c.stroke([(x0, h * 0.62), (x0, h * 0.83)], 10, EDGE)
        c.stroke([(x0, h * 0.62), (x0, h * 0.83)], 6, NAVY)


def _collar(c, w, h):
    c.wash(NAVY, lambda x, y: np.ones_like(x))
    c.stroke([(0, 4), (w, 4)], 7, NAVY_LIT)
    for x in (26, w - 26):
        c.stroke([(x, 26), (x, 44)], 8, GLOW)


def _collar_in(c, w, h):
    c.wash(PALE, lambda x, y: np.ones_like(x))
    c.wash(PALE_DEEP, lambda x, y: 0.85 * (1 - smoothstep(0.22, 0.42, np.abs(x / w - 0.5))))
    c.fill([(0, -9), (w, -9), (w, 9), (0, 9)], NAVY)
    for s in (0, 1):
        at = lambda d: s * w + (1 - 2 * s) * d  # noqa: B023, E731
        c.fill([(at(-9), 0), (at(9), 0), (at(9), h), (at(-9), h)], NAVY)
        c.stroke([(at(32), 26), (at(42), 40)], 6, GLOW)


def _lapel(c, w, h):
    c.wash(PALE, lambda x, y: np.ones_like(x))
    c.fill([(0, 0), (w * 0.45, 0), (w * 0.2, h), (0, h)], PALE_DEEP, 0.55, soft=8)
    c.stroke([(4, 5), (w - 5, 5), (w - 5, h)], 2, PALE_DEEP)
    c.stroke([(0, 0), (w, 0), (w, h), (0, h)], 3, EDGE, closed=True)


def _belt(c, w, h):
    c.wash(BLACK, lambda x, y: np.ones_like(x))
    c.wash(LEATHER, lambda x, y: 0.7 * bump(y / h, 0.45, 0.22))
    for y in (2.5, h - 2.5):
        c.stroke([(0, y), (w, y)], 3, EDGE)
    for x in np.arange(60, w, 90):
        c.dot(x, h / 2, 2.6, EDGE)


def _plate(c, w, h):
    """Steel with the sky in it: a bright band, a dark one, and facets to its sides."""
    bright, mid, deep = Ink.of("#e9ebef", metal=0.25), Ink.of("#b6b9c1", metal=0.35), Ink.of("#7d818b", metal=0.35)
    c.wash(mid, lambda x, y: np.ones_like(x))
    c.fill([(w * 0.50, 0), (w * 0.80, 0), (w * 0.70, h), (w * 0.50, h)], bright, soft=3)
    c.fill([(w * 0.20, 0), (w * 0.30, 0), (w * 0.40, h), (w * 0.28, h)], bright, 0.8, soft=3)
    c.fill([(0, 0), (w * 0.12, 0), (w * 0.20, h), (0, h)], deep, soft=4)
    c.fill([(w * 0.90, 0), (w, 0), (w, h), (w * 0.82, h)], deep, soft=4)
    c.wash(deep, lambda x, y: 0.75 * smoothstep(0.30, 0.0, y / h))
    c.stroke([(w * 0.5, 0), (w * 0.5, h)], 2, deep)
    c.stroke([(0, h - 9), (w, h - 9)], 2.4, deep)


SHEET = Sheet(
    {
        "plate": (150, 90, _plate),
        "jacket": (860, 290, _jacket), "band": (860, 42, _band), "sleeveL": (340, 400, _sleeve(True)), "sleeveR": (340, 400, _sleeve(False)), "cuff": (330, 76, _cuff), "bracer": (220, 110, _bracer),
        "top": (700, 150, _top), "suit": (680, 200, _suit), "skirt": (1120, 300, _skirt), "under": (1120, 300, _under), "tights": (420, 370, _tights), "boot": (340, 440, _boot),
        "collar": (460, 80, _collar), "collarin": (460, 80, _collar_in), "lapel": (90, 170, _lapel), "belt": (900, 28, _belt), "pouch": (300, 150, plain(LEATHER, BLACK, 0.9)),
    },
    {"black": BLACK, "leather": LEATHER, "gunmetal": Ink.of("#5b5d66", metal=1), "steel": STEEL, "clasp": Ink.of("#8e9199", metal=0.45), "navy": NAVY, "glow": GLOW, "pale": PALE, "glove": Ink.of("#383a45"), "pack": Ink.of("#5a5e69"), "packlit": Ink.of("#8b8f9b")},
)


# --- The body under them, as she stands. ---


class Standing:
    """The sculpture, for what is made in heights as she stands."""

    def __init__(self, m):
        self.m, self.chains, self.painted = m, m.chains, m.painted

    def add(self, material, points, uv=(0.0, 0.0), bones="hips", **how):
        p = np.array(points, float)
        p[..., 2] = back(p[..., 2])
        self.m.add(material, p, uv, bones(p) if callable(bones) else bones, **how)


def back(z):
    """Where on the body something that high on her is modelled."""
    return moved(BUILD.stature, z, back=True)


BUST = (0.0580, 1.288)


def breast(x, z):
    """How full her breast is there, 0 to 1, by how far aside and how high she stands: half a ball, a little longer above, its steepest at its edge and not at its middle. The two touch, with a cleft between them."""
    full = 0.0
    for s in (1, -1):
        aside = x * s - BUST[0]
        aside = aside / np.where(aside > 0, 0.070, 0.0575)
        high = z - BUST[1]
        high = high / np.where(high > 0, 0.086, 0.056)
        inside = np.clip(1 - aside**2 - high**2, 0, 1)
        full = np.maximum(full, inside ** (0.58 + 0.22 * smoothstep(0.1, 0.9, high)))
    return full


class Body(Shell):
    """A shell with her breast in it."""

    def at(self, a, z, lift=0.0):
        p = super().at(a, z, lift)
        front = np.clip(np.cos(np.asarray(a, float)), 0, 1)
        full = breast(p[..., 0], p[..., 2]) * smoothstep(0.0, 0.34, front)
        p[..., 1] -= 0.060 * full
        # A ball stands out to its side too.
        p[..., 0] += np.sign(p[..., 0]) * 0.010 * full * smoothstep(BUST[0] * 0.6, BUST[0] * 1.6, np.abs(p[..., 0]))
        return p


def _closer(columns):
    """Round her, close together in front."""
    a = around(columns)
    return a - 0.62 * np.sin(a)


TORSO = Body([
    (1.4560, 0.0200, 0.0385, 0.0385, 0.0400), (1.4360, 0.0190, 0.0420, 0.0415, 0.0430), (1.4180, 0.0170, 0.0560, 0.0450, 0.0520), (1.4030, 0.0150, 0.0870, 0.0510, 0.0640), (1.3820, 0.0120, 0.1160, 0.0690, 0.0800),
    (1.3400, 0.0080, 0.1260, 0.0880, 0.0870), (1.2900, 0.0060, 0.1270, 0.0960, 0.0850), (1.2300, 0.0070, 0.1150, 0.0890, 0.0800), (1.1600, 0.0090, 0.0985, 0.0790, 0.0730), (1.1150, 0.0095, 0.0965, 0.0780, 0.0750), (1.0600, 0.0090, 0.1180, 0.0850, 0.1000), (1.0000, 0.0080, 0.1430, 0.0920, 0.1320),
])
JACKET = Body([
    (1.4400, 0.0170, 0.0640, 0.0560, 0.0600), (1.4290, 0.0160, 0.0850, 0.0650, 0.0740), (1.4160, 0.0145, 0.1110, 0.0790, 0.0880), (1.4000, 0.0125, 0.1310, 0.0920, 0.0980), (1.3620, 0.0090, 0.1450, 0.1060, 0.1060),
    (1.3000, 0.0070, 0.1440, 0.1180, 0.1080), (1.2400, 0.0070, 0.1370, 0.1160, 0.1080), (1.1950, 0.0070, 0.1320, 0.1110, 0.1070), (1.1580, 0.0070, 0.1300, 0.1080, 0.1050),
], gap=[(1.45, 1.55), (1.42, 1.15), (1.40, 0.66), (1.36, 0.50), (1.27, 0.47), (1.20, 0.56), (1.15, 0.64)])


# --- What of her is soft (the game's: src/features/world/cast/flesh.ts). ---

#: Each in two layers, one bone on the other: where each is, as she stands, on her left.
SOFT = {
    "bust": ("chest", (0.058, -0.070, 1.296), (0.060, -0.120, 1.284)),
    "seat": ("hips", (0.062, 0.070, 0.935), (0.066, 0.140, 0.922)),
    "thigh": ("leg", (0.086, 0.020, 0.835), (0.104, 0.050, 0.820)),
}


def _softened(points, bones, name, share, tight=0.9):
    """Some of what follows `bones` given to what is soft there. `share`: how much of it it is at each point, from 0 to 1: where that is highest is the upper layer's."""
    x = points[..., 0]
    out = {b: np.asarray(w, float) * np.ones_like(x) for b, w in bones.items()}
    for side, s in rig.SIDES:
        whose = smoothstep(-0.006, 0.014, x * s)
        much = np.clip(share, 0, 1) * whose
        upper = smoothstep(0.22, 1.0, much)
        given = np.minimum(much * 1.25, 1) * tight
        for b in out:
            if not b.startswith(name):
                out[b] = out[b] * (1 - given)
        out[f"{name}{side}0"], out[f"{name}{side}1"] = given * (1 - upper), given * upper
    return out


def _round(points, spot, wide, high):
    """1 at a place on both sides of her, less the further from it. Both in the body's own heights."""
    x, z = np.abs(points[..., 0]), points[..., 2]
    return np.exp(-(((x - spot[0]) / wide) ** 2) - ((z - float(back(spot[2]))) / high) ** 2)


def _torso(points, tight=0.9):
    front = smoothstep(0.0, -0.055, points[..., 1])
    return _softened(points, rig.torso(points), "bust", breast(points[..., 0], moved(BUILD.stature, points[..., 2])) ** 0.8 * front, tight)


def _coat(points):
    """Over it, and so less."""
    return _torso(points, 0.82)


def _seat(points):
    behind = smoothstep(0.02, 0.075, points[..., 1])
    return _softened(points, {"hips": 1.0}, "seat", _round(points, SOFT["seat"][2], 0.066, 0.066) * behind)


def _leg(points, side):
    """All round the thigh, the most outside and behind."""
    s = 1 if side == "L" else -1
    outward = np.clip(0.62 + 4.2 * (points[..., 0] * s - 0.084) + 4.0 * points[..., 1], 0.30, 1)
    got = _softened(points, rig.leg(points, side), "thigh", np.exp(-(((points[..., 2] - float(back(SOFT["thigh"][2][2]))) / 0.085) ** 2)) * outward)
    return {b: w for b, w in got.items() if not (b.startswith("thigh") and b[5] != side)}



def ribbon(m, name, points, out, width, bones, thick=0.0035, u=(0.0, 1.0), **how):
    """A strap along a path, lying against what is under it. `out`: away from that, at each point."""
    p = np.asarray(points, float)
    out = unit(np.broadcast_to(np.asarray(out, float), p.shape))
    along = unit(np.gradient(p, axis=0))
    side = unit(np.cross(along, out))
    q = np.array([-1.0, -0.98, -0.90, 0.90, 0.98, 1.0])
    up = np.array([-0.3, 0.7, 1.0, 1.0, 0.7, -0.3])
    grid = p[:, None] + side[:, None] * (q * width / 2)[None, :, None] + out[:, None] * (up * thick)[None, :, None]
    t = np.linspace(*u, len(p))[:, None]
    uv = (name, np.broadcast_to(t, grid.shape[:2]), np.broadcast_to((q / 2 + 0.5)[None], grid.shape[:2])) if m.painted(name) else (name, 0.5, 0.5)
    m.add("cloth", grid, uv, bones, **{"ink": 0.6, **how})


def strap(m, shell, way, width, bones, lift=0.004, n=24, name="belt", **how):
    """A strap on a shell, between places [(angle in degrees, height)]."""
    k = curve([(a / 100, z, 0) for a, z in way], n)
    a = np.radians(k[:, 0] * 100)
    p = shell.at(a, k[:, 1], lift)
    out = p - np.stack([0 * a, np.full(n, 0.008), k[:, 1]], 1)
    ribbon(m, name, p, out, width, bones, **how)
    return p


def buckle(m, at, out, along, size, bones, name="steel", thick=0.0028, bar=True):
    """A frame, `size` along and across its strap."""
    at, out, along = np.asarray(at, float), unit(np.asarray(out, float)), np.asarray(along, float)
    along = unit(along - out * (along @ out))
    side = np.cross(out, along)
    w, h = size[0] / 2, size[1] / 2
    corners = [(-w, -h), (w, -h), (w, h), (-w, h)]
    for (a, b), (c, d) in zip(corners, corners[1:] + corners[:1]):
        p = np.array([at + along * a + side * b, at + along * (a + c) / 2 + side * (b + d) / 2, at + along * c + side * d]) + out * 0.004
        m.add("cloth", tube(p, np.tile((thick, thick * 0.8, thick * 0.8), (3, 1)), around(6), front=out + along * 0.3 + side * 0.2), (name, 0.5, 0.5), bones, caps=(True, True), ink=0.4)
    if bar:
        p = np.array([at - side * h * 0.5, at, at + side * h * 0.5]) + out * 0.005
        m.add("cloth", tube(p, np.tile((w * 0.55, thick, thick), (3, 1)), around(8), front=out), ("gunmetal", 0.5, 0.5), bones, caps=(True, True), ink=0.4)


def clasp(m, at, out, along, size, bones):
    """A buckle that snaps: two halves with a waist between them."""
    at, out, along = np.asarray(at, float), unit(np.asarray(out, float)), np.asarray(along, float)
    along = unit(along - out * (along @ out))
    t = np.linspace(-1, 1, 9)
    half = np.interp(np.abs(t), (0, 0.25, 0.45, 0.85, 1), (0.62, 0.62, 1, 1, 0.86)) * size[1] / 2
    p = at + along * (t * size[0] / 2)[:, None] + out * 0.005
    m.add("cloth", tube(p, np.stack([half, np.full(9, 0.0045), np.full(9, 0.003)], 1), around(12), front=out, power=0.6), ("clasp", 0.5, 0.5), bones, caps=(True, True), ink=0.5)


def pouch(m, at, turn, size, bones, tilt=0.0):
    """A leather one, its flap over it with a clip."""
    w, d, h = size
    at = np.asarray(at, float)
    out = np.array([math.sin(turn), -math.cos(turn), 0])
    block(m, "pouch", at, (w, d, h), bones, turn=turn, round_by=0.35, tilt=tilt, ink=0.8)
    block(m, ("leather", 0.5, 0.5), at + out * 0.003 + (0, 0, h * 0.24), (w * 1.05, d * 1.12, h * 0.56), bones, turn=turn, round_by=0.35, tilt=tilt, ink=0.8)
    front = at + out * (d * 0.60 + 0.003)
    block(m, ("gunmetal", 0.5, 0.5), front + (0, 0, -h * 0.04), (w * 0.17, 0.007, h * 0.36), bones, turn=turn, tilt=tilt, ink=0.4)
    block(m, ("steel", 0.5, 0.5), front + out * 0.003 + (0, 0, h * 0.06), (w * 0.24, 0.006, h * 0.09), bones, turn=turn, tilt=tilt, ink=0.4)


def dress(m):
    up = Standing(m)
    # What her hair lies on, besides her: the corners of the pack.
    for name, x, z in (("packa", 0.055, 1.345), ("packb", -0.055, 1.345), ("packc", 0.050, 1.240), ("packd", -0.050, 1.240)):
        m.marks[name] = ("chest", [np.array([x, 0.148, float(back(z))])])
    for name, (parent, under, over) in SOFT.items():
        for side, s in rig.SIDES:
            m.soft[name + side] = (parent + side if parent == "leg" else parent, [np.array([x * s, y, float(back(z))]) for x, y, z in (under, over)])
    _skin(up)
    _top_and_suit(up)
    _harness(up)
    _jacket_on(up)
    _collar_on(up)
    _pack(up)
    _arms(m)
    _plates(m)
    _skirts(up)
    _belts(up)
    _legs(m, up)
    _boots(up)


# --- The trunk. ---


def _skin(m):
    z = np.linspace(1.456, 1.20, 60)[:, None]
    a = _closer(80)
    p = TORSO.at(np.broadcast_to(a, (60, 81)), np.broadcast_to(z, (60, 81)))
    x, front = p[..., 0], np.cos(a) > 0
    p[..., 1] -= 0.0026 * np.exp(-(((p[..., 2] - 1.4070 - 0.10 * np.abs(x)) / 0.0050) ** 2)) * (np.abs(x) > 0.008) * (np.abs(x) < 0.085) * front
    # The cleft between her breasts: a line that is deep below and runs out above, in a soft shadow.
    high = smoothstep(1.372, 1.330, p[..., 2]) * front
    cleft = high * (0.40 * bump(x, 0, 0.0042) + 0.20 * bump(x, 0, 0.015))
    m.add("skin", p, (0, 0), _torso, ink=0.5 * (1 - np.exp(-((x / 0.020) ** 2)) * front), shade=0.5 - 0.20 * smoothstep(1.425, 1.450, p[..., 2]) - cleft)


def _across(p, wide=0.026, taut=0.80):
    """Cloth over her breast: it goes across the cleft, and not into it."""
    for row in p:
        front = row[:, 1] < 0
        x, y = row[front, 0], row[front, 1]
        order = np.argsort(x)
        edge = np.interp((-wide, wide), x[order], y[order])
        over = edge[0] + (edge[1] - edge[0]) * (x + wide) / (2 * wide)
        row[front, 1] = np.where(np.abs(x) < wide, y + (np.minimum(over, y) - y) * taut * (1 - (np.abs(x) / wide) ** 6), y)
    return p


def _top_and_suit(m):
    a = _closer(96)
    s = np.abs(((np.degrees(a) + 180) % 360) - 180)
    # Its edge: low in the middle, over the breasts in two bows, under the arms, level behind.
    edge = through([(0, 1.3020), (7, 1.3080), (18, 1.3250), (34, 1.3390), (52, 1.3440), (80, 1.3420), (120, 1.3430), (180, 1.3430)], at=s)[:, 0]
    t = np.linspace(0, 1, 34)[:, None]
    z = edge + (1.200 - edge) * t
    p = _across(TORSO.at(np.broadcast_to(a, z.shape), z, 0.0045))
    p = np.concatenate([[p[0] + (TORSO.at(a, edge, 0.0) - TORSO.at(a, edge, 0.0045))], p])
    v = np.concatenate([[0 * a], np.broadcast_to((z[:1] - z) / 0.150, z.shape)])
    # In its own shadow under the breast.
    under = bump(p[..., 2], BUST[1] - 0.058, 0.016) * (p[..., 1] < 0) * smoothstep(0.125, 0.095, np.abs(p[..., 0]))
    m.add("cloth", p, ("top", np.broadcast_to(a / math.tau, p.shape[:2]), np.clip(v, 0, 1)), _torso, ink=0.7 * (1 - np.exp(-((p[..., 0] / 0.024) ** 2)) * (p[..., 1] < 0)), shade=0.5 - 0.20 * under)
    disc(m, "steel", p[3, 0] + (0, -0.0010, 0), (0, -1, 0.1), 0.0050, 0.0024, {"chest": 1.0})
    a = around(64)
    rows = np.linspace(1.215, 0.985, 22)[:, None]
    p = TORSO.at(np.broadcast_to(a, (22, 65)), np.broadcast_to(rows, (22, 65)), 0.0030)
    m.add("cloth", p, ("suit", np.broadcast_to(a / math.tau, p.shape[:2]), np.broadcast_to(np.linspace(0, 1, 22)[:, None], p.shape[:2])), _torso, ink=0.7)


def _harness(m):
    # The choker, its clasp, and what hangs from it.
    ring = np.linspace(0, 360, 37)
    neck = {"neck": 0.75, "chest": 0.25}
    strap(m, TORSO, [(a, 1.4640) for a in ring], 0.0270, neck, lift=0.0035, n=48, u=(0, 0.3))
    clasp(m, (0, -0.0235, 1.4640), (0, -1, 0.05), (1, 0, 0), (0.0380, 0.0230), neck)
    for s in (1, -1):
        p = curve([TORSO.at(np.radians(s * a), z, 0.0015) for a, z in ((24, 1.450), (26, 1.436), (26, 1.422), (17, 1.411))], 10)
        w = np.interp(np.linspace(0, 1, 10), (0, 0.5, 0.8, 1), (0.0056, 0.0040, 0.0092, 0.0008))
        m.add("cloth", tube(p, np.stack([w, 0 * w + 0.0008, 0 * w + 0.0008], 1), around(8), front=(0, -1, 0.3)), ("gunmetal", 0.5, 0.5), _torso, caps=(True, True), ink=0.4)
    # Crossed over the chest, held by a plate.
    for s in (1, -1):
        strap(m, TORSO, [(0, 1.3960), (24 * s, 1.4045), (44 * s, 1.4120), (64 * s, 1.4160), (84 * s, 1.4180)], 0.0150, _torso, lift=0.0045, n=16, name="black")
        strap(m, TORSO, [(0, 1.3960), (22 * s, 1.3830), (42 * s, 1.3660), (62 * s, 1.3420)], 0.0150, _torso, lift=0.0045, n=16, name="black")
    at = TORSO.at(np.array(0.0), np.array(1.3960), 0.0105)
    star = np.linspace(0, math.tau, 25)
    r = 0.0150 + 0.0034 * np.cos(star * 4 + math.pi)
    plate = np.stack([np.stack([np.cos(star) * r * k * 1.15, np.full(25, -d), np.sin(star) * r * k * 0.9], -1) for k, d in ((1.0, -0.002), (1.0, 0.002), (0.86, 0.0038), (0.60, 0.0038), (0.55, 0.0026), (0.02, 0.0026))])
    m.add("cloth", at + plate, ("steel", 0.5, 0.5), {"chest": 1.0}, ink=0.4, flip=True)
    # Under the breast, with a clasp; and a narrower one slanting under it.
    strap(m, TORSO, [(a, 1.2290) for a in np.linspace(0, 360, 25)], 0.0250, _torso, lift=0.007, n=60)
    clasp(m, TORSO.at(np.array(0.0), np.array(1.2290), 0.0100), (0, -1, 0), (1, 0, 0), (0.0520, 0.0280), {"spine": 0.5, "chest": 0.5})
    way = strap(m, TORSO, [(-64, 1.1560), (-40, 1.1660), (0, 1.1920), (30, 1.2110), (56, 1.2240)], 0.0175, _torso, lift=0.007, n=24)
    for k in (6, 17):
        buckle(m, way[k], way[k] - (0, 0.008, way[k][2]), way[k + 1] - way[k - 1], (0.0150, 0.0230), {"spine": 0.8, "chest": 0.2})


def _jacket_on(m):
    rows, columns = 30, 56
    z = np.linspace(1.4350, 1.1880, rows)[:, None]
    gap = JACKET.gap(z)
    a = gap + np.linspace(0, 1, columns) * (math.tau - 2 * gap)
    p = JACKET.at(a, np.broadcast_to(z, a.shape))
    # Soft folds to its sides.
    v = np.linspace(0, 1, rows)[:, None]
    side = np.sin(a) ** 2
    p[..., :2] *= (1 + 0.020 * side * (np.sin(v * 19 + np.cos(a) * 4) * smoothstep(0.35, 0.8, v)))[..., None]
    p = edged(p, by=0.95)
    u = np.linspace(0, 1, p.shape[1])
    m.add("cloth", p, ("jacket", np.broadcast_to(u, p.shape[:2]), np.broadcast_to(v, p.shape[:2])), _coat, lining=0.0)
    # Its belt, undone: the ends hang before it with their buckles.
    z = np.array([1.1930, 1.1900, 1.1620, 1.1580, 1.1600])[:, None]
    gap = JACKET.gap(np.clip(z, 1.158, 1.44)) - 0.03
    a = gap + np.linspace(0, 1, columns) * (math.tau - 2 * gap)
    p = JACKET.at(a, np.broadcast_to(np.clip(z, 1.158, 1.44), a.shape), np.array([0.001, 0.006, 0.006, 0.002, -0.008])[:, None].repeat(columns, 1).ravel())
    p[..., 2] = z
    p = edged(p, by=0.95)
    m.add("cloth", p, ("band", np.broadcast_to(np.linspace(0, 1, p.shape[1]), p.shape[:2]), np.broadcast_to(np.array([0, 0.05, 0.95, 1, 1])[:, None], p.shape[:2])), _coat)
    for s in (1, -1):
        end = JACKET.at(np.array(0.60 * s), np.array(1.1640), 0.006)
        buckle(m, end + (-0.006 * s, -0.005, -0.008), (0.35 * s, -1, 0.1), (0.90 * s, 0.3, 0.28), (0.0270, 0.0340), {"spine": 0.7, "chest": 0.3}, thick=0.0036)
    # The lapels: broad, pale, each with a stud.
    for s in (1, -1):
        t, q = np.meshgrid(np.linspace(0, 1, 14), np.linspace(0, 1, 9), indexing="ij")
        inner = np.stack([0.0640 + 0.0100 * t, 1.4010 - 0.1580 * t], -1)
        outer = np.stack([0.1340 - 0.0590 * t, 1.3720 - 0.1290 * t], -1)
        xz = inner * (1 - q[..., None]) + outer * q[..., None]
        p = _on_jacket(xz[..., 0], xz[..., 1], 0.0050 + 0.0065 * np.sin(q * 2.4))
        p = np.concatenate([_on_jacket(xz[:, -1:, 0], xz[:, -1:, 1], -0.001 + 0 * q[:, :1]), p[:, ::-1]], 1)
        u = np.concatenate([np.ones((14, 1)), q[:, ::-1]], 1)
        tt = np.broadcast_to(np.linspace(0, 1, 14)[:, None], u.shape)
        m.add("cloth", p * (s, 1, 1), ("lapel", u, tt), _coat, ink=0.9, flip=s > 0)
        stud = _on_jacket(np.array(0.1130), np.array(1.3660), 0.011) * (s, 1, 1)
        disc(m, "steel", stud, (0.45 * s, -1, 0.25), 0.0062, 0.0028, {"chest": 0.8, "shoulder" + ("L" if s > 0 else "R"): 0.2})


def _on_jacket(x, z, lift):
    """On the jacket's front, by how far aside and how high."""
    x, z, lift = np.broadcast_arrays(np.asarray(x, float), np.asarray(z, float), np.asarray(lift, float))
    w = through([(-r[0], *r[1:]) for r in JACKET.keys], at=-z.ravel())[:, 1].reshape(z.shape)
    a = np.arcsin(np.clip(np.abs(x) / w, 0, 0.999) ** (1 / JACKET.power))
    return JACKET.at(a, z, lift.ravel())


def _collar_on(m):
    """Standing, wide open, pale inside, edged in navy."""
    # From the middle of the back (0) round to the front edge: (degrees, its top: x, y, z, its foot: x, y, z).
    keys = [(0, 0.000, 0.0980, 1.5050, 0.000, 0.0790, 1.4240), (45, 0.0680, 0.0800, 1.5040, 0.0560, 0.0670, 1.4240), (85, 0.1060, 0.0250, 1.4970, 0.0780, 0.0230, 1.4220), (115, 0.1240, -0.0270, 1.4820, 0.0740, -0.0260, 1.4180), (132, 0.1280, -0.0620, 1.4690, 0.0715, -0.0640, 1.4060), (140, 0.1370, -0.0860, 1.4590, 0.0700, -0.0770, 1.3990)]
    q = np.linspace(-140, 140, 41)
    k = through(keys, at=np.abs(q))
    sign = np.where(q < 0, -1, 1)[:, None]
    top, foot = k[:, :3] * np.hstack([sign, sign * 0 + 1, sign * 0 + 1]), k[:, 3:] * np.hstack([sign, sign * 0 + 1, sign * 0 + 1])
    t = np.linspace(0, 1, 9)[:, None, None]
    # It stands first, and then leans out.
    outer = top + (foot - top) * t + np.array([0, 0, 0.012]) * np.sin(t * math.pi)
    inward = unit(np.array([0, 0.012, 0]) - (top + foot) / 2 * (1, 1, 0))
    u, v = np.broadcast_to(np.linspace(0, 1, 41), (9, 41)), np.broadcast_to(t[..., 0], (9, 41))
    follow = {"chest": 0.85, "neck": 0.15}
    m.add("cloth", outer[:, ::-1], ("collar", u[:, ::-1], v), follow, ink=0.9)
    m.add("cloth", (outer + inward * 0.0045 + (0, 0, -0.0005)), ("collarin", u, v), follow, ink=0.6)
    # The edge between the two.
    rim = np.concatenate([outer[::-1, 0], outer[0, 1:-1], outer[:, -1]]) + np.concatenate([np.repeat(inward[:1], 9, 0), inward[1:-1], np.repeat(inward[-1:], 9, 0)]) * 0.0022
    m.add("cloth", tube(rim, np.full((len(rim), 3), 0.0036), around(6), front=(0.1, 0.2, 1)), ("navy", 0.5, 0.5), follow, ink=0.6, caps=(True, True))


def _pack(m):
    """A flat hard pack, with a light, on straps over the shoulders."""
    chest = {"chest": 1.0}
    for at, size, name, tilt in (((0, 0.1440, 1.3260), (0.196, 0.056, 0.104), "pack", 0.12), ((0, 0.1500, 1.2500), (0.168, 0.064, 0.086), "pack", -0.08), ((0, 0.1740, 1.3300), (0.120, 0.022, 0.080), "packlit", 0.16), ((0, 0.1780, 1.2500), (0.100, 0.020, 0.060), "leather", -0.08)):
        block(m, (name, 0.5, 0.5), at, size, chest, tilt=tilt, round_by=0.5, ink=0.9)
    for s in (1, -1):
        block(m, ("packlit", 0.5, 0.5), (0.0780 * s, 0.1660, 1.3280), (0.040, 0.032, 0.092), chest, turn=0.35 * s, tilt=0.14, ink=0.8)
        block(m, ("gunmetal", 0.5, 0.5), (0.0640 * s, 0.1760, 1.2480), (0.010, 0.016, 0.086), chest, ink=0.5)
    block(m, ("glow", 0.5, 0.5), (0, 0.1860, 1.3400), (0.030, 0.006, 0.044), chest, tilt=0.16, ink=0.4)
    for s, side in ((1, "L"), (-1, "R")):
        way = curve([(0.1180 * s, -0.0830, 1.3820), (0.1160 * s, -0.0680, 1.4090), (0.1090 * s, -0.0330, 1.4330), (0.0990 * s, 0.0150, 1.4440), (0.0900 * s, 0.0700, 1.4260), (0.0870 * s, 0.1080, 1.3860), (0.0820 * s, 0.1220, 1.3500)], 28)
        out = way - np.array([0.085 * s, 0.012, 1.30])
        follow = lambda p, side=side: {"chest": 0.75 + 0 * p[..., 0], "shoulder" + side: 0.25 + 0 * p[..., 0]}  # noqa: E731
        ribbon(m, "belt", way, out, 0.0300, follow, thick=0.0070, u=(0, 0.35), ink=0.8)
        rigid = {"chest": 0.75, "shoulder" + side: 0.25}
        buckle(m, way[22], out[22], way[23] - way[21], (0.0280, 0.0360), rigid, thick=0.0034)
        block(m, ("gunmetal" if s < 0 else "black", 0.5, 0.5), way[2] + (0, -0.006, 0), (0.034, 0.012, 0.026), rigid, tilt=-0.55, turn=0.5 * s, ink=0.6)
        if s > 0:
            ribbon(m, "glow", way[4:11] + unit(out[4:11]) * 0.0078, out[4:11], 0.0060, follow, thick=0.0012, ink=0.3)
            block(m, ("glow", 0.5, 0.5), way[2] + (0.0050, -0.0115, 0.006), (0.022, 0.003, 0.006), rigid, tilt=-0.55, turn=0.5 * s, ink=0.3)


# --- Arms. ---

FRONT = np.array([0, -1.0, 0])


def on_arm(along, round_by, r):
    """At the left arm: so far from the shoulder, round it from its outer side (0) to the front (90 degrees), so far from its middle."""
    a = np.radians(np.asarray(round_by, float))
    along, a, r = np.broadcast_arrays(np.asarray(along, float), a, np.asarray(r, float))
    return SHOULDER + along[..., None] * ARM + np.stack([0 * along, -0.008 * smoothstep(0.2, 0.5, along), 0 * along], -1) + r[..., None] * (np.cos(a)[..., None] * OUTWARD + np.sin(a)[..., None] * FRONT)


def _around_arm(m, name, keys, side, s, rows=12, columns=28, hem=True, creases=(), **how):
    """As garments.sleeves, on one arm."""
    a = around(columns)
    along = np.linspace(keys[0][0], keys[-1][0], rows)
    # Slimmer than they were drawn, above the bracer: the arms hang closer.
    r = through(keys, at=along) * (1 - 0.09 * (1 - smoothstep(0.33, 0.38, along)))[:, None]
    path = SHOULDER + along[:, None] * ARM + np.stack([0 * along, -0.008 * smoothstep(0.2, 0.5, along), 0 * along], 1)
    p = tube(path, np.column_stack([r[:, 0], r[:, 1], r[:, 1]]), a)
    if creases:
        p = push(p, folds(np.linspace(0, 1, rows)[:, None], a, *creases))
    uv = spread(p, a)
    if hem:
        p = turned_in(p, by=0.005, up=0.010)
        uv = tuple(np.concatenate([c, c[-1:], c[-1:]]) for c in uv)
    uv = (name, *uv) if m.painted(name) else (name, 0.5, 0.5)
    put(m, p, uv, lambda q: rig.arm(q, side, s), s, caps=(True, False), **how)


def _arms(m):
    hands(m, glove="glove")
    folds_ = tuple((at, w, h * 1.9, a, b) for at, w, h, a, b in SLEEVE_FOLDS)
    for side, s in rig.SIDES:
        hand = {"hand" + side: 1.0}
        _around_arm(m, "sleeve" + side, [(-0.050, 0.030, 0.038), (-0.020, 0.051, 0.057), (0.020, 0.0560, 0.0610), (0.100, 0.0525, 0.0560), (0.180, 0.0500, 0.0520), (0.250, 0.0545, 0.0555), (0.305, 0.0575, 0.0580), (0.340, 0.0480, 0.0490)], side, s, rows=40, creases=folds_)
        _around_arm(m, "cuff", [(0.316, 0.0500, 0.0510), (0.320, 0.0575, 0.0590), (0.384, 0.0540, 0.0550), (0.389, 0.0500, 0.0510)], side, s)
        _around_arm(m, "bracer", [(0.370, 0.0390, 0.0400), (0.420, 0.0365, 0.0375), (0.485, 0.0300, 0.0320)], side, s, ink=0.7)
        _around_arm(m, "black", [(0.466, 0.0320, 0.0340), (0.469, 0.0370, 0.0390), (0.494, 0.0360, 0.0380), (0.497, 0.0300, 0.0320)], side, s, rows=8, ink=0.7)
        # A stud on the cuff; a lit screen at the wrist; a plate on the back of the hand, studs on the knuckles.
        flip = lambda p, s=s: np.asarray(p) * (s, 1, 1)  # noqa: E731
        out = OUTWARD * (s, 1, 1)
        elbow = {"elbow" + side: 1.0}
        disc(m, "steel", flip(on_arm(0.338, 35, 0.0575)), flip(unit(OUTWARD + FRONT * 0.7)), 0.0058, 0.0026, elbow)
        _slab(m, "gunmetal", flip(on_arm(0.481, 20, 0.0385)), flip(unit(OUTWARD + FRONT * 0.36)), flip(ARM), (0.030, 0.034, 0.009), elbow)
        _slab(m, "glow", flip(on_arm(0.481, 20, 0.0440)), flip(unit(OUTWARD + FRONT * 0.36)), flip(ARM), (0.009, 0.024, 0.003), elbow)
        _slab(m, "plate", flip(on_arm(0.537, 4, 0.0195)), out, flip(ARM), (0.036, 0.038, 0.007), hand)
        for front in (0.0265, 0.0090, -0.0090, -0.0258):
            disc(m, "steel", flip(on_arm(0.582, 0, 0.0165) + FRONT * front), out, 0.0038, 0.0030, hand)
        # The strap round the upper arm.
        _around_arm(m, "black", [(0.150, 0.0520, 0.0550), (0.153, 0.0605, 0.0630), (0.178, 0.0595, 0.0620), (0.181, 0.0510, 0.0530)], side, s, rows=8, ink=0.7)
    # On her left a pouch on that strap.
    upper = {"armL": 1.0}
    at, out = on_arm(0.150, 8, 0.0700), unit(OUTWARD + FRONT * 0.14)
    _slab(m, "leather", at, out, ARM, (0.084, 0.060, 0.030), upper)
    _slab(m, "black", at + out * 0.006 - ARM * 0.018, out, ARM, (0.046, 0.064, 0.028), upper)
    _slab(m, "steel", at + out * 0.022 + ARM * 0.004, out, ARM, (0.026, 0.010, 0.005), upper)


def _slab(m, name, at, out, along, size, bones):
    """A box with soft edges: `size` along, across, and how thick."""
    out = unit(np.asarray(out, float))
    along = np.asarray(along, float)
    along = unit(along - out * (along @ out))
    side = np.cross(out, along)
    a = around(24)
    c, s = np.cos(a), np.sin(a)
    c, s = np.sign(c) * np.abs(c) ** 0.35, np.sign(s) * np.abs(s) ** 0.35
    h, e = size[2] / 2, min(size) * 0.16
    grid = [at + out * d + (along * (size[0] / 2 - g) * c[:, None] + side * (size[1] / 2 - g) * s[:, None]) for d, g in ((-h, e), (-h + e, 0), (h - e, 0), (h - e * 0.3, e * 0.35), (h, e * 1.3))]
    m.add("cloth", np.array(grid), (name, 0.62, 0.5), bones, caps=(True, True), ink=0.6)


def _plates(m):
    """Over her right shoulder: a cap of steel and three lames under it, each over the next."""
    q = np.linspace(-1, 1, 17)
    # They go with the arm, the cap less than the rest.
    for k, (a0, a1, wide, r0, r1) in enumerate(((0.140, 0.200, 58, 0.0590, 0.0670), (0.100, 0.158, 68, 0.0610, 0.0710), (0.058, 0.116, 80, 0.0640, 0.0740), (-0.070, 0.078, 92, 0.0600, 0.0770))):
        t = np.linspace(0, 1, 14)
        cap = k == 3
        follow = {"shoulderR": 0.20, "armR": 0.80} if cap else {"armR": 1.0}
        rows = []
        for x in t:
            along = a0 + (a1 - a0) * x
            r = r0 + (r1 - r0) * x if not cap else np.interp(x, (0, 0.25, 0.6, 1), (0.046, 0.066, 0.0725, 0.0770))
            w = wide * (np.interp(x, (0, 0.35, 1), (0.62, 0.95, 1.0)) if cap else 1.0)
            # A ridge down its middle; its lower edge comes to a point there.
            rows.append(on_arm(along + 0.016 * x * (1 - np.abs(q)), q * w, r + 0.0050 * (1 - np.abs(q)) ** 1.5))
        p = np.array(rows)
        centre = SHOULDER + np.linspace(a0, a1, 14)[:, None, None] * ARM
        inside = p + unit(centre - p) * 0.0040
        rolled = np.concatenate([p, p[-1:] + unit(p[-1:] - centre[-1:]) * 0.0022 + ARM * 0.0015, inside[-1:]])
        v = np.concatenate([t, [1, 1]])[:, None]
        put(m, rolled, ("plate", np.broadcast_to(q / 2 + 0.5, rolled.shape[:2]), np.broadcast_to(v, rolled.shape[:2])), follow, -1, ink=0.9)
        put(m, inside[:, ::-1], ("gunmetal", 0.5, 0.5), follow, -1, ink=0.4)
        # Its raised border.
        rim = np.concatenate([p[::-1, 0], p[-1] + ARM * 0.001, p[:, -1]]) if not cap else np.concatenate([p[::-1, 0], p[-1], p[:, -1], p[0, ::-1]])
        put(m, tube(curve(rim, 70), np.full((70, 3), 0.0026), around(6), front=(0.3, 0.2, 1)), ("steel", 0.5, 0.5), follow, -1, ink=0.6, caps=(True, True))
    for along, round_by in ((0.000, 62), (0.064, 58), (0.000, -62), (0.064, -58)):
        at = on_arm(along, round_by, 0.0735 if along else 0.0715) * (-1, 1, 1)
        disc(m, "gunmetal", at, (at - (SHOULDER + along * ARM) * (-1, 1, 1)), 0.0058, 0.0030, {"shoulderR": 0.20, "armR": 0.80})


# --- Below the waist. ---

#: How low the skirt comes, by degrees from the front to her left: short there, long at her right.
HEM = [(-180, 0.770), (-158, 0.738), (-140, 0.720), (-110, 0.724), (-80, 0.736), (-52, 0.756), (-33, 0.780), (-15, 0.794), (15, 0.800), (45, 0.808), (75, 0.820), (110, 0.820), (145, 0.806), (180, 0.770)]
WAIST = 1.0900
#: Close over the hips, and wider and wider to the hem: it falls in one line.
HIPS = [(1.0900, 0.1060, 0.0860, 0.0900), (1.0500, 0.1300, 0.0990, 0.1180), (1.0000, 0.1560, 0.1120, 0.1510), (0.9400, 0.1770, 0.1260, 0.1760), (0.8900, 0.1900, 0.1370, 0.1880), (0.8200, 0.2060, 0.1510, 0.2030), (0.7200, 0.2270, 0.1700, 0.2230)]
#: Her legs: full at the top, slim from the knee.
THIGHS = [(0.9200, 0.0820, 0.0060, 0.0810, 0.0880, 0.1220), (0.8600, 0.0870, 0.0060, 0.0870, 0.0910, 0.1210), (0.7900, 0.0885, 0.0050, 0.0850, 0.0890, 0.1030), (0.6800, 0.0875, 0.0010, 0.0720, 0.0785, 0.0815), (0.5700, 0.0865, -0.0040, 0.0575, 0.0620, 0.0620), (0.5000, 0.0868, -0.0070, 0.0485, 0.0520, 0.0500), *BARE_LEG[6:]]


def on_hips(a, z, lift=0.0):
    a, z = np.broadcast_arrays(np.asarray(a, float), np.asarray(z, float))
    k = through([(-r[0], *r[1:]) for r in HIPS], at=-z.ravel()).reshape(*z.shape, 3) + np.asarray(lift)[..., None]
    s, c = np.sin(a), np.cos(a)
    return np.stack([s * k[..., 0], 0.008 - c * np.where(c > 0, k[..., 1], k[..., 2]), z], -1)


#: A column of bones at the edge of each pleat, from just under the waistband: all of it hangs.
CHAINS, JOINTS, HELD = PLEATS, 4, 0.05


def _skirts(m):
    def hem(a):
        # Each pleat is cut straight: the hem goes down in steps.
        middle = (np.floor(a / math.tau * PLEATS + 1e-6) + 0.5) / PLEATS * 360
        return through(HEM, at=((np.asarray(middle) + 180) % 360 - 180).ravel())[:, 0].reshape(np.shape(a))

    names = [f"pleat{'abcdefghijklmnop'[k]}" for k in range(CHAINS)]
    for k, chain in enumerate(names):
        a = np.array(k * math.tau / CHAINS)
        low = float(hem(a + 0.01))
        m.chains[chain] = ("hips", [on_hips(a, WAIST + (low - WAIST) * x) * (1, 1, 1) for x in HELD + (1 - HELD) * np.arange(JOINTS) / JOINTS])
    for chain in names:
        parent, joints = m.chains[chain]
        m.chains[chain] = (parent, [np.array([p[0], p[1], float(back(p[2]))]) for p in joints])
    # Four columns to a pleat: its edge, under the next, and up again.
    columns = PLEATS * 4
    a = np.concatenate([(k + np.array([0.0, 0.02, 0.5, 0.98])) / PLEATS for k in range(PLEATS)] + [[1.0]]) * math.tau
    inside = np.concatenate([np.array([0.0, -1.0, -0.35, 0.0])] * PLEATS + [[0.0]])
    t = np.linspace(0, 1, 22)[:, None]
    for name, further, lift in (("under", 0.022, -0.0100), ("skirt", 0.0, 0.0)):
        low = hem(np.minimum(a, math.tau - 1e-4)) - further
        top = WAIST - (0.110 if name == "under" else 0)
        z = top + (low - top) * t
        deep = lift * (1 - 0.45 * smoothstep(0.5, 1.0, t)) + 0.0090 * inside * smoothstep(0.05, 0.5, t)
        p = on_hips(np.broadcast_to(a, z.shape), z, deep)
        # Both follow the bones by how low they are, and not by how far down themselves: one never comes through the other.
        down_ = (WAIST - z) / (WAIST - low - further)
        held = 1 - smoothstep(HELD - 0.04, HELD + 0.12, down_)
        along = np.interp(down_, HELD + (1 - HELD) * np.arange(JOINTS + 1) / JOINTS, np.arange(JOINTS + 1))
        round_ = (a / math.tau * CHAINS) % CHAINS
        bones = {"hips": held}
        for k, chain in enumerate(names):
            away = np.abs(round_ - k)
            beside = np.clip(1 - np.minimum(away, CHAINS - away), 0, 1)[None]
            for j in range(JOINTS):
                share = (smoothstep(j - 0.5, j + 0.5, along) if j else 1) - (smoothstep(j + 0.5, j + 1.5, along) if j < JOINTS - 1 else 0)
                bones[f"{chain}{j}"] = beside * share * (1 - held)
        m.add("cloth", p, (name, np.broadcast_to(a / math.tau, p.shape[:2]), np.broadcast_to(t, p.shape[:2])), bones, ink=0.9)


def _column(degrees):
    """The skirt's bones there."""
    return f"pleat{'abcdefghijklmnop'[int(round((degrees % 360) / 360 * CHAINS)) % CHAINS]}"


def _belts(m):
    hips = {"hips": 1.0}
    turn = np.radians(np.linspace(0, 360, 73))
    for k, (middle, slant) in enumerate(((1.0480, 0.0550), (1.0560, -0.0500))):
        z = middle + slant * np.sin(turn)
        p = on_hips(turn, z, 0.0060 + 0.0035 * k)
        out = p - np.stack([0 * turn, np.full(73, 0.008), z], 1)
        ribbon(m, "belt", p, out, 0.0290, hips, thick=0.0040)
        for degrees, kind in (((-46, 0), (-62, 0), (44, 0), (150, 0)) if k == 0 else ((-28, 1), (36, 0), (-150, 0), (-128, 0))):
            i = int(round((degrees % 360) / 5))
            if kind:
                clasp(m, p[i], out[i], p[i + 1] - p[i - 1], (0.0500, 0.0380), hips)
            else:
                buckle(m, p[i], out[i], p[(i + 1) % 72] - p[i - 1], (0.0110, 0.0370), hips, thick=0.0032, bar=False)
    # Pouches over both hips.
    for degrees, z, size in ((-116, 0.9640, (0.086, 0.044, 0.122)), (118, 0.9700, (0.078, 0.042, 0.112))):
        a = math.radians(degrees)
        # It hangs on the skirt's own bones there, and swings with it.
        pouch(m, on_hips(np.array(a), np.array(z), 0.030), a, size, {f"{_column(degrees)}1": 1.0})
    # A carabiner, and the strap in it; another from under the pouch.
    a = math.radians(-40)
    top = on_hips(np.array(a), np.array(1.0020), 0.020)
    aside, out = np.array([math.cos(a), math.sin(a), 0]), np.array([math.sin(a), -math.cos(a), 0])
    loop = [top + aside * x + np.array([0, 0, z]) for x, z in ((-0.006, 0.000), (0.008, -0.002), (0.013, -0.018), (0.011, -0.050), (0.004, -0.064), (-0.006, -0.064), (-0.015, -0.048), (-0.013, -0.016), (-0.006, 0.000))]
    m.add("cloth", tube(curve(loop, 36), np.full((36, 3), 0.0030), around(8), front=out), ("steel", 0.5, 0.5), hips, ink=0.5)
    _hanging(m, "strapA", [top + (0, 0, -0.060), top + out * 0.016 + (0, 0, -0.130), top + out * 0.030 + (0, 0, -0.200), top + out * 0.036 + (0, 0, -0.262)], out, 0.0240)
    a = math.radians(-98)
    top, out = on_hips(np.array(a), np.array(0.9300), 0.014), np.array([math.sin(a), -math.cos(a), 0])
    _hanging(m, "strapB", [top, top + out * 0.026 + (0, 0, -0.090), top + out * 0.046 + (0, 0, -0.180), top + out * 0.060 + (0, 0, -0.275)], out, 0.0210)


def _hanging(m, name, points, out, width):
    """A strap with a ring at its end, swinging on bones of its own."""
    m.chains[name] = ("hips", [np.array([p[0], p[1], float(back(p[2]))]) for p in points[:-1]])
    p = curve(points, 18)
    at = np.linspace(0, 1, 18) * 3

    def bones(at):
        return {f"{name}{k}": ((smoothstep(k - 1, k, at) if k else np.ones_like(at)) - (smoothstep(k, k + 1, at) if k < 2 else 0))[:, None] for k in range(3)}

    for side in (1, -1):
        ribbon(m, "black", p[:: side], out * side if side > 0 else -out, width, {b: w[:: side] for b, w in bones(at).items()}, thick=0.0018)
    end, last = p[-1], {f"{name}2": 1.0}
    disc(m, "steel", p[-3] + out * 0.002, out, 0.0045, 0.002, last)
    aside = np.cross(out, (0, 0, 1))
    ring = [end + aside * x * width + np.array([0, 0, z]) for x, z in ((-0.55, 0.004), (0.55, 0.004), (0.50, -0.014), (0.0, -0.030), (-0.50, -0.014), (-0.55, 0.004))]
    m.add("cloth", tube(np.vstack([np.linspace(a, b, 4) for a, b in zip(ring, ring[1:])]), np.full((20, 3), 0.0024), around(6), front=out), ("steel", 0.5, 0.5), last, ink=0.5)


#: Where her stockings end, and her boots.
STOCKING, BOOT_TOP = 0.7400, 0.4280


def _legs(m, up):
    pelvis(m, "black", grow=0.006, seat=0.040, bones=_seat)
    # Short tights under the skirt: what may show when a knee comes up.
    legs(m, "black", THIGHS, low=float(back(0.872)), grow=0.0030, rows=10, follow=_leg)
    legs(m, None, THIGHS, low=float(back(STOCKING - 0.02)), rows=22, follow=_leg)
    legs(m, "tights", THIGHS, top=float(back(STOCKING)), low=float(back(BOOT_TOP - 0.05)), grow=0.0016, rows=32, lining=0.5, follow=_leg)
    for side, s in rig.SIDES:
        k = through([(-r[0], *r[1:]) for r in THIGHS], at=[-float(back(0.7370))])[0]
        leg = lambda a, g, k=k, s=s: np.array([(k[0] + math.sin(a) * (k[2] + g)) * s, k[1] - math.cos(a) * ((k[3] if math.cos(a) > 0 else k[4]) + g), 0])  # noqa: E731
        rows = [(k[0], k[1], z, *(k[2:] + g)) for z, g in ((0.7530, 0.001), (0.7510, 0.0055), (0.7230, 0.0050), (0.7210, 0.001))]
        put(up, rings(rows, around(32), power=0.98), ("black", 0.5, 0.5), lambda q, side=side: _leg(q, side), s, ink=0.7)
        if s > 0:
            # On her left: a garter, a clasp, a pouch outside.
            a = 0.10
            garter = np.array([leg(a, 0.010) + (0, 0, 0.7480), leg(a, 0.012) + (0, 0, 0.7900), leg(a, 0.016) + (0, 0, 0.8500)])
            ribbon(up, "black", curve(garter, 8), (0.1, -1, 0), 0.0140, {"legL": 1.0})
            clasp(up, leg(a, 0.0070) + (0, 0, 0.7370), (math.sin(a), -math.cos(a), 0), (1, 0, 0), (0.0400, 0.0300), {"legL": 1.0})
            a = 1.50
            pouch(up, leg(a, 0.0200) + (0, 0, 0.7180), a, (0.070, 0.030, 0.096), {"legL": 1.0})


def _boots(m):
    """To the knee: straps, a lit point on the shin, and a steel heel."""
    LIFT = 0.072
    a = around(40)
    #: Made flat, and then stood on its heel: (z, y, half width, front, back).
    keys = [
        (BOOT_TOP - LIFT, 0.0020, 0.0575, 0.0560, 0.0700), (0.3300, 0.0030, 0.0565, 0.0540, 0.0710), (0.2500, 0.0070, 0.0515, 0.0470, 0.0660), (0.1700, 0.0110, 0.0410, 0.0395, 0.0500), (0.1150, 0.0120, 0.0360, 0.0380, 0.0410), (0.0900, 0.0110, 0.0365, 0.0480, 0.0410),
        (0.0700, 0.0070, 0.0385, 0.0780, 0.0420), (0.0500, 0.0020, 0.0410, 0.1080, 0.0420), (0.0300, 0.0000, 0.0430, 0.1300, 0.0420), (0.0100, 0.0000, 0.0435, 0.1360, 0.0420),
    ]

    def stood(p):
        toe = smoothstep(0.04, 0.135, -p[..., 1])
        p[..., 0] = 0.092 - 0.004 * toe + (p[..., 0] - 0.092) * (1 - 0.30 * toe**1.5)
        leg = smoothstep(0.060, 0.150, p[..., 2])
        p[..., 2] = p[..., 2] + LIFT * (smoothstep(-0.080, 0.030, p[..., 1]) * (1 - leg) + leg)
        return p

    rows = down(keys, 44)
    rows[:, 0] = 0.092
    flat = rings(rows, a, power=0.95)
    uv = spread(flat, a)
    p = stood(flat)
    # The shin's plate stands up over the edge in front.
    p[0, :, 2] += 0.014 * smoothstep(0.80, 0.92, np.cos(a)) - 0.006 * smoothstep(0.2, -0.6, np.cos(a))
    p = np.concatenate([[p[0] + (p[:1, :-1].mean(1) - p[0])[0:] * 0.12 + (0, 0, -0.030), p[0] + (p[:1, :-1].mean(1) - p[0]) * 0.06], p])
    uv = tuple(np.concatenate([c[:1], c[:1], c]) for c in uv)
    # The sole, steel at its edge.
    sole = stood(rings([(0.092, 0.0000, z, 0.0440 + g, 0.1370 + g, 0.0425 + g) for z, g in ((0.0120, 0.000), (0.0105, 0.0024), (0.0025, 0.0024), (0.0000, -0.001))], a, power=0.95))
    y_ = lambda z: float(np.interp(-z, [-(r[0] + LIFT) for r in keys[:5]], [r[1] for r in keys[:5]]))  # noqa: E731
    shaft = lambda z, g: [np.interp(-z, [-(r[0] + LIFT) for r in keys[:5]], [r[j] for r in keys[:5]]) + (g if j > 1 else 0) for j in (1, 2, 3, 4)]  # noqa: E731
    for side, s in rig.SIDES:
        follow = lambda q, side=side: rig.leg(q, side)  # noqa: E731
        both = lambda p, uv, bones=follow, s=s, **how: m.add("cloth", p * (s, 1, 1), uv, bones, flip=s < 0, **how)  # noqa: E731
        both(p, ("boot", *uv), ink=0.9)
        both(sole, ("steel", 0.5, 0.5), caps=(True, True), ink=0.8)
        heel = np.array([(0.092, 0.0300, 0.0860), (0.092, 0.0350, 0.0640), (0.092, 0.0400, 0.0350), (0.092, 0.0400, 0.0000)])
        r = np.array([(0.0300, 0.0260, 0.0160), (0.0200, 0.0170, 0.0120), (0.0090, 0.0090, 0.0080), (0.0095, 0.0095, 0.0085)])
        both(tube(curve(heel, 14), np.stack([np.interp(np.linspace(0, 3, 14), range(4), r[:, k]) for k in range(3)], 1), around(16)), ("steel", 0.5, 0.5), {"foot" + side: 1.0}, caps=(True, True), ink=0.8)
        # Straps: two under the knee, one at the ankle, one over the instep; each with a buckle outside.
        for z in (0.3860, 0.3440, 0.1820):
            # Under the knee they leave the shin's plate free.
            open_ = math.radians(36) if z > 0.2 else 0.0
            a = np.linspace(open_, math.tau - open_, 41)
            band = rings([(0.092, y, h, w, f, b) for h, g in ((z + 0.0115, 0.001), (z + 0.0095, 0.0060), (z - 0.0095, 0.0060), (z - 0.0115, 0.001)) for y, w, f, b in [shaft(z, g)]], a, power=0.95)
            if open_:
                band = edged(band, by=1.0)
                band[:, (0, -1)] = band[:, (1, -2)] * 0.92 + np.array([0.092, y_(z), z]) * 0.08
            both(band, ("black", 0.5, 0.5), ink=0.7)
            y, w, f, b = shaft(z, 0.0060)
            c = math.radians(72)
            at = np.array([0.092 + math.sin(c) * w, y - math.cos(c) * f, z])
            buckle(m, at * (s, 1, 1), (math.sin(c) * s, -math.cos(c), 0), (math.cos(c) * s, math.sin(c), 0), (0.0180, 0.0250), {("knee" if z > 0.2 else "foot") + side: 1.0}, thick=0.0026)
        q = np.linspace(-1.52, 1.52, 17)
        over = np.stack([0.092 + np.sin(q) * 0.0395, -0.0060 - np.cos(q) * 0.0520, 0.1180 - 0.004 * np.cos(q) - 0.028 * (1 - np.cos(q))], 1)
        out = over - np.array([0.092, 0.000, 0.0650])
        ribbon(m, "black", (over * (s, 1, 1))[:: s], (out * (s, 1, 1))[:: s], 0.0200, {"foot" + side: 1.0}, thick=0.0040)
        buckle(m, over[13] * (s, 1, 1), out[13] * (s, 1, 1), (over[14] - over[12]) * (s, 1, 1), (0.0180, 0.0240), {"foot" + side: 1.0}, thick=0.0026)
