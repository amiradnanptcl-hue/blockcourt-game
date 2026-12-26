# What stands round the beach court: the seats, the boardwalk with its bar and huts, the hotels across
# the road, the lifeguard's tower, the palms. It is laid out by src/render/beachPlaces.ts, built from
# the parts in beach_parts.py, and dressed in the pictures of beach_sheet.py.
#
#   node tools/art/blender.mjs beach_set.py              all of it, in about ten minutes
#   node tools/art/blender.mjs beach_set.py -- --quick   the same with rough light, in about two, to see what a change does
#   node tools/art/blender.mjs beach_set.py -- --shapes  only the shapes, without working out the light
#
# The light is worked out here once, in two parts that are kept apart, because the game colours them
# itself: how much of the low sun gets to each place, with what the sand and the walls throw on, and how
# much of the sky. tools/art/beach_light.py then turns what this leaves in assets-src/blender/work into
# two pictures: beach_light.webp for all that stands there, and beach_shade.webp for the ground.
import json
import math
import os
import subprocess
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # Blender does not add a script's folder itself
import beach_parts as parts
from beach_parts import CORAL, DARK, ONE, UP, WHITE, WOOD, Part, lit, tone
from common import PUBLIC, ROOT, WORK, look_at, reset_scene, say, script_args, use_gpu_cycles
from court_mesh import Set, to_blender, triangles_of, write_glb

OUT = os.path.join(PUBLIC, "models")
QUICK = "--quick" in script_args()
LIGHT_SIZE, SHADE_SIZE = (768, (680, 580)) if QUICK else (1536, (1360, 1160))
FEWER = 4 if QUICK else 1  # rays: so many times fewer
# What beachSand.ts reads the shade over: metres each way across, and from north to south.
SHADE = {"x": 34, "north": -24, "south": 34}


def places():
    """What src/render/beachPlaces.ts and beachPlan.ts say, read by Node itself."""
    where = os.path.join(ROOT, "src", "render", "beachPlaces.ts").replace(os.sep, "/")
    code = f"const m = await import('file:///{where}'); console.log(JSON.stringify(m))"
    out = subprocess.run(["node", "--input-type=module", "-e", code], capture_output=True, text=True, check=True)
    m = json.loads(out.stdout)
    text = open(os.path.join(ROOT, "src", "render", "beachPlan.ts"), encoding="utf-8").read()
    import re

    m["SAND"] = float(re.search(r"SAND_Y = (-?[\d.]+)", text).group(1))
    lamp = re.search(r"LAMP: InSky = \{ round: (-?[\d.]+), up: (-?[\d.]+) \}", text)
    m["LAMP"] = (float(lamp.group(1)), float(lamp.group(2)))
    m["SLAB"] = (7.5 + 2.4, 12 + 2.4)
    return m


