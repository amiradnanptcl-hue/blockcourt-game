// Getting a place ready before it is first shown. A program that is compiled, or a picture that is sent to
// the graphics chip, in the middle of a moment holds that moment up.
import { type Camera, type Material, type Object3D, Texture, type WebGLProgram, type WebGLRenderer } from "three";
import { Shirt } from "./shirt";

/** How often the chip is asked whether it is done, and how long it is waited for at the most, in milliseconds. */
const LOOK_MS = 10;
const MOST_MS = 10_000;

/** Sends every picture on what is in `scene`, and every one of `besides`, to the chip. */
export function send(renderer: WebGLRenderer, scene: Object3D, besides: readonly Texture[] = []): void {
  scene.traverse((o) => {
    const { material } = o as { material?: Material | Material[] };
    for (const one of Array.isArray(material) ? material : material ? [material] : []) {
      for (const v of Object.values(one)) if (v instanceof Texture) renderer.initTexture(v);
      if (one instanceof Shirt) for (const v of one.pictures) if (v) renderer.initTexture(v);
    }
  });
  for (const picture of besides) renderer.initTexture(picture);
}

/** A program is asked what goes into it the first time it draws, and that waits until the chip is done with it. */
function meet(renderer: WebGLRenderer): void {
  for (const program of renderer.info.programs ?? []) {
    program.getUniforms();
    program.getAttributes();
  }
}

/** Compiles every program for what is in `scene`, sends every picture on it and every one of `besides` to the chip, and waits for all of it. */
export function warm(renderer: WebGLRenderer, scene: Object3D, camera: Camera, besides: readonly Texture[] = []): void {
  renderer.compile(scene, camera);
  send(renderer, scene, besides);
  meet(renderer);
}

/**
 * Resolves once whatever has been asked for can be drawn without a wait. The chip makes many programs side by side while
 * the page goes on with its own work, but only as long as none of them is asked for anything.
 */
export async function settled(renderer: WebGLRenderer): Promise<void> {
  const made = (): boolean => ((renderer.info.programs ?? []) as (WebGLProgram & { isReady(): boolean })[]).every((program) => program.isReady());
  for (let waited = 0; waited < MOST_MS && !made(); waited += LOOK_MS) {
    if (renderer.getContext().isContextLost()) return;
    await new Promise((done) => setTimeout(done, LOOK_MS));
  }
  meet(renderer);
}
