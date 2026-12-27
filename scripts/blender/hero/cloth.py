"""What is painted on the hero's clothes: one picture with a place for each piece.

Drawn at a pixel to the millimetre, each piece laid flat: round it from the
front (garments open at the front: from edge to edge), and down it. Beside
the colours there is a second picture that says what each spot is: red, in
the accent of the city; green, it glows; blue, it is metal.
"""

import numpy as np

from .paint import Canvas, Ink, bend, half
from .shapes import smoothstep

WIDTH, HEIGHT = 1856, 1344
#: Each piece's corner and size, in pixels (and so in mm).
PIECES = {
    "jacket": (4, 4, 900, 390), "band": (4, 402, 900, 56), "collar": (4, 466, 560, 62), "top": (4, 536, 700, 520),
    "sleeve": (912, 4, 400, 540), "cuff": (912, 552, 260, 70), "leg": (912, 630, 400, 660), "coat": (1320, 4, 500, 620),
    "boot": (1320, 632, 340, 420), "sole": (1320, 1060, 420, 66), "glove": (1320, 1134, 240, 150), "case": (1570, 1134, 240, 130),
    "belt": (4, 1064, 800, 60), "sling": (4, 1132, 800, 50),
}
SWATCH = 56
SWATCHES = ("ink", "white", "gold", "glow", "accent", "denim", "navy")

WHITE = Ink.of("#f4f1ec")
COOL = Ink.of("#c9c6da")
SEAM = Ink.of("#aca7bd")
NAVY = Ink.of("#2a3258")
DEEP = Ink.of("#1c2140")
INK = Ink.of("#23242f")
DENIM = Ink.of("#34384d")
GOLD = Ink.of("#e2b55f", metal=1)
#: Pale: the city's colour tints them.
ACCENT = Ink.of("#f4f4f4", accent=1)
ACCENT_DIM = Ink.of("#b8b4c4", accent=1)
GLOW = Ink.of("#ffffff", accent=1, glow=1)
PLAIN = {"ink": INK, "white": WHITE, "gold": GOLD, "glow": GLOW, "accent": ACCENT, "denim": DENIM, "navy": NAVY}


def atlas(name, u, v):
    """A spot of a piece, in the texture's 0..1."""
    if name in SWATCHES:
        x, y, w, h = 4 + SWATCHES.index(name) * SWATCH, 1190, SWATCH, SWATCH
    else:
        x, y, w, h = PIECES[name]
        # Half a pixel in, so that a neighbour never shows at the edge.
        u, v = np.clip(u, 0.5 / w, 1 - 0.5 / w), np.clip(v, 0.5 / h, 1 - 0.5 / h)
    u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
    return np.stack([(x + u * w) / WIDTH, (y + v * h) / HEIGHT], -1)


def paint_cloth():
    """The colours, and what each spot is (at half the size)."""
    c = Canvas(WIDTH, HEIGHT, INK)
    for k, name in enumerate(SWATCHES):
        c.window(4 + k * SWATCH, 1190, SWATCH, SWATCH, 1.0).wash(PLAIN[name], lambda x, y: np.ones_like(x))
    for name, (x, y, w, h) in PIECES.items():
        globals()[f"_{name}"](c.window(x, y, w, h, 1.0), w, h)
    return c.rgba()[..., :3], half(c.kinds())


def line(c, points, width, ink, **how):
    c.stroke(bend(points) if len(points) > 2 else points, width, ink, **how)


def stitched(c, points, ink=SEAM, width=1.6, dash=7, gap=5):
    p = bend(points, 200) if len(points) > 2 else np.linspace(points[0], points[1], 200)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    for start in np.arange(0, along[-1] - dash, dash + gap):
        ends = np.linspace(start, start + dash, 3)
        c.stroke(np.stack([np.interp(ends, along, p[:, k]) for k in (0, 1)], 1), width, ink)


def bracket(c, x, y, size, thick, ink, closing=False):
    """「, or 」: its corner at (x, y)."""
    d = -1 if closing else 1
    c.fill([(x, y), (x + d * size * 0.62, y), (x + d * size * 0.62, y + d * thick), (x + d * thick, y + d * thick), (x + d * thick, y + d * size), (x, y + d * size)], ink)


def knot(c, x, y, size, thick, ink, edge):
    """A cord knotted in three loops, going over and under itself: the bond."""
    t = np.linspace(0, np.pi * 2, 181)
    p = np.stack([x + (np.sin(t) + 2 * np.sin(2 * t)) * size / 3, y - (np.cos(t) - 2 * np.cos(2 * t)) * size / 3], 1)
    c.stroke(p, thick + 7, edge)
    c.stroke(p, thick, ink)
    # Where it goes over, it is drawn again, with its edge.
    for over in (15, 75, 135):
        part = p[np.arange(over - 13, over + 14) % 180]
        c.stroke(part[4:-4], thick + 7, edge)
        c.stroke(part, thick, ink)


