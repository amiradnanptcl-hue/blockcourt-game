# The ball the pages show: the game's own ball (src/render/ballSkin.ts, the same seams and the same
# prints), built as a real object. Every pebble of the leather stands up, the seams are cut into it,
# and the ATOSHI logo is a smooth badge stamped into the panel with its mark standing proud. It is
# lit with one warm lamp from above and two hot ones from behind, in the colours of the name.
#
#   python tools/art/ball.py              every picture, about twelve minutes
#   python tools/art/ball.py --look 0 15  two frames of the turn, to look at (assets-src/blender/work/ball)
#   python tools/art/ball.py --still shoot  one of the two at rest, about a minute
#   python tools/art/ball.py --pack       the pictures again from the frames that were kept
#
# writes to public/brand: ball.webp, the ball at rest with the logo to the front; shoot.webp, the same
# ball from the side with the seams and no logo, which is the button that shoots it; and spin.webp, a
# sheet of the half turn that the loading screen plays. The two halves of the ball are the same, so
# half a turn goes round for ever. The ball at rest also goes into index.html itself, very small, to be
# there before any of these. Plain Python with numpy, scipy and Pillow; Blender runs this same file for
# the middle part.
import base64
import io
import math
import os
import re
import subprocess
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
WORK = os.path.join(ROOT, "assets-src", "blender", "work", "ball")
MESH = os.path.join(WORK, "mesh.npz")
BARE = os.path.join(WORK, "bare.npz")
BADGE = os.path.join(WORK, "badge.png")
RELIEF = os.path.join(WORK, "relief.png")
BRAND = os.path.join(ROOT, "public", "brand")

# As in src/render/ballSkin.ts, in metres. The ball faces +z with y up.
RADIUS = 0.12
SIDE, BEND = 0.36, 0.5
PRINTS = (((0.262, 0.56, 0.786), 0.050, False), ((0.9, 0.43, 0.0), 0.086, True))

GRID = 380  # corners along each side of the six faces the ball is made from
PEBBLES = 30000
PEBBLE_HIGH = 0.00040
SEAM_DEEP = 0.0027
SEAM_HALF = 0.0029

# The turn: this many frames, ACROSS to a row. It is slow while the logo faces the page, which is while the
# ball hangs at the top of its bounce, and quick while the ball is down at the floor.
FRAMES, ACROSS = 30, 6
LINGER = 0.74
SIZE = 416  # pixels each way
# The ball at rest: the file, how far round it is, pixels each way, and which ball. The one on the button that
# shoots has a word across it, so it carries no logo for the word to cover.
STILLS = (("ball", 0, 480, MESH), ("shoot", 90, 288, BARE))


def turned(frame):
    """How far round the ball is at a frame, in degrees."""
    t = frame / FRAMES
    return 180 * (t - LINGER * math.sin(2 * math.pi * t) / (2 * math.pi))


# ---- the shape ----------------------------------------------------------------------------------


