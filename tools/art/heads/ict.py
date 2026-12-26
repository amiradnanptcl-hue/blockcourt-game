# Reads the free face model that the players' expressions come from, once: USC ICT-FaceKit, MIT licence
# (ASSETS.md, and SOURCES.md for which files). It is one face measured on real people, with a second
# copy of it for each thing a face can do. Kept from it are the face at rest, how far each of its
# points goes for each of them, and where the 478 marks lie on it that every head here is known by.
#
#   assets-src/heads/venv/Scripts/python tools/art/heads/ict.py     reads assets-src/heads/ict/*.obj, writes shapes.npz and marks.npz beside them
import os
import sys

import cv2
import numpy as np

from scan import Reader
from shared import HEADS, at_dots, draw, normals, say, unit

ICT = os.path.join(HEADS, "ict")
REST = "generic_neutral_mesh"
SIZE = 1024
# parts of it by point, and a colour for each in the picture the marks are read from
PARTS = (
    (0, 1 << 30, (0.72, 0.50, 0.40)),  # the face, the head and the neck, and the lashes, which are too fine to matter
    (11248, 14062, (0.45, 0.12, 0.12)),  # the inside of the mouth
    (14062, 17039, (0.60, 0.20, 0.20)),  # the gums and the tongue
    (17039, 21451, (0.95, 0.93, 0.88)),  # the teeth
    (21451, 22221, (0.95, 0.95, 0.95)),  # and the two eyes, white and dark
    (22221, 23021, (0.12, 0.07, 0.04)),
    (23021, 23791, (0.95, 0.95, 0.95)),
    (23791, 24591, (0.12, 0.07, 0.04)),
)


def lines(name, first):
    with open(os.path.join(ICT, f"{name}.obj"), encoding="latin1") as file:
        return [line.split()[1:] for line in file if line.startswith(f"{first} ")]


def points(name):
    return np.array([row[:3] for row in lines(name, "v")], float)


def seen(rest, faces):
    """A picture of it from the front, lit so that the marks can be read off it."""
    dots = SIZE / 30.0
    which, share, _ = draw(rest[:, 0] * dots + SIZE / 2, SIZE / 2 - (rest[:, 1] + 1) * dots, rest[:, 2], faces, SIZE, SIZE)
    way = unit(at_dots(normals(rest, faces), faces, which, share) + 1e-9)
    lit = np.clip(way @ unit(np.array((0.25, 0.45, 0.9))), 0, 1) * 0.75 + 0.25 * np.clip(way @ unit(np.array((-0.6, 0.2, 0.6))), 0, 1) + 0.12
    picture = np.full((SIZE, SIZE, 3), 0.5)
    first = faces[which][..., 0]
    for a, b, colour in PARTS:
        here = (which >= 0) & (first >= a) & (first < b)
        picture[here] = np.array(colour) * lit[here][:, None]
    return (np.clip(picture, 0, 1) ** (1 / 1.6) * 255).astype(np.uint8), at_dots(rest, faces, which, share)


def main():
    rest = points(REST)
    faces = []
    for row in lines(REST, "f"):
        f = [int(v.split("/")[0]) - 1 for v in row]
        faces += [(f[0], f[k], f[k + 1]) for k in range(1, len(f) - 1)]
    faces = np.array(faces)
    kept = {"neutral": rest, "tris": faces}
    for name in sorted(n[:-4] for n in os.listdir(ICT) if n.endswith(".obj")):
        if name != REST:
            kept[name] = (points(name) - rest).astype(np.float32)
    np.savez_compressed(os.path.join(ICT, "shapes.npz"), **kept)
    picture, place = seen(rest, faces)
    marks = Reader().marks(picture)
    at = np.clip(np.round(marks - 0.5), 0, SIZE - 1).astype(int)
    np.savez(os.path.join(ICT, "marks.npz"), marks=place[at[:, 1], at[:, 0]])
    if len(sys.argv) > 1:
        for u, v in marks:
            cv2.circle(picture, (int(u), int(v)), 2, (0, 255, 0), -1)
        cv2.imwrite(sys.argv[1], picture[..., ::-1])
    say("the measured face:", len(rest), "points,", len(faces), "triangles,", len(kept) - 2, "movements,", len(marks), "marks")


if __name__ == "__main__":
    main()
