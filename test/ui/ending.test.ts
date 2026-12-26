import { describe, expect, it } from "vitest";
import { whyWon } from "../../src/ui/ending";

const HERE = [false, false];

describe("why an online match came out as it did", () => {
  it("says nothing when the score says it all", () => {
    expect(whyWon(true, [12, 3], 0, "Guest 0731", HERE)).toBe("");
    expect(whyWon(false, [12, 3], 1, "Guest 0731", HERE)).toBe("");
  });

  it("explains a match won from behind because the other person never came back", () => {
    expect(whyWon(true, [3, 12], 0, "Guest 0731", [false, true])).toBe("Guest 0731 did not come back, so the match is yours");
  });

  it("says so as well when the score agrees, because the computer finished it for them", () => {
    expect(whyWon(true, [3, 12], 1, "Guest 4496", [true, false])).toBe("Guest 4496 did not come back, so the match is yours");
  });

  it("tells somebody who was away at the end that this is what cost them the match", () => {
    expect(whyWon(false, [12, 3], 0, "Guest 0731", [true, false])).toBe("You were away at the end, so the match is theirs");
  });

  it("goes by the score when both were away", () => {
    expect(whyWon(true, [12, 3], 0, "Guest 0731", [true, true])).toBe("");
  });

  // The server sends the result to a phone that missed the end of a match, without who was away.
  it("works it out from the score and the winner when that is all there is", () => {
    expect(whyWon(false, [12, 3], 0, "Guest 0731")).toBe("You were away at the end, so the match is theirs");
    expect(whyWon(true, [3, 12], 0, "Guest 0731")).toBe("Guest 0731 did not come back, so the match is yours");
    expect(whyWon(false, [3, 12], 0, "Guest 0731")).toBe("");
  });
});
