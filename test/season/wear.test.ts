// What somebody has put on, as it travels to whoever they play online: ids of the season's looks, and nothing else.
import { describe, expect, it } from "vitest";
import { TRACKS } from "../../src/sim/season/track";
import { NOTHING, wearOf } from "../../src/sim/season/wear";

const ids = (kind: string): string[] => TRACKS.flat().filter((s) => s.kind === kind).map((s) => s.id);

describe("what somebody says they have put on", () => {
  it("is believed for every look there is, each as what it is, and for none", () => {
    expect(wearOf({ kit: "", shoes: "", joy: "" })).toEqual(NOTHING);
    for (const kind of ["kit", "shoes", "joy"] as const) {
      expect(ids(kind).length).toBeGreaterThan(2);
      for (const id of ids(kind)) expect(wearOf({ ...NOTHING, [kind]: id })).toEqual({ ...NOTHING, [kind]: id });
    }
  });

  it("is not believed for anything else, and nothing else rides in with it", () => {
    for (const wrong of [undefined, null, 7, "", "blackout", [], {}, { kit: "blackout" }, { ...NOTHING, kit: "cherry" }, { ...NOTHING, shoes: "mint" }, { ...NOTHING, joy: "toString" }, { ...NOTHING, kit: ["blackout"] }, { ...NOTHING, kit: "__proto__" }]) {
      expect(wearOf(wrong), JSON.stringify(wrong)).toBeNull();
    }
    expect(wearOf({ ...NOTHING, kit: "blackout", name: "<b>" })).toEqual({ ...NOTHING, kit: "blackout" });
  });
});