# --- Each piece. ---


def _jacket(c, w, h):
    c.wash(WHITE, lambda x, y: np.ones_like(x))
    c.wash(COOL, lambda x, y: 0.55 * smoothstep(0.66, 1.0, y / h))
    # The yoke: navy over the shoulders, to a point between the shoulder blades.
    low = bend([(0, 205), (110, 178), (225, 150), (330, 158), (450, 214), (570, 158), (675, 150), (790, 178), (900, 205)], 120)
    c.fill(np.vstack([[(-9, -9)], low, [(909, -9)]]), NAVY)
    c.stroke(low, 7, ACCENT)
    c.stroke(low + (0, 9), 2, SEAM)
    stitched(c, low - (0, 12), Ink.of("#5a6496"))
    # The front edges, and the zip's teeth.
    for s in (0, 1):
        at = lambda d: s * w + (1 - 2 * s) * d  # noqa: B023, E731
        c.stroke([(at(9), 0), (at(9), h)], 20, NAVY)
        c.stroke([(at(22), 0), (at(22), h)], 5, ACCENT)
        for y in range(2, h, 8):
            c.stroke([(at(1), y), (at(6), y)], 3.4, GOLD)
        # A pocket, slanted, with its pull.
        line(c, [(at(92), 268), (at(150), 338)], 9, NAVY)
        line(c, [(at(92), 268), (at(150), 338)], 2.5, GOLD)
        line(c, [(at(92), 268), (at(88), 292)], 4, ACCENT)
        # Side seams.
        line(c, [(at(226), 160), (at(232), 270), (at(226), h)], 2.4, SEAM)
    # A name tape over the heart: its letters are only marks.
    c.fill([(700, 214), (784, 206), (786, 230), (702, 238)], INK)
    for k, n in enumerate((7, 12, 5, 10, 8)):
        c.stroke([(710 + k * 15, 226 - k * 1.4), (710 + k * 15 + n, 225 - k * 1.4)], 5, WHITE)
    # The back: what is said, and the bond in it.
    knot(c, 450, 300, 44, 9, ACCENT, NAVY)
    bracket(c, 352, 236, 54, 12, NAVY)
    bracket(c, 548, 362, 54, 12, NAVY, closing=True)


def _ribbed(c, w, h, ground, rib, stripes):
    c.wash(ground, lambda x, y: np.ones_like(x))
    c.wash(rib, lambda x, y: 0.8 * (np.sin(x * 2 * np.pi / 10) > 0.35))
    for at, thick, ink in stripes:
        c.stroke([(-9, h * at), (w + 9, h * at)], thick, ink)


def _band(c, w, h):
    _ribbed(c, w, h, NAVY, DEEP, ((0.34, 8, WHITE), (0.54, 4, ACCENT)))


def _cuff(c, w, h):
    _ribbed(c, w, h, NAVY, DEEP, ((0.40, 9, WHITE), (0.60, 4, ACCENT)))


def _collar(c, w, h):
    c.wash(NAVY, lambda x, y: np.ones_like(x))
    c.stroke([(0, 5), (w, 5)], 8, ACCENT)
    stitched(c, [(0, 17), (w, 17)], Ink.of("#5a6496"))


def _top(c, w, h):
    c.wash(INK, lambda x, y: np.ones_like(x))
    c.wash(Ink.of("#343647"), lambda x, y: 0.7 * smoothstep(0.55, 0.95, np.cos((x / w) * 2 * np.pi)) * smoothstep(60, 150, y))
    for x in (0, w):
        c.stroke([(x, 0), (x, h)], 6, Ink.of("#0f1017"))
        c.stroke([(x, 8), (x, 205)], 2.6, GOLD)
    for s in (0, 1):
        at = lambda d: s * w + (1 - 2 * s) * d  # noqa: B023, E731
        line(c, [(at(62), 44), (at(74), 190), (at(52), 330), (at(60), h)], 3, Ink.of("#4a4d66"))
        line(c, [(at(0), 248), (at(64), 222)], 3, Ink.of("#4a4d66"))
        line(c, [(at(0), 262), (at(62), 236)], 5, ACCENT)
    c.stroke([(0, 22), (w, 22)], 3, Ink.of("#4a4d66"))
    c.fill([(-5, 190), (5, 190), (5, 214), (-5, 214)], GOLD)


