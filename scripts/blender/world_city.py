"""Models the city's kit in Blender, from code.

    blender -b --factory-startup --python scripts/blender/world_city.py

Writes public/world/city.glb, one node per piece:

- body_*: buildings a metre across and high, stretched per building. Their
  walls (`facade`) have UVs round and up them, where the game paints floors
  of windows (src/features/world/city/facade.ts).
- crown_*, roof_*: what sits on top.
- landmarks, vehicles (their windows, `windscreen`, are seen through: the
  game seats a driver and passengers inside), street furniture, trees, and a
  walker in parts that the game swings (walker_*).
- int_*: what furnishes the inside of a café, a shop, the police station,
  the hospital, the station and a home (src/features/world/city/interiorScene.ts).
"""

import math
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from modelling import Model, export, oval  # noqa: E402

OUT = os.path.normpath(os.path.join(HERE, "..", "..", "public", "world", "city.glb"))
PIECES = []


def piece(fn):
    PIECES.append(fn)
    return fn


SQUARE = [(-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5)]
CHAMFER = [(-0.34, -0.5), (0.34, -0.5), (0.5, -0.34), (0.5, 0.34), (0.34, 0.5), (-0.34, 0.5), (-0.5, 0.34), (-0.5, -0.34)]


# --- Bodies -----------------------------------------------------------------


@piece
def body_box(m):
    m.tower("facade", [(0, 1, 0), (1, 1, 0)], SQUARE)


@piece
def body_chamfer(m):
    m.tower("facade", [(0, 1, 0), (1, 1, 0)], CHAMFER)


@piece
def body_round(m):
    m.tower("facade", [(0, 1, 0), (1, 1, 0)], oval(0.5, 0.5, 28), smooth=True)


@piece
def body_setback(m):
    m.tower("facade", [(0, 1, 0), (0.42, 1, 0), (0.42, 0.8, 0), (0.72, 0.8, 0), (0.72, 0.6, 0), (0.92, 0.6, 0), (0.92, 0.42, 0), (1, 0.42, 0)], CHAMFER)


@piece
def body_taper(m):
    m.tower("facade", [(i / 10, 1 - 0.45 * (i / 10) ** 1.7, 0) for i in range(11)], CHAMFER)


@piece
def body_twist(m):
    m.tower("facade", [(i / 36, 1 - 0.3 * i / 36, math.radians(120) * i / 36) for i in range(37)], oval(0.5, 0.5, 20, 0.55))


@piece
def body_bulge(m):
    m.tower("facade", [(i / 14, 0.68 + 0.34 * math.sin(math.pi * (0.12 + 0.8 * i / 14)), 0) for i in range(15)], oval(0.5, 0.5, 28), smooth=True)


# --- Tops -------------------------------------------------------------------


def ring(m, role, radius, z, thick, n=32):
    points = [(math.cos(i / n * math.tau) * radius, math.sin(i / n * math.tau) * radius, z) for i in range(n + 1)]
    for a, b in zip(points, points[1:]):
        m.rod(role, a, b, thick, segments=6)


@piece
def crown_spire(m):
    m.box("metal", (6, 6, 2), (0, 0, 0), bevel=0.3)
    m.rod("metal", (0, 0, 2), (0, 0, 22), 1.3, 0.15)
    for z in (5, 9, 13):
        ring(m, "neon", 2.6 - z * 0.11, z, 0.12, 16)
    m.ball("beacon", (0, 0, 22.2), (0.4, 0.4, 0.4), 1)


@piece
def crown_halo(m):
    m.rod("metal", (0, 0, 0), (0, 0, 7), 1.0, 0.4)
    for k in range(4):
        a = k / 4 * math.tau
        m.rod("metal", (0, 0, 3), (math.cos(a) * 7, math.sin(a) * 7, 8), 0.18)
    ring(m, "metal", 7, 8, 0.5)
    ring(m, "neon", 7, 8.6, 0.22)


@piece
def roof_units(m):
    for x, y, w, d, h in ((-2.2, -1.4, 2.6, 1.8, 1.5), (1.8, -1.2, 1.8, 2.2, 1.1), (-1.0, 1.9, 3.2, 1.4, 0.9)):
        m.box("metal", (w, d, h), (x, y, 0), bevel=0.06)
        m.rod("dark", (x, y, h), (x, y, h + 0.12), min(w, d) * 0.3, segments=14)
    m.rod("metal", (2.2, 1.8, 0), (2.2, 1.8, 2.6), 1.0, segments=14)
    m.rod("metal", (0.3, 0.2, 0), (0.3, 0.2, 5), 0.07, 0.03)
    m.ball("beacon", (0.3, 0.2, 5), (0.14, 0.14, 0.14), 1)


