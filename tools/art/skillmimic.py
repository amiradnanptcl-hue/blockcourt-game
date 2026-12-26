# Reads one basketball capture of the SkillMimic set (BallPlay-M, Apache 2.0: see SOURCES.md) and
# answers the same questions as bvh.py does for a CMU take, in the same axes (Blender's: z up, the
# subject's front along -y) and in metres. These captures come with fingers and with the ball itself.
#
# A file is a saved array of one kind of number. The numbers are taken straight out of the archive:
# the part of it that says how to rebuild the array could run code, and is never opened.
import zipfile

import numpy as np
from mathutils import Quaternion, Vector

FPS = 60
WIDTH = 337  # numbers a frame: root place 0, root turn 3, joint turns 9, joint places 165, ball 324, contact 336
# The 53 bodies in the file's order, by the name the CMU skeleton gives the same joint, and what each hangs from.
SIDE = ("Shoulder", "Arm", "ForeArm", "Hand", "HandIndex1", "Index2", "Index3", "Middle1", "Middle2", "Middle3", "Pinky1", "Pinky2", "Pinky3", "Ring1", "Ring2", "Ring3", "Thumb1", "Thumb2", "Thumb3")
NAMES = ("Hips", "LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase", "RightUpLeg", "RightLeg", "RightFoot", "RightToeBase", "LowerBack", "Spine", "Spine1", "Neck1", "Head", "Crown", *(f"Left{n}" for n in SIDE), *(f"Right{n}" for n in SIDE))
PARENTS = (-1, 0, 1, 2, 3, 0, 5, 6, 7, 0, 9, 10, 11, 12, 13, 11, 15, 16, 17, 18, 19, 20, 18, 22, 23, 18, 25, 26, 18, 28, 29, 18, 31, 32, 11, 34, 35, 36, 37, 38, 39, 37, 41, 42, 37, 44, 45, 37, 47, 48, 37, 50, 51)
UPRIGHT = Quaternion((1, 0, 0), np.pi / 2)  # the capture stands along its own y axis when nothing is turned


def turn(v):
    return Quaternion(Vector(v))


class Take:
    fps = FPS

    def __init__(self, rows):
        self.rows = rows
        self.names, self.parents = NAMES, PARENTS
        self.index = {name: i for i, name in enumerate(NAMES)}
        # how each joint lies from the one it hangs from, at rest: always the same but for a little noise
        sums = np.zeros((len(NAMES), 3))
        some = range(0, len(rows), 4)
        for f in some:
            turns, places = self.turns(f), self.places(f)
            for j, parent in enumerate(PARENTS):
                if parent >= 0:
                    sums[j] += turns[parent].inverted() @ (places[j] - places[parent])
        self.offsets = [Vector(v / len(some)) for v in sums]

    def __len__(self):
        return len(self.rows)

    def turns(self, frame):
        """The turn of every joint from the rest pose. At rest every one is the identity."""
        row = self.rows[frame]
        out = [turn(row[3:6])]
        for j in range(1, len(NAMES)):
            out.append(out[PARENTS[j]] @ turn(row[6 + 3 * j : 9 + 3 * j]))
        return [q @ UPRIGHT.inverted() for q in out]

    def places(self, frame):
        return [Vector(self.rows[frame][165 + 3 * j : 168 + 3 * j]) for j in range(len(NAMES))]

    def pose(self, frame):
        return self.turns(frame), self.places(frame)

    def ball(self, frame):
        return Vector(self.rows[frame][324:327])


def read_take(path):
    with zipfile.ZipFile(path) as archive:
        name = next(n for n in archive.namelist() if n.endswith("data/0"))
        numbers = np.frombuffer(archive.read(name), dtype="<f4")
    assert len(numbers) % WIDTH == 0 and np.isfinite(numbers).all(), path
    return Take(numbers.reshape(-1, WIDTH).astype(float))
