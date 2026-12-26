# What the season is shown with: the badges of the league's five divisions, and the coin and the bolt that stand
# for ATOS and for force. A badge is a heavy shield cast in its division's metal, with a ball in the middle of it.
# From one division to the next it grows: a bar under the ball, wings, a star over them, and at last a crown.
#
#   python tools/art/badges.py            the pictures, about two minutes
#   python tools/art/badges.py --quick    small and rough, to look at
#
# writes public/brand/badges.webp, five across from Bronze to Legend, and public/brand/rewards.webp, the coin
# and the bolt. Plain Python with numpy and Pillow; Blender runs this same file for the middle part.
import math
import os
import subprocess
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
WORK = os.path.join(ROOT, "assets-src", "blender", "work", "badges")
LOGO = os.path.join(WORK, "logo.png")

# The metal, how rough it is, the enamel behind the ball, the metal of the wings, and that of the ball and the crown.
DIVISIONS = {
    "bronze": ("#c4682f", 0.26, "#4a16b0", "#c4682f", "#c4682f"),
    "silver": ("#e3e9f3", 0.17, "#1f49d8", "#e3e9f3", "#e3e9f3"),
    "gold": ("#ffc53d", 0.16, "#5a21ff", "#ffc53d", "#ffc53d"),
    "platinum": ("#7ff0ea", 0.13, "#0a5aa8", "#c4f7f6", "#c4f7f6"),
    "legend": ("#ff3f95", 0.15, "#4a08c8", "#ff4f9d", "#ffc53d"),
}
THINGS = ("coin", "bolt")

# Outlines, half of each, from the middle of the top to the middle of the foot. Metres, x out and z up.
SHIELD = ((0.0, 0.106), (0.034, 0.092), (0.086, 0.104), (0.100, 0.060), (0.092, -0.022), (0.054, -0.084), (0.0, -0.124))
BALL = 0.0655
# How large each is taken: the first are smaller in the hand, but not so small that they are lost on a page.
LARGE = (1.24, 1.20, 1.10, 1.0, 1.0)


def shrink(points, by):
    """The same outline further in by `by`, each side moved straight inwards."""
    whole = list(points) + [(-x, z) for x, z in points[-2:0:-1]]
    n = len(whole)
    lines = []
    for i in range(n):
        (x0, z0), (x1, z1) = whole[i], whole[(i + 1) % n]
        dx, dz = x1 - x0, z1 - z0
        long = math.hypot(dx, dz)
        nx, nz = -dz / long, dx / long
        if nx * (x0 + x1) / 2 + nz * (z0 + z1) / 2 > 0:
            nx, nz = -nx, -nz
        lines.append(((x0 + nx * by, z0 + nz * by), (dx, dz)))
    out = []
    for i in range(n):
        (px, pz), (dx, dz) = lines[i - 1]
        (qx, qz), (ex, ez) = lines[i]
        det = dx * ez - dz * ex
        t = ((qx - px) * ez - (qz - pz) * ex) / det
        out.append((px + dx * t, pz + dz * t))
    return out


