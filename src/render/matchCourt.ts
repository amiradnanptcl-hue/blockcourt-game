// The full court for a match: both halves, painted once into a texture. The origin is the
// centre spot and the baskets sit at z = -HOOP_Z and z = +HOOP_Z, as in the simulation.
import { CanvasTexture, Group, Mesh, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace } from "three";
import type { CourtLook } from "../levels/types";
import {
  BACKBOARD_FACE_Z,
  BASELINE_Z,
  CIRCLE_RADIUS,
  FREE_THROW_FROM_BASELINE,
  KEY_WIDTH,
  RESTRICTED_RADIUS,
  THREE_POINT_CORNER_X,
  THREE_POINT_RADIUS,
} from "../sim/constants";
import { HALF_LENGTH, HALF_WIDTH, HOOP_Z } from "../sim/match/court";
import { makeCanvas, paintGrain } from "./canvas";

/** Apron painted round the court, in metres. */
const MARGIN = 2;
const SPAN_X = 2 * (HALF_WIDTH + MARGIN);
const SPAN_Z = 2 * (HALF_LENGTH + MARGIN);
const PX_PER_M = 72;
const LINE = 0.05;

/** One end's markings, drawn in that basket's own terms: basket at the origin, court towards +z. */
function paintEnd(g: CanvasRenderingContext2D, look: CourtLook, fill: boolean): void {
  const zFreeThrow = BASELINE_Z + FREE_THROW_FROM_BASELINE;
  if (fill) {
    g.fillStyle = look.key;
    g.fillRect(-KEY_WIDTH / 2, BASELINE_Z, KEY_WIDTH, FREE_THROW_FROM_BASELINE);
    return;
  }
  g.strokeRect(-KEY_WIDTH / 2, BASELINE_Z, KEY_WIDTH, FREE_THROW_FROM_BASELINE);

  // Free-throw circle: solid outside the key, dashed inside.
  g.beginPath();
  g.arc(0, zFreeThrow, CIRCLE_RADIUS, 0, Math.PI);
  g.stroke();
  g.save();
  g.setLineDash([0.32, 0.32]);
  g.beginPath();
  g.arc(0, zFreeThrow, CIRCLE_RADIUS, Math.PI, Math.PI * 2);
  g.stroke();
  g.restore();

  // Three-point line: straight from the baseline, then the arc round the basket.
  const zJoin = Math.sqrt(THREE_POINT_RADIUS ** 2 - THREE_POINT_CORNER_X ** 2);
  const a = Math.atan2(zJoin, THREE_POINT_CORNER_X);
  g.beginPath();
  g.moveTo(THREE_POINT_CORNER_X, BASELINE_Z);
  g.lineTo(THREE_POINT_CORNER_X, zJoin);
  g.arc(0, 0, THREE_POINT_RADIUS, a, Math.PI - a);
  g.lineTo(-THREE_POINT_CORNER_X, BASELINE_Z);
  g.stroke();

  // Restricted area under the basket.
  g.beginPath();
  g.moveTo(RESTRICTED_RADIUS, BACKBOARD_FACE_Z);
  g.lineTo(RESTRICTED_RADIUS, 0);
  g.arc(0, 0, RESTRICTED_RADIUS, 0, Math.PI);
  g.lineTo(-RESTRICTED_RADIUS, BACKBOARD_FACE_Z);
  g.stroke();
}

function paintCourt(look: CourtLook): HTMLCanvasElement {
  const w = Math.round(SPAN_X * PX_PER_M);
  const h = Math.round(SPAN_Z * PX_PER_M);
  const [canvas, g] = makeCanvas(w, h);
  const s = PX_PER_M;
  const ox = (SPAN_X / 2) * s;
  const oz = (SPAN_Z / 2) * s;

  g.fillStyle = look.apron;
  g.fillRect(0, 0, w, h);

  // From here on, drawing is in metres from the centre spot.
  g.setTransform(s, 0, 0, s, ox, oz);
  g.fillStyle = look.surface;
  g.fillRect(-HALF_WIDTH, -HALF_LENGTH, HALF_WIDTH * 2, HALF_LENGTH * 2);
  g.fillStyle = look.key;
  g.beginPath();
  g.arc(0, 0, CIRCLE_RADIUS, 0, Math.PI * 2);
  g.fill();

  g.strokeStyle = look.lines;
  g.lineWidth = LINE;
  g.lineCap = "butt";
  for (const fill of [true, false]) {
    for (const sign of [-1, 1]) {
      // The basket at z = sign * HOOP_Z, turned so that its court runs towards the middle.
      g.setTransform(-sign * s, 0, 0, -sign * s, ox, oz + sign * HOOP_Z * s);
      paintEnd(g, look, fill);
    }
  }

  g.setTransform(s, 0, 0, s, ox, oz);
  g.strokeRect(-HALF_WIDTH + LINE / 2, -HALF_LENGTH + LINE / 2, HALF_WIDTH * 2 - LINE, HALF_LENGTH * 2 - LINE);
  g.beginPath();
  g.moveTo(-HALF_WIDTH, 0);
  g.lineTo(HALF_WIDTH, 0);
  g.stroke();
  g.beginPath();
  g.arc(0, 0, CIRCLE_RADIUS, 0, Math.PI * 2);
  g.stroke();

  g.setTransform(1, 0, 0, 1, 0, 0);
  paintGrain(g, w, h, 1, 0.012);
  return canvas;
}

function paintAsphalt(look: CourtLook): HTMLCanvasElement {
  const [canvas, g] = makeCanvas(256, 256);
  g.fillStyle = look.apron;
  g.fillRect(0, 0, 256, 256);
  paintGrain(g, 256, 256, 2, 0.05);
  return canvas;
}

export function buildMatchCourt(look: CourtLook, maxAnisotropy: number): Group {
  const group = new Group();
  group.name = "court";

  const courtTex = new CanvasTexture(paintCourt(look));
  courtTex.colorSpace = SRGBColorSpace;
  courtTex.anisotropy = Math.min(8, maxAnisotropy);
  const court = new Mesh(
    new PlaneGeometry(SPAN_X, SPAN_Z),
    new MeshStandardMaterial({ map: courtTex, roughness: 0.86, metalness: 0 }),
  );
  court.rotation.x = -Math.PI / 2;
  court.receiveShadow = true;
  group.add(court);

  const groundTex = new CanvasTexture(paintAsphalt(look));
  groundTex.colorSpace = SRGBColorSpace;
  groundTex.wrapS = groundTex.wrapT = RepeatWrapping;
  groundTex.repeat.set(90, 90);
  groundTex.anisotropy = Math.min(4, maxAnisotropy);
  const ground = new Mesh(
    new PlaneGeometry(240, 240),
    new MeshStandardMaterial({ map: groundTex, roughness: 0.95, metalness: 0 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.003;
  ground.receiveShadow = true;
  group.add(ground);

  return group;
}
