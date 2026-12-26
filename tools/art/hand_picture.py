# The picture of the pointing hand as the page shows it: cut out, with a dark edge and a soft shadow of
# its own, so that it stands out on a pale floor and on a dark one. Run after hand.py.
#
# writes public/brand/hand.webp and says where in it the fingertip is, for src/ui/tour.css
import os

import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SOURCE = os.path.join(ROOT, "assets-src", "blender", "work", "hand.png")
OUT = os.path.join(ROOT, "public", "brand", "hand.webp")
HEIGHT = 420
EDGE = (22, 8, 66)

hand = Image.open(SOURCE).convert("RGBA")
room = 26
wide = Image.new("RGBA", (hand.width + room * 2, hand.height + room * 2))
wide.paste(hand, (room, room))
alpha = wide.getchannel("A")
# A line round it, and under that a shadow that lies a little lower.
edge = alpha.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(2))
shadow = alpha.filter(ImageFilter.GaussianBlur(11)).point(lambda v: int(v * 0.55))
under = Image.new("RGBA", wide.size)
under.paste((*EDGE, 255), (0, 10), shadow)
line = Image.new("RGBA", wide.size)
line.paste((*EDGE, 255), (0, 0), edge.point(lambda v: int(v * 0.92)))
out = Image.alpha_composite(Image.alpha_composite(under, line), wide)
out = out.crop(out.getchannel("A").point(lambda v: 255 if v > 4 else 0).getbbox())
scale = HEIGHT / out.height
out = out.resize((round(out.width * scale), HEIGHT), Image.LANCZOS)
out.save(OUT, "WEBP", quality=88, alpha_quality=90, method=6)
a = np.asarray(out.getchannel("A"))
light = np.asarray(out.convert("RGB")).sum(axis=2) * (a > 200)
rows = np.nonzero((light > 420).sum(axis=1) > 4)[0]
top = rows[0]
xs = np.nonzero(light[top + 6] > 420)[0]
print(f"{out.width} x {out.height}, {os.path.getsize(OUT) / 1024:.1f} KB, fingertip at {xs.mean() / out.width:.1%} across and {top / out.height:.1%} down")
