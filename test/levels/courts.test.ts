import { describe, expect, test } from "vitest";
import { COURT_NAMES, COURTS, courtAsked, courtFor, usualCourt } from "../../src/levels/courts";

describe("which court a match is played on", () => {
  test("nobody asked: five a side in the arena, one on one in the street", () => {
    expect(courtFor(null, 5).venue).toBe("arena");
    expect(courtFor(null, 3).venue).toBe("street");
    expect(courtFor(null, 1).venue).toBe("street");
  });

  test("a court somebody asks for is the one they get, with any number of players", () => {
    for (const name of COURT_NAMES) for (const size of [1, 3, 5]) expect(courtFor(name, size).venue).toBe(name);
  });

  test("a name that is no court gives the usual one", () => {
    for (const asked of ["", "moon", "Beach", "toString", "__proto__", "constructor"]) {
      expect(courtFor(asked, 5).venue).toBe(usualCourt(5));
      expect(courtFor(asked, 1).venue).toBe(usualCourt(1));
    }
  });

  test("the one chosen last time is the one this time, unless the address says another", () => {
    expect(courtFor(courtAsked(null, "beach"), 5).venue).toBe("beach");
    expect(courtFor(courtAsked("street", "beach"), 5).venue).toBe("street");
    expect(courtFor(courtAsked(null, ""), 5).venue).toBe("arena");
    // Something else's leavings in the storage, or a court there no longer is.
    expect(courtFor(courtAsked(null, "roof"), 1).venue).toBe("street");
    // An address that means nothing does not lose the choice.
    expect(courtFor(courtAsked("moon", "beach"), 5).venue).toBe("beach");
  });

  test("each court has a number and a name of its own", () => {
    const all = COURT_NAMES.map((name) => COURTS[name]);
    expect(new Set(all.map((one) => one.id)).size).toBe(all.length);
    expect(new Set(all.map((one) => one.name)).size).toBe(all.length);
  });
});
