# Two players and the ball between them: the picture on the button that leads to playing somebody else. The
# other two ways to play have the ball and the cup with the ball in it, so this one has a ball too, and all
# three stand in the same light.
#
#   python tools/art/rivals.py            the picture, under a minute
#   python tools/art/rivals.py --quick    small and rough, to look at
#
# writes public/brand/rivals.webp. The figures are drawn as numbers here, and the ball is the game's own from
# tools/art/ball.py. Plain Python with numpy and Pillow; Blender runs this same file for the middle part.
import math
import os
import subprocess
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
WORK = os.path.join(ROOT, "assets-src", "blender", "work", "rivals")
EDGE = (16, 6, 44)
HEIGHT = 264  # pixels: it is never shown higher than 72 of a page's, and a phone has three or so to each

# In metres, z up. A bust from the foot of its chest to the shoulders, as how far out and how high, and how much
# flatter it is from front to back. Then the neck, the head and the band round it.
BUST = ((0.104, 0.0), (0.116, 0.009), (0.122, 0.030), (0.124, 0.058), (0.121, 0.088), (0.111, 0.116), (0.092, 0.137), (0.068, 0.151), (0.053, 0.162), (0.049, 0.178), (0.049, 0.205))
FLAT = 0.74
HEAD = (0.087, 0.092, 0.100, 0.268)  # half its width, its depth and its height, and how high its middle is
BAND = (0.292, 0.036, 0.0062)  # how high, how broad, and how far it stands off the head
COLLAR = (0.070, 0.0085, 0.154)
# Where each stands, how far it is turned, how big it is, and its colours: skin and shirt in one, then the band.
FIGURES = (
    {"at": (-0.078, 0.0), "turn": 26, "big": 1.0, "body": "#ff2f7e", "band": "#ffffff"},
    {"at": (0.080, 0.090), "turn": -26, "big": 1.0, "body": "#19d3c5", "band": "#ffcb56"},
)
BALL = (0.083, (0.030, -0.165, 0.081))
SEAM = 4.2  # how far from the middle of a seam it is black, in millimetres: broader than on the real one, as it is seen small


# ---- inside Blender -----------------------------------------------------------------------------


