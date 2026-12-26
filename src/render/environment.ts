import {
  AmbientLight,
  CanvasTexture,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  type Scene,
  SRGBColorSpace,
  Vector3,
} from "three";
import type { LevelConfig } from "../levels/types";
import { makeCanvas } from "./canvas";

function paintSky(top: string, horizon: string): HTMLCanvasElement {
  const [canvas, g] = makeCanvas(4, 256);
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, top);
  grad.addColorStop(0.62, horizon);
  grad.addColorStop(1, horizon);
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 256);
  return canvas;
}

/**
 * What is on this layer throws a shadow and is not itself drawn: a lighter copy of an athlete, whose
 * shadow nobody could tell from the real one's.
 */
export const SHADOW_ONLY = 1;

/** The one lamp that casts shadows. */
export function buildSun(l: LevelConfig["light"]): DirectionalLight {
  const sun = new DirectionalLight(l.sun, l.sunIntensity);
  const from = new Vector3(...l.sunFrom).normalize().multiplyScalar(30);
  sun.target.position.set(0, 0, 4);
  sun.position.copy(sun.target.position).add(from);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const cam = sun.shadow.camera;
  cam.left = -11;
  cam.right = 11;
  cam.top = 11;
  cam.bottom = -11;
  cam.near = 5;
  cam.far = 60;
  cam.layers.enable(SHADOW_ONLY);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.025;
  return sun;
}

/** Sky, fog, the one shadow-casting sun and the light of the sky. */
export function buildEnvironment(scene: Scene, level: LevelConfig): DirectionalLight {
  const l = level.light;
  if (l.skyTop === l.skyHorizon) scene.background = new Color(l.skyTop);
  else {
    const sky = new CanvasTexture(paintSky(l.skyTop, l.skyHorizon));
    sky.colorSpace = SRGBColorSpace;
    scene.background = sky;
  }
  scene.fog = new Fog(l.fog, l.fogNear, l.fogFar);

  scene.add(new HemisphereLight(l.hemiSky, l.hemiGround, l.hemiIntensity));

  const sun = buildSun(l);
  scene.add(sun, sun.target);
  if (l.bounce) scene.add(new AmbientLight(l.bounce, l.bounceIntensity ?? 1));
  for (const fill of l.fills ?? []) {
    const lamp = new DirectionalLight(fill.colour, fill.intensity);
    lamp.position.set(...fill.from);
    scene.add(lamp);
  }
  return sun;
}
