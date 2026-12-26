# Step 1 for a head: takes a scan and the four photographs it was made from, and brings all of it
# into the athlete's own space. The scan gives the shape and the photographs the skin, so each
# photograph is first laid on the scan to the dot. That also shows where the scan is too deep or too
# wide, and it is put right. Then the head is set on the athlete's shoulders at a man's size, and its
# neck is eased into the ring the body leaves for it.
#
#   assets-src/heads/venv/Scripts/python tools/art/heads/scan.py p0 [p1 ...]     writes work/<who>_fine.npz
import io
import os
import sys

import cv2
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree

import neck
from shared import ATHLETE, HEADS, SIDES, WORK, accessor, draw, at_dots, normals, read_glb, sample, say, smooth, unit

FLAT = 1600  # dots to a side of the pictures that scan and photograph are compared in. They show two of the scan's own units
GROUND = 150
EYES = 1.867  # metres up: the middle of the eyes, as the body was made for
PUPILS, FACE = 0.0650, 0.1235  # metres from one pupil to the other, and from their line down to the chin, on a man of this height
EASE = 0.075  # metres over the cut by which the neck is all the scan's own again


def load(who):
    doc, blob = read_glb(os.path.join(HEADS, "scans", f"{who}_rodin.glb"))
    primitive = doc["meshes"][0]["primitives"][0]
    points = accessor(doc, blob, primitive["attributes"]["POSITION"]).astype(np.float64)
    uv = accessor(doc, blob, primitive["attributes"]["TEXCOORD_0"]).astype(np.float64)
    faces = accessor(doc, blob, primitive["indices"]).reshape(-1, 3).astype(int)
    look = doc["materials"][0]
    source = doc["textures"][look["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]
    view = doc["bufferViews"][doc["images"][source]["bufferView"]]
    start = view.get("byteOffset", 0)
    ink = np.asarray(Image.open(io.BytesIO(blob[start : start + view["byteLength"]])).convert("RGB"))
    return points, uv, faces, ink


def on_flat(points, side):
    """Where a point of the scan falls in the flat picture of that side."""
    right, _ = SIDES[side]
    return (points @ right + 1) * FLAT / 2, (1 - points[..., 1]) * FLAT / 2


def flat_views(points, uv, faces, ink):
    """The scan from its four sides in its own colours, and what is nothing but ground."""
    out = {}
    for side, (_, eye) in SIDES.items():
        x, y = on_flat(points, side)
        which, share, _ = draw(x, y, points @ eye, faces, FLAT, FLAT)
        at = at_dots(uv, faces, which, share)
        shot = cv2.remap(ink, (at[..., 0] * ink.shape[1] - 0.5).astype(np.float32), (at[..., 1] * ink.shape[0] - 0.5).astype(np.float32), cv2.INTER_LINEAR)
        shot[which < 0] = GROUND  # the grey behind the man in his photographs: the two have to agree there as well
        out[side] = (shot, which >= 0, at_dots(points, faces, which, share))
    return out


HAIR, NECK, FACE_SKIN, CLOTH, BAND = 1, 2, 3, 4, 5  # what the second of Google's models tells apart
SHAVED = ("p6",)  # it takes the shine on a shaved head for hair


class Reader:
    """Google's two small models that find a face's points in a picture, and tell hair, skin and cloth apart."""

    def __init__(self):
        import mediapipe as mp
        from mediapipe.tasks import python as tasks
        from mediapipe.tasks.python import vision

        base = lambda name: tasks.BaseOptions(model_asset_path=os.path.join(HEADS, "models", name))
        self.picture = lambda rgb: mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb))
        self.points = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=base("face_landmarker.task"), num_faces=1, min_face_detection_confidence=0.2))
        self.parts = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=base("selfie_multiclass_256x256.tflite"), output_confidence_masks=True, output_category_mask=False))

    def marks(self, rgb):
        """The 478 points of a face looked at straight on, in dots."""
        found = self.points.detect(self.picture(rgb)).face_landmarks
        if not found:
            raise SystemExit("No face found in the picture")
        high, wide = rgb.shape[:2]
        return np.array([(p.x * wide, p.y * high) for p in found[0]])

    def kinds(self, rgb):
        """How sure it is of each kind of thing at each dot, a quarter of the picture's size: nothing, hair, neck, face, cloth, band."""
        masks = np.stack([np.squeeze(m.numpy_view()) for m in self.parts.segment(self.picture(rgb)).confidence_masks], -1)
        return cv2.resize(masks.astype(np.float32), (rgb.shape[1] // 4, rgb.shape[0] // 4), interpolation=cv2.INTER_AREA)


def off_ground(photo):
    """How far each dot of a photograph is from the grey behind the man."""
    edge = np.concatenate((photo[:80, :200].reshape(-1, 3), photo[:80, -200:].reshape(-1, 3)))
    return np.abs(photo.astype(np.int16) - np.median(edge, 0).astype(np.int16)).max(-1)


def person_in(photo):
    """Which dots of a photograph are the man and which the grey behind him."""
    mask = cv2.morphologyEx((off_ground(photo) > 26).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    count, which, about, _ = cv2.connectedComponentsWithStats(mask)
    man = which == 1 + int(np.argmax(about[1:, cv2.CC_STAT_AREA])) if count > 1 else mask > 0
    return cv2.morphologyEx(man.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((25, 25), np.uint8)) > 0


def filled(photo, man, hair=None):
    """The photograph with the man's own colours carried on past his outline, so a dot that just misses him is still him.
    Where he has hair (`hair`, how sure that is), the grey that shows between his locks near the outline goes as well."""
    sure = cv2.erode(man.astype(np.uint8), np.ones((7, 7), np.uint8))
    if hair is not None:
        far = cv2.distanceTransform(man.astype(np.uint8), cv2.DIST_L2, 5)
        through = ((off_ground(photo) < 34) & (hair > 0.4) & (far < 80)).astype(np.uint8)
        through = cv2.morphologyEx(through, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
        sure &= 1 - cv2.dilate(through, np.ones((7, 7), np.uint8))
        sure = cv2.morphologyEx(sure, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    _, label = cv2.distanceTransformWithLabels(1 - sure, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    rows, columns = np.nonzero(sure)
    home = np.zeros((label.max() + 1, 2), int)
    home[label[rows, columns]] = np.stack((rows, columns), 1)
    return photo[home[label, 0], home[label, 1]]


def grey(picture, blur):
    return cv2.GaussianBlur(cv2.cvtColor(picture, cv2.COLOR_RGB2GRAY), (0, 0), blur).astype(np.float32)


def by_outline(solid, man, scale, drop):
    """The way from the flat picture's dots to the photograph's when all there is to go by is the outline: sideways, where the two agree best."""
    way = np.array([[scale, 0, 0], [0, scale, drop]], np.float32)
    rows = slice(int(FLAT * 0.06) // 4, int(FLAT * 0.62) // 4)
    outline = cv2.resize(man.astype(np.uint8), None, fx=0.25, fy=0.25, interpolation=cv2.INTER_NEAREST)
    small = cv2.resize(solid.astype(np.uint8), None, fx=0.25, fy=0.25, interpolation=cv2.INTER_NEAREST).astype(np.float32)
    best = (np.inf, 0)
    for shift in range(-900, 901, 6):
        quarter = way.copy()
        quarter[:, 2] = shift / 4, way[1, 2] / 4
        over = cv2.warpAffine(outline, quarter, small.shape[::-1], flags=cv2.INTER_NEAREST | cv2.WARP_INVERSE_MAP)
        best = min(best, (float(np.abs(over[rows].astype(np.float32) - small[rows]).mean()), shift))
    way[0, 2] = best[1]
    return way


def box(mask):
    """The box about the largest patch of something: left and right, top and foot. Not what it takes for a face in the grey behind him."""
    _, which, about, _ = cv2.connectedComponentsWithStats((cv2.resize(mask, None, fx=4, fy=4) > 0.5).astype(np.uint8))
    whole = which == 1 + int(np.argmax(about[1:, cv2.CC_STAT_AREA]))
    return np.percentile(np.stack(np.nonzero(whole)[::-1]), (1, 99), axis=1).T


def by_face(ours, theirs):
    """The way from the side, where the face and the ear stand out in both pictures: from the box about them."""
    (ox, oy), (tx, ty) = box(ours), box(theirs)
    wide, tall = np.ptp(tx) / np.ptp(ox), np.ptp(ty) / np.ptp(oy)
    return np.array([[wide, 0, tx.mean() - wide * ox.mean()], [0, tall, ty.mean() - tall * oy.mean()]], np.float32)


def settle(flat, photo, way, where, blur=3.0):
    """Lets a rough way slide, stretch and lean until light and dark agree best, judged where it is told to look. In half the size: that is fine enough."""
    half = lambda im: cv2.resize(im, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)
    small = way.copy()
    small[:, 2] /= 2
    stop = (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 80, 1e-5)
    try:
        agree, small = cv2.findTransformECC(half(grey(flat, blur)), half(grey(photo, blur)), small, cv2.MOTION_AFFINE, stop, half(where.astype(np.uint8) * 255) // 255 * 255, 5)
    except cv2.error:
        return way, 0.0
    small[:, 2] *= 2
    if np.abs(small[[0, 1], [0, 1]] / way[[0, 1], [0, 1]] - 1).max() > 0.1:  # that is no head of his
        return way, 0.0
    return small, agree


def everywhere(way):
    """A way as what it is at every dot of the flat picture: where in the photograph that dot is."""
    at = np.stack(np.meshgrid(np.arange(FLAT) + 0.5, np.arange(FLAT) + 0.5), -1)
    return (at @ way[:, :2].T + way[:, 2]).astype(np.float32)


def drift(flat, solid, photo, field, scale, blur=22.0):
    """What is still off with a way as it stands, in the photograph's dots, smooth from place to place."""
    half = lambda im: cv2.resize(im, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)
    over = cv2.remap(photo, field[..., 0] - 0.5, field[..., 1] - 0.5, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)

    def level(im):
        """Light and shade differ between the two: compare how each dot differs from what is about it."""
        im = half(grey(im, 2.0))
        off = im - cv2.GaussianBlur(im, (0, 0), 24)
        return np.clip(off / (np.sqrt(cv2.GaussianBlur(off * off, (0, 0), 24)) + 6) * 42 + 128, 0, 255).astype(np.uint8)

    flow = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    flow.setVariationalRefinementIterations(5)
    moved = flow.calc(level(flat), level(over), None)
    trust = half(cv2.erode(solid.astype(np.uint8), np.ones((15, 15), np.uint8)).astype(np.float32))
    trust = trust * (np.linalg.norm(moved, axis=-1) < 16)
    weight = cv2.GaussianBlur(trust, (0, 0), blur / 2) + 0.02
    eased = np.stack([cv2.GaussianBlur(moved[..., k] * trust, (0, 0), blur / 2) / weight for k in (0, 1)], -1)
    return cv2.resize(eased.astype(np.float32), (FLAT, FLAT), interpolation=cv2.INTER_LINEAR) * 2 * np.float32(scale)


def weld(points, faces):
    """The scan with one point where the picture's seams gave it two or more."""
    _, first, to = np.unique(np.round(points * 1e5).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    faces = to.reshape(-1)[faces]
    good = (faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 2] != faces[:, 0])
    return points[first], faces[good]


def round_the_neck(points, centre):
    """How far round the neck a point is, as seen from above: nought in front, growing to his left."""
    return np.arctan2(points[..., 0] - centre[0], points[..., 2] - centre[2])


def outline(points, centre, steps=180):
    """How far out a ring is in each direction from its middle, the ring being points in any order."""
    at, far = round_the_neck(points, centre), np.hypot(points[:, 0] - centre[0], points[:, 2] - centre[2])
    order = np.argsort(at)
    turn = np.linspace(-np.pi, np.pi, steps, endpoint=False)
    return turn, np.interp(turn, at[order], far[order], period=2 * np.pi)


def set_down(points, faces, eyes, chin, ring_points):
    """Sets a head, already true to its photographs, on the athlete's neck. Returns where every point goes, and what was done."""
    left, right = eyes
    middle = (left + right) / 2
    size = np.sqrt((PUPILS / np.linalg.norm(left - right)) * (FACE / (middle[1] - chin[1])))
    out = (points - np.array((middle[0], middle[1], 0.0))) * size + np.array((0.0, EYES, 0.0))
    # fore and aft it stands where its neck stands on the body's
    where = ring_points.mean(0)
    for _ in range(12):
        near = np.abs(neck.above(out)) < 0.006
        round_ = out[near & (np.abs(out[:, 0]) < 0.11)]
        off = where[2] - (round_[:, 2].min() + round_[:, 2].max()) / 2
        out[:, 2] += off
        if abs(off) < 1e-5:
            break
    return out, size


def ease_in(points, faces, ring_points):
    """Eases the foot of the neck into the body's ring: all the way at the cut, and less and less above it."""
    centre = ring_points.mean(0)
    mesh = {"POSITION": points, "NORMAL": normals(points, faces), "index": faces, "JOINTS_0": np.zeros((len(points), 4), int), "WEIGHTS_0": np.tile((1.0, 0, 0, 0), (len(points), 1))}
    low = neck.cut(mesh, 0.0, keep_below=False)
    own = low["POSITION"][neck.ring(low, 0.0)]
    turn, wide = outline(own, centre)
    _, body = outline(ring_points, centre)
    h = neck.above(points)
    at = round_the_neck(points, centre)
    share = np.where(h < EASE, 1 - smooth(h / EASE), 0.0)
    far = np.hypot(points[:, 0] - centre[0], points[:, 2] - centre[2])
    was = np.interp(at, turn, wide, period=2 * np.pi)
    wanted = np.interp(at, turn, body, period=2 * np.pi)
    # only what is the neck moves. A chin or a beard hangs in front of it, further out than the neck ever is
    is_neck = 1 - smooth((far / np.maximum(was, 1e-6) - 1.12) / 0.25)
    grow = 1 + (wanted / was - 1) * share * np.where(h < 0.01, 1.0, is_neck)
    out = points.copy()
    out[:, 0] = centre[0] + (points[:, 0] - centre[0]) * grow
    out[:, 2] = centre[2] + (points[:, 2] - centre[2]) * grow
    # going out or in along the cut also means going up or down it
    slide = np.where(h < EASE, share, 0.0) * np.where(h < 0.01, 1.0, is_neck)
    out[:, 1] -= neck.SLOPE * (out[:, 2] - points[:, 2]) * slide
    return out, own


def make(who, read, debug=None):
    points, uv, faces, ink = load(who)
    flats = flat_views(points, uv, faces, ink)
    photos = {side: np.asarray(Image.open(os.path.join(HEADS, "views", f"{who}_{side}.jpg")).convert("RGB")) for side in SIDES}
    men = {side: person_in(photo) for side, photo in photos.items()}
    kinds = {side: read.kinds(photo) for side, photo in photos.items()}
    if who in SHAVED:
        for kind in kinds.values():
            kind[..., FACE_SKIN] += kind[..., HAIR]
            kind[..., HAIR] = 0
    ours, theirs = read.marks(flats["front"][0]), read.marks(photos["front"])
    fit = np.linalg.lstsq(np.c_[ours, np.ones(len(ours))], theirs, rcond=None)[0].T
    scale = (fit[0, 0] + fit[1, 1]) / 2
    way, field = {}, {}
    for side in SIDES:
        flat, solid, _ = flats[side]
        size, agree, note = photos[side].shape[1::-1], 1.0, ""
        if side == "front":  # the face's own points say it best
            way[side] = fit.astype(np.float32)
            field[side] = everywhere(way[side])
        else:
            head = np.zeros(size[::-1], bool)
            head[int(size[1] * 0.02) : int(size[1] * 0.76)] = True
            way[side], agree = settle(flat, photos[side], by_outline(solid, men[side], scale, fit[1, 2]), head)
            field[side] = everywhere(way[side])
        if side in ("left", "right") and who not in SHAVED:
            # big hair is never the same shape twice: up to the ear the face has the say, and behind it the whole head
            ours_, theirs_ = read.kinds(flat)[..., FACE_SKIN], kinds[side][..., FACE_SKIN]
            face = cv2.dilate((cv2.resize(theirs_, size) > 0.5).astype(np.uint8), np.ones((61, 61), np.uint8)) > 0
            near, sure = settle(flat, photos[side], by_face(ours_, theirs_), face)
            ear = box(ours_)[0]
            across = np.arange(FLAT) + 0.5
            behind = smooth((across - ear[1]) / 260 if side == "left" else (ear[0] - across) / 260)[None, :, None].astype(np.float32)
            field[side] = everywhere(near) * (1 - behind) + field[side] * behind
            note = f", face {near[0, 0]:.3f} by {near[1, 1]:.3f} ({sure:.2f})"
            way[side] = (way[side] + near) / 2
        off = drift(flat, solid, photos[side], field[side], scale)
        field[side] = field[side] + off
        say(who, side, f"agrees {agree:.3f}, stretched {way[side][0, 0]:.3f} by {way[side][1, 1]:.3f}{note}, drifts up to {np.abs(off).max():.0f} dots")
    # the face has points to hold on to: the front photograph goes exactly on those
    left_over = theirs - np.stack([sample(field["front"][..., k], *ours.T) for k in (0, 1)], -1)
    from scipy.interpolate import RBFInterpolator

    pull = RBFInterpolator(ours, left_over, kernel="thin_plate_spline", smoothing=60.0)
    grid = np.stack(np.meshgrid(np.arange(0, FLAT, 16) + 8.0, np.arange(0, FLAT, 16) + 8.0), -1)
    face = pull(grid.reshape(-1, 2)).reshape(*grid.shape[:2], 2)
    inside = np.zeros((FLAT, FLAT), np.uint8)
    cv2.fillConvexPoly(inside, cv2.convexHull(ours.astype(np.float32))[:, 0].astype(np.int32), 1)
    inside = cv2.GaussianBlur(cv2.erode(inside, np.ones((25, 25), np.uint8)).astype(np.float32), (0, 0), 14)[..., None]
    field["front"] = field["front"] + cv2.resize(face.astype(np.float32), (FLAT, FLAT), interpolation=cv2.INTER_CUBIC) * inside
    # how much too wide, tall and deep the scan is, against its photographs
    tall = np.mean([way[side][1, 1] for side in SIDES])
    true = np.array((np.mean((way["front"][0, 0], way["back"][0, 0])), tall, np.mean((way["left"][0, 0], way["right"][0, 0])))) / tall
    say(who, "the scan is made", " by ".join(f"{v:.3f}" for v in true), "as wide, tall and deep")
    solid = flats["front"][2]
    spot = lambda k: solid[int(ours[k][1]), int(ours[k][0])]
    # the pupils (468 is his right eye, 473 his left) and the foot of the chin
    eyes, chin = (spot(473) * true, spot(468) * true), spot(152) * true
    bare, triangles = weld(points, faces)
    (_, body), *_ = neck.bodies(os.path.join(ATHLETE, "athlete_raw.glb"))[0]
    body = neck.cut(body, 0.0)
    ring_points = body["POSITION"][neck.ring(body, 0.0)]
    placed, size = set_down(bare * true, triangles, eyes, chin, ring_points)
    eased, own = ease_in(placed, triangles, ring_points)
    # nothing far under the cut is wanted: what is left of the shoulders goes
    keep = (neck.above(eased) > -0.02)[triangles].all(1)
    used = np.unique(triangles[keep])
    to = np.full(len(eased), -1)
    to[used] = np.arange(len(used))
    triangles = to[triangles[keep]]
    fine = {"points": eased[used], "scan": bare[used], "faces": triangles}
    # each point's place in the scan's own picture, for what no photograph shows
    fine["uv"] = uv[cKDTree(points).query(bare[used])[1]]
    fine["normals"] = normals(fine["points"], triangles)
    shift = placed[0] - bare[0] * true * size
    to_place = lambda p: p * true * size + shift
    front = to_place(solid[np.clip(ours[:, 1].astype(int), 0, FLAT - 1), np.clip(ours[:, 0].astype(int), 0, FLAT - 1)])
    say(who, f"size {size:.4f}, nose {front[1].round(3)}, chin {front[152].round(3)}, top {fine['points'][:, 1].max():.3f}, neck was {np.ptp(own[:, 0]):.3f} wide and {np.ptp(own[:, 2]):.3f} deep, body's {np.ptp(ring_points[:, 0]):.3f} and {np.ptp(ring_points[:, 2]):.3f}, {len(triangles)} triangles")
    os.makedirs(WORK, exist_ok=True)
    np.savez_compressed(os.path.join(WORK, f"{who}_fine.npz"), **fine, marks=front, photo_marks=theirs, true=true, size=size, shift=shift, **{f"kinds_{s}": np.round(kinds[s] * 255).astype(np.uint8) for s in SIDES}, **{f"field_{s}": cv2.resize(field[s], None, fx=0.25, fy=0.25, interpolation=cv2.INTER_AREA) for s in SIDES})
    if debug:
        panels = []
        for side in SIDES:
            over = cv2.remap(photos[side], field[side][..., 0] - 0.5, field[side][..., 1] - 0.5, cv2.INTER_LINEAR)
            flat = flats[side][0]
            chess = (np.add.outer(np.arange(FLAT) // 60, np.arange(FLAT) // 60) % 2)[..., None]
            panels.append(np.where(chess == 1, flat, over)[80:1080, 300:1300])
        cv2.imwrite(debug, cv2.resize(np.vstack((np.hstack(panels[:2]), np.hstack(panels[2:]))), None, fx=0.6, fy=0.6, interpolation=cv2.INTER_AREA)[..., ::-1])


if __name__ == "__main__":
    read = Reader()
    for who in [a for a in sys.argv[1:] if not a.startswith("--")]:
        make(who, read, os.path.join(WORK, f"{who}_chess.jpg") if "--look" in sys.argv else None)
