// What the page where the teams are chosen shows: two captains face to face at the middle of the
// court, each with his own team behind him. It is drawn from the state of a match, as everything is,
// but no match is played with it: the rules never see it, and only the ball moves.
import { demoRules } from "../levels/fiveASide";
import type { Clubs } from "../levels/matchUp";
import { createEvents, emit, EventType } from "../sim/events";
import { CATCH_TICK, crossAt, crossFloor, crossTicks, dribbleAt, PUSH_TICK, type Spot, Style } from "../sim/match/dribble";
import { createMatch, handBall, MatchPhase, Play } from "../sim/match/state";
import { DRIBBLE_TICKS } from "../sim/match/tuning";
import type { Clear } from "../ui/clear";
import { captains } from "./people";

/** How far the captains are turned in towards each other, in radians, and the others, who are further off. */
const TURNED = 0.35;
const TURNED_BACK = 0.12;
/** The person's own captain is this much nearer to the camera: he bends down to the ball, and would look the smaller of the two. */
const NEARER = 0.32;
/** Where the others stand: metres out from the middle, on their own side, and behind the captains. The first is seen between the two. */
const BEHIND: readonly (readonly [out: number, back: number])[] = [
  [0.28, 4.6],
  [1.72, 4.2],
  [0.95, 5.4],
  [2.4, 5],
];
/** The ball of somebody who has just been chosen: this many steps before he takes it through his legs, there and back. */
const SHOW_AFTER = 26;
/** Ends the pose somebody was struck by before this page was opened. */
const LONG_AGO = 600;

/** What the camera shows of them. */
export interface Setting {
  /** From the middle to each of the captains, in metres. */
  half: number;
  /** Metres from top to bottom at the captains: of the part the page leaves clear, or of the whole picture if `all`. */
  tall: number;
  /** How high up the middle of that is. */
  at: number;
  /** The page stands between the two of them, and the picture is taken without regard to it. */
  all: boolean;
}

/** Between the two of them on a phone, and all it takes from one outside arm to the other. */
const HALF = 0.5;
const ACROSS = 1.94;
/** Over the top of the tallest head, with a little to spare. */
const HEAD_ROOM = 2.25;
/** However little a page leaves, the heads and the names on the shirts are in it. */
const LEAST = 0.98;
/** With the page between them: metres from the top of the picture to the bottom. */
const BESIDE = 1.78;
const BESIDE_TOP = 2.32;

/** What to show in the part of a picture that the page leaves clear. `aspect` is how much wider the whole of it is than tall. */
export function settingFor(clear: Clear, aspect: number, out: Setting): Setting {
  out.all = clear.right < 1;
  if (out.all) {
    // One in the middle of each of the strips beside the page.
    out.half = (0.5 - clear.right / 2) * BESIDE * aspect;
    out.tall = BESIDE;
    out.at = BESIDE_TOP - BESIDE / 2;
    return out;
  }
  out.half = HALF;
  out.tall = Math.max(LEAST, (ACROSS / aspect) * (clear.bottom - clear.top));
  out.at = HEAD_ROOM - out.tall / 2;
  return out;
}

const spot: Spot = { across: 0, ahead: 0, y: 0 };

export class FaceOff {
  readonly state;
  /** Each time the ball meets the floor, for whoever wants to hear it. To be emptied by them. */
  readonly events = createEvents();
  /** The slots of the two captains: the person's own, and the other. */
  captains: readonly [number, number] = [0, 0];
  private half = HALF;
  /** How many times the ball still has to go through his legs. */
  private tricks = 0;
  private cheers = 0;

  constructor(private readonly size: number) {
    const s = (this.state = createMatch(1, demoRules(size)));
    s.phase = MatchPhase.Dead;
    s.tick = LONG_AGO;
  }

  /** Who is to stand there: the captains are not in the same place in every team. */
  bring(clubs: Clubs): void {
    this.captains = captains(clubs, this.size);
    this.arrange();
  }

  /** How far from the middle the captains are to stand. */
  stand(half: number): void {
    if (half === this.half) return;
    this.half = half;
    this.arrange();
  }

