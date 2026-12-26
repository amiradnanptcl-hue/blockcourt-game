// Teaches each control by having the person do it once. It only watches the match: it
// decides which single line of help to show and notices when the thing has been done.
// A move that has opened is brought up in the same way, at a moment it is good for.
import { finishes, dunks, Kind } from "../sim/finish";
import { attackSign, HOOP_Z } from "../sim/match/court";
import { kindFor } from "../sim/match/finishing";
import { Open } from "../sim/match/rules";
import { Act, type Athlete, BallMode, MatchPhase, type MatchState, Play } from "../sim/match/state";
import { hoopDistance } from "../sim/match/step";
import { lobTo, opened, Trick } from "../sim/match/tricks";
import { longShot } from "../sim/shot";

export const Lesson = {
  Move: "move",
  Shoot: "shoot",
  Pass: "pass",
  Cross: "cross",
  Guard: "guard",
  Switch: "switch",
  Steal: "steal",
  Jump: "jump",
  /** How a free throw is taken. */
  Line: "line",
  /** The moves that open one after another. */
  StepBack: "stepback",
  Lob: "alleyoop",
  Spin: "spin",
  Round: "round",
  Euro: "euro",
  Fade: "fade",
  /** Not a lesson but the way to one: the shot is taught where it can go in. */
  Closer: "closer",
  /** Not lessons but reasons: why the whistle went against the person's own player. */
  ReachFoul: "reachFoul",
  JumpFoul: "jumpFoul",
} as const;
export type Lesson = (typeof Lesson)[keyof typeof Lesson];

const WITH_BALL: readonly Lesson[] = [Lesson.Move, Lesson.Shoot, Lesson.Pass, Lesson.Cross];
const WITHOUT: readonly Lesson[] = [Lesson.Guard, Lesson.Switch, Lesson.Steal, Lesson.Jump];

/** Metres within which somebody is in the way, and how near the ring a jump shot is still worth a move. */
const NEAR = 2;
const SHOT_FROM = 3.4;
const SHOT_TO = 7.4;
/** How fast somebody has to be going to spin, in metres a second. */
const RUNNING = 2.4;

/** A move that opens: its bit of `Open`, what it is once it is under way, and whether now is a moment for it. */
interface Fresh {
  lesson: Lesson;
  open: number;
  trick: number;
  now(s: MatchState, own: number, p: Athlete): boolean;
}
/** The newest first. */
const FRESH: readonly Fresh[] = [
  { lesson: Lesson.Fade, open: Open.Fade, trick: Trick.Fade, now: (s, _, p) => inRange(p) && inTheWay(s, p) },
  { lesson: Lesson.Euro, open: Open.Euro, trick: Trick.Euro, now: (s, own) => kindFor(s, own) === Kind.Layup },
  { lesson: Lesson.Round, open: Open.Round, trick: Trick.Round, now: (s, own) => dunks(kindFor(s, own)) },
  { lesson: Lesson.Spin, open: Open.Spin, trick: Trick.Spin, now: (s, _, p) => p.vx * p.vx + p.vz * p.vz > RUNNING * RUNNING && inTheWay(s, p) },
  { lesson: Lesson.Lob, open: Open.AlleyOop, trick: Trick.Lob, now: (s, own) => lobTo(s, own) >= 0 },
  { lesson: Lesson.StepBack, open: Open.StepBack, trick: Trick.Back, now: (s, own, p) => inRange(p) && inTheWay(s, p) && !finishes(kindFor(s, own)) },
];
/** Steps such a line stays up, steps before there is another, and how often one is brought up in a match. */
const UP = 260;
const REST = 1200;
const OFTEN = 3;

const ALL: readonly string[] = [...WITH_BALL, ...WITHOUT, Lesson.Line, ...FRESH.map((f) => f.lesson)];

function inRange(p: Athlete): boolean {
  const out = hoopDistance(p);
  return out > SHOT_FROM && out < SHOT_TO;
}

/** Whether somebody of the other side stands between `p` and the ring, and near. */
function inTheWay(s: MatchState, p: Athlete): boolean {
  const hz = attackSign(p.team) * HOOP_Z - p.z;
  for (const q of s.players) {
    if (q.team === p.team) continue;
    const dx = q.x - p.x;
    const dz = q.z - p.z;
    if (dx * dx + dz * dz < NEAR * NEAR && dz * hz - dx * p.x > 0) return true;
  }
  return false;
}

/** Metres to carry the ball before moving counts as learnt. */
const MOVE_ENOUGH = 2;
/** Steps with the hands up before guarding counts as learnt. */
const GUARD_ENOUGH = 30;
/**
 * Steps the person must have had a player before what it does counts as theirs. A player
 * handed over in the middle of a jump was sent up by the computer.
 */
const OWN_AFTER = 90;

export class Coach {
  readonly learnt: Lesson[] = [];
  private moved = 0;
  private guarded = 0;
  private fresh = false;
  private had = -1;
  private since = 0;
  private lastHolder = -1;
  /** Why the last whistle went against the person's own player, until play starts again. */
  private whistle: Lesson | null = null;
  /** The move that is being brought up, the step until which it is, and the step before which there is no other. */
  private bringing: Fresh | null = null;
  private until = 0;
  private quiet = 0;
  private readonly brought = new Map<Fresh, number>();