def whole(points):
    return list(points) + [(-x, z) for x, z in points[-2:0:-1]]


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
    print("[art] rendering on", use_gpu_cycles(scene, 40 if quick else 200))
    scene.view_settings.view_transform = "Standard"
    scene.render.film_transparent = True
    scene.cycles.max_bounces = 7
    scene.cycles.glossy_bounces = 5

    def paint(name, colour, rough, metallic=1.0, coat=0.0, glow=0.0):
        material = bpy.data.materials.new(name)
        material.use_nodes = True
        node = material.node_tree.nodes["Principled BSDF"]
        node.inputs["Base Color"].default_value = linear(colour)
        node.inputs["Metallic"].default_value = metallic
        node.inputs["Roughness"].default_value = rough
        node.inputs["Coat Weight"].default_value = coat
        node.inputs["Coat Roughness"].default_value = 0.06
        if glow:
            node.inputs["Emission Color"].default_value = linear(colour)
            node.inputs["Emission Strength"].default_value = glow
        return material

    holder = bpy.data.objects.new("holder", None)
    scene.collection.objects.link(holder)
    made = []

    def keep(ob):
        ob.parent = holder
        made.append(ob)
        return ob

    def slab(name, outlines, material, thick, bevel, at=(0, 0, 0), turn=0.0, mirror=1):
        """A flat shape as thick as you like with soft edges. The second outline and those after it are holes."""
        curve = bpy.data.curves.new(name, "CURVE")
        curve.dimensions, curve.fill_mode = "2D", "BOTH"
        curve.extrude, curve.bevel_depth, curve.bevel_resolution = max(thick / 2 - bevel, 0.0001), bevel, 4
        curve.offset = -bevel
        for outline in outlines:
            line = curve.splines.new("POLY")
            line.points.add(len(outline) - 1)
            for p, (x, z) in zip(line.points, outline):
                p.co = (x * mirror, z, 0, 1)
            line.use_cyclic_u = True
        ob = bpy.data.objects.new(name, curve)
        curve.materials.append(material)
        scene.collection.objects.link(ob)
        ob.rotation_euler = (math.pi / 2, turn, 0)
        ob.location = at
        return keep(ob)

    def ball(name, radius, metal, dark, at):
        """Seams cut into a polished ball: the same seams as the game's own (src/render/ballSkin.ts)."""
        a, b = 300, 600
        theta, phi = np.meshgrid(np.linspace(0, math.pi, a + 1), np.linspace(0, math.tau, b, endpoint=False), indexing="ij")
        d = np.stack([np.sin(theta) * np.cos(phi), np.cos(theta), np.sin(theta) * np.sin(phi)], -1).reshape(-1, 3)
        x, y, z = d.T
        bow = np.sqrt(0.36**2 + 0.5 * y * y)
        off = bow - np.abs(x)
        sx, sy = -np.sign(x), 0.5 * y / bow
        out = sx * x + sy * y
        slope = np.sqrt((sx - out * x) ** 2 + (sy - out * y) ** 2 + (out * z) ** 2)
        gap = np.minimum(np.minimum(np.abs(x), np.abs(y)), np.abs(off) / np.maximum(slope, 1e-6))
        wide = 0.040
        sunk = 1 - 0.045 * np.clip(1.6 - gap / wide, 0, 1)
        points = d * (radius * sunk)[:, None]
        lean, nod = math.radians(-24), math.radians(12)
        points = points @ np.array([[math.cos(lean), -math.sin(lean), 0], [math.sin(lean), math.cos(lean), 0], [0, 0, 1]]).T
        about = math.radians(24)
        points = points @ np.array([[math.cos(about), 0, math.sin(about)], [0, 1, 0], [-math.sin(about), 0, math.cos(about)]]).T
        points = points @ np.array([[1, 0, 0], [0, math.cos(nod), -math.sin(nod)], [0, math.sin(nod), math.cos(nod)]]).T
        # The ball's own y is up, and it faces +z. Here up is z, and what looks at it is on -y.
        points = np.stack([points[:, 0], -points[:, 2], points[:, 1]], -1)
        faces = [(i * b + j, i * b + (j + 1) % b, (i + 1) * b + (j + 1) % b, (i + 1) * b + j) for i in range(a) for j in range(b)]
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([tuple(p) for p in points], [], faces)
        mesh.update()
        mesh.shade_smooth()
        mesh.materials.append(metal)
        mesh.materials.append(dark)
        g = gap.reshape(a + 1, b)
        mid = (g[:-1] + g[1:] + np.roll(g[:-1], -1, 1) + np.roll(g[1:], -1, 1)) / 4
        mesh.polygons.foreach_set("material_index", (mid.reshape(-1) < wide).astype(np.int32))
        ob = bpy.data.objects.new(name, mesh)
        ob.location = at
        scene.collection.objects.link(ob)
        return keep(ob)

    def star(points, outer, inner, turn=math.pi / 2):
        return [((outer if k % 2 == 0 else inner) * math.cos(turn + math.pi * k / points), (outer if k % 2 == 0 else inner) * math.sin(turn + math.pi * k / points)) for k in range(2 * points)]

    def feather(long, wide):
        """A blade that points up, its root at the origin: straight along its upper side, and cut off slantwise at its tip."""
        return [(-wide * 0.5, 0), (wide * 0.42, 0), (wide * 0.62, long * 0.66), (wide * 0.18, long), (-wide * 0.56, long * 0.80)]

    def badge(rank, metal, rough, enamel, wing, trimmed):
        body, field = paint("body", metal, rough), paint("field", enamel, 0.55, 0.0, 0.12, 0.3)
        dark, trim, plume = paint("dark", "#1a0a3c", 0.5, 0.0), paint("trim", trimmed, rough + 0.03), paint("wing", wing, rough + 0.10)
        outer = whole(SHIELD)
        slab("back", [outer], body, 0.020, 0.004, (0, 0.010, 0))
        slab("field", [shrink(SHIELD, 0.013)], field, 0.010, 0.002, (0, 0.002, 0))
        slab("frame", [outer, shrink(SHIELD, 0.0180)], body, 0.026, 0.0062, (0, -0.007, 0))
        ball("ball", BALL, trim, dark, (0, -0.010, 0.012))
        # Under the ball, bars like those on a sleeve.
        for k in range(min(rank, 2)):
            z = -0.070 - 0.0165 * k
            half = 0.036 - 0.013 * k
            slab(f"bar{k}", [[(0, z - 0.013), (half, z + 0.006), (half, z + 0.016), (0, z - 0.002), (-half, z + 0.016), (-half, z + 0.006)]], trim, 0.016, 0.0026, (0, -0.012, 0))
        # The wings: longer and more of them the higher it is.
        feathers = {0: 0, 1: 1, 2: 2, 3: 3, 4: 4}[rank]
        for side in (1, -1):
            for k in range(feathers):
                long = (0.058, 0.080, 0.098, 0.112)[rank - 1] * (1 - 0.17 * k)
                angle = 34 + 21 * k
                slab(f"wing{side}{k}", [feather(long, 0.032)], plume, 0.013, 0.003, (side * (0.077 + 0.002 * k), 0.012 + 0.004 * k, 0.052 - 0.031 * k), math.radians(angle) * side, side)
        if rank == 2:
            slab("star", [star(5, 0.034, 0.0165)], body, 0.018, 0.0040, (0, -0.004, 0.128))
        if rank >= 3:
            high = 0.030 if rank == 3 else 0.040
            w = 0.040 if rank == 3 else 0.050
            crown = [(-w * 0.80, 0), (w * 0.80, 0), (w * 1.02, high * 0.95), (w * 0.46, high * 0.52), (0, high * 1.32), (-w * 0.46, high * 0.52), (-w * 1.02, high * 0.95)]
            top = 0.104
            slab("crown", [crown], trim, 0.018, 0.0034, (0, -0.004, top))
            gem = paint("gem", "#ff2a86" if rank == 4 else "#35d6da", 0.12, 0.0, 1.0, 0.5)
            for x, z, r in ((0, high * 1.42, 0.0068), (w * 1.05, high * 1.06, 0.0056), (-w * 1.05, high * 1.06, 0.0056)):
                bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=32, ring_count=20, location=(x, -0.006, top + z))
                gemstone = bpy.context.object
                bpy.ops.object.shade_smooth()
                gemstone.data.materials.append(gem)
                keep(gemstone)

    def coin():
        gold, deep = paint("gold", "#ffb02e", 0.2), paint("deep", "#ff7a14", 0.34, 0.6)
        n = 120
        ring = lambda r: [(r * math.cos(math.tau * k / n), r * math.sin(math.tau * k / n)) for k in range(n)]
        teeth = [((0.110 if k % 2 else 0.1065) * math.cos(math.tau * k / 144), (0.110 if k % 2 else 0.1065) * math.sin(math.tau * k / 144)) for k in range(144)]
        slab("edge", [teeth], gold, 0.024, 0.0016)
        slab("rim", [ring(0.1065), ring(0.090)], gold, 0.031, 0.0045)
        slab("face", [ring(0.092)], deep, 0.024, 0.001)
        face = bpy.data.materials.new("logo")
        face.use_nodes = True
        nodes, link = face.node_tree.nodes, face.node_tree.links.new
        node = nodes["Principled BSDF"]
        image = nodes.new("ShaderNodeTexImage")
        image.image = bpy.data.images.load(LOGO)
        image.extension = "CLIP"
        # Its colours are its own whatever the lamps are doing, as on the cups.
        dim = nodes.new("ShaderNodeVectorMath")
        dim.operation = "SCALE"
        dim.inputs["Scale"].default_value = 0.2
        link(image.outputs["Color"], dim.inputs[0])
        link(dim.outputs["Vector"], node.inputs["Base Color"])
        link(image.outputs["Color"], node.inputs["Emission Color"])
        node.inputs["Emission Strength"].default_value = 0.84
        node.inputs["Roughness"].default_value = 0.6
        node.inputs["Specular IOR Level"].default_value = 0.2
        link(image.outputs["Alpha"], node.inputs["Alpha"])
        r = 0.089
        mesh = bpy.data.meshes.new("logo")
        mesh.from_pydata([(-r, 0, -r), (r, 0, -r), (r, 0, r), (-r, 0, r)], [], [(0, 1, 2, 3)])
        layer = mesh.uv_layers.new(name="uv")
        for loop, uv in zip(layer.data, ((0, 0), (1, 0), (1, 1), (0, 1))):
            loop.uv = uv
        mesh.materials.append(face)
        ob = bpy.data.objects.new("logo", mesh)
        ob.location = (0, -0.0126, 0)
        scene.collection.objects.link(ob)
        keep(ob)

    def bolt():
        light, edge = paint("light", "#19dfe0", 0.42, 0.3, 0.15, 0.42), paint("edge", "#e9fdff", 0.14)
        shape = [(0.014, 0.112), (-0.074, -0.020), (-0.012, -0.020), (-0.036, -0.116), (0.076, 0.030), (0.014, 0.030), (0.058, 0.112)]
        slab("bolt", [shape], light, 0.040, 0.0075, (0, -0.004, 0))
        slab("behind", [grown(shape, 0.0085)], edge, 0.026, 0.005, (0, 0.004, 0))

    def grown(shape, by):
        """An outline of any shape, further out by `by`."""
        n = len(shape)
        area = sum(shape[i][0] * shape[(i + 1) % n][1] - shape[(i + 1) % n][0] * shape[i][1] for i in range(n))
        sign = 1 if area > 0 else -1
        lines = []
        for i in range(n):
            (x0, z0), (x1, z1) = shape[i], shape[(i + 1) % n]
            dx, dz = x1 - x0, z1 - z0
            long = math.hypot(dx, dz)
            lines.append(((x0 + sign * dz / long * by, z0 - sign * dx / long * by), (dx, dz)))
        out = []
        for i in range(n):
            (px, pz), (dx, dz) = lines[i - 1]
            (qx, qz), (ex, ez) = lines[i]
            det = dx * ez - dz * ex
            t = ((qx - px) * ez - (qz - pz) * ex) / det
            out.append((px + dx * t, pz + dz * t))
        return out

    def aim(ob, at, to=(0, 0, 0)):
        ob.location = at
        ob.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()

    def lamp(name, at, wide, high, power, colour):
        light = bpy.data.lights.new(name, "AREA")
        light.shape, light.energy, light.color = "RECTANGLE", power, linear(colour)[:3]
        light.size, light.size_y = wide, high
        ob = bpy.data.objects.new(name, light)
        scene.collection.objects.link(ob)
        aim(ob, at)

    # As for the cups (cup.py): a warm lamp high on the left, a bright strip on either side for the metal to look
    # at, and pink and violet from behind.
    lamp("key", (-0.70, -1.15, 1.0), 0.8, 0.6, 24, "#fff2dc")
    lamp("left strip", (-1.0, -0.7, 0.10), 0.14, 1.1, 9, "#ffffff")
    lamp("right strip", (1.0, -0.8, 0.12), 0.18, 1.0, 9, "#ffe2b8")
    lamp("pink", (0.85, 0.6, -0.1), 0.6, 1.2, 26, "#ff2a86")
    lamp("violet", (-0.85, 0.65, -0.1), 0.6, 1.2, 26, "#6a45ff")
    lamp("top", (0.1, 0.2, 1.3), 1.2, 0.5, 20, "#ffe0a0")
    lamp("floor", (0.05, -0.85, -0.75), 1.3, 0.5, 11, "#ffb060")
    # And one that the flat faces see: high enough that they darken towards the foot.
    lamp("front", (0.62, -1.02, 0.52), 1.0, 0.55, 15, "#fff6e6")
    world = bpy.data.worlds.new("world")
    scene.world = world
    world.use_nodes = True
    nodes, link = world.node_tree.nodes, world.node_tree.links.new
    sky = nodes["Background"]
    where, split, ramp = nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeSeparateXYZ"), nodes.new("ShaderNodeValToRGB")
    link(where.outputs["Generated"], split.inputs["Vector"])
    link(split.outputs["Z"], ramp.inputs["Fac"])
    ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = linear("#1a0a4a"), linear("#fff0d8")
    ramp.color_ramp.elements.new(0.45).color = linear("#5a3ab8")
    ramp.color_ramp.elements.new(0.60).color = linear("#d8a88a")
    link(ramp.outputs["Color"], sky.inputs["Color"])
    sky.inputs["Strength"].default_value = 0.62

    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    scene.collection.objects.link(camera)
    camera.data.lens = 100
    scene.camera = camera
    side = 260 if quick else 720
    scene.render.resolution_x = scene.render.resolution_y = side
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode, scene.render.image_settings.color_depth = "RGBA", "8"

    wanted = [a for a in sys.argv if a in DIVISIONS or a in THINGS] or [*DIVISIONS, *THINGS]
    for name in wanted:
        for ob in made:
            bpy.data.objects.remove(ob)
        made.clear()
        if name in DIVISIONS:
            badge(list(DIVISIONS).index(name), *DIVISIONS[name])
            holder.rotation_euler = (math.radians(-7), 0, math.radians(15))
            holder.scale = (LARGE[list(DIVISIONS).index(name)],) * 3
            aim(camera, (0, -1.0, 0.09), (0, 0, (0.0, 0.0, 0.016, 0.014, 0.014)[list(DIVISIONS).index(name)]))
        else:
            {"coin": coin, "bolt": bolt}[name]()
            holder.rotation_euler = (math.radians(-10), math.radians(-8), math.radians(30 if name == "coin" else 24))
            holder.scale = (1, 1, 1)
            aim(camera, (0, -1.02, 0.08), (0, 0, 0))
        scene.render.filepath = os.path.join(WORK, f"{name}.png")
        bpy.ops.render.render(write_still=True)
        print("[art]", name, flush=True)


