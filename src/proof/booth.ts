// The picture booth: the game's own players, in their own strips, posed and lit for a picture, and
// the ball by itself. The cards of the home screen are taken in it (cards.ts), the balls that stars
// open (balls.ts) and the looks of a season (season.ts). For making the game, and in no build of it.
import {
  AmbientLight,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  NoToneMapping,
  type Object3D,
  OrthographicCamera,
  PerspectiveCamera,
  Quaternion,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import { type Athlete, AthleteModel, type Layer } from "../render/athlete";
import { ballMaterial, markMask } from "../render/ballSkin";
import { SHADOW_ONLY } from "../render/environment";
import type { BallPaint } from "../goals/looks";
import type { Lineups, Person } from "../render/people";
import { BALL_RADIUS } from "../sim/constants";
import type { Shot } from "./cardShots";

const RECEIVER = "http://127.0.0.1:8899";
const UP = new Vector3(0, 1, 0);

export const canvas = document.createElement("canvas");
const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
renderer.shadowMap.enabled = true;
renderer.toneMapping = NoToneMapping;
renderer.outputColorSpace = SRGBColorSpace;
renderer.setClearColor(0x000000, 0);

/** Turns a bone about a direction of the world, whatever the bone's own axes are. */
function turn(bone: Object3D, axis: Vector3, angle: number): void {
  const parent = new Quaternion();
  bone.parent?.getWorldQuaternion(parent);
  const local = axis.clone().applyQuaternion(parent.clone().invert());
  bone.quaternion.premultiply(new Quaternion().setFromAxisAngle(local, angle));
  bone.updateMatrixWorld(true);
}

/** The head as it is on an athlete who stands at rest and looks straight ahead, along +z. */
const ahead = { neck: new Quaternion(), head: new Quaternion() };

/** Brings the face round to a point, the neck doing its half. `share` is how much of the way. */
function face(athlete: Athlete, at: Vector3, share: number): void {
  const neck = athlete.spine[3] as Object3D;
  const eyes = new Vector3().setFromMatrixPosition(athlete.head.matrixWorld).addScaledVector(UP, 0.12);
  const to = at.clone().sub(eyes);
  const way = new Quaternion().setFromAxisAngle(UP, Math.atan2(to.x, to.z));
  way.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.atan2(to.y, Math.hypot(to.x, to.z))));
  const own = new Quaternion();
  const parent = new Quaternion();
  for (const [bone, rest, part] of [[neck, ahead.neck, 0.5], [athlete.head, ahead.head, 1]] as const) {
    bone.getWorldQuaternion(own);
    own.slerp(way.clone().multiply(rest), part * share);
    bone.parent?.getWorldQuaternion(parent);
    bone.quaternion.copy(parent.invert().multiply(own));
    bone.updateMatrixWorld(true);
  }
}

const layer = (clip: string, time: number, weight: number, trunk: number): Layer => ({ clip, time, weight, trunk, yaw: 0, pin: true });

function pose(athlete: Athlete, f: Shot["figures"][number]): void {
  athlete.root.position.set(f.x, f.y ?? 0, f.z);
  athlete.root.rotation.set(0, f.turn, 0);
  if (f.trunk) athlete.pose([layer(f.clip, f.at, 1, 0), layer(f.trunk, f.trunkAt ?? 0, 0, 1)], 2);
  else athlete.pose([layer(f.clip, f.at, 1, 1)], 1);
  athlete.root.updateMatrixWorld(true);
  const across = new Vector3(1, 0, 0).applyAxisAngle(UP, f.turn);
  for (const bone of athlete.spine.slice(0, 3)) {
    if (f.twist) turn(bone, UP, f.twist / 3);
    if (f.bend) turn(bone, across, f.bend / 3);
  }
  if (f.face) face(athlete, new Vector3(...f.face), f.faceShare ?? 1);
  for (const bone of athlete.spine.slice(3)) {
    if (f.look) turn(bone, UP, f.look / 2);
    if (f.nod) turn(bone, across, f.nod / 2);
  }
}

function ball(at: Vector3, spin: [number, number, number]): Mesh {
  // Rounder than in a match: here somebody looks at its edge.
  const made = new Mesh(new SphereGeometry(BALL_RADIUS, 128, 96), ballMaterial(markMask(512)));
  made.castShadow = made.receiveShadow = true;
  made.position.copy(at);
  made.rotation.set(...spin);
  return made;
}

const taken = (): Promise<Blob> => new Promise((done, failed) => canvas.toBlob((b) => (b ? done(b) : failed(new Error("No picture"))), "image/png"));

