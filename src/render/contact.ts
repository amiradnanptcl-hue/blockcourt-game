// The soft dark patch where each shoe meets the floor, and the ball. The lamps' one shadow map is far
// too coarse to show it, and it lies off to one side: without this a player looks pasted on, and
// nobody can tell how high the ball is. One flat square each, all in one draw, over the floor and
// under everything else.
import { DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, ShaderMaterial } from "three";
import { BALL_RADIUS } from "../sim/constants";

/** Half the size of a patch with the foot flat on the floor, in metres, and how dark its middle is. */
const WIDE = 0.12;
const LONG = 0.23;
const DARK = 0.62;
/** The same for the ball at the bottom of a bounce. */
const ROUND = 0.115;
/** A foot this high above the floor leaves no patch. */
const GONE = 0.4;
const LIFT = 0.006;

const VERTEX = /* glsl */ `
attribute float aDark;
varying vec3 vPatch;
void main() {
	vPatch = vec3( position.x, position.z, aDark );
	gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4( position, 1.0 );
}`;

const FRAGMENT = /* glsl */ `
varying vec3 vPatch;
void main() {
	float far = clamp( 1.0 - dot( vPatch.xy, vPatch.xy ), 0.0, 1.0 );
	gl_FragColor = vec4( 0.0, 0.0, 0.0, vPatch.z * far * far );
}`;

const placing = new Matrix4();

export class Contacts {
  readonly mesh: InstancedMesh;
  private readonly strength: InstancedBufferAttribute;

  constructor(patches: number) {
    const square = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.strength = new InstancedBufferAttribute(new Float32Array(patches), 1);
    this.strength.setUsage(DynamicDrawUsage);
    square.setAttribute("aDark", this.strength);
    const material = new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false });
    this.mesh = new InstancedMesh(square, material, patches);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.name = "contacts";
  }

  /** Foot `n` has its middle at x, y, z, and points along (fx, fz) on the floor. */
  set(n: number, x: number, y: number, z: number, fx: number, fz: number): void {
    this.lay(n, x, y, z, fx, fz, WIDE, LONG);
  }

  /** Patch `n` is the ball's, with its middle at x, y, z. */
  ball(n: number, x: number, y: number, z: number): void {
    this.lay(n, x, y - BALL_RADIUS, z, 0, 1, ROUND, ROUND);
  }

  private lay(n: number, x: number, y: number, z: number, fx: number, fz: number, broad: number, far: number): void {
    const up = Math.max(0, y);
    const share = Math.max(0, 1 - up / GONE);
    const spread = 1 + up * 2.2;
    const length = Math.sqrt(fx * fx + fz * fz) || 1;
    const sin = fx / length;
    const cos = fz / length;
    const wide = broad * spread;
    const long = far * spread;
    const e = placing.elements;
    e[0] = cos * wide;
    e[2] = -sin * wide;
    e[8] = sin * long;
    e[10] = cos * long;
    e[12] = x;
    e[13] = LIFT;
    e[14] = z;
    this.mesh.setMatrixAt(n, placing);
    this.strength.setX(n, DARK * share * share);
  }

  /** There is no foot `n` in this picture. */
  none(n: number): void {
    this.strength.setX(n, 0);
  }

  dark(n: number): number {
    return this.strength.getX(n);
  }

  /** Call once everyone's feet are set. */
  done(): void {
    this.mesh.instanceMatrix.needsUpdate = true;
    this.strength.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as ShaderMaterial).dispose();
    this.mesh.dispose();
  }
}