@piece
def roof_garden(m):
    m.box("wood", (7, 6, 0.3), (0, 0, 0))
    for x, y in ((-2.2, -1.6), (2, -1.2), (0.4, 1.7)):
        m.box("stone", (1.5, 1.5, 0.5), (x, y, 0.3), bevel=0.05)
        m.ball("leaf", (x, y, 1.5), (1.1, 1.1, 1.0), 2, 0.3)


@piece
def roof_pad(m):
    m.rod("dark", (0, 0, 0), (0, 0, 0.8), 5.5, segments=28, smooth=False)
    ring(m, "neon", 5.3, 0.85, 0.1)
    for x, w, d in ((-1.2, 0.45, 4), (1.2, 0.45, 4), (0, 2, 0.45)):
        m.box("white", (w, d, 0.05), (x, 0, 0.8))


# --- Landmarks --------------------------------------------------------------


@piece
def landmark_needle(m):
    for k in range(3):
        a = k / 3 * math.tau
        m.rod("concrete", (math.cos(a) * 12, math.sin(a) * 12, 0), (math.cos(a) * 1.6, math.sin(a) * 1.6, 70), 1.5, 0.8)
    m.rod("concrete", (0, 0, 0), (0, 0, 92), 3.0, 1.9, 16)
    m.loft("glass", [(0, 0, z, r, r, None) for z, r in ((82, 3), (86, 10), (90, 11), (93, 9), (96, 3))], 28)
    ring(m, "neon", 11.2, 88, 0.35)
    ring(m, "neon", 6, 100, 0.25)
    m.rod("metal", (0, 0, 96), (0, 0, 132), 1.5, 0.12)
    m.ball("beacon", (0, 0, 132.5), (0.8, 0.8, 0.8), 1)


@piece
def landmark_globe(m):
    for k in range(6):
        a = k / 6 * math.tau
        m.rod("concrete", (math.cos(a) * 13, math.sin(a) * 13, 0), (math.cos(a) * 7, math.sin(a) * 7, 17), 1.0, 0.6)
    m.ball("glass", (0, 0, 27), (14, 14, 14), 3)
    ring(m, "metal", 14.3, 27, 0.5)
    ring(m, "neon", 18, 27, 0.35, 48)
    ring(m, "neon", 10.2, 37, 0.2)


@piece
def landmark_arch(m):
    for s in (-1, 1):
        m.box("concrete", (8, 14, 52), (14 * s, 0, 0), bevel=0.5)
        for y in (-7.1, 7.1):
            m.box("neon", (0.5, 0.15, 46), (10.6 * s, y, 3))
            for x in (12.5, 14.5, 16.5):
                m.box("screen", (1.1, 0.1, 42), (x * s, y, 5))
    m.box("concrete", (36, 14, 9), (0, 0, 52), bevel=0.5)
    for y in (-7.1, 7.1):
        m.box("screen", (30, 0.15, 5.5), (0, y, 53.7))
        m.box("neon", (20.5, 0.15, 0.5), (0, y, 51.6))


@piece
def landmark_gate(m):
    for s in (-1, 1):
        m.rod("accent", (5 * s, 0, 0), (4.8 * s, 0, 10.5), 0.6, 0.5, 16)
        m.rod("dark", (5 * s, 0, 0), (5 * s, 0, 1), 0.75, segments=16)
    m.box("accent", (14, 1, 0.8), (0, 0, 10.5), bevel=0.08)
    m.box("dark", (15.5, 1.4, 0.45), (0, 0, 11.3), bevel=0.08)
    m.box("accent", (11, 0.6, 0.6), (0, 0, 8.4), bevel=0.06)


@piece
def landmark_clock(m):
    m.box("stone", (9, 9, 36), (0, 0, 0), bevel=0.3)
    for z in (7, 15, 23, 35.5):
        m.box("white", (9.8, 9.8, 0.7), (0, 0, z), bevel=0.12)
    m.rod("screen", (0, -4.6, 30.5), (0, -4.85, 30.5), 3.0, segments=28, smooth=False)
    m.rod("screen", (0, 4.6, 30.5), (0, 4.85, 30.5), 3.0, segments=28, smooth=False)
    m.rod("dark", (0, -4.9, 30.5), (0, -4.9, 32.8), 0.14)
    m.rod("dark", (0, -4.9, 30.5), (1.5, -4.9, 30.5), 0.14)
    m.rod("accent", (0, 0, 36.2), (0, 0, 48), 6.5, 0.1, 4, False)