/** Takes a picture of players from these two sides. */
export async function shoot(model: AthleteModel, shot: Shot, sides: Lineups): Promise<Blob> {
  const scene = new Scene();
  const cast = new Group();
  scene.add(cast);
  const at = new Vector3();
  for (const f of shot.figures) {
    const { club, kit, men } = sides[f.team === 0 ? 0 : 1];
    const who = men[f.place] as Person;
    const athlete = model.spawn(who);
    athlete.wear(model.shirt({ club, kit, who }));
    athlete.detail(true);
    athlete.root.scale.setScalar(f.size ?? 1);
    pose(athlete, f);
    cast.add(athlete.root);
    athlete.root.updateMatrixWorld(true);
    if (!f.ball) continue;
    if (f.ball === "both") at.copy(athlete.grip("l", new Vector3())).add(athlete.grip("r", new Vector3())).multiplyScalar(0.5);
    else athlete.grip(f.ball, at);
    cast.add(ball(at, f.spin ?? [0.4, 0.6, 0.2]));
  }
  scene.add(new HemisphereLight(new Color(shot.sky[0]), new Color(shot.sky[1]), shot.sky[2]));
  if (shot.fill) scene.add(new AmbientLight(new Color(shot.fill[0]), shot.fill[1]));
  const middle = new Vector3(...shot.to);
  for (const l of shot.lamps) {
    const lamp = new DirectionalLight(new Color(l.colour), l.power);
    lamp.position.copy(middle).add(new Vector3(...l.from).normalize().multiplyScalar(12));
    lamp.target.position.copy(middle);
    if (l.shadow) {
      lamp.castShadow = true;
      lamp.shadow.mapSize.set(4096, 4096);
      const c = lamp.shadow.camera;
      c.left = c.bottom = -3.2;
      c.right = c.top = 3.2;
      c.near = 2;
      c.far = 24;
      c.layers.enable(SHADOW_ONLY);
      lamp.shadow.bias = -0.0004;
      lamp.shadow.normalBias = 0.012;
      lamp.shadow.radius = 3;
    }
    scene.add(lamp, lamp.target);
  }
  cast.traverse((o) => {
    if ((o as Mesh).isMesh && !o.layers.isEnabled(SHADOW_ONLY)) o.receiveShadow = true;
  });
  const camera = new PerspectiveCamera(shot.lens, shot.wide / shot.high, 0.1, 60);
  camera.position.set(...shot.eye);
  camera.up.set(Math.sin(shot.roll ?? 0), Math.cos(shot.roll ?? 0), 0);
  camera.lookAt(middle);
  renderer.setPixelRatio(1);
  renderer.setSize(shot.wide, shot.high, false);
  renderer.render(scene, camera);
  return taken();
}

/** Turned so that the print on the upper panel looks straight out of the picture. */
const TURN = [0.42, -0.3, 0.06] as const;
let alone: { scene: Scene; camera: OrthographicCamera; skin: ReturnType<typeof ballMaterial> } | null = null;

function ballAlone(): NonNullable<typeof alone> {
  const scene = new Scene();
  scene.add(new HemisphereLight(new Color("#d8dcff"), new Color("#7a4a9a"), 1.5));
  for (const [colour, power, x, y, z] of [["#fff2dc", 3.2, -0.5, 0.95, 0.9], ["#ff7ac0", 2.6, 1, 0.1, -1.1], ["#8a7aff", 2.6, -1, -0.2, -1.1]] as const) {
    const lamp = new DirectionalLight(new Color(colour), power);
    lamp.position.set(x, y, z);
    scene.add(lamp);
  }
  const camera = new OrthographicCamera(-BALL_RADIUS * 1.03, BALL_RADIUS * 1.03, BALL_RADIUS * 1.03, -BALL_RADIUS * 1.03, 0.1, 4);
  camera.position.z = 2;
  const skin = ballMaterial(markMask(512));
  const one = new Mesh(new SphereGeometry(BALL_RADIUS, 160, 120), skin);
  one.rotation.set(...TURN);
  scene.add(one);
  return { scene, camera, skin };
}

/** Takes a picture of the ball by itself in this paint, `size` pixels each way, lit as the ball of the loading screen is. */
export async function shootBall(paint: BallPaint, size: number): Promise<Blob> {
  alone ??= ballAlone();
  alone.skin.wear(paint);
  renderer.setPixelRatio(1);
  renderer.setSize(size, size, false);
  renderer.render(alone.scene, alone.camera);
  return taken();
}

/** Hands a picture to whichever script is waiting for it (tools/art/desk.py). */
export async function send(name: string, picture: Blob): Promise<void> {
  await fetch(`${RECEIVER}/${name}`, { method: "POST", body: picture });
}

/** The athlete with these heads, and which way he looks when he looks straight ahead. */
export async function openBooth(heads: readonly number[]): Promise<AthleteModel> {
  const model = await AthleteModel.load(heads);
  const plain = model.spawn();
  plain.pose([], 0);
  plain.root.updateMatrixWorld(true);
  plain.spine[3]?.getWorldQuaternion(ahead.neck);
  plain.head.getWorldQuaternion(ahead.head);
  return model;
}

/** Clears the page for pictures, and gives back where to say how it goes. */
export function clearPage(...first: HTMLElement[]): (line: string) => void {
  const host = document.getElementById("app") as HTMLElement;
  document.getElementById("splash")?.remove();
  host.style.cssText = "display:flex;flex-wrap:wrap;gap:12px;padding:12px;background:#2a1670;overflow:auto";
  const says = document.createElement("p");
  says.style.cssText = "flex-basis:100%;margin:0;color:#f5fdff;font:600 16px/1.4 sans-serif;white-space:pre-line";
  host.append(...first, says);
  return (line) => void (says.textContent += `${line}\n`);
}

/** Shows a picture on the page as it was taken. */
export function pinUp(picture: Blob, name: string): void {
  const img = new Image();
  img.src = URL.createObjectURL(picture);
  img.alt = name;
  img.style.cssText = "width:calc(25% - 12px);height:auto";
  document.getElementById("app")?.append(img);
}

/** Whether the pictures are to be handed over, or only looked at. */
export const taking = new URLSearchParams(window.location.search).has("take");

