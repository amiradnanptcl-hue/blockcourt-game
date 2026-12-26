# The finishes at the basket: a captured lay-up put to the game's clock, and two dunks, which nobody
# has captured and given away, so they are built here. Every one is made to the game's own numbers
# (finishes.mjs writes them down): the middle of the body rises and falls exactly as the simulation
# says, and the hands have the ball where the simulation has it, step for step.
#
# A dunk runs in and leaves the floor as the captured lay-up does, or from both feet as a captured
# rebound does, and lands as the rebound lands. Between the two its poses are set by hand, in
# degrees, and smooth curves through them make the movement.
import json
import math
import os

from mathutils import Quaternion, Vector

from body import DT, Motion, frame_of, reach
from common import WORK

STEPS = 120  # the simulation's steps in a second
KEY = 4  # steps between two keys of a clip
RING, RIM = 0.238, 3.05  # to the middle of the iron, and its height

# The captured takes these are made from.
FROM = {
    "drive": dict(take="031_015pickle_layup_001_001", first=0, last=160, kind="once", ball="real", face="travel", shooter="r"),
    "leap": dict(take="002_025pickle_rebound_1", first=10, last=100, kind="once", ball="real", face="end", jump=True),
    "lift": dict(take="005_014pickle_shot_001", first=6, last=100, kind="once", ball="real", face="flight", shooter="r"),
}


# ---- Turns and directions ---------------------------------------------------------------------


def lean(degrees):
    """Tips an upright bone forward. A leg hanging down goes back."""
    return Quaternion((1, 0, 0), math.radians(degrees))


def twist(degrees):
    """Turns towards the athlete's left."""
    return Quaternion((0, 0, 1), math.radians(degrees))


def tip(degrees):
    """Tips an upright bone towards the athlete's left. A leg hanging down goes to the right."""
    return Quaternion((0, 1, 0), math.radians(degrees))


def way(side, v):
    """A direction given as (out to that arm's own side, ahead, up)."""
    return Vector((v[0] if side == "l" else -v[0], -v[1], v[2])).normalized()


# ---- Poses ------------------------------------------------------------------------------------


class Poser:
    """Makes a row of turns from a pose described in plain terms."""

    def __init__(self, rig):
        self.rig, self.arms, self.hands = rig, {}, {}
        at = lambda name: rig.head[rig.i(name)]
        for s in "lr":
            one, two = at(f"lowerarm_{s}") - at(f"upperarm_{s}"), at(f"hand_{s}") - at(f"lowerarm_{s}")
            hinge = one.cross(two)
            self.arms[s] = frame_of(one, hinge).transposed(), frame_of(two, hinge).transposed()
            self.hands[s] = frame_of(at(f"middle_01_{s}") - at(f"hand_{s}"), rig.palm[s]).transposed()

    def trunk(self, row, pelvis, chest, head, shrug=(0, 0)):
        """Each as (lean ahead, turn to the left, tip to the left). `shrug` lifts the left and right shoulders."""
        i, turned = self.rig.i, lambda a: twist(a[1]) @ lean(a[0]) @ tip(a[2] if len(a) > 2 else 0)
        low, high, top = turned(pelvis), turned(chest), turned(head)
        row[i("pelvis")], row[i("spine_01")], row[i("spine_02")], row[i("spine_03")] = low, low.slerp(high, 1 / 3), low.slerp(high, 2 / 3), high
        row[i("neck_01")], row[i("head")] = high.slerp(top, 0.5), top
        row[i("clavicle_l")], row[i("clavicle_r")] = high @ tip(-shrug[0]), high @ tip(shrug[1])

    def leg(self, row, s, raised, out, knee, point, heading=0):
        """The thigh `raised` ahead from straight down and `out` to its side, the knee's bend, and the toes pointed."""
        i = self.rig.i
        row[i(f"thigh_{s}")] = twist(heading) @ lean(-raised) @ tip(out if s == "r" else -out)
        row[i(f"calf_{s}")] = row[i(f"thigh_{s}")] @ lean(knee)
        row[i(f"foot_{s}")] = row[i(f"ball_{s}")] = row[i(f"calf_{s}")] @ lean(point)

    def arm(self, row, s, upper, fore):
        i, one, two = self.rig.i, way(s, upper), way(s, fore)
        hinge = one.cross(two)
        row[i(f"upperarm_{s}")] = (frame_of(one, hinge) @ self.arms[s][0]).to_quaternion()
        row[i(f"lowerarm_{s}")] = (frame_of(two, hinge) @ self.arms[s][1]).to_quaternion()

    def hand(self, row, s, palm, inward=0):
        """The hand from palm ahead and fingers up: turned `inward`, then the palm raised by `palm` degrees, 90 being up."""
        turn = lean(-palm) @ twist(inward if s == "r" else -inward)
        fingers, face = turn @ Vector((0, 0, 1)), turn @ Vector((0, -1, 0))
        row[self.rig.i(f"hand_{s}")] = (frame_of(fingers, face) @ self.hands[s]).to_quaternion()


