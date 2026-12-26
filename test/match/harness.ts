// A court the tests can drive by hand: set each side's command, step, and look.
// Commands go by team, as a person's do. Players are placed and read by their own number.
import { createEvents } from "../../src/sim/events";
import { commandHeld, commandMx, commandMz, NEUTRAL, packCommand, PASS } from "../../src/sim/match/command";
import { attackSign, HOOP_Z } from "../../src/sim/match/court";
import type { MatchRules } from "../../src/sim/match/rules";
import { Act, type Athlete, BallMode, createMatch, handBall, matchupOf, MatchPhase, type MatchState } from "../../src/sim/match/state";
import { stepMatch } from "../../src/sim/match/step";
import { HANDS_ON } from "./rules";

export class Court {
  readonly s: MatchState;
  readonly ev = createEvents();
  readonly cmd: number[] = [NEUTRAL, NEUTRAL];
  /** Every event type since the last clear. */
  readonly seen: number[] = [];

  constructor(
    readonly rules: MatchRules = HANDS_ON,
    seed = 1,
  ) {
    this.s = createMatch(seed, rules);
  }

  /** A match that has finished its opening walk, so the ball is in play. */
  static live(rules: MatchRules = HANDS_ON, seed = 1): Court {
    const c = new Court(rules, seed);
    c.until(() => c.s.phase === MatchPhase.Live, 600);
    c.seen.length = 0;
    return c;
  }

  player(slot: number): Athlete {
    const p = this.s.players[slot];
    if (!p) throw new Error(`No player ${slot}`);
    return p;
  }

  step(n = 1): void {
    for (let i = 0; i < n; i++) {
      this.ev.count = 0;
      stepMatch(this.s, this.rules, this.cmd, this.ev);
      for (let k = 0; k < this.ev.count; k++) this.seen.push(this.ev.items[k]?.type ?? 0);
    }
  }

  /** Steps until `done` is true and says how many steps that took. */
  until(done: () => boolean, limit = 2400): number {
    let n = 0;
    while (!done()) {
      if (n++ >= limit) throw new Error("It never happened");
      this.step();
    }
    return n;
  }

  saw(type: number): boolean {
    return this.seen.includes(type);
  }

  stick(slot: number, mx: number, mz: number): void {
    this.cmd[slot] = packCommand(mx, mz, commandHeld(this.cmd[slot] ?? NEUTRAL), 0, 0);
  }

  private button(slot: number, held: boolean): void {
    const c = this.cmd[slot] ?? NEUTRAL;
    this.cmd[slot] = packCommand(commandMx(c), commandMz(c), held, 0, 0);
  }

  press(slot: number): void {
    this.button(slot, true);
  }

  release(slot: number): void {
    this.button(slot, false);
  }

  /** A quick tap: down for a few steps, then up. */
  tap(slot: number): void {
    this.press(slot);
    this.step(4);
    this.release(slot);
    this.step();
  }

  /** The second button, which lasts one step: a pass with the ball, a change of player without. */
  pass(team: number): void {
    const c = this.cmd[team] ?? NEUTRAL;
    this.cmd[team] = packCommand(commandMx(c), commandMz(c), commandHeld(c), PASS, 0);
    this.step();
    this.cmd[team] = c;
  }

  /** The same with the ball in hand, and on until it has left the hands. */
  throw(team: number): void {
    this.pass(team);
    for (let i = 0; i < 60 && this.s.throwT > 0; i++) this.step();
  }

  /** A crossover swipe, which lasts one step. */
  swipe(slot: number, dir: number): void {
    const c = this.cmd[slot] ?? NEUTRAL;
    this.cmd[slot] = packCommand(commandMx(c), commandMz(c), commandHeld(c), dir, 0);
    this.step();
    this.cmd[slot] = c;
  }

  /** One of the moves a flick up or down the screen stands for. */
  move(slot: number, move: number, dir = 1): void {
    const c = this.cmd[slot] ?? NEUTRAL;
    this.cmd[slot] = packCommand(commandMx(c), commandMz(c), commandHeld(c), dir, move);
    this.step();
    this.cmd[slot] = c;
  }

  /** Stands a player still at a spot. */
  place(slot: number, x: number, z: number): void {
    const p = this.player(slot);
    p.x = p.px = x;
    p.z = p.pz = z;
    p.vx = p.vz = 0;
    // Whoever has the ball takes it along.
    if (this.s.holder === slot && this.s.ballMode === BallMode.Held) handBall(this.s, slot);
  }

  /** Stands a player `out` metres in front of the basket it attacks and `across` to the side. */
  placeFromHoop(slot: number, out: number, across = 0): void {
    const sign = attackSign(this.player(slot).team);
    this.place(slot, across, sign * (HOOP_Z - out));
  }

  /** Puts the ball in a player's hands, standing and facing its basket. */
  give(slot: number): void {
    const s = this.s;
    const team = this.player(slot).team;
    s.offence = team;
    s.shooter = -1;
    // Each person steers the player with the ball, or the one who guards it.
    if (!s.computer[team]) s.control[team] = slot;
    if (!s.computer[1 - team]) s.control[1 - team] = matchupOf(s, slot);
    for (const p of s.players) {
      p.act = Act.Free;
      p.t = 0;
      p.stun = 0;
      p.armed = false;
    }
    const p = this.player(slot);
    p.fx = 0;
    p.fz = attackSign(team);
    handBall(s, slot);
  }

  /** Holds the button for `ticks` steps and lets go: a release at shot step `ticks`. */
  shoot(slot: number, ticks: number): void {
    this.press(slot);
    this.step(ticks);
    this.release(slot);
    this.step();
  }
}
