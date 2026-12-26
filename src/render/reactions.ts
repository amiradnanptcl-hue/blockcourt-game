// How the players take what happens: which clip each of them does, and what their hands and eyes do
// in it. Whoever scores never does the same thing twice running, five team-mates do not all clap, and
// those who were beaten are beaten each in their own way: whoever was nearest says it was theirs. It all
// comes from the match itself, so that two phones that show the same match show the same people.
import { SIM_HZ } from "../sim/constants";
import { dunks } from "../sim/finish";
import { MatchPhase, type MatchState, Play } from "../sim/match/state";
import { Grip } from "./fingers";

/** What the eyes are on: whoever scored, the people in the stands, the floor, whoever is in front, or the ball like anybody's. */
export const EYES = { Scorer: 0, Stands: 1, Floor: 2, Ahead: 3, Ball: 4 } as const;
export type Eyes = (typeof EYES)[keyof typeof EYES];

export interface Manner {
  /** Whether it is done for joy. */
  glad: boolean;
  /** It needs the legs too, so it is only done standing. */
  whole: boolean;
  /** How long it is worth looking at, in seconds. */
  long: number;
  hands: readonly [left: Grip, right: Grip];
  eyes: Eyes;
}

const { Easy, Open, Fist, Three, Point } = Grip;
const glad = (long: number, left: Grip, right: Grip, eyes: Eyes, whole = false): Manner => ({ glad: true, whole, long, hands: [left, right], eyes });
const sorry = (long: number, left: Grip, right: Grip, eyes: Eyes, whole = false): Manner => ({ glad: false, whole, long, hands: [left, right], eyes });

const MANNERS = {
  clap: glad(2.5, Open, Open, EYES.Scorer),
  fist: glad(2.1, Fist, Fist, EYES.Stands),
  arms_up: glad(2.2, Open, Open, EYES.Stands),
  victory: glad(2.2, Fist, Fist, EYES.Stands, true),
  /** The fist on the heart, twice. */
  pound: glad(1.85, Easy, Fist, EYES.Stands),
  /** Both arms pulled down hard. */
  flex: glad(2.05, Fist, Fist, EYES.Ahead),
  /** Three fingers. */
  three: glad(2.15, Three, Three, EYES.Stands),
  /** At whoever had a hand in it. */
  point: glad(1.55, Easy, Point, EYES.Scorer),
  /** Both hands lifting the noise out of the stands. */
  louder: glad(2.5, Open, Open, EYES.Stands),
  /** A hand behind the ear. */
  listen: glad(2.35, Easy, Open, EYES.Stands),
  // Four that a season's track opens (season/track.ts). Nobody does one of these who has not put it on.
  salute: glad(1.95, Easy, Open, EYES.Stands),
  /** The other shoulder brushed off. */
  dustoff: glad(2.15, Easy, Open, EYES.Ahead),
  /** Both arms out, and a turn to either side. */
  wings: glad(2.45, Open, Open, EYES.Stands),
  /** A crown taken in both hands and set on the head. */
  crown: glad(2.55, Open, Open, EYES.Stands),
  hips: sorry(2.6, Easy, Easy, EYES.Ball),
  /** Both hands on the head. */
  head: sorry(2.9, Open, Open, EYES.Floor),
  /** Both hands out: how can that be? */
  what: sorry(2.2, Open, Open, EYES.Ahead),
  /** A hand on the chest, twice: that one was mine. */
  mine: sorry(1.65, Easy, Open, EYES.Floor),
  /** An arm straight up for the scorer's table: yes, that was me. */
  own: sorry(2.1, Easy, Open, EYES.Ahead),
  /** The forehead, with the back of the wrist. */
  wipe: sorry(1.95, Easy, Easy, EYES.Ball),
  /** A slap on the thigh. */
  slap: sorry(1.85, Easy, Open, EYES.Floor),
  /** Bent over, with both hands on the knees. */
  knees: sorry(5.1, Easy, Easy, EYES.Floor, true),
} as const satisfies Record<string, Manner>;

export type Reaction = keyof typeof MANNERS;
export const REACTIONS = Object.keys(MANNERS) as readonly Reaction[];