def _sleeve(c, w, h):
    c.wash(WHITE, lambda x, y: np.ones_like(x))
    c.wash(COOL, lambda x, y: 0.55 * smoothstep(0.45, 1.0, np.cos((x / w - 0.75) * 2 * np.pi)) + 0.4 * smoothstep(0.86, 1.0, y / h))
    # Navy from the shoulder, the accent under it; a band above the elbow.
    low = bend([(0, 118), (100, 150), (200, 118), (300, 100), (400, 118)], 60)
    c.fill(np.vstack([[(-9, -9)], low, [(w + 9, -9)]]), NAVY)
    c.stroke(low, 7, ACCENT)
    c.stroke(low + (0, 9), 2, SEAM)
    stitched(c, low - (0, 12), Ink.of("#5a6496"))
    # ことば, "words", down the outside of the arm.
    kana(c, 100, 192, 34, NAVY)
    # A panel over the forearm, with a zip.
    panel = bend([(52, 408), (148, 408), (160, 430), (152, 492), (100, 512), (48, 492), (40, 430)], closed=True)
    c.fill(panel, NAVY)
    c.stroke(panel, 2.4, SEAM, closed=True)
    c.stroke([(62, 426), (138, 426)], 3, GOLD)
    c.stroke([(66, 446), (112, 446)], 5, ACCENT)
    line(c, [(300, 100), (300, 300), (300, h)], 2.4, SEAM)


def kana(c, x, y, size, ink):
    """ことば, one under the other, each `size` wide, in the hand of a marker pen."""
    s = size
    pen = s * 0.13
    put = lambda top, points: line(c, [(x + (px - 0.5) * s, y + top + py * s) for px, py in points], pen, ink)  # noqa: E731
    put(0, [(0.18, 0.20), (0.50, 0.17), (0.80, 0.19), (0.66, 0.30)])
    put(0, [(0.20, 0.62), (0.26, 0.82), (0.55, 0.86), (0.86, 0.80)])
    put(s * 1.18, [(0.30, 0.08), (0.36, 0.28), (0.44, 0.44)])
    put(s * 1.18, [(0.82, 0.28), (0.46, 0.44), (0.22, 0.66), (0.36, 0.88), (0.80, 0.88)])
    top = s * 2.36
    put(top, [(0.16, 0.08), (0.10, 0.48), (0.16, 0.92)])
    put(top, [(0.34, 0.32), (0.58, 0.31), (0.84, 0.27)])
    put(top, [(0.60, 0.08), (0.62, 0.45), (0.62, 0.78), (0.46, 0.92), (0.36, 0.80), (0.50, 0.70), (0.70, 0.78), (0.86, 0.92)])
    put(top, [(0.84, 0.00), (0.88, 0.10)])
    put(top, [(0.97, -0.04), (1.01, 0.06)])


def _leg(c, w, h):
    c.wash(DENIM, lambda x, y: np.ones_like(x))
    c.wash(Ink.of("#474c66"), lambda x, y: 0.7 * smoothstep(0.5, 1.0, np.cos((x / w - 0.02) * 2 * np.pi)) * smoothstep(0.15, 0.35, y / h) * (1 - smoothstep(0.8, 1, y / h)))
    c.stroke([(100, 0), (100, h)], 10, INK)
    c.stroke([(100, 0), (100, h)], 3.6, ACCENT)
    c.stroke([(300, 0), (300, h)], 2.4, Ink.of("#212433"))
    # Over the knee, a panel.
    for x in (0, w):
        panel = bend([(x - 62, 392), (x, 372), (x + 62, 392), (x + 66, 470), (x + 44, 528), (x, 540), (x - 44, 528), (x - 66, 470)], closed=True)
        c.fill(panel, INK, 0.75)
        c.stroke(panel, 2.6, Ink.of("#5d627f"), closed=True)
    # The pocket.
    line(c, [(30, 60), (78, 118), (92, 160)], 2.6, Ink.of("#5d627f"))
    line(c, [(330, 90), (380, 92)], 3, Ink.of("#5d627f"))


def _coat(c, w, h):
    """From the front edge (left) to the back one; pale at its borders."""
    c.wash(NAVY, lambda x, y: np.ones_like(x))
    c.wash(DEEP, lambda x, y: 0.9 * smoothstep(0.16, 0.0, y / h) + 0.4 * smoothstep(0.7, 1, np.cos(x / w * 2 * np.pi * 2.75 + 2.2)))
    # Waves, woven in, fainter upwards.
    r = 26
    for row in range(9):
        for k in range(-1, 12):
            x, y = k * r * 2 + (row % 2) * r, h - 74 - row * r * 0.95
            if x < 34 or x > w - 30:
                continue
            a = np.linspace(np.pi, 2 * np.pi, 16)
            for f in (1.0, 0.62):
                c.stroke(np.stack([x + np.cos(a) * r * f, y + np.sin(a) * r * f], 1), 2.0, Ink.of("#5b6aa8"), 0.75 * (1 - row / 9.5))
    edge = [(13, -9), (13, h - 13), (w - 13, h - 13), (w - 13, -9)]
    c.stroke(edge, 28, WHITE)
    inner = [(34, -9), (34, h - 34), (w - 34, h - 34), (w - 34, -9)]
    c.stroke(inner, 4, GOLD)
    c.stroke([(45, -9), (45, h - 45), (w - 45, h - 45), (w - 45, -9)], 3, ACCENT)
    bracket(c, w - 70, h - 74, 62, 11, GOLD, closing=True)


