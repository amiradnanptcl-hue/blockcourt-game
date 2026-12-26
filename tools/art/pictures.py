# Step 2e of the art pipeline: the pictures the game loads, put together from the bakes of
# texture.py. Ordinary Python, not Blender: it needs numpy, scipy and Pillow.
#
#   python tools/art/pictures.py
#
# Writes, in public/models:
#   athlete.webp      the colour of everything but the kit, with its soft shadows. The kit is there as its light and dark
#                     alone: the game dyes it in the colours of whichever team it is (src/levels/teams.ts, src/render/shirt.ts).
#                     Alpha is solid but for the parts of a shoe that keep the colour they are painted
#   athlete_kit.webp  where those colours go. Red: the trim. Green: the trim and the piping beside it. What is neither is
#                     cloth. Each is half way up on the edge itself, so that the game can draw it sharp from any distance
#   athlete_lie.webp  red and green: which way the surface leans
import os

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import binary_dilation, distance_transform_edt, gaussian_filter

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WORK = os.path.join(ROOT, "assets-src", "blender", "work")
MODELS = os.path.join(ROOT, "public", "models")
# The shoes are baked twice, with the trim in two colours: what differs is trim.
KITS = {"home": ("#f2efe8", "#f8640f", "#16324f"), "away": ("#16324f", "#49c5c9", "#f2efe8")}
CLOTH = ("Vest", "Shorts")
SHADE = 0.72  # how strongly the baked shadowing darkens the colour
REACH = 3  # dots of the finished picture from an edge to full black or white: as the strips of letters have it (arena_paint.py)
PAST = 7  # how many dots a colour goes on past the end of its cloth. The game reads between dots, and a seam that ended in black showed as a line of dashes
KEPT = 0.75  # alpha on the parts of a shoe that keep the colour they are painted: still solid to the game, which cuts at a half


def to_linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def to_srgb(c):
    c = np.clip(c, 0.0, 1.0)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def baked(name):
    with np.load(os.path.join(WORK, f"baked_{name}.npz")) as found:
        return {key: found[key].astype(np.float32) / 65535 for key in found.files}


def covered(corners, size):
    """Which dots of a square of `size` these triangles of the atlas cover. The first row is the bottom one, as Blender has it."""
    image = Image.new("1", (size, size))
    draw = ImageDraw.Draw(image)
    for triangle in corners * size - 0.5:
        draw.polygon([tuple(p) for p in triangle], fill=1)
    return np.array(image, dtype=np.float32)


def halve(a):
    return (a[0::2, 0::2] + a[1::2, 0::2] + a[0::2, 1::2] + a[1::2, 1::2]) / 4


def spread(picture, known):
    """Fills the unused parts of the atlas from the islands beside them. A phone draws a far player
    from a shrunken copy of the texture, and there empty black would creep in along every seam."""
    nearest = distance_transform_edt(~known, return_distances=False, return_indices=True)
    return picture[nearest[0], nearest[1]]


def save(picture, path, **options):
    """`picture` has its first row at the bottom. Files have it at the top."""
    image = Image.fromarray((np.clip(picture[::-1], 0.0, 1.0) * 255 + 0.5).astype(np.uint8))
    image.save(path, **options)
    if path.endswith(".webp"):
        print(f"[art] {os.path.relpath(path, ROOT)} {os.path.getsize(path) / 1024:.0f} KB")


def linear(colour):
    return to_linear(np.array([int(colour[i : i + 2], 16) for i in (1, 3, 5)]) / 255)


def field(inside, known):
    """A mask from which its edge can be drawn sharp at any size: half way up on the edge itself, and all the way to black or
    white REACH dots from it. Past the end of its cloth a colour goes on as it was."""
    inside = spread(inside, known)
    d = distance_transform_edt(inside) - distance_transform_edt(~inside)
    d = gaussian_filter(np.where(d > 0, d - 0.5, d + 0.5), 1.0)  # the bake's edges go in steps of a dot
    return np.clip(0.5 + halve(d) / (4 * REACH), 0.0, 1.0)


