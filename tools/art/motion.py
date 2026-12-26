# Step 3 of the art pipeline: motion. Each captured take (CMU's, the basketball set SkillMimic, a
# backwards run from ACCAD, reactions from Mesh2Motion) is fitted to the athlete's skeleton, stood
# on the floor, its planted feet pinned, its loop closed, and given a ball that the hands really
# touch: the captured one where there was one. moves.py adds the finishes at the basket.
#
#   node tools/art/blender.mjs motion.py [-- --scan] [--strips] [--only name,name]
#        [--take 104_01:60:300,06_01 --ball none] [--tiles 16] [--view side]
#
# --scan prints what each take does over time and writes nothing. --strips renders a row of frames
# for every clip into docs/art/. Without either, it writes the fitted clips to the work folder.
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # Blender does not add a script's folder itself
from body import BALL_RADIUS, DT, FLOOR_BOUNCE, FPS, GRAVITY, Motion, Rig, ease_ankles, flat, mend_feet, plant, planted, reach, read_take, retarget, settle, sliding, soles
from common import RENDERS, WORK, look_at, say, script_args
import moves
import reactions

# The clips. `first` and `last` are frames of the take: CMU's run at 120 a second and begin with a
# reference pose, SkillMimic's at 60, Mesh2Motion's are read at 60 and ACCAD's run at 30. kind: "once"
# plays through and keeps its travel; "loop" is the best loop found in the stretch, on the spot, with its
# speed; "cycle" is the whole stretch closed into a loop; "alive" is one moment held by somebody who
# breathes; "made" is built by moves.py, and "set" by reactions.py. ball: "none", "dribble" (pushes and bounces), "shot" (held,
# then released), "moves" (whatever the hands show), or "real" (the one that was captured).
CLIPS = {
    "jump_shot": dict(take="005_014pickle_shot_001", first=6, last=100, kind="once", ball="real", face="flight", shooter="r"),
    "pull_up": dict(take="V2_009_006pickle_dribble2shot", first=80, last=178, kind="once", ball="real", face="flight", shooter="r"),
    "free_throw": dict(take="124_03", first=409, last=661, kind="once", ball="shot", face="release", shooter="r"),
    "layup": dict(kind="made"),
    "dunk": dict(kind="made"),
    "slam": dict(kind="made"),
    "rebound": dict(take="002_025pickle_rebound_1", first=10, last=100, kind="once", ball="real", face="end", jump=True),
    "catch": dict(take="003_008pickle_catch_015", first=8, last=100, kind="once", ball="real", face="end"),
    "pass": dict(take="004_016pickle_pass_001", first=0, last=50, kind="once", ball="real", face="flight", shooter="r"),
    # One bounce of a dribble, from the ball on the floor to the ball on the floor again. The game has a bounce
    # of its own and plays these to it. On the move it takes the arms and trunk from the running one, and the
    # legs from whatever they are doing.
    "dribble_run": dict(take="013_018pickle_run2_3", first=8, last=62, kind="cycle", ball="real"),
    "dribble_stand": dict(take="041_018pickle_pick2back_7", first=92, last=134, kind="cycle", ball="real"),
    # From the right hand to the left, in front and between the legs, from just before the push.
    "cross": dict(take="041_018pickle_pick2back_7", first=116, last=164, kind="once", ball="real", face="start"),
    "legs": dict(take="044_006pickle_lleg_2", first=24, last=66, kind="once", ball="real", face="start"),
    # All the way round with the ball, from the right hand to the left. The game does the turning: the turn is
    # taken out, and how far round the body had got at each key goes with the clip.
    "spin": dict(take="042_018pickle_rturnover_30", first=42, last=102, kind="once", ball="real", face="start", unwind=True),
    "slide": dict(take="102_27", first=1, last=171, kind="loop", ball="none", loop=(0.35, 0.9, 0.15, 1.3)),
    "run": dict(take="102_10", first=1, last=97, kind="loop", ball="none", loop=(0.45, 0.76, 0.0, 0.8)),
    "backpedal": dict(take="Male2_C7_RunBackwards", first=0, last=75, kind="loop", ball="none", loop=(0.45, 0.8, 0.2, 2.3)),
    # Waiting. `stand` is the moment after a free throw, arms down. `ready` is the crouch before a fake, the ball
    # in both hands at the hip. `guard` is a defender set and low, on the balls of the feet.
    "stand": dict(take="124_04", first=630, last=690, kind="alive", ball="none", face="start", at=0.36, seconds=4.0, sway=(0.012, 0.004), breath=1.3, beats=1),
    "ready": dict(take="102_20", first=1, last=177, kind="alive", ball="moves", face="start", at=0.3, seconds=3.0, sway=(0.022, 0.012), breath=1.0, beats=2),
    "guard": dict(take="102_24", first=216, last=280, kind="alive", ball="none", face="start", at=0.1, seconds=2.0, sway=(0.028, 0.022), breath=1.0, beats=3),
    # What players do when the ball is dead.
    "clap": dict(take="clapping", first=0, last=10**6, kind="cycle", ball="none"),
    "fist": dict(take="cheer-one-arms", first=0, last=10**6, kind="cycle", ball="none"),
    "arms_up": dict(take="cheer-two-arms", first=0, last=10**6, kind="cycle", ball="none"),
    "hips": dict(take="idle-listening", first=0, last=10**6, kind="cycle", ball="none"),
    "victory": dict(take="victory", first=0, last=10**6, kind="once", ball="none", face="start", jump=True),
    # Getting about without the ball, slower than the run: a walk, and a jog. The jog is the first
    # second of a take that ends in a stop. That take flips each foot over for a few keys as it
    # swings through, which mend_feet puts right. Its right foot starts the take flipped, with no
    # good key before, so the loop is looked for from a fifth of a second in. (The other jog
    # take, 104_01, has its feet flipped for over a second at a time: too long to mend.)
    "walk": dict(take="06_01", first=1, last=494, kind="loop", ball="none", loop=(0.9, 1.35, 0.2, 3.9)),
    "jog": dict(take="104_09", first=1, last=200, kind="loop", ball="none", loop=(0.6, 0.95, 0.2, 1.25)),
    **{name: dict(kind="set") for name in reactions.MADE},
}


# ---- Loops ------------------------------------------------------------------------------------


