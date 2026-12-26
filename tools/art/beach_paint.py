# Pictures for the beach court: the evening sky all the way round, and the sand. Both start from a
# photograph that is CC0 (ambientCG, see SOURCES.md). The sky is laid out so that the game's pixels
# go where people look, just over the horizon, and is graded from gold to pink to violet; the hills
# and headlands along the horizon are drawn here. The sand is given the evening's low light, so that
# every footprint in it throws a shadow, and that light is kept apart from its colour, because where
# a palm shades the sand the footprints all but vanish.
#
# The sea, its foam, the court's paint and the palms' leaves are not here. The game makes those
# itself (src/render/beach*.ts).
#
#   python tools/art/beach_paint.py [--look] [--only sky,sand]
#
# Plain Python with numpy, scipy and Pillow: no Blender needed.
import math
import os
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

Image.MAX_IMAGE_PIXELS = None
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
ACG = os.path.join(ROOT, "assets-src", "ambientcg")
OUT = os.path.join(ROOT, "public", "models")
LOOK = os.path.join(ROOT, "docs", "art")

# The sky's picture. Its middle is north, out over the sea, and it runs clockwise. Up it goes from
# LOW to HIGH degrees above the horizon, with more of it near the bottom: a place `v` of the way up
# is v ** (1 / BEND) of the way from one to the other. src/render/beachSky.ts reads it the same way.
SKY = (4096, 768)
LOW, HIGH, BEND = -1.0, 62.0, 0.6
# Where the sun stands in the game: degrees round from north (west is less than nought) and up.
SUN = (-9.0, 4.2)
# Where it stands in the photograph, in degrees round from its left edge.
SHOT_SUN = 176.0

# The sand's picture: this many metres to a repeat, and how deep a footprint is in it.
SAND, SAND_TILE, DEEP = 1024, 3.0, 0.085
# The way the evening light comes across the sand: from this far west of north, and how high.
RAKE_FROM, RAKE_UP = 30.0, 17.0


def to_linear(c):
    c = np.asarray(c, dtype=np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(np.float32)


def to_srgb(c):
    c = np.clip(np.asarray(c, dtype=np.float32), 0.0, 1.0)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055).astype(np.float32)


def rgb(text):
    return np.array([int(text[i : i + 2], 16) / 255 for i in (1, 3, 5)], dtype=np.float32)


