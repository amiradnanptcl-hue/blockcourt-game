# Shared by the art scripts. Run inside Blender, in the background.
import hashlib
import os
import sys
import zipfile

import bpy

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SOURCES = os.path.join(ROOT, "assets-src")
DOWNLOADS = os.path.join(SOURCES, "blender", "downloads")
WORK = os.path.join(SOURCES, "blender", "work")
PUBLIC = os.path.join(ROOT, "public")
RENDERS = os.path.join(ROOT, "docs", "art")
MPFB_MODULE = "bl_ext.user_default.mpfb"


def say(*parts):
    print("[art]", *parts, flush=True)


def script_args():
    """Whatever follows `--` on Blender's command line."""
    return sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def need_file(path, digest):
    """Stops with a clear message unless `path` is there and is the file we expect."""
    if not os.path.isfile(path):
        raise SystemExit(f"Missing {os.path.relpath(path, ROOT)}. See tools/art/SOURCES.md for where it comes from.")
    got = sha256(path)
    if got != digest:
        raise SystemExit(f"{os.path.relpath(path, ROOT)} is not the expected file (sha256 {got}).")


def unzip_into(archive, target):
    """Unpacks `archive` into `target`. Refuses any entry that would land outside it."""
    base = os.path.realpath(target)
    os.makedirs(base, exist_ok=True)
    with zipfile.ZipFile(archive) as z:
        for info in z.infolist():
            dest = os.path.realpath(os.path.join(base, info.filename))
            if dest != base and not dest.startswith(base + os.sep):
                raise SystemExit(f"Refusing {info.filename}: it would be written outside {target}")
        z.extractall(base)


def user_dir():
    """Blender's user folder for this project (assets-src/blender/user), never the user's own."""
    path = os.path.realpath(bpy.utils.resource_path("USER"))
    inside = os.path.realpath(os.path.join(SOURCES, "blender", "user"))
    if not path.startswith(inside):
        raise SystemExit("Run this through tools/art/blender.mjs, so Blender keeps its files inside the project.")
    return path


def enable_mpfb():
    """Turns the MPFB add-on on for this run and returns its package, for imports."""
    import addon_utils
    import importlib

    user_dir()
    bpy.ops.preferences.addon_enable(module=MPFB_MODULE)
    loaded, enabled = addon_utils.check(MPFB_MODULE)
    if not enabled:
        raise SystemExit("MPFB is not installed. Run: npm run art:setup")
    return importlib.import_module(MPFB_MODULE)


def reset_scene():
    """An empty file with metres and nothing in it."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    return scene


# ---- Looking at what was made -------------------------------------------------------------


def use_gpu_cycles(scene, samples=48):
    """Cycles on the graphics chip when there is one, else on the processor."""
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    scene.cycles.device = "CPU"
    for kind in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            gpus = [d for d in prefs.devices if d.type == kind]
            if gpus:
                for d in prefs.devices:
                    d.use = d.type == kind
                scene.cycles.device = "GPU"
                break
        except Exception:
            continue
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.use_adaptive_sampling = True
    return scene.cycles.device


def studio(scene, sun_strength=3.2, sky_strength=0.9):
    """A plain outdoor light: Blender's own sky and one sun. No outside files."""
    world = bpy.data.worlds.new("Studio")
    scene.world = world
    world.use_nodes = True
    nodes, links = world.node_tree.nodes, world.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputWorld")
    bg = nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (0.62, 0.66, 0.72, 1.0)
    bg.inputs["Strength"].default_value = sky_strength
    links.new(bg.outputs["Background"], out.inputs["Surface"])
    sun_data = bpy.data.lights.new("Sun", "SUN")
    sun_data.energy = sun_strength
    sun_data.angle = 0.12
    sun = bpy.data.objects.new("Sun", sun_data)
    scene.collection.objects.link(sun)
    sun.rotation_euler = (0.9, 0.0, 0.7)
    scene.view_settings.view_transform = "Standard"
    return sun


