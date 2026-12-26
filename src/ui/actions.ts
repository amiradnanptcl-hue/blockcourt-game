// What the main button would do right now. The button is one thumb press that means
// different things as the play changes, so the screen says which: a shot, a lay-up or a dunk
// with the ball, a reach at a dribbler, a jump at a shooter, a jump for a ball that is coming down.
// A shot from far out says that too, before it is taken and not after.
import { dunks, finishes, Kind } from "../sim/finish";
import { kindFor } from "../sim/match/finishing";
import { Act, BallMode, MatchPhase, type MatchState } from "../sim/match/state";
import { hoopDistance } from "../sim/match/step";
import { lobCall } from "../sim/match/tricks";
import { BLOCK_TICKS } from "../sim/match/tuning";
import { longShot, tooFar } from "../sim/shot";

export const Main = { None: 0, Shoot: 1, Steal: 2, Block: 3, Jump: 4, Layup: 5, Dunk: 6, Long: 7, Far: 8 } as const;
export type Main = (typeof Main)[keyof typeof Main];

/** What the button says for `team`'s person. Nothing on a side the computer plays. */
export function mainAction(s: MatchState, team: number): Main {
  const own = s.control[team] ?? -1;
  if (own < 0) return Main.None;
  if (s.phase !== MatchPhase.Live) {
    // Between plays it says what comes next: the side with the ball will shoot, if it is near enough to.
    const p = s.players[own];
    if (s.offence !== team) return Main.Steal;
    return p && s.phase !== MatchPhase.FreeThrow ? shotWord(Kind.Jumper, hoopDistance(p)) : Main.Shoot;
  }
  if (s.ballMode === BallMode.Held) {
    const holder = s.players[s.holder];
    if (!holder) return Main.Shoot;
    // What a press would give from here, at this speed, with whoever is in the way. Once one has
    // started it is that one until the ball has gone.
    if (s.holder === own) return shotWord(holder.act === Act.Shoot ? holder.kind : kindFor(s, own), hoopDistance(holder));
    if (holder.team === team) return Main.Shoot;
    return holder.act === Act.Shoot ? Main.Block : Main.Steal;
  }
  if (s.ballMode === BallMode.Pass) {
    if (s.players[s.passFrom]?.team !== team) return Main.Steal;
    return s.lob && s.passTo === own ? Main.Dunk : Main.Shoot;
  }
  if (s.ballMode === BallMode.Shot) {
    // A shot can only be met as it leaves the hand. After that the ball has to come down first.
    const theirs = s.players[s.shooter]?.team !== team;
    return theirs && s.ball.age <= BLOCK_TICKS ? Main.Block : Main.Jump;
  }
  if (s.ballMode === BallMode.Loose) return Main.Jump;
  return s.offence === team ? Main.Shoot : Main.Steal;
}

function shotWord(kind: number, distance: number): Main {
  if (finishes(kind)) return dunks(kind) ? Main.Dunk : Main.Layup;
  return tooFar(distance) ? Main.Far : longShot(distance) ? Main.Long : Main.Shoot;
}

/**
 * Steps the button goes on saying one way of shooting once another has become the answer: near the basket it can
 * change with every stride. Fewer than a press is still given what it said for, OFFER_TICKS, so it never lies.
 */
const STANDS = 12;
/** What it says to whoever has the ball in hand. */
export const SHOTS: readonly Main[] = [Main.Shoot, Main.Layup, Main.Dunk, Main.Long, Main.Far];
const isShot = (word: Main): boolean => SHOTS.includes(word);

/** What the button says, kept up long enough to be read. */
export class SteadyWord {
  private word: Main = Main.None;
  /** The step at which the word on show stopped being the answer, or -1 while it still is. */
  private wrong = -1;

  read(s: MatchState, team: number): Main {
    const now = mainAction(s, team);
    const free = s.players[s.control[team] ?? -1]?.act === Act.Free;
    if (now === this.word) this.wrong = -1;
    else if (free && isShot(now) && isShot(this.word) && this.wrong < 0) this.wrong = s.tick;
    else if (!free || !isShot(now) || !isShot(this.word) || s.tick - this.wrong >= STANDS) {
      this.word = now;
      this.wrong = -1;
    }
    return this.word;
  }
}

/** Whether a press would do anything now. The button is dimmed when it would not. */
export function mainReady(s: MatchState, team: number): boolean {
  const own = s.control[team] ?? -1;
  const p = s.players[own];
  if (!p) return false;
  const holding = s.ballMode === BallMode.Held && s.holder === own;
  // With the ball, a press starts the shot and the hold carries it.
  if (holding) return (s.phase === MatchPhase.Live || s.ftShooter === own) && (p.act === Act.Free || p.act === Act.Shoot);
  if (s.phase !== MatchPhase.Live) return false;
  // On the way up to a ball thrown to the ring: a tap throws it down.
  if (s.lob && s.passTo === own) return p.act === Act.Shoot;
  // A player in the air, reaching or staggering cannot start anything.
  if (p.act !== Act.Free && p.act !== Act.Up) return false;
  // With the ball on its own side, only the player holding it has anything to press for.
  if (s.ballMode === BallMode.Held) return s.players[s.holder]?.team !== team;
  if (s.ballMode === BallMode.Pass) return s.players[s.passFrom]?.team !== team;
  return s.ballMode === BallMode.Shot || s.ballMode === BallMode.Loose;
}

export const Second = { None: 0, Pass: 1, Switch: 2, Lob: 3 } as const;
export type Second = (typeof Second)[keyof typeof Second];

/** What the second button says for `team`'s person, whose stick is pushed (mx, mz). While it waits it says what it will be next. */
export function secondAction(s: MatchState, team: number, mx: number, mz: number): Second {
  const own = s.control[team] ?? -1;
  if (own < 0 || s.size < 2) return Second.None;
  if (s.phase !== MatchPhase.Live) return s.offence === team ? Second.Pass : Second.Switch;
  if (s.ballMode === BallMode.Held) {
    if (s.players[s.holder]?.team !== team) return Second.Switch;
    return s.holder === own && s.players[own]?.act === Act.Free && s.throwT <= 0 && lobCall(s, own, mx, mz) >= 0 ? Second.Lob : Second.Pass;
  }
  if (s.ballMode === BallMode.Pass) return s.players[s.passFrom]?.team === team ? Second.Pass : Second.Switch;
  return Second.Switch;
}

/** Whether a tap on it would do anything now. */
export function secondReady(s: MatchState, team: number): boolean {
  if (s.phase !== MatchPhase.Live) return false;
  return s.ballMode !== BallMode.Pass || s.players[s.passFrom]?.team !== team;
}
