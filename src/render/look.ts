// Which part of the athlete each of its points belongs to, and one player's own body cut from it.
// The file holds the heads of all ten players at once. A player draws their own and skips the rest:
// the points are shared by everyone, and only the list of triangles to draw is the player's own.
import { BufferAttribute, BufferGeometry } from "three";

/** The parts, as tools/art/texture.py numbers them (CODES), and the head with what is inside its mouth, which tools/art/heads puts on. */
export const Part = { Vest: 0, Shorts: 1, Skin: 2, Shoes: 3, Socks: 4, Head: 6, Mouth: 7 } as const;

/** Reads a part off the first of a point's four `_look` numbers, which come as 0 to 1. The shader does the same (shirt.ts). */
export function partOf(look: number): number {
  return Math.floor((look * 255) / 16);
}

/** Reads whose head or mouth a point is on, 0 to 9, off the last of the four. It means nothing on any other part. */
export function headOf(look: number): number {
  return Math.floor((look * 255) / 16);
}

/** The athlete's mesh with one head on it. */
export function bodyOf(all: BufferGeometry, head: number): BufferGeometry {
  const look = all.getAttribute("_look");
  const index = all.index;
  if (!look || !index) throw new Error("The athlete's mesh does not say which part is which");
  const keep: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    if (partOf(look.getX(a)) >= Part.Head && headOf(look.getW(a)) !== head) continue;
    keep.push(a, index.getX(i + 1), index.getX(i + 2));
  }
  const body = new BufferGeometry();
  for (const name of Object.keys(all.attributes)) body.setAttribute(name, all.getAttribute(name));
  body.setIndex(new BufferAttribute(new Uint16Array(keep), 1));
  body.boundingSphere = all.boundingSphere;
  return body;
}