def unlike(m, i, j):
    total = sum(1.0 - m.D[i][b].dot(m.D[j][b]) ** 2 for b in m.rig.mapped)
    return total + 4.0 * (m.P[i].z - m.P[j].z) ** 2


def find_loop(m, shortest, longest, first, last, dribble=False):
    """The pair of frames that match best, in pose and in where the pose is heading. A dribble loops
    from one push of the ball to a later push by the same hand, so it holds a whole number of bounces."""
    best, ahead = (first, first + shortest, 1e9), 2
    pushes = hand_events(m)[2] if dribble else []
    marks = {f + j: s for f, s, _ in pushes for j in (-1, 0, 1)}
    for a in range(first, last - shortest + 1):
        if dribble and a not in marks:
            continue
        for b in range(a + shortest, min(last, a + longest) + 1):
            if b + ahead >= len(m):
                break
            if dribble and marks.get(b) != marks[a]:
                continue
            error = unlike(m, a, b) + unlike(m, a + ahead, b + ahead)
            if error < best[2]:
                best = (a, b, error)
    return best


def close_loop(m, blend=None):
    """Makes the last frame the first again, spreading the difference over the last `blend` frames."""
    last = len(m) - 1
    start = max(0, last - (blend or last))
    for b in m.rig.mapped:
        fix = m.D[last][b].inverted() @ m.D[0][b]
        for f in range(start + 1, last + 1):
            m.D[f][b] = m.D[f][b] @ Quaternion().slerp(fix, (f - start) / (last - start))
    gap = m.P[0].z - m.P[last].z
    for f in range(start + 1, last + 1):
        m.P[f].z += gap * (f - start) / (last - start)


def alive(m, at, seconds, sway, breath, beats, rate=10):
    """One moment of a clip, held by somebody alive: the weight goes from foot to foot and down and up, the chest
    fills, the arms and head follow a little behind, and the feet stay where they are. A slow thing, so a
    few keys a second are enough."""
    rig, f0, n = m.rig, round(at / DT), round(seconds * rate) + 1
    still, place, h = m.D[f0], m.P[f0], m.heads(f0)
    name = lambda part: [rig.i(f"{part}_{s}") for s in "lr"]
    arms, legs = [b for part in ("upperarm", "lowerarm", "hand") for b in name(part)], "lr"
    rows, places = [], []
    for k in range(n):
        turn = 2 * math.pi * k / (n - 1)
        over, fill = math.sin(turn), 0.5 - 0.5 * math.cos(beats * turn)
        late = 0.5 - 0.5 * math.cos(beats * turn - 0.9)
        chest = moves.lean(-breath * fill) @ moves.tip(-14 * sway[0] / 0.02 * 0.1 * over)
        row = dict(still)
        row[rig.i("spine_02")] = Quaternion().slerp(chest, 0.5) @ still[rig.i("spine_02")]
        for b in [rig.i("spine_03"), *name("clavicle")]:
            row[b] = chest @ still[b]
        for b in arms:
            row[b] = moves.lean(1.6 * breath * (late - 0.5)) @ chest @ still[b]
        for b in (rig.i("neck_01"), rig.i("head")):
            row[b] = moves.lean(0.5 * breath * late) @ moves.twist(1.5 * math.sin(turn + 1.1)) @ still[b]
        rows.append(row)
        places.append(place + Vector((sway[0] * over, 0.35 * sway[0] * math.sin(turn + 0.7), -sway[1] * fill)))
    out = Motion(rig, rows, places)
    for f in range(n):
        now = out.heads(f)
        for s in legs:
            thigh, calf, foot = (rig.i(f"{part}_{s}") for part in ("thigh", "calf", "foot"))
            reach(out.D[f], now[thigh], now[calf], now[foot], h[foot], thigh, calf, rig.length(f"thigh_{s}", f"calf_{s}"), rig.length(f"calf_{s}", f"foot_{s}"))
    if m.ball and m.ball[f0]:
        grip, who = grips(out), m.who[f0]
        out.ball = [(grip["l"][f] + grip["r"][f]) / 2 if who == "both" else grip[who][f] for f in range(n)]
        out.who = [who] * n
    out.info = {"take": m.info["take"], "kind": "loop", "fps": rate, "frames": n, "duration": round((n - 1) / rate, 4), "lift": m.info["lift"], "slide": [0.0, 0.0],
                "velocity": [0.0, 0.0], "speed": 0.0, "feet": {s: [[0.0, round((n - 1) / rate, 4)]] for s in "lr"}}
    if out.ball:
        out.info["ball"] = {"held": [[0.0, out.info["duration"], out.who[0]]], "bounces": []}
    return out


def remove_travel(m):
    """Takes the steady travel out so the clip runs on the spot. Returns that travel as a velocity."""
    last = len(m) - 1
    travel = flat(m.P[last] - m.P[0])
    for f in range(len(m)):
        m.P[f] -= travel * (f / last)
        if m.ball:
            m.ball[f] = m.ball[f] - travel * (f / last)
    return travel / (last * DT)


# ---- The ball ---------------------------------------------------------------------------------


def grips(m):
    """Where a ball would sit in each hand, frame by frame."""
    out = {"l": [], "r": []}
    for f in range(len(m)):
        h = m.heads(f)
        for s in "lr":
            hand = m.rig.i(f"hand_{s}")
            out[s].append(h[hand] + m.D[f][hand] @ m.rig.grip[s])
    return out


def bounce(p0, p1, time):
    """A ball pushed down from p0 that comes off the floor to p1 after `time` seconds, bouncing as
    the game's floor bounces. Returns a function of time, and the moment and speeds of the bounce."""
    drop, rise = p0.z - BALL_RADIUS, p1.z - BALL_RADIUS

    def at(t1):
        down = (drop - 0.5 * GRAVITY * t1 * t1) / t1
        t2 = time - t1
        up = (rise + 0.5 * GRAVITY * t2 * t2) / t2
        return down, up, up / max(down + GRAVITY * t1, 1e-6)

    lo, hi = 0.02, min(time - 0.02, math.sqrt(max(2 * drop / GRAVITY, 1e-6)))
    if hi <= lo or drop <= 0.02:
        return None
    for _ in range(40):
        mid = (lo + hi) / 2
        if at(mid)[2] < FLOOR_BOUNCE:
            lo = mid
        else:
            hi = mid
    t1 = (lo + hi) / 2
    down, up, _ = at(t1)

    def where(t):
        ground = p0.lerp(p1, t / time)
        z = p0.z - down * t - 0.5 * GRAVITY * t * t if t <= t1 else BALL_RADIUS + up * (t - t1) - 0.5 * GRAVITY * (t - t1) ** 2
        return Vector((ground.x, ground.y, max(z, BALL_RADIUS)))

    return where, t1, down, up


