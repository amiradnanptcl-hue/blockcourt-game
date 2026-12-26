# The sky over the street court, all the way round: the same CC0 photograph the beach's sky begins with
# (see beach_paint.py and SOURCES.md), an hour earlier. It goes from gold over the houses to the west to
# a clean blue overhead, and the city stands round the foot of it, going off into the haze.
#
#   python tools/art/street_paint.py [--look]
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter

import beach_paint as paint
from beach_paint import LOOK, SKY, ramp, rgb, save, step, to_linear, to_srgb

# Where the sun stands in the game, degrees round from north and up: `sunFrom` in src/levels/streetMatch.ts.
SUN = (-114.0, 37.0)
SIZE = (3072, 576)


def city(turn, up, seed, wide, tall, gaps, roofs):
    """Mask of a row of buildings: how high each is, in degrees, with steps, tanks and masts on them."""
    k = 2
    w, h = len(turn) * k, 1600
    im = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(im)
    rng = np.random.default_rng(seed)
    y = lambda deg: h - deg / 16 * h
    d.rectangle((0, y(tall[0] * 0.86), w, h), fill=255)  # no gap goes down to the street
    x, last = 0.0, 0.0
    while x < w:
        across = w / 360 * rng.uniform(*wide)
        high = rng.uniform(*tall) * (1 + 0.9 * (rng.random() < 0.12))
        if high > tall[1] * 0.9 and last > tall[1] * 0.9:
            high = tall[0] + 0.3 * (tall[1] - tall[0])  # never two tall ones side by side
        last = high
        if rng.random() > gaps:
            d.rectangle((x, y(high), x + across, h), fill=255)
            kind = rng.random()
            if kind < roofs * 0.45:  # it steps in towards its top
                for s in (0.72, 0.44):
                    high += rng.uniform(0.2, 0.5) * (tall[1] - tall[0]) * 0.5
                    m = across * (1 - s) / 2
                    d.rectangle((x + m, y(high), x + across - m, h), fill=255)
                if rng.random() < 0.6:
                    d.rectangle((x + across / 2 - 1.5, y(high + 1.1), x + across / 2 + 1.5, h), fill=255)
            elif kind < roofs * 0.8:  # a water tank on legs
                a, b = x + across * rng.uniform(0.2, 0.6), w / 360 * 0.42
                d.rectangle((a, y(high + 0.52), a + b, y(high + 0.16)), fill=255)
                d.polygon(((a - 2, y(high + 0.52)), (a + b + 2, y(high + 0.52)), (a + b / 2, y(high + 0.74))), fill=255)
                for q in (0.1, 0.9):
                    d.rectangle((a + b * q - 1, y(high + 0.2), a + b * q + 1, y(high)), fill=255)
        x += across + (w / 360 * rng.uniform(0, 0.5) if rng.random() < 0.3 else 0)
    m = np.asarray(im.resize((len(turn), h), Image.BOX), dtype=np.float32) / 255
    row = np.clip((h - 1) - up / 16 * h, 0, h - 1)
    lo = np.floor(row).astype(int)
    f = (row - lo)[:, None]
    m = m[lo] * (1 - f) + m[np.minimum(lo + 1, h - 1)] * f
    return np.where((up < 15.5)[:, None], m, 0)


