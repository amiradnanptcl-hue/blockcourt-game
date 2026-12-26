// Draws what drives (streetTraffic.ts): all the cars in one call, the dark under them in a second and
// the train in a third. The light on them is worked out here, because they move: the sun and the sky
// by which way each face looks, and how much of either gets there from the picture of the ground's light.
import { BufferAttribute, BufferGeometry, Color, type IUniform, Mesh, ShaderMaterial, type Texture, type Vector3, Vector4 } from "three";
import { SKY_CHUNK } from "./beachSky";
import { effectMaterial } from "./ink";
import { SHADE_CHUNK } from "./streetGround";
import { STREET_AIR, WALL_SKY, WALL_SUN } from "./streetLight";
import { RAILWAY, RAILWAY_HIDES, ROAD_Y } from "./streetPlan";
import { OWN, SHINES } from "./streetSet";
import { CARRIAGE, Traffic, TRAIN_CARS, trainAt } from "./streetTraffic";

export interface CarUniforms {
  uSun: IUniform<Vector3>;
  uHaze: IUniform<Texture | null>;
  uShade: IUniform<Texture | null>;
  uSheet: IUniform<Texture | null>;
}

/** One shape after another in a single one, each corner told which it belongs to. */
function together(shapes: readonly BufferGeometry[], paints: readonly Color[]): BufferGeometry {
  const g = new BufferGeometry();
  const count = shapes.reduce((n, s) => n + s.getAttribute("position").count, 0);
  const at = new Float32Array(count * 3);
  const way = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const tint = new Float32Array(count * 4);
  const whose = new Float32Array(count);
  const index: number[] = [];
  let n = 0;
  shapes.forEach((shape, k) => {
    const [p, w, t, c] = ["position", "normal", "uv", "color"].map((name) => shape.getAttribute(name)) as [BufferAttribute, BufferAttribute, BufferAttribute, BufferAttribute];
    const paint = paints[k]!;
    for (let i = 0; i < p.count; i++) {
      at.set([p.getX(i), p.getY(i), p.getZ(i)], (n + i) * 3);
      way.set([w.getX(i), w.getY(i), w.getZ(i)], (n + i) * 3);
      uv.set([t.getX(i), t.getY(i)], (n + i) * 2);
      tint.set([c.getX(i) * paint.r, c.getY(i) * paint.g, c.getZ(i) * paint.b, c.getW(i)], (n + i) * 4);
      whose[n + i] = k;
    }
    for (const i of shape.getIndex()!.array) index.push(n + i);
    n += p.count;
  });
  g.setAttribute("position", new BufferAttribute(at, 3));
  g.setAttribute("normal", new BufferAttribute(way, 3));
  g.setAttribute("uv", new BufferAttribute(uv, 2));
  g.setAttribute("color", new BufferAttribute(tint, 4));
  g.setAttribute("aWhose", new BufferAttribute(whose, 1));
  g.setIndex(index);
  return g;
}