def free_flight(p0, v0, t):
    """A ball let go at p0 with velocity v0, bouncing off the floor as it meets it."""
    p, v, left = p0.copy(), v0.copy(), t
    for _ in range(6):
        # time until the floor
        a, b, c = -0.5 * GRAVITY, v.z, p.z - BALL_RADIUS
        root = b * b - 4 * a * c
        hit = (-b - math.sqrt(root)) / (2 * a) if root >= 0 else 1e9
        if hit <= 1e-6 or hit > left:
            return p + v * left + Vector((0, 0, -0.5 * GRAVITY * left * left))
        p = p + v * hit + Vector((0, 0, -0.5 * GRAVITY * hit * hit))
        p.z = BALL_RADIUS
        v = Vector((v.x, v.y, -(v.z - GRAVITY * hit) * FLOOR_BOUNCE))
        left -= hit
    return p


def runs_of(flags, shortest):
    out, start = [], None
    for f, on in enumerate(list(flags) + [False]):
        if on and start is None:
            start = f
        elif not on and start is not None:
            if f - start >= shortest:
                out.append((start, f - 1))
            start = None
    return out


def elbow(m, f, side):
    """Degrees the elbow is open: 180 is a straight arm."""
    h, rig = m.heads(f), m.rig
    at = h[rig.i(f"lowerarm_{side}")]
    return math.degrees((h[rig.i(f"upperarm_{side}")] - at).angle(h[rig.i(f"hand_{side}")] - at))


def hand_events(m):
    """What the hands say about the ball: stretches where both are on it, and the low point of every dribble push."""
    n, grip = len(m), grips(m)
    holds = runs_of([(grip["l"][f] - grip["r"][f]).length < 0.36 for f in range(n)], 8)
    held = [False] * n
    for a, b in holds:
        for f in range(a, b + 1):
            held[f] = True
    found = []
    for s in "lr":
        z = [g.z for g in grip[s]]
        rel = [z[f] - m.P[f].z for f in range(n)]  # against the hips, so a bob of the whole body is not a push
        for f in range(2, n - 2):
            if held[f] or z[f] > 1.05 or rel[f] > min(rel[max(0, f - 6) : f + 7]) + 1e-9:
                continue
            # pushed down quickly, and the hand comes back up for the ball afterwards
            if max(rel[max(0, f - 10) : f + 1]) - rel[f] >= 0.16 and max(rel[f : f + 21]) - rel[f] >= 0.16:
                # the ball leaves the hand where the hand is moving down fastest, just before its lowest point
                fall = lambda g: z[max(g - 1, 0)] - z[g + 1]
                at = max(range(max(1, f - 6), f + 1), key=fall)
                found.append((at, s, fall(at) / (2 * DT)))
    pushes = []
    for push in sorted(found):
        if not pushes or push[0] - pushes[-1][0] >= 6:
            pushes.append(push)
    return grip, holds, pushes


def find_release(m, side):
    """A shot leaves the hand just before the hand's highest point, as the arm comes straight."""
    grip = grips(m)[side]
    top = max(range(len(m)), key=lambda f: grip[f].z)
    window = range(max(1, top - 12), top + 1)
    straightest = max(elbow(m, f, side) for f in window)
    return next(f for f in window if elbow(m, f, side) >= straightest - 10)


def looking(m, f):
    """The level direction the head faces."""
    return flat(m.D[f][m.rig.i("head")] @ Vector((0, -1, 0))).normalized()


