# What players do when the ball is dead and nobody has captured and given away: a fist on the heart, a flex,
# hands on the head, "what did I do?", hands on the knees. Each is a row of poses set by hand, in degrees and
# directions, with smooth curves through them. What makes a body of it: the arms follow the shoulders a little
# late and the hands the arms, the eyes go first, and a hand that touches something really gets there.
#
# The legs and hips are those of the captured stand. The game plays all of these above the waist only, over
# whatever the legs are doing, but for the one that leans on its knees.
import math

from mathutils import Vector

from body import DT, Motion, frame_of, reach
from moves import Poser, curve, draw, lean, ramp, tip, way

HANGS = ((0.17, -0.03, -1.0), (0.06, 0.24, -1.0))  # an arm at rest: which way its upper part goes and which way the rest, out to its own side, ahead and up
SHUT = ((0.34, -0.10, -0.92), (0.10, 0.62, -0.72))  # the other arm while one is doing something: bent a little, the hand closed
REST = dict(pelvis=(0, 0, 0), chest=(2, 0, 0), head=(0, 0, 0), shrug=(0, 0), l=HANGS, r=HANGS, hl=None, hr=None, hips=(0, 0, 0))
LATE = {"clavicle": 0.0, "upperarm": 0.015, "lowerarm": 0.04, "hand": 0.065}  # seconds behind the chest
EYES = 0.05  # and the head this much ahead of it

UP = (0, 0, 1)


def both(upper, fore, hand=None):
    return dict(l=(upper, fore), r=(upper, fore), hl=hand, hr=hand)


def heart(h, rig, row, side, out=0.05, off=0.0):
    """Where the wrist is with the fist on the other side of the chest."""
    middle = (h[rig.i("upperarm_l")] + h[rig.i("upperarm_r")]) / 2
    sign = 1 if side == "l" else -1
    return middle + row[rig.i("spine_03")] @ Vector((-sign * out, -0.178 - off, -0.125))


def crown(h, rig, row, side):
    """Where the wrist is with the palm on the side of the crown and the fingers over the top of it."""
    sign = 1 if side == "l" else -1
    return h[rig.i("head")] + row[rig.i("head")] @ Vector((sign * 0.132, 0.022, 0.106))


def brow(across):
    def at(h, rig, row, side):
        sign = 1 if side == "l" else -1
        return h[rig.i("head")] + row[rig.i("head")] @ Vector((-sign * across, -0.142 + 0.25 * across * across, 0.150))

    return at


def ear(h, rig, row, side):
    sign = 1 if side == "l" else -1
    return h[rig.i("head")] + row[rig.i("head")] @ Vector((sign * 0.145, 0.015, 0.0))


def temple(h, rig, row, side):
    """Where the wrist is with the tips of the fingers at the end of the eyebrow, as in a salute."""
    sign = 1 if side == "l" else -1
    return h[rig.i("head")] + row[rig.i("head")] @ Vector((sign * 0.232, -0.118, 0.072))


def dust(along, off=0.0):
    """Where the wrist is with the fingers on top of the other shoulder: 0 beside the neck, 1 out at its end."""
    def at(h, rig, row, side):
        middle = (h[rig.i("upperarm_l")] + h[rig.i("upperarm_r")]) / 2
        sign = 1 if side == "l" else -1
        return middle + row[rig.i("spine_03")] @ Vector((-sign * (0.055 + 0.085 * along), -0.128 - 0.5 * off, 0.082 + off))

    return at


def crowned(up):
    """Where the wrists are with a crown held between the hands: set on the head, or so far above it."""
    def at(h, rig, row, side):
        sign = 1 if side == "l" else -1
        return h[rig.i("head")] + row[rig.i("head")] @ Vector((sign * 0.168, -0.052, 0.118 + up))

    return at


def knee(h, rig, row, side):
    """The heel of the hand on the end of the thigh, just over the knee."""
    along = h[rig.i(f"calf_{side}")] - h[rig.i(f"thigh_{side}")]
    ahead = row[rig.i(f"thigh_{side}")] @ Vector((0, -1, 0))
    return h[rig.i(f"calf_{side}")] - along.normalized() * 0.115 + ahead * 0.085


def thigh(h, rig, row, side):
    sign = 1 if side == "l" else -1
    return h[rig.i(f"thigh_{side}")] + Vector((sign * 0.145, -0.05, -0.165))


