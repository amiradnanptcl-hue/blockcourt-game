# How a captured take is put on the athlete: the skeleton, a clip as turns of its bones, fitting any
# capture's skeleton to ours, and feet that stand on the floor and do not slide. motion.py makes
# clips with it, and moves.py builds the ones nobody has captured.
import math
import os
import re

from mathutils import Matrix, Quaternion, Vector

import mannequin
import skillmimic
from bvh import read_bvh
from common import ROOT, SOURCES

FPS = 30
DT = 1.0 / FPS


def sim_constant(name):
    """The ball's size and bounce are the game's own numbers, read from the simulation."""
    text = open(os.path.join(ROOT, "src", "sim", "constants.ts"), encoding="utf-8").read()
    return float(re.search(rf"export const {name} = ([0-9.]+)", text).group(1))


BALL_RADIUS, FLOOR_BOUNCE, GRAVITY = sim_constant("BALL_RADIUS"), sim_constant("FLOOR_BOUNCE"), sim_constant("GRAVITY")

# Which captured joint turns which bone of the athlete.
JOINTS = {"pelvis": "Hips", "spine_01": "LowerBack", "spine_02": "Spine", "spine_03": "Spine1", "neck_01": "Neck1", "head": "Head"}
for _side, _name in (("l", "Left"), ("r", "Right")):
    for _bone, _joint in (("clavicle", "Shoulder"), ("upperarm", "Arm"), ("lowerarm", "ForeArm"), ("hand", "Hand"), ("thigh", "UpLeg"), ("calf", "Leg"), ("foot", "Foot"), ("ball", "ToeBase")):
        JOINTS[f"{_bone}_{_side}"] = _name + _joint
IN_HAND = 0.185  # the middle of a captured ball no further than this from the middle of a palm is in that hand
FINGERS = {"index": (14, 18, 10), "middle": (14, 18, 10), "ring": (15, 19, 11), "pinky": (16, 20, 12)}  # degrees of curl, joint by joint


def read_take(name):
    for path in (os.path.join(SOURCES, "cmu", f"{name}.bvh"), os.path.join(SOURCES, "cmu", "takes", name, f"{name}.bvh")):
        if os.path.exists(path):
            return read_bvh(path)
    path = os.path.join(SOURCES, "skillmimic", f"{name}.pt")
    if os.path.exists(path):
        return skillmimic.read_take(path)
    path = os.path.join(SOURCES, "mesh2motion", f"{name}.plain.glb")
    if os.path.exists(path):
        return mannequin.read_take(path)
    path = os.path.join(SOURCES, "accad", f"{name}.bvh")
    if os.path.exists(path):
        take = read_bvh(path, fps=30, unit=0.01)
        take.places_only = True  # with every turn at nothing its bones point anywhere, so it has no rest to compare with
        return take
    raise SystemExit(f"Missing take {name}")


def flat(v):
    return Vector((v.x, v.y, 0.0))


class Rig:
    """The athlete's skeleton at rest, with parents listed before their children."""

    def __init__(self, armature):
        bones = sorted(armature.data.bones, key=lambda b: len(b.parent_recursive))
        self.names = [b.name for b in bones]
        self.index = {name: i for i, name in enumerate(self.names)}
        self.parent = [self.index[b.parent.name] if b.parent else -1 for b in bones]
        self.rest = [b.matrix_local.copy() for b in bones]
        self.rest_q = [m.to_quaternion() for m in self.rest]
        self.head = [b.head_local.copy() for b in bones]
        self.tail = [b.tail_local.copy() for b in bones]
        self.mapped = [self.index[name] for name in self.names if name in JOINTS]
        chosen = set(self.mapped)
        self.driver = []  # for each bone, the nearest bone at or above it that the capture turns
        for b in range(len(bones)):
            at = b
            while at >= 0 and at not in chosen:
                at = self.parent[at]
            self.driver.append(at if at >= 0 else None)
        self.pelvis = self.index["pelvis"]
        # where a ball sits in each hand, from the wrist, and which way the palm faces
        self.grip, self.palm = {}, {}
        for side in "lr":
            wrist = self.head[self.index[f"hand_{side}"]]
            a = self.head[self.index[f"index_01_{side}"]] - wrist
            b = self.head[self.index[f"pinky_01_{side}"]] - wrist
            normal = a.cross(b).normalized() * (-1.0 if side == "l" else 1.0)
            pad = wrist.lerp(self.head[self.index[f"middle_01_{side}"]], 0.85)
            self.palm[side] = normal
            self.grip[side] = pad + normal * (BALL_RADIUS + 0.012) - wrist

    def i(self, name):
        return self.index[name]

    def length(self, a, b):
        return (self.head[self.i(b)] - self.head[self.i(a)]).length

    def finger_curls(self):
        """A relaxed, ball-ready hand: every finger joint bent a little towards the palm."""
        out = {}
        for side in "lr":
            for finger, angles in FINGERS.items():
                for joint, degrees in enumerate(angles, start=1):
                    b = self.i(f"{finger}_{joint:02d}_{side}")
                    hinge = (self.tail[b] - self.head[b]).normalized().cross(self.palm[side]).normalized()
                    out[self.names[b]] = Quaternion(self.rest_q[b].inverted() @ hinge, math.radians(degrees))
        return out


