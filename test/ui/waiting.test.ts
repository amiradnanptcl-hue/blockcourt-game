import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TEAM_IDS } from "../../src/sim/match/teams";
import { lineTrouble, matchLost, onlineLine, rivalPlate, waitingFor } from "../../src/ui/waiting";
import { asTheRuleSays } from "./rule";

const NOTHING = { asked: "", held: "", link: "", late: false, full: false, gone: false };

describe("what the online screen says while it waits", () => {
  it("says who or what it is waiting for", () => {
    expect(waitingFor({ ...NOTHING, waiting: "quick" })).toBe("Looking for another player");
    expect(waitingFor({ ...NOTHING, waiting: "ask", asked: "Guest 4821" })).toBe("Asked Guest 4821. Waiting for an answer");
    expect(waitingFor({ ...NOTHING, waiting: "ask" })).toBe("Asked them. Waiting for an answer");
    expect(waitingFor({ ...NOTHING, waiting: "invite" })).toBe("Making a link");
    expect(waitingFor({ ...NOTHING, waiting: "invite", link: "http://x/?join=ABCDE" })).toBe("Send this link to a friend. The match starts when they open it.");
    expect(waitingFor({ ...NOTHING, waiting: "join" })).toBe("Joining the match");
  });

  it("tells a friend who opened the link that the person who sent it is still in another app", () => {
    expect(waitingFor({ ...NOTHING, waiting: "join", held: "Guest 4821" })).toBe("Guest 4821 has the game in the background. The match starts when they come back to it.");
  });

  it("tells the person who sent the link that their friend has opened it, while that friend's game loads", () => {
    const words = "Guest 4821 is on the way. The match starts when their game is ready.";
    expect(waitingFor({ ...NOTHING, waiting: "invite", link: "http://x/?join=ABCDE", held: "Guest 4821" })).toBe(words);
    expect(waitingFor({ ...NOTHING, waiting: "ask", asked: "Guest 4821", held: "Guest 4821", late: true })).toBe(words);
  });

  it("says how it stands when it has gone on for a while, when the computer is there to play instead", () => {
    expect(waitingFor({ ...NOTHING, waiting: "quick", late: true })).toBe("Nobody else is looking just now. Keep waiting, or play the computer.");
    expect(waitingFor({ ...NOTHING, waiting: "ask", asked: "Guest 4821", late: true })).toBe("Guest 4821 has not answered yet. Keep waiting, or play the computer.");
    expect(waitingFor({ ...NOTHING, waiting: "ask", late: true })).toBe("No answer yet. Keep waiting, or play the computer.");
    // A friend with a link takes as long as they take.
    expect(waitingFor({ ...NOTHING, waiting: "invite", link: "http://x/?join=ABCDE", late: true })).toBe("Send this link to a friend. The match starts when they open it.");
  });

  it("says that there is no room online, whatever it was that was wanted", () => {
    const words = "Every online court is taken just now. This phone goes in as soon as there is room.";
    expect(waitingFor({ ...NOTHING, waiting: "", full: true })).toBe(words);
    expect(waitingFor({ ...NOTHING, waiting: "quick", late: true, full: true })).toBe(words);
  });

  it("says that the server cannot be reached, and that the phone sees to it", () => {
    const words = "Online play cannot be reached just now. This phone keeps trying.";
    expect(waitingFor({ ...NOTHING, waiting: "", gone: true })).toBe(words);
    expect(waitingFor({ ...NOTHING, waiting: "quick", late: true, gone: true })).toBe(words);
    // One that is full has answered.
    expect(waitingFor({ ...NOTHING, waiting: "", full: true, gone: true })).toMatch(/^Every online court/);
  });

  it("says nothing when nothing is waited for", () => {
    expect(waitingFor({ ...NOTHING, waiting: "" })).toBe("");
  });
});

describe("the line under the button that leads to playing somebody else", () => {
  it("says who else is there, or what to do about it when nobody is", () => {
    expect(onlineLine(true, 3, false, false)).toBe("3 others here");
    expect(onlineLine(true, 1, false, false)).toBe("1 other here");
    expect(onlineLine(true, 0, false, false)).toBe("Invite a friend");
  });

  it("says why nobody can be played just now", () => {
    expect(onlineLine(false, 0, false, false)).toBe("Connecting");
    expect(onlineLine(false, 0, true, false)).toBe("Full just now");
    expect(onlineLine(false, 0, false, true)).toBe("No connection");
    // One that is full has answered.
    expect(onlineLine(false, 0, true, true)).toBe("Full just now");
  });
});

