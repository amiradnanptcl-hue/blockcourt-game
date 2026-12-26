# The ATOSHI logo, redrawn as exact shapes from the picture ATOSHI supplied on 23 December 2026 (2,000
# by 2,000). Everything in the game that carries the logo is made from the numbers here: the file
# the pages show, the icons, and the paint on the floors, the boards, the screens, the shirts and
# the ball. The shapes were fitted to the outline of the supplied picture and lie within half a
# pixel of it at its own size. The colours are its colours.
#
#   python tools/art/brand.py
#
# writes the vector file, the icons, the masters in docs/brand and src/brand.ts, and checks the
# redraw against the supplied picture if that is there (assets-src/brand). Plain Python with numpy,
# scipy and Pillow: no Blender needed.
#
# The logo belongs to ATOSHI. It is under none of the licences that the other art is under.
import math
import os

import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SUPPLIED = os.path.join(ROOT, "assets-src", "brand", "atoshi-logo-supplied.jpg")

SIZE = 2000
WHITE = (245, 253, 255)
# The ground behind the mark: these colours in even steps, from the top left corner to the bottom
# right one, along a line that falls at this many degrees.
ANGLE = 70.0
STOPS = ((0, (252, 104, 18)), (0.25, (250, 123, 22)), (0.5, (249, 139, 25)), (0.75, (247, 153, 29)), (1, (246, 164, 30)))

# Three dots: centre and radius.
NODES = ((812.95, 460.17, 180.18), (1549.93, 1129.49, 180.18), (600.91, 1425.98, 180.2))
# Three bands. Each runs along a circle of radius `r` from `from` to `to`, is cut off straight to `back`,
# and comes back along its inner edge, which is a curve of its own.
BANDS = (
    {
        "r": 1308.56, "from": (658.11, 1765.92), "to": (1009.08, 181.72), "back": (1165.79, 196.02),
        "inner": (
            (1103.7, 240.57, 1045.32, 289.95, 992.05, 344.27),
            (938.78, 398.6, 890.57, 457.73, 848.12, 520.68),
            (805.67, 583.64, 768.92, 650.38, 738.52, 719.94),
            (708.12, 789.49, 684.07, 861.87, 667.16, 935.94),
            (650.26, 1010.02, 640.54, 1085.78, 638.4, 1161.78),
            (636.26, 1237.77, 641.7, 1313.94, 654.14, 1388.9),
            (666.59, 1463.86, 685.93, 1537.6, 711.15, 1609.35),
            (736.37, 1681.1, 767.28, 1751.04, 804.46, 1817.88),
        ),
    },
    {
        "r": 1308.34, "from": (507.35, 338.27), "to": (1701.19, 1437.31), "back": (1610.83, 1563.6),
        "inner": (
            (1603.14, 1487.5, 1588.52, 1412.43, 1568.17, 1339.15),
            (1547.81, 1265.87, 1521.49, 1194.32, 1488.81, 1125.72),
            (1456.14, 1057.12, 1417.05, 991.52, 1371.85, 930.4),
            (1326.66, 869.28, 1275.39, 812.66, 1219.18, 761.54),
            (1162.97, 710.42, 1101.86, 664.77, 1037.15, 625.1),
            (972.43, 585.42, 904.12, 551.68, 833.29, 524.31),
            (762.46, 496.94, 689.1, 475.97, 614.34, 461.84),
            (539.57, 447.7, 463.43, 440.51, 387.01, 439.56),
        ),
    },
    {
        "r": 1308.51, "from": (1807.22, 920.38), "to": (255.04, 1393.32), "back": (191.92, 1251.47),
        "inner": (
            (261.45, 1283.32, 333.56, 1308.74, 407.06, 1328.29),
            (480.56, 1347.84, 555.58, 1361.36, 631.28, 1367.92),
            (706.97, 1374.49, 783.32, 1374.01, 858.92, 1366.0),
            (934.51, 1357.98, 1009.3, 1342.44, 1081.84, 1319.84),
            (1154.37, 1297.24, 1224.66, 1267.64, 1291.64, 1231.92),
            (1358.62, 1196.21, 1422.31, 1154.4, 1481.78, 1107.19),
            (1541.25, 1059.99, 1596.48, 1007.35, 1646.49, 950.01),
            (1696.51, 892.67, 1741.12, 830.6, 1780.82, 765.29),
        ),
    },
)