@piece
def fountain(m):
    m.rod("stone", (0, 0, 0), (0, 0, 0.6), 4.6, segments=32, smooth=False)
    m.rod("water", (0, 0, 0.6), (0, 0, 0.64), 4.2, segments=32, smooth=False)
    m.rod("stone", (0, 0, 0.6), (0, 0, 2.2), 0.7, 0.4, 14)
    m.rod("stone", (0, 0, 2.2), (0, 0, 2.5), 1.5, 1.8, 20)
    ring(m, "neon", 4.4, 0.63, 0.05)


# --- Vehicles: they drive to -y, which is +z in the game. -------------------


def wheels(m, width, axles, r=0.36):
    for y in axles:
        for s in (-1, 1):
            x = width / 2 * s
            m.rod("dark", (x - 0.2 * s, y, r), (x + 0.02 * s, y, r), r, segments=14)
            m.rod("metal", (x + 0.02 * s, y, r), (x + 0.04 * s, y, r), r * 0.55, segments=10)


def lights(m, width, front, back, z):
    for s in (-1, 1):
        m.box("headlight", (0.42, 0.06, 0.12), (width * 0.31 * s, front, z), bevel=0.02)
        m.box("taillight", (0.42, 0.06, 0.12), (width * 0.31 * s, back, z), bevel=0.02)


def cabin(m, width, floor, seats):
    """What shows through the windows: a dark floor, and the seats' backs (behind where one sits, at +y)."""
    m.box("dark", (width, seats[-1] - seats[0] + 0.9, 0.02), (0, (seats[0] + seats[-1]) / 2 + 0.1, floor + 0.005))
    for y in seats:
        for s in (-1, 1):
            m.box("dark", (width * 0.36, 0.1, 0.3), (s * width * 0.24, y + 0.3, floor), bevel=0.03)


def wheel_at(m, at):
    """The steering wheel, before the driver (on the left: +x)."""
    x, y, z = at
    m.rod("dark", (x, y, z), (x, y - 0.04, z + 0.05), 0.17, segments=12)


@piece
def car_sedan(m):
    m.extrude("paint", [(-2.2, 0.3), (2.2, 0.3), (2.24, 0.78), (1.8, 0.92), (-1.3, 0.92), (-2.22, 0.72)], -0.92, 0.92, 0.08)
    m.extrude("windscreen", [(-1.15, 0.9), (1.6, 0.9), (1.1, 1.44), (-0.5, 1.46)], -0.78, 0.78, 0.06)
    cabin(m, 1.5, 0.92, (0.15, 1.05))
    wheel_at(m, (0.38, -0.45, 1.0))
    m.box("paint", (1.48, 1.5, 0.06), (0, 0.3, 1.43), bevel=0.02)
    for s in (-1, 1):
        m.box("paint", (0.06, 0.12, 0.5), (0.78 * s, 0.35, 0.92))
    wheels(m, 1.8, (-1.4, 1.4))
    lights(m, 1.8, -2.24, 2.25, 0.62)


@piece
def car_sport(m):
    m.extrude("paint", [(-2.3, 0.26), (2.2, 0.26), (2.25, 0.84), (1.2, 0.86), (-1.0, 0.74), (-2.32, 0.52)], -0.96, 0.96, 0.09)
    m.extrude("windscreen", [(-0.85, 0.76), (1.25, 0.84), (0.7, 1.22), (-0.05, 1.24)], -0.75, 0.75, 0.07)
    cabin(m, 1.44, 0.78, (0.35,))
    wheel_at(m, (0.36, -0.25, 0.84))
    m.box("dark", (1.8, 0.35, 0.06), (0, 2.05, 0.98))
    wheels(m, 1.88, (-1.45, 1.4), 0.34)
    lights(m, 1.9, -2.34, 2.26, 0.5)


