# Reads a motion capture take kept as a BVH file (CMU's, or ACCAD's) and works out where every joint is, frame by frame.
# Everything is returned in Blender's axes (z up, the subject's front along -y) and in metres.
import math

from mathutils import Quaternion, Vector

UNIT = 0.0254 / 0.45  # metres in one CMU length unit: their skeleton files measure in 1/0.45 of an inch
CAPTURE_FPS = 120

# A turn about one of the file's axes (y up, z forward), as an axis in Blender's.
AXES = {"Xrotation": Vector((1, 0, 0)), "Yrotation": Vector((0, 0, 1)), "Zrotation": Vector((0, -1, 0))}


def to_blender(x, y, z):
    return Vector((x, -z, y))


class Take:
    """names, parents and rest offsets of the joints, the channels each one reads, and the frames."""

    def __init__(self, names, parents, offsets, channels, frames, fps, unit):
        self.names, self.parents, self.offsets, self.channels, self.frames, self.fps, self.unit = names, parents, offsets, channels, frames, fps, unit
        self.index = {name: i for i, name in enumerate(names)}

    def __len__(self):
        return len(self.frames)

    def pose(self, frame):
        """World turns and positions of every joint at one frame. At rest every turn is the identity."""
        row = self.frames[frame]
        turns, places = [], []
        at = 0
        for j, parent in enumerate(self.parents):
            local = Quaternion()
            place = Vector()
            for channel in self.channels[j]:
                if channel == "Xposition":  # x, y and z come as three columns in a row
                    place = to_blender(row[at], row[at + 1], row[at + 2]) * self.unit
                elif channel in AXES:
                    local = local @ Quaternion(AXES[channel], math.radians(row[at]))
                at += 1
            if parent < 0:
                turns.append(local)
                places.append(place)
            else:
                turns.append(turns[parent] @ local)
                places.append(places[parent] + turns[parent] @ self.offsets[j])
        return turns, places


def read_bvh(path, fps=CAPTURE_FPS, unit=UNIT):
    names, parents, offsets, channels = [], [], [], []
    stack, frames = [], []
    with open(path, encoding="ascii", errors="replace") as file:
        lines = iter(file)
        for line in lines:
            words = line.split()
            if not words:
                continue
            if words[0] in ("ROOT", "JOINT", "End"):
                # an end site has no channels: it only says how long the last bone is
                names.append(words[1] if words[0] != "End" else names[stack[-1]] + "_end")
                parents.append(stack[-1] if stack else -1)
                offsets.append(Vector())
                channels.append([])
                stack.append(len(names) - 1)
            elif words[0] == "OFFSET":
                offsets[stack[-1]] = to_blender(*map(float, words[1:4])) * unit
            elif words[0] == "CHANNELS":
                channels[stack[-1]] = words[2:]
                positions = [c for c in words[2:] if c.endswith("position")]
                assert positions in ([], ["Xposition", "Yposition", "Zposition"]), positions
            elif words[0] == "}":
                stack.pop()
            elif words[0] == "Frame" and words[1] == "Time:":
                assert abs(float(words[2]) - 1 / fps) < 1e-4, words
                break
        for line in lines:
            row = [float(v) for v in line.split()]
            if row:
                frames.append(row)
    return Take(names, parents, offsets, channels, frames, fps, unit)