# ---- as a path --------------------------------------------------------------------------------


def num(v):
    return f"{v:.2f}".rstrip("0").rstrip(".")


def path():
    """The mark as one SVG path. Every part runs the same way round, so overlaps stay filled."""
    out = []
    for x, y, r in NODES:
        out.append(f"M{num(x - r)} {num(y)}a{num(r)} {num(r)} 0 1 1 {num(2 * r)} 0a{num(r)} {num(r)} 0 1 1 {num(-2 * r)} 0z")
    for b in BANDS:
        x, y = b["to"]
        line = f"M{num(b['from'][0])} {num(b['from'][1])}A{num(b['r'])} {num(b['r'])} 0 0 1 {num(x)} {num(y)}L{num(b['back'][0])} {num(b['back'][1])}C"
        out.append(line + " ".join(" ".join(num(v) for v in piece) for piece in b["inner"]) + "z")
    return "".join(out)


def outlines(steps=64):
    """The same shapes as polygons fine enough to draw from."""
    shapes = []
    for x, y, r in NODES:
        a = np.linspace(0, 2 * math.pi, 721)
        shapes.append(np.stack([x + r * np.cos(a), y + r * np.sin(a)], 1))
    for b in BANDS:
        p, q, r = np.array(b["from"]), np.array(b["to"]), b["r"]
        # the middle of the circle: to the right of the way from p to q, as the arc bends to the right
        half = (q - p) / 2
        l = np.hypot(*half)
        c = p + half + np.array([-half[1], half[0]]) / l * math.sqrt(r * r - l * l)
        a0, a1 = math.atan2(*(p - c)[::-1]), math.atan2(*(q - c)[::-1])
        if a1 < a0:
            a1 += 2 * math.pi
        a = np.linspace(a0, a1, 1441)
        points = [np.stack([c[0] + r * np.cos(a), c[1] + r * np.sin(a)], 1), np.array([b["back"]])]
        at = np.array(b["back"])
        t = np.linspace(0, 1, steps + 1)[1:, None]
        for piece in b["inner"]:
            k1, k2, end = (np.array(piece[i : i + 2]) for i in (0, 2, 4))
            points.append((1 - t) ** 3 * at + 3 * (1 - t) ** 2 * t * k1 + 3 * (1 - t) * t * t * k2 + t**3 * end)
            at = end
        shapes.append(np.concatenate(points))
    return shapes


# ---- as a picture -----------------------------------------------------------------------------


def mark(size, fine=4):
    """The mark in its square, `size` pixels each way: how much of each pixel it covers, 0 to 255."""
    n = size * fine
    page = Image.new("L", (n, n), 0)
    d = ImageDraw.Draw(page)
    for shape in outlines():
        # a pixel's number is its middle, half a pixel in from its edge
        d.polygon([(x * n / SIZE - 0.5, y * n / SIZE - 0.5) for x, y in shape], fill=255)
    return page.reduce(fine)


def edges(coverage, reach, fine):
    """A mask from which an edge can be drawn sharp at any size: half way up on the edge itself, and
    all the way to black or white `reach` pixels from it. `coverage` is `fine` times too large."""
    from scipy.ndimage import distance_transform_edt

    a = np.asarray(coverage) > 127
    d = distance_transform_edt(a) - distance_transform_edt(~a)
    d = np.where(d > 0, d - 0.5, d + 0.5) / fine
    h, w = a.shape[0] // fine, a.shape[1] // fine
    d = d[: h * fine, : w * fine].reshape(h, fine, w, fine).mean((1, 3))
    return Image.fromarray(np.round(np.clip(0.5 + d / (2 * reach), 0, 1) * 255).astype(np.uint8))


def ground(w, h):
    """The colours behind the mark, run over a ground of any shape from corner to corner."""
    c, s = math.cos(math.radians(ANGLE)), math.sin(math.radians(ANGLE))
    y, x = np.mgrid[0:h, 0:w] + 0.5
    t = (x * c + y * s) / (w * c + h * s)
    at = [k for k, _ in STOPS]
    return np.stack([np.interp(t, at, [rgb[i] for _, rgb in STOPS]) for i in range(3)], 2)