  constructor(known: readonly string[]) {
    for (const k of known) if (ALL.includes(k) && !this.learnt.includes(k as Lesson)) this.learnt.push(k as Lesson);
  }

  private learn(lesson: Lesson): void {
    if (this.learnt.includes(lesson)) return;
    this.learnt.push(lesson);
    this.fresh = true;
  }

  /** The first lesson not yet learnt. One against one there is nobody to pass to or change to. */
  private next(order: readonly Lesson[], teams: boolean): Lesson | null {
    for (const lesson of order) {
      if (!teams && (lesson === Lesson.Pass || lesson === Lesson.Switch)) continue;
      if (!this.learnt.includes(lesson)) return lesson;
    }
    return null;
  }

  /** True once after each lesson is learnt, so the caller can save it. */
  takeFresh(): boolean {
    const f = this.fresh;
    this.fresh = false;
    return f;
  }

  /** Call once a step. Returns the lesson to show the person of `team`, or null for none. */
  watch(s: MatchState, team: number): Lesson | null {
    const me = s.control[team] ?? -1;
    const p = s.players[me];
    // This is called once after every step, so a play made in that step is one step old.
    if (s.last.kind === Play.Foul && s.last.tick === s.tick - 1) {
      this.whistle = s.last.by !== me ? null : s.last.jumped ? Lesson.JumpFoul : Lesson.ReachFoul;
    }
    if ((s.stats[team]?.freeThrows ?? 0) > 0) this.learn(Lesson.Line);
    if (!p || s.phase !== MatchPhase.Live) {
      this.had = -1;
      if (s.phase === MatchPhase.FreeThrow) {
        const mine = s.ftShooter === me && s.ballMode === BallMode.Held && !this.learnt.includes(Lesson.Line);
        return mine ? Lesson.Line : s.offence === team ? null : this.whistle;
      }
      return s.phase === MatchPhase.Dead || s.phase === MatchPhase.Reset ? this.whistle : null;
    }
    this.whistle = null;
    const teams = s.size > 1;
    const mine = s.ballMode === BallMode.Held && s.holder === me;
    const held = s.ballMode === BallMode.Held && s.players[s.holder]?.team !== team;
    const theirs = held || (s.ballMode === BallMode.Shot && s.players[s.shooter]?.team !== team);

    // A new player under the thumbs. If the ball has not moved on, the person asked for it.
    if (me !== this.had) {
      if (this.had >= 0 && held && s.holder === this.lastHolder) this.learn(Lesson.Switch);
      this.had = me;
      this.since = 0;
    } else this.since++;
    this.lastHolder = held ? s.holder : -1;
    const own = !teams || this.since > OWN_AFTER;

    if (mine && p.act === Act.Free) {
      const dx = p.x - p.px;
      const dz = p.z - p.pz;
      this.moved += Math.sqrt(dx * dx + dz * dz);
      if (this.moved >= MOVE_ENOUGH) this.learn(Lesson.Move);
    }
    if ((s.stats[team]?.shots ?? 0) > 0) this.learn(Lesson.Shoot);
    if ((s.stats[team]?.passes ?? 0) > 0) this.learn(Lesson.Pass);
    // A swipe towards the hand the ball is already in is still the move: a quick step that way.
    if ((p.cross > 0 || p.burst > 0) && p.trick === Trick.None) this.learn(Lesson.Cross);
    if (p.trick !== Trick.None) for (const f of FRESH) if (f.trick === p.trick) this.learn(f.lesson);
    if (own && p.act === Act.Up && ++this.guarded >= GUARD_ENOUGH) this.learn(Lesson.Guard);
    if (own && p.act === Act.Reach) this.learn(Lesson.Steal);
    if (own && p.act === Act.Jump) this.learn(Lesson.Jump);

    if (mine) {
      if (p.act === Act.Free && this.learnt.includes(Lesson.Move) && this.learnt.includes(Lesson.Shoot)) {
        const fresh = this.fresher(s, me, p);
        if (fresh) return fresh;
      }
      const lesson = this.next(WITH_BALL, teams);
      if (lesson === Lesson.Shoot && p.act === Act.Free && longShot(hoopDistance(p))) return Lesson.Closer;
      // In the middle of a shot only the shot's own line is any use.
      return p.act === Act.Free || lesson === Lesson.Shoot ? lesson : null;
    }
    return theirs ? this.next(WITHOUT, teams) : null;
  }

  /** A move that has opened and has not been done yet, if this is a moment for one. */
  private fresher(s: MatchState, own: number, p: Athlete): Lesson | null {
    const { bringing } = this;
    if (bringing && s.tick < this.until && !this.learnt.includes(bringing.lesson)) return bringing.lesson;
    this.bringing = null;
    if (s.tick < this.quiet) return null;
    for (const f of FRESH) {
      if (this.learnt.includes(f.lesson) || !opened(s, p.team, f.open)) continue;
      const times = this.brought.get(f) ?? 0;
      if (times >= OFTEN || !f.now(s, own, p)) continue;
      this.brought.set(f, times + 1);
      this.bringing = f;
      this.until = s.tick + UP;
      this.quiet = this.until + REST;
      return f.lesson;
    }
    return null;
  }
}
