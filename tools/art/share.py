# The picture that a link to the game shows in a chat: the game's poster.
#
#   python tools/art/share.py
#
# writes public/brand/share.jpg from docs/brand/share-painting.jpg, a painting that is not in the public
# repository. It was made with AI picture tools from pictures of the game's own players, ball and arena, and
# from a layout that had the name on it in our own letters (block_letters.py), so that the ball could break
# through them. Then it was mended: ASSETS.md says how. The ATOSHI logo is never painted. It is laid on here, from brand.py, in its exact colours, on a
# tab that leans like the letters.
#
# The page's head (index.html) says how large the picture is and what is on it, and test/share.test.ts
# holds both to what the chat apps ask for. Plain Python with Pillow.
import math
import os

from PIL import Image, ImageDraw, ImageFilter, ImageFont

from block_letters import LEAN
from brand import tile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PAINTING = os.path.join(ROOT, "docs", "brand", "share-painting.jpg")
OUT = os.path.join(ROOT, "public", "brand", "share.jpg")
FONT = os.path.join(ROOT, "assets-src", "fonts", "barlowcondensed", "BarlowCondensed-Bold.ttf")

SIZE = (1200, 630)  # what a chat asks for
WHITE, GOLD = (255, 255, 255), (255, 203, 66)
PLATE, UNDER = (15, 6, 34), (6, 1, 18)  # the plate the name stands on, and the side of it
TOP = 30  # where the tab begins, in dots of the finished picture
FINE = 4  # it is drawn so many times larger than it is laid on


def word(text, high, colour, wide=None):
    """A word in leaning capitals so many dots high, spaced out until it is `wide`."""
    font = ImageFont.truetype(FONT, 100)
    font = ImageFont.truetype(FONT, round(100 * high / (font.getbbox("H")[3] - font.getbbox("H")[1])))
    top, foot = font.getbbox("H")[1], font.getbbox("H")[3]
    across = [font.getlength(letter) for letter in text]
    gap = 0.03 * font.size if wide is None else (wide - sum(across)) / (len(text) - 1)
    wide, high = math.ceil(sum(across) + gap * (len(text) - 1)), foot - top
    mask = Image.new("L", (wide + math.ceil(high * LEAN) + 4, high + 4), 0)
    x = 0
    for letter, step in zip(text, across):
        ImageDraw.Draw(mask).text((x, 2 - top), letter, font=font, fill=255)
        x += step + gap
    mask = mask.transform(mask.size, Image.AFFINE, (1, LEAN, -LEAN * (high + 2), 0, 1, 0), Image.BICUBIC)
    picture = Image.new("RGBA", mask.size, (*colour, 0))
    picture.putalpha(mask)
    return picture, wide, high


def tagged(picture):
    """The exact logo and ATOSHI PRESENTS, on a tab that comes in from the left edge and ends in a blade."""
    u = picture.width / SIZE[0] * FINE  # one dot of the finished picture
    high, mark = 70 * u, round(46 * u)
    first, wide, tall = word("ATOSHI", round(25 * u), WHITE)
    second, _, low = word("PRESENTS", round(16.5 * u), GOLD, wide)
    at = 32 * u + mark + 13 * u
    end = at + wide + 30 * u
    page = Image.new("RGBA", (picture.width * FINE // 2, round(120 * u)), (0, 0, 0, 0))
    for down, colour in ((6 * u, UNDER), (0, PLATE)):
        ImageDraw.Draw(page).polygon([(0, down), (end + 26 * u, down), (end - 2 * u, down + high), (0, down + high)], fill=(*colour, 255))
    logo, corners = tile(mark, 4).convert("RGBA"), Image.new("L", (2 * mark, 2 * mark), 0)
    ImageDraw.Draw(corners).rounded_rectangle((0, 0, 2 * mark - 1, 2 * mark - 1), 0.4 * mark, fill=255)
    logo.putalpha(corners.resize((mark, mark), Image.LANCZOS))
    page.alpha_composite(logo, (round(32 * u), round((high - mark) / 2)))
    begin = (high - tall - 6.5 * u - low) / 2
    page.alpha_composite(first, (round(at), round(begin) - 2))
    page.alpha_composite(second, (round(at), round(begin + tall + 6.5 * u) - 2))
    small = page.resize((page.width // FINE, page.height // FINE), Image.LANCZOS)
    picture.paste(small, (0, round(TOP * picture.width / SIZE[0])), small)
    return picture


if __name__ == "__main__":
    small = tagged(Image.open(PAINTING).convert("RGB")).resize(SIZE, Image.LANCZOS)
    small.filter(ImageFilter.UnsharpMask(0.7, 45, 2)).save(OUT, quality=88, optimize=True)
    print(f"public/brand/share.jpg: {SIZE[0]} x {SIZE[1]}, {os.path.getsize(OUT) / 1024:.0f} KB")
