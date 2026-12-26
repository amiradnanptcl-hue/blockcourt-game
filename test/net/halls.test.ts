// The way a phone finds a match server that has room, when there are several: each is a hall of its own.
import { describe, expect, it } from "vitest";
import { hallLetters } from "../../src/sim/match/wire";
import { Halls } from "../../src/net/halls";

const list = (n: number): string[] => Array.from({ length: n }, (_, i) => `ws://hall${i}`);
const at = (halls: Halls): number => Number(halls.ways[0]!.slice("ws://hall".length));

/** Goes from hall to hall until one lets it in, of those for which `open` holds. How many it had to ask, or -1 when all said no. */
function find(halls: Halls, open: (hall: number) => boolean): number {
  for (let asked = 1; ; asked++) {
    if (open(at(halls))) {
      halls.in();
      return asked;
    }
    if (!halls.full()) return -1;
  }
}

describe("finding a hall with room", () => {
  it("is done at the first while that has room, so that people are together when they are few", () => {
    const halls = new Halls(list(40));
    expect(find(halls, () => true)).toBe(1);
    expect(at(halls)).toBe(0);
  });

  it("takes a handful of tries however many are full, and does not run far past the first with room", () => {
    for (let full = 1; full < 40; full++) {
      const halls = new Halls(list(40));
      const asked = find(halls, (hall) => hall >= full);
      expect(asked, `${full} full`).toBeLessThanOrEqual(7);
      expect(at(halls)).toBeLessThanOrEqual(2 * full);
    }
  });

  it("asks every one of them before it gives up, each once, and then begins again", () => {
    const halls = new Halls(list(7));
    const asked: number[] = [];
    expect(find(halls, (hall) => (asked.push(hall), false))).toBe(-1);
    expect([...asked].sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(at(halls)).toBe(0);
    expect(find(halls, (hall) => hall === 5)).toBeGreaterThan(0);
    expect(at(halls)).toBe(5);
  });

  it("goes the same way for everybody, so that those who cannot be in the first are still together", () => {
    const where = Array.from({ length: 5 }, () => {
      const halls = new Halls(list(12));
      find(halls, (hall) => hall > 2);
      return at(halls);
    });
    expect(new Set(where).size).toBe(1);
  });
});

describe("a phone that knows where it belongs", () => {
  const token = `${hallLetters(4)}secret`;
  const code = `${hallLetters(2)}KKKKK`;

  it("begins with the hall that gave it its token, and shows it to no other", () => {
    const halls = new Halls(list(8));
    halls.begin(token);
    expect(at(halls)).toBe(4);
    expect(halls.card(token)).toEqual({ token });
    halls.full();
    expect(at(halls)).toBe(0);
    expect(halls.card(token)).toEqual({});
  });

  it("begins with the hall of the invitation it was opened with before any other, and says what it has come for", () => {
    const halls = new Halls(list(8), code);
    halls.begin(token);
    expect(at(halls)).toBe(2);
    expect(halls.card(token)).toEqual({ code });
    halls.in();
    // That was the way in. It has nothing to do with where the phone goes later.
    expect(halls.card(`${hallLetters(2)}new`)).toEqual({ token: `${hallLetters(2)}new` });
    halls.begin(`${hallLetters(2)}new`);
    expect(at(halls)).toBe(2);
  });

  it("begins with the first when a code or token is from no hall there is", () => {
    for (const text of ["", "x", `${hallLetters(30)}abc`]) {
      const halls = new Halls(list(8), text);
      halls.begin(text);
      expect(at(halls), text).toBe(0);
    }
  });

  it("needs no letters where there is one server only", () => {
    const halls = new Halls(list(1));
    halls.begin("anything");
    expect(halls.card("anything")).toEqual({ token: "anything" });
  });
});

describe("a phone whose line has gone", () => {
  /** Which halls are tried, one after another, while none answers. */
  const tries = (halls: Halls, n: number): number[] => {
    // The line that has gone is no try.
    halls.lost();
    return Array.from({ length: n }, () => {
      const hall = at(halls);
      halls.lost();
      return hall;
    });
  };

  it("tries the hall it was in a few times, and others only after that", () => {
    const halls = new Halls(list(5));
    halls.begin(`${hallLetters(3)}secret`);
    halls.in();
    const tried = tries(halls, 9);
    expect(tried.slice(0, 3)).toEqual([3, 3, 3]);
    expect(new Set(tried)).toEqual(new Set([0, 1, 2, 3, 4]));
  });

  it("tries no other while its match is on there, however long that takes", () => {
    const halls = new Halls(list(5));
    halls.begin(`${hallLetters(3)}secret`);
    halls.in();
    halls.bound = true;
    expect(new Set(tries(halls, 50))).toEqual(new Set([3]));
    halls.bound = false;
    expect(new Set(tries(halls, 9)).size).toBe(5);
  });

  it("does not sit out a hall that is down when it has never been in it", () => {
    const halls = new Halls(list(3));
    halls.begin("");
    halls.lost();
    expect(at(halls)).toBe(1);
  });
});

describe("a phone that finds nobody to play", () => {
  it("looks again from the first hall, where people gather, unless it is there", () => {
    const halls = new Halls(list(8));
    find(halls, (hall) => hall >= 5);
    expect(at(halls)).toBe(7);
    expect(halls.again()).toBe(true);
    expect(at(halls)).toBe(0);
    halls.in();
    expect(halls.again()).toBe(false);
    expect(at(halls)).toBe(0);
  });
});
