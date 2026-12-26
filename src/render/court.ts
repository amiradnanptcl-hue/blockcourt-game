import {
  CanvasTexture,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
} from "three";
import type { CourtLook } from "../levels/types";
import {
  BACKBOARD_FACE_Z,
  BASELINE_Z,
  CIRCLE_RADIUS,
  COURT_WIDTH,
  FREE_THROW_FROM_BASELINE,
  HALF_COURT_LENGTH,
  KEY_WIDTH,
  RESTRICTED_RADIUS,
  THREE_POINT_CORNER_X,
  THREE_POINT_RADIUS,
} from "../sim/constants";
import { makeCanvas, paintGrain } from "./canvas";

// The painted court covers a 17 m square: the half court plus a margin of apron.
const SPAN = 17;
const X0 = -SPAN / 2;
const Z0 = BASELINE_Z - 2;
const LINE = 0.05;

function paintCourt(look: CourtLook, px: number): HTMLCanvasElement {
  const [canvas, g] = makeCanvas(px, px);
  const s = px / SPAN;
  const X = (x: number) => (x - X0) * s;
  const Z = (z: number) => (z - Z0) * s;
  const half = COURT_WIDTH / 2;
  const zHalfway = BASELINE_Z + HALF_COURT_LENGTH;
  const zFreeThrow = BASELINE_Z + FREE_THROW_FROM_BASELINE;

  g.fillStyle = look.apron;
  g.fillRect(0, 0, px, px);
  g.fillStyle = look.surface;
  g.fillRect(X(-half), Z(BASELINE_Z), COURT_WIDTH * s, HALF_COURT_LENGTH * s);
  g.fillStyle = look.key;
  g.fillRect(X(-KEY_WIDTH / 2), Z(BASELINE_Z), KEY_WIDTH * s, FREE_THROW_FROM_BASELINE * s);
  // Centre circle, the half that lies in this half of the court.
  g.beginPath();
  g.arc(X(0), Z(zHalfway), CIRCLE_RADIUS * s, Math.PI, Math.PI * 2);
  g.fill();

  g.strokeStyle = look.lines;
  g.lineWidth = LINE * s;
  g.lineCap = "butt";
  const inset = (LINE * s) / 2;
  g.strokeRect(X(-half) + inset, Z(BASELINE_Z) + inset, COURT_WIDTH * s - inset * 2, HALF_COURT_LENGTH * s - inset * 2);
  g.strokeRect(X(-KEY_WIDTH / 2), Z(BASELINE_Z) + inset, KEY_WIDTH * s, FREE_THROW_FROM_BASELINE * s - inset);

  g.beginPath();
  g.arc(X(0), Z(zHalfway), CIRCLE_RADIUS * s, Math.PI, Math.PI * 2);
  g.stroke();

  // Free-throw circle: solid outside the key, dashed inside.
  g.beginPath();
  g.arc(X(0), Z(zFreeThrow), CIRCLE_RADIUS * s, 0, Math.PI);
  g.stroke();
  g.save();
  g.setLineDash([0.32 * s, 0.32 * s]);
  g.beginPath();
  g.arc(X(0), Z(zFreeThrow), CIRCLE_RADIUS * s, Math.PI, Math.PI * 2);
  g.stroke();
  g.restore();

  // Three-point line: straight from the baseline, then the arc round the basket.
  const zJoin = Math.sqrt(THREE_POINT_RADIUS ** 2 - THREE_POINT_CORNER_X ** 2);
  const a = Math.atan2(zJoin, THREE_POINT_CORNER_X);
  g.beginPath();
  g.moveTo(X(THREE_POINT_CORNER_X), Z(BASELINE_Z));
  g.lineTo(X(THREE_POINT_CORNER_X), Z(zJoin));
  g.arc(X(0), Z(0), THREE_POINT_RADIUS * s, a, Math.PI - a);
  g.lineTo(X(-THREE_POINT_CORNER_X), Z(BASELINE_Z));
  g.stroke();

  // Restricted area under the basket.
  g.beginPath();
  g.moveTo(X(RESTRICTED_RADIUS), Z(BACKBOARD_FACE_Z));
  g.lineTo(X(RESTRICTED_RADIUS), Z(0));
  g.arc(X(0), Z(0), RESTRICTED_RADIUS * s, 0, Math.PI);
  g.lineTo(X(-RESTRICTED_RADIUS), Z(BACKBOARD_FACE_Z));
  g.stroke();

  paintGrain(g, px, px, 1, 0.012);
  return canvas;
}

function paintAsphalt(look: CourtLook): HTMLCanvasElement {
  const [canvas, g] = makeCanvas(256, 256);
  g.fillStyle = look.apron;
  g.fillRect(0, 0, 256, 256);
  paintGrain(g, 256, 256, 2, 0.05);
  return canvas;
}

export function buildCourt(look: CourtLook, maxAnisotropy: number): Group {
  const group = new Group();
  group.name = "court";

  const courtTex = new CanvasTexture(paintCourt(look, 2048));
  courtTex.colorSpace = SRGBColorSpace;
  courtTex.anisotropy = Math.min(8, maxAnisotropy);
  const court = new Mesh(
    new PlaneGeometry(SPAN, SPAN),
    new MeshStandardMaterial({ map: courtTex, roughness: 0.86, metalness: 0 }),
  );
  court.rotation.x = -Math.PI / 2;
  court.position.set(X0 + SPAN / 2, 0, Z0 + SPAN / 2);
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
