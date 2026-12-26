# The cup of a championship: a ring with its net, cast in metal, and a ball that sits in it and never
# falls through. It stands on two steps of violet lacquer with the ATOSHI logo let into the upper one.
# There are three, in bronze, silver and gold.
#
#   python tools/art/cup.py            the pictures, about two minutes
#   python tools/art/cup.py --quick    small and rough, to look at
#   python tools/art/cup.py --weekly   the Weekly Cup alone: the same net and ring in pink, without handles, and a ball of gold in it
#
# writes public/brand/cup_bronze.webp, cup_silver.webp and cup_gold.webp for the pages (or cup_weekly.webp), and
# public/models/cup_metal.webp, which is how each of the three metals takes the light in the hall: a
# picture of a polished ball of it, and the logo beside them. The cup in the hall itself is built from
# the same numbers in src/render/trophy.ts. Plain Python with numpy and Pillow; Blender runs this same
# file for the middle part.
import math
import os
import subprocess
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
WORK = os.path.join(ROOT, "assets-src", "blender", "work", "cup")
BADGE = os.path.join(WORK, "badge.png")

# In metres, z up. As in src/render/trophy.ts.
LACQUER = (((0.108, 0.0), (0.108, 0.040)), ((0.088, 0.050), (0.088, 0.118)))
BANDS = (((0.100, 0.040), (0.100, 0.050)), ((0.080, 0.118), (0.080, 0.128)))
FOOT = ((0.072, 0.128), (0.069, 0.133), (0.058, 0.139), (0.044, 0.147), (0.034, 0.158), (0.028, 0.172), (0.0255, 0.186), (0.027, 0.196))
KNOB = (0.0265, 0.0075, 0.196)
NET = {"foot": 0.196, "top": 0.390, "waist": 0.024, "wide": 0.092, "bend": 1.7, "strands": 9, "turns": 2.5, "thick": (0.0052, 0.0038)}
RING = (0.116, 0.0088, 0.390)
BALL = (0.101, 0.427)
HANDLE = ((0.116, 0.388), (0.150, 0.404), (0.184, 0.386), (0.190, 0.342), (0.162, 0.301), (0.120, 0.275), (0.084, 0.259), (0.058, 0.244))
HANDLE_THICK = (0.0086, 0.0058)
LOGO = (0.0275, 0.084)  # how far it reaches from its middle, and how high that is

METALS = {
    "bronze": ("#c06a35", 0.24),
    "silver": ("#dfe5ee", 0.15),
    "gold": ("#ffcb56", 0.15),
}


#: The Weekly Cup: the metal of the net and the foot, and that of the ball.
WEEKLY = (("#ff4a97", 0.17), METALS["gold"])


def net_at(t):
    return NET["waist"] + NET["wide"] * (1 - (1 - t) ** NET["bend"])


# ---- inside Blender -----------------------------------------------------------------------------