def linear(colour):
    c = [int(colour[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (1.0,)


def build(quick):
    import bpy
    import numpy as np
    from mathutils import Vector

    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from common import reset_scene, use_gpu_cycles

    scene = reset_scene()
    print("[art] rendering on", use_gpu_cycles(scene, 48 if quick else 256))
    scene.view_settings.view_transform = "Standard"
    scene.render.film_transparent = True

    def paint(name, colour, rough=0.3, coat=1.0):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        face = m.node_tree.nodes["Principled BSDF"]
        face.inputs["Base Color"].default_value = linear(colour)
        face.inputs["Roughness"].default_value = rough
        face.inputs["Coat Weight"].default_value = coat
        face.inputs["Coat Roughness"].default_value = 0.08
        return m

    def thing(name, points, faces, material, to):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([tuple(p) for p in points], [], faces)
        mesh.update()
        mesh.shade_smooth()
        mesh.materials.append(material)
        ob = bpy.data.objects.new(name, mesh)
        scene.collection.objects.link(ob)
        ob.parent = to
        return ob

    def through(points, n):
        """A curve through all of the points."""
        p = np.array(points, dtype=float)
        p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
        out = []
        for t in np.linspace(0, len(points) - 1 - 1e-9, n):
            i, f = int(t), t - int(t)
            a, b, c, d = p[i : i + 4]
            out.append(0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f**3))
        return np.array(out)

    def round_(name, rings, material, to, around=128):
        """A skin over ovals that lie one above the other: half their width and depth, and how high each is."""
        turn = np.linspace(0, math.tau, around, endpoint=False)
        points = [(x * math.cos(a), y * math.sin(a), z) for x, y, z in rings for a in turn]
        n = len(rings)
        faces = [(i * around + j, i * around + (j + 1) % around, (i + 1) * around + (j + 1) % around, (i + 1) * around + j) for i in range(n - 1) for j in range(around)]
        return thing(name, points, faces, material, to)

    wide, deep, high, middle = HEAD

    def head(z, off=0.0):
        k = math.sqrt(max(0.0, 1 - ((z - middle) / high) ** 2))
        return wide * k + off, deep * k + off

    for i, f in enumerate(FIGURES):
        holder = bpy.data.objects.new(f"figure{i}", None)
        scene.collection.objects.link(holder)
        holder.location = (*f["at"], 0)
        holder.rotation_euler = (0, 0, math.radians(f["turn"]))
        holder.scale = (f["big"],) * 3
        body, band = paint(f"body{i}", f["body"]), paint(f"band{i}", f["band"], 0.45, 0.4)
        curve = through(BUST, 90)
        # As it goes up into the neck it gets round.
        flat = lambda z: FLAT + (1 - FLAT) * min(1, max(0, (z - 0.12) / 0.06)) ** 1.5
        round_("bust", [(0.0005, 0.0005, 0.0)] + [(x, x * flat(z), z) for x, z in curve], body, holder)
        round_("head", [(*head(z), z) for z in middle - high * np.cos(np.linspace(0.001, math.pi - 0.001, 80))], body, holder)
        at, broad, off = BAND
        soft = [(z, off * (1 - (2 * (z - at) / broad) ** 8)) for z in np.linspace(at - broad / 2, at + broad / 2, 40)]
        round_("band", [(*head(z, o), z) for z, o in soft], band, holder)
        r, thick, z = COLLAR
        turn = np.linspace(0, math.tau, 24, endpoint=False)
        round_("collar", [(r + thick * math.cos(a), (r + thick * math.cos(a)) * 0.9, z + thick * math.sin(a)) for a in [*turn, turn[0]]], band, holder)

    # The game's own ball, with every pebble and its seams.
    got = np.load(os.path.join(ROOT, "assets-src", "blender", "work", "ball", "bare.npz"))
    print("[art]", {k: got[k].shape for k in got.files})
    spots, quads = got["spots"].astype(float), got["quads"]

    def turned(x, y, z):
        x, y, z = (math.radians(a) for a in (x, y, z))
        rx = np.array([[1, 0, 0], [0, math.cos(x), -math.sin(x)], [0, math.sin(x), math.cos(x)]])
        ry = np.array([[math.cos(y), 0, math.sin(y)], [0, 1, 0], [-math.sin(y), 0, math.cos(y)]])
        rz = np.array([[math.cos(z), -math.sin(z), 0], [math.sin(z), math.cos(z), 0], [0, 0, 1]])
        return rx @ ry @ rz

    leather = paint("leather", "#e2621b", 0.5, 0.25)
    ball = thing("ball", (spots @ turned(20, -17, 58).T) * BALL[0] + np.array(BALL[1]), [tuple(q) for q in quads], leather, None)
    ball.data.materials.append(paint("rubber", "#1a0d12", 0.5, 0.2))
    in_seam = (got["gap"][quads].mean(1) < SEAM).astype(np.int32)
    ball.data.polygons.foreach_set("material_index", in_seam)

    centre = Vector((0, 0, 0.19))

    def aim(ob, at, to=centre):
        ob.location = at
        ob.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()

    def lamp(name, at, wide, high, power, colour):
        light = bpy.data.lights.new(name, "AREA")
        light.shape, light.energy, light.color = "RECTANGLE", power, linear(colour)[:3]
        light.size, light.size_y = wide, high
        ob = bpy.data.objects.new(name, light)
        scene.collection.objects.link(ob)
        aim(ob, at)

    # As round the cup (tools/art/cup.py), with less from the front: these are paint, not metal.
    lamp("key", (-0.95, -1.5, 1.25), 0.9, 0.7, 34, "#fff2dc")
    lamp("left strip", (-1.25, -0.75, 0.32), 0.16, 1.3, 9, "#ffffff")
    lamp("right strip", (1.2, -1.0, 0.36), 0.2, 1.1, 7, "#ffe2b8")
    lamp("pink", (1.05, 0.75, 0.15), 0.7, 1.5, 40, "#ff2a86")
    lamp("violet", (-1.05, 0.85, 0.1), 0.7, 1.5, 40, "#6a45ff")
    lamp("top", (0.1, 0.5, 1.6), 1.4, 0.6, 26, "#ffd88a")
    world = bpy.data.worlds.new("world")
    scene.world = world
    world.use_nodes = True
    sky = world.node_tree.nodes["Background"]
    sky.inputs["Color"].default_value = linear("#5a3aa8")
    sky.inputs["Strength"].default_value = 0.6

    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    scene.collection.objects.link(camera)
    camera.data.lens = 85
    aim(camera, (0, -1.72, 0.40), (0.003, 0, 0.186))
    scene.camera = camera
    scene.render.resolution_x, scene.render.resolution_y = (560, 480) if quick else (1400, 1200)
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode, scene.render.image_settings.color_depth = "RGBA", "8"
    scene.render.filepath = os.path.join(WORK, "rivals.png")
    bpy.ops.render.render(write_still=True)


# ---- the file -----------------------------------------------------------------------------------


def finish(quick):
    from PIL import Image, ImageFilter

    art = Image.open(os.path.join(WORK, "rivals.png")).convert("RGBA")
    k = art.width / 1400
    room = round(30 * k)
    wide = Image.new("RGBA", (art.width + 2 * room, art.height + 2 * room))
    wide.paste(art, (room, room))
    alpha = wide.getchannel("A")
    # A dark line round it, as round everything that stands out of a page, and a soft shadow under that.
    edge = alpha.filter(ImageFilter.MaxFilter(2 * round(6 * k) + 1)).filter(ImageFilter.GaussianBlur(2.4 * k))
    shadow = alpha.filter(ImageFilter.GaussianBlur(14 * k)).point(lambda v: int(v * 0.5))
    out = Image.new("RGBA", wide.size)
    for mask, down in ((shadow, round(12 * k)), (edge, 0)):
        layer = Image.new("RGBA", wide.size)
        layer.paste((*EDGE, 255), (0, down), mask)
        out = Image.alpha_composite(out, layer)
    out = Image.alpha_composite(out, wide)
    out = out.crop(out.getchannel("A").point(lambda v: 255 if v > 4 else 0).getbbox())
    out = out.resize((round(out.width * HEIGHT / out.height), HEIGHT), Image.LANCZOS)
    path = os.path.join(WORK, "look.png") if quick else os.path.join(ROOT, "public", "brand", "rivals.webp")
    out.save(path, **({} if quick else {"quality": 86, "alpha_quality": 88, "method": 6}))
    print(f"{os.path.relpath(path, ROOT)}: {out.width} x {out.height}, {os.path.getsize(path) / 1024:.1f} KB")


if __name__ == "__main__":
    if "bpy" in sys.modules:
        build("--quick" in sys.argv)
    else:
        rough = "--quick" in sys.argv
        os.makedirs(WORK, exist_ok=True)
        subprocess.run(["node", os.path.join(ROOT, "tools", "art", "blender.mjs"), "rivals.py", "--", *(["--quick"] if rough else [])], check=True, cwd=ROOT)
        finish(rough)