def add_ball(m, release=None, launch=(7.2, 52.0)):
    """Works out where the ball is from what the hands do, then draws the hands onto it.
    For a shot, `release` is the frame it leaves and the hand it leaves from."""
    rig, n = m.rig, len(m)
    grip, holds, pushes = hand_events(m)
    if release:  # nothing the hands do after the ball has gone says anything about the ball
        holds = [(a, min(b, release[0] - 1)) for a, b in holds if a < release[0]]
        pushes = [push for push in pushes if push[0] < release[0] - 3]
    events = sorted([("hold", a, b) for a, b in holds] + [("push", f, s, v) for f, s, v in pushes], key=lambda e: e[1])
    lead = release[1] if release else next((e[2] for e in events if e[0] == "push"), "r")
    ball, who, bounces = [None] * n, [None] * n, []
    at = lambda side, f: (grip["l"][f] + grip["r"][f]) / 2 if side == "both" else grip[side][f].copy()

    def carry(a, b, side):
        for f in range(max(a, 0), min(b, n - 1) + 1):
            ball[f], who[f] = at(side, f), side

    def meet(f0, limit, side, speed):
        """The frame at which the ball comes back to the hand: the one that lets it leave at the speed
        the hand pushed it and arrive moving as the waiting hand moves."""
        best = (1e9, min(f0 + 4, limit - 1))
        top = max(range(f0 + 4, max(limit - 1, f0 + 5)), key=lambda f: grip[side][min(f, n - 1)].z)  # it is met on the way up, never after
        for f1 in range(f0 + 4, min(top, limit - 2) + 1):
            path = bounce(ball[f0], grip[side][f1], (f1 - f0) * DT)
            if not sane(path):
                continue
            arrive = path[3] - GRAVITY * ((f1 - f0) * DT - path[1])
            hand = (grip[side][min(f1 + 1, n - 1)].z - grip[side][f1 - 1].z) / (2 * DT)
            cost = abs(path[2] - speed) + abs(arrive - hand) + (4.0 if arrive < -0.5 else 0.0)
            if cost < best[0]:
                best = (cost, f1)
        return best[1]

    sane = lambda path: path is not None and path[2] <= 6.5 and path[3] <= 6.5  # no faster than a hard dribble

    def fly(f0, f1, side0, side1):
        """Sends the ball from one hand to the next off the floor. False where no believable bounce fits."""
        p0, p1, time = ball[f0], ball[f1], (f1 - f0) * DT
        path = bounce(p0, p1, time) if time >= 0.2 else None
        if time >= 0.2 and not sane(path):
            return False
        for f in range(f0 + 1, f1):
            ball[f], who[f] = (path[0]((f - f0) * DT) if path else p0.lerp(p1, (f - f0) / (f1 - f0))), "air"
        if path:
            bounces.append({"release": f0, "floor": f0 + path[1] / DT, "catch": f1, "down": path[2], "up": path[3], "hand": side0, "to_hand": side1})
        return True

    def keep(f0, f1, side0, side1):
        """No bounce fits what the hands did, so the ball stays in the hand, and changes hands at the last moment if it must."""
        if side0 == side1:
            return carry(f0 + 1, f1 - 1, side0)
        carry(f0 + 1, f1 - 4, side0)
        for f in range(max(f0 + 1, f1 - 3), f1):
            ball[f], who[f] = at(side0, f).lerp(at(side1, f), (f - f1 + 4) / 4), "air"

    if events and events[0][0] == "push":
        carry(0, events[0][1], events[0][2])
    elif events:
        carry(0, events[0][1] - 1, lead)
    elif release:
        carry(0, release[0], release[1])
    for k, event in enumerate(events):
        after = events[k + 1] if k + 1 < len(events) else None
        if event[0] == "hold":
            carry(event[1], event[2], "both")
            if after is None:
                carry(event[2] + 1, release[0] if release else n - 1, lead)
            elif after[0] == "push":
                carry(event[2] + 1, after[1], after[2])
            else:
                carry(event[2] + 1, after[1] - 1, lead)
            continue
        f0, s0 = event[1], event[2]
        if after and after[0] == "hold":
            carry(after[1], after[1], "both")
            fly(f0, after[1], s0, "both") or keep(f0, after[1], s0, "both")
            continue
        limit, s1 = (after[1], after[2]) if after else (release[0], release[1]) if release else (min(n - 1, f0 + 24), s0)
        if limit - f0 < 6:  # the clip ends on this push: the ball just carries on down
            v = (grip[s0][f0] - grip[s0][f0 - 1]) / DT
            for f in range(f0 + 1, n):
                ball[f], who[f] = free_flight(grip[s0][f0], v, (f - f0) * DT), "air"
            continue
        f1 = meet(f0, limit, s1, event[3])
        carry(f1, limit if after or release else n - 1, s1)
        fly(f0, f1, s0, s1) or keep(f0, f1, s0, s1)
    # where the ball passes between both hands and one, it slides across rather than jumping
    for f in range(1, n):
        a, b = who[f - 1], who[f]
        if a == b or "air" in (a, b) or None in (a, b):
            continue
        for j in range(-3, 3):
            g = f + j
            if 0 <= g < n and who[g] == (a if j < 0 else b):
                ball[g] = at(a, g).lerp(at(b, g), (j + 3.5) / 6)
    if release:
        f0, side = release
        speed, angle = launch
        # the capture had no ball and no basket, so the hand is slower than a real shot: here the ball leaves at
        # a real shot's speed, the way the shooter is looking. In a match the game launches its own ball.
        v = looking(m, f0) * (speed * math.cos(math.radians(angle))) + Vector((0, 0, speed * math.sin(math.radians(angle))))
        for f in range(f0 + 1, n):
            ball[f], who[f] = free_flight(ball[f0], v, (f - f0) * DT), "air"
    # hands onto the ball: a hand that carries it sits on it, and the other eases on and off around a two-hand hold
    pull = {s: [1.0 if who[f] in (s, "both") else 0.0 for f in range(n)] for s in "lr"}
    for s in "lr":
        for f in range(n):
            if who[f] == "both":
                for step in (1, 2, 3):
                    for g in (f - step, f + step):
                        if 0 <= g < n and who[g] in ("l", "r"):
                            pull[s][g] = max(pull[s][g], 1.0 - step / 4)
    for f in range(n):
        if ball[f] is None:
            continue
        h = None
        for s in "lr":
            if pull[s][f] <= 0:
                continue
            h = h or m.heads(f)
            upper, lower, hand = rig.i(f"upperarm_{s}"), rig.i(f"lowerarm_{s}"), rig.i(f"hand_{s}")
            target = h[hand] + (ball[f] - grip[s][f]) * pull[s][f]
            reach(m.D[f], h[upper], h[lower], h[hand], target, upper, lower, rig.length(f"upperarm_{s}", f"lowerarm_{s}"), rig.length(f"lowerarm_{s}", f"hand_{s}"))
    m.ball, m.who, m.bounces, m.release = ball, who, bounces, release


def hold_ball(m):
    """For a take whose ball was captured too: brings that ball into the athlete's own hands wherever it was in a
    hand, bends its flights to leave the one and reach the other, and draws the hands onto it."""
    rig, n, grip = m.rig, len(m), grips(m)
    # a touch of a frame or two in the air, or a gap as short, is the measuring and not the play
    for value, other in (("air", None), (None, "air")):
        for a, b in runs_of([(w == "air") == (value == "air") for w in m.who], 1):
            if b - a < 2 and a > 0 and b < n - 1:
                for f in range(a, b + 1):
                    m.who[f] = other or m.who[a - 1]
    at = lambda f: (grip["l"][f] + grip["r"][f]) / 2 if m.who[f] == "both" else grip[m.who[f]][f].copy()
    seen, m.ball = m.ball, [None] * n
    for f in range(n):
        if m.who[f] != "air":
            m.ball[f] = at(f)
    for f in range(1, n):  # from one hand to both, or back, it slides across
        a, b = m.who[f - 1], m.who[f]
        if a != b and "air" not in (a, b):
            for g in range(max(0, f - 3), min(n, f + 3)):
                if m.who[g] == (a if g < f else b):
                    p, q = ((grip["l"][g] + grip["r"][g]) / 2 if w == "both" else grip[w][g] for w in (a, b))
                    m.ball[g] = p.lerp(q, (g - f + 3.5) / 6)
    m.bounces = []
    for a, b in runs_of([w == "air" for w in m.who], 1):
        off0 = m.ball[a - 1] - seen[a - 1] if a > 0 else None
        off1 = m.ball[b + 1] - seen[b + 1] if b < n - 1 else None
        off0, off1 = off0 if off0 is not None else off1, off1 if off1 is not None else off0
        for f in range(a, b + 1):
            t = (f - a + 1) / (b - a + 2)
            low = max(0.0, 1.0 - (seen[f].z - BALL_RADIUS) / 0.5)  # near the floor it is the floor that says how high it is
            off = (off0 or Vector()).lerp(off1 or Vector(), t)
            m.ball[f] = seen[f] + Vector((off.x, off.y, off.z * (1.0 - low)))
            m.ball[f].z = max(m.ball[f].z, BALL_RADIUS)
        floor = min(range(a, b + 1), key=lambda f: seen[f].z)
        if a > 0 and b < n - 1 and seen[floor].z < 0.3:
            speed = lambda f, g: abs(m.ball[g].z - m.ball[f].z) / (abs(g - f) * DT)
            m.bounces.append({"release": a - 1, "floor": floor, "catch": b + 1, "down": speed(a - 1, a), "up": speed(floor, floor + 1), "hand": m.who[a - 1], "to_hand": m.who[b + 1]})
    pull = {s: [1.0 if m.who[f] in (s, "both") else 0.0 for f in range(n)] for s in "lr"}
    for s in "lr":
        firm = list(pull[s])
        for f in range(n):
            for step in (1, 2, 3):
                for g in (f - step, f + step):
                    if 0 <= g < n and firm[g] == 1.0 and m.who[f] != "air":
                        pull[s][f] = max(pull[s][f], 1.0 - step / 4)
    for f in range(n):
        h = None
        for s in "lr":
            if pull[s][f] <= 0:
                continue
            h = h or m.heads(f)
            upper, lower, hand = rig.i(f"upperarm_{s}"), rig.i(f"lowerarm_{s}"), rig.i(f"hand_{s}")
            target = h[hand] + (m.ball[f] - grip[s][f]) * pull[s][f]
            reach(m.D[f], h[upper], h[lower], h[hand], target, upper, lower, rig.length(f"upperarm_{s}", f"lowerarm_{s}"), rig.length(f"lowerarm_{s}", f"hand_{s}"))