@piece
def car_van(m):
    # The load behind, the cab in front: its windows all round.
    m.extrude("paint", [(-2.42, 0.35), (2.4, 0.35), (2.4, 2.0), (-0.7, 2.0), (-0.7, 1.3), (-2.2, 1.2), (-2.42, 1.1)], -1.0, 1.0, 0.1)
    m.extrude("windscreen", [(-2.2, 1.2), (-0.7, 1.3), (-0.7, 1.94), (-1.55, 1.94)], -0.96, 0.96, 0.03)
    m.box("paint", (1.96, 0.9, 0.07), (0, -1.15, 1.94), bevel=0.02)
    cabin(m, 1.8, 1.24, (-1.05,))
    wheel_at(m, (0.45, -1.6, 1.45))
    wheels(m, 1.98, (-1.6, 1.6), 0.4)
    lights(m, 2.0, -2.46, 2.43, 0.75)


@piece
def car_bus(m):
    # Below the windows, the band of windows (with its pillars), the roof: see who rides.
    m.box("paint", (2.6, 9.5, 1.2), (0, 0, 0.4), bevel=0.12)
    m.box("windscreen", (2.56, 9.36, 1.0), (0, 0, 1.6), bevel=0.04)
    for y in (-3.2, -1.6, 0, 1.6, 3.2, 4.6):
        m.box("paint", (2.62, 0.14, 1.0), (0, y, 1.6))
    m.box("paint", (2.6, 9.5, 0.5), (0, 0, 2.6), bevel=0.12)
    m.box("dark", (2.4, 9.0, 0.02), (0, 0.1, 1.6))
    for y in (-2.4, -0.8, 0.8, 2.4, 4.0):
        for s in (-1, 1):
            m.box("dark", (0.9, 0.12, 0.5), (s * 0.72, y + 0.3, 1.6), bevel=0.03)
    wheel_at(m, (0.72, -4.2, 1.75))
    m.box("neon", (1.6, 0.08, 0.25), (0, -4.8, 2.8))
    wheels(m, 2.55, (-3.3, 3.3), 0.48)
    lights(m, 2.6, -4.78, 4.76, 0.75)


@piece
def train(m):
    m.box("white", (3, 12, 3), (0, 0, 0.3), bevel=0.5)
    m.box("glass", (3.06, 10, 1.1), (0, 0, 1.6), bevel=0.1)
    m.box("neon", (3.1, 11, 0.12), (0, 0, 1.1))
    for y in (-6.02, 6.02):
        m.box("glass", (2, 0.08, 1.2), (0, y, 1.6), bevel=0.02)


@piece
def drone(m):
    m.box("dark", (1.1, 1.4, 0.35), (0, 0, 0), bevel=0.12)
    m.box("neon", (0.7, 0.1, 0.08), (0, -0.72, 0.14))
    for x in (-1, 1):
        for y in (-1, 1):
            m.rod("metal", (0.3 * x, 0.4 * y, 0.2), (0.95 * x, 0.95 * y, 0.3), 0.06)
            m.rod("dark", (0.95 * x, 0.95 * y, 0.3), (0.95 * x, 0.95 * y, 0.37), 0.4, segments=12)


# --- The street -------------------------------------------------------------


@piece
def street_lamp(m):
    m.rod("dark", (0, 0, 0), (0, 0, 6.2), 0.12, 0.07)
    m.rod("dark", (0, 0, 6.1), (0, -1.7, 6.5), 0.06)
    m.box("dark", (0.4, 0.95, 0.14), (0, -1.85, 6.45), bevel=0.04)
    m.box("lamp", (0.32, 0.8, 0.04), (0, -1.85, 6.41))


@piece
def traffic_light(m):
    m.rod("dark", (0, 0, 0), (0, 0, 5.6), 0.13, 0.09)
    m.rod("dark", (0, 0, 5.4), (0, -3.6, 5.5), 0.07)
    m.box("dark", (0.3, 1.3, 0.46), (0, -3.4, 5.2), bevel=0.04)
    for y, role in ((-3.0, "green"), (-3.4, "amber"), (-3.8, "red")):
        m.rod(role, (0.15, y, 5.43), (0.19, y, 5.43), 0.14, segments=12)
        m.rod(role, (-0.15, y, 5.43), (-0.19, y, 5.43), 0.14, segments=12)