def tile(size, fine=4):
    """The whole logo, `size` pixels each way."""
    a = np.asarray(mark(size, fine)).astype(np.float64)[:, :, None] / 255
    return Image.fromarray(np.round(ground(size, size) * (1 - a) + np.array(WHITE) * a).astype(np.uint8))


# ---- the files --------------------------------------------------------------------------------


def text(rgb):
    return "#%02x%02x%02x" % tuple(rgb)


def vector():
    c, s = math.cos(math.radians(ANGLE)), math.sin(math.radians(ANGLE))
    run = SIZE * (c + s)
    stops = "".join(f'<stop offset="{num(k)}" stop-color="{text(rgb)}"/>' for k, rgb in STOPS)
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 {SIZE} {SIZE}"><title>ATOSHI</title>'
        f'<linearGradient id="a" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="{num(run * c)}" y2="{num(run * s)}">{stops}</linearGradient>'
        f'<path fill="url(#a)" d="M0 0h{SIZE}v{SIZE}H0z"/><path fill="{text(WHITE)}" d="{path()}"/></svg>\n'
    )


def reach():
    """How far the mark reaches from the middle of its square, as a share of half the square."""
    return max(np.hypot(*(shape - SIZE / 2).T).max() for shape in outlines()) / (SIZE / 2)


def module():
    stops = ", ".join(f'"{text(rgb)}"' for _, rgb in STOPS)
    return f"""// The ATOSHI logo as exact shapes. tools/art/brand.py writes this file: change it there, not here.
// It was drawn from the picture the project supplied, and it belongs to ATOSHI.

export const LOGO = {{
  /** The square it is drawn in, each way. */
  size: {SIZE},
  /** The mark: an SVG path, filled by the usual (non-zero) rule. */
  mark: "{path()}",
  white: "{text(WHITE)}",
  /** The ground behind the mark: these colours in even steps from the top left corner to the bottom right, along a line that falls at `angle` degrees. */
  ground: [{stops}],
  angle: {num(ANGLE)},
  /** How far the mark reaches from the middle, as a share of half the square: a round badge cut from the square never touches it. */
  reach: {reach():.3f},
}} as const;
"""


def check():
    """How far the redraw is from the supplied picture, in shades out of 255."""
    want = np.asarray(Image.open(SUPPLIED).convert("RGB")).astype(float)
    got = np.asarray(tile(want.shape[0])).astype(float)
    # the supplied picture has a pale line, three pixels wide, down its right side and along its foot
    off = np.abs(got - want)[:-4, :-4]
    edge = np.asarray(mark(want.shape[0]))[:-4, :-4]
    flat = (edge == 0) | (edge == 255)
    print("[art] against the supplied picture: off by %.2f shades on average, %.0f at most away from edges, %.1f on average on them" % (off.mean(), np.percentile(off[flat], 99.99), off[~flat].mean()))
    print("[art] pixels on the wrong side of an edge:", int(((off.max(2) > 110) & flat).sum()), "of", flat.size)


def main():
    masters, shown = os.path.join(ROOT, "docs", "brand"), os.path.join(ROOT, "public", "brand")
    os.makedirs(masters, exist_ok=True)
    os.makedirs(shown, exist_ok=True)
    for folder, name in ((masters, "atoshi-logo.svg"), (shown, "atoshi.svg")):
        with open(os.path.join(folder, name), "w", encoding="utf-8", newline="\n") as out:
            out.write(vector())
    with open(os.path.join(ROOT, "src", "brand.ts"), "w", encoding="utf-8", newline="\n") as out:
        out.write(module())
    tile(4096, 2).save(os.path.join(masters, "atoshi-logo-4096.png"), optimize=True)
    clear = Image.new("RGBA", (4096, 4096), (*WHITE, 0))
    clear.putalpha(mark(4096, 2))
    clear.save(os.path.join(masters, "atoshi-mark-white-4096.png"), optimize=True)
    tile(180, 8).save(os.path.join(shown, "icon-180.png"), optimize=True)
    for folder in (masters, shown):
        for name in sorted(os.listdir(folder)):
            print("[art]", os.path.relpath(os.path.join(folder, name), ROOT).replace(os.sep, "/"), round(os.path.getsize(os.path.join(folder, name)) / 1024, 1), "KB")
    if os.path.exists(SUPPLIED):
        check()


if __name__ == "__main__":
    main()
