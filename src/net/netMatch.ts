// An online match on this phone: a Session, run on the server's clock. The server said when
// step 0 is by its clock, the Link knows how far this phone's clock is from that, and so
// both phones know what step the present is without either waiting for the other.
import type { SimEvent } from "../sim/events";
import { SIM_HZ } from "../sim/constants";
import { formatRules } from "../sim/match/online";
import type { MatchState } from "../sim/match/state";
import type { ServerMessage } from "../sim/match/wire";
import { Glide } from "./glide";
import type { Link } from "./link";
import { Pace } from "./pace";
import { Session, type SessionHooks } from "./session";

export type Start = Extract<ServerMessage, { t: "start" }>;
/** How the server says that a match has come out: void, or over with this result. */
export type Word = Extract<ServerMessage, { t: "void" | "ended" }>;

/** Something final that happened this long ago, in steps, is not announced: a phone coming back is not told the whole match again. */
const OLD_NEWS = 2 * SIM_HZ;

export class NetMatch {
  readonly session: Session;
  /** The team this phone's person plays for. */
  readonly me: number;
  readonly names: readonly [string, string];
  /** The step the present is, as of the last frame. The picture may be a few behind it, on a long line. */
  present = 0;
  /** The match to draw. It is `session.state`, but for whoever a wrong guess had elsewhere, and for the other person's player on a long line. */
  picture: MatchState;
  private readonly pace = new Pace();
  private readonly glide: Glide;
  private last = 0;
  private reported = false;

  constructor(
    private readonly start: Start,
    private readonly link: Link,
    hooks: SessionHooks,
  ) {
    const rules = formatRules(start.format);
    if (!rules) throw new Error(`No such match as ${start.format}`);
    this.me = start.slot;
    this.names = start.names;
    this.session = new Session(start.seed, rules, start.slot, (frame) => link.send(frame), {
      shown: hooks.shown,
      sure: (e: SimEvent, s: MatchState) => {
        if (this.present - s.tick <= OLD_NEWS) hooks.sure(e, s);
      },
      stepped: (s: MatchState) => hooks.stepped?.(s),
      before: (s: MatchState) => this.glide.before(s),
      after: (s: MatchState) => this.glide.after(s),
    });
    this.picture = this.session.state;
    this.glide = new Glide(this.session.shown.snapshot(), 1 - start.slot);
  }

  /** The step the server's clock is at when this phone's says `now`. It has a fraction, and is below nought before the start. */
  tickAt(now: number): number {
    return ((now + this.link.offset - this.start.t0) * SIM_HZ) / 1000;
  }

  /** How far the picture is between the last step and the next, from 0 to 1. */
  get alpha(): number {
    const a = this.pace.at - this.session.state.tick;
    return a < 0 ? 0 : a > 1 ? 1 : a;
  }

  /** Runs the match on to the present, or as near to it as the picture is kept. `thumbs` is asked what the person is doing at each new step. */
  advance(now: number, thumbs: (tick: number) => number): void {
    // Until the server's clock is known there is no saying what step it is.
    if (this.link.rtt < 0) return;
    const session = this.session;
    const clock = this.tickAt(now);
    this.present = Math.floor(clock);
    session.advance(Math.floor(this.pace.next(now, clock, session.top)), thumbs);
    this.glide.fade((now - this.last) / 1000);
    this.last = now;
    // Once it is over nobody is guessed at any more, however long ago the last word on them was.
    this.picture = this.glide.picture(session.state, session.over ? session.state : session.sure.state);
    // What cannot be so has been said. Come back in with the record, from the start.
    if (session.broken) {
      this.link.drop();
      return;
    }
    if (session.over && !this.reported) {
      this.reported = true;
      const s = session.sure.state;
      this.link.say({ t: "over", k: session.overTick, h: session.overHash, s: [s.score[0] ?? 0, s.score[1] ?? 0], w: s.winner < 0 ? 0 : s.winner });
    }
  }

  /**
   * What the server says of how this match came out, or null if it says nothing of that or it no longer counts. Whoever has
   * seen the match to its end has the result, and keeps it: the other phone could still have it called void, and take a win away.
   */
  word(m: ServerMessage): Word | null {
    return (m.t === "void" || m.t === "ended") && !this.session.over ? m : null;
  }

  /** Leaves the match for good. The computer plays on for this person. */
  leave(): void {
    this.link.say({ t: "leave" });
  }
}