# Each: how long, whether it goes round, the poses as (seconds, what differs from standing there), and what is touched
# as (from, to, side, where). A pose is held by giving it twice.
BEAT = dict(r=((0.52, 0.52, -0.62), (-0.95, 0.38, 0.16)), hr=((-1, 0.12, 0.10), (0.1, -1, 0)))
OFF = dict(r=((0.62, 0.62, -0.50), (-0.52, 0.86, 0.30)), hr=((-0.8, 0.6, 0.2), (-0.5, -0.8, 0)))
STILL = dict(l=SHUT)
MADE = {
    # The fist on the heart, twice, and then out to everybody.
    "pound": dict(seconds=1.9, keys=[
        (0.0, {}),
        (0.17, dict(chest=(-5, -9, 0), head=(-3, 4), r=((0.72, 0.42, -0.42), (0.05, 0.9, 0.35)), **STILL)),
        (0.31, dict(chest=(5, 9, 0), head=(7, 2), shrug=(0, 5), **BEAT, **STILL)),
        (0.45, dict(chest=(0, 3, 0), head=(4, 2), **OFF, **STILL)),
        (0.58, dict(chest=(6, 10, 0), head=(8, 2), shrug=(2, 6), **BEAT, **STILL)),
        (0.72, dict(chest=(4, 8, 0), head=(2, 2), shrug=(2, 6), **BEAT, **STILL)),
        (1.0, dict(chest=(-9, -7, 0), head=(-13, -6), shrug=(3, 6), r=((0.80, 0.42, -0.30), (0.55, 0.80, 0.32)), l=((0.42, -0.16, -0.88), (0.22, 0.55, -0.66)))),
        (1.24, dict(chest=(-8, -8, 0), head=(-12, -7), shrug=(2, 5), r=((0.82, 0.40, -0.36), (0.60, 0.80, 0.18)), l=((0.42, -0.16, -0.88), (0.22, 0.55, -0.66)))),
        (1.9, {}),
    ], touch=[(0.27, 0.35, "r", heart), (0.55, 0.72, "r", heart)]),
    # Both arms up and open, then pulled down hard, and a roar over them.
    "flex": dict(seconds=2.1, keys=[
        (0.0, {}),
        (0.22, dict(chest=(-13, 0, 0), head=(-10, 0), shrug=(14, 14), **both((0.86, 0.22, 0.10), (0.42, 0.18, 0.90)))),
        (0.30, dict(chest=(-12, 0, 0), head=(-8, 0), shrug=(14, 14), **both((0.88, 0.26, 0.02), (0.30, 0.34, 0.88)))),
        (0.46, dict(chest=(23, 0, 0), head=(1, 0), shrug=(6, 6), **both((0.66, 0.02, -0.75), (-0.26, 0.93, -0.16)))),
        (0.62, dict(chest=(20, 0, 0), head=(-6, 3), shrug=(9, 9), **both((0.70, -0.04, -0.71), (-0.34, 0.92, -0.04)))),
        (1.18, dict(chest=(18, 0, 0), head=(-9, -5), shrug=(9, 9), **both((0.71, -0.06, -0.70), (-0.33, 0.92, 0.0)))),
        (1.45, dict(chest=(4, 0, 0), head=(-8, -3), shrug=(3, 3), **both((0.52, -0.02, -0.85), (0.10, 0.62, -0.60)))),
        (2.1, {}),
    ], shake=(0.5, 1.2, 0.9)),
    # Three fingers, up beside the head and shown twice.
    "three": dict(seconds=2.2, keys=[
        (0.0, {}),
        (0.24, dict(chest=(-2, -6, 0), head=(-5, 5), r=((0.62, 0.62, -0.30), (0.05, 0.58, 0.85)), hr=((0.0, 0.10, 1), (0, 1, -0.10)))),
        (0.44, dict(chest=(-6, -4, -3), head=(-10, 2), shrug=(0, 18), r=((0.46, 0.42, 0.82), (0.10, 0.14, 1.0)), hr=((0.05, 0.06, 1), (0, 1, 0)))),
        (0.72, dict(chest=(-5, -4, -3), head=(-9, 0), shrug=(0, 14), r=((0.52, 0.48, 0.62), (0.10, 0.22, 1.0)), hr=((0.05, 0.10, 1), (0, 1, 0)))),
        (0.94, dict(chest=(-6, -4, -4), head=(-10, -4), shrug=(0, 18), r=((0.46, 0.40, 0.84), (0.12, 0.12, 1.0)), hr=((0.08, 0.05, 1), (0, 1, 0)))),
        (1.42, dict(chest=(-5, -3, -3), head=(-8, -7), shrug=(0, 16), r=((0.48, 0.42, 0.78), (0.14, 0.14, 1.0)), hr=((0.08, 0.06, 1), (0, 1, 0)))),
        (2.2, {}),
    ]),
    # An arm straight out at whoever gave them the ball, and a nod.
    "point": dict(seconds=1.6, keys=[
        (0.0, {}),
        (0.18, dict(chest=(0, -5, 0), head=(-2, 0), r=((0.42, 0.70, -0.52), (0.02, 0.80, 0.48)), hr=((0, 1, 0.35), (-1, 0.0, -0.15)))),
        (0.36, dict(chest=(4, 11, 0), head=(3, 0), shrug=(0, 5), r=((0.10, 1.0, 0.03), (0.0, 1.0, 0.09)), hr=((0, 1, 0.05), (-1, 0, -0.25)))),
        (0.56, dict(chest=(3, 9, 0), head=(9, 0), shrug=(0, 4), r=((0.12, 1.0, -0.02), (0.0, 1.0, 0.12)), hr=((0, 1, 0.06), (-1, 0, -0.25)))),
        (0.78, dict(chest=(3, 10, 0), head=(0, 0), shrug=(0, 5), r=((0.10, 1.0, 0.03), (0.0, 1.0, 0.08)), hr=((0, 1, 0.05), (-1, 0, -0.25)))),
        (1.02, dict(chest=(3, 9, 0), head=(3, 0), shrug=(0, 4), r=((0.12, 1.0, -0.03), (0.0, 1.0, 0.10)), hr=((0, 1, 0.05), (-1, 0, -0.25)))),
        (1.6, {}),
    ]),
    # Louder: both hands lifted from the hips to the shoulders, palms up, over and over.
    "louder": dict(seconds=1.32, loop=True, keys=[
        (0.0, dict(chest=(3, 0, 0), head=(-6, 5), **both((0.46, 0.18, -0.86), (0.42, 0.88, -0.24), ((0.35, 0.95, 0.0), UP)))),
        (0.30, dict(chest=(-6, 0, 0), head=(-14, 7), shrug=(10, 10), **both((0.66, 0.46, -0.30), (0.44, 0.52, 0.74), ((0.35, 0.40, 0.85), (-0.25, -0.70, 0.55))))),
        (0.44, dict(chest=(-6, 0, 0), head=(-14, 4), shrug=(10, 10), **both((0.66, 0.44, -0.26), (0.44, 0.44, 0.80), ((0.35, 0.30, 0.90), (-0.25, -0.80, 0.45))))),
        (0.70, dict(chest=(3, 0, 0), head=(-6, -5), **both((0.46, 0.18, -0.86), (0.42, 0.88, -0.24), ((0.35, 0.95, 0.0), UP)))),
        (0.98, dict(chest=(-6, 0, 0), head=(-14, -7), shrug=(10, 10), **both((0.66, 0.46, -0.30), (0.44, 0.52, 0.74), ((0.35, 0.40, 0.85), (-0.25, -0.70, 0.55))))),
        (1.10, dict(chest=(-5, 0, 0), head=(-13, -4), shrug=(10, 10), **both((0.66, 0.44, -0.26), (0.44, 0.44, 0.80), ((0.35, 0.30, 0.90), (-0.25, -0.80, 0.45))))),
        (1.32, dict(chest=(3, 0, 0), head=(-6, 5), **both((0.46, 0.18, -0.86), (0.42, 0.88, -0.24), ((0.35, 0.95, 0.0), UP)))),
    ]),
    # Both hands on top of the head: how did that go in?
    "head": dict(seconds=3.0, keys=[
        (0.0, {}),
        (0.26, dict(chest=(-3, 0, 0), head=(-5, -6), shrug=(8, 8), **both((0.80, 0.50, -0.12), (-0.25, 0.42, 0.88), ((-0.5, 0.1, 0.85), (0, -0.6, -0.4))))),
        (0.52, dict(chest=(-7, 0, 0), head=(-9, -7), shrug=(16, 16), **both((0.90, 0.16, 0.44), (-0.86, -0.06, 0.52), ((-0.80, 0.04, 0.60), (-0.60, 0, -0.80))))),
        (1.05, dict(chest=(-6, -3, 0), head=(-6, -4), shrug=(15, 15), **both((0.90, 0.20, 0.42), (-0.86, -0.06, 0.52), ((-0.80, 0.04, 0.60), (-0.60, 0, -0.80))))),
        (1.60, dict(chest=(4, 4, 0), head=(14, 6), shrug=(12, 12), **both((0.88, 0.34, 0.34), (-0.86, 0.02, 0.52), ((-0.80, 0.10, 0.58), (-0.60, 0, -0.80))))),
        (2.10, dict(chest=(5, 3, 0), head=(16, 4), shrug=(11, 11), **both((0.88, 0.36, 0.32), (-0.86, 0.02, 0.52), ((-0.80, 0.10, 0.58), (-0.60, 0, -0.80))))),
        (2.42, dict(chest=(5, 0, 0), head=(12, 0), shrug=(3, 3), **both((0.66, 0.46, -0.52), (-0.10, 0.80, 0.42)))),
        (3.0, dict(chest=(5, 0, 0), head=(9, 0))),
    ], touch=[(0.50, 2.12, "l", crown), (0.50, 2.12, "r", crown)]),
    # What did I do? Arms out, palms up, and the head shaken.
    "what": dict(seconds=2.3, keys=[
        (0.0, {}),
        (0.26, dict(chest=(-2, 0, 0), head=(-4, 4), shrug=(10, 10), **both((0.52, 0.30, -0.80), (0.62, 0.78, 0.04), ((0.70, 0.72, 0.0), (0, 0, 1))))),
        (0.42, dict(chest=(-4, 0, 0), head=(-6, 9), shrug=(17, 17), **both((0.60, 0.26, -0.72), (0.72, 0.68, 0.14), ((0.82, 0.58, -0.06), (0, 0.05, 1))))),
        (0.64, dict(chest=(-3, 3, 0), head=(-4, -13), shrug=(15, 15), **both((0.58, 0.26, -0.74), (0.72, 0.68, 0.08), ((0.82, 0.58, -0.10), (0, 0.05, 1))))),
        (0.88, dict(chest=(-3, -3, 0), head=(-4, 13), shrug=(16, 16), **both((0.60, 0.26, -0.72), (0.72, 0.68, 0.13), ((0.82, 0.58, -0.06), (0, 0.05, 1))))),
        (1.12, dict(chest=(-2, 2, 0), head=(-3, -9), shrug=(13, 13), **both((0.58, 0.26, -0.74), (0.72, 0.68, 0.06), ((0.82, 0.58, -0.12), (0, 0.05, 1))))),
        (1.42, dict(chest=(0, 0, 0), head=(-2, 3), shrug=(8, 8), **both((0.50, 0.22, -0.82), (0.60, 0.72, -0.12), ((0.74, 0.62, -0.25), (0, 0.25, 1))))),
        (1.74, dict(chest=(4, 0, 0), head=(9, 0), **both((0.26, -0.02, -0.96), (0.14, 0.36, -0.90)))),
        (2.3, dict(chest=(4, 0, 0), head=(6, 0))),
    ]),
    # My fault: an open hand on the chest, twice, and a nod.
    "mine": dict(seconds=1.7, keys=[
        (0.0, {}),
        (0.24, dict(chest=(2, 2, 0), head=(4, 0), r=((0.42, 0.56, -0.68), (-0.72, 0.66, 0.30)), hr=((-0.9, 0.35, 0.30), (0.1, -1, 0)))),
        (0.40, dict(chest=(4, 4, 0), head=(9, 0), r=((0.42, 0.48, -0.74), (-0.94, 0.30, 0.24)), hr=((-1, 0.05, 0.25), (0.05, -1, 0)))),
        (0.56, dict(chest=(3, 3, 0), head=(6, 0), r=((0.44, 0.56, -0.68), (-0.80, 0.56, 0.26)), hr=((-0.95, 0.28, 0.28), (0.1, -1, 0)))),
        (0.72, dict(chest=(5, 4, 0), head=(12, 0), r=((0.42, 0.48, -0.74), (-0.94, 0.30, 0.24)), hr=((-1, 0.05, 0.25), (0.05, -1, 0)))),
        (1.0, dict(chest=(5, 3, 0), head=(9, 0), r=((0.42, 0.48, -0.74), (-0.94, 0.30, 0.22)), hr=((-1, 0.05, 0.25), (0.05, -1, 0)))),
        (1.7, dict(chest=(3, 0, 0), head=(4, 0))),
    ], touch=[(0.38, 0.44, "r", lambda *a: heart(*a, out=0.01, off=0.012)), (0.70, 1.02, "r", lambda *a: heart(*a, out=0.01, off=0.012))]),
    # Yes, that was me: an arm straight up for the scorer's table, the other hand left hanging.
    "own": dict(seconds=2.2, keys=[
        (0.0, {}),
        (0.30, dict(chest=(2, -3, 0), head=(4, 0), r=((0.48, 0.60, 0.16), (0.02, 0.42, 0.92)), hr=((0, 0.15, 1), (0, 1, 0)))),
        (0.56, dict(chest=(0, -4, -4), head=(5, 3), shrug=(0, 24), r=((0.24, 0.16, 0.98), (0.02, 0.10, 1.0)), hr=((0.03, 0.04, 1), (0, 1, 0)))),
        (1.20, dict(chest=(1, -3, -3), head=(8, 3), shrug=(0, 22), r=((0.26, 0.20, 0.96), (0.03, 0.12, 1.0)), hr=((0.03, 0.10, 1), (0, 1, 0)))),
        (1.55, dict(chest=(4, 0, 0), head=(12, 0), shrug=(0, 6), r=((0.44, 0.56, -0.20), (0.06, 0.88, 0.34)))),
        (2.2, dict(chest=(4, 0, 0), head=(8, 0))),
    ]),
    # An arm across the brow, and the sweat shaken off the hand.
    "wipe": dict(seconds=2.0, keys=[
        (0.0, {}),
        (0.30, dict(chest=(4, 4, 0), head=(6, 8), r=((0.58, 0.72, 0.08), (-0.86, 0.22, 0.44)), hr=((-1, 0.05, 0.12), (0, -0.55, -0.80)))),
        (0.46, dict(chest=(5, 4, 0), head=(9, 9), r=((0.60, 0.72, 0.24), (-0.92, 0.04, 0.30)), hr=((-1, 0.02, 0.06), (0, -0.55, -0.80)))),
        (0.92, dict(chest=(4, -3, 0), head=(6, -9), r=((0.78, 0.58, 0.28), (-0.84, 0.10, 0.44)), hr=((-0.95, 0.10, 0.20), (0, -0.55, -0.80)))),
        (1.16, dict(chest=(3, -4, 0), head=(3, -4), r=((0.62, 0.40, -0.52), (0.18, 0.78, 0.42)))),
        (1.36, dict(chest=(3, 0, 0), head=(3, 0), r=((0.34, 0.02, -0.92), (0.26, 0.42, -0.86)))),
        (2.0, {}),
    ], touch=[(0.44, 0.50, "r", brow(0.13)), (0.52, 0.86, "r", brow(0.02)), (0.88, 0.92, "r", brow(-0.09))]),
    # A hand behind the ear: is anybody there?
    "listen": dict(seconds=2.4, keys=[
        (0.0, {}),
        (0.28, dict(chest=(1, 6, -3), head=(-2, 12, -3), r=((0.70, 0.52, -0.38), (-0.12, 0.36, 0.92)), hr=((0.05, 0.1, 1), (0.1, 1, 0)))),
        (0.48, dict(chest=(4, 13, -9), head=(-2, 30, -10), shrug=(0, 12), r=((0.88, 0.32, -0.02), (-0.62, -0.14, 0.76)), hr=((0.12, -0.10, 1), (-0.25, 1, 0.1)))),
        (1.10, dict(chest=(5, 15, -10), head=(-3, 34, -11), shrug=(0, 13), r=((0.88, 0.32, 0.02), (-0.62, -0.14, 0.76)), hr=((0.12, -0.10, 1), (-0.25, 1, 0.1)))),
        (1.62, dict(chest=(4, 14, -9), head=(-6, 30, -7), shrug=(0, 12), r=((0.88, 0.32, -0.02), (-0.62, -0.14, 0.76)), hr=((0.12, -0.10, 1), (-0.25, 1, 0.1)))),
        (1.88, dict(chest=(0, 4, 0), head=(-6, 10, 0), r=((0.58, 0.42, -0.64), (0.12, 0.84, 0.24)))),
        (2.4, {}),
    ], touch=[(0.50, 1.62, "r", ear)]),
    # Let it go: the thigh slapped, and the head down and shaken.
    "slap": dict(seconds=1.9, keys=[
        (0.0, {}),
        (0.20, dict(chest=(0, -6, 0), head=(-6, 0), r=((0.52, -0.16, -0.80), (0.36, 0.52, -0.46)))),
        (0.34, dict(chest=(7, 4, 0), head=(12, 4), r=((0.24, 0.02, -0.97), (-0.02, 0.10, -1.0)), hr=((0, 0.12, -1), (-1, 0, 0)))),
        (0.50, dict(chest=(9, 5, 0), head=(20, 9), r=((0.30, 0.04, -0.95), (0.12, 0.30, -0.94)))),
        (0.78, dict(chest=(9, 2, 0), head=(23, -10))),
        (1.06, dict(chest=(8, 0, 0), head=(22, 9))),
        (1.36, dict(chest=(7, 0, 0), head=(18, -4))),
        (1.9, dict(chest=(4, 0, 0), head=(9, 0))),
    ], touch=[(0.33, 0.37, "r", thigh)]),
    # Four that a season's track opens (src/season/track.ts). Whoever wears one does it after every basket of theirs.
    # A salute: up sharp, held, and sent off.
    "salute": dict(seconds=2.0, keys=[
        (0.0, {}),
        (0.16, dict(chest=(-1, -4, 0), head=(-2, -4), shrug=(0, 6), r=((0.72, 0.56, -0.40), (-0.10, 0.62, 0.78)), hr=((-0.30, 0.30, 0.90), (-0.6, -0.4, -0.7)), l=SHUT)),
        (0.30, dict(chest=(-6, 3, 0), head=(-5, 6), shrug=(0, 12), r=((0.90, 0.34, 0.10), (-0.84, 0.10, 0.54)), hr=((-0.90, 0.10, 0.42), (-0.30, 0.45, -0.85)), l=SHUT)),
        (0.62, dict(chest=(-6, 3, 0), head=(-6, 5), shrug=(0, 11), r=((0.90, 0.34, 0.08), (-0.84, 0.10, 0.54)), hr=((-0.90, 0.10, 0.42), (-0.30, 0.45, -0.85)), l=SHUT)),
        (0.94, dict(chest=(-5, 3, 0), head=(-6, 3), shrug=(0, 11), r=((0.90, 0.34, 0.09), (-0.84, 0.10, 0.54)), hr=((-0.90, 0.10, 0.42), (-0.30, 0.45, -0.85)), l=SHUT)),
        (1.12, dict(chest=(2, 9, 0), head=(-2, 0), shrug=(0, 8), r=((0.60, 0.80, 0.06), (0.20, 0.90, 0.40)), hr=((0.05, 0.92, 0.40), (-0.85, 0.05, -0.50)), l=SHUT)),
        (1.36, dict(chest=(1, 7, 0), head=(-3, -3), shrug=(0, 5), r=((0.62, 0.72, -0.20), (0.32, 0.92, 0.20)), hr=((0.15, 0.96, 0.18), (-0.85, 0.05, -0.50)), l=SHUT)),
        (2.0, {}),
    ], touch=[(0.31, 0.95, "r", temple)]),
    # The other shoulder brushed off, twice and a third time for good, with a look at it.
    "dustoff": dict(seconds=2.2, keys=[
        (0.0, {}),
        (0.20, dict(chest=(2, 6, 0), head=(4, 18), r=((0.50, 0.78, -0.36), (-0.70, 0.40, 0.56)), hr=((-0.95, 0.10, 0.22), (0, -0.4, -0.90)), l=SHUT)),
        (0.34, dict(chest=(4, 14, -3), head=(12, 34, -4), shrug=(4, 8), r=((0.10, 0.96, 0.06), (-0.93, 0.02, 0.32)), hr=((-0.98, -0.12, 0.05), (0.02, -0.12, -1)), l=SHUT)),
        (0.52, dict(chest=(4, 16, -3), head=(12, 36, -4), shrug=(4, 8), r=((0.02, 0.98, 0.06), (-0.95, -0.02, 0.28)), hr=((-0.96, -0.12, 0.18), (0.10, -0.12, -1)), l=SHUT)),
        (0.68, dict(chest=(4, 14, -3), head=(12, 34, -4), shrug=(4, 8), r=((0.10, 0.96, 0.06), (-0.93, 0.02, 0.32)), hr=((-0.98, -0.12, 0.05), (0.02, -0.12, -1)), l=SHUT)),
        (0.86, dict(chest=(4, 16, -3), head=(12, 36, -4), shrug=(4, 8), r=((0.02, 0.98, 0.06), (-0.95, -0.02, 0.28)), hr=((-0.96, -0.12, 0.18), (0.10, -0.12, -1)), l=SHUT)),
        (1.02, dict(chest=(4, 13, -3), head=(10, 30, -4), shrug=(4, 8), r=((0.10, 0.96, 0.06), (-0.93, 0.02, 0.32)), hr=((-0.98, -0.12, 0.05), (0.02, -0.12, -1)), l=SHUT)),
        (1.20, dict(chest=(-2, 4, 0), head=(-4, 16, 0), shrug=(3, 3), r=((0.42, 0.86, -0.06), (-0.60, 0.72, 0.36)), hr=((-0.60, 0.72, 0.40), (0.5, 0.2, -0.85)), l=SHUT)),
        (1.44, dict(chest=(-6, -2, 0), head=(-9, -2, 0), shrug=(2, 2), r=((0.60, 0.40, -0.62), (0.46, 0.80, 0.10)), hr=((0.50, 0.84, 0.10), (-0.1, 0.1, -1)), l=((0.42, -0.14, -0.88), (0.24, 0.50, -0.70)))),
        (2.2, {}),
    ], touch=[(0.36, 0.38, "r", dust(0)), (0.52, 0.53, "r", dust(1)), (0.66, 0.68, "r", dust(0.1, 0.035)), (0.72, 0.73, "r", dust(0)), (0.86, 0.87, "r", dust(1)), (0.99, 1.0, "r", dust(0.1, 0.04)), (1.05, 1.06, "r", dust(0))]),
    # Both arms out like wings, and a turn to either side.
    "wings": dict(seconds=2.5, keys=[
        (0.0, {}),
        (0.18, dict(chest=(4, 0, 0), head=(-2, 0), **both((0.74, -0.06, -0.56), (0.80, 0.06, -0.42), ((0.94, 0.04, -0.2), (0, 0.1, -1))))),
        (0.40, dict(chest=(7, 0, 0), head=(-10, 0), shrug=(6, 6), **both((0.99, 0.02, 0.10), (0.99, 0.04, 0.12), ((1, 0.04, 0.10), (0, 0.06, -1))))),
        (0.78, dict(chest=(8, 8, 17), head=(-10, 12, -8), shrug=(3, 8), l=((0.96, 0.08, -0.22), (0.97, 0.06, -0.20)), r=((0.94, 0.02, 0.34), (0.94, 0.04, 0.36)), hl=((1, 0.04, -0.14), (0, 0.06, -1)), hr=((0.96, 0.04, 0.30), (0.2, 0.06, -1)))),
        (1.28, dict(chest=(8, -8, -17), head=(-10, -12, 8), shrug=(8, 3), r=((0.96, 0.08, -0.22), (0.97, 0.06, -0.20)), l=((0.94, 0.02, 0.34), (0.94, 0.04, 0.36)), hr=((1, 0.04, -0.14), (0, 0.06, -1)), hl=((0.96, 0.04, 0.30), (0.2, 0.06, -1)))),
        (1.72, dict(chest=(5, 3, 7), head=(-11, 4, -3), shrug=(6, 6), **both((0.99, 0.02, 0.06), (0.99, 0.04, 0.08), ((1, 0.04, 0.08), (0, 0.06, -1))))),
        (1.96, dict(chest=(3, 0, 0), head=(-8, 0), shrug=(3, 3), **both((0.84, 0.02, -0.44), (0.82, 0.16, -0.40), ((0.92, 0.10, -0.25), (0, 0.1, -1))))),
        (2.5, {}),
    ]),
    # A crown taken in both hands, set on the head, and the arms opened to the stands.
    "crown": dict(seconds=2.6, keys=[
        (0.0, {}),
        (0.26, dict(chest=(-3, 0, 0), head=(-8, 0), shrug=(12, 12), **both((0.62, 0.66, 0.30), (-0.16, 0.20, 0.96), ((-0.10, 0.05, 1), (-1, 0.05, 0.02))))),
        (0.44, dict(chest=(-6, 0, 0), head=(-10, 0), shrug=(18, 18), **both((0.70, 0.42, 0.62), (-0.26, 0.02, 0.96), ((-0.16, 0.0, 1), (-1, 0.05, 0.02))))),
        (0.60, dict(chest=(-6, 0, 0), head=(-9, 0), shrug=(18, 18), **both((0.70, 0.42, 0.62), (-0.26, 0.02, 0.96), ((-0.16, 0.0, 1), (-1, 0.05, 0.02))))),
        (0.92, dict(chest=(-4, 0, 0), head=(-3, 0), shrug=(12, 12), **both((0.88, 0.34, 0.26), (-0.72, 0.08, 0.68), ((-0.42, 0.10, 0.90), (-0.95, 0.10, -0.25))))),
        (1.18, dict(chest=(-5, 0, 0), head=(-5, 0), shrug=(12, 12), **both((0.88, 0.34, 0.26), (-0.72, 0.08, 0.68), ((-0.42, 0.10, 0.90), (-0.95, 0.10, -0.25))))),
        (1.50, dict(chest=(-10, 0, 0), head=(-12, -3), shrug=(5, 5), **both((0.86, 0.18, -0.36), (0.84, 0.46, 0.16), ((0.88, 0.42, 0.12), (0.05, 0.2, 1))))),
        (1.98, dict(chest=(-10, 0, 0), head=(-13, 4), shrug=(5, 5), **both((0.87, 0.16, -0.40), (0.86, 0.44, 0.12), ((0.90, 0.40, 0.08), (0.05, 0.2, 1))))),
        (2.6, {}),
    ], touch=[(0.44, 0.60, "l", crowned(0.17)), (0.44, 0.60, "r", crowned(0.17)), (0.92, 1.18, "l", crowned(0)), (0.92, 1.18, "r", crowned(0))]),
    # Bent over with both hands on the knees, getting the breath back.
    "knees": dict(seconds=2.6, loop=True, rate=12, whole=True, keys=[
        (0.0, dict(pelvis=(34, 0, 0), chest=(56, 0, 0), head=(26, 0), hips=(0, 0.17, -0.115), **both((0.24, 0.40, -0.88), (0.10, 0.16, -0.98), ((-0.25, 0.75, -0.62), (0, -0.62, -0.75))))),
        (0.62, dict(pelvis=(33, 0, 0), chest=(50, 0, 1), head=(20, 3), shrug=(5, 5), hips=(0.006, 0.17, -0.108), **both((0.24, 0.40, -0.88), (0.10, 0.16, -0.98), ((-0.25, 0.75, -0.62), (0, -0.62, -0.75))))),
        (1.30, dict(pelvis=(34, 0, 0), chest=(57, 0, 0), head=(30, 1), hips=(0.004, 0.17, -0.118), **both((0.24, 0.40, -0.88), (0.10, 0.16, -0.98), ((-0.25, 0.75, -0.62), (0, -0.62, -0.75))))),
        (1.92, dict(pelvis=(33, 0, 0), chest=(50, 0, -1), head=(22, -3), shrug=(5, 5), hips=(-0.006, 0.17, -0.108), **both((0.24, 0.40, -0.88), (0.10, 0.16, -0.98), ((-0.25, 0.75, -0.62), (0, -0.62, -0.75))))),
        (2.6, dict(pelvis=(34, 0, 0), chest=(56, 0, 0), head=(26, 0), hips=(0, 0.17, -0.115), **both((0.24, 0.40, -0.88), (0.10, 0.16, -0.98), ((-0.25, 0.75, -0.62), (0, -0.62, -0.75))))),
    ], touch=[(0.0, 2.6, "l", knee), (0.0, 2.6, "r", knee)]),
}