def last_hold(m):
    """The frame at which a captured ball leaves the hands for the last time."""
    f = len(m) - 1
    while f > 0 and m.who[f] == "air":
        f -= 1
    if f in (0, len(m) - 1):
        raise RuntimeError("the ball never leaves the hands for good")
    return f


def ball_info(m, loop=False):
    """What the game needs to know about the ball in a clip: who has it when, and every bounce."""
    if not m.ball:
        return None
    n, period = len(m), (len(m) - 1) * DT
    wrap = (lambda t: round(t % period, 3)) if loop else (lambda t: round(t, 3))
    info = {"held": [], "bounces": []}
    for side in ("l", "r", "both"):
        for a, b in runs_of([w == side for w in m.who], 1):
            info["held"].append([round(a * DT, 3), round(b * DT, 3), side])
    info["held"].sort()
    for b in m.bounces:
        if (0 <= b["floor"] < n - 1) if loop else True:
            info["bounces"].append({
                "release": wrap(b["release"] * DT), "floor": wrap(b["floor"] * DT), "catch": wrap(b["catch"] * DT),
                "down": round(b["down"], 3), "up": round(b["up"], 3), "hand": b["hand"], "to_hand": b["to_hand"],
            })
    if m.release:
        f, side = m.release
        info["release"] = {"time": round(f * DT, 3), "hand": side, "from": [round(c, 3) for c in m.ball[f]]}
    return info


# ---- Events -----------------------------------------------------------------------------------


def unwind(m):
    """Takes the body's own turn and travel out of a spin, so that it faces ahead on one spot all the way. Notes how far round
    it had got at each key, from 0 to 1, so that the game can turn it in its own time with the feet still where they belong."""
    yaw, last = [], 0.0
    for f in range(len(m)):
        last += (m.facing(f) - last + math.pi) % (2 * math.pi) - math.pi
        yaw.append(last)
    for f, angle in enumerate(yaw):
        q, at = Quaternion((0, 0, 1), angle), flat(m.P[f])
        m.D[f] = {b: q @ d for b, d in m.D[f].items()}
        m.P[f] = q @ (m.P[f] - at)
        if m.ball and m.ball[f]:
            m.ball[f] = q @ (m.ball[f] - at)
    done, most = [], 0.0
    for angle in yaw:
        most = max(most, (angle - yaw[0]) / (yaw[-1] - yaw[0]))
        done.append(round(min(1.0, most), 3))
    m.info["turn"] = done
    m.info["turned"] = round(math.degrees(yaw[-1] - yaw[0]))


def jump_events(m):
    """Dip, take-off, top and landing, where the clip has a jump in it."""
    n = len(m)
    up = [all(s[2] > 0.035 for s in soles(m, f).values()) for f in range(n)]
    air = max(runs_of(up, 3), key=lambda r: r[1] - r[0], default=None)
    if not air:
        return {}
    takeoff, land = air[0], air[1] + 1
    apex = max(range(takeoff, land), key=lambda f: m.P[f].z)
    lowest = min(range(max(0, takeoff - 23), takeoff + 1), key=lambda f: m.P[f].z)
    dip = lowest
    while dip > 2 and m.P[dip - 2].z > m.P[dip].z + 0.002:
        dip -= 1
    return {k: round(v * DT, 3) for k, v in (("dip", dip), ("lowest", lowest), ("takeoff", takeoff), ("apex", apex), ("land", land))}


# ---- Building ---------------------------------------------------------------------------------