def step(low, high, v):
    t = np.clip((v - low) / (high - low), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def ramp(stops, v):
    """A colour for each `v`, from (value, colour) stops in order."""
    at = [s[0] for s in stops]
    return np.stack([np.interp(v, at, [s[1][k] for s in stops]) for k in range(3)], axis=-1).astype(np.float32)


def wander(n, waves, seed, fall=1.0):
    """A line that wanders and joins up with itself: `n` values, mean nought, spread one."""
    rng = np.random.default_rng(seed)
    t = np.linspace(0, 2 * math.pi, n, endpoint=False)
    y = sum(rng.normal() / k**fall * np.sin(k * t + rng.uniform(0, 2 * math.pi)) for k in waves)
    return (y - y.mean()) / (y.std() + 1e-9)


def save(name, picture, quality, **more):
    path = os.path.join(OUT, name)
    os.makedirs(OUT, exist_ok=True)
    Image.fromarray(np.round(np.clip(picture, 0, 1) * 255).astype(np.uint8)).save(path, quality=quality, method=6, **more)
    print(f"{name}: {picture.shape[1]} x {picture.shape[0]}, {os.path.getsize(path) / 1024:.0f} KB")


# ---- the sky -------------------------------------------------------------------------------


def lay_out(shot):
    """The photograph laid out as the game reads it. Every row and column of the result takes in all it covers."""
    wide, high = SKY
    h, w = shot.shape[:2]
    v = (np.arange(high) + 0.5) / high
    up = LOW + (HIGH - LOW) * v ** (1 / BEND)
    edge = LOW + (HIGH - LOW) * (np.arange(high + 1) / high) ** (1 / BEND)
    # Straight down the photograph, averaging the rows each new row covers.
    rows = np.empty((high, w, 3), dtype=np.float32)
    total = np.concatenate([np.zeros((1, w, 3), dtype=np.float64), np.cumsum(shot.astype(np.float64), axis=0)])
    for i in range(high):
        a, b = (90 - edge[i + 1]) / 180 * h, (90 - edge[i]) / 180 * h
        if b - a < 1:  # between two rows of the photograph
            y = (a + b) / 2 - 0.5
            y0 = int(math.floor(y))
            f = y - y0
            rows[i] = shot[np.clip(y0, 0, h - 1)] * (1 - f) + shot[np.clip(y0 + 1, 0, h - 1)] * f
        else:
            lo, hi = np.clip([a, b], 0, h)
            f = lambda y: total[int(y)] + (total[min(int(y) + 1, h)] - total[int(y)]) * (y - int(y))
            rows[i] = (f(hi) - f(lo)) / (hi - lo)
    # Round, so that the sun comes out where the game has it.
    turn = (np.arange(wide) + 0.5) / wide * 360 - 180  # degrees from north
    x = ((turn - SUN[0] + SHOT_SUN) % 360) / 360 * w
    k = w // wide
    out = sum(rows[:, (np.floor(x).astype(int) + j) % w] for j in range(k)) / k
    return out, up, turn


def land(turn, near, seed, spans, waves, rough):
    """How many degrees up the land reaches, all the way round: `spans` are (from, to, height) in degrees."""
    n = len(turn)
    line = np.zeros(n)
    for a, b, tall in spans:
        middle, half = (a + b) / 2, (b - a) / 2
        off = np.abs((turn - middle + 180) % 360 - 180) / half
        line = np.maximum(line, tall * step(1.0, 0.25, off) ** 1.4)
    return line * (1 + rough * wander(n, waves, seed, 0.75)) - near


def paint_sky():
    shot = np.asarray(Image.open(os.path.join(ACG, "EveningSkyHDRI022B", "EveningSkyHDRI022B_8K_TONEMAPPED.jpg")), dtype=np.float32) / 255
    sky, up, turn = lay_out(shot)
    # Everything below just over the horizon is haze in the photograph: the last good row carries on down.
    good = int(np.argmax(up > 1.6))
    fade = step(1.6, 0.2, up)[:, None, None]
    sky = sky * (1 - fade) + sky[good : good + 6].mean(axis=0)[None] * fade

    away = np.hypot(((turn - SUN[0] + 180) % 360 - 180)[None, :] * np.cos(np.radians(up))[:, None], (up - SUN[1])[:, None])
    round_ = np.abs((turn - SUN[0] + 180) % 360 - 180)[None, :]

    # Clouds against sky: how much lighter and how much warmer each place is than what is round it.
    light = sky @ np.array([0.3, 0.55, 0.15], dtype=np.float32)
    warm = sky[:, :, 0] - sky[:, :, 2]
    round_about = lambda a: gaussian_filter(a, (SKY[1] * 0.10, SKY[0] * 0.055), mode=("nearest", "wrap"))
    cloud = np.log(np.maximum(light, 0.02) / np.maximum(round_about(light), 0.02))
    flush = warm - round_about(warm)
    # Low down the photograph has only haze, drawn out from its last good row.
    clear = step(1.2, 2.6, up)[:, None]
    cloud, flush = cloud * clear, flush * clear

    # The evening's own colours, from the horizon up, near the sun and away from it.
    near = ramp([(-1, rgb("#ffb65a")), (3, rgb("#ff9f4c")), (8, rgb("#ff8652")), (14, rgb("#f7737c")), (22, rgb("#cf72a8")), (34, rgb("#8a68bd")), (62, rgb("#4450a4"))], up)
    far = ramp([(-1, rgb("#e58f98")), (3, rgb("#d97f9c")), (8, rgb("#bf79ae")), (15, rgb("#8f76be")), (25, rgb("#6673bf")), (40, rgb("#4a63b0")), (62, rgb("#384c98"))], up)
    side = np.exp(-((round_ / 58.0) ** 2))[:, :, None]
    ground = to_linear(near)[:, None, :] * side + to_linear(far)[:, None, :] * (1 - side)
    # The glow about the sun. The disc itself is the game's.
    glow = 0.55 * np.exp(-((away / 2.6) ** 1.1)) + 0.34 * np.exp(-away / 9.0) + 0.14 * np.exp(-away / 28.0)
    out = ground + glow[:, :, None] * to_linear(rgb("#ffb452"))[None, None]
    # What the photograph has over them: thin cloud that is lit from under, and thicker that is not.
    lit = np.clip(cloud * 3.0 + flush * 4.5, 0, 1.4)[:, :, None]
    dim = np.clip(-cloud * 3.2 - 0.05, 0, 1.2)[:, :, None]
    bright = ramp([(0, rgb("#ffd892")), (6, rgb("#ffc27c")), (13, rgb("#ff9f86")), (26, rgb("#ffa0bd")), (62, rgb("#efb4d8"))], up)
    plum = ramp([(0, rgb("#c2596a")), (6, rgb("#a84f77")), (14, rgb("#8b4f8f")), (30, rgb("#5f4f9c")), (62, rgb("#3a4690"))], up)
    out = out * (1 - 0.62 * np.minimum(lit, 1)) + to_linear(bright)[:, None] * (1.0 + 0.25 * side) * 0.62 * lit
    out = out * (1 - 0.55 * np.minimum(dim, 1)) + to_linear(plum)[:, None] * 0.55 * np.minimum(dim, 1)
    # What is too bright to show goes towards white and not towards yellow.
    most = out.max(axis=2, keepdims=True)
    held = np.where(most > 0.8, 0.8 + 0.2 * np.tanh((most - 0.8) / 0.6), most)
    over = np.clip(most - held, 0, 1)
    out = out * held / most
    out = out + (held - out) * 0.42 * over

    # Land: far headlands over the water, and hills behind the beach. Haze takes them, the further off the more.
    haze = ground[int(np.argmax(up > 0.8))]
    for spans, waves, rough, seed, colour, thick in (
        (((17, 96, 2.1), (-112, -48, 1.5)), range(4, 90), 0.20, 5, "#9a6a9c", 0.45),
        (((40, 118, 1.7), (84, 276, 3.7)), range(4, 110), 0.20, 9, "#74578f", 0.64),
        (((104, 262, 2.2),), range(6, 170), 0.18, 21, "#4f3c6b", 0.88),
    ):
        line = land(turn, 0.12, seed, spans, waves, rough)
        soft = 0.10
        mask = (step(-soft, soft, line[None, :] - up[:, None]) * step(0.05, 0.5, line)[None, :])[:, :, None]
        body = to_linear(rgb(colour))[None, None] * (0.8 + 0.2 * step(0, 5, up))[:, None, None]
        out = out * (1 - mask) + (body * thick + haze[None] * (1 - thick)) * mask
    out = to_srgb(out)
    # A grain finer than anyone can see, so that the smooth parts do not turn into steps.
    out += np.random.default_rng(4).normal(0, 0.9 / 255, out.shape)
    save("beach_sky.webp", out[::-1], 92)
    return out[::-1]


# ---- the sand ------------------------------------------------------------------------------


def shot(kind, size):
    return np.asarray(Image.open(os.path.join(ACG, "Ground080", f"Ground080_2K-JPG_{kind}.jpg")).convert("RGB").resize((size, size), Image.LANCZOS), dtype=np.float32) / 255


def soften(a, sigma):
    """Soft blur that wraps round."""
    fy, fx = np.fft.fftfreq(a.shape[0])[:, None], np.fft.rfftfreq(a.shape[1])[None, :]
    g = np.exp(-2 * np.pi**2 * sigma**2 * (fx**2 + fy**2))
    if a.ndim == 3:
        g = g[:, :, None]
    return np.fft.irfft2(np.fft.rfft2(a, axes=(0, 1)) * g, s=a.shape[:2], axes=(0, 1)).astype(np.float32)


def paint_sand():
    """Colour, with how much of the evening's light each grain gets as how solid it is: half is a flat place."""
    n = SAND
    colour, normal = to_linear(shot("Color", n)), shot("NormalGL", n) * 2 - 1
    tall, corners = shot("Displacement", n)[:, :, 0] * DEEP, shot("AmbientOcclusion", n)[:, :, 0]
    e, a = math.radians(RAKE_UP), math.radians(RAKE_FROM)
    # In the picture right is east and up is north.
    sun = np.array([-math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)])
    normal[:, :, :2] *= 1.15
    normal /= np.linalg.norm(normal, axis=2, keepdims=True)
    facing = np.clip(normal @ sun, 0, None) / sun[2]
    # Anything between here and the sun that stands higher than the light does throws its shadow here.
    metre = n / SAND_TILE
    hidden = np.full((n, n), -1.0, dtype=np.float32)
    for k in range(1, 64):
        far = k * 0.0075  # metres towards the sun
        dx, dy = sun[0] / math.cos(e) * far * metre, -sun[1] / math.cos(e) * far * metre
        x0, y0 = math.floor(dx), math.floor(dy)
        fx, fy = dx - x0, dy - y0
        there = sum(w * np.roll(tall, (-(y0 + j), -(x0 + i)), axis=(0, 1)) for i, j, w in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)))
        hidden = np.maximum(hidden, there - tall - far * math.tan(e))
    open_ = 1 - 0.85 * step(-0.0015, 0.004, hidden)
    light = np.clip(facing * open_, 0, 2.6)
    light = light / light.mean()
    # Its own colour: the photograph's, evened out and turned from yellow to a pale warm gold.
    colour = np.clip(colour / soften(colour, n / 9) * colour.mean(axis=(0, 1)), 0, 1)
    grey = colour @ np.array([0.3, 0.55, 0.15], dtype=np.float32)
    want = to_linear(rgb("#dcbb92"))
    out = want[None, None] * (grey / grey.mean())[:, :, None] ** 1.15 * (0.55 + 0.45 * (corners / corners.mean())[:, :, None])
    out = 0.75 * out + 0.25 * colour / colour.mean(axis=(0, 1)) * want
    picture = np.dstack([to_srgb(out), np.clip(0.5 * light**0.8, 0.12, 1.0)])
    save("beach_sand.webp", picture, 74, alpha_quality=62)
    return picture


def main():
    args = sys.argv[1:]
    only = args[args.index("--only") + 1].split(",") if "--only" in args else ["sky", "sand"]
    done = {name: {"sky": paint_sky, "sand": paint_sand}[name]() for name in only}
    if "--look" not in args:
        return
    os.makedirs(LOOK, exist_ok=True)
    if "sky" in done:
        Image.fromarray(np.uint8(np.clip(done["sky"], 0, 1) * 255)).resize((2048, 384), Image.LANCZOS).save(os.path.join(LOOK, "beach_sky.jpg"), quality=90)
    if "sand" in done:
        s = done["sand"]
        lit = to_srgb(to_linear(s[:, :, :3]) * (0.35 * np.array([0.75, 0.7, 1.0]) + 1.25 * np.array([1.0, 0.72, 0.5]) * (s[:, :, 3:] * 2) ** 1.25))
        shade = to_srgb(to_linear(s[:, :, :3]) * 0.55 * np.array([0.75, 0.7, 1.0]))
        Image.fromarray(np.uint8(np.clip(np.concatenate([lit, shade], axis=1), 0, 1) * 255)).save(os.path.join(LOOK, "beach_sand.jpg"), quality=90)


if __name__ == "__main__":
    main()
