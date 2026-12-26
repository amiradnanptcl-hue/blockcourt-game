// The names that players go by on the tables. Nobody types one, so nobody can write anything there.
import { describe, expect, it } from "vitest";
import { ADJECTIVES, ANIMALS, nameOf } from "../../server/season/names";
import { TEAM_IDS } from "../../src/sim/match/teams";

const ids = Array.from({ length: 3000 }, (_, i) => `id-${i}`);

describe("a name on the tables", () => {
  it("is an adjective, an animal and a number, and short enough for a narrow phone", () => {
    for (const id of ids) {
      const name = nameOf(id, 0);
      expect(name).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+ [1-9][0-9]$/);
      expect(name.length).toBeLessThanOrEqual(19);
    }
  });

  it("stays the same, and there is another one for whoever asks", () => {
    for (const id of ids.slice(0, 200)) {
      expect(nameOf(id, 0)).toBe(nameOf(id, 0));
      expect(nameOf(id, 1)).not.toBe(nameOf(id, 0));
    }
  });

  it("is hardly ever somebody else's as well", () => {
    expect(new Set(ids.map((id) => nameOf(id, 0))).size).toBeGreaterThan(2950);
  });

  it("uses every word it has, and each once", () => {
    for (const words of [ADJECTIVES, ANIMALS]) expect(new Set(words).size).toBe(words.length);
    const said = ids.map((id) => nameOf(id, 0).split(" "));
    expect(new Set(said.map(([a]) => a)).size).toBe(ADJECTIVES.length);
    expect(new Set(said.map(([, b]) => b)).size).toBe(ANIMALS.length);
  });

  it("is no team's, neither one of ours nor one of a real league, and nothing that is an insult somewhere", () => {
    const real = "hawk celtic net hornet bull cavalier maverick nugget piston warrior rocket pacer clipper laker grizzly heat buck timberwolf wolf pelican knick thunder magic sixer sun blazer king spur raptor jazz wizard lynx bobcat sky storm spark wing fever liberty dream ace mercury mystic valkyrie tempo fire";
    const rude = "monkey ape pig dog rat snake donkey ass cow owl turtle tortoise duck chicken rabbit hare crow goat sheep worm cock beaver whale hippo toad vulture hyena jackal";
    const words = [...ADJECTIVES, ...ANIMALS].map((word) => word.toLowerCase());
    for (const team of TEAM_IDS) expect(words.filter((word) => team.startsWith(word) || word.startsWith(team.replace(/s$/, "")))).toEqual([]);
    for (const word of `${real} ${rude}`.split(" ")) expect(words).not.toContain(word);
  });
});