def main():
    paint.SUN = SUN
    shot = np.asarray(Image.open(os.path.join(paint.ACG, "EveningSkyHDRI022B", "EveningSkyHDRI022B_8K_TONEMAPPED.jpg")), dtype=np.float32) / 255
    sky, up, turn = paint.lay_out(shot)
    good = int(np.argmax(up > 1.6))
    fade = step(1.6, 0.2, up)[:, None, None]
    sky = sky * (1 - fade) + sky[good : good + 6].mean(axis=0)[None] * fade
    round_ = np.abs((turn - SUN[0] + 180) % 360 - 180)[None, :]
    away = np.degrees(np.arccos(np.clip(np.sin(np.radians(up))[:, None] * math.sin(math.radians(SUN[1])) + np.cos(np.radians(up))[:, None] * math.cos(math.radians(SUN[1])) * np.cos(np.radians(round_)), -1, 1)))

    # Clouds against sky: how much lighter and how much warmer each place is than what is round it.
    light = sky @ np.array([0.3, 0.55, 0.15], dtype=np.float32)
    warm = sky[:, :, 0] - sky[:, :, 2]
    round_about = lambda a: gaussian_filter(a, (SKY[1] * 0.10, SKY[0] * 0.055), mode=("nearest", "wrap"))
    clear = step(1.2, 2.6, up)[:, None]
    cloud = np.log(np.maximum(light, 0.02) / np.maximum(round_about(light), 0.02)) * clear
    flush = (warm - round_about(warm)) * clear

    near = ramp([(-1, rgb("#ffd293")), (5, rgb("#ffd49c")), (12, rgb("#fbd3a4")), (20, rgb("#eccfb2")), (30, rgb("#bfc6cf")), (44, rgb("#7fa9d6")), (62, rgb("#4d83c6"))], up)
    far = ramp([(-1, rgb("#f0cdb4")), (5, rgb("#e9c9ba")), (12, rgb("#cfc3c9")), (20, rgb("#a9b8d6")), (30, rgb("#7fa5d8")), (44, rgb("#558dce")), (62, rgb("#3a72bd"))], up)
    side = np.exp(-((round_ / 72.0) ** 2))[:, :, None]
    ground = to_linear(near)[:, None, :] * side + to_linear(far)[:, None, :] * (1 - side)
    glow = 0.42 * np.exp(-away / 7.0) + 0.20 * np.exp(-away / 26.0)
    out = ground + glow[:, :, None] * to_linear(rgb("#ffdf9e"))[None, None]
    lit = np.clip(cloud * 3.2 + flush * 3.4, 0, 1.4)[:, :, None]
    dim = np.clip(-cloud * 2.6 - 0.05, 0, 1.1)[:, :, None]
    bright = ramp([(0, rgb("#ffe2b4")), (12, rgb("#ffe4bf")), (26, rgb("#fff0dc")), (62, rgb("#ffffff"))], up)
    under = ramp([(0, rgb("#d5a08c")), (12, rgb("#b59aa9")), (26, rgb("#8f98bd")), (62, rgb("#5c7fb8"))], up)
    out = out * (1 - 0.6 * np.minimum(lit, 1)) + to_linear(bright)[:, None] * 0.6 * lit
    out = out * (1 - 0.38 * np.minimum(dim, 1)) + to_linear(under)[:, None] * 0.38 * np.minimum(dim, 1)
    most = out.max(axis=2, keepdims=True)
    held = np.where(most > 0.8, 0.8 + 0.2 * np.tanh((most - 0.8) / 0.6), most)
    out = out * held / most
    out = out + (held - out) * 0.42 * np.clip(most - held, 0, 1)

    # The city, row behind row. The haze takes the furthest almost whole.
    haze = ground[int(np.argmax(up > 2.0))]
    for seed, wide, tall, gaps, roofs, colour, thick in (
        (3, (1.4, 3.6), (3.6, 7.6), 0.10, 0.9, "#8d95ad", 0.30),
        (8, (1.8, 4.6), (2.8, 6.0), 0.06, 0.8, "#86808f", 0.52),
        (21, (2.4, 6.0), (1.8, 4.4), 0.02, 0.8, "#7a6468", 0.74),
    ):
        mask = city(turn, up, seed, wide, tall, gaps, roofs)[:, :, None]
        body = to_linear(rgb(colour))[None, None] * (0.86 + 0.2 * step(0, 6, up))[:, None, None]
        out = out * (1 - mask) + (body * thick + haze[None] * (1 - thick)) * mask
    out = to_srgb(out)
    out = np.asarray([np.asarray(Image.fromarray(out[:, :, c]).resize(SIZE, Image.LANCZOS)) for c in range(3)]).transpose(1, 2, 0)
    out = out + np.random.default_rng(4).normal(0, 0.9 / 255, out.shape)
    save("street_sky.webp", out[::-1], 88)
    if "--look" in sys.argv:
        Image.fromarray(np.uint8(np.clip(out[::-1], 0, 1) * 255)).resize((2048, 384), Image.LANCZOS).save(os.path.join(LOOK, "street_sky.jpg"), quality=90)


if __name__ == "__main__":
    main()
