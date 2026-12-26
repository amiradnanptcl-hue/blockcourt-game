// The crowd's sheet and the list of where each figure is on it are written by one tool, and the game
// finds the figures through a table that the graphics chip reads.
import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FANS, figureTable, PEOPLE, POSE_DOTS, Pose, SCALE, SHEET, SITTING } from "../../src/render/crowdSheet";
import { BYTES, FIGURES, POSES } from "../../src/render/crowdTable";

const file = new URL("../../public/models/arena_crowd.webp", import.meta.url);
const table = figureTable();
interface Figure {
  x: number;
  y: number;
  wide: number;
  tall: number;
  middle: number;
}
/** What the shader reads for one of them. */
function figure(person: number, pose: number, turned: number): Figure {
  const at = (person * POSES.length + pose) * POSE_DOTS * 4;
  const box = at + turned * 4;
  return { x: table[box]!, y: table[box + 1]!, wide: table[box + 2]!, tall: table[box + 3]!, middle: table[at + 8 + turned]! };
}
const all: Figure[] = [];
for (let person = 0; person < PEOPLE; person++) for (let pose = 0; pose < POSES.length; pose++) for (const turned of [0, 1]) all.push(figure(person, pose, turned));

describe("the sheet of the crowd's pictures", () => {
  it("is the one its list was written for", () => {
    expect(statSync(file).size).toBe(BYTES);
    // A lossy picture with a see-through ground says how large it is in its first chunk.
    const head = readFileSync(file).subarray(0, 30);
    expect(head.toString("latin1", 12, 16)).toBe("VP8X");
    expect([head.readUIntLE(24, 3) + 1, head.readUIntLE(27, 3) + 1]).toEqual([...SHEET]);
  });

  it("has every pose of everybody, and calls them what the game calls them", () => {
    expect(FIGURES).toHaveLength(PEOPLE * POSES.length * 10);
    expect(POSES).toHaveLength(Object.keys(Pose).length);
    const said = Object.entries(Pose).map(([name, at]) => [name.replace(/[A-Z]/g, (c, i: number) => (i > 0 ? "_" : "") + c.toLowerCase()), at]);
    for (const [name, at] of said) expect(POSES[at as number]).toBe(name);
    expect(FANS).toBeGreaterThanOrEqual(20);
  });

  it("keeps each figure inside the sheet and clear of the others", () => {
    const places = [...new Map(all.map((f) => [`${f.x},${f.y}`, f])).values()];
    // The two in suits have fewer pictures, and use some of them twice.
    expect(places.length).toBeGreaterThan(FANS * POSES.length * 2);
    for (const f of places) {
      expect(f.x).toBeGreaterThanOrEqual(2);
      expect(f.y).toBeGreaterThanOrEqual(2);
      expect(f.x + f.wide).toBeLessThanOrEqual(SHEET[0] - 2);
      expect(f.y + f.tall).toBeLessThanOrEqual(SHEET[1] - 2);
    }
    places.sort((a, b) => a.y - b.y);
    for (let i = 0; i < places.length; i++) {
      const a = places[i]!;
      for (let k = i + 1; k < places.length && places[k]!.y < a.y + a.tall + 4; k++) {
        const b = places[k]!;
        expect(b.x >= a.x + a.wide + 4 || a.x >= b.x + b.wide + 4).toBe(true);
      }
    }
  });

  it("shows people as tall as people are, sitting and on their feet, with their middle inside them", () => {
    all.forEach((f, i) => {
      const pose = Math.floor(i / 2) % POSES.length;
      const person = Math.floor(i / 2 / POSES.length);
      const metres = f.tall / SCALE;
      const suit = person >= FANS;
      if (pose < SITTING) {
        expect(metres).toBeGreaterThan(1);
        // Or more, for whoever holds a phone up over the heads in front.
        expect(metres).toBeLessThan(pose === Pose.Own ? 1.8 : 1.62);
      } else {
        expect(metres).toBeGreaterThan(1.5);
        // With both fists up, or clapping high over the head.
        expect(metres).toBeLessThan(suit || pose >= Pose.Head ? 2.15 : 2.5);
      }
      expect(f.middle).toBeGreaterThan(f.wide * 0.2);
      expect(f.middle).toBeLessThan(f.wide * 0.8);
    });
  });
});
