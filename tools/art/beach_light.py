# Turns the light that beach_set.py worked out into the two pictures the game reads.
#
#   python tools/art/beach_light.py [--look]
#
# beach_light.webp   the light on all that stands round the court. Every face has a patch of its own.
#                    How much of the sun gets to it is the grey of the picture, how much of the sky is
#                    how solid it is, and both are kept as the root of it: see beachLight.ts.
# beach_shade.webp   the same for the ground, seen from above: grey is the share of the sun that gets
#                    past everything, and how solid it is, the share of the sky.
import os
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
WORK = os.path.join(ROOT, "assets-src", "blender", "work")
OUT = os.path.join(ROOT, "public", "models")
LOOK = os.path.join(ROOT, "docs", "art")
MOST = 1.6  # LIGHT_MOST in beachLight.ts
EDGE = 2  # how many dots each patch is carried on beyond its own edge


def baked(name):
    return np.load(os.path.join(WORK, f"beach_{name}.npy"))


def smooth(light, there, patches):
    """Takes the grain out of each patch, without letting the light of one into the next."""
    size = light.shape[0]
    out = np.zeros_like(light)
    for u0, v0, u1, v1 in patches:
        x0, x1 = round(u0 * size - 0.5), round(u1 * size + 0.5)
        y0, y1 = round(v0 * size - 0.5), round(v1 * size + 0.5)
        part, on = light[y0:y1, x0:x1], there[y0:y1, x0:x1].astype(np.float32)
        # A three-cornered face fills half of its patch. The other half says nothing.
        near = gaussian_filter(on, 1.1, mode="nearest", truncate=2.5)
        soft = gaussian_filter(part * on, 1.1, mode="nearest", truncate=2.5) / np.maximum(near, 1e-3)
        # An edge of shade stays where it was: only what differs by no more than grain does is smoothed.
        keep = np.clip(np.abs(soft - part) / 0.16 - 0.6, 0, 1) * on
        done = soft * (1 - keep) + part * keep
        if near.min() < 1e-3:
            wide = gaussian_filter(on, 6, mode="nearest") + 1e-4
            done = np.where(near < 1e-3, gaussian_filter(part * on, 6, mode="nearest") / wide, done)
        out[max(0, y0 - EDGE) : y1 + EDGE, max(0, x0 - EDGE) : x1 + EDGE] = np.pad(done, EDGE, mode="edge")[max(0, EDGE - y0) :, max(0, EDGE - x0) :][: size - max(0, y0 - EDGE), : size - max(0, x0 - EDGE)]
    return out


def save(name, grey, solid, quality):
    """The first row of the baked light is the foot of the picture."""
    byte = lambda v: np.clip(np.round(v[::-1] * 255), 0, 255).astype(np.uint8)
    im = Image.merge("RGBA", (Image.fromarray(byte(grey)),) * 3 + (Image.fromarray(byte(solid)),))
    path = os.path.join(OUT, name)
    im.save(path, quality=quality, alpha_quality=quality, method=6, exact=True)
    print(f"{name}: {im.width} x {im.height}, {os.path.getsize(path) / 1024:.0f} KB")
    return im


def main():
    sun, sky = baked("light_sun"), baked("light_sky")
    patches = np.load(os.path.join(WORK, "beach_patches.npy"))
    there = sky > 0
    root = lambda v: np.sqrt(np.clip(v, 0, MOST) / MOST)
    light = save("beach_light.webp", root(smooth(sun, there, patches)), root(smooth(sky, there, patches)), 84)

    shade, open_ = baked("shade_sun"), baked("shade_sky")
    full = np.percentile(shade, 98)
    print(f"open ground gets {full:.3f} of the sun and {np.percentile(open_, 98):.2f} of the sky")
    ground = save("beach_shade.webp", np.clip(gaussian_filter(shade, 0.8) / full, 0, 1), np.clip(gaussian_filter(open_, 2.2), 0, 1), 82)

    if "--look" in sys.argv:
        page = Image.new("L", (ground.width * 2 + 8, ground.height), 60)
        page.paste(ground.getchannel(0), (0, 0))
        page.paste(ground.getchannel(3), (ground.width + 8, 0))
        page.save(os.path.join(LOOK, "beach_shade.jpg"), quality=85)
        page = Image.new("L", (light.width * 2 + 8, light.height), 60)
        page.paste(light.getchannel(0), (0, 0))
        page.paste(light.getchannel(3), (light.width + 8, 0))
        page.resize((page.width // 2, page.height // 2), Image.LANCZOS).save(os.path.join(WORK, "beach_light_look.jpg"), quality=85)


if __name__ == "__main__":
    main()