  /** Puts everybody in their places. A captain who is in his goes on with what he is doing. */
  private arrange(): void {
    const { state: s, size, half } = this;
    const kept = s.holder === this.captains[0] && s.players[s.holder]?.x === -half;
    for (const side of [0, 1] as const) {
      const out = side === 0 ? -1 : 1;
      let n = 0;
      for (let i = side * size; i < (side + 1) * size; i++) {
        if (i === this.captains[side]) {
          if (side !== 0 || !kept) this.place(i, out * half, side === 0 ? NEARER : 0, -out * TURNED);
        } else {
          const [across, back] = BEHIND[n++] ?? [0, 9];
          this.place(i, out * across, -back, -out * TURNED_BACK);
        }
      }
    }
    const own = s.players[this.captains[0]];
    if (own && !kept) {
      // The hand between the two of them, or the ball would be off the edge of a narrow picture.
      own.side = -1;
      this.tricks = 0;
      handBall(s, this.captains[0]);
    }
    this.pause();
  }

  private place(i: number, x: number, z: number, turn: number): void {
    const p = this.state.players[i];
    if (!p) return;
    p.x = p.px = x;
    p.z = p.pz = z;
    p.fx = Math.sin(turn);
    p.fz = Math.cos(turn);
    p.cross = 0;
  }

  /** Nothing has happened lately: whoever waits, waits. */
  private pause(): void {
    const { last } = this.state;
    last.kind = 0;
    last.by = -1;
    last.tick = this.state.tick - LONG_AGO;
    this.idle();
  }

  /** Of those who wait it is one in four who puts his hands on his hips (cast.ts). The other captain is always one. */
  private idle(): void {
    const { last } = this.state;
    while ((last.tick + this.captains[1]) % 4 !== 0) last.tick--;
  }

  /** The captain of a side has just been chosen. The one with the ball shows what he can do with it, and the other is glad to be asked. */
  greet(side: 0 | 1): void {
    const { state: s } = this;
    const by = this.captains[side];
    // A little of the clock is skipped, which nobody can see, so that the pose after this one is the right one as well.
    while ((s.tick + this.captains[1]) % 4 !== 0) s.tick++;
    s.last.kind = Play.Make;
    s.last.by = by;
    s.last.team = side;
    // With both hands up, or with a fist.
    s.last.points = this.cheers++ % 2 === 0 ? 3 : 2;
    s.last.tick = s.tick;
    if (side !== 0) return;
    this.tricks = 2;
    const p = s.players[by];
    if (p?.cross === 0) s.bounce = PUSH_TICK - SHOW_AFTER;
  }

  /** Runs it on by one step of a match. */
  step(): void {
    const { state: s } = this;
    const b = s.ball;
    const p = s.players[s.holder];
    s.tick++;
    if (!p) return;
    if (p.cross > 0) p.cross--;
    if (this.tricks > 0 && p.cross === 0 && s.bounce === PUSH_TICK) {
      this.tricks--;
      p.side = -p.side;
      p.legs = Style.Legs;
      p.cross = crossTicks(s.bounce);
      emit(this.events, EventType.Cross, p.x, 0, p.z, p.side, s.holder);
    }
    let { side } = p;
    let floor: boolean;
    if (p.cross > 0) {
      const at = crossTicks(s.bounce) - p.cross;
      crossAt(s.bounce, at, 0, p.legs, spot);
      // It is still counted from the hand it left.
      side = -side;
      floor = at === crossFloor(s.bounce);
      if (p.cross === 1) s.bounce = CATCH_TICK;
    } else {
      dribbleAt(s.bounce, 0, spot);
      floor = s.bounce === 0;
      s.bounce = (s.bounce + 1) % DRIBBLE_TICKS;
    }
    b.px = b.x;
    b.py = b.y;
    b.pz = b.z;
    b.x = p.x - p.fz * spot.across * side + p.fx * spot.ahead;
    b.y = spot.y;
    b.z = p.z + p.fx * spot.across * side + p.fz * spot.ahead;
    if (floor) emit(this.events, EventType.Dribble, b.x, 0, b.z, 0, s.holder);
  }
}