/** What goes with a clip. It has to be one of the reactions. */
export function manner(name: string): Manner {
  const found = (MANNERS as Record<string, Manner>)[name];
  if (!found) throw new Error(`Nobody takes anything by "${name}"`);
  return found;
}

type Ways = readonly (Reaction | "")[];
/** What whoever scored does, one after the other. */
const SCORER: { two: Ways; three: Ways; big: Ways } = {
  two: ["fist", "point", "pound"],
  three: ["three", "listen", "arms_up"],
  big: ["flex", "victory", "louder"],
};
/** The others of the side, in their order from the scorer on. It moves on by one with every basket. */
const MATES: { two: Ways; three: Ways; big: Ways } = {
  two: ["clap", "point", "", "fist"],
  three: ["three", "clap", "arms_up", "point"],
  big: ["arms_up", "clap", "louder", "fist"],
};
/** Those who were beaten, all but whoever was nearest. */
const BEATEN: { two: Ways; three: Ways; big: Ways } = {
  two: ["hips", "", "what", ""],
  three: ["slap", "hips", "", "what"],
  big: ["hips", "slap", "what", "slap"],
};
const THROUGH: Ways = ["flex", "victory", "pound"];
const CALLED: Ways = ["own", "what"];
/** The winners go round these, and never two of them in step. */
const WINNERS: Ways = ["arms_up", "pound", "clap", "louder", "fist", "flex", "clap"];
const LOSERS: Ways = ["head", "hips", "knees", "slap", ""];
const LATER: Ways = ["hips", "knees", "", "wipe", "hips"];

/** Seconds from a basket until the scorer takes it in, until the others do, and how much later the next of them. */
const FROM = 0.25;
const MATES_FROM = 0.35;
const BEATEN_FROM = 0.6;
const APART = 0.13;
/** A basket is still a basket for this long. After that they wait like anybody else. */
const BASKET = 4.4;
/** Seconds of waiting before anybody looks tired, and before anybody bends down for it. */
const TIRED = 1.1;
const SPENT = 2;
/** Slower than this, in m/s, they stand. */
const STANDS = 0.3;
const CHANGES = 2.6;

/** A whole number that looks like any other, and is always the same for the same two. */
function toss(a: number, b: number): number {
  let h = Math.imul(a + 0x9e37, 0x85ebca6b) ^ Math.imul(b + 0x7f4b, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2545f491);
  return (h ^ (h >>> 13)) >>> 0;
}

/** Who scored the basket that is still being cheered, or -1. One scored through a foul has the foul told over it. */
export function scorerOf(s: MatchState): number {
  if (s.last.kind === Play.Make) return s.last.by;
  return s.last.kind === Play.Foul && s.last.points === 1 ? s.ftShooter : -1;
}

export class Reactions {
  /** What whoever scores for each side does about it, by side, or "" for what anybody would. */
  joys: readonly [string, string] = ["", ""];
  /** Whoever of the other side was nearest to the scorer when it went in, and which basket that was. They all walk off afterwards. */
  private nearest = -1;
  private told = -1;

  /** What player `i` does about it all just now, or "" for getting on with it. `speed` is how fast they go, in m/s, and `over` for how many seconds the match has been over. */
  of(s: MatchState, i: number, speed: number, over: number): Reaction | "" {
    const p = s.players[i];
    if (!p) return "";
    // Nothing to say while the ball is live, or for whoever it is about to be thrown to.
    const busy = s.phase === MatchPhase.Live || s.holder === i;
    const did = s.phase === MatchPhase.Over ? this.after(s, i, over) : busy ? "" : this.about(s, i, speed);
    if (!did || speed < STANDS || !MANNERS[did].whole) return did;
    // On the move the legs have something else to do.
    return did === "victory" ? "fist" : "";
  }

