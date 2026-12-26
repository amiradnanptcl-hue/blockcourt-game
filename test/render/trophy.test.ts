// The cup as it stands in the hall: the same cup as on the pages (tools/art/cup.py), light enough for a phone.
import { readFileSync } from "node:fs";
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { CUP_HIGH, CUP_HOLD, cupShape } from "../../src/render/trophy";

const g = cupShape();
const at = g.getAttribute("position");
const normal = g.getAttribute("normal");
const part = g.getAttribute("part");
const index = g.getIndex();

describe("the cup in the hall", () => {
  it("is light enough to be held up among ten players", () => {
    const triangles = (index?.count ?? 0) / 3;
    expect(triangles).toBeGreaterThan(3000);
    expect(triangles).toBeLessThan(6500);
  });

  it("stands on the floor, is as high as it says, and as wide as its handles", () => {
    g.computeBoundingBox();
    const box = g.boundingBox;
    expect(box?.min.y).toBeCloseTo(0, 3);
    expect(box?.max.y).toBeCloseTo(CUP_HIGH, 2);
    expect(box?.max.x).toBeGreaterThan(0.2);
    expect(box?.max.x).toBeLessThan(0.24);
    expect(box?.max.x).toBeCloseTo(-(box?.min.x ?? 0), 3);
    // The hands go round the lower step of its foot.
    expect(CUP_HOLD).toBeGreaterThan(0.02);
    expect(CUP_HOLD).toBeLessThan(0.08);
  });

  it("is sound: every corner is a number, every normal is one long, and every face looks the way its corners do", () => {
    const a = new Vector3();
    const b = new Vector3();
    const c = new Vector3();
    const n = new Vector3();
    let wrong = 0;
    let faces = 0;
    for (let i = 0; i < at.count; i++) {
      expect(Number.isFinite(at.getX(i) + at.getY(i) + at.getZ(i))).toBe(true);
      expect(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))).toBeCloseTo(1, 3);
    }
    for (let i = 0; i < (index?.count ?? 0); i += 3) {
      const [p, q, r] = [index?.getX(i) ?? 0, index?.getX(i + 1) ?? 0, index?.getX(i + 2) ?? 0];
      a.fromBufferAttribute(at, p);
      b.fromBufferAttribute(at, q).sub(a);
      c.fromBufferAttribute(at, r).sub(a);
      b.cross(c);
      if (b.length() < 1e-9) continue;
      faces++;
      n.set(0, 0, 0);
      for (const v of [p, q, r]) n.add(a.fromBufferAttribute(normal, v));
      if (n.dot(b) < 0) wrong++;
    }
    expect(faces).toBeGreaterThan(3000);
    expect(wrong).toBe(0);
  });

  it("has no rod of it pinched: every one is as thick all the way along as it should be", () => {
    // The two ends of an edge across a rod are never further apart than the rod is thick. A twist would show as an edge along it that crosses over.
    let long = 0;
    for (let i = 0; i < (index?.count ?? 0); i += 3) {
      const three = [index?.getX(i) ?? 0, index?.getX(i + 1) ?? 0, index?.getX(i + 2) ?? 0];
      const y = three.map((v) => at.getY(v));
      const out = three.map((v) => Math.abs(at.getX(v)));
      // On the handles, well clear of the ring: corners of one face look nearly the same way.
      if (Math.min(...out) < 0.16 || Math.min(...y) < 0.3) continue;
      const [p, q] = three;
      const same = normal.getX(p ?? 0) * normal.getX(q ?? 0) + normal.getY(p ?? 0) * normal.getY(q ?? 0) + normal.getZ(p ?? 0) * normal.getZ(q ?? 0);
      if (same < 0.3) long++;
    }
    expect(long).toBe(0);
  });

  it("is of three things: the metal, the lacquer of its foot, and a ball that sits in the ring", () => {
    const high = [0, 0, 0];
    const low = [9, 9, 9];
    for (let i = 0; i < at.count; i++) {
      const k = Math.round(part.getX(i));
      expect([0, 1, 2]).toContain(k);
      high[k] = Math.max(high[k] ?? 0, at.getY(i));
      low[k] = Math.min(low[k] ?? 9, at.getY(i));
    }
    expect(low[1]).toBeCloseTo(0, 3);
    expect(high[1]).toBeLessThan(0.15);
    expect(high[2]).toBeCloseTo(CUP_HIGH, 2);
    // It cannot fall through.
    expect((high[2] ?? 0) - (low[2] ?? 0)).toBeGreaterThan(0.2);
  });

  it("is built from the numbers the pictures of it are made from", () => {
    const py = readFileSync(new URL("../../tools/art/cup.py", import.meta.url), "utf8");
    const ts = readFileSync(new URL("../../src/render/trophy.ts", import.meta.url), "utf8");
    const numbers = (text: string, name: string): string[] => (new RegExp(`${name}[^=]*= ([^\\n]+)`).exec(text)?.[1] ?? "").match(/\d+\.?\d*/g)?.map((n) => String(Number(n))) ?? [];
    for (const name of ["LACQUER", "BANDS", "FOOT", "KNOB", "NET", "RING", "BALL", "HANDLE", "HANDLE_THICK", "LOGO"]) {
      const from = numbers(py, `\n${name}`);
      expect(from.length, name).toBeGreaterThan(1);
      expect(numbers(ts, `\nconst ${name}`), name).toEqual(from);
    }
  });
});