def build(m):
    s = Part()
    s.bucket("planks", "lit", tile=2.0, density=12.0)
    up, sand = m["WALK"]["up"], m["SAND"]

    # the boardwalk: planks across it, a face to its front, and two steps up between the seats
    w = m["WALK"]
    x = -w["x"]
    while x < w["x"] - 0.1:
        near = abs(x + 6.2) < 26
        for za, zb in ((w["from"], w["from"] + 3.4), (w["from"] + 3.4, w["to"])):
            s.face("planks", [(x, up, zb), (x + 6.2, up, zb), (x + 6.2, up, za), (x, up, za)], tone("#fff4e4"), density=14.0 if near else 5.0)
        for k in range(2):
            a = x + 3.1 * k
            s.slab((a + 0.01, sand - 0.05, w["from"] - 0.03), (a + 3.09, up - 0.17, w["from"]), tone("#a8896a"), "wood_b", skip="DUS", density=None if near else 8.0)
            s.slab((a + 0.01, up - 0.15, w["from"] - 0.06), (a + 3.09, up + 0.004, w["from"] + 0.12), tone("#d9b98f"), "wood_a", skip="DS", density=None if near else 8.0)
        x += 6.2
    for k in range(2):
        y = sand + (up - sand) * (k + 1) / 3
        for i in range(2):
            z = w["from"] - 0.80 + 0.37 * k + 0.17 * i
            s.slab((-1.05, y - 0.05, z), (1.05, y, z + 0.16), tone(WOOD), "wood_a", skip="D")
        s.slab((-1.05, sand - 0.05, w["from"] - 0.44 + 0.37 * k - 0.37), (1.05, y - 0.05, w["from"] - 0.42 + 0.37 * k - 0.37), tone("#a8896a"), "wood_b", skip="DUS")

    # paving behind it, the road with its white line, and the far pavement
    def flat(x0, x1, z0, z1, y, tint, density=3.0, across=15.5):
        n = max(1, round((x1 - x0) / across))
        for k in range(n):
            a, b = x0 + (x1 - x0) * k / n, x0 + (x1 - x0) * (k + 1) / n
            s.quad([(a, y, z1), (b, y, z1), (b, y, z0), (a, y, z0)], "plain", tint, density=density)

    far = w["x"]
    flat(-far, far, w["to"], 36.6, up - 0.01, tone("#e9cdb8"), 5.0)
    s.quad([(far, 0.1, 36.6), (-far, 0.1, 36.6), (-far, up - 0.01, 36.6), (far, up - 0.01, 36.6)][::-1], "plain", tone("#d9bfae"), density=1.0)
    flat(-far, far, 36.6, 44.4, 0.1, tone("#6a5a78"), 3.0)
    for k in range(20):
        a = -56 + 6 * k
        s.quad([(a, 0.11, 40.6), (a + 3, 0.11, 40.6), (a + 3, 0.11, 40.42), (a, 0.11, 40.42)], "plain", tone("#fff0d8"), density=2.0)
    flat(-far, far, 44.4, 60, 0.25, tone("#e6c8b6"), 3.0)

    # the seats, the way in, the bar
    for t in m["STANDS"]:
        s.lay(parts.seats(t["wide"], t["rows"], m["ROW"], sand), (t["x"], 0, t["z"]), t["turn"])
    s.lay(parts.archway(m["ARCH"], up), (0, 0, 0))
    s.lay(parts.surf_bar(m["BAR"]), (0, up, 0))
    s.lay(parts.kiosk(m["KIOSK"]), (0, up, 0))
    hut = m["HUT"]
    for k, x in enumerate(m["HUTS"]):
        s.lay(parts.hut(hut["wide"], hut["deep"], (0, 3, 2, 1)[k % 4] if x > 0 else (2, 0, 1, 3)[k % 4], open_=k % 3 == 1), (x, up, hut["z"] + (0.12 if k % 2 else 0)))
    for x in m["LAMPS"]["x"]:
        s.lay(parts.lamp_post(m["LAMPS"]["tall"]), (x, up, m["LAMPS"]["z"]))

    # by the water
    t = m["TOWER"]
    s.lay(parts.tower(t, sand), (t["x"], 0, t["z"]), 180)
    for k, (x, z, kind) in enumerate(m["BOARDS"]):
        s.lay(parts.surfboard(kind, (2.2, 2.35, 2.05)[k]), (x, sand - 0.22, z), 180 + (-14, 4, 17)[k], lean=(5, 9, 7)[k], side=(-6, 2, 5)[k])
    s.lay(parts.boat(), (m["BOAT"]["x"], sand - 0.05, m["BOAT"]["z"]), 205, side=13)
    s.lay(parts.castle(), (-2.75, sand, -16.35), 20)
    s.lay(parts.bucket_and_spade(), (-2.0, sand, -15.95), 150)
    s.lay(Part(), (0, 0, 0))
    ball = Part(density=40.0)
    ball.ball((0, 0.2, 0), 0.21, [tone(WHITE), tone("#ff4f6d"), tone(WHITE), tone("#ffc63c"), tone(WHITE), tone("#23a7d8")], 8, 12)
    s.lay(ball, (-8.35, sand, -15.75), 30, side=24)

    # the poles of the four flags. Their cloth is apart from all this, because it moves
    f = m["FLAG"]
    for x, z in m["FLAGS"]:
        s.post(x, z, 0.17, sand - 0.05, sand + 0.16, tone("#5a30e0"), 8, top=0.12)
        s.post(x, z, 0.042, sand + 0.16, f["pole"], tone(WHITE), 7, top=0.03, cap=False)
        s.ball((x, f["pole"] + 0.05, z), 0.07, tone("#ffc63c"), 4, 8)

    # down the west side: two benches, the table, cool boxes; then parasols and loungers
    b = m["BENCHES"]
    for z in (-b["z"], b["z"]):
        s.lay(parts.team_bench(b["long"]), (b["x"], 0, z), 270)
        s.lay(parts.cool_box("#ff6a4a" if z < 0 else "#23a7b8"), (b["x"] - 0.1, sand, z + (b["long"] / 2 + 0.6) * (1 if z < 0 else -1)), 262)
    t = m["TABLE"]
    s.lay(parts.scorers_table(t["long"]), (t["x"], sand, t["z"]), 270)
    s.lay(parts.parasol(2, r=1.75, tall=2.75), (t["x"] - 0.75, 0, t["z"]), 12)
    for k, (x, z, colour) in enumerate(m["PARASOLS"]):
        s.lay(parts.parasol(colour), (x, 0, z), 17 * k, lean=(4, -5, 3)[k % 3], side=(3, 5, -4)[k % 3])
        for i in (-1, 1):
            s.lay(parts.lounger((colour + (i > 0)) % 4), (x + 0.95 * i, sand, z + 0.35), (6, -5, 3)[k % 3] * i)

    # the promenade's palms stand in white tubs
    for shape, x, z, way, size in m["PALMS"]:
        if w["to"] < z < 36:
            s.lay(parts.planter(), (x, up - 0.01, z), way % 7)

    # across the road
    for k, (kind, x, tall) in enumerate(((0, 0, 11.4), (1, -15.8, 12.6), (2, 15.8, 12.0))):
        s.lay(parts.hotel(kind, tall=tall), (x, 0.25, 47.5))
    for kind, x, tall in ((2, -31.6, 10.4), (1, 31.6, 13.2), (0, -47.2, 12.0), (2, 47.2, 11.0)):
        s.lay(parts.hotel(kind, tall=tall, far=True), (x, 0.25, 47.9))
    return s