def look_at(obj, target):
    from mathutils import Vector

    direction = Vector(target) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def turnaround(scene, name, centre, distance, height, angles=(20, 110, 200, 290), size=(540, 780), lens=70):
    """Renders `centre` from four sides into docs/art/<name>_<n>.png and one sheet of all four."""
    import math

    import numpy as np

    os.makedirs(RENDERS, exist_ok=True)
    cam_data = bpy.data.cameras.new("Turn")
    cam_data.lens = lens
    cam = bpy.data.objects.new("Turn", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False
    shots = []
    for i, degrees in enumerate(angles):
        a = math.radians(degrees)
        cam.location = (centre[0] + distance * math.sin(a), centre[1] - distance * math.cos(a), height)
        look_at(cam, centre)
        path = os.path.join(RENDERS, f"{name}_{i + 1}.png")
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        shots.append(path)
    # One sheet, side by side, made with Blender's own numpy.
    rows = []
    for path in shots:
        img = bpy.data.images.load(path)
        w, h = img.size
        buf = np.empty(w * h * 4, dtype=np.float32)
        img.pixels.foreach_get(buf)
        rows.append(buf.reshape(h, w, 4))
        bpy.data.images.remove(img)
    sheet = np.concatenate(rows, axis=1)
    h, w, _ = sheet.shape
    out = bpy.data.images.new(f"{name}_sheet", w, h, alpha=False)
    out.pixels.foreach_set(sheet.ravel())
    out.filepath_raw = os.path.join(RENDERS, f"{name}_sheet.jpg")
    out.file_format = "JPEG"
    out.save()
    bpy.data.objects.remove(cam)
    say("rendered", out.filepath_raw)
    return out.filepath_raw


# ---- Lettering ----------------------------------------------------------------------------


def lettering(text, name, height_px=256, bold=0.018, spacing=1.0, shear=0.0):
    """`text` in Blender's own font as a white-on-clear picture. Returns the image and its width over its height."""
    path = os.path.join(WORK, f"lettering_{name}.png")
    scene = bpy.data.scenes.new(f"Lettering {name}")
    curve = bpy.data.curves.new(name, "FONT")
    curve.body, curve.align_x, curve.align_y = text, "CENTER", "CENTER"
    curve.offset, curve.space_character, curve.shear = bold, spacing, shear
    ob = bpy.data.objects.new(name, curve)
    scene.collection.objects.link(ob)
    white = bpy.data.materials.new(f"Ink {name}")
    white.use_nodes = True
    nodes, links = white.node_tree.nodes, white.node_tree.links
    nodes.clear()
    glow, out = nodes.new("ShaderNodeEmission"), nodes.new("ShaderNodeOutputMaterial")
    links.new(glow.outputs[0], out.inputs[0])
    curve.materials.append(white)
    shape = ob.to_mesh()
    xs, ys = [v.co.x for v in shape.vertices], [v.co.y for v in shape.vertices]
    ob.to_mesh_clear()
    width, height = (max(xs) - min(xs)) * 1.08, (max(ys) - min(ys)) * 1.12
    camera = bpy.data.objects.new(f"Camera {name}", bpy.data.cameras.new(name))
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = max(width, height)
    camera.location = ((max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2, 5.0)
    scene.collection.objects.link(camera)
    scene.camera = camera
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 24
    scene.cycles.device = "CPU"
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_y = height_px
    scene.render.resolution_x = max(8, int(round(height_px * width / height)))
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True, scene=scene.name)
    bpy.data.scenes.remove(scene)
    return bpy.data.images.load(path), width / height


# ---- Painting with numbers ---------------------------------------------------------------
# A mesh carries plain numbers on its vertices ("fields": a distance from an edge, a height,
# an angle). A material turns ranges of those numbers into colour. Lines drawn this way stay
# sharp at any texture size, and every mark can be rebuilt from the script.


def set_field(mesh, name, values):
    attribute = mesh.attributes.get(name) or mesh.attributes.new(name=name, type="FLOAT", domain="POINT")
    attribute.data.foreach_set("value", values)


class Paint:
    """A small wrapper for building a material's node graph in a few lines."""

    def __init__(self, name, roughness=0.8):
        self.material = bpy.data.materials.new(name)
        self.material.use_nodes = True
        self.tree = self.material.node_tree
        self.nodes, self.links = self.tree.nodes, self.tree.links
        self.shader = self.nodes["Principled BSDF"]
        self.shader.inputs["Roughness"].default_value = roughness
        self.material.use_backface_culling = False

    def _in(self, socket, value):
        if hasattr(value, "is_output"):
            self.links.new(value, socket)
        else:
            socket.default_value = value

    def field(self, name):
        node = self.nodes.new("ShaderNodeAttribute")
        node.attribute_name = name
        return node.outputs["Fac"]

    def colour(self, name, value):
        """A named colour, so a second kit can change it later without rebuilding anything."""
        node = self.nodes.new("ShaderNodeRGB")
        node.name = node.label = name
        node.outputs[0].default_value = (*value, 1.0)
        return node.outputs[0]

    def math(self, operation, a, b=0.0, clamp=False):
        node = self.nodes.new("ShaderNodeMath")
        node.operation = operation
        node.use_clamp = clamp
        self._in(node.inputs[0], a)
        self._in(node.inputs[1], b)
        return node.outputs[0]

    def above(self, value, edge, soft=0.0008):
        """0 below `edge`, 1 above it, with a hair of softness so the line does not stair-step."""
        node = self.nodes.new("ShaderNodeMapRange")
        node.clamp = True
        self._in(node.inputs["Value"], value)
        node.inputs["From Min"].default_value = edge - soft
        node.inputs["From Max"].default_value = edge + soft
        return node.outputs["Result"]

    def between(self, value, low, high, soft=0.0008):
        return self.math("MULTIPLY", self.above(value, low, soft), self.math("SUBTRACT", 1.0, self.above(value, high, soft)))

    def both(self, a, b):
        return self.math("MULTIPLY", a, b)

    def either(self, a, b):
        return self.math("MAXIMUM", a, b)

    def mix(self, under, over, amount):
        node = self.nodes.new("ShaderNodeMixRGB")
        self._in(node.inputs["Fac"], amount)
        self._in(node.inputs["Color1"], under)
        self._in(node.inputs["Color2"], over)
        return node.outputs["Color"]

    def object_xyz(self):
        coords = self.nodes.new("ShaderNodeTexCoord")
        split = self.nodes.new("ShaderNodeSeparateXYZ")
        self.links.new(coords.outputs["Object"], split.inputs[0])
        return split.outputs

    def normal_xyz(self):
        coords = self.nodes.new("ShaderNodeTexCoord")
        split = self.nodes.new("ShaderNodeSeparateXYZ")
        self.links.new(coords.outputs["Normal"], split.inputs[0])
        return split.outputs

    def picture(self, image, u, v):
        """`image` laid where u and v run 0 to 1. Returns its colour and its alpha; nothing outside."""
        join = self.nodes.new("ShaderNodeCombineXYZ")
        self._in(join.inputs[0], u)
        self._in(join.inputs[1], v)
        node = self.nodes.new("ShaderNodeTexImage")
        node.image = image
        node.extension = "CLIP"
        self.links.new(join.outputs[0], node.inputs["Vector"])
        return node.outputs["Color"], node.outputs["Alpha"]

    def noise(self, scale, detail=2.0):
        coords = self.nodes.new("ShaderNodeTexCoord")
        node = self.nodes.new("ShaderNodeTexNoise")
        node.inputs["Scale"].default_value = scale
        node.inputs["Detail"].default_value = detail
        self.links.new(coords.outputs["Object"], node.inputs["Vector"])
        return node.outputs["Fac"] if "Fac" in node.outputs else node.outputs[0]

    def bump(self, height, distance):
        """Raises the surface where `height` is 1, by `distance` metres, for the light only."""
        node = self.nodes.new("ShaderNodeBump")
        node.inputs["Strength"].default_value = 1.0
        node.inputs["Distance"].default_value = distance
        self._in(node.inputs["Height"], height)
        self.links.new(node.outputs["Normal"], self.shader.inputs["Normal"])

    def finish(self, colour):
        self.links.new(colour, self.shader.inputs["Base Color"])
        return self.material
