// The game's models and pictures as they come in, counted for the loading screen. A model is counted
// as it comes, a picture once it is here.
import { Texture, TextureLoader } from "three";
import { type GLTF, GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { address, insist } from "../files";

/** The size of every file in public/models, in bytes: put here by vite.config.ts. */
declare const __MODEL_SIZES__: Record<string, number>;

/** Told of every so many bytes more that have come. */
export type More = (bytes: number) => void;
export const uncounted: More = () => {};

/** Tells `more` of the bytes of one file as they come. A file that is fetched again begins at nought: nothing is told twice. */
export function counter(more: More): (loaded: number) => void {
  let here = 0;
  return (loaded) => {
    if (loaded <= here) return;
    more(loaded - here);
    here = loaded;
  };
}

const pictures = new TextureLoader();

/** Two dots, red over blue. */
const DOTS = "UklGRh4AAABXRUJQVlA4TBIAAAAvAEAAAA8Q87//8x8OJiCi/xE=";

let able: Promise<boolean> | null = null;

/**
 * Whether this browser can unpack pictures beside the page's own work: with their colours left alone along clear edges,
 * which Safari learned in version 17, and turned over. A browser reads only those of the wishes that it knows, so it is
 * noted whether it has read that one, and two dots show whether they have been turned.
 */
function unpacks(): Promise<boolean> {
  able ??= (async () => {
    try {
      const dots = new Blob([Uint8Array.from(atob(DOTS), (c) => c.charCodeAt(0))], { type: "image/webp" });
      let knows = false;
      const two = await createImageBitmap(dots, {
        imageOrientation: "flipY",
        colorSpaceConversion: "none",
        get premultiplyAlpha() {
          knows = true;
          return "none" as const;
        },
      });
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 2;
      const g = canvas.getContext("2d", { willReadFrequently: true })!;
      g.drawImage(two, 0, 0);
      const [red = 0, , blue = 0] = g.getImageData(0, 0, 1, 1).data;
      return knows && blue > red;
    } catch {
      return false;
    }
  })();
  return able;
}

/** The pictures that only the chip still has, and how to have each of them back. */
const given = new Map<Texture, () => Promise<void>>();

/** A picture out of its file, unpacked beside the page's own work. What it takes up unpacked is given back once the chip has it. */
async function unpacked(file: Blob, turned: boolean): Promise<Texture> {
  const map = new Texture<ImageBitmap>();
  // It is turned over here, and not by the chip.
  map.flipY = false;
  const fill = async (): Promise<void> => {
    map.image = await createImageBitmap(file, { premultiplyAlpha: "none", colorSpaceConversion: "none", ...(turned && { imageOrientation: "flipY" }) });
    map.needsUpdate = true;
  };
  map.onUpdate = () => {
    map.image.close();
    given.set(map, fill);
  };
  await fill();
  return map;
}

/** The same as an ordinary picture of a page, which the browser unpacks when the chip is given it, and everything else waits for that. */
async function ordinary(file: Blob, turned: boolean): Promise<Texture> {
  const at = URL.createObjectURL(file);
  try {
    const map: Texture = await pictures.loadAsync(at);
    map.flipY = turned;
    return map;
  } finally {
    URL.revokeObjectURL(at);
  }
}

/** Has back every picture that only the chip had: for when it has lost them all, and before it is given them again. */
export async function unpackAgain(): Promise<void> {
  await Promise.all(
    [...given].map(async ([map, fill]) => {
      await fill();
      given.delete(map);
    }),
  );
}

/**
 * Fetches a picture of public/models. The chip has the first row of a picture at the bottom, so it is turned over,
 * unless the shape it goes on was made for the picture as it is.
 */
export async function picture(file: string, more: More, turned = true): Promise<Texture> {
  const made = await insist(async () => {
    const [answer, beside] = await Promise.all([fetch(address(`models/${file}`)), unpacks()]);
    if (!answer.ok) throw new Error(String(answer.status));
    return (beside ? unpacked : ordinary)(await answer.blob(), turned);
  });
  more(__MODEL_SIZES__[file] ?? 0);
  return made;
}

/** Fetches a model of public/models. */
export function model(file: string, more: More): Promise<GLTF> {
  const come = counter(more);
  return insist(() => new GLTFLoader().loadAsync(address(`models/${file}`), (e) => come(e.loaded)));
}

/** How many bytes there are in all the files whose names begin with one of these. */
export function due(...begins: string[]): number {
  let all = 0;
  for (const file in __MODEL_SIZES__) if (begins.some((begin) => file.startsWith(begin))) all += __MODEL_SIZES__[file] ?? 0;
  return all;
}

/** Files that belong together: how many bytes they are, and how they are asked for. */
export interface Load<T> {
  bytes: number;
  ask(more: More): Promise<T>;
}

/** With so few bytes of some files still to come the next ones are asked for, so that the line is never idle. */
const LAST = 300_000;
/** How long nothing may have come of some files before the next ones no longer wait for them, in milliseconds. */
const STILL_MS = 2500;

/**
 * Has files fetched one group after another. A line carries only so much, and what is asked for together comes
 * together, all of it late: so whatever takes the longest to get ready once it is here goes first.
 */
export function inTurn<T extends readonly unknown[]>(more: More, ...loads: { [K in keyof T]: Load<T[K]> }): { [K in keyof T]: Promise<T[K]> } {
  const all = loads as readonly Load<unknown>[];
  const begins: (() => void)[] = [];
  const coming = all.map(
    ({ bytes, ask }, i) =>
      new Promise((done, fail) => {
        begins[i] = () => {
          let left = bytes;
          let still: ReturnType<typeof setTimeout> | undefined;
          let gone = false;
          const next = (): void => {
            clearTimeout(still);
            if (!gone) begins[i + 1]?.();
            gone = true;
          };
          const wait = (): void => {
            clearTimeout(still);
            if (!gone) still = setTimeout(next, STILL_MS);
          };
          wait();
          const files = ask((n) => {
            more(n);
            left -= n;
            if (left < LAST) next();
            else wait();
          });
          files.then(done, fail);
          files.then(next, next);
        };
      }),
  );
  begins[0]?.();
  return coming as { [K in keyof T]: Promise<T[K]> };
}