@piece
def street_tree(m):
    m.box("stone", (1.6, 1.6, 0.35), (0, 0, 0), bevel=0.06)
    m.rod("bark", (0, 0, 0.3), (0.1, 0, 3.2), 0.2, 0.11)
    m.rod("bark", (0.06, 0, 2.5), (0.85, 0.2, 3.6), 0.08, 0.04)
    m.rod("bark", (0.06, 0, 2.7), (-0.8, -0.2, 3.7), 0.07, 0.04)
    m.ball("canopy", (0, 0, 4.2), (1.15, 1.15, 0.95), 2, 0.4)
    # Small clumps all over it, rather than one blob.
    for k in range(15):
        a, up = k * 2.39996, 1 - (k + 0.5) / 15 * 1.45
        flat = (1 - up * up) ** 0.5
        r = 0.5 + (k % 3) * 0.1
        m.ball("canopy", (0.05 + flat * 1.25 * math.cos(a), flat * 1.25 * math.sin(a), 4.2 + up * 0.95), (r, r, r * 0.8), 1, 0.9)


@piece
def street_palm(m):
    m.box("stone", (1.5, 1.5, 0.3), (0, 0, 0), bevel=0.06)
    m.loft("bark", [(i * i * 0.025, 0, 0.3 + i * 1.2, 0.23 - i * 0.02, 0.23 - i * 0.02, None) for i in range(6)], 10)
    for k in range(11):
        a = k / 11 * math.tau
        out = (math.cos(a), math.sin(a))
        top = (0.62, 0, 6.35)
        m.strand("canopy", (top, (top[0] + out[0], out[1], 7.5), (top[0] + out[0] * 2.4, out[1] * 2.4, 6.9), (top[0] + out[0] * 3.1, out[1] * 3.1, 5.4)), 0.38, 0.06, (0, 0, 1), None)


@piece
def bench(m):
    for y in (-0.15, 0, 0.15):
        m.box("wood", (1.9, 0.11, 0.06), (0, y, 0.45), bevel=0.015)
    for z in (0.65, 0.82):
        m.box("wood", (1.9, 0.06, 0.11), (0, 0.26, z), bevel=0.015)
    for x in (-0.75, 0.75):
        m.box("dark", (0.08, 0.45, 0.45), (x, 0.05, 0))
        m.box("dark", (0.08, 0.07, 0.5), (x, 0.28, 0.42))


@piece
def vending(m):
    m.box("accent", (1.1, 0.8, 1.9), (0, 0, 0), bevel=0.05)
    m.box("screen", (0.85, 0.05, 1.0), (0, -0.4, 0.75))
    for row in range(3):
        for k in range(4):
            m.rod(("neon", "red", "green")[(row + k) % 3], (-0.3 + k * 0.2, -0.45, 0.83 + row * 0.3), (-0.3 + k * 0.2, -0.45, 1.01 + row * 0.3), 0.05, segments=8)
    m.box("dark", (0.8, 0.06, 0.22), (0, -0.4, 0.25))


@piece
def shelter(m):
    m.box("dark", (4.4, 1.8, 0.12), (0, 0, 2.6), bevel=0.03)
    for x in (-2, 2):
        m.box("dark", (0.1, 0.1, 2.6), (x, 0.7, 0))
    m.box("screen", (1.1, 0.08, 1.7), (1.4, 0.7, 0.5))
    m.box("wood", (2.2, 0.45, 0.08), (-0.6, 0.4, 0.45))


@piece
def kiosk(m):
    m.box("wood", (3, 2.2, 2.5), (0, 0, 0), bevel=0.05)
    m.box("screen", (2.3, 0.08, 1.0), (0, -1.12, 1.15))
    m.box("accent", (3.4, 1.2, 0.1), (0, -1.4, 2.4), tilt=0.25)
    m.box("neon", (2.4, 0.08, 0.15), (0, -1.15, 2.7))


# --- A walker, in parts. The arm and leg hang from their joint at 0. ---------


@piece
def walker_top(m):
    m.loft("cloth", [(0, 0, z, rx, ry, None) for z, rx, ry in ((0.78, 0.17, 0.12), (1.0, 0.14, 0.1), (1.25, 0.18, 0.12), (1.38, 0.15, 0.1), (1.42, 0.06, 0.06))], 10)
    m.rod("skin", (0, 0, 1.4), (0, 0, 1.5), 0.05, segments=8)
    m.ball("skin", (0, -0.01, 1.59), (0.115, 0.125, 0.135), 2)
    m.ball("walkerhair", (0, 0.035, 1.645), (0.128, 0.128, 0.12), 2, 0.2)
    for x in (-0.045, 0.045):
        m.ball("dark", (x, -0.124, 1.585), (0.016, 0.01, 0.022), 1)