def cloth(m, across=6, tall=5):
    """The four flags, each a flat sheet blown straight out from its pole. The colour of a corner says how
    far out it is, how far up, and which flag it is on: the game works out the wind from that."""
    f, (u0, v0, u1, v1) = m["FLAG"], parts.P["flag"]
    a = math.radians(f["blow"])
    out, face = (math.sin(a), 0.0, -math.cos(a)), (math.cos(a), 0.0, math.sin(a))
    position, uv, colour, index = [], [], [], []
    for k, (x, z) in enumerate(m["FLAGS"]):
        first = len(position)
        for j in range(tall + 1):
            for i in range(across + 1):
                o, u = i / across, j / tall
                position.append([x + out[0] * f["wide"] * o, f["pole"] - 0.06 - f["high"] * (1 - u), z + out[2] * f["wide"] * o])
                uv.append([u0 + (u1 - u0) * o, v0 + (v1 - v0) * u])
                colour.append([o, u, (k + 0.5) / 4])
        for j in range(tall):
            for i in range(across):
                c = first + j * (across + 1) + i
                index += [c, c + 1, c + across + 2, c, c + across + 2, c + across + 1]
    return {"position": np.array(position, dtype=np.float32), "uv": np.array(uv, dtype=np.float32), "normal": np.tile(np.array(face, dtype=np.float32), (len(position), 1)), "colour": np.array(colour, dtype=np.float32), "index": np.array(index, dtype=np.uint32)}


