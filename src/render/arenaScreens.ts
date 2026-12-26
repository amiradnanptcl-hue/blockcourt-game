// What gives light in the arena: the screens round the court, the ribbon on the upper deck, the
// lamps in the roof and the big scoreboard over the centre spot.
import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  ShaderMaterial,
  SRGBColorSpace,
  Uint16BufferAttribute,
} from "three";
import { LOGO } from "../brand";
import type { Banner } from "../levels/matchUp";
import { type ArenaUniforms, LED_CHUNK, STRIP_LENGTH } from "./arenaFloor";
import { along, BOARDS, CUBE, PIECES, RIBBON, ROOF } from "./arenaPlan";
import { makeCanvas } from "./canvas";
import { crestOf } from "./crests";
import { logoTile } from "./logo";

const enum Kind {
  Board = 0,
  Ribbon = 1,
  Lamp = 2,
}

class Faces {
  readonly at: number[] = [];
  readonly led: number[] = [];
  readonly index: number[] = [];

  /** Corners anticlockwise from the front, from the foot at its left. `r0` and `r1` are the metres along at the left and right. */
  add(p: readonly (readonly [number, number, number])[], r0: number, r1: number, kind: Kind): void {
    const n = this.at.length / 3;
    p.forEach((v, i) => {
      this.at.push(...v);
      this.led.push(i === 0 || i === 3 ? r0 : r1, i < 2 ? 0 : 1, kind);
    });
    this.index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
}

/** Where each lamp in the roof hangs. The floor's mirror (arenaFloor.ts) lays them out by the same rule. */
export const LAMPS: readonly (readonly [number, number])[] = (() => {
  const lamps: [number, number][] = [];
  for (const x of [-5.4, 5.4]) for (let z = -15; z <= 15; z += 3) lamps.push([x, z]);
  return lamps;
})();

function buildFaces(): BufferGeometry {
  const f = new Faces();
  for (const { from, to, height } of BOARDS) {
    const [ax, az] = from;
    const [bx, bz] = to;
    const end = Math.abs(az) > Math.abs(ax) && Math.abs(az - bz) < 0.01;
    // Metres along, counted the way the floor's mirror counts them, so both show the same thing.
    const run = (x: number, z: number): number => (end ? -Math.sign(az) * x : Math.sign(ax) * z);
    f.add([[ax, 0.03, az], [bx, 0.03, bz], [bx, height, bz], [ax, height, az]], run(ax, az), run(bx, bz), Kind.Board);
  }
  // The ribbon goes all the way round. Its length is stretched a hair, so the strip meets itself.
  let total = 0;
  const lengths = PIECES.map((p) => (p.length > 0 ? p.length : (p.to - p.from) * (4.5 + RIBBON.out)));
  for (const l of lengths) total += l;
  const scale = (Math.round(total / STRIP_LENGTH) * STRIP_LENGTH) / total;
  let run = 0;
  PIECES.forEach((piece, n) => {
    const parts = piece.length > 0 ? 1 : 12;
    const length = ((lengths[n] ?? 0) * scale) / parts;
    for (let i = 0; i < parts; i++) {
      const p = along(piece, i / parts, RIBBON.out);
      const q = along(piece, (i + 1) / parts, RIBBON.out);
      // Seen from the court, the way round runs from right to left.
      f.add([[q.x, RIBBON.low, q.z], [p.x, RIBBON.low, p.z], [p.x, RIBBON.high, p.z], [q.x, RIBBON.high, q.z]], -run - length, -run, Kind.Ribbon);
      run += length;
    }
  });
  const y = ROOF - 2;
  for (const [x, z] of LAMPS) f.add([[x - 0.45, y, z - 0.9], [x + 0.45, y, z - 0.9], [x + 0.45, y, z + 0.9], [x - 0.45, y, z + 0.9]], 0, 1, Kind.Lamp);
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(f.at, 3));
  g.setAttribute("aLed", new Float32BufferAttribute(f.led, 3));
  g.setIndex(new Uint16BufferAttribute(f.index, 1));
  return g;
}

/**
 * The faces of every screen and lamp, in one call. A screen makes its own light, so its colours go
 * to the phone's as they are, past the film curve that everything lit goes through.
 */
export function buildScreens(shared: ArenaUniforms): Mesh {
  const material = new ShaderMaterial({
    uniforms: { ...shared },
    vertexShader: /* glsl */ `
attribute vec3 aLed;
varying vec3 vLed;
void main() {
	vLed = aLed;
	gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`,
    fragmentShader: /* glsl */ `
varying vec3 vLed;
${LED_CHUNK}
void main() {
	vec3 light;
	if ( vLed.z < 0.5 ) light = ledBoard( vLed.x, vLed.y, 0.0 ) * uGlow;
	else if ( vLed.z < 1.5 ) light = ledStrip( uRibbon, vLed.x, vLed.y, 0.0 ) * uGlow;
	else light = vec3( 1.0, 0.99, 0.97 );
	gl_FragColor = vec4( light, 1.0 );
	#include <colorspace_fragment>
}`,
    side: DoubleSide,
  });
  const mesh = new Mesh(buildFaces(), material);
  mesh.name = "arena screens";
  mesh.matrixAutoUpdate = false;
  mesh.frustumCulled = false;
  return mesh;
}

