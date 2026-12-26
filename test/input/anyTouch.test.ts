// A browser lets a page be heard for a touch, and only for some of what a touch is made of.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onAnyTouch } from "../../src/input/anyTouch";

const listeners = new Map<string, ((e: unknown) => void)[]>();
const first: string[] = [];
const said: string[] = [];

function happens(...events: [type: string, more?: object][]): string[] {
  said.length = 0;
  for (const [type, more] of events) for (const f of listeners.get(type) ?? []) f({ type, ...more });
  return [...said];
}

beforeEach(() => {
  listeners.clear();
  first.length = 0;
  vi.stubGlobal("window", {
    addEventListener: (type: string, f: (e: unknown) => void, how: { capture?: boolean }) => {
      listeners.set(type, [...(listeners.get(type) ?? []), f]);
      if (how.capture) first.push(type);
    },
  });
  onAnyTouch(
    () => void said.push("down"),
    () => void said.push("counts"),
  );
});
afterEach(() => void vi.unstubAllGlobals());

describe("any touch", () => {
  it("counts as a finger comes up again, and not before", () => {
    expect(happens(["pointerdown", { pointerType: "touch" }])).toEqual(["down"]);
    expect(happens(["pointerup", { pointerType: "touch" }])).toEqual(["counts"]);
  });

  it("counts as a mouse goes down", () => {
    expect(happens(["pointerdown", { pointerType: "mouse" }], ["mousedown"])).toEqual(["down", "counts"]);
  });

  it("counts as a key goes down, but for the one that leaves", () => {
    expect(happens(["keydown", { key: "Enter" }])).toEqual(["down", "counts"]);
    expect(happens(["keydown", { key: "Escape" }])).toEqual([]);
  });

  it("hears of it before anything on the page does", () => {
    expect(new Set(first)).toEqual(new Set(listeners.keys()));
  });
});
