"""The hero's bones: where each joint is, and how the body's parts follow them.

Every bone points up the limb it moves, so in the game a turn about x swings
it forwards or back. The arms are modelled held away from the body, which
bends the shoulders best; the game lets them down (motion.ts).
"""

import math
from dataclasses import dataclass

import bpy
import numpy as np
from mathutils import Vector

from .shapes import smoothstep, through

SIDES = (("L", 1), ("R", -1))
#: How far from hanging the arms are modelled, and their way down (for the left).
ARM_OUT = math.radians(40)
ARM = np.array([math.sin(ARM_OUT), 0, -math.cos(ARM_OUT)])
SHOULDER = np.array([0.138, 0.012, 1.372])
ELBOW = SHOULDER + ARM * 0.262
WRIST = ELBOW + ARM * 0.240 + (0, -0.008, 0)
KNUCKLES = WRIST + ARM * 0.083
LEG = {"leg": (0.080, 0.004, 0.905), "knee": (0.088, -0.006, 0.480), "foot": (0.092, 0.014, 0.095), "toe": (0.093, -0.085, 0.030)}


@dataclass(frozen=True)
class Build:
    """Someone's proportions. Everything is modelled on the same body, and then brought to theirs."""

    #: How high what is modelled of the head at each height is: the face longer than it is drawn, the skull lower.
    heights: tuple = ((1.400, 1.400), (1.4708, 1.4708), (1.5110, 1.5150), (1.5510, 1.5585), (1.6000, 1.5985), (1.6600, 1.6370), (1.7180, 1.6710), (1.8000, 1.7250))
    #: How large the head is then, from where the neck meets it, and how much higher: the body is a little over seven heads tall.
    head: float = 1.17
    up: float = 0.012
    #: How much narrower the head is at its sides, with the hair on it: the more, the further out. The face between them stays.
    slim: float = 0.0
    #: How high what is modelled of the body at each height is (its arms too): longer legs, a higher waist.
    stature: tuple = ((0.0, 0.0), (1.6, 1.6))

    def sized(self, points, hangs=True):
        """What is modelled of the head and its hair, in their proportions and size. What `hangs` from it comes back to the body's size little by little."""
        p = np.array(points, float)
        p[..., 2] = moved(self.heights, p[..., 2])
        # The neck stays as it is, and so does what hangs down the back.
        share = smoothstep(1.180 if hangs else 1.440, 1.476, p[..., 2:3])
        beyond = np.clip(np.abs(p[..., 0]) - 0.045, 0, 0.1)
        p[..., 0] -= np.sign(p[..., 0]) * self.slim * beyond**2 * share[..., 0]
        return p + ((p - HEAD_FROM) * (self.head - 1) + (0, 0, self.up)) * share

    def stood(self, points):
        """What is modelled of the body, in theirs."""
        p = np.array(points, float)
        p[..., 2] = moved(self.stature, p[..., 2])
        return p


HEAD_FROM = np.array([0, 0.018, 1.462])


def moved(keys, z, back=False):
    """A height by its table, and beyond it as far as at its end; `back`: from there to where it was modelled."""
    keys = np.asarray(keys, float)
    z = np.asarray(z, float)
    fine = np.linspace(keys[0, 0], keys[-1, 0], 600)
    to = through(keys, at=fine)[:, 0]
    a, b = (to, fine) if back else (fine, to)
    return np.where(z < a[0], z + b[0] - a[0], np.where(z > a[-1], z + b[-1] - a[-1], np.interp(z, a, b)))


def mirrored(p, s):
    return np.asarray(p, float) * np.array([s, 1, 1])


