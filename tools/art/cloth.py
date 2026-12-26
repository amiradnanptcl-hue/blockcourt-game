# Folds. A garment is cut from the body's own bodysuit (kit.py), so it starts as smooth as skin.
# Here a fine copy of it is made a little too large for the athlete and dropped onto them:
# Blender's cloth solver hangs it, and it creases where real cloth would. The coarse garment the
# game draws then takes its shape from the fine one, and texture.py bakes the creases the coarse
# one cannot hold into its pictures.
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # Blender does not add a script's folder itself
from common import say


def only(ob):
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


def places(mesh):
    out = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
    mesh.vertices.foreach_get("co", out)
    return out.reshape(-1, 3)


def twin(ob, name):
    """A copy of `ob` with nothing acting on it."""
    made = ob.copy()
    made.data = ob.data.copy()
    made.name = made.data.name = name
    ob.users_collection[0].objects.link(made)
    made.modifiers.clear()
    made.parent = None
    return made


def finer(ob, name, levels):
    """`ob` again with every face cut in four, `levels` times. The first points of it are the points of `ob`, in order."""
    made = twin(ob, name)
    modifier = made.modifiers.new("Finer", "SUBSURF")
    modifier.levels = modifier.render_levels = levels
    modifier.boundary_smooth = "PRESERVE_CORNERS"
    only(made)
    bpy.ops.object.modifier_apply(modifier="Finer")
    made.data.shade_smooth()
    return made


def solid(body, low, high):
    """The part of the bare body between two heights, for cloth to land on."""
    made = twin(body, "Solid")
    group = body.vertex_groups["body"].index
    bm = bmesh.new()
    bm.from_mesh(made.data)
    layer = bm.verts.layers.deform.verify()
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if group not in v[layer] or not low < v.co.z < high], context="VERTS")
    bm.to_mesh(made.data)
    bm.free()
    return made


def land_on(ob, thickness):
    modifier = ob.modifiers.new("Land", "COLLISION")
    ob.collision.thickness_outer = thickness
    ob.collision.thickness_inner = 0.02
    ob.collision.cloth_friction = 12.0
    return modifier


def drape(ob, held, slack, frames=34, bending=0.35, stiffness=12.0, quality=6):
    """Lets the fine garment `ob` fall. `held` gives, for each of its points, how firmly it is kept where it is,
    0 to 1. `slack` gives how much more cloth there is at each point than the shape it starts in has room for:
    0.08 is eight parts in a hundred too much, and less than nothing is elastic, pulling in."""
    scene = bpy.context.scene
    pins = ob.vertex_groups.new(name="Held")
    for i in np.flatnonzero(held > 0.0):
        pins.add([int(i)], float(held[i]), "REPLACE")
    most, least = float(slack.max()), float(slack.min())
    tight = ob.vertex_groups.new(name="Taut")
    for i, w in enumerate((most - slack) / max(most - least, 1e-6)):
        tight.add([i], float(w), "REPLACE")
    cloth = ob.modifiers.new("Cloth", "CLOTH")
    s = cloth.settings
    s.quality = quality
    s.mass = 0.22
    s.air_damping = 2.0
    s.tension_stiffness = s.compression_stiffness = stiffness
    s.shear_stiffness = stiffness * 0.4
    s.bending_stiffness = bending
    s.tension_damping = s.compression_damping = s.shear_damping = 5.0
    s.bending_damping = 0.5
    s.vertex_group_shrink = "Taut"
    s.shrink_min, s.shrink_max = -most, -least
    s.vertex_group_mass = "Held"
    s.pin_stiffness = 1.0
    c = cloth.collision_settings
    c.collision_quality = 3
    c.distance_min = 0.003
    c.use_self_collision = True
    c.self_distance_min = 0.0025
    c.self_friction = 5.0
    cloth.point_cache.frame_start, cloth.point_cache.frame_end = 1, frames
    scene.frame_start, scene.frame_end = 1, frames
    for frame in range(1, frames + 1):
        scene.frame_set(frame)
        ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    settled = places(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).data).copy()
    say(ob.name, len(settled), "points draped, moved", round(float(np.linalg.norm(settled - places(ob.data), axis=1).mean()) * 1000, 1), "mm on average")
    return settled


def iron(ob, points, soft, times=45, level=None):
    """Takes the small creases out of a fallen garment where `soft` says so, 0 to 1, and leaves its broad folds alone.
    Given a number for every point as `level`, it only irons along the cloth between points of the same level: round a hem, not across it."""
    edges = np.empty(len(ob.data.edges) * 2, dtype=np.int32)
    ob.data.edges.foreach_get("vertices", edges)
    a, b = edges.reshape(-1, 2).T
    if level is not None:
        same = np.abs(level[a] - level[b]) < 0.0012
        a, b = a[same], b[same]
    count = np.bincount(a, minlength=len(points)) + np.bincount(b, minlength=len(points))
    soft = np.where(count > 0, soft, 0.0)  # a point with nobody beside it stays where it is
    count = np.maximum(count, 1)
    points = points.copy()
    for _ in range(times):
        total = np.zeros_like(points)
        np.add.at(total, a, points[b])
        np.add.at(total, b, points[a])
        points += (total / count[:, None] - points) * (0.5 * soft)[:, None]
    return points


def stand_off(points, skin, gap, where):
    """Moves the points `where` says so out to at least `gap` from the skin: ironing draws cloth tight, and the
    big flat triangles of the garment the game draws cut across every curve under them."""
    tree = BVHTree.FromPolygons([v.co.copy() for v in skin.data.vertices], [p.vertices[:] for p in skin.data.polygons])
    points, moved = points.copy(), 0
    for i in np.flatnonzero(where):
        p = Vector(points[i])
        at, normal, _, _ = tree.find_nearest(p)
        off = (p - at).dot(normal)
        if off < gap:
            points[i] = p + normal * (gap - off)
            moved += 1
    say("kept", moved, "points clear of the skin")
    return points


def put(ob, points):
    """Moves the first points of `ob` to these places: all of a fine garment's, or the ones a coarse one shares with it."""
    ob.data.vertices.foreach_set("co", points[: len(ob.data.vertices)].ravel())
    ob.data.update()