def held(rig, pose, still, want):
    """One pose as turns of the bones."""
    p, row = {**REST, **want}, dict(still)
    pose.trunk(row, p["pelvis"], p["chest"], p["head"], p["shrug"])
    for s in "lr":
        pose.arm(row, s, *p[s])
        hand = p[f"h{s}"]
        if hand:
            fingers, face = way(s, hand[0]), way(s, hand[1])
            row[rig.i(f"hand_{s}")] = (frame_of(fingers, face) @ pose.hands[s]).to_quaternion()
        else:
            row[rig.i(f"hand_{s}")] = row[rig.i(f"lowerarm_{s}")].copy()
    return row, Vector(p["hips"])


def smooth_places(keys, t):
    """The hips' way through the poses, on the same smooth curves."""
    k = next((i for i in range(len(keys) - 1) if t <= keys[i + 1][0]), len(keys) - 2)
    (t0, a), (t1, b) = keys[k], keys[k + 1]
    before, after = keys[max(k - 1, 0)], keys[min(k + 2, len(keys) - 1)]
    h, u = t1 - t0, (t - t0) / (t1 - t0)
    leave = (b - before[1]) / (t1 - before[0]) if before[0] < t0 else (b - a) / h
    arrive = (after[1] - a) / (after[0] - t0) if after[0] > t1 else (b - a) / h
    return a * (2 * u**3 - 3 * u * u + 1) + leave * (h * (u**3 - 2 * u * u + u)) + b * (3 * u * u - 2 * u**3) + arrive * (h * (u**3 - u * u))