# ---- the files ----------------------------------------------------------------------------------

EACH = 256
EDGE = (22, 8, 66)


def stood_out(picture):
    """With a dark line round it, as round everything that stands out of a page, and a soft shadow under that."""
    from PIL import Image, ImageFilter

    scale = picture.width / 720
    odd = lambda n: max(3, round(n * scale) | 1)
    alpha = picture.getchannel("A")
    edge = alpha.filter(ImageFilter.MaxFilter(odd(11))).filter(ImageFilter.GaussianBlur(2.4 * scale))
    shadow = alpha.filter(ImageFilter.GaussianBlur(12 * scale)).point(lambda v: int(v * 0.5))
    under, line = Image.new("RGBA", picture.size), Image.new("RGBA", picture.size)
    under.paste((*EDGE, 255), (0, round(11 * scale)), shadow)
    line.paste((*EDGE, 255), (0, 0), edge.point(lambda v: int(v * 0.92)))
    return Image.alpha_composite(Image.alpha_composite(under, line), picture)


def finish(quick):
    from PIL import Image

    for out, names in (("badges", list(DIVISIONS)), ("rewards", THINGS)):
        sheet = Image.new("RGBA", (EACH * len(names), EACH))
        for i, name in enumerate(names):
            path = os.path.join(WORK, f"{name}.png")
            if os.path.exists(path):
                sheet.paste(stood_out(Image.open(path).convert("RGBA")).resize((EACH, EACH), Image.LANCZOS), (EACH * i, 0))
        if quick:
            ground = Image.new("RGBA", sheet.size, (62, 30, 160, 255))
            Image.alpha_composite(ground, sheet).convert("RGB").save(os.path.join(WORK, f"look_{out}.png"))
            continue
        path = os.path.join(ROOT, "public", "brand", f"{out}.webp")
        sheet.save(path, "WEBP", quality=86, alpha_quality=90, method=6)
        print(f"public/brand/{out}.webp: {sheet.width} x {sheet.height}, {os.path.getsize(path) / 1024:.1f} KB")


if __name__ == "__main__":
    if "bpy" in sys.modules:
        build("--quick" in sys.argv)
    else:
        rough = "--quick" in sys.argv
        os.makedirs(WORK, exist_ok=True)
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        from cup import disc

        disc().save(LOGO)
        only = [a for a in sys.argv[1:] if a in DIVISIONS or a in THINGS]
        if "--again" not in sys.argv:
            subprocess.run(["node", os.path.join(ROOT, "tools", "art", "blender.mjs"), "badges.py", "--", *(["--quick"] if rough else []), *only], check=True, cwd=ROOT)
        finish(rough)
