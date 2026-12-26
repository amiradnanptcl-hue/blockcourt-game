# The numbers of the kit, set in the arena's own face (Big Shoulders, SIL Open Font Licence): the
# strip of ten digits the game draws each player's number from. It carries two masks: red is the
# digit, green the digit with its outline. There is a third at its left end, in the blue: the
# mark of the ATOSHI logo, which the game sews on to every kit. team_marks.py puts the strip in the
# picture the game loads, above the names of the teams. Runs in ordinary Python.
#
#   python tools/art/kit_letters.py
import json
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import brand
from arena_paint import REACH, ROOT, swell, word

WORK = os.path.join(ROOT, "assets-src", "blender", "work")
CELL = (96, 128)  # the room each digit gets in the strip, in pixels
TALL = 104  # how much of that height the digit itself takes: the rest is for its outline
EDGE = 7  # the outline, in pixels
GAP = 0.05  # the space between the two digits of a number, as a share of the cell's height


def digits():
    """The strip, and how wide the ink of each digit is, as a share of its cell's height."""
    fine = 4  # drawn this much larger, then brought down
    wide, tall = CELL
    strip = np.zeros((tall, wide * 10, 3), dtype=np.uint8)
    widths = []
    for n in range(10):
        digit = word(str(n), TALL * fine)
        assert digit.width / fine + 2 * EDGE + 2 <= wide, f"{n} is {digit.width / fine} wide and does not fit its cell"
        cell = Image.new("L", (wide * fine, tall * fine), 0)
        cell.paste(digit, ((wide * fine - digit.width) // 2, (tall - TALL) * fine // 2))
        strip[:, n * wide:(n + 1) * wide, 0] = np.asarray(brand.edges(cell, REACH, fine))
        strip[:, n * wide:(n + 1) * wide, 1] = np.asarray(brand.edges(swell(cell, EDGE * fine), REACH, fine))
        widths.append(round(digit.width / fine / tall, 4))
    strip[:, :tall, 2] = np.asarray(brand.edges(brand.mark(tall * fine, 1), REACH, fine))
    return strip, widths


def main():
    os.makedirs(WORK, exist_ok=True)
    _, widths = digits()
    wide, tall = CELL
    with open(os.path.join(WORK, "digits.json"), "w") as out:
        json.dump({"cell": round(wide / tall, 4), "widths": widths, "gap": GAP + 2 * EDGE / tall}, out)
    print("[art] digits", widths)


if __name__ == "__main__":
    main()