def build(rig, name, spec, takes):
    if spec["kind"] == "made":
        m = moves.make(rig, name, lambda part, source: build(rig, part, source, takes))
        stretches, _ = planted(m)
        m.info["feet"] = {s: [[round(a * DT, 3), round(b * DT, 3)] for a, b in runs] for s, runs in stretches.items()}
        return m
    if spec["kind"] == "set":
        return reactions.react(rig, name, build(rig, "stand", CLIPS["stand"], takes))
    if spec["kind"] == "alive":
        m = build(rig, name, {**spec, "kind": "once"}, takes)
        return alive(m, *(spec[k] for k in ("at", "seconds", "sway", "breath", "beats")))
    take = takes.get(spec["take"]) or takes.setdefault(spec["take"], read_take(spec["take"]))
    m = retarget(rig, take, spec["first"], min(spec["last"], len(take) - 1))
    mended = mend_feet(m)
    if mended:
        say(f"{name}: mended a flipped foot at keys {mended}")
    lift = settle(m)
    velocity, loop = None, spec["kind"] in ("loop", "cycle")
    if loop:
        if spec["kind"] == "loop":
            shortest, longest, first, last = (round(v * FPS) for v in spec["loop"])
            a, b, error = find_loop(m, shortest, longest, first, min(last, len(m) - 3), dribble=spec["ball"] == "dribble")
            m = m.cut(a, b)
            close_loop(m, blend=max(4, (len(m) - 1) // 3))
        else:
            a, b, error = 0, len(m) - 1, unlike(m, 0, len(m) - 1)
            close_loop(m)
        ahead = sum((flat(m.D[f][rig.pelvis] @ Vector((0, -1, 0))) for f in range(len(m))), Vector())
        m.turn(-math.pi / 2 - math.atan2(ahead.y, ahead.x))
        velocity = remove_travel(m)
        m.move(-flat(m.P[0]))
        if m.ball:
            gap = m.ball[0] - m.ball[-1]
            for f in range(len(m)):
                m.ball[f] = m.ball[f] + gap * (f / (len(m) - 1))
        # the feet are pinned and the ball worked out on three laps end to end, and the middle lap kept,
        # so the join of the loop is as good as its middle
        lap = len(m) - 1
        laps = Motion(rig, [dict(m.D[f % lap]) for f in range(3 * lap + 1)], [m.P[f % lap].copy() for f in range(3 * lap + 1)])
        before, _ = plant(laps, velocity)
        ease_ankles(laps)
        if spec["ball"] == "real":
            laps.ball, laps.who = [m.ball[f % lap].copy() for f in range(3 * lap + 1)], [m.who[f % lap] for f in range(3 * lap + 1)]
            hold_ball(laps)
        elif spec["ball"] != "none":
            add_ball(laps)
        m = laps.cut(lap, 2 * lap)
        m.D[-1], m.P[-1] = dict(m.D[0]), m.P[0].copy()
        if m.ball:
            m.ball[-1], m.who[-1] = (m.ball[0].copy() if m.ball[0] else None), m.who[0]
        m.info["loop_from"] = [a * take.fps // FPS + spec["first"], b * take.fps // FPS + spec["first"], round(error, 4)]
    else:
        before, _ = plant(m)
        ease_ankles(m)
        release = None
        if spec["ball"] == "shot":
            release = (find_release(m, spec["shooter"]), spec["shooter"])
        thrown = last_hold(m) if spec["ball"] == "real" and spec.get("shooter") else None
        # A shot is lined up by where the shooter is looking as the ball leaves, or by where a captured ball
        # really goes. A move is lined up by the way it travels, by its last pose, or by how it starts.
        at, face = 0, spec.get("face", "start")
        if face == "release":
            at = release[0]
            ahead = looking(m, at)
        elif face == "flight":
            at = thrown
            ahead = flat(m.ball[at + 4] - m.ball[at + 1])
        elif face == "travel":
            ahead = flat(m.P[thrown if thrown is not None else -1] - m.P[0])
        else:
            ahead = flat(m.D[-1 if face == "end" else 0][rig.pelvis] @ Vector((0, -1, 0)))
        m.turn(-math.pi / 2 - math.atan2(ahead.y, ahead.x))
        m.move(-flat(m.P[at]))
        if spec["ball"] == "real":
            hold_ball(m)
            if thrown is not None:
                thrown = last_hold(m)
                m.release = (thrown, spec["shooter"])
        elif spec["ball"] == "none":
            m.ball = m.who = None
        else:
            add_ball(m, release, spec.get("launch", (7.2, 52.0)))
        if spec.get("jump") or thrown is not None:
            m.info["jump"] = jump_events(m)
        if release:
            hips = m.D[release[0]][rig.pelvis] @ Vector((0, -1, 0))
            m.info["hips_off_line"] = round(math.degrees(math.atan2(hips.x, -hips.y)), 1)
            m.info["jump"] = jump_events(m)
        m.info["travel"] = [round(c, 3) for c in flat(m.P[-1] - m.P[0])[:2]]
    ball = ball_info(m, loop)
    if ball:
        m.info["ball"] = ball
    m.info.update({"take": spec["take"], "kind": "loop" if loop else "once", "fps": FPS, "frames": len(m), "duration": round((len(m) - 1) * DT, 4)})
    if velocity is not None:
        m.info["velocity"] = [round(velocity.x, 3), round(velocity.y, 3)]
        m.info["speed"] = round(velocity.length, 3)
    # measured on the finished clip: where the feet are down, and how much they still slide there
    stretches, _ = planted(m, velocity)
    m.info["feet"] = {s: [[round(a * DT, 3), round(b * DT, 3)] for a, b in runs] for s, runs in stretches.items()}
    m.info["slide"] = [round(before, 3), round(sliding(m, stretches, velocity), 3)]
    m.info["lift"] = round(lift, 3)
    if mended:
        m.info["mended"] = mended
    if spec.get("unwind"):
        unwind(m)
    return m


def to_tracks(m):
    """The clip as the skeleton stores it: each bone's turn from its own rest, in its own axes."""
    rig, n = m.rig, len(m)
    turns = np.zeros((n, len(rig.mapped), 4), dtype=np.float32)
    pelvis = np.zeros((n, 3), dtype=np.float32)
    ball = np.full((n, 3), np.nan, dtype=np.float32)
    into = rig.rest[rig.pelvis].inverted()
    last = [None] * len(rig.mapped)
    for f in range(n):
        row = m.D[f]
        for k, b in enumerate(rig.mapped):
            above = rig.driver[rig.parent[b]] if rig.parent[b] >= 0 else None
            world = row[b] if above is None else row[above].inverted() @ row[b]
            q = rig.rest_q[b].inverted() @ world @ rig.rest_q[b]
            q.normalize()
            if last[k] is not None and last[k].dot(q) < 0:
                q.negate()
            last[k] = q
            turns[f, k] = (q.w, q.x, q.y, q.z)
        pelvis[f] = into @ m.P[f]
        if m.ball and m.ball[f] is not None:
            ball[f] = m.ball[f]
    return turns, pelvis, ball


def add_ball_bone(armature):
    """The ball rides on a bone of its own, so one clip carries the body and the ball together."""
    if "ball" in armature.data.bones:
        return
    bpy.ops.object.select_all(action="DESELECT")
    armature.hide_viewport = False
    armature.select_set(True)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.mode_set(mode="EDIT")
    bone = armature.data.edit_bones.new("ball")
    bone.head, bone.tail = (0, 0, 0), (0, 0.1, 0)
    bone.roll = 0.0
    bone.parent = armature.data.edit_bones["Root"]
    bone.use_deform = False
    bpy.ops.object.mode_set(mode="OBJECT")


def pose(armature, rig, tracks, f, curls):
    turns, pelvis, ball = tracks
    for k, b in enumerate(rig.mapped):
        bone = armature.pose.bones[rig.names[b]]
        bone.rotation_mode = "QUATERNION"
        bone.rotation_quaternion = Quaternion(turns[f, k])
    armature.pose.bones["pelvis"].location = Vector(pelvis[f])
    for name, q in curls.items():
        armature.pose.bones[name].rotation_mode = "QUATERNION"
        armature.pose.bones[name].rotation_quaternion = q


def scan(m, name):
    grip = grips(m)
    say(f"--- {name}: {len(m)} frames, {m.info['duration']} s, slide {m.info['slide']}, lift {m.info['lift']}")
    say("   info", json.dumps({k: v for k, v in m.info.items() if k not in ("feet", "ball")}))
    ball = m.info.get("ball")
    if ball:
        say("   held", " ".join(f"{a:.2f}-{b:.2f}{s[0]}" for a, b, s in ball["held"]))
        say("   bounces", " ".join(f"{b['release']:.2f}{b['hand']}>{b['floor']:.2f}>{b['catch']:.2f}{b['to_hand'][0]}({b['down']:.1f}/{b['up']:.1f})" for b in ball["bounces"]))
        say("   release", json.dumps(ball.get("release")))
    for f in range(0, len(m), 6 if len(m) < 100 else 12):
        s = soles(m, f)
        hold = (m.who[f] or "-") if m.who else "-"
        say(
            f"   {f * DT:5.2f}s  hips {m.P[f].x:6.2f} {m.P[f].y:6.2f} {m.P[f].z:5.2f}  hands L {grip['l'][f].z:4.2f} R {grip['r'][f].z:4.2f} apart {(grip['l'][f] - grip['r'][f]).length:4.2f}"
            f"  feet L {s['l'][2]:5.2f} R {s['r'][2]:5.2f}  ball {hold}"
        )


def lay_figure(armature, rig):
    """The athlete has no head of his own any more: the players' are sewn on later. A strip wants one, to see where it looks."""
    bm = bmesh.new()
    at = rig.head[rig.i("head")]
    for size, place in (((0.078, 0.098, 0.125), (0, -0.012, 0.125)), ((0.014, 0.022, 0.022), (0, -0.112, 0.105))):
        made = bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=14, radius=1.0)["verts"]
        bmesh.ops.scale(bm, vec=size, verts=made)
        bmesh.ops.translate(bm, vec=at + Vector(place), verts=made)
    mesh = bpy.data.meshes.new("LayHead")
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    clay = bpy.data.materials.new("Clay")
    clay.diffuse_color = (0.32, 0.17, 0.10, 1.0)
    mesh.materials.append(clay)
    ob = bpy.data.objects.new("LayHead", mesh)
    bpy.context.scene.collection.objects.link(ob)
    ob.vertex_groups.new(name="head").add(range(len(mesh.vertices)), 1.0, "REPLACE")
    ob.modifiers.new("Rig", "ARMATURE").object = armature
    ob.matrix_world = armature.matrix_world.copy()
    ob.hide_render = True
    return ob


SIDES = {"front": (3.6, -5.6, 0.5), "side": (6.6, 0.0, 0.5), "back": (2.4, 6.2, 0.9)}  # where a strip is looked at from


def ring():
    """The iron and the edge of the glass behind it, for judging a move that ends there."""
    found = bpy.data.meshes.get("Ring")
    if found:
        return found
    bm = bmesh.new()
    around, across = 32, 6
    loops = [[bm.verts.new(((0.238 + 0.012 * math.cos(b)) * math.cos(a), (0.238 + 0.012 * math.cos(b)) * math.sin(a), 0.012 * math.sin(b)))
              for b in (2 * math.pi * j / across for j in range(across))] for a in (2 * math.pi * i / around for i in range(around))]
    for i in range(around):
        for j in range(across):
            bm.faces.new((loops[i][j], loops[i - 1][j], loops[i - 1][j - 1], loops[i][j - 1]))
    glass = bmesh.ops.create_cube(bm, size=1.0)["verts"]
    bmesh.ops.scale(bm, vec=(0.4, 0.03, 0.6), verts=glass)
    bmesh.ops.translate(bm, vec=(0, -0.39, 0.2), verts=glass)
    mesh = bpy.data.meshes.new("Ring")
    bm.to_mesh(mesh)
    bm.free()
    iron = bpy.data.materials.new("Iron")
    iron.diffuse_color = (0.75, 0.12, 0.03, 1.0)
    mesh.materials.append(iron)
    return mesh


def strip(scene, armature, rig, name, m, tracks, curls, ball_ob, tiles=8, view=(3.6, -5.6, 0.5), gap=1.9, tall=3.6):
    """Moments from one clip side by side, eight to a row. They all stand in the one scene before a camera with no
    perspective, each brought to its own place, so a row is one render and every moment is seen from the same side."""
    if hasattr(m, "ring"):
        tall = 4.1
    figure = [bpy.data.objects["Athlete_LOD0"], bpy.data.objects["LayHead"]]
    away = -Vector(view).normalized()
    right = away.cross(Vector((0, 0, 1))).normalized()
    cam_data = bpy.data.cameras.new("Strip")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 8 * gap
    cam = bpy.data.objects.new("Strip", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.render.resolution_x, scene.render.resolution_y = 1600, round(1600 * tall / (8 * gap))
    scene.render.image_settings.file_format = "PNG"
    size = scene.render.resolution_x, scene.render.resolution_y
    centre = right * (3.5 * gap) + Vector((0, 0, tall / 2 - 0.12))
    cam.location = centre - away * 30
    look_at(cam, centre)
    figure[0].hide_render = ball_ob.hide_render = True
    picks = [round(i * (len(m) - 1) / (tiles - 1)) for i in range(tiles)]
    rows, path = [], os.path.join(WORK, f"strip_{os.getpid()}.png")  # two may be running at once
    for at in range(0, tiles, 8):
        shown = []
        for i, f in enumerate(picks[at : at + 8]):
            pose(armature, rig, tracks, f, curls)
            bpy.context.view_layer.update()
            graph = bpy.context.evaluated_depsgraph_get()
            shift = Matrix.Translation(right * (i * gap) - flat(m.P[f]))
            for part in figure:
                still = bpy.data.objects.new("Moment", bpy.data.meshes.new_from_object(part.evaluated_get(graph), preserve_all_data_layers=True, depsgraph=graph))
                still.matrix_world = shift @ part.matrix_world
                scene.collection.objects.link(still)
                shown.append(still)
            if not np.isnan(tracks[2][f, 0]):
                ball = bpy.data.objects.new("Ball", ball_ob.data)
                ball.location = shift @ Vector(tracks[2][f])
                scene.collection.objects.link(ball)
                shown.append(ball)
            if getattr(m, "ring", None) and m.ring[f] < 1.0:
                iron = bpy.data.objects.new("Ring", ring())
                iron.location = shift @ (flat(m.P[f]) + Vector((0, -m.ring[f], 3.05)))
                scene.collection.objects.link(iron)
                shown.append(iron)
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(path)
        buf = np.empty(size[0] * size[1] * 4, dtype=np.float32)
        img.pixels.foreach_get(buf)
        rows.insert(0, buf.reshape(size[1], size[0], 4))  # a picture's first row is its bottom one
        bpy.data.images.remove(img)
        for ob in shown:
            mesh = ob.data
            bpy.data.objects.remove(ob)
            if mesh.users == 0 and mesh.name != "Ring":
                bpy.data.meshes.remove(mesh)
    sheet = np.concatenate(rows, axis=0)
    out = bpy.data.images.new(f"motion_{name}", sheet.shape[1], sheet.shape[0], alpha=False)
    out.pixels.foreach_set(sheet.ravel())
    out.filepath_raw = os.path.join(RENDERS, f"motion_{name}.jpg")
    out.file_format = "JPEG"
    out.save()
    bpy.data.images.remove(out)
    os.remove(path)
    bpy.data.objects.remove(cam)
    say("rendered", os.path.join(RENDERS, f"motion_{name}.jpg"))


def main():
    args = script_args()
    only = args[args.index("--only") + 1].split(",") if "--only" in args else list(CLIPS)
    tiles = int(args[args.index("--tiles") + 1]) if "--tiles" in args else 8
    if "--take" in args:  # look at whole takes, or parts of them, before deciding what to cut
        only = []
        ball = args[args.index("--ball") + 1] if "--ball" in args else "moves"  # "none" for a take with no ball in it
        for part in args[args.index("--take") + 1].split(","):
            words = part.split(":")
            CLIPS["take_" + words[0]] = dict(take=words[0], first=int(words[1]) if len(words) > 1 else 1, last=int(words[2]) if len(words) > 2 else 10**6, kind="once", ball=ball, face="start")
            only.append("take_" + words[0])
    bpy.ops.wm.open_mainfile(filepath=os.path.join(WORK, "athlete_final.blend"))
    armature = bpy.data.objects["Athlete"]
    add_ball_bone(armature)
    rig = Rig(armature)
    curls = rig.finger_curls()
    takes, built = {}, {}
    for name in only:
        m = build(rig, name, CLIPS[name], takes)
        built[name] = (m, to_tracks(m))
        if "--scan" in args:
            scan(m, name)
        else:
            ball = m.info.get("ball", {})
            say(f"{name}: {m.info['duration']} s, feet slid {m.info['slide'][0]} m/s, now {m.info['slide'][1]}, "
                f"{len(ball.get('bounces', []))} bounces, {len(ball.get('held', []))} holds" + (f", speed {m.info['speed']} m/s" if "speed" in m.info else ""))
    if "--scan" in args and "--strips" not in args:
        return
    if "--strips" in args:
        scene = bpy.context.scene
        # the plain renderer that draws Blender's own windows: a strip is for judging movement, and takes it a second
        scene.render.engine = "BLENDER_WORKBENCH"
        shading = scene.display.shading
        shading.light, shading.color_type, shading.show_shadows, shading.show_cavity = "STUDIO", "TEXTURE", True, True
        shading.shadow_intensity = 0.35
        scene.display.light_direction = (0.35, 0.25, 0.9)
        scene.view_settings.view_transform = "Standard"
        world = scene.world = bpy.data.worlds.new("Sky")
        world.color = (0.55, 0.6, 0.66)
        lay_figure(armature, rig)
        for lighter in ("Athlete_LOD1", "Athlete_LOD2"):
            bpy.data.objects[lighter].hide_render = True
        bpy.ops.mesh.primitive_plane_add(size=300)
        floor = bpy.context.object
        ground = bpy.data.materials.new("Ground")
        ground.diffuse_color = (0.42, 0.46, 0.5, 1.0)
        floor.data.materials.append(ground)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=BALL_RADIUS, segments=24, ring_count=12)
        ball_ob = bpy.context.object
        bpy.ops.object.shade_smooth()
        leather = bpy.data.materials.new("Ball")
        leather.diffuse_color = (0.8, 0.22, 0.04, 1.0)
        ball_ob.data.materials.append(leather)
        os.makedirs(RENDERS, exist_ok=True)
        for name, (m, tracks) in built.items():
            strip(scene, armature, rig, name, m, tracks, curls, ball_ob, tiles=tiles, view=SIDES[args[args.index("--view") + 1]] if "--view" in args else SIDES["front"])
        return
    # the fitted clips, for the export step
    data, info = {}, {}
    for name, (m, (turns, pelvis, ball)) in built.items():
        data[f"{name}/turns"], data[f"{name}/pelvis"], data[f"{name}/ball"] = turns, pelvis, ball
        info[name] = m.info
    np.savez_compressed(os.path.join(WORK, "motion.npz"), **data)
    meta = {
        "bones": [rig.names[b] for b in rig.mapped],
        "curls": {name: [q.w, q.x, q.y, q.z] for name, q in curls.items()},
        "grips": {s: [round(c, 4) for c in rig.rest_q[rig.i(f"hand_{s}")].inverted() @ rig.grip[s]] for s in "lr"},
        "clips": info,
    }
    with open(os.path.join(WORK, "motion.json"), "w", encoding="utf-8", newline="\n") as file:
        json.dump(meta, file, indent=1)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, "athlete_rigged.blend"))
    say("wrote", len(built), "clips,", sum(len(m) for m, _ in built.values()), "frames")


if __name__ == "__main__":
    main()
