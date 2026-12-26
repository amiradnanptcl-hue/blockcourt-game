// An online match as the page runs it: on the server's clock, and as evenly as the line allows.
import { describe, expect, it } from "vitest";
import type { Link } from "../../src/net/link";
import { NetMatch, type Start } from "../../src/net/netMatch";
import { NEUTRAL } from "../../src/sim/match/command";
import { FRAME_BYTES, type ServerMessage, writeSeal } from "../../src/sim/match/wire";
import { NOTHING } from "../../src/sim/season/wear";

/** The server's clock is this far on from the phone's, in milliseconds, and the match starts at `T0` by the server's. */
const OFFSET = 730;
const T0 = 9000;

class Phone {
  now = T0 - OFFSET;
  readonly match: NetMatch;
  private readonly bytes = new Uint8Array(FRAME_BYTES);
  private readonly view = new DataView(this.bytes.buffer);

  /** `late` is how many steps after the present the word on a step comes, and `every` how many steps apart. */
  constructor(
    private readonly late: number,
    private readonly every: number,
  ) {
    const link = { rtt: 150, offset: OFFSET, send: () => {}, say: () => {}, drop: () => {} } as unknown as Link;
    const start: Start = { t: "start", seed: 7, format: "five", slot: 0, names: ["A", "B"], clubs: ["dragons", "frost"], wears: [NOTHING, NOTHING], t0: T0, resume: false };
    this.match = new NetMatch(start, link, { shown: () => {}, sure: () => {} });
  }

  /** The step the picture is at, with its fraction. */
  get picture(): number {
    return this.match.session.state.tick + this.match.alpha;
  }

  /** One frame of a sixtieth of a second, with the word that has come by then. */
  frame(): void {
    this.now += 1000 / 60;
    const word = Math.floor((this.match.tickAt(this.now) - this.late) / this.every) * this.every;
    if (word > this.match.session.sealed) this.match.session.receive(this.bytes.slice(0, writeSeal(this.view, word, this.every)));
    this.match.advance(this.now, () => NEUTRAL);
  }
}

describe("the picture of an online match", () => {
  it("is at the present where the line allows it", () => {
    const p = new Phone(8, 4);
    for (let k = 0; k < 200; k++) {
      p.frame();
      expect(Math.abs(p.picture - p.match.tickAt(p.now))).toBeLessThan(0.05);
    }
  });

  it("moves on by the same in every frame when word on what is final comes late", () => {
    // Every third step, on a screen that shows two: it does not come in time with the frames.
    const p = new Phone(22, 3);
    for (let k = 0; k < 90; k++) p.frame();
    for (let k = 0; k < 400; k++) {
      const was = p.picture;
      p.frame();
      expect(p.picture - was).toBeGreaterThan(1.8);
      expect(p.picture - was).toBeLessThan(2.2);
    }
    // And is no further behind than it has to be.
    expect(p.match.tickAt(p.now) - p.picture).toBeLessThan(8);
  });
});

describe("what the server says of a match", () => {
  const void_: ServerMessage = { t: "void", why: "The two phones do not agree" };
  const ended: ServerMessage = { t: "ended", score: [3, 5], winner: 1 };

  it("counts while the match is on", () => {
    const p = new Phone(8, 4);
    for (let k = 0; k < 30; k++) p.frame();
    expect(p.match.word(void_)).toBe(void_);
    expect(p.match.word(ended)).toBe(ended);
    expect(p.match.word({ t: "pong", a: 1, b: 2, n: 3 })).toBeNull();
  });

  it("changes nothing for somebody who has seen it to its end: whoever has lost could have it called void afterwards", () => {
    const p = new Phone(8, 4);
    for (let k = 0; k < 30; k++) p.frame();
    p.match.session.over = true;
    expect(p.match.word(void_)).toBeNull();
    expect(p.match.word(ended)).toBeNull();
  });
});