# ---- Movement ---------------------------------------------------------------------------------


class Take:
    """A captured clip that can be asked for any moment, not only its keys."""

    def __init__(self, m):
        self.m, self.jump = m, m.info["jump"]

    def at(self, seconds):
        f = min(max(seconds / DT, 0.0), len(self.m) - 1.0)
        a = min(int(f), len(self.m) - 2)
        one, two = self.m.D[a], self.m.D[a + 1]
        return {b: one[b].slerp(two[b], f - a) for b in one}, self.m.P[a].lerp(self.m.P[a + 1], f - a)


def curve(keys, t):
    """The row at step `t` on smooth curves through `keys`, a list of (step, row)."""
    k = next((i for i in range(len(keys) - 1) if t <= keys[i + 1][0]), len(keys) - 2)
    (t0, a), (t1, b) = keys[k], keys[k + 1]
    before, after = keys[max(k - 1, 0)], keys[min(k + 2, len(keys) - 1)]
    h, u, row = t1 - t0, (t - t0) / (t1 - t0), {}

    def between(p, q):
        r = p.inverted() @ q
        return (-r if r.w < 0 else r).to_exponential_map()

    for bone in a:
        end = between(a[bone], b[bone])
        leave = (end + between(before[1][bone], a[bone])) / (t1 - before[0]) if before[0] < t0 else end / h
        arrive = (end + between(b[bone], after[1][bone])) / (after[0] - t0) if after[0] > t1 else end / h
        way_there = (u**3 - 2 * u * u + u) * h * leave + (3 * u * u - 2 * u**3) * end + (u**3 - u * u) * h * arrive
        row[bone] = a[bone] @ Quaternion(way_there)
    return row


def ramp(points, t):
    """A number that goes through (step, value) pairs, eased at each."""
    if t <= points[0][0]:
        return points[0][1]
    for (t0, a), (t1, b) in zip(points, points[1:]):
        if t <= t1:
            u = (t - t0) / (t1 - t0)
            return a + (b - a) * u * u * (3 - 2 * u)
    return points[-1][1]


def straight(points, t):
    """As `ramp`, at an even pace between the pairs, and on at the last pace after them."""
    for (t0, a), (t1, b) in zip(points, points[1:]):
        if t <= t1 or t1 == points[-1][0]:
            return a + (b - a) * (t - t0) / (t1 - t0)


PARTS = [("pelvis", "neck_01", 0.44, 0.5), ("neck_01", "head", 0.08, 1.7)]
for _s in "lr":
    PARTS += [(f"upperarm_{_s}", f"lowerarm_{_s}", 0.028, 0.44), (f"lowerarm_{_s}", f"hand_{_s}", 0.022, 0.68)]
    PARTS += [(f"thigh_{_s}", f"calf_{_s}", 0.142, 0.43), (f"calf_{_s}", f"foot_{_s}", 0.043, 0.43), (f"foot_{_s}", f"ball_{_s}", 0.014, 0.5)]


def balance(m, f):
    """The height of the middle of the body's weight."""
    h, i = m.heads(f), m.rig.i
    return sum(h[i(a)].lerp(h[i(b)], along).z * share for a, b, share, along in PARTS) / sum(p[2] for p in PARTS)