@piece
def walker_leg(m):
    m.loft("trousers", [(0, 0, z, r, r, None) for z, r in ((-0.8, 0.05), (-0.4, 0.062), (0, 0.08))], 8)
    m.box("dark", (0.11, 0.24, 0.09), (0, -0.04, -0.86), bevel=0.02)


@piece
def walker_arm(m):
    m.loft("cloth", [(0, 0, z, r, r, None) for z, r in ((-0.5, 0.045), (-0.25, 0.05), (0, 0.06))], 8)
    m.ball("skin", (0, 0, -0.56), (0.04, 0.05, 0.06), 1)


# --- What people wear and carry. Worn pieces sit on the walker's own origin
# (its feet); held ones hang from the hand at 0; the dog and the luggage stand
# on the ground. `paint` is each one's own colour. ---------------------------


@piece
def walker_hair_long(m):
    m.loft("walkerhair", [(0, 0.06, z, rx, ry, None) for z, rx, ry in ((1.25, 0.1, 0.06), (1.4, 0.125, 0.08), (1.56, 0.135, 0.11), (1.66, 0.13, 0.125))], 10)


@piece
def walker_skirt(m):
    m.loft("trousers", [(0, 0, z, rx, ry, None) for z, rx, ry in ((0.5, 0.24, 0.2), (0.72, 0.2, 0.15), (0.92, 0.165, 0.12))], 12)


@piece
def prop_cap(m):
    m.ball("paint", (0, 0.02, 1.69), (0.135, 0.135, 0.075), 2)
    m.box("paint", (0.2, 0.14, 0.02), (0, -0.14, 1.67), tilt=-0.15)


@piece
def prop_backpack(m):
    m.box("paint", (0.3, 0.15, 0.4), (0, 0.2, 0.98), bevel=0.04)
    m.box("dark", (0.22, 0.04, 0.16), (0, 0.28, 1.02), bevel=0.02)


@piece
def prop_parcel(m):
    m.box("wood", (0.46, 0.36, 0.32), (0, -0.34, 0.98), bevel=0.01)
    m.box("white", (0.47, 0.05, 0.33), (0, -0.34, 0.978))


@piece
def prop_broom(m):
    m.rod("wood", (0.32, -0.35, 0.05), (0.26, 0.05, 1.35), 0.018, segments=6)
    m.box("dark", (0.32, 0.07, 0.16), (0.32, -0.37, 0.0), turn=0.1)


@piece
def prop_phone(m):
    m.box("dark", (0.07, 0.012, 0.14), (0, 0, -0.07), bevel=0.008)
    m.box("screen", (0.06, 0.004, 0.12), (0, -0.008, -0.06))


@piece
def prop_can(m):
    m.rod("paint", (0, 0, -0.12), (0, 0, 0), 0.032, segments=10)


@piece
def prop_bag(m):
    m.box("paint", (0.32, 0.16, 0.36), (0, 0, -0.46), bevel=0.01)
    for x in (-0.07, 0.07):
        m.rod("dark", (x, 0, -0.1), (0, 0, 0), 0.008, segments=5)


@piece
def prop_briefcase(m):
    m.box("dark", (0.42, 0.1, 0.3), (0, 0, -0.36), bevel=0.02)
    m.box("metal", (0.12, 0.03, 0.05), (0, 0, -0.07))


@piece
def prop_cane(m):
    m.rod("dark", (0, 0, -0.86), (0, 0, 0), 0.014, segments=6)
    m.rod("dark", (0, 0, 0), (0, -0.1, 0.02), 0.016, segments=6)


@piece
def prop_suitcase(m):
    m.box("paint", (0.44, 0.26, 0.62), (0, 0, 0.06), bevel=0.04)
    for x in (-0.14, 0.14):
        m.rod("dark", (x, 0.1, 0.04), (x, 0.13, 0.04), 0.04, segments=8)
        m.rod("metal", (x, 0.12, 0.68), (x, 0.12, 0.98), 0.01, segments=5)
    m.box("dark", (0.32, 0.03, 0.04), (0, 0.12, 0.96), bevel=0.01)


@piece
def prop_item(m):
    m.box("paint", (0.14, 0.1, 0.12), (0, 0, 0), bevel=0.015)