def step(a, b, x):
    import numpy as np

    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def shape(printed):
    """Every corner of the surface: where it is, and what is there."""
    import numpy as np
    from PIL import Image
    from scipy.ndimage import gaussian_filter
    from scipy.spatial import cKDTree

    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import brand

    os.makedirs(WORK, exist_ok=True)
    # Six square grids blown up round. The tangent keeps the squares nearly the same size all over.
    k = np.tan(np.linspace(-1, 1, GRID) * math.pi / 4)
    u, v = np.meshgrid(k, k, indexing="ij")
    one = np.ones_like(u)
    faces = [(one, u, v), (-one, v, u), (v, one, u), (u, -one, v), (u, v, one), (v, u, -one)]
    d = np.concatenate([np.stack(f, 2).reshape(-1, 3) for f in faces])
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    i, j = np.meshgrid(np.arange(GRID - 1), np.arange(GRID - 1), indexing="ij")
    a = (i * GRID + j).reshape(-1)
    quad = np.stack([a, a + GRID, a + GRID + 1, a + 1], 1)
    quads = np.concatenate([quad + n * GRID * GRID for n in range(6)])
    # The faces share the corners along their edges, or the light would show where they meet.
    _, first, same = np.unique(np.round(d * 1e6).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    d, quads = d[first], same.reshape(-1)[quads]

    x, y, z = d.T
    bow = np.sqrt(SIDE * SIDE + BEND * y * y)
    off = bow - np.abs(x)
    sx, sy = -np.sign(x), BEND * y / bow
    out = sx * x + sy * y
    slope = np.sqrt((sx - out * x) ** 2 + (sy - out * y) ** 2 + (out * z) ** 2)
    gap = np.minimum(np.minimum(np.abs(x), np.abs(y)), np.abs(off) / np.maximum(slope, 1e-6)) * RADIUS

    # The print: every panel but the lower ones at the sides, by turning the ball until it is the one it is given for.
    at = np.full((len(d), 2), -9.0)
    wide = np.ones(len(d))
    for middle, across, end in PRINTS if printed else ():
        q = d.copy()
        on = (off < 0) == end
        flip = (q[:, 0] if end else q[:, 2]) < 0
        q[flip] *= (-1, 1, -1)
        if not end:
            flip = q[:, 1] < 0
            q[flip] *= (-1, -1, 1)
        m = np.array(middle) / np.linalg.norm(middle)
        up = np.array([0, 1, 0]) - m * m[1]
        up /= np.linalg.norm(up)
        flat = np.stack([q @ np.cross(up, m), q @ up], 1) * RADIUS / np.maximum(q @ m, 0.2)[:, None]
        on &= (q @ m) > 0.5
        at[on], wide[on] = flat[on], across
    far = np.hypot(*at.T)
    badge = 1 - step(-0.0012, 0.0004, far - wide / 2)

    # Pebbles, spread evenly and then shaken until no two are close: the grain runs no particular way.
    n = np.arange(PEBBLES) + 0.5
    turn = np.pi * (1 + 5**0.5) * n
    c = 1 - 2 * n / PEBBLES
    s = np.sqrt(1 - c * c)
    rng = np.random.default_rng(7)
    points = np.stack([s * np.cos(turn), c, s * np.sin(turn)], 1)
    apart = math.sqrt(4 * math.pi / PEBBLES)
    points += rng.normal(0, apart * 0.42, points.shape)
    points /= np.linalg.norm(points, axis=1, keepdims=True)
    for _ in range(14):
        near, who = cKDTree(points).query(points, k=7)
        push = points[:, None] - points[who[:, 1:]]
        push *= (np.clip(apart * 1.02 - near[:, 1:], 0, None) / np.maximum(near[:, 1:], 1e-9))[..., None]
        points += push.sum(1) * 0.32
        points /= np.linalg.norm(points, axis=1, keepdims=True)
    near, who = cKDTree(points).query(d, k=2, workers=-1)
    tall = rng.uniform(0.72, 1.0, PEBBLES)[who[:, 0]]
    tone = rng.uniform(0, 1, PEBBLES)[who[:, 0]]
    # A pebble is a dome with a gutter round it.
    dome = np.clip(1 - (near[:, 0] / (0.78 * apart)) ** 2, 0, 1) ** 0.6
    pebble = dome * step(0, 0.32, (near[:, 1] - near[:, 0]) / apart) * tall
    pebble *= step(SEAM_HALF + 0.0006, SEAM_HALF + 0.0026, gap) * (1 - 0.94 * badge)

    # The panels roll down into the seams.
    high = PEBBLE_HIGH * pebble - SEAM_DEEP * (1 - step(0.25 * SEAM_HALF, 1.9 * SEAM_HALF, gap)) - 0.00042 * badge
    spots = d * (1 + high / RADIUS)[:, None]
    # Blender's z is up, and -y comes towards the camera.
    np.savez(
        MESH if printed else BARE,
        spots=np.stack([spots[:, 0], -spots[:, 2], spots[:, 1]], 1).astype(np.float32),
        quads=quads.astype(np.int32),
        gap=(gap * 1000).astype(np.float32),
        pebble=pebble.astype(np.float32),
        tone=tone.astype(np.float32),
        at=np.stack([at[:, 0] / wide + 0.5, at[:, 1] / wide + 0.5, np.zeros(len(d))], 1).astype(np.float32),
    )

    print(f"[art] the ball: {len(d):,} corners, {len(quads):,} squares, {PEBBLES:,} pebbles")
    if not printed:
        return

    # The badge: the logo cut round, and how high its mark stands.
    size = 1024
    square = np.asarray(brand.tile(size)).astype(np.float32)
    yy, xx = np.mgrid[0:size, 0:size] + 0.5
    disc = np.clip(size / 2 - 3 - np.hypot(xx - size / 2, yy - size / 2) + 0.5, 0, 1)
    Image.fromarray(np.dstack([square, disc * 255]).astype(np.uint8)).save(BADGE)
    mark = np.asarray(brand.mark(size)).astype(np.float32) / 255
    # 16 bits, or the slope of a bevel comes out in steps.
    Image.fromarray((gaussian_filter(mark, 5.0) * 65535).astype(np.uint16)).save(RELIEF)


# ---- inside Blender -----------------------------------------------------------------------------


def linear(colour):
    c = [int(colour[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (1.0,)


def leather(bpy):
    material = bpy.data.materials.new("ball")
    material.use_nodes = True
    nodes, link = material.node_tree.nodes, material.node_tree.links.new
    paint = nodes["Principled BSDF"]

    def value(name):
        node = nodes.new("ShaderNodeAttribute")
        node.attribute_name = name
        return node

    def ramp(source, stops, smooth=False):
        node = nodes.new("ShaderNodeValToRGB")
        node.color_ramp.interpolation = "EASE" if smooth else "LINEAR"
        made = node.color_ramp.elements
        while len(made) > 1:
            made.remove(made[-1])
        made[0].position, made[0].color = stops[0]
        for place, colour in stops[1:]:
            made.new(place).color = colour
        link(source, node.inputs["Fac"])
        return node.outputs["Color"]

    def scale(source, low, high, to_low=0.0, to_high=1.0):
        node = nodes.new("ShaderNodeMapRange")
        node.interpolation_type = "SMOOTHSTEP"
        for slot, number in (("From Min", low), ("From Max", high), ("To Min", to_low), ("To Max", to_high)):
            node.inputs[slot].default_value = number
        link(source, node.inputs["Value"])
        return node.outputs["Result"]

    def mix(kind, share, a, b, blend="MIX"):
        node = nodes.new("ShaderNodeMix")
        node.data_type = kind
        if kind == "RGBA":
            node.blend_type = blend
        # A mix has a set of slots for each kind, all under the same names.
        slots = [s for s in node.inputs if s.enabled]
        for slot, thing in zip(slots, (share, a, b)):
            if isinstance(thing, (tuple, float)):
                slot.default_value = thing
            else:
                link(thing, slot)
        return next(o for o in node.outputs if o.enabled)

    grey = lambda v: (v, v, v, 1.0)
    pebble, tone, gap, at = value("pebble").outputs["Fac"], value("tone").outputs["Fac"], value("gap").outputs["Fac"], value("at").outputs["Vector"]

    def picture(path, data):
        node = nodes.new("ShaderNodeTexImage")
        node.image = bpy.data.images.load(path)
        node.image.colorspace_settings.name = "Non-Color" if data else "sRGB"
        node.extension, node.interpolation = "CLIP", "Cubic"
        link(at, node.inputs["Vector"])
        return node

    badge, relief = picture(BADGE, False), picture(RELIEF, True)
    # Dark down in the gutters, bright on the tops, and no two pebbles quite the same.
    skin = ramp(pebble, ((0.0, (0.215, 0.0215, 0.0040, 1)), (0.45, (0.60, 0.085, 0.0100, 1)), (1.0, (0.86, 0.165, 0.0190, 1))))
    skin = mix("RGBA", 1.0, skin, ramp(tone, ((0.0, grey(0.86)), (1.0, grey(1.0)))), "MULTIPLY")
    seam = scale(gap, 2.35, 3.05, 1.0, 0.0)
    colour = mix("RGBA", seam, mix("RGBA", badge.outputs["Alpha"], skin, badge.outputs["Color"]), (0.0085, 0.0075, 0.0095, 1))
    link(colour, paint.inputs["Base Color"])
    link(mix("FLOAT", seam, mix("FLOAT", badge.outputs["Alpha"], 0.47, 0.30), 0.58), paint.inputs["Roughness"])
    link(mix("FLOAT", badge.outputs["Alpha"], 0.18, 0.7), paint.inputs["Coat Weight"])
    paint.inputs["Coat Roughness"].default_value = 0.21
    # The mark stands up from the badge.
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Distance"].default_value = 0.0062
    bump.inputs["Strength"].default_value = 1.0
    link(relief.outputs["Color"], bump.inputs["Height"])
    link(bump.outputs["Normal"], paint.inputs["Normal"])
    link(bump.outputs["Normal"], paint.inputs["Coat Normal"])
    return material


def build(jobs, size, samples, mesh):
    """Renders `jobs`: a file for each, and how far round the ball is in it and how fast it is going, in degrees and degrees to a frame."""
    import bpy
    import numpy as np
    from mathutils import Matrix, Vector

    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from common import reset_scene, use_gpu_cycles

    scene = reset_scene()
    print("[art] rendering on", use_gpu_cycles(scene, samples))
    scene.view_settings.view_transform = "Standard"
    scene.render.film_transparent = True
    scene.cycles.max_bounces = 5

    got = np.load(mesh)
    mesh = bpy.data.meshes.new("ball")
    spots, quads = got["spots"], got["quads"]
    mesh.vertices.add(len(spots))
    mesh.vertices.foreach_set("co", spots.reshape(-1))
    mesh.loops.add(quads.size)
    mesh.loops.foreach_set("vertex_index", quads.reshape(-1))
    mesh.polygons.add(len(quads))
    mesh.polygons.foreach_set("loop_start", np.arange(0, quads.size, 4, dtype=np.int32))
    for name in ("gap", "pebble", "tone"):
        mesh.attributes.new(name, "FLOAT", "POINT").data.foreach_set("value", got[name])
    mesh.attributes.new("at", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", got["at"].reshape(-1))
    mesh.update(calc_edges=True)
    mesh.shade_smooth()
    mesh.materials.append(leather(bpy))
    ball = bpy.data.objects.new("ball", mesh)
    scene.collection.objects.link(ball)

    def aim(thing, at, to=(0, 0, 0)):
        thing.location = at
        thing.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()

    away = 5.0
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    scene.collection.objects.link(camera)
    aim(camera, (0, -away, 0))
    camera.data.lens = 18 / (1.035 * math.tan(math.asin(1 / away)))
    scene.camera = camera

    def lamp(name, at, wide, high, power, colour, diffuse=True):
        light = bpy.data.lights.new(name, "AREA")
        light.shape, light.energy, light.color = "RECTANGLE", power, linear(colour)[:3]
        light.size, light.size_y = wide, high
        thing = bpy.data.objects.new(name, light)
        scene.collection.objects.link(thing)
        aim(thing, at)
        thing.visible_diffuse = diffuse
        return thing

    lamp("key", (-2.6, -4.4, 4.2), 3.0, 2.2, 800, "#ffefd8")
    lamp("shine", (-3.6, -2.2, 3.2), 0.5, 3.4, 150, "#ffffff", False)
    lamp("pink", (4.1, 2.7, -0.9), 1.4, 5.0, 1250, "#ff2a86")
    lamp("violet", (-4.0, 2.9, -1.5), 1.4, 5.0, 1250, "#5a35ff")
    lamp("gold", (0.8, 3.7, 3.8), 4.0, 1.0, 620, "#ffb52e")
    lamp("floor", (0.6, -1.2, -4.6), 4.0, 3.0, 120, "#8a35ff")
    world = bpy.data.worlds.new("world")
    scene.world = world
    world.use_nodes = True
    sky = world.node_tree.nodes["Background"]
    sky.inputs["Color"].default_value, sky.inputs["Strength"].default_value = linear("#5a3aa8"), 0.18

    # The logo on the side panel is brought to the middle, a little above it, and the ball leans the way
    # everything on a page leans.
    stance = Matrix.Rotation(math.radians(9), 4, "Y") @ Matrix.Rotation(math.radians(19), 4, "X")

    def stand(degrees, frame):
        ball.rotation_mode = "QUATERNION"
        ball.rotation_quaternion = (stance @ Matrix.Rotation(math.radians(degrees - 90), 4, "Z")).to_quaternion()
        ball.keyframe_insert("rotation_quaternion", frame=frame)

    scene.render.resolution_x = scene.render.resolution_y = size
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode, scene.render.image_settings.color_depth = "RGBA", "8"
    scene.render.use_persistent_data = True
    for path, degrees, speed in jobs:
        ball.animation_data_clear()
        scene.render.use_motion_blur = speed > 0
        scene.render.motion_blur_shutter = 0.5
        for frame in (0, 1, 2):
            stand(degrees + (frame - 1) * speed, frame)
        for curve in getattr(ball.animation_data.action, "fcurves", None) or [c for layer in ball.animation_data.action.layers for strip in layer.strips for bag in strip.channelbags for c in bag.fcurves]:
            for key in curve.keyframe_points:
                key.interpolation = "LINEAR"
        scene.frame_set(1)
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        print("[art]", os.path.basename(path), flush=True)


# ---- the files ----------------------------------------------------------------------------------


def render(jobs, size, samples, mesh=MESH):
    import json

    plan = os.path.join(WORK, "jobs.json")
    with open(plan, "w", encoding="utf-8") as out:
        json.dump({"jobs": jobs, "size": size, "samples": samples, "mesh": mesh}, out)
    subprocess.run(["node", os.path.join(ROOT, "tools", "art", "blender.mjs"), "ball.py", "--", "--render", plan], check=True, cwd=ROOT)


def still(name):
    return os.path.join(WORK, f"still_{name}.png")


def frame(i):
    return os.path.join(WORK, f"turn_{i:02}.png")


def tiny():
    """The ball at rest, 64 pixels across, in the page itself. It is what a slow connection shows first."""
    from PIL import Image

    out = io.BytesIO()
    Image.open(still("ball")).resize((64, 64), Image.LANCZOS).save(out, "WEBP", quality=50, alpha_quality=60, method=6)
    page = os.path.join(ROOT, "index.html")
    with open(page, encoding="utf-8", newline="") as f:
        text = f.read()
    data = base64.b64encode(out.getvalue()).decode()
    text, found = re.subn(r'url\("data:image/webp;base64,[^"]*"\)', f'url("data:image/webp;base64,{data}")', text)
    assert found == 1, "index.html has no place for it"
    with open(page, "w", encoding="utf-8", newline="") as f:
        f.write(text)
    print(f"index.html: the ball at 64 x 64, {len(data) / 1024:.1f} KB")


def pack():
    from PIL import Image

    def save(picture, name, quality):
        path = os.path.join(BRAND, name)
        picture.save(path, quality=quality, alpha_quality=88, method=6)
        print(f"public/brand/{name}: {picture.width} x {picture.height}, {os.path.getsize(path) / 1024:.0f} KB")

    for name, *_ in STILLS:
        save(Image.open(still(name)), f"{name}.webp", 84)
    sheet = Image.new("RGBA", (SIZE * ACROSS, SIZE * (FRAMES // ACROSS)))
    for i in range(FRAMES):
        sheet.paste(Image.open(frame(i)), (SIZE * (i % ACROSS), SIZE * (i // ACROSS)))
    save(sheet, "spin.webp", 66)
    tiny()


if __name__ == "__main__":
    if "bpy" in sys.modules or "--render" in sys.argv:
        import json

        with open(sys.argv[-1], encoding="utf-8") as plan:
            build(**json.load(plan))
    elif "--look" in sys.argv:
        from PIL import Image

        if not os.path.exists(MESH) or "--shape" in sys.argv:
            shape(True)
        frames = [int(a) for a in sys.argv[sys.argv.index("--look") + 1 :] if a.isdigit()]
        jobs = [(os.path.join(WORK, f"look_{f:02}.png"), turned(f), turned(f + 0.5) - turned(f - 0.5)) for f in frames]
        render(jobs, 640, 48)
        page = Image.new("RGB", (640 * len(jobs), 640), "#1b0b52")
        for i, (path, *_) in enumerate(jobs):
            one = Image.open(path)
            page.paste(one, (640 * i, 0), one)
        page.save(os.path.join(WORK, "look.png"))
    else:
        stills = [s for s in STILLS if "--still" not in sys.argv or s[0] in sys.argv]
        if "--pack" not in sys.argv:
            for ball in dict.fromkeys(s[3] for s in stills):
                shape(ball == MESH)
            for name, degrees, size, ball in stills:
                render([(still(name), degrees, 0)], size, 128, ball)
        if "--pack" not in sys.argv and "--still" not in sys.argv:
            render([(frame(i), turned(i), turned(i + 0.5) - turned(i - 0.5)) for i in range(FRAMES)], SIZE, 72)
        pack()
