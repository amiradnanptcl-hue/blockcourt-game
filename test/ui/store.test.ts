// What this device remembers. There is no browser here, so all of it falls back to memory, as it
// does in a web view that keeps nothing.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CLUBS } from "../../src/levels/teams";
import { LOOKS } from "../../src/goals/looks";
import { SEASON_BALLS } from "../../src/season/looks";
import { lasts, readClubs, readLook, readText, remembers, saveClubs, saveLook, saveText } from "../../src/ui/store";

describe("something kept", () => {
  it("is known not to outlast the page where nothing can be stored", () => {
    saveText("blockcourt.test", "here");
    expect(readText("blockcourt.test")).toBe("here");
    expect(lasts("blockcourt.test")).toBe(false);
  });

  it("is known to outlast it where it can", () => {
    const kept = new Map<string, string>();
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) } });
    saveText("blockcourt.test", "there");
    expect(lasts("blockcourt.test")).toBe(true);
    // Full, or cleared by the phone meanwhile: what is there is not what was kept.
    kept.set("blockcourt.test", "old");
    expect(lasts("blockcourt.test")).toBe(false);
    vi.unstubAllGlobals();
  });

  it("is asked of the phone before anything is made up that has to be there the next time", () => {
    expect(remembers()).toBe(false);
    const kept = new Map<string, string>();
    const localStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
    vi.stubGlobal("window", { localStorage });
    expect(remembers()).toBe(true);
    // Nothing is left of the question.
    expect(kept.size).toBe(0);
    vi.stubGlobal("window", { localStorage: { ...localStorage, setItem: () => void 0 } });
    expect(remembers()).toBe(false);
    vi.unstubAllGlobals();
  });
});

describe("the two teams somebody last played with", () => {
  beforeEach(() => {
    saveText("blockcourt.team", "");
    saveText("blockcourt.rival", "");
  });

  it("are the usual two until somebody has chosen", () => {
    expect(readClubs()).toEqual(DEFAULT_CLUBS);
  });

  it("are there again next time", () => {
    saveClubs(["frost", "ninjas"]);
    expect(readClubs()).toEqual(["frost", "ninjas"]);
  });

  it("are never the same one twice, nor one there is not", () => {
    // Somebody who picked the team the computer usually has.
    saveText("blockcourt.team", DEFAULT_CLUBS[1]);
    expect(readClubs()).toEqual([DEFAULT_CLUBS[1], DEFAULT_CLUBS[0]]);
    saveText("blockcourt.rival", DEFAULT_CLUBS[1]);
    expect(readClubs()).toEqual([DEFAULT_CLUBS[1], DEFAULT_CLUBS[0]]);
    saveText("blockcourt.team", "tigers");
    saveText("blockcourt.rival", "__proto__");
    expect(readClubs()).toEqual(DEFAULT_CLUBS);
  });
});

describe("the ball somebody plays with", () => {
  const [classic, midnight, sunset] = LOOKS;

  it("is the first one until another is picked", () => {
    expect(readLook(500, [])).toBe(classic);
    saveLook(sunset!);
    expect(readLook(500, [])).toBe(sunset);
    saveLook(midnight!);
    expect(readLook(midnight!.stars, [])).toBe(midnight);
  });

  it("is the first one again if their stars are gone, or if what was kept is no ball at all", () => {
    saveLook(sunset!);
    expect(readLook(0, [])).toBe(classic);
    saveText("blockcourt.ball", "beach");
    expect(readLook(500, [])).toBe(classic);
  });

  it("can be one of the season's track, for whoever has opened it", () => {
    const [mint] = SEASON_BALLS;
    saveLook(mint!);
    expect(readLook(0, ["cherry", "mint"])).toBe(mint);
    expect(readLook(500, ["cherry"])).toBe(classic);
  });
});