@piece
def prop_dog(m):
    m.loft("paint", [(0, y, 0.42, r, r * 1.1, None) for y, r in ((0.26, 0.06), (0.16, 0.12), (-0.1, 0.13), (-0.24, 0.09))], 10)
    m.ball("paint", (0, -0.32, 0.56), (0.1, 0.12, 0.1), 2)
    m.ball("dark", (0, -0.44, 0.54), (0.03, 0.03, 0.03), 1)
    for x in (-0.065, 0.065):
        m.ball("paint", (x, -0.3, 0.66), (0.03, 0.025, 0.06), 1)
        for y in (-0.16, 0.17):
            m.rod("paint", (x, y, 0), (x, y, 0.4), 0.03, segments=6)
    m.rod("paint", (0, 0.26, 0.45), (0, 0.4, 0.6), 0.02, 0.012, segments=6)


@piece
def prop_bin(m):
    m.rod("dark", (0, 0, 0), (0, 0, 0.85), 0.24, 0.27, segments=14)
    m.rod("metal", (0, 0, 0.85), (0, 0, 0.9), 0.28, segments=14)
    m.box("accent", (0.16, 0.02, 0.12), (0, -0.26, 0.55))


@piece
def prop_ball(m):
    m.ball("paint", (0, 0, 0.11), (0.11, 0.11, 0.11), 2)


@piece
def prop_newspaper(m):
    m.box("white", (0.3, 0.02, 0.22), (0, 0, -0.2))
    m.box("dark", (0.22, 0.022, 0.03), (0, 0, -0.04))


@piece
def prop_flowers(m):
    m.rod("leaf", (0, 0, -0.3), (0, 0, 0), 0.03, 0.05, segments=6)
    for k in range(5):
        a = k / 5 * math.tau
        m.ball("paint", (math.cos(a) * 0.05, math.sin(a) * 0.05, 0.05), (0.045, 0.045, 0.04), 1)
    m.rod("white", (0, 0, -0.12), (0, 0, 0.02), 0.07, 0.09, segments=8)


@piece
def prop_wrapper(m):
    m.ball("white", (0, 0, 0.03), (0.06, 0.05, 0.03), 1, 0.5)


# --- Inside: what furnishes a café, a shop, the police's front desk, the
# hospital, the station's hall, a home. Fronts face -y (+z in the game), where
# one sits or is served from. ----------------------------------------------


@piece
def int_table(m):
    m.rod("wood", (0, 0, 0.72), (0, 0, 0.76), 0.42, segments=20)
    m.rod("metal", (0, 0, 0.02), (0, 0, 0.72), 0.035, segments=8)
    m.rod("dark", (0, 0, 0), (0, 0, 0.03), 0.24, segments=14)


@piece
def int_chair(m):
    m.box("wood", (0.42, 0.42, 0.05), (0, 0, 0.42), bevel=0.01)
    m.box("wood", (0.42, 0.05, 0.42), (0, 0.2, 0.47), bevel=0.01)
    for x in (-0.18, 0.18):
        for y in (-0.18, 0.18):
            m.rod("metal", (x, y, 0), (x, y, 0.42), 0.016, segments=6)


@piece
def int_counter(m):
    m.box("wood", (3.0, 0.7, 1.0), (0, 0, 0))
    m.box("accent", (3.02, 0.04, 0.16), (0, -0.35, 0.72))
    m.box("white", (3.1, 0.8, 0.05), (0, 0, 1.0), bevel=0.01)


@piece
def int_till(m):
    m.box("dark", (0.36, 0.3, 0.12), (0, 0, 0), bevel=0.02)
    m.box("dark", (0.06, 0.06, 0.2), (0, 0.06, 0.1))
    m.box("screen", (0.3, 0.04, 0.2), (0, 0.06, 0.28), tilt=-0.3)


@piece
def int_espresso(m):
    m.box("metal", (0.6, 0.45, 0.45), (0, 0, 0), bevel=0.03)
    m.box("dark", (0.5, 0.06, 0.1), (0, -0.24, 0.2))
    for x in (-0.12, 0.12):
        m.rod("metal", (x, -0.26, 0.1), (x, -0.26, 0.2), 0.025, segments=6)


