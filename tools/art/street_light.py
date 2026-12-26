# Turns the light that street_set.py worked out into the two pictures the game reads, as
# beach_light.py does for the beach, and in the same way.
#
#   python tools/art/street_light.py [--look]
#
# street_light.webp   the light on all that stands round the court: grey is the sun, how solid it is the sky.
# street_shade.webp   the same for the ground, seen from above. The ground near the court is drawn finer
#                     than what is further off: see SHADE in src/render/streetPlan.ts.
import os
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

from beach_light import LOOK, MOST, WORK, save, smooth

baked = lambda name: np.load(os.path.join(WORK, f"street_{name}.npy"))


def main():
    sun, sky = baked("light_sun"), baked("light_sky")
    patches = np.load(os.path.join(WORK, "street_patches.npy"))
    there = sky > 0
    root = lambda v: np.sqrt(np.clip(v, 0, MOST) / MOST)
    light = save("street_light.webp", root(smooth(sun, there, patches)), root(smooth(sky, there, patches)), 82)

    shade, open_ = baked("shade_sun"), baked("shade_sky")
    # what is never seen, under the houses, says nothing
    full, wide = np.percentile(shade[shade > 0], 99), np.percentile(open_[open_ > 0], 99)
    print(f"open ground gets {full:.3f} of the sun and {wide:.2f} of the sky")
    ground = save("street_shade.webp", np.clip(gaussian_filter(shade, 0.7) / full, 0, 1), np.clip(0.06 + 0.94 * gaussian_filter(open_, 1.8) / wide, 0, 1), 82)

    if "--look" in sys.argv:
        page = Image.new("L", (ground.width * 2 + 8, ground.height), 60)
        page.paste(ground.getchannel(0), (0, 0))
        page.paste(ground.getchannel(3), (ground.width + 8, 0))
        page.resize((page.width * 2 // 3, page.height * 2 // 3), Image.LANCZOS).save(os.path.join(LOOK, "street_shade.jpg"), quality=85)
        page = Image.new("L", (light.width * 2 + 8, light.height), 60)
        page.paste(light.getchannel(0), (0, 0))
        page.paste(light.getchannel(3), (light.width + 8, 0))
        page.resize((page.width // 2, page.height // 2), Image.LANCZOS).save(os.path.join(WORK, "street_light_look.jpg"), quality=85)


if __name__ == "__main__":
    main()
