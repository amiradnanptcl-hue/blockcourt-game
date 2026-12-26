// The strips the arena's screens show in the two teams' own colours: painted here when the teams are
// known, for no picture could hold every pair of them.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bannersFor } from "../../src/levels/matchUp";
import { TEAMS } from "../../src/levels/teams";
import { ClubStrips } from "../../src/render/clubStrips";

/** What has been written and in which row, and the colours that have been laid down. */
let written: { text: string; row: number }[] = [];
let fills: string[] = [];

function canvas(): object {
  const it = { width: 0, height: 0, getContext: () => g };
  const kept: Record<string, unknown> = {
    fillText: (text: string, _x: number, y: number) => void written.push({ text, row: Math.floor((4 * y) / it.height) }),
    measureText: () => ({ width: 300 }),
  };
  const g = new Proxy(kept, {
    get: (all, name) => (name in all ? all[name as string] : () => {}),
    set: (all, name, value) => {
      if (name === "fillStyle") fills.push(value as string);
      all[name as string] = value;
      return true;
    },
  });
  return it;
}

beforeEach(() => {
  written = [];
  fills = [];
  vi.stubGlobal(
    "Image",
    class {
      addEventListener(): void {}
    },
  );
  vi.stubGlobal("document", { createElement: canvas });
});
afterEach(() => void vi.unstubAllGlobals());

describe("the strips of the two teams", () => {
  it("say who has scored, the person's own team in the first row and the other in the second, and which of them had a three", () => {
    const strips = new ClubStrips();
    strips.show(...bannersFor(["frost", "voltage"], 1));
    const said = (row: number): Set<string> => new Set(written.filter((w) => w.row === row).map((w) => w.text));
    expect(said(0)).toEqual(new Set(["VOLTAGE"]));
    expect(said(1)).toEqual(new Set(["FROST"]));
    for (const row of [2, 3]) expect(said(row)).toEqual(new Set(["FOR THREE"]));
  });

  it("are in the teams' own lights", () => {
    const strips = new ClubStrips();
    strips.show(...bannersFor(["cobras", "ninjas"], 0));
    for (const { top, foot } of [TEAMS.cobras.glow[0], TEAMS.ninjas.glow[0]]) expect(fills).toEqual(expect.arrayContaining([top, foot]));
    expect(fills).not.toContain(TEAMS.dragons.glow[0].foot);
  });

  it("are painted once for a pair of teams, on the same picture for every pair", () => {
    const strips = new ClubStrips();
    const { texture } = strips;
    const pair = bannersFor(["cobras", "ninjas"], 0);
    strips.show(...pair);
    const { version } = texture;
    strips.show(...pair);
    strips.show(...bannersFor(["cobras", "ninjas"], 0));
    expect(texture.version).toBe(version);
    strips.show(...bannersFor(["cobras", "ninjas"], 1));
    expect(texture.version).toBeGreaterThan(version);
    expect(strips.texture).toBe(texture);
  });
});