const vertex = (many: number, hides: boolean): string => /* glsl */ `
attribute vec4 color;
attribute float aWhose;
uniform vec4 uAt[ ${many} ]; // where it is, x and z, and which way its nose points
uniform float uUp;
uniform vec3 uSun;
varying vec2 vPicture;
varying vec4 vTint;
varying vec3 vLight, vLook;
${SHADE_CHUNK}
void main() {
	vec4 one = uAt[ int( aWhose + 0.5 ) ];
	vec2 right = vec2( - one.w, one.z );
	vec3 p = vec3( one.x, uUp + position.y, one.y );
	p.xz += right * position.x - one.zw * position.z;
	vec3 out_ = vec3( 0.0, normal.y, 0.0 );
	out_.xz = right * normal.x - one.zw * normal.z;
	vec2 open = ${hides ? "vec2( 0.95, 0.85 )" : "openTo( one.xy )"};
	vLight = ${WALL_SUN} * max( dot( out_, uSun ), 0.0 ) * open.x + ${WALL_SKY} * ( 0.62 + 0.38 * out_.y ) * open.y + vec3( 0.10, 0.08, 0.06 );
	vPicture = uv;
	vTint = color;
	vLook = p - cameraPosition;
	gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
	if ( one.z * one.z + one.w * one.w < 0.5${hides ? ` || cameraPosition.z > ${RAILWAY_HIDES.toFixed(1)}` : ""} ) gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 );
}`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uSheet;
varying vec2 vPicture;
varying vec4 vTint;
varying vec3 vLight, vLook;
${SKY_CHUNK}
${STREET_AIR}
void main() {
	vec4 dot_ = texture2D( uSheet, vPicture );
	float own = max( vTint.a, ${OWN} );
	vec3 paint = dot_.rgb * mix( vTint.rgb, vec3( 1.0 ), own );
	gl_FragColor = vec4( paint * mix( vLight, max( vLight, ${SHINES} * 1.25 ), own ), 1.0 );
	#include <tonemapping_fragment>
	gl_FragColor.rgb = throughAir( gl_FragColor.rgb, vLook );
	#include <colorspace_fragment>
}`;

const SHADOW_VERTEX = (many: number): string => /* glsl */ `
attribute vec2 aSize;
attribute float aWhose;
uniform vec4 uAt[ ${many} ];
varying vec2 vP;
void main() {
	vec4 one = uAt[ int( aWhose + 0.5 ) ];
	vP = position.xz;
	vec3 p = vec3( one.x, ${(ROAD_Y + 0.02).toFixed(3)}, one.y );
	p.xz += vec2( - one.w, one.z ) * position.x * aSize.x - one.zw * position.z * aSize.y;
	gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
}`;
const SHADOW_FRAGMENT = /* glsl */ `
varying vec2 vP;
void main() {
	vec2 q = max( abs( vP ) - vec2( 0.55, 0.80 ), 0.0 ) / vec2( 0.45, 0.20 );
	float a = 0.62 * ( 1.0 - smoothstep( 0.0, 1.0, length( q ) ) );
	gl_FragColor = vec4( vec3( 0.03, 0.03, 0.05 ) * a, a );
}`;

export class StreetCars {
  readonly meshes: readonly Mesh[];
  readonly traffic = new Traffic();
  private readonly at = this.traffic.cars.map(() => new Vector4());
  private readonly carriages = Array.from({ length: TRAIN_CARS }, () => new Vector4());

  constructor(shapes: ReadonlyMap<string, BufferGeometry>, shared: CarUniforms) {
    const { cars } = this.traffic;
    const kinds = ["cab", "car", "van"].map((name) => shapes.get(name)!);
    const moving = (name: string, shape: BufferGeometry, at: Vector4[], up: number, hides: boolean): Mesh => {
      const material = new ShaderMaterial({
        uniforms: { ...shared, uAt: { value: at }, uUp: { value: up } },
        vertexShader: vertex(at.length, hides),
        fragmentShader: FRAGMENT,
      });
      material.name = name;
      const mesh = new Mesh(shape, material);
      mesh.name = name;
      mesh.frustumCulled = false;
      return mesh;
    };
    const all = moving("street cars", together(cars.map((c) => kinds[c.kind]!), cars.map((c) => new Color(c.paint))), this.at, ROAD_Y, false);
    const carriage = shapes.get("carriage")!;
    // It is built lying along x, and its nose is to the north: a quarter turn, by handing over a turned way to point.
    const train = moving("street train", together(this.carriages.map(() => carriage), this.carriages.map(() => new Color("#ffffff"))), this.carriages, RAILWAY.top, true);

    const g = new BufferGeometry();
    const corners = [-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1];
    g.setAttribute("position", new BufferAttribute(new Float32Array(cars.flatMap(() => corners)), 3));
    g.setAttribute("aSize", new BufferAttribute(new Float32Array(cars.flatMap((c) => [0, 1, 2, 3].flatMap(() => [1.45, c.long / 2 + 0.55]))), 2));
    g.setAttribute("aWhose", new BufferAttribute(new Float32Array(cars.flatMap((_, k) => [k, k, k, k])), 1));
    g.setIndex(cars.flatMap((_, k) => [0, 2, 1, 0, 3, 2].map((i) => 4 * k + i)));
    const under = new Mesh(g, effectMaterial({ vertexShader: SHADOW_VERTEX(cars.length), fragmentShader: SHADOW_FRAGMENT, uniforms: { uAt: { value: this.at } } }));
    under.name = "street cars' shade";
    under.frustumCulled = false;
    under.renderOrder = -7;
    this.meshes = [all, under, train];
    this.update(0);
  }

  update(dt: number): void {
    const { traffic, at, carriages } = this;
    traffic.update(dt);
    for (let i = 0; i < at.length; i++) {
      const c = traffic.cars[i]!;
      if (c.on) at[i]!.set(c.x, c.z, c.dx, c.dz);
      else at[i]!.set(0, 0, 0, 0);
    }
    const train = trainAt(traffic.time);
    this.meshes[2]!.visible = train.on;
    // North for a carriage that goes east, south for one that goes west.
    for (let i = 0; i < carriages.length; i++) carriages[i]!.set(train.x - train.way * i * CARRIAGE, train.z, 0, -train.way);
  }
}
