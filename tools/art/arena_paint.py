# Pictures for the arena, made with numbers: the maple floor, the logo and the lettering laid on it,
# and what the screens round the court show. Also cuts the game's one web font down to what it needs.
# The court's own lines are not here. The game draws those itself (src/render/arenaFloor.ts),
# from the simulation's measurements, so they are sharp from any distance.
#
#   python tools/art/arena_paint.py [--look] [--only wood,marks,led,font]
#
# Plain Python with numpy, scipy and Pillow: no Blender needed.
import io
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import brand

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
FONTS = os.path.join(ROOT, "assets-src", "fonts")
OUT = os.path.join(ROOT, "public", "models")
LOOK = os.path.join(ROOT, "docs", "art")

ORANGE, NAVY, CREAM, TEAL = "#f8640f", "#10233a", "#f4f0e6", "#49c5c9"
STRIP = 0.057  # metres: the width of one strip of maple
STRIPS = 64
SIZE = 1024
TILE = STRIP * STRIPS  # metres to a repeat, each way


def to_linear(c):
    c = np.asarray(c, dtype=np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def to_srgb(c):
    c = np.clip(np.asarray(c, dtype=np.float32), 0.0, 1.0)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def rgb(text):
    return tuple(int(text[i : i + 2], 16) for i in (1, 3, 5))


def blur(a, sy, sx):
    """Soft blur that wraps round, `sy` pixels along the boards and `sx` across them."""
    fy, fx = np.fft.fftfreq(a.shape[0])[:, None], np.fft.rfftfreq(a.shape[1])[None, :]
    g = np.exp(-2 * np.pi**2 * ((sx * fx) ** 2 + (sy * fy) ** 2))
    return np.fft.irfft2(np.fft.rfft2(a) * g, s=a.shape)


def noise(rng, sy, sx):
    n = blur(rng.standard_normal((SIZE, SIZE)), sy, sx)
    return (n - n.mean()) / n.std()


def paint_wood(seed=3):
    """Strips of maple laid along the court, each cut into boards of its own colour and grain."""
    rng = np.random.default_rng(seed)
    wide = SIZE // STRIPS
    fine, long, figure, pores = noise(rng, 70, 0.7), noise(rng, 160, 1.6), noise(rng, 26, 3.4), noise(rng, 9, 0.6)
    y, x = np.mgrid[0:SIZE, 0:SIZE].astype(np.float32)
    tone = np.zeros((SIZE, SIZE), dtype=np.float32)
    warm = np.zeros_like(tone)
    seam = np.zeros_like(tone)
    for s in range(STRIPS):
        x0 = s * wide
        at = int(rng.integers(0, SIZE))
        end = at + SIZE
        while at < end:
            run = int(rng.uniform(0.32, 1.25) / TILE * SIZE)
            if end - at - run < 80:
                run = end - at
            rows = np.arange(at, at + run) % SIZE
            shift = int(rng.integers(0, SIZE))  # so the grain does not carry on across a joint
            block = np.ix_(rows, np.arange(x0, x0 + wide))
            grain = np.ix_((rows + shift) % SIZE, (np.arange(x0, x0 + wide) + shift * 7) % SIZE)
            body = rng.normal(0.0, 0.052)
            if rng.random() < 0.09:  # a piece of heartwood
                body -= rng.uniform(0.07, 0.15)
            local = 0.030 * fine[grain] + 0.022 * long[grain] + 0.020 * figure[grain]
            local += -0.05 * np.clip(pores[grain] - 1.5, 0, 1)
            if rng.random() < 0.4:  # flat-sawn: the rings show as long arches
                centre, bend, pitch = rng.uniform(-0.3, 1.3) * wide, rng.uniform(0.00006, 0.00025), rng.uniform(1.2, 2.4)
                along = np.arange(run, dtype=np.float32)[:, None] - run * rng.uniform(0.2, 0.8)
                across = np.arange(wide, dtype=np.float32)[None, :] - centre
                rings = np.abs(across) + bend * along**2
                local += 0.026 * np.sin(rings * pitch + 0.8 * figure[grain])
            tone[block] = body + local
            warm[block] = rng.normal(0.0, 0.5) + 0.25 * figure[grain]
            seam[rows[0], x0 : x0 + wide] = 1.0
            at += run
        seam[:, x0] = np.maximum(seam[:, x0], rng.uniform(0.55, 1.0))
    maple = to_linear(np.array(rgb("#d9a66b"), dtype=np.float32) / 255)
    red, yellow = np.array([1.05, 0.955, 0.88], dtype=np.float32), np.array([0.985, 1.02, 1.05], dtype=np.float32)
    k = np.clip(0.5 + 0.5 * warm, 0.0, 1.0)[:, :, None]
    picture = maple * (red * k + yellow * (1 - k)) * np.exp(1.35 * tone)[:, :, None]
    gap = np.maximum(seam, 0.35 * np.roll(seam, 1, axis=1))
    picture *= (1.0 - 0.46 * gap)[:, :, None]
    return np.clip(picture, 0.0, 1.0)


def face(size, weight=900):
    font = ImageFont.truetype(os.path.join(FONTS, "bigshoulders", "BigShoulders-VF.ttf"), size)
    values = []
    for axis in font.get_variation_axes():
        name = axis["name"].decode() if isinstance(axis["name"], bytes) else axis["name"]
        values.append(weight if "eight" in name else min(72, axis["maximum"]))
    font.set_variation_by_axes(values)
    return font


def word(text, high, spacing=0.02):
    """`text` as a white mask `high` pixels tall, with nothing round it."""
    font = face(int(high * 1.45))
    boxes, x = [], 0.0
    for c in text:
        boxes.append((c, x))
        x += font.getlength(c) + spacing * high
    pad = high
    image = Image.new("L", (int(x) + 2 * pad, 3 * high), 0)
    draw = ImageDraw.Draw(image)
    for c, at in boxes:
        draw.text((pad + at, pad), c, font=font, fill=255)
    cut = image.crop(image.getbbox())
    return cut.resize((max(1, round(cut.width * high / cut.height)), high), Image.LANCZOS)


def swell(mask, by):
    """The mask grown outwards by `by` pixels, with round corners."""
    from scipy.ndimage import distance_transform_edt

    a = np.asarray(mask, dtype=np.float32) / 255
    d = distance_transform_edt(a < 0.5)
    return Image.fromarray((np.clip(by + 0.5 - d, 0, 1) * 255).astype(np.uint8))


MARKS = 1024  # pixels each way
REACH = 3  # pixels from an edge to full black or white: see brand.edges
WORDS = ("ATOSHI", "ARENA")  # the rows of the green part, from the top
WORD_HIGH = 0.58  # the height of the letters, as a share of their row


def paint_marks():
    """What is laid on the floor and on the pads, as masks the game can draw sharp at any size. Red is
    the mark of the logo, in its square. Green is two words, one above the other, each in the middle
    of its row. The colours are the game's to give (src/render/logo.ts)."""
    fine = 4
    big = MARKS * fine
    red = brand.edges(brand.mark(big, 1), REACH, fine)
    page = Image.new("L", (big, big), 0)
    row = big // len(WORDS)
    for i, text in enumerate(WORDS):
        ink = word(text, round(row * WORD_HIGH), spacing=0.05)
        assert ink.width < big - 8 * REACH * fine, f"{text} is too wide for its row"
        page.paste(ink, ((big - ink.width) // 2, row * i + (row - ink.height) // 2))
        print(f"[art] {text}: {ink.width / ink.height:.3f} times as wide as it is tall")
    return Image.merge("RGB", (red, brand.edges(page, REACH, fine), Image.new("L", red.size, 0)))


# ---- the screens ----------------------------------------------------------------------------

# The two teams' own strips are painted in the game, when it is known who plays: src/render/clubStrips.ts
LED_ROWS = ("brand", "noise", "defence", "ribbon", "late")
LED_W, LED_H = 2048, 128  # one strip: 14.4 m of screen, 0.9 m tall
WHITE = brand.text(brand.WHITE)  # the logo's own, a hair on the cool side


def panel(im, x0, x1, fill, lean=28):
    """A length of strip in one colour, or in a picture of its own, with leaning ends."""
    fine = 4
    mask = Image.new("L", (im.width * fine, LED_H * fine), 0)
    ImageDraw.Draw(mask).polygon([(x * fine, y * fine) for x, y in ((x0 + lean, 0), (x1 + lean, 0), (x1 - lean, LED_H), (x0 - lean, LED_H))], fill=255)
    mask = mask.reduce(fine)
    page = Image.new("RGB", im.size, rgb(fill) if isinstance(fill, str) else 0)
    if not isinstance(fill, str):
        page.paste(fill, (round(x0 - lean), 0))
    im.paste(page, (0, 0), mask)


def badge(size):
    """The whole logo as a small tile with its corners taken off, and the mask to lay it with."""
    fine = 4
    mask = Image.new("L", (size * fine, size * fine), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size * fine - 1, size * fine - 1), radius=size * fine * 0.2, fill=255)
    return brand.tile(size), mask.reduce(fine)


def paint_strip(kind):
    """One strip, which joins up with itself end to end."""
    im = Image.new("RGB", (LED_W, LED_H), rgb(NAVY))
    d = ImageDraw.Draw(im)
    mid = LED_H / 2

    def put(mask, colour, x, image=im):
        image.paste(Image.new("RGB", mask.size, rgb(colour)), (round(x - mask.width / 2), round(mid - mask.height / 2)), mask)

    def chevrons(colour, step, thick, lean=52, start=0, end=LED_W):
        fine = 4
        mask = Image.new("L", (LED_W * fine, LED_H * fine), 0)
        pen = ImageDraw.Draw(mask)
        for x in range(start, end, step):
            pen.polygon([(px * fine, py * fine) for px, py in ((x, 0), (x + thick, 0), (x + thick + lean, mid), (x + thick, LED_H), (x, LED_H), (x + lean, mid))], fill=255)
        im.paste(Image.new("RGB", im.size, rgb(colour)), (0, 0), mask.reduce(fine))

    deep = "#0a1626"
    if kind == "brand":
        # Three lengths. The first is the logo itself made long: its own ground with its white mark. The others carry it as a tile.
        looks = []
        for back, ink, text in (("logo", WHITE, "ATOSHI"), (NAVY, WHITE, "ATOSHI ARENA"), (CREAM, NAVY, "BLOCKCOURT")):
            size, gap = (124, 14) if back == "logo" else (100, 30)
            looks.append((back, ink, word(text, 74, 0.06), size, gap))
        # the room left over is shared out evenly at their ends
        held = [size + gap + mask.width for _, _, mask, size, gap in looks]
        room = (LED_W - sum(held)) / len(looks)
        page = Image.new("RGB", (LED_W * 2, LED_H))  # twice round, so what crosses the join is whole
        starts, x = [], 0.0
        for i in range(2 * len(looks)):
            back, length = looks[i % len(looks)][0], held[i % len(looks)] + room
            starts.append(x + room / 2)
            fill = Image.fromarray(np.round(brand.ground(round(length) + 60, LED_H)).astype(np.uint8)) if back == "logo" else back
            panel(page, x, x + length, fill)
            x += length
        for i in range(2 * len(looks)):
            back, ink, mask, size, gap = looks[i % len(looks)]
            x = starts[i]
            if back == "logo":
                put(brand.mark(size), WHITE, x + size / 2, page)
            else:
                tile, corners = badge(size)
                page.paste(tile, (round(x), round(mid - size / 2)), corners)
            put(mask, ink, x + size + gap + mask.width / 2, page)
        im = Image.new("RGB", (LED_W, LED_H))
        im.paste(page.crop((LED_W // 2, 0, LED_W // 2 + LED_W, LED_H)), (0, 0))
        im = Image.fromarray(np.roll(np.asarray(im), LED_W // 2, axis=1))
        d = ImageDraw.Draw(im)
    elif kind in ("noise", "defence", "late"):
        back, stripe, ink, text = {
            "noise": (deep, ORANGE, CREAM, "MAKE SOME NOISE"),
            "defence": (NAVY, TEAL, CREAM, "DEFENCE"),
            "late": ("#5a0f12", "#ff4a2a", CREAM, "FINAL SECONDS"),
        }[kind]
        im.paste(rgb(back), (0, 0, LED_W, LED_H))
        repeat = 2048 if len(text) > 9 else 1024
        mask = word(text, 88, 0.05)
        for x in range(0, LED_W, repeat):
            room = (repeat - mask.width) // 2 - 48
            chevrons(stripe, 80, 32, 36, x + 12, x + room - 60)
            chevrons(stripe, 80, 32, 36, x + repeat - room, x + repeat - 60)
            put(mask, ink, x + repeat / 2)
    elif kind == "ribbon":
        im.paste(rgb(deep), (0, 0, LED_W, LED_H))
        d.rectangle((0, LED_H - 18, LED_W, LED_H - 10), fill=rgb(ORANGE))
        mask, (tile, corners) = word("ATOSHI", 58, 0.12), badge(82)
        for i in range(3):
            left = round((i + 0.5) * LED_W / 3 - (tile.width + 26 + mask.width) / 2)
            im.paste(tile, (left, round(mid - tile.height / 2) - 6), corners)
            im.paste(Image.new("RGB", mask.size, rgb(WHITE)), (left + tile.width + 26, round(mid - mask.height / 2) - 6), mask)
    # a dark edge, so that no strip runs into the next when the picture is shrunk
    d.rectangle((0, 0, LED_W, 4), fill=(4, 6, 10))
    d.rectangle((0, LED_H - 5, LED_W, LED_H), fill=(4, 6, 10))
    return im


def paint_screens():
    sheet = Image.new("RGB", (LED_W, LED_H * len(LED_ROWS)))
    for i, kind in enumerate(LED_ROWS):
        sheet.paste(paint_strip(kind), (0, i * LED_H))
    return sheet


# ---- the font -------------------------------------------------------------------------------


LETTERS = list(range(0x20, 0x7F)) + [0xA0, 0xA9, 0xB7, 0x2013, 0x2018, 0x2019, 0x201C, 0x201D, 0x2026, 0xD7]


def cut_font(source, name, pins):
    """A font (SIL Open Font Licence) with only the weights and the letters the game sets."""
    from fontTools import subset
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer

    font = TTFont(os.path.join(FONTS, source))
    if pins:
        axes = {a.axisTag: a.maxValue for a in font["fvar"].axes}
        pins = {tag: (min(at, axes[tag]) if isinstance(at, int) else at) for tag, at in pins.items() if tag in axes}
        held = io.BytesIO()
        instancer.instantiateVariableFont(font, pins).save(held)
        held.seek(0)
        font = TTFont(held)  # read afresh: the cutter trips over tables the pinning has left half done
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["kern", "tnum", "lnum", "ccmp", "liga"]
    cutter = subset.Subsetter(options)
    cutter.populate(unicodes=LETTERS)
    cutter.subset(font)
    folder = os.path.join(ROOT, "public", "fonts")
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, f"{name}.woff2")
    font.flavor = "woff2"
    font.save(path)
    return os.path.getsize(path) // 1024


def cut_fonts():
    """Big Shoulders at its heaviest weights for names, numbers and buttons. Barlow Condensed for sentences."""
    print("[art] big shoulders", cut_font(os.path.join("bigshoulders", "BigShoulders-VF.ttf"), "bigshoulders", {"wght": (600, 900), "opsz": 72}), "KB")
    print("[art] barlow condensed", cut_font(os.path.join("barlowcondensed", "BarlowCondensed-SemiBold.ttf"), "barlowcondensed", None), "KB")


def main():
    os.makedirs(OUT, exist_ok=True)
    # how each is made, and how hard it is squeezed: masks are kept exactly as they are
    makers = {
        "wood": (lambda: Image.fromarray(np.round(to_srgb(paint_wood()) * 255).astype(np.uint8)), {"quality": 80}),
        "marks": (paint_marks, {"lossless": True, "quality": 100}),
        "led": (paint_screens, {"quality": 88}),
    }
    only = sys.argv[sys.argv.index("--only") + 1].split(",") if "--only" in sys.argv else [*makers, "font"]
    for name in only:
        if name == "font":
            cut_fonts()
            continue
        make, how = makers[name]
        path = os.path.join(OUT, f"arena_{name}.webp")
        make().save(path, method=6, **how)
        print(f"[art] arena_{name}.webp", os.path.getsize(path) // 1024, "KB")
    print("[art] a repeat of the wood is", round(TILE, 3), "m")
    if "--look" in sys.argv:
        wood, marks, screens = (Image.open(os.path.join(OUT, f"arena_{name}.webp")) for name in makers)
        sheet = Image.new("RGB", (2048, 1024 + 1024), (90, 90, 90))
        sheet.paste(wood, (0, 0))
        sheet.paste(marks, (1024, 0))
        sheet.paste(screens, (0, 1024))
        sheet.save(os.path.join(LOOK, "arena_pictures.jpg"), quality=90)


if __name__ == "__main__":
    main()