# ---- the light --------------------------------------------------------------------------------


def linear(c):
    c = np.asarray(c, dtype=np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def pixels_of(name):
    image = bpy.data.images.load(os.path.join(WORK, name), check_existing=True)
    w, h = image.size
    buf = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(buf)
    return image, buf.reshape(h, w, 4)


def fresh(name):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes = material.node_tree.nodes
    nodes.clear()
    return material, nodes, material.node_tree.links


def aim(nodes, target):
    """The picture the next bake is written to."""
    node = nodes.new("ShaderNodeTexImage")
    node.image = target
    for other in nodes:
        other.select = False
    node.select = True
    nodes.active = node


def mesh_object(name, points, faces, uv, colour=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    mesh.uv_layers.new(name="Light").data.foreach_set("uv", np.asarray(uv, dtype=np.float32).ravel())
    if colour is not None:
        mesh.color_attributes.new("own", "FLOAT_COLOR", "CORNER").data.foreach_set("color", np.asarray(colour, dtype=np.float32).ravel())
    mesh.update()
    ob = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def set_object(s, target):
    """All that stands there, each face in the one colour that its picture comes to: enough for what it throws on."""
    _, sheet = pixels_of("beach_sheet.png")
    _, planks = pixels_of("beach_planks.png")
    h, w = sheet.shape[:2]
    small = linear(sheet[:, :, :3])
    wood = linear(planks[:, :, :3]).mean(axis=(0, 1))
    points, faces, uv, own = [], [], [], []
    for name, bucket in s.buckets.items():
        for f in bucket.faces:
            start = len(points)
            points += [to_blender(p) for p in f.points]
            faces.append(tuple(range(start, len(points))))
            uv += f.light_uv
            if name == "planks":
                mean = wood
            else:
                us, vs = [t[0] for t in f.uv], [t[1] for t in f.uv]
                x0, x1 = int(min(us) * w), max(int(min(us) * w) + 1, int(max(us) * w))
                y0, y1 = int(min(vs) * h), max(int(min(vs) * h) + 1, int(max(vs) * h))
                mean = small[y0:y1:3, x0:x1:3].mean(axis=(0, 1))
            c = np.asarray(f.tint[:3]) * mean
            own += [(*c, 1.0)] * len(f.points)
    ob = mesh_object("Set", points, faces, uv, own)
    material, nodes, links = fresh("Set")
    out, diffuse, colour = nodes.new("ShaderNodeOutputMaterial"), nodes.new("ShaderNodeBsdfDiffuse"), nodes.new("ShaderNodeVertexColor")
    colour.layer_name = "own"
    links.new(colour.outputs["Color"], diffuse.inputs["Color"])
    links.new(diffuse.outputs[0], out.inputs["Surface"])
    aim(nodes, target)
    ob.data.materials.append(material)
    return ob


def palm_objects(m, shapes):
    """Every palm, with the holes between its leaves, so that its shade is a palm's."""
    material, nodes, links = fresh("Palm")
    image, _ = pixels_of("beach_palm.png")
    out, mix, clear, diffuse, node = (nodes.new(f"ShaderNode{n}") for n in ("OutputMaterial", "MixShader", "BsdfTransparent", "BsdfDiffuse", "TexImage"))
    node.image = image
    links.new(node.outputs["Color"], diffuse.inputs["Color"])
    links.new(node.outputs["Alpha"], mix.inputs[0])
    links.new(clear.outputs[0], mix.inputs[1])
    links.new(diffuse.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], out.inputs["Surface"])
    for shape, x, z, way, size in m["PALMS"]:
        g = shapes[shape]
        a = math.radians(way)
        c, n = math.cos(a), math.sin(a)
        p = g["position"] * size
        up = m["WALK"]["up"] + 0.05 if m["WALK"]["to"] < z < 36 else 0.25 if z > 40 else m["SAND"] - 0.06
        world = np.stack([x + c * p[:, 0] - n * p[:, 2], up + p[:, 1], z + n * p[:, 0] + c * p[:, 2]], axis=1)
        faces = g["index"].reshape(-1, 3)
        ob = mesh_object("Palm", [to_blender(v) for v in world.tolist()], faces.tolist(), g["uv"][faces.ravel()])
        ob.data.materials.append(material)


def flag_objects(m):
    """The flags throw a shade of their own."""
    g = cloth(m, 1, 1)
    ob = mesh_object("Flags", [to_blender(p) for p in g["position"].tolist()], g["index"].reshape(-1, 3).tolist(), g["uv"][g["index"]])
    material, nodes, links = fresh("Flags")
    out, diffuse = nodes.new("ShaderNodeOutputMaterial"), nodes.new("ShaderNodeBsdfDiffuse")
    diffuse.inputs["Color"].default_value = (0.2, 0.06, 0.6, 1.0)
    links.new(diffuse.outputs[0], out.inputs["Surface"])
    ob.data.materials.append(material)


def ground(m, target):
    """The sand and the slab, as the game draws its light on them, and sand beyond that to throw light up."""
    sand, (sx, sz) = m["SAND"], m["SLAB"]
    x, north, south = SHADE["x"], SHADE["north"], SHADE["south"]
    at = lambda px, pz: (px / (2 * x) + 0.5, (south - pz) / (south - north))
    points, faces, uv = [], [], []

    def flat(x0, x1, z0, z1, y, on=True):
        start = len(points)
        corners = [(x0, z1), (x1, z1), (x1, z0), (x0, z0)]
        points.extend(to_blender((a, y, b)) for a, b in corners)
        uv.extend(at(a, b) if on else (-1.0, -1.0) for a, b in corners)
        faces.append(tuple(range(start, start + 4)))

    flat(-sx, sx, -sz, sz, 0.0)
    flat(-x, x, north, -sz, sand)
    flat(-x, x, sz, south, sand)
    flat(-x, -sx, -sz, sz, sand)
    flat(sx, x, -sz, sz, sand)
    patch = mesh_object("Ground", points, faces, uv)
    points, faces, uv = [], [], []
    flat(-400, 400, -400, north, sand, False)
    flat(-400, 400, south, 400, sand, False)
    flat(-400, -x, north, south, sand, False)
    flat(x, 400, north, south, sand, False)
    beyond = mesh_object("Beyond", points, faces, uv)
    for ob, picture in ((patch, target), (beyond, None)):
        material, nodes, links = fresh(ob.name)
        out, diffuse = nodes.new("ShaderNodeOutputMaterial"), nodes.new("ShaderNodeBsdfDiffuse")
        diffuse.inputs["Color"].default_value = (0.62, 0.50, 0.38, 1.0)
        links.new(diffuse.outputs[0], out.inputs["Surface"])
        if picture:
            aim(nodes, picture)
        ob.data.materials.append(material)
    return patch


def bake(scene, ob, target, passes, name, samples):
    for other in scene.objects:
        other.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    scene.cycles.samples = samples // FEWER
    bpy.ops.object.bake(type="DIFFUSE", pass_filter=passes, uv_layer="Light", margin=3, use_clear=True)
    w, h = target.size
    buf = np.empty(w * h * 4, dtype=np.float32)
    target.pixels.foreach_get(buf)
    np.save(os.path.join(WORK, f"beach_{name}.npy"), buf.reshape(h, w, 4)[:, :, 0].astype(np.float32))
    say("baked", name, "brightest", round(float(buf.reshape(h, w, 4)[:, :, 0].max()), 2))


def light(m, s, shapes):
    scene = reset_scene()
    say("cycles on", use_gpu_cycles(scene))
    scene.cycles.max_bounces, scene.cycles.diffuse_bounces, scene.cycles.transparent_max_bounces = 3, 3, 24
    pictures = {}
    for name, size in (("light", (LIGHT_SIZE, LIGHT_SIZE)), ("shade", SHADE_SIZE)):
        pictures[name] = bpy.data.images.new(f"beach {name}", *size, alpha=True, float_buffer=True)
        pictures[name].colorspace_settings.name = "Non-Color"
    built = set_object(s, pictures["light"])
    patch = ground(m, pictures["shade"])
    palm_objects(m, shapes)
    flag_objects(m)
    world = bpy.data.worlds.new("Evening")
    world.use_nodes = True
    scene.world = world
    back = world.node_tree.nodes["Background"]
    # the sun, so strong that a white wall squarely facing it comes to one
    round_, up = (math.radians(v) for v in m["LAMP"])
    way = (math.sin(round_) * math.cos(up), math.sin(up), -math.cos(round_) * math.cos(up))
    data = bpy.data.lights.new("Sun", "SUN")
    data.energy, data.angle = math.pi, math.radians(1.6)
    sun = bpy.data.objects.new("Sun", data)
    scene.collection.objects.link(sun)
    sun.location = to_blender([v * 60 for v in way])
    look_at(sun, (0.0, 0.0, 0.0))
    back.inputs["Color"].default_value = (0, 0, 0, 1)
    bake(scene, built, pictures["light"], {"DIRECT", "INDIRECT"}, "light_sun", 96)
    bake(scene, patch, pictures["shade"], {"DIRECT"}, "shade_sun", 48)
    # the sky, the same all over, so that open ground comes to one
    data.energy = 0.0
    back.inputs["Color"].default_value = (1, 1, 1, 1)
    bake(scene, built, pictures["light"], {"DIRECT", "INDIRECT"}, "light_sky", 128)
    bake(scene, patch, pictures["shade"], {"DIRECT"}, "shade_sky", 128)


def main():
    args = script_args()
    m = places()
    with open(os.path.join(WORK, "beach_places.json"), encoding="utf-8") as f:
        parts.P.update({k: tuple(v) for k, v in json.load(f).items()})
    s = build(m)
    faces = {name: len(b.faces) for name, b in s.buckets.items()}
    k, used = s.pack_light(LIGHT_SIZE)
    say("faces", faces, "triangles", sum(b.triangles for b in s.buckets.values()), "light at", round(26 * k, 1), "dots a metre near by,", f"{used:.0%} of the picture used")
    # where each face's own patch of light is, for the script that smooths it
    np.save(os.path.join(WORK, "beach_patches.npy"), np.array([[f.light_uv[0][0], f.light_uv[0][1], f.light_uv[2][0], f.light_uv[2][1]] for b in s.buckets.values() for f in b.faces], dtype=np.float32))

    meshes = []
    for name, bucket in s.buckets.items():
        corners = [(p, t, f) for f in bucket.faces for p, t in zip(f.points, f.uv)]
        tint = [(*f.tint[:3], f.tint[3] if len(f.tint) > 3 else 0.0) for _, _, f in corners]
        meshes.append(
            {
                "name": name,
                "small": True,
                "position": np.array([c[0] for c in corners], dtype=np.float32),
                "uv": np.array([c[1] for c in corners], dtype=np.float32),
                "light_uv": np.array([t for f in bucket.faces for t in f.light_uv], dtype=np.float32),
                "colour": np.array(tint, dtype=np.float32),
                "index": triangles_of(bucket.faces),
            }
        )
    meshes.append({"name": "flags", "small": True, **cloth(m)})
    size = write_glb(os.path.join(OUT, "beach_set.glb"), meshes, {})
    say("beach_set.glb:", size // 1024, "KB")
    shapes = [parts.palm(i, shape, 7 + i) for i, shape in enumerate(m["PALM_SHAPES"])]
    size = write_glb(os.path.join(OUT, "beach_palms.glb"), [{"name": f"palm{i}", "small": True, **g} for i, g in enumerate(shapes)], {})
    say("beach_palms.glb:", size // 1024, "KB,", [len(g["index"]) // 3 for g in shapes], "triangles each")
    if "--shapes" not in args:
        light(m, s, shapes)


main()