def main():
    with np.load(os.path.join(WORK, "atlas.npz")) as atlas:
        corners, zone, zones = atlas["corners"], atlas["zone"], list(atlas["zones"])
    lie, colour, shade = baked("lie"), baked("colour"), baked("shade")["shade"]
    size = len(lie["lie"])
    part_of = lambda *names: covered(corners[np.isin(zone, [zones.index(name) for name in names])], size)
    used = part_of(*zones)
    cloth, shoes = part_of(*CLOTH) > 0, part_of("Shoes") > 0
    part = halve(used)
    known = part > 0

    def shrink(picture):
        picture = picture if picture.ndim == 3 else picture[:, :, None]
        return spread(halve(picture * used[:, :, None]) / np.maximum(part, 1e-6)[:, :, None], known)

    normal = shrink(lie["lie"] * 2.0 - 1.0)
    normal /= np.maximum(np.linalg.norm(normal, axis=2, keepdims=True), 1e-6)
    save(normal * 0.5 + 0.5, os.path.join(WORK, "athlete_normal.png"))
    save(np.dstack([normal[:, :, :2] * 0.5 + 0.5, np.zeros(known.shape)]), os.path.join(MODELS, "athlete_lie.webp"), quality=90, method=6)

    def mended(kit):
        """One bake in linear light. What it missed is left in the pink it was cleared to: that is filled from beside it."""
        red, green, blue = np.moveaxis(colour[kit], 2, 0)
        missed = binary_dilation((red > 0.6) & (green < 0.3) & (blue > 0.6), iterations=2)  # and the dots beside, half painted
        return to_linear(spread(colour[kit], ~missed))

    # where the team's colours go. On the cloth that was baked as how far inside its lines each dot lies, on shoes and socks it is what differs
    home, away = mended("home"), mended("away")
    dyes = [linear(KITS[kit][1]) for kit in KITS]
    apart = dyes[0] - dyes[1]
    touch = np.clip(((home - away) @ apart) / (apart @ apart), 0.0, 1.0)
    on_shoe = field(shoes & (touch > 0.5), shoes)
    lines = halve(spread(colour["marks"][:, :, :2], cloth & (colour["marks"][:, :, 2] < 0.5)))
    away_from = lambda part: distance_transform_edt(~(halve(part.astype(np.float32)) > 0))
    from_cloth, from_shoe = away_from(cloth), away_from(shoes)
    kit = np.where((from_cloth <= from_shoe)[:, :, None], lines, on_shoe[:, :, None])
    kit = np.dstack([kit, np.zeros(known.shape)])
    kit[np.minimum(from_cloth, from_shoe) > PAST] = 0.0
    save(kit, os.path.join(MODELS, "athlete_kit.webp"), lossless=True, quality=100, method=6)

    # the kit itself is left white. On a shoe, what was trim takes the light and dark of the leather beside it
    light = np.where(cloth[:, :, None], 1.0, home)
    light = np.where((shoes & (touch > 0.02))[:, :, None], spread(home, shoes & (touch <= 0.02)), light)
    dark = 1.0 - SHADE * (1.0 - spread(shade[:, :, None], known) ** 1.15)
    lit = to_srgb(shrink(light) * dark)
    # the uppers are painted in pure greys and nothing else on a shoe is: soles are cream, laces white, the rest coloured
    red, green, blue = np.moveaxis(colour["home"], 2, 0)
    plain = (np.abs(red - green) < 0.012) & (np.abs(green - blue) < 0.012) & (red < 0.975)
    solid = shrink(np.where(shoes & ~plain, KEPT, 1.0))
    save(np.dstack([lit, solid]), os.path.join(WORK, "athlete.png"))
    save(np.dstack([lit, solid]), os.path.join(MODELS, "athlete.webp"), quality=88, method=6, exact=True)


if __name__ == "__main__":
    main()