def frame_of(x, normal):
    """A set of three axes from a direction and a rough normal."""
    x = x.normalized()
    n = (normal - x * normal.dot(x)).normalized()
    return Matrix((x, n, x.cross(n))).transposed()


def fit(rig, take):
    """For every bone the capture turns: its joint, and the turn that lines the athlete's rest
    pose up with the capture's. The capture rests with arms straight out and legs apart; the
    athlete rests with arms lowered and bent. Without this the arms would hang 45 degrees low."""
    joint = lambda name: take.index[name]
    out = {}
    for name, source in JOINTS.items():
        out[rig.i(name)] = [joint(source), Quaternion()]
    for side, word in (("l", "Left"), ("r", "Right")):
        bone = lambda part: rig.i(f"{part}_{side}")
        span = lambda a, b: rig.head[bone(b)] - rig.head[bone(a)]
        rest = lambda j: take.offsets[joint(word + j)]
        # legs and arms: line up the upper bone, then straighten the lower one about its own hinge
        for upper, lower, end, s_upper, s_lower in (("thigh", "calf", "foot", "Leg", "Foot"), ("upperarm", "lowerarm", "hand", "ForeArm", "Hand")):
            t_upper, t_lower = span(upper, lower), span(lower, end)
            a_upper = t_upper.rotation_difference(rest(s_upper))
            a_lower = (a_upper @ t_upper).rotation_difference(rest(s_lower)) @ a_upper @ t_lower.rotation_difference(t_upper)
            out[bone(upper)][1], out[bone(lower)][1] = a_upper, a_lower
        # feet: both rest flat on the floor, so only their heading is lined up
        heading = lambda v: math.atan2(v.y, v.x)
        yaw = Quaternion((0, 0, 1), heading(rest("ToeBase")) - heading(span("foot", "ball")))
        out[bone("foot")][1] = out[bone("ball")][1] = yaw
        # hands: fingers along the capture's, palm down as the capture rests
        ours = frame_of(rig.head[rig.i(f"middle_01_{side}")] - rig.head[bone("hand")], rig.palm[side])
        theirs = frame_of(rest("HandIndex1"), Vector((0, 0, -1)))
        out[bone("hand")][1] = (theirs @ ours.transposed()).to_quaternion()
    legs = lambda a, b: take.offsets[joint(a)].length + take.offsets[joint(b)].length
    scale = (rig.length("thigh_l", "calf_l") + rig.length("calf_l", "foot_l")) / legs("LeftLeg", "LeftFoot")
    return out, scale