def linear(colour):
    c = [int(colour[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (1.0,)


def build(quick, weekly=False):
    import bpy
    import numpy as np
    from mathutils import Vector

    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from common import reset_scene, use_gpu_cycles

    scene = reset_scene()
    print("[art] rendering on", use_gpu_cycles(scene, 48 if quick else 256))
    scene.view_settings.view_transform = "Standard"
    scene.render.film_transparent = True
    scene.cycles.max_bounces = 8
    scene.cycles.glossy_bounces = 6

    metal = bpy.data.materials.new("metal")
    metal.use_nodes = True
    shine = metal.node_tree.nodes["Principled BSDF"]
    shine.inputs["Metallic"].default_value = 1.0
    other = metal.copy()
    if weekly:
        for material, (colour, rough) in zip((metal, other), WEEKLY):
            face = material.node_tree.nodes["Principled BSDF"]
            face.inputs["Base Color"].default_value = linear(colour)
            face.inputs["Roughness"].default_value = rough
    lacquer = bpy.data.materials.new("lacquer")
    lacquer.use_nodes = True
    paint = lacquer.node_tree.nodes["Principled BSDF"]
    paint.inputs["Base Color"].default_value = linear("#2a0f86")
    paint.inputs["Roughness"].default_value = 0.28
    paint.inputs["Coat Weight"].default_value = 1.0
    paint.inputs["Coat Roughness"].default_value = 0.06

    cup = []

    def thing(name, points, faces, material, smooth=True):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([tuple(p) for p in points], [], faces)
        mesh.update()
        if smooth:
            mesh.shade_smooth()
        mesh.materials.append(material)
        ob = bpy.data.objects.new(name, mesh)
        scene.collection.objects.link(ob)
        cup.append(ob)
        return ob

    def rows(grid, closed_a, closed_b):
        """Faces between the rows of a grid of points."""
        a, b = grid
        return [(i * b + j, ((i + 1) % a) * b + j, ((i + 1) % a) * b + (j + 1) % b, i * b + (j + 1) % b) for i in range(a if closed_a else a - 1) for j in range(b if closed_b else b - 1)]

    def tube(name, path, thick, sides=20, closed=False, flat=None):
        """A rod along a path. `flat` is the way out of the plane the path lies in, if it lies in one."""
        path = np.array(path, dtype=float)
        n = len(path)
        ahead = np.roll(path, -1, 0) - np.roll(path, 1, 0) if closed else np.gradient(path, axis=0)
        ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
        side = np.cross(ahead, (0, 0, 1.0)) if flat is None else np.tile(np.array(flat, dtype=float), (n, 1))
        side /= np.linalg.norm(side, axis=1, keepdims=True)
        over = np.cross(side, ahead)
        r = np.linspace(thick[0], thick[1], n)[:, None]
        points = [path + r * (math.cos(a) * side + math.sin(a) * over) for a in np.linspace(0, math.tau, sides, endpoint=False)]
        points = np.stack(points, 1).reshape(-1, 3)
        return thing(name, points, rows((n, sides), closed, True), metal)

    def lathe(name, profile, material, around=160, bevel=0.0):
        points = [(r * math.cos(a), r * math.sin(a), z) for r, z in profile for a in np.linspace(0, math.tau, around, endpoint=False)]
        ob = thing(name, points, rows((len(profile), around), False, True), material)
        return ob

    def drum(name, low, high, material, bevel):
        """A flat round step with soft edges, closed over the top."""
        r, z0, z1 = low[0], low[1], high[1]
        soft = [(r - bevel + bevel * math.sin(a), z1 - bevel + bevel * math.cos(a)) for a in np.linspace(0, math.pi / 2, 8)]
        return lathe(name, [(0.0005, z1)] + soft + [(r, z0 + bevel * 0.4), (r - bevel * 0.4, z0)], material)

    for i, (low, high) in enumerate(LACQUER):
        drum(f"lacquer{i}", low, high, lacquer, 0.006)
    for i, (low, high) in enumerate(BANDS):
        drum(f"band{i}", low, high, metal, 0.0032)

    # A curve through the corners of the foot and the handles.
    def through(points, n):
        p = np.array(points, dtype=float)
        p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
        out = []
        for t in np.linspace(0, len(points) - 1 - 1e-9, n):
            i, f = int(t), t - int(t)
            a, b, c, d = p[i : i + 4]
            out.append(0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f**3))
        return np.array(out)

    lathe("foot", through(FOOT, 60)[::-1], metal)

    def circle(radius, z, n=200):
        return [(radius * math.cos(a), radius * math.sin(a), z) for a in np.linspace(0, math.tau, n, endpoint=False)]

    tube("knob", circle(KNOB[0], KNOB[2]), (KNOB[1], KNOB[1]), 28, True)
    tube("ring", circle(RING[0], RING[2]), (RING[1], RING[1]), 32, True)
    each = math.tau / NET["strands"]
    for k in range(NET["strands"]):
        for way in (1, -1):
            path = []
            for t in np.linspace(0, 1, 70):
                a = k * each + way * each * NET["turns"] * t
                # One goes over and the other under where they cross.
                r = net_at(t) + way * 0.0016 * math.sin(math.pi * min(1, 4 * t) / 2)
                path.append((r * math.cos(a), r * math.sin(a), NET["foot"] + (NET["top"] - NET["foot"]) * t))
            tube(f"strand{k}{way}", path, NET["thick"], 14)
    for way in () if weekly else (1, -1):
        tube(f"handle{way}", [(way * x, 0, z) for x, z in through(HANDLE, 90)], HANDLE_THICK, 22, flat=(0, 1, 0))

    # The ball, from the game's own, with every pebble (tools/art/ball.py).
    got = np.load(os.path.join(ROOT, "assets-src", "blender", "work", "ball", "bare.npz"))
    spots, quads = got["spots"].astype(float), got["quads"]
    lean = math.radians(-17)
    turn = np.array([[math.cos(lean), 0, math.sin(lean)], [0, 1, 0], [-math.sin(lean), 0, math.cos(lean)]])
    nod = math.radians(20)
    turn = np.array([[1, 0, 0], [0, math.cos(nod), -math.sin(nod)], [0, math.sin(nod), math.cos(nod)]]) @ turn
    about = math.radians(58)
    turn = turn @ np.array([[math.cos(about), -math.sin(about), 0], [math.sin(about), math.cos(about), 0], [0, 0, 1]])
    ball = thing("ball", (spots @ turn.T) * BALL[0] + (0, 0, BALL[1]), [tuple(q) for q in quads], other if weekly else metal)
    del ball

    # The logo, let into the upper step.
    badge = bpy.data.materials.new("badge")
    badge.use_nodes = True
    nodes, link = badge.node_tree.nodes, badge.node_tree.links.new
    face = nodes["Principled BSDF"]
    image = nodes.new("ShaderNodeTexImage")
    image.image = bpy.data.images.load(BADGE)
    image.extension = "CLIP"
    # Its colours are its own whatever the lamps are doing: nearly all of what is seen of it is given off, not lit.
    dim = nodes.new("ShaderNodeVectorMath")
    dim.operation = "SCALE"
    dim.inputs["Scale"].default_value = 0.16
    link(image.outputs["Color"], dim.inputs[0])
    link(dim.outputs["Vector"], face.inputs["Base Color"])
    link(image.outputs["Color"], face.inputs["Emission Color"])
    face.inputs["Emission Strength"].default_value = 0.88
    link(image.outputs["Alpha"], face.inputs["Alpha"])
    face.inputs["Roughness"].default_value = 0.3
    face.inputs["Coat Weight"].default_value = 0.35
    n = 24
    reach, high = LOGO
    r = LACQUER[1][0][0] + 0.0006
    points, uv = [], []
    for i in range(n + 1):
        for j in range(n + 1):
            u, v = i / n * 2 - 1, j / n * 2 - 1
            a = u * reach / r - math.pi / 2
            points.append((r * math.cos(a), r * math.sin(a), high + v * reach))
            uv.append((i / n, j / n))
    logo = thing("logo", points, rows((n + 1, n + 1), False, False), badge)
    layer = logo.data.uv_layers.new(name="uv")
    for loop in logo.data.loops:
        layer.data[loop.index].uv = uv[loop.vertex_index]
    # A thin ring of the metal round it.
    around = []
    for a in np.linspace(0, math.tau, 90, endpoint=False):
        b = math.cos(a) * reach * 1.03 / r - math.pi / 2
        around.append((r * math.cos(b), r * math.sin(b), high + math.sin(a) * reach * 1.03))
    tube("frame", around, (0.0021, 0.0021), 12, True, flat=(0, 1, 0))

    holder = bpy.data.objects.new("cup", None)
    scene.collection.objects.link(holder)
    for ob in cup:
        ob.parent = holder
    holder.rotation_euler = (0, 0, math.radians(13))

    middle = Vector((0, 0, 0.262))

    def aim(ob, at, to=middle):
        ob.location = at
        ob.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()

    lamps = []

    def lamp(name, at, wide, high, power, colour, to=middle):
        light = bpy.data.lights.new(name, "AREA")
        light.shape, light.energy, light.color = "RECTANGLE", power, linear(colour)[:3]
        light.size, light.size_y = wide, high
        ob = bpy.data.objects.new(name, light)
        scene.collection.objects.link(ob)
        aim(ob, at, to)
        lamps.append(ob)

    lamp("key", (-0.95, -1.5, 1.25), 0.9, 0.7, 40, "#fff2dc")
    lamp("left strip", (-1.25, -0.75, 0.32), 0.16, 1.3, 13, "#ffffff")
    lamp("right strip", (1.2, -1.0, 0.36), 0.2, 1.1, 13, "#ffe2b8")
    lamp("pink", (1.05, 0.75, 0.15), 0.7, 1.5, 46, "#ff2a86")
    lamp("violet", (-1.05, 0.85, 0.1), 0.7, 1.5, 46, "#6a45ff")
    lamp("top", (0.1, 0.5, 1.6), 1.4, 0.6, 30, "#ffd88a")
    lamp("floor", (0.1, -0.9, -0.7), 1.4, 0.8, 8, "#ffa040")
    world = bpy.data.worlds.new("world")
    scene.world = world
    world.use_nodes = True
    nodes, link = world.node_tree.nodes, world.node_tree.links.new
    sky = nodes["Background"]
    # What the metal has to look at between the lamps: warm overhead and violet below.
    where, split, ramp = nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeSeparateXYZ"), nodes.new("ShaderNodeValToRGB")
    link(where.outputs["Generated"], split.inputs["Vector"])
    link(split.outputs["Z"], ramp.inputs["Fac"])
    ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = linear("#1a0a4a"), linear("#ffe6c0")
    ramp.color_ramp.elements.new(0.45).color = linear("#4a2aa0")
    ramp.color_ramp.elements.new(0.62).color = linear("#c08a6a")
    link(ramp.outputs["Color"], sky.inputs["Color"])
    sky.inputs["Strength"].default_value = 0.55

    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    scene.collection.objects.link(camera)
    camera.data.lens = 85
    aim(camera, (0, -1.72, 0.50), (0, 0, 0.258))
    scene.camera = camera

    scene.render.resolution_x, scene.render.resolution_y = (420, 560) if quick else (1050, 1400)
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode, scene.render.image_settings.color_depth = "RGBA", "8"
    scene.render.use_persistent_data = True

    if weekly:
        scene.render.filepath = os.path.join(WORK, "cup_weekly.png")
        bpy.ops.render.render(write_still=True)
        return

    def set_metal(name):
        colour, rough = METALS[name]
        shine.inputs["Base Color"].default_value = linear(colour)
        shine.inputs["Roughness"].default_value = rough

    for name in ("gold",) if quick else METALS:
        set_metal(name)
        scene.render.filepath = os.path.join(WORK, f"cup_{name}.png")
        bpy.ops.render.render(write_still=True)
        print("[art]", name, flush=True)

    # How each metal takes the hall's light: a polished ball of it, seen from straight ahead.
    for ob in cup:
        bpy.data.objects.remove(ob)
    scene.render.use_persistent_data = False
    a, b = 64, 128
    points = [(0.1 * math.sin(p) * math.cos(q), 0.1 * math.sin(p) * math.sin(q), 0.1 * math.cos(p) + middle.z) for p in np.linspace(0, math.pi, a + 1) for q in np.linspace(0, math.tau, b, endpoint=False)]
    probe = thing("probe", points, rows((a + 1, b), False, True), metal)
    probe.data.flip_normals()
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 0.2
    aim(camera, (0, -1.7, middle.z), middle)
    scene.render.film_transparent = False
    scene.render.resolution_x = scene.render.resolution_y = 256
    for name in METALS:
        set_metal(name)
        # A little rough: in the hall it is small, and every bright spot would sparkle.
        shine.inputs["Roughness"].default_value = 0.3
        scene.render.filepath = os.path.join(WORK, f"probe_{name}.png")
        bpy.ops.render.render(write_still=True)


# ---- the files ----------------------------------------------------------------------------------


def disc():
    """The logo cut round."""
    import numpy as np
    from PIL import Image

    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import brand

    size = 512
    square = np.asarray(brand.tile(size)).astype(np.float32)
    yy, xx = np.mgrid[0:size, 0:size] + 0.5
    round_ = np.clip(size / 2 - 2 - np.hypot(xx - size / 2, yy - size / 2) + 0.5, 0, 1)
    return Image.fromarray(np.dstack([square, round_ * 255]).astype(np.uint8))


HEIGHT = 520
EDGE = (22, 8, 66)


def finish(quick, weekly=False):
    from PIL import Image, ImageFilter

    for name in ("weekly",) if weekly else ("gold",) if quick else METALS:
        cup = Image.open(os.path.join(WORK, f"cup_{name}.png")).convert("RGBA")
        room = 30
        wide = Image.new("RGBA", (cup.width + 2 * room, cup.height + 2 * room))
        wide.paste(cup, (room, room))
        alpha = wide.getchannel("A")
        # A dark line round it, as round everything that stands out of a page, and a soft shadow under that.
        edge = alpha.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(2))
        shadow = alpha.filter(ImageFilter.GaussianBlur(14)).point(lambda v: int(v * 0.5))
        out = Image.new("RGBA", wide.size)
        under = Image.new("RGBA", wide.size)
        under.paste((*EDGE, 255), (0, 12), shadow)
        line = Image.new("RGBA", wide.size)
        line.paste((*EDGE, 255), (0, 0), edge.point(lambda v: int(v * 0.9)))
        out = Image.alpha_composite(Image.alpha_composite(Image.alpha_composite(out, under), line), wide)
        out = out.crop(out.getchannel("A").point(lambda v: 255 if v > 4 else 0).getbbox())
        out = out.resize((round(out.width * HEIGHT / out.height), HEIGHT), Image.LANCZOS)
        if quick:
            out.save(os.path.join(WORK, "look.png"))
            continue
        path = os.path.join(ROOT, "public", "brand", f"cup_{name}.webp")
        out.save(path, "WEBP", quality=86, alpha_quality=88, method=6)
        print(f"public/brand/cup_{name}.webp: {out.width} x {out.height}, {os.path.getsize(path) / 1024:.1f} KB")
    if weekly:
        return
    each = 128
    sheet = Image.new("RGB", (each * 4, each))
    for i, name in enumerate(METALS):
        sheet.paste(Image.open(os.path.join(WORK, f"probe_{name}.png")).convert("RGB").resize((each, each), Image.LANCZOS), (each * i, 0))
    logo = Image.open(BADGE).resize((each, each), Image.LANCZOS)
    sheet.paste((42, 15, 134), (each * 3, 0, each * 4, each))
    sheet.paste(logo, (each * 3, 0), logo)
    path = os.path.join(WORK, "metal.webp") if quick else os.path.join(ROOT, "public", "models", "cup_metal.webp")
    sheet.save(path, "WEBP", quality=90, method=6)
    print(f"{os.path.basename(path)}: {os.path.getsize(path) / 1024:.1f} KB")


if __name__ == "__main__":
    if "bpy" in sys.modules:
        build("--quick" in sys.argv, "--weekly" in sys.argv)
    else:
        rough, weekly = "--quick" in sys.argv, "--weekly" in sys.argv
        os.makedirs(WORK, exist_ok=True)
        disc().save(BADGE)
        subprocess.run(["node", os.path.join(ROOT, "tools", "art", "blender.mjs"), "cup.py", "--", *[a for a in ("--quick", "--weekly") if a in sys.argv]], check=True, cwd=ROOT)
        finish(rough, weekly)