def _boot(c, w, h):
    c.wash(NAVY, lambda x, y: np.ones_like(x))
    # A pale cuff at the top, pale over the foot.
    c.fill([(-9, -9), (w + 9, -9), (w + 9, 34), (-9, 34)], WHITE)
    c.stroke([(0, 36), (w, 36)], 5, ACCENT)
    toe = bend([(-30, 300), (40, 296), (84, 330), (110, 372), (170, 352), (230, 372), (256, 330), (300, 296), (w + 30, 300)], 80)
    c.fill(np.vstack([toe, [(w + 40, h + 9), (-40, h + 9)]]), WHITE)
    c.stroke(toe, 4, ACCENT)
    c.wash(COOL, lambda x, y: 0.6 * smoothstep(h - 46, h, y))
    heel = bend([(128, h + 9), (126, 330), (170, 292), (214, 330), (212, h + 9)], 40)
    c.fill(heel, NAVY)
    # The tongue and the laces.
    for x in (0, w):
        c.fill([(x - 26, 44), (x + 26, 44), (x + 22, 300), (x - 22, 300)], INK)
        for y in range(66, 300, 26):
            c.stroke([(x - 20, y), (x + 20, y + 10)], 6, WHITE)
            c.stroke([(x + 20, y), (x - 20, y + 10)], 6, WHITE)
            c.dot(x - 27, y, 4.4, GOLD)
            c.dot(x + 27, y, 4.4, GOLD)
    for x in (85, 255):
        line(c, [(x, 44), (x + (8 if x < 170 else -8), 200), (x, 300)], 2.6, Ink.of("#5a6496"))
        line(c, [(x - 16, 88), (x + 16, 76)], 6, ACCENT)


def _sole(c, w, h):
    c.wash(WHITE, lambda x, y: np.ones_like(x))
    c.fill([(-9, 40), (w + 9, 40), (w + 9, h + 9), (-9, h + 9)], INK)
    c.stroke([(70, 26), (w - 70, 26)], 7, GLOW)


def _glove(c, w, h):
    c.wash(INK, lambda x, y: np.ones_like(x))
    c.stroke([(0, 46), (w, 46)], 9, Ink.of("#454860"))
    c.stroke([(0, 46), (w, 46)], 3, ACCENT)
    # On the back of the hand (a quarter round): a plate.
    c.fill(bend([(38, 78), (60, 68), (82, 78), (86, 116), (60, 128), (34, 116)], closed=True), GOLD)
    c.fill(bend([(46, 86), (60, 79), (74, 86), (77, 110), (60, 118), (43, 110)], closed=True), NAVY)
    for x in (10, 110, 140):
        c.stroke([(x, 60), (x, h)], 2, Ink.of("#454860"))


def _belt(c, w, h):
    c.wash(INK, lambda x, y: np.ones_like(x))
    for y in (9, h - 9):
        stitched(c, [(0, y), (w, y)], Ink.of("#5d627f"))
    for k in range(6):
        for x in (74 + k * 17, w - 74 - k * 17):
            c.dot(x, h / 2, 3.2, GOLD)
    for x in (200, 330, 470, 600):
        c.fill([(x - 8, -9), (x + 8, -9), (x + 8, h + 9), (x - 8, h + 9)], NAVY)
        c.stroke([(x - 8, 0), (x - 8, h)], 2, Ink.of("#5d627f"))
        c.stroke([(x + 8, 0), (x + 8, h)], 2, Ink.of("#5d627f"))


def _sling(c, w, h):
    c.wash(WHITE, lambda x, y: np.ones_like(x))
    c.stroke([(0, h / 2), (w, h / 2)], 14, NAVY)
    c.stroke([(0, h / 2), (w, h / 2)], 4, ACCENT)
    for x in range(40, w, 120):
        c.fill([(x - 7, 0), (x + 7, 0), (x + 7, h), (x - 7, h)], GOLD)


def _case(c, w, h):
    c.wash(NAVY, lambda x, y: np.ones_like(x))
    c.stroke([(0, h - 14), (w, h - 14)], 5, ACCENT)
    # Its outer face is three quarters round.
    bracket(c, 156, 54, 30, 6, GOLD)
    bracket(c, 206, 108, 30, 6, GOLD, closing=True)