class Motion:
    """One clip on the athlete: for every frame, how far each captured bone has turned from rest
    (in the athlete's space, not its parent's) and where the pelvis is."""

    def __init__(self, rig, turns, places):
        self.rig, self.D, self.P = rig, turns, places
        self.ball, self.who, self.bounces, self.release = None, None, [], None
        self.info = {}

    def __len__(self):
        return len(self.P)

    def heads(self, f):
        rig, row = self.rig, self.D[f]
        out = [None] * len(rig.names)
        for b, parent in enumerate(rig.parent):
            if parent < 0:
                out[b] = rig.head[b].copy()
            elif b == rig.pelvis:
                out[b] = self.P[f].copy()
            else:
                offset = rig.head[b] - rig.head[parent]
                driver = rig.driver[parent]
                out[b] = out[parent] + (row[driver] @ offset if driver is not None else offset)
        return out

    def cut(self, a, b):
        out = Motion(self.rig, [dict(row) for row in self.D[a : b + 1]], [p.copy() for p in self.P[a : b + 1]])
        if self.ball:
            out.ball = [c.copy() if c else None for c in self.ball[a : b + 1]]
            out.who = list(self.who[a : b + 1])
            out.bounces = [{**x, "release": x["release"] - a, "floor": x["floor"] - a, "catch": x["catch"] - a} for x in self.bounces]
        return out

    def turn(self, angle):
        q = Quaternion((0, 0, 1), angle)
        for f in range(len(self)):
            self.D[f] = {b: q @ d for b, d in self.D[f].items()}
            self.P[f] = q @ self.P[f]
            if self.ball and self.ball[f]:
                self.ball[f] = q @ self.ball[f]

    def move(self, offset):
        for f in range(len(self)):
            self.P[f] += offset
            if self.ball and self.ball[f]:
                self.ball[f] += offset

    def facing(self, f):
        """The turn about the upright that would make the athlete face its own front (-y) at this frame."""
        v = self.D[f][self.rig.pelvis] @ Vector((0, -1, 0))
        return -math.pi / 2 - math.atan2(v.y, v.x)


def frames_of(p):
    """A set of axes for every bone the capture turns, from nothing but where the joints are. `p` gives a joint's place by name."""
    out = {}
    hips, shoulders = p("LeftUpLeg") - p("RightUpLeg"), p("LeftArm") - p("RightArm")
    up = p("Neck") - (p("LeftUpLeg") + p("RightUpLeg")) / 2
    low, high = frame_of(up, hips), frame_of(up, shoulders)
    share = lambda t: low.to_quaternion().slerp(high.to_quaternion(), t).to_matrix()
    out["pelvis"], out["spine_01"], out["spine_02"], out["spine_03"] = low, share(1 / 3), share(2 / 3), high
    out["neck_01"] = out["head"] = frame_of(p("Head") - p("Neck"), shoulders)
    for side, word in (("l", "Left"), ("r", "Right")):
        out[f"clavicle_{side}"] = high
        for upper, lower, a, b, c, across in (("thigh", "calf", "UpLeg", "Leg", "Foot", hips), ("upperarm", "lowerarm", "Arm", "ForeArm", "Hand", shoulders)):
            one, two = p(word + b) - p(word + a), p(word + c) - p(word + b)
            # the knee and the elbow bend about a hinge. A limb nearly straight does not say where it is, so the body's own width has a small say
            hinge = one.normalized().cross(two.normalized())
            hinge = (hinge if hinge.dot(across) > 0 else -hinge) + across.normalized() * 0.15
            out[f"{upper}_{side}"], out[f"{lower}_{side}"] = frame_of(one, hinge), frame_of(two, hinge)
        out[f"hand_{side}"] = out[f"lowerarm_{side}"]
        out[f"foot_{side}"] = out[f"ball_{side}"] = frame_of(p(word + "ToeBase") - p(word + "Foot"), out[f"calf_{side}"].col[1])
    return out