  private after(s: MatchState, i: number, over: number): Reaction | "" {
    const k = i % s.size;
    const since = over - 0.15 * k;
    if (since < 0) return "";
    if (s.players[i]!.team === s.winner) return since < 1.8 && k % 4 !== 3 ? "victory" : WINNERS[(k * 3 + Math.floor(since / CHANGES + 0.37 * k)) % WINNERS.length]!;
    if (since < 0.7) return "";
    const ways = since < 4.2 ? LOSERS : LATER;
    return ways[k % ways.length]!;
  }

  private about(s: MatchState, i: number, speed: number): Reaction | "" {
    const { last } = s;
    const since = (s.tick - last.tick) / SIM_HZ;
    const by = scorerOf(s);
    if (by >= 0 && since < BASKET) return this.basket(s, i, by, since);
    if (last.kind === Play.Foul && since < BASKET && last.by >= 0) return this.foul(s, i, since);
    // Waiting for a free throw or a restart, one or two of them show that they have been running.
    const waits = s.phase === MatchPhase.FreeThrow ? i !== s.ftShooter : s.phase === MatchPhase.Dead || s.phase === MatchPhase.Break;
    if (!waits || since < TIRED || speed > STANDS) return "";
    const way = toss(last.tick, i) % 100;
    return way < 14 ? "hips" : way < 24 ? "wipe" : way < 33 && since > SPENT ? "knees" : "";
  }

  private basket(s: MatchState, i: number, by: number, since: number): Reaction | "" {
    const { last, size } = s;
    const scorer = s.players[by];
    if (!scorer) return "";
    const through = last.kind === Play.Foul;
    // One of the shots from the line. Only the last of them is worth anything.
    if (!through && last.points === 1) return since > FROM && since < 1.9 && s.ftLeft === 0 ? (i === by ? "fist" : s.players[i]!.team === scorer.team && (i - by + size) % size === 1 ? "clap" : "") : "";
    if (this.told !== last.tick) this.judge(s, by);
    const big = dunks(scorer.kind);
    const sort = big ? "big" : last.points === 3 ? "three" : "two";
    const nth = s.stats[scorer.team]?.makes ?? 0;
    const place = (i - by + 2 * size) % size;
    let did: Reaction | "";
    let from: number;
    if (i === by) {
      const ways = through ? THROUGH : SCORER[sort];
      const joy = this.joys[scorer.team === 0 ? 0 : 1];
      // After a big one or a three always, and after a two every other time: nobody does one thing the whole match.
      const theirs = joy !== "" && (big || last.points === 3 || nth % 2 === 1);
      did = theirs ? (joy as Reaction) : ways[nth % ways.length]!;
      from = FROM;
    } else if (s.players[i]!.team === scorer.team) {
      did = MATES[sort][(place - 1 + nth) % 4]!;
      from = MATES_FROM + APART * place;
    } else if (i === this.nearest) {
      did = big ? "head" : "mine";
      from = BEATEN_FROM;
    } else {
      did = BEATEN[sort][(place + nth) % 4]!;
      from = BEATEN_FROM + APART * place;
    }
    return did && since > from && since < from + MANNERS[did].long ? did : "";
  }

  private foul(s: MatchState, i: number, since: number): Reaction | "" {
    const { last, size } = s;
    const caller = s.players[last.by];
    if (!caller) return "";
    const nth = s.stats[caller.team]?.fouls ?? 0;
    const mine = i === last.by;
    const did = mine ? CALLED[nth % CALLED.length]! : s.players[i]!.team === caller.team ? ((i + nth) % size === 0 ? "what" : "") : (i + nth) % 3 === 0 ? "clap" : "";
    const from = mine ? 0.3 : 0.55 + APART * (i % size);
    return did && since > from && since < from + MANNERS[did].long ? did : "";
  }

  /** Looks once at who was nearest, when the basket is told. */
  private judge(s: MatchState, by: number): void {
    this.told = s.last.tick;
    this.nearest = -1;
    const scorer = s.players[by]!;
    let near = Infinity;
    for (let i = 0; i < s.players.length; i++) {
      const p = s.players[i]!;
      if (p.team === scorer.team) continue;
      const far = (p.x - scorer.x) ** 2 + (p.z - scorer.z) ** 2;
      if (far < near) {
        near = far;
        this.nearest = i;
      }
    }
  }
}