@piece
def int_shelf(m):
    m.box("wood", (2.0, 0.45, 0.04), (0, 0, 1.9))
    for x in (-0.98, 0.98):
        m.box("wood", (0.04, 0.45, 1.94), (x, 0, 0))
    m.box("wood", (2.0, 0.03, 1.94), (0, 0.21, 0))
    for k, z in enumerate((0.08, 0.55, 1.02, 1.46)):
        m.box("wood", (1.94, 0.42, 0.03), (0, 0, z))
        x = -0.86
        while x < 0.8:
            w = 0.12 + m.rng.random() * 0.12
            h = 0.14 + m.rng.random() * 0.22
            role = ("paint", "accent", "white", "canopy")[(k + int(x * 10)) % 4]
            m.box(role, (w - 0.02, 0.3, h), (x + w / 2, -0.02, z + 0.03), bevel=0.01)
            x += w


@piece
def int_fridge(m):
    m.box("white", (1.2, 0.7, 2.0), (0, 0, 0), bevel=0.03)
    m.box("glass", (1.0, 0.04, 1.6), (0, -0.34, 0.25))
    m.box("lamp", (1.0, 0.02, 0.05), (0, -0.36, 1.9))


@piece
def int_desk(m):
    m.box("dark", (3.2, 0.8, 1.05), (0, 0, 0), bevel=0.03)
    m.box("accent", (3.22, 0.04, 0.22), (0, -0.4, 0.6))
    m.box("white", (3.3, 0.9, 0.05), (0, 0, 1.05), bevel=0.01)
    m.box("dark", (0.5, 0.05, 0.35), (0.7, 0.15, 1.1), tilt=-0.1)
    m.box("screen", (0.44, 0.01, 0.3), (0.7, 0.18, 1.12), tilt=-0.1)


@piece
def int_bed(m):
    for x in (-0.45, 0.45):
        for y in (-0.95, 0.95):
            m.rod("metal", (x, y, 0), (x, y, 0.5), 0.025, segments=6)
    m.box("metal", (1.0, 2.0, 0.08), (0, 0, 0.45))
    m.box("white", (0.92, 1.92, 0.16), (0, 0, 0.53), bevel=0.04)
    m.box("paint", (0.96, 1.2, 0.05), (0, -0.3, 0.66), bevel=0.02)
    m.box("white", (0.6, 0.35, 0.1), (0, 0.72, 0.68), bevel=0.04)
    m.box("metal", (1.0, 0.05, 0.5), (0, 1.0, 0.5))


@piece
def int_sofa(m):
    m.box("paint", (2.0, 0.85, 0.42), (0, 0, 0), bevel=0.06)
    m.box("paint", (2.0, 0.2, 0.5), (0, 0.33, 0.4), bevel=0.06)
    for x in (-0.95, 0.95):
        m.box("paint", (0.18, 0.85, 0.28), (x, 0, 0.4), bevel=0.05)


@piece
def int_gate(m):
    m.box("metal", (0.3, 1.4, 1.0), (0, 0, 0), bevel=0.03)
    m.box("dark", (0.32, 0.3, 0.04), (0, -0.5, 1.0))
    m.box("green", (0.1, 0.04, 0.06), (0, -0.7, 0.8))


@piece
def int_plant(m):
    m.rod("stone", (0, 0, 0), (0, 0, 0.45), 0.22, 0.26, segments=12)
    for k in range(7):
        a = k / 7 * math.tau
        m.ball("leaf", (math.cos(a) * 0.2, math.sin(a) * 0.2, 0.75 + (k % 3) * 0.18), (0.22, 0.22, 0.3), 1, 0.3)


@piece
def int_lamp(m):
    m.rod("dark", (0, 0, -0.9), (0, 0, 0), 0.01, segments=5)
    m.rod("dark", (0, 0, -1.05), (0, 0, -0.9), 0.22, 0.05, segments=14)
    m.ball("lamp", (0, 0, -1.06), (0.1, 0.1, 0.06), 1)


@piece
def int_cup(m):
    m.rod("white", (0, 0, 0), (0, 0, 0.09), 0.04, 0.045, segments=10)
    m.rod("dark", (0, 0, 0.085), (0, 0, 0.09), 0.038, segments=10)


@piece
def int_plate(m):
    m.rod("white", (0, 0, 0), (0, 0, 0.02), 0.13, segments=14)
    m.ball("paint", (0, 0, 0.04), (0.08, 0.08, 0.04), 1)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    total = 0
    for build in PIECES:
        m = Model(build.__name__)
        build(m)
        obj = m.build()
        total += sum(len(p.vertices) - 2 for p in obj.data.polygons)
    export(OUT)
    print(f"CITY {len(PIECES)} pieces, {total} triangles", flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        import traceback

        traceback.print_exc()
        sys.exit(1)