def from_places(rig, take, first, last):
    """For a take with no rest pose: the same axes are built on the athlete at rest and on the captured joints,
    and each bone's turn is from the one to the other."""
    bone_at = {joint: rig.head[rig.i(bone)] for bone, joint in JOINTS.items()}
    bone_at["Neck"] = rig.head[rig.i("neck_01")]
    rest = frames_of(bone_at.__getitem__)
    seat = rig.head[rig.pelvis] - (rig.head[rig.i("thigh_l")] + rig.head[rig.i("thigh_r")]) / 2
    leg = lambda p: (p("LeftLeg") - p("LeftUpLeg")).length + (p("LeftFoot") - p("LeftLeg")).length
    turns, places = [], []
    for f in range(first, last + 1, take.fps // FPS):
        at = take.pose(f)[1]
        p = lambda name: at[take.index[name]]
        scale = leg(bone_at.__getitem__) / leg(p)
        row = {rig.i(bone): (axes @ rest[bone].transposed()).to_quaternion() for bone, axes in frames_of(p).items()}
        turns.append(row)
        places.append((p("LeftUpLeg") + p("RightUpLeg")) / 2 * scale + row[rig.pelvis] @ seat)
    return Motion(rig, turns, places)


def retarget(rig, take, first, last):
    if getattr(take, "places_only", False):
        return from_places(rig, take, first, last)
    mapping, scale = fit(rig, take)
    hips = [take.index["LeftUpLeg"], take.index["RightUpLeg"]]
    seat = rig.head[rig.pelvis] - (rig.head[rig.i("thigh_l")] + rig.head[rig.i("thigh_r")]) / 2
    turns, places, ball, who = [], [], [], []
    for f in range(first, last + 1, take.fps // FPS):
        q, p = take.pose(f)
        row = {b: q[j] @ a for b, (j, a) in mapping.items()}
        turns.append(row)
        places.append((p[hips[0]] + p[hips[1]]) / 2 * scale + row[rig.pelvis] @ seat)
        if hasattr(take, "ball"):
            ball.append(take.ball(f) * scale)
            on = [side for side, word in (("l", "Left"), ("r", "Right")) if (p[take.index[word + "Hand"]].lerp(p[take.index[word + "Middle1"]], 0.9) - take.ball(f)).length < IN_HAND]
            who.append("both" if len(on) == 2 else on[0] if on else "air")
    m = Motion(rig, turns, places)
    if ball:
        m.ball, m.who = ball, who
    return m


# ---- Feet -------------------------------------------------------------------------------------

# No ankle in the takes that are sound bends more than 52 degrees from rest. A foot the capture
# has flipped over reads 130 to 180.
ANKLE_LIMIT = math.radians(75)


def carried(turns, a, b, swing=False):
    """Turns for keys a to b, carried from the good key before to the good key after. With
    `swing`, they leave and arrive at the pace of the two good keys either side, so a joint that
    was on its way somewhere keeps going."""
    n, before, after = len(turns), a - 1, b + 1
    if before < 0 or after >= n:
        return [turns[after if before < 0 else before].copy() for _ in range(a, b + 1)]
    span = after - before
    if not swing or before < 1 or after > n - 2:
        return [turns[before].slerp(turns[after], (g - before) / span) for g in range(a, b + 1)]

    def off(f):
        q = turns[before].inverted() @ turns[f]
        return (-q if q.w < 0 else q).to_exponential_map()

    end, leave, arrive = off(after), -off(before - 1), off(after + 1) - off(after)
    out = []
    for g in range(a, b + 1):
        t = (g - before) / span
        way = (t**3 - 2 * t * t + t) * span * leave + (3 * t * t - 2 * t**3) * end + (t**3 - t * t) * span * arrive
        out.append(turns[before] @ Quaternion(way))
    return out


def mend_feet(m):
    """Some takes flip a foot right over for a few keys as it swings through. That is the
    capture's solver losing the foot, not the player, and while it lasts the shin is wrong as
    well: the knee's bend wobbles and the ankle rushes, stalls and jumps. Where an ankle reads
    as bent further than an ankle goes, the knee's bend from the thigh, the foot's from the shin
    and the toes' from the foot are carried across the gap from the last good key to the next,
    the knee keeping the pace it had either side. The thigh is sound throughout and is kept.
    Returns which keys were mended, foot by foot."""
    rig, n, out = m.rig, len(m), {}
    size = lambda q: min(q.angle, 2 * math.pi - q.angle)
    for side in "lr":
        thigh, calf, foot, ball = (rig.i(f"{part}_{side}") for part in ("thigh", "calf", "foot", "ball"))
        knee = [m.D[f][thigh].inverted() @ m.D[f][calf] for f in range(n)]
        bend = [m.D[f][calf].inverted() @ m.D[f][foot] for f in range(n)]
        toes = [m.D[f][foot].inverted() @ m.D[f][ball] for f in range(n)]
        bad = [size(q) > ANKLE_LIMIT for q in bend]
        # the key either side of a flip is on its way over
        wide = [bad[f] or (f > 0 and bad[f - 1]) or (f < n - 1 and bad[f + 1]) for f in range(n)]
        runs, f = [], 0
        while f < n:
            if not wide[f]:
                f += 1
                continue
            a = f
            while f < n and wide[f]:
                f += 1
            b = f - 1
            if a == 0 and b == n - 1:
                raise RuntimeError(f"the {side} foot is flipped over for the whole of this stretch of the take")
            parts = (carried(knee, a, b, swing=True), carried(bend, a, b), carried(toes, a, b))
            for g, k, q, t in zip(range(a, b + 1), *parts):
                m.D[g][calf] = m.D[g][thigh] @ k
                m.D[g][foot] = m.D[g][calf] @ q
                m.D[g][ball] = m.D[g][foot] @ t
            runs.append([a, b])
        if runs:
            out[side] = runs
    return out


def ease_ankles(m, up=40.0, down=54.0, under=54.0):
    """A foot bends no further than an ankle does: `up` degrees towards the shin, or `under` with weight on it, and
    `down` with the toes pointed. For the last twelve of those it gives way more and more slowly."""
    for side in "lr":
        calf, foot, ball = (m.rig.i(f"{part}_{side}") for part in ("calf", "foot", "ball"))
        for f in range(len(m)):
            row = m.D[f]
            bend = row[calf].inverted() @ row[foot]
            v = (-bend if bend.w < 0 else bend).to_exponential_map()
            air = min(max((soles(m, f)[side][2] - 0.02) / 0.06, 0.0), 1.0)
            most = math.radians(down if v.x > 0 else under + (up - under) * air)
            last, angle = math.radians(12), v.length
            if angle <= most - last:
                continue
            toes = row[foot].inverted() @ row[ball]
            row[foot] = row[calf] @ Quaternion(v * ((most - last * math.exp(-(angle - most + last) / last)) / angle))
            row[ball] = row[foot] @ toes


def soles(m, f, heads=None):
    """For each foot: the ankle, the ball of the foot, and how far the lower of them is above where it rests."""
    rig, h = m.rig, heads or m.heads(f)
    out = {}
    for side in "lr":
        ankle, ball = rig.i(f"foot_{side}"), rig.i(f"ball_{side}")
        out[side] = (h[ankle], h[ball], min(h[ankle].z - rig.head[ankle].z, h[ball].z - rig.head[ball].z))
    return out


def settle(m, share=0.25):
    """Stands the clip on the floor: the height the feet are usually at becomes zero."""
    lows = sorted(min(s[2] for s in soles(m, f).values()) for f in range(len(m)))
    usual = lows[int((len(lows) - 1) * share)]
    for p in m.P:
        p.z -= usual
    return -usual


def reach(row, root, mid, end, target, upper, lower, a, b):
    """Two bones and a target: turns `upper` and `lower` so the far end meets the target, bending the way it already bends."""
    to = target - root
    d = min(max(to.length, abs(a - b) + 1e-4), (a + b) * 0.9995)
    along = to.normalized()
    pole = (mid - root) - along * (mid - root).dot(along)
    if pole.length < 1e-5:
        pole = (end - mid) - along * (end - mid).dot(along)
    if pole.length < 1e-5:
        pole = along.orthogonal()
    pole.normalize()
    x = (a * a - b * b + d * d) / (2 * d)
    new_mid = root + along * x + pole * math.sqrt(max(a * a - x * x, 0.0))
    new_end = root + along * d
    row[upper] = (mid - root).rotation_difference(new_mid - root) @ row[upper]
    row[lower] = (end - mid).rotation_difference(new_end - new_mid) @ row[lower]


def contacts(excess, speed, n):
    """Stretches of frames where a foot is planted: low and slow, with some give before it counts as lifted."""
    out, down, start = [], False, 0
    for f in range(n):
        if not down and excess[f] < 0.05 and speed[f] < 0.5:
            down, start = True, f
        elif down and (excess[f] > 0.08 or speed[f] > 0.9):
            down = False
            if f - start >= 2:
                out.append((start, f - 1))
    if down and n - start >= 2:
        out.append((start, n - 1))
    return out


def planted(m, belt=None):
    """Where each foot is planted. `belt` is the ground's speed under a clip that runs on the spot."""
    n, belt = len(m), belt or Vector()
    track = [soles(m, f) for f in range(n)]
    stretches = {}
    for side in "lr":
        ball = [t[side][1] for t in track]
        excess = [t[side][2] for t in track]
        speed = [(flat(ball[min(f + 1, n - 1)] - ball[max(f - 1, 0)]) / ((min(f + 1, n - 1) - max(f - 1, 0)) * DT) + belt).length for f in range(n)]
        stretches[side] = contacts(excess, speed, n)
    return stretches, track


def sliding(m, stretches, belt=None):
    """How fast planted feet move over the ground, on average, in metres a second."""
    total, count, belt = 0.0, 0, belt or Vector()
    for side, runs in stretches.items():
        for a, b in runs:
            for f in range(a, b):
                total += (flat(soles(m, f + 1)[side][1] - soles(m, f)[side][1]) / DT + belt).length
                count += 1
    return total / count if count else 0.0


def plant(m, belt=None, ease=3):
    """Pins every planted foot where it lands and keeps both feet out of the floor. Under a clip that
    runs on the spot the ground moves at `belt`, and a planted foot rides back with it."""
    rig, n = m.rig, len(m)
    belt = belt or Vector()
    stretches, track = planted(m, belt)
    targets = {}
    for side in "lr":
        ball = [t[side][1] for t in track]
        excess = [t[side][2] for t in track]
        runs = stretches[side]
        delta = [Vector((0, 0, max(0.0, -excess[f]))) for f in range(n)]  # at the least, never under the floor
        weight = [0.0] * n
        for a, b in runs:
            pin = sum((flat(ball[f]) + belt * (f * DT) for f in range(a, b + 1)), Vector()) / (b - a + 1)
            for f in range(a, b + 1):
                spot = pin - belt * (f * DT)
                delta[f] = Vector((spot.x - ball[f].x, spot.y - ball[f].y, -excess[f]))
                weight[f] = 1.0
        for a, b in runs:  # ease in before the foot lands and out after it lifts
            for step in range(1, ease + 1):
                w = 1.0 - step / (ease + 1)
                for f, edge in ((a - step, a), (b + step, b)):
                    if 0 <= f < n and weight[f] < w:
                        d = delta[edge] * w
                        delta[f] = Vector((d.x, d.y, max(d.z, -excess[f])))
                        weight[f] = w
        targets[side] = [track[f][side][0] + delta[f] for f in range(n)]
    before = sliding(m, stretches, belt)
    # where a pinned foot is out of reach, the hips come down to it rather than the foot sliding in
    limit = (rig.length("thigh_l", "calf_l") + rig.length("calf_l", "foot_l")) * 0.998
    short = []
    for f in range(n):
        h = m.heads(f)
        short.append(max(0.0, max((targets[s][f] - h[rig.i(f"thigh_{s}")]).length - limit for s in "lr")))
    widest = [max(short[max(0, f - 2) : f + 3]) for f in range(n)]
    for f in range(n):
        m.P[f].z -= sum(widest[max(0, f - 2) : f + 3]) / len(widest[max(0, f - 2) : f + 3])
    for f in range(n):
        h = m.heads(f)
        for s in "lr":
            thigh, calf, foot = rig.i(f"thigh_{s}"), rig.i(f"calf_{s}"), rig.i(f"foot_{s}")
            reach(m.D[f], h[thigh], h[calf], h[foot], targets[s][f], thigh, calf, rig.length(f"thigh_{s}", f"calf_{s}"), rig.length(f"calf_{s}", f"foot_{s}"))
    return before, sliding(m, stretches, belt)