def bones(hanging, build):
    """{name: (parent, where, tilted like the arm)}. `hanging`: the chains of what swings, as it was made: {name: (parent, joints)}."""
    out = {
        "hips": (None, (0, 0.006, 0.950), 0), "spine": ("hips", (0, 0.010, 1.045), 0), "chest": ("spine", (0, 0.012, 1.175), 0),
        "neck": ("chest", (0, 0.020, 1.415), 0), "head": ("neck", (0, 0.014, 1.480), 0),
    }
    for side, s in SIDES:
        out["shoulder" + side] = ("chest", mirrored((0.030, 0.012, 1.385), s), 0)
        out["arm" + side] = ("shoulder" + side, mirrored(SHOULDER, s), s)
        out["elbow" + side] = ("arm" + side, mirrored(ELBOW, s), s)
        out["hand" + side] = ("elbow" + side, mirrored(WRIST, s), s)
        out["fingers" + side] = ("hand" + side, mirrored(KNUCKLES, s), s)
        out["tips" + side] = ("fingers" + side, mirrored(KNUCKLES + ARM * 0.036, s), s)
        out["thumb" + side] = ("hand" + side, mirrored(WRIST + ARM * 0.030 + (0, -0.026, 0), s), s)
        parent = "hips"
        for name, at in LEG.items():
            out[name + side] = (parent, mirrored(at, s), 0)
            parent = name + side
    # The head, with all that grows on it, is sized after it is modelled (world_character.py).
    out = {name: (parent, build.stood(at), tilted) for name, (parent, at, tilted) in out.items()}
    out["head"] = ("neck", build.sized((0, 0.014, 1.480)), 0)
    # Moves nothing: the middle of the head, which the hair is kept out of.
    out["brain"] = ("head", build.sized((0, 0.012, 1.602)), 0)
    place = lambda parent: build.sized if parent.startswith(("head", "tail")) else build.stood  # noqa: E731
    chains = {name: (parent, [place(parent)(p) for p in joints]) for name, (parent, joints) in hanging.items()}
    for name, (parent, joints) in chains.items():
        for k, at in enumerate(joints):
            out[f"{name}{k}"] = (parent, at, 0)
            parent = f"{name}{k}"
    return out


# --- What follows what. ---


def torso(points):
    """The chest, the waist, the hips; the shoulders' part goes with the arms."""
    x, z = points[..., 0], points[..., 2]
    hips = 1 - smoothstep(0.985, 1.090, z)
    chest = smoothstep(1.085, 1.230, z)
    neck = smoothstep(1.405, 1.450, z) * (1 - smoothstep(0.055, 0.085, np.abs(x)))
    out = {"hips": hips, "spine": np.maximum(0, 1 - hips - chest), "neck": neck}
    rest = chest * (1 - neck)
    for side, s in SIDES:
        near = smoothstep(0.055, 0.130, x * s) * smoothstep(1.235, 1.350, z)
        arm = smoothstep(0.110, 0.170, x * s) * smoothstep(1.270, 1.350, z) * 0.5
        out["shoulder" + side] = chest * near * 0.7 * (1 - arm)
        out["arm" + side] = chest * arm
        rest = rest - out["shoulder" + side] - out["arm" + side]
    out["chest"] = np.maximum(0, rest)
    return out


def arm(points, side, s):
    """By how far along the arm (`points` may be a sleeve standing away from it)."""
    along = (points * np.array([s, 1, 1]) - SHOULDER) @ ARM
    into = smoothstep(-0.055, 0.045, along)
    bent = smoothstep(0.262 - 0.050, 0.262 + 0.050, along)
    hand = smoothstep(0.492, 0.512, along)
    return {"shoulder" + side: 1 - into, "arm" + side: into * (1 - bent), "elbow" + side: bent * (1 - hand), "hand" + side: hand}


def leg(points, side):
    z, y = points[..., 2], points[..., 1]
    hip = smoothstep(0.820, 0.935, z)
    bent = 1 - smoothstep(0.480 - 0.055, 0.480 + 0.055, z)
    foot = 1 - smoothstep(0.085, 0.150, z)
    toe = foot * smoothstep(0.062, 0.108, -y)
    return {"hips": hip, "leg" + side: (1 - hip) * (1 - bent), "knee" + side: bent * (1 - foot), "foot" + side: foot - toe, "toe" + side: toe}


def make(joints):
    """The armature, in Blender."""
    armature = bpy.data.armatures.new("rig")
    obj = bpy.data.objects.new("rig", armature)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    made = {}
    for name, (parent, at, tilted) in joints.items():
        bone = armature.edit_bones.new(name)
        up = Vector(mirrored(-ARM, tilted)) if tilted else Vector((0, 0, 1))
        bone.head = at
        bone.tail = Vector(at) + up * 0.05
        bone.align_roll(Vector((0, -1, 0)))
        if parent:
            bone.parent = made[parent]
        made[name] = bone
    bpy.ops.object.mode_set(mode="OBJECT")
    return obj
