// The basket out of doors: a painted board on an arm from one post in the ground.
//
// In its own space the middle of the ring is over the origin and the court is towards +z.
import {
  BoxGeometry,
  type BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  TorusGeometry,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { CourtLook } from "../levels/types";
import {
  BACKBOARD_BOTTOM,
  BACKBOARD_FACE_Z,
  BACKBOARD_HEIGHT,
  BACKBOARD_THICKNESS,
  BACKBOARD_WIDTH,
  RIM_HEIGHT,
  RIM_INNER_RADIUS,
  RIM_TUBE_RADIUS,
} from "../sim/constants";
import { Sprung } from "./basket";
import { makeCanvas, paintGrain } from "./canvas";
import { NET_COLUMNS } from "./net";

const POLE_Z = -2.75;

function paintBoard(look: CourtLook): HTMLCanvasElement {
  const w = 512;
  const h = Math.round((w * BACKBOARD_HEIGHT) / BACKBOARD_WIDTH);
  const s = w / BACKBOARD_WIDTH;
  const [canvas, g] = makeCanvas(w, h);
  g.fillStyle = "#f2f0ea";
  g.fillRect(0, 0, w, h);
  paintGrain(g, w, h, 3, 0.002, 0);
  const edge = 0.05 * s;
  g.strokeStyle = "#1f1f1f";
  g.lineWidth = edge;
  g.strokeRect(edge / 2, edge / 2, w - edge, h - edge);
  // Target square: 0.59 x 0.45 m, its bottom edge level with the rim.
  const sw = 0.59 * s;
  const sh = 0.45 * s;
  const bottom = h - (RIM_HEIGHT - BACKBOARD_BOTTOM) * s;
  g.strokeStyle = look.key;
  g.lineWidth = 0.05 * s;
  g.strokeRect((w - sw) / 2, bottom - sh, sw, sh);
  return canvas;
}

/** The cord of its net, out in the light of day. */
const CORD = "#efece4";
/** How far it tips under somebody who hangs on the ring, in radians. It is one post in the ground. */
const DIPS = 0.0055;

export class Hoop extends Sprung {
  // Every part can fade, so every material is one that blends. Blending is chosen when a
  // material is first drawn, and changing it later would stall a frame.
  private readonly materials: MeshStandardMaterial[] = [];

  /**
   * `glow` is how much of its own light the face of the board gives. A match is seen from
   * both ends and the sun can only be in front of one board, so a little keeps a white
   * board white in the shade. `square` is whether the board's own shadow is drawn: under a
   * low light it is a hard black square in the middle of the play.
   */
  constructor(look: CourtLook, glow = 0, square = true) {
    super(POLE_Z, DIPS, CORD);
    this.group.name = "hoop";
    const boardY = BACKBOARD_BOTTOM + BACKBOARD_HEIGHT / 2;

    const steel = new MeshStandardMaterial({ color: look.pole, roughness: 0.6, metalness: 0.15, transparent: true });
    const poleHeight = BACKBOARD_BOTTOM + 0.55;
    const armLength = BACKBOARD_FACE_Z - BACKBOARD_THICKNESS - POLE_Z;
    this.part(this.stand, steel, true, [
      new CylinderGeometry(0.085, 0.095, poleHeight, 16).translate(0, poleHeight / 2, POLE_Z),
      new BoxGeometry(0.1, 0.1, armLength).translate(0, BACKBOARD_BOTTOM + 0.45, POLE_Z + armLength / 2),
      new BoxGeometry(0.07, 0.07, armLength * 1.08).rotateX(0.36).translate(0, BACKBOARD_BOTTOM + 0.1, POLE_Z + armLength / 2),
    ]);

    const board = new MeshStandardMaterial({ color: "#cfccc5", roughness: 0.5, transparent: true });
    this.part(this.stand, board, square, [new BoxGeometry(BACKBOARD_WIDTH, BACKBOARD_HEIGHT, BACKBOARD_THICKNESS).translate(0, boardY, BACKBOARD_FACE_Z - BACKBOARD_THICKNESS / 2)]);

    // The box behind it throws the shadow.
    const paint = new CanvasTexture(paintBoard(look));
    paint.colorSpace = SRGBColorSpace;
    const face = new MeshStandardMaterial({ map: paint, roughness: 0.42, transparent: true, emissive: "#ffffff", emissiveMap: paint, emissiveIntensity: glow });
    this.part(this.stand, face, false, [new PlaneGeometry(BACKBOARD_WIDTH, BACKBOARD_HEIGHT).translate(0, boardY, BACKBOARD_FACE_Z + 0.001)]).receiveShadow = true;

    // The ring hangs from the board: a plate on it, an arm out to the iron, and a hook for each loop of the net.
    const rim = new MeshStandardMaterial({ color: look.rim, roughness: 0.45, metalness: 0.15, transparent: true });
    const reach = -BACKBOARD_FACE_Z - RIM_INNER_RADIUS;
    const iron: BufferGeometry[] = [
      new TorusGeometry(RIM_INNER_RADIUS + RIM_TUBE_RADIUS, RIM_TUBE_RADIUS, 8, 40).rotateX(Math.PI / 2).translate(0, 0, -BACKBOARD_FACE_Z),
      new BoxGeometry(0.16, 0.11, 0.018).translate(0, -0.02, 0.01),
      new BoxGeometry(0.12, 0.04, reach).translate(0, -0.012, reach / 2),
    ];
    for (let i = 0; i < NET_COLUMNS; i++) {
      const a = (i / NET_COLUMNS) * Math.PI * 2;
      iron.push(new BoxGeometry(0.008, 0.02, 0.008).translate(Math.cos(a) * RIM_INNER_RADIUS, -0.014, Math.sin(a) * RIM_INNER_RADIUS - BACKBOARD_FACE_Z));
    }
    this.part(this.ring, rim, true, iron);
  }

  private part(to: Group, material: MeshStandardMaterial, shades: boolean, shapes: BufferGeometry[]): Mesh {
    const shape = shapes.length > 1 ? mergeGeometries(shapes) : shapes[0];
    if (!shape) throw new Error("The basket's parts do not fit together");
    const mesh = new Mesh(shape, material);
    mesh.castShadow = shades;
    this.materials.push(material);
    to.add(mesh);
    return mesh;
  }

  protected fade(share: number): void {
    for (const m of this.materials) m.opacity = share;
  }
}