/** The soft burst of light round each lamp, always facing the camera. */
export function buildGlow(): Mesh {
  const at: number[] = [];
  const corner: number[] = [];
  const index: number[] = [];
  for (const [x, z] of LAMPS) {
    const n = at.length / 3;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      at.push(x, ROOF - 2.05, z);
      corner.push(u, v);
    }
    index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(at, 3));
  g.setAttribute("aCorner", new Float32BufferAttribute(corner, 2));
  g.setIndex(new Uint16BufferAttribute(index, 1));
  const mesh = new Mesh(
    g,
    new ShaderMaterial({
      vertexShader: /* glsl */ `
attribute vec2 aCorner;
varying vec2 vCorner;
void main() {
	vCorner = aCorner;
	vec4 at = modelViewMatrix * vec4( position, 1.0 );
	at.xy += aCorner * 3.1;
	gl_Position = projectionMatrix * at;
}`,
      fragmentShader: /* glsl */ `
varying vec2 vCorner;
void main() {
	float d = length( vCorner );
	float glow = max( 0.0, 1.0 - d );
	gl_FragColor = vec4( vec3( 1.0, 0.95, 0.86 ) * ( 0.32 * glow * glow + 0.5 * pow( glow, 7.0 ) ), 1.0 );
}`,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    }),
  );
  mesh.name = "arena glow";
  mesh.matrixAutoUpdate = false;
  mesh.frustumCulled = false;
  return mesh;
}

/** What the big screen shows. */
export interface BoardFacts {
  home: Banner;
  away: Banner;
  homeScore: number;
  awayScore: number;
  /** Whole seconds left in the half. */
  seconds: number;
  period: string;
}

const FACE = '900 {}px "Big Shoulders", "Arial Narrow", Impact, sans-serif';
const font = (size: number): string => FACE.replace("{}", `${size}`);

/** The slope of everything on a page: ten degrees. */
const LEAN = 0.176;

/** A slab that leans the way the ones on the page do, `wide` from its lowest corner on the left to its highest on the right. */
function slab(g: CanvasRenderingContext2D, x: number, y: number, wide: number, tall: number, fill: string | CanvasGradient): void {
  const over = tall * LEAN;
  g.save();
  g.transform(1, 0, -LEAN, 1, x + over + y * LEAN, 0);
  g.beginPath();
  g.roundRect(0, y, wide - over, tall, 12);
  g.fillStyle = fill;
  g.fill();
  g.restore();
}

/** A face of the scoreboard, in the pixels it is painted with. */
const WIDE = 768;
const TALL = 448;
/** Where the time stands on it. It has a small picture of its own, for it is another one every second. */
const TIME = { x: 264, y: 320, wide: 240, tall: 116 };
/** How far off the face that picture hangs, in metres. */
const PROUD = 0.012;
/**
 * How long after a basket the score goes up, in seconds. To paint a whole face takes a slow phone half of
 * the time it has for a picture, and the picture of the basket is the fullest there is. Somebody at the
 * table has to press the button, too.
 */
const LATE = 0.3;
/** A team's crest on it. */
const CREST = 138;

/** Something painted while the match is on, and shown on all four faces, on the part of them it is for. */
class Painted {
  readonly g: CanvasRenderingContext2D;
  readonly faces: Mesh;
  private readonly texture: CanvasTexture;