def fly(m, game, takeoff, land):
    """Off the floor the middle of the body goes up and down as the game says, whatever the limbs are doing."""
    first, last = -(-takeoff // KEY), land // KEY
    low, high = balance(m, first - 1), balance(m, min(last + 1, len(m) - 1))
    for f in range(first, last + 1):
        t = f * KEY
        share = (t - takeoff) / (land - takeoff)
        m.P[f].z += low + (high - low) * share + game["steps"][t][0] - balance(m, f)


def grip_ball(m, f, s, ball, share=1.0):
    """Draws a hand on to the ball, turned as it already is, or, where the arm is too short for that, turned no
    further than it takes to get there."""
    rig, row, h = m.rig, m.D[f], m.heads(f)
    shoulder, hand = h[rig.i(f"upperarm_{s}")], rig.i(f"hand_{s}")
    long = (rig.length(f"upperarm_{s}", f"lowerarm_{s}") + rig.length(f"lowerarm_{s}", f"hand_{s}")) * 0.995
    was = row[hand] @ rig.grip[s]
    turn, still, u = was.rotation_difference(ball - shoulder), Quaternion(), 0.0
    if (ball - was - shoulder).length > long:
        low, u = 0.0, 1.0
        for _ in range(12):
            middle = (low + u) / 2
            if (ball - still.slerp(turn, middle) @ was - shoulder).length > long:
                low = middle
            else:
                u = middle
    row[hand] = still.slerp(turn, u * share) @ row[hand]
    draw(m, f, s, h[hand].lerp(ball - row[hand] @ rig.grip[s], share), h)


def draw(m, f, s, wrist, h=None):
    rig, h = m.rig, h or m.heads(f)
    upper, lower, hand = (rig.i(f"{part}_{s}") for part in ("upperarm", "lowerarm", "hand"))
    reach(m.D[f], h[upper], h[lower], h[hand], wrist, upper, lower, rig.length(f"upperarm_{s}", f"lowerarm_{s}"), rig.length(f"lowerarm_{s}", f"hand_{s}"))


def ball_at(game, t):
    up, f, s, y = game["steps"][min(t, len(game["steps"]) - 1)]
    return Vector((-s, -f, up + y))


def onto(rig, row, arms, sides="lr"):
    """Gives a pose the arms of another moment. They keep their place against the chest."""
    chest = rig.i("spine_03")
    turn = row[chest] @ arms[chest].inverted()
    for s in sides:
        for part in ("clavicle", "upperarm", "lowerarm", "hand"):
            b = rig.i(f"{part}_{s}")
            row[b] = turn @ arms[b]


def finish_info(m, game, spec):
    leave = game["ideal"]
    m.info.update({
        "kind": "once", "fps": 30, "frames": len(m), "duration": round((len(m) - 1) * DT, 4), "take": spec["take"], "travel": [0.0, 0.0],
        "jump": {"takeoff": round(game["takeoff"] / STEPS, 4), "apex": round(game["top"] / STEPS, 4), "land": round(game["land"] / STEPS, 4)},
        "ball": {"held": [[0.0, round(leave / STEPS, 4), "r"]], "bounces": [], "release": {"time": round(leave / STEPS, 4), "hand": "r", "from": [round(c, 3) for c in ball_at(game, leave)]}},
        "slide": [0.0, 0.0], "lift": 0.0,
    })


def ball_track(m, game):
    """The ball in the hands, then down through the ring, or up and into it, for the pictures."""
    leave, spot = game["ideal"], game["spot"]
    away = ball_at(game, leave)
    m.ball, m.who = [], []
    for f in range(len(m)):
        t = f * KEY
        if t <= leave:
            m.ball.append(ball_at(game, t))
            m.who.append("r")
            continue
        s = (t - leave) / STEPS
        if spot < 1:
            m.ball.append(Vector((0, -spot, max(away.z - 3.0 * s - 4.905 * s * s, 0.12))))
        else:
            m.ball.append(Vector((away.x * (1 - s / 0.66), away.y - (spot + away.y) * s / 0.66, away.z + 3.6 * s - 4.905 * s * s)))
        m.who.append("air")


# ---- The lay-up -------------------------------------------------------------------------------


def layup(rig, drive, game):
    """The captured one, on the game's clock. The body leaves the floor, turns over and lands on the game's steps, and
    the right arm keeps its own time, so the wrist snaps as the ball goes. (The captured player let go at once.)"""
    jump, last = drive.jump, (game["land"] + 34) // KEY
    body = [(0, jump["takeoff"] - 0.45), (game["takeoff"], jump["takeoff"]), (game["top"], jump["apex"]), (game["land"], jump["land"]), (game["land"] + 40, jump["land"] + 0.32)]
    gone = drive.m.info["ball"]["release"]["time"]
    arm = [(0, body[0][1]), (game["takeoff"], gone - 0.07), (game["ideal"] - 6, gone - 0.02), (game["ideal"] + 6, gone + 0.05), (game["ideal"] + 18, jump["apex"] + 0.03), (game["land"], jump["land"]), (game["land"] + 40, jump["land"] + 0.32)]
    rows, places = [], []
    for f in range(last + 1):
        row, p = drive.at(straight(body, f * KEY))
        other, _ = drive.at(straight(arm, f * KEY))
        onto(rig, row, other, "r")
        rows.append(row)
        places.append(Vector((0, 0, p.z)))
    m = Motion(rig, rows, places)
    fly(m, game, game["takeoff"], game["land"])
    both = next((b for a, b, s in drive.m.info["ball"]["held"] if s == "both" and b > body[0][1]), body[0][1])
    apart = next(t for t in range(0, 200) if straight(body, t) >= both)
    for f in range(last + 1):
        t = f * KEY
        if t <= game["ideal"] + 8:
            grip_ball(m, f, "r", ball_at(game, min(t, game["ideal"])), ramp([(game["ideal"], 1.0), (game["ideal"] + 8, 0.0)], t))
        if t <= apart + 10:
            grip_ball(m, f, "l", ball_at(game, t), ramp([(apart, 1.0), (apart + 10, 0.0)], t))
    return m


# ---- The dunks --------------------------------------------------------------------------------


def hook(spot, across=0.0):
    """Where the wrist is when the fingers have the near side of the ring, `across` from its middle, hung by from below."""
    return Vector((across, -(spot - math.sqrt(RING * RING - across * across)) + 0.03, RIM - 0.075))


def landing(pose, leap, land):
    """The rebound's landing, without its ball: the arms come down and out for balance, and then to the sides."""
    moments = [(land - 26, (0.7, 0.45, 0.1), (0.2, 0.75, 0.6)), (land, (0.8, 0.3, -0.45), (0.35, 0.9, 0.15)),
               (land + 16, (0.6, 0.2, -0.75), (0.2, 0.9, -0.3)), (land + 44, (0.35, 0.05, -0.95), (0.12, 0.6, -0.8))]
    arms = []
    for t, upper, fore in moments:
        row = {}
        for s, more in (("l", 0.06), ("r", 0.0)):
            pose.arm(row, s, (upper[0], upper[1] - more, upper[2]), fore)
            row[pose.rig.i(f"hand_{s}")] = row[pose.rig.i(f"lowerarm_{s}")].copy()
        arms.append((t, row))

    def at(t):
        row, p = leap.at(leap.jump["land"] + (t - land) / STEPS)
        row.update(curve(arms, t))
        return row, p

    return at


def dunk(rig, drive, leap, game):
    """On the run, off the left foot, one hand: up past the ear, back behind the head with the body bent like a bow,
    and over. The hand stays on the ring, the legs swing through under it, and it drops."""
    pose, start, land, last = Poser(rig), game["takeoff"], game["land"], (game["land"] + 40) // KEY
    away, down = drive.jump["takeoff"], landing(pose, leap, land)

    def run(t):
        row, p = drive.at(away - (start - t) / STEPS * 1.15)
        arms, _ = drive.at(away - 0.77 + 0.3 * t / start)  # the captured arms are further on by then: these carry the ball lower
        onto(rig, row, arms)
        return row, p

    def key(pelvis, chest, head, shrug, right, left, arm_r, arm_l, palm, inward=0):
        row = {}
        pose.trunk(row, pelvis, chest, head, shrug)
        pose.leg(row, "r", *right)
        pose.leg(row, "l", *left)
        pose.arm(row, "r", *arm_r)
        pose.arm(row, "l", *arm_l)
        pose.hand(row, "r", palm, inward)
        row[rig.i("hand_l")] = row[rig.i("lowerarm_l")].copy()
        return row

    keys = [(start - 6, run(start - 6)[0]), (start, run(start)[0])]
    #      pelvis        chest          head        shoulders  right leg         left leg
    keys += [
        (62, key((0, -14), (-7, -26), (-16, -6), (8, 20), (86, 6, 98, 25), (-16, 2, 26, 48), ((0.75, 0.5, 0.45), (0.1, 0.0, 1.0)), ((0.3, 0.9, 0.3), (-0.3, 0.6, 0.75)), 55, 20)),
        (76, key((4, -18), (-17, -36), (-18, -4), (10, 30), (80, 8, 104, 25), (-26, 3, 78, 50), ((0.55, 0.3, 0.8), (0.1, -0.9, 0.35)), ((0.25, 1.0, 0.1), (-0.2, 0.75, 0.6)), 78, 10)),
        (84, key((2, -10), (-6, -16), (-10, -2), (4, 32), (68, 7, 92, 28), (-8, 3, 82, 48), ((0.4, 0.45, 0.85), (0.05, -0.2, 1.0)), ((0.45, 0.75, -0.45), (0.0, 0.9, 0.2)), 22)),
        (92, key((-4, 2), (17, 8), (4, 2), (0, 32), (46, 6, 74, 30), (18, 4, 66, 45), ((0.25, 0.55, 0.85), (0.0, 0.45, 0.9)), ((0.7, 0.05, -0.75), (0.3, 0.75, -0.4)), -42)),
        (100, key((-6, 5), (15, 10), (8, 3), (0, 32), (40, 6, 62, 32), (30, 5, 58, 42), ((0.3, 0.45, 0.85), (0.05, 0.2, 1.0)), ((0.75, -0.15, -0.7), (0.35, 0.65, -0.5)), -50)),
        (114, key((-6, 4), (4, 6), (10, 2), (0, 30), (44, 7, 56, 32), (40, 6, 60, 38), ((0.4, 0.45, 0.75), (0.05, 0.15, 1.0)), ((0.75, 0.05, -0.7), (0.3, 0.8, -0.25)), -8)),
        (134, key((2, 2), (-4, 2), (14, 0), (0, 32), (20, 6, 32, 35), (26, 6, 40, 35), ((0.35, 0.4, 0.85), (0.05, 0.1, 1.0)), ((0.7, 0.2, -0.7), (0.2, 0.85, -0.1)), -6)),
        (154, key((3, 0), (4, 0), (16, 0), (0, 10), (10, 6, 16, 38), (14, 6, 20, 36), ((0.6, 0.6, 0.35), (0.1, 0.65, 0.75)), ((0.65, 0.3, -0.65), (0.1, 0.9, 0.05)), 5)),
        (land, down(land)[0]),
        (land + 6, down(land + 6)[0]),
    ]
    rows, places = [], []
    for f in range(last + 1):
        t = f * KEY
        row, p = run(t) if t <= start else down(t) if t >= land else (curve(keys, t), Vector((0, 0, 1.1)))
        rows.append(row)
        places.append(Vector((0, 0, p.z)))
    m = Motion(rig, rows, places)
    fly(m, game, start, land)
    leave, grab, drop = game["ideal"], game["grab"] - 6, game["drop"]
    wrist_away = None
    for f in range(last + 1):
        t = f * KEY
        if t <= leave:
            grip_ball(m, f, "r", ball_at(game, t))
            wrist_away = m.heads(f)[rig.i("hand_r")].copy()
        elif t <= drop + 10:  # from the ball to the iron, and off it again
            on = ramp([(leave, 0.0), (grab, 1.0)], t)
            held = ramp([(drop, 1.0), (drop + 10, 0.0)], t)
            free = m.heads(f)[rig.i("hand_r")]
            draw(m, f, "r", free.lerp(wrist_away.lerp(hook(game["spot"], -0.05), on), held))
        if t <= 36:
            grip_ball(m, f, "l", ball_at(game, t), ramp([(20, 1.0), (36, 0.0)], t))
    return m


def slam(rig, leap, lift, game):
    """From a standstill under the basket, off both feet, two hands: back behind the head, heels up behind, and over."""
    pose, start, land, last = Poser(rig), game["takeoff"], game["land"], (game["land"] + 40) // KEY
    down = landing(pose, leap, land)

    def crouch(t):
        row, p = lift.at(lift.jump["takeoff"] - (start - t) / STEPS)
        arms, _ = lift.at(0.08 + 0.19 * t / start)  # the ball is no higher against the chest than this by the take-off
        onto(rig, row, arms)
        return row, p

    def key(pelvis, chest, head, shrug, leg, upper, fore, palm, inward):
        row = {}
        pose.trunk(row, (pelvis, 0), (chest, 0), (head, 0), (shrug, shrug))
        for s, more in (("l", 5), ("r", 0)):  # never quite the same on both sides
            pose.leg(row, s, leg[0] + more, leg[1], leg[2] + more, leg[3])
            pose.arm(row, s, upper, fore)
            pose.hand(row, s, palm, inward)
        return row

    keys = [(start - 6, crouch(start - 6)[0]), (start, crouch(start)[0])]
    keys += [
        (62, key(2, -5, -16, 22, (24, 7, 48, 45), (0.6, 0.65, 0.55), (-0.35, 0.2, 1.0), 30, 55)),
        (76, key(8, -15, -14, 30, (22, 8, 92, 48), (0.65, 0.35, 0.8), (-0.5, -0.8, 0.45), 70, 55)),
        (84, key(4, -4, -8, 32, (42, 8, 90, 45), (0.55, 0.45, 0.85), (-0.4, -0.15, 1.0), 15, 50)),
        (92, key(-6, 18, 6, 32, (62, 8, 82, 38), (0.4, 0.55, 0.85), (-0.2, 0.45, 0.9), -45, 40)),
        (100, key(-10, 14, 10, 32, (62, 8, 72, 36), (0.4, 0.45, 0.85), (-0.1, 0.2, 1.0), -45, 25)),
        (114, key(-8, 4, 14, 30, (50, 8, 62, 35), (0.45, 0.45, 0.75), (-0.05, 0.15, 1.0), -8, 5)),
        (134, key(2, -4, 16, 32, (20, 7, 32, 36), (0.35, 0.4, 0.85), (0.0, 0.1, 1.0), -6, 5)),
        (154, key(3, 4, 16, 10, (10, 7, 16, 38), (0.6, 0.6, 0.35), (0.1, 0.65, 0.75), 5, 5)),
        (land, down(land)[0]),
        (land + 6, down(land + 6)[0]),
    ]
    rows, places = [], []
    for f in range(last + 1):
        t = f * KEY
        row, p = crouch(t) if t <= start else down(t) if t >= land else (curve(keys, t), Vector((0, 0, 1.1)))
        rows.append(row)
        places.append(Vector((0, 0, p.z)))
    m = Motion(rig, rows, places)
    fly(m, game, start, land)
    leave, grab, drop = game["ideal"], game["grab"] - 6, game["drop"]
    gone = {}
    for f in range(last + 1):
        t = f * KEY
        for s, across in (("l", 0.13), ("r", -0.13)):
            if t <= leave:
                grip_ball(m, f, s, ball_at(game, t))
                gone[s] = m.heads(f)[rig.i(f"hand_{s}")].copy()
            elif t <= drop + 10:
                on, held = ramp([(leave, 0.0), (grab, 1.0)], t), ramp([(drop, 1.0), (drop + 10, 0.0)], t)
                free = m.heads(f)[rig.i(f"hand_{s}")]
                draw(m, f, s, free.lerp(gone[s].lerp(hook(game["spot"], across), on), held))
    return m


def make(rig, name, build):
    """`build` fits a captured take from its spec."""
    with open(os.path.join(WORK, "finishes.json"), encoding="utf-8") as file:
        game = json.load(file)[name]
    take = lambda which: Take(build(which, FROM[which]))
    if name == "layup":
        m = layup(rig, take("drive"), game)
        spec = FROM["drive"]
    elif name == "dunk":
        m = dunk(rig, take("drive"), take("leap"), game)
        spec = FROM["drive"]
    else:
        m = slam(rig, take("leap"), take("lift"), game)
        spec = FROM["leap"]
    ball_track(m, game)
    finish_info(m, game, spec)
    # for the pictures: how far ahead of the hips the middle of the ring is, for a body that comes in at an even pace
    pace = {"layup": 3.0, "dunk": 3.2, "slam": 0.9}[name]
    m.ring = [game["spot"] + max(game["ideal"] - f * KEY, 0) / STEPS * pace for f in range(len(m))]
    return m