def react(rig, name, stand):
    """`stand` is the captured stand: its first moment is what these begin and end in, from the hips down."""
    spec, pose = MADE[name], Poser(rig)
    rate, loop, seconds = spec.get("rate", 30), spec.get("loop", False), spec["seconds"]
    still, place, h0 = stand.D[0], stand.P[0], stand.heads(0)
    # In the stand the hips and legs are turned a little. All above goes by them, as the game plays it over any legs.
    rows, spots = [], []
    for t, want in spec["keys"]:
        row, off = held(rig, pose, still, want)
        rows.append((t, row))
        spots.append((t, off))
    if loop:  # the curves go on round the join
        rows = [(rows[-2][0] - seconds, rows[-2][1]), *rows, (rows[1][0] + seconds, rows[1][1])]
        spots = [(spots[-2][0] - seconds, spots[-2][1]), *spots, (spots[1][0] + seconds, spots[1][1])]
    n = round(seconds * rate) + 1
    end = lambda t: ((t % seconds) if loop else min(max(t, 0.0), seconds))
    late = {rig.i(f"{part}_{s}"): by for part, by in LATE.items() for s in "lr"}
    late.update({rig.i("neck_01"): -EYES * 0.6, rig.i("head"): -EYES})
    turns, places = [], []
    for f in range(n):
        t = f / rate
        now = curve(rows, end(t))
        row = {b: q for b, q in now.items()}
        for b, by in late.items():
            row[b] = curve(rows, end(t - by))[b]
        if "shake" in spec:  # every muscle pulled tight trembles
            a, b, size = spec["shake"]
            much = size * ramp([(a, 0.0), (a + 0.12, 1.0), (b - 0.1, 1.0), (b, 0.0)], t)
            tremble = lean(much * math.sin(t * 71.0)) @ tip(0.6 * much * math.sin(t * 83.0))
            for part in ("lowerarm", "hand"):
                for s in "lr":
                    row[rig.i(f"{part}_{s}")] = tremble @ row[rig.i(f"{part}_{s}")]
        turns.append(row)
        places.append(place + smooth_places(spots, end(t)))
    m = Motion(rig, turns, places)
    for f in range(n):
        now = m.heads(f)
        for s in "lr":  # the feet stay where they stand
            up, low, foot = (rig.i(f"{part}_{s}") for part in ("thigh", "calf", "foot"))
            reach(m.D[f], now[up], now[low], now[foot], h0[foot], up, low, rig.length(f"thigh_{s}", f"calf_{s}"), rig.length(f"calf_{s}", f"foot_{s}"))
    ease = 0.13
    for f in range(n):
        t = f / rate
        for s in "lr":
            spans = [x for x in spec.get("touch", []) if x[2] == s]
            if not spans:
                continue
            now = m.heads(f)
            weights = [(1.0 if loop else min(ramp([(a - ease, 0.0), (a, 1.0)], t), ramp([(b, 1.0), (b + ease, 0.0)], t)), at) for a, b, _, at in spans]
            total = sum(w for w, _ in weights)
            if total <= 1e-4:
                continue
            want = sum((at(now, rig, m.D[f], s) * w for w, at in weights), Vector()) / total
            draw(m, f, s, now[rig.i(f"hand_{s}")].lerp(want, min(total, 1.0)), now)
    if loop:
        m.D[-1], m.P[-1] = dict(m.D[0]), m.P[0].copy()
    m.info = {"take": "by hand", "kind": "loop" if loop else "once", "fps": rate, "frames": n, "duration": round((n - 1) / rate, 4), "slide": [0.0, 0.0], "lift": 0.0,
              "feet": {s: [[0.0, round((n - 1) / rate, 4)]] for s in "lr"}}
    if loop:
        m.info.update({"velocity": [0.0, 0.0], "speed": 0.0})
    else:
        m.info["travel"] = [0.0, 0.0]
    return m