  constructor(x: number, y: number, wide: number, tall: number, proud: number, name: string) {
    const [canvas, g] = makeCanvas(wide, tall);
    this.g = g;
    // Everything is painted where it stands on the face, whichever part of it this is.
    g.translate(-x, -y);
    this.texture = new CanvasTexture(canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.generateMipmaps = false;
    this.texture.minFilter = LinearFilter;
    this.texture.anisotropy = 4;
    const at: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    const { low, high } = CUBE;
    const top = high - ((high - low) * y) / TALL;
    const foot = high - ((high - low) * (y + tall)) / TALL;
    for (const [ax, az, bx, bz] of [[-CUBE.x, CUBE.z, CUBE.x, CUBE.z], [CUBE.x, CUBE.z, CUBE.x, -CUBE.z], [CUBE.x, -CUBE.z, -CUBE.x, -CUBE.z], [-CUBE.x, -CUBE.z, -CUBE.x, CUBE.z]] as const) {
      const n = at.length / 3;
      const nx = -Math.sign(bz - az) * proud;
      const nz = Math.sign(bx - ax) * proud;
      const p = x / WIDE;
      const q = (x + wide) / WIDE;
      const px = ax + (bx - ax) * p + nx;
      const pz = az + (bz - az) * p + nz;
      const qx = ax + (bx - ax) * q + nx;
      const qz = az + (bz - az) * q + nz;
      at.push(px, foot, pz, qx, foot, qz, qx, top, qz, px, top, pz);
      uv.push(0, 0, 1, 0, 1, 1, 0, 1);
      index.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(at, 3));
    geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
    geometry.setIndex(new Uint16BufferAttribute(index, 1));
    this.faces = new Mesh(geometry, new MeshBasicMaterial({ map: this.texture, toneMapped: false }));
    this.faces.name = name;
  }

  /** The dark of the board over all of it. What is painted next is on a clean face. */
  clean(): void {
    const { g } = this;
    const dark = g.createLinearGradient(0, 0, 0, TALL);
    dark.addColorStop(0, "#1c0c52");
    dark.addColorStop(1, "#0b0426");
    g.fillStyle = dark;
    g.fillRect(0, 0, WIDE, TALL);
    g.textBaseline = "middle";
    this.texture.needsUpdate = true;
  }
}

/** The scoreboard over the centre spot: four faces, painted afresh only when they are in view and out of date. */
export class BigScreen {
  readonly group = new Group();
  private readonly board = new Painted(0, 0, WIDE, TALL, 0, "big screen");
  private readonly time = new Painted(TIME.x, TIME.y, TIME.wide, TIME.tall, PROUD, "big screen time");
  private readonly logo = logoTile(128);
  private words = "";
  private seconds = -1;
  /** For how long the words have been out of date. */
  private since = 0;
  private seen = true;
  /** What is on it should be right in the very next picture. */
  private fresh = true;

  constructor() {
    this.board.faces.onBeforeRender = () => {
      this.seen = true;
    };
    this.group.add(this.board.faces, this.time.faces);
    // A canvas does not wait for a font. What was painted before it came is painted again.
    void document.fonts?.load(font(58)).then(() => {
      this.words = "";
      this.seconds = -1;
      this.due();
    });
  }

  /** The picture is about to be of somewhere else, which may be this. It should not start with an old score. */
  due(): void {
    this.seen = true;
    this.fresh = true;
  }

  show(f: BoardFacts, dt: number): void {
    const words = `${f.homeScore}|${f.awayScore}|${f.period}|${f.home.club}|${f.away.club}|${f.away.glow.foot}`;
    this.since = words === this.words ? 0 : this.since + dt;
    if (!this.seen) return;
    if (words !== this.words && (this.fresh || this.since > LATE)) {
      this.words = words;
      this.seen = false;
      this.write(f);
    }
    if (f.seconds !== this.seconds) {
      this.seconds = f.seconds;
      this.seen = false;
      this.tell(f.seconds);
    }
    this.fresh = false;
  }

  /** The time by itself. */
  private tell(seconds: number): void {
    const { g } = this.time;
    this.time.clean();
    g.fillStyle = seconds <= 10 ? "#ff5aa0" : "#ffe04a";
    g.font = font(118);
    g.textAlign = "center";
    g.fillText(`${Math.floor(seconds / 60)}:${`${seconds % 60}`.padStart(2, "0")}`, WIDE / 2, 386);
  }

  /** Everything but the time. */
  private write(f: BoardFacts): void {
    const { g } = this.board;
    // The colours and the lean are the ones on the page, so the board and the score over the play are one thing.
    this.board.clean();
    g.fillStyle = LOGO.white;
    g.font = font(58);
    g.textAlign = "left";
    const wide = g.measureText("ATOSHI ARENA").width;
    const from = (WIDE - wide - 82) / 2;
    g.drawImage(this.logo, from, 8, 64, 64);
    g.fillText("ATOSHI ARENA", from + 82, 44);
    g.textAlign = "center";
    // Each side in its own lights, with its crest on the outside and its score on the inside.
    for (const [x, { club, name, glow }, score, out] of [
      [18, f.home, f.homeScore, -1],
      [WIDE / 2 + 3, f.away, f.awayScore, 1],
    ] as const) {
      const half = WIDE / 2 - 21;
      const mid = x + half / 2;
      slab(g, x, 100, half, 206, glow.edge);
      const face = g.createLinearGradient(0, 88, 0, 294);
      face.addColorStop(0, glow.top);
      face.addColorStop(1, glow.foot);
      slab(g, x, 88, half, 206, glow.rim);
      slab(g, x, 93, half, 201, face);
      const crest = crestOf(club, () => {
        this.words = "";
        this.due();
      });
      if (crest) g.drawImage(crest, mid + out * 88 - CREST / 2, 150, CREST, CREST);
      g.fillStyle = "#12063a";
      g.font = font(46);
      g.fillText(name, mid + 8, 122, half - 84);
      g.font = font(146);
      g.fillText(`${score}`, mid - out * 64, 224, 190);
    }
    g.fillStyle = "#b9aef0";
    g.font = font(46);
    g.textAlign = "left";
    // The longest of them would run into the time.
    g.fillText(f.period, 34, 392, TIME.x - 44);
  }
}