describe("the plate of whoever is to be played", () => {
  it("says who that is, as far as anybody knows, and how it stands", () => {
    expect(rivalPlate({ ...NOTHING, waiting: "" }, true)).toEqual(["Another Player", "Rival"]);
    expect(rivalPlate({ ...NOTHING, waiting: "quick" }, true)).toEqual(["Another Player", "Looking"]);
    expect(rivalPlate({ ...NOTHING, waiting: "ask", asked: "Guest 4821" }, true)).toEqual(["Guest 4821", "Asked"]);
    expect(rivalPlate({ ...NOTHING, waiting: "ask" }, true)).toEqual(["Another Player", "Asked"]);
    expect(rivalPlate({ ...NOTHING, waiting: "join", held: "Guest 4821" }, true)).toEqual(["Guest 4821", "Joining"]);
    expect(rivalPlate({ ...NOTHING, waiting: "join" }, true)).toEqual(["Your Friend", "Joining"]);
    // Nobody is invited before there is a link to send.
    expect(rivalPlate({ ...NOTHING, waiting: "invite" }, true)).toEqual(["Your Friend", "Rival"]);
    expect(rivalPlate({ ...NOTHING, waiting: "invite", link: "http://x/?join=ABCDE" }, true)).toEqual(["Your Friend", "Invited"]);
    expect(rivalPlate({ ...NOTHING, waiting: "invite", link: "http://x/?join=ABCDE", held: "Guest 4821" }, true)).toEqual(["Guest 4821", "Joining"]);
    expect(rivalPlate({ ...NOTHING, waiting: "ask", asked: "Guest 4821", held: "Guest 4821" }, true)).toEqual(["Guest 4821", "Joining"]);
  });

  it("says that there is no line yet, whatever is wanted", () => {
    expect(rivalPlate({ ...NOTHING, waiting: "" }, false)).toEqual(["Match Server", "Connecting"]);
    expect(rivalPlate({ ...NOTHING, waiting: "quick" }, false)).toEqual(["Match Server", "Connecting"]);
  });

  it("has every team's crest go by while somebody is looked for, and begins again where it ended", () => {
    const styles = readFileSync(new URL("../../src/ui/match.css", import.meta.url), "utf8");
    const by = /@keyframes crests-by \{([\s\S]*?)\n\}/.exec(styles)?.[1] ?? "";
    expect([...by.matchAll(/translateY\(calc\(var\(--crest\) \* -(\d+)\)\)/g)].map(([, n]) => Number(n))).toEqual(TEAM_IDS.map((_, i) => i + 1));
  });

  it("is written as the buttons are", () => {
    for (const waiting of ["", "quick", "invite", "ask", "join"] as const) {
      for (const link of ["", "x"]) for (const line of [true, false]) for (const word of rivalPlate({ ...NOTHING, waiting, link }, line)) expect(word).toBe(asTheRuleSays(word));
    }
  });
});

describe("what is said over the court about the line", () => {
  it("is nothing while the picture keeps up with the match", () => {
    expect(lineTrouble(false, true, false, 0)).toBeNull();
    // Before the start, and through a short stall that nobody needs told about.
    expect(lineTrouble(false, true, false, -300)).toBeNull();
    expect(lineTrouble(false, true, false, 90)).toBeNull();
  });

  it("is why the picture stands still, once it has done so for a second", () => {
    expect(lineTrouble(false, true, false, 121)).toBe("Waiting for the connection");
  });

  it("is what is being done about it", () => {
    expect(lineTrouble(true, true, false, 121)).toBe("Connection lost. Rejoining");
    expect(lineTrouble(false, false, false, 0)).toBe("Connecting");
    expect(lineTrouble(false, true, true, 2000)).toBe("Rejoining the match");
  });
});

describe("what is said of a match that is not there any more when a phone comes back to it", () => {
  it("is that it ended, when the server knows the phone or could have forgotten it since", () => {
    expect(matchLost(true, 5000)).toBe("That match ended while you were away");
    expect(matchLost(false, 11 * 60_000)).toBe("That match ended while you were away");
  });

  it("is that the server had to start again, when it does not know a phone that was here a moment ago", () => {
    expect(matchLost(false, 5000)).toBe("The match server had to start again, and that match was lost");
  });
});
