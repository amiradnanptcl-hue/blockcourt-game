// Everything a match is at one step. Numbers and flags only, in fixed shapes, so the whole
// thing can be hashed, saved and put back.
import { type Ball, createBall } from "../ball";
import { SIM_HZ } from "../constants";
import { Kind } from "../finish";
import { createRng, type RngState } from "../rng";
import { attackSign, HALF_LENGTH } from "./court";
import { dribbleAt, type Spot } from "./dribble";
import { breakAcross, breakAhead } from "./formation";
import { ALL_OPEN, type MatchRules } from "./rules";
import { DRIBBLE_TICKS, START_TICKS } from "./tuning";

export const MatchPhase = {
  /** Walking to marks after a stop. The ball is not yet live. */
  Reset: 0,
  Live: 1,
  /** A short hold after a basket, a ball out of play or a shot clock violation. */
  Dead: 2,
  /** Half time. */
  Break: 3,
  Over: 4,
  /** A free throw: the shooter at the line with the ball, and everyone else standing. */
  FreeThrow: 5,
} as const;
export type MatchPhase = (typeof MatchPhase)[keyof typeof MatchPhase];

/** Why play stopped. */
export const Stop = { Start: 0, Basket: 1, Out: 2, ShotClock: 3, Half: 4, Foul: 5 } as const;
export type Stop = (typeof Stop)[keyof typeof Stop];

export const BallMode = {
  /** In a player's hands: dribbled, or carried up into a shot. */
  Held: 0,
  /** Thrown at a basket and not yet settled as a make or a miss. */
  Shot: 1,
  /** Free for anyone to pick up. */
  Loose: 2,
  /** Out of play until the restart. */
  Dead: 3,
  /** Thrown from one team-mate towards another. */
  Pass: 4,
} as const;
export type BallMode = (typeof BallMode)[keyof typeof BallMode];

export const Act = {
  Free: 0,
  /** In the shooting motion, from the press until the feet are back down. */
  Shoot: 1,
  /** Hands up to contest, while the button is held without the ball. */
  Up: 2,
  /** Off the floor, to block or to rebound. */
  Jump: 3,
  /** Reaching for a steal. */
  Reach: 4,
  /** Off balance for a moment. */
  Stun: 5,
} as const;
export type Act = (typeof Act)[keyof typeof Act];

export interface Athlete {
  /** 0 or 1. Players 0 to size - 1 are team 0, the rest team 1. */
  team: number;
  /** Its place in the team, from the point player, 0. It guards the same role on the other team. */
  role: number;
  x: number;
  z: number;
  /** Position at the start of the last step, for drawing between steps. */
  px: number;
  pz: number;
  vx: number;
  vz: number;
  /** Unit vector the body faces along. */
  fx: number;
  fz: number;
  act: Act;
  /** Steps into the current act. */
  t: number;
  /** Which way the ball is being put up, for a player whose act is a shot. Settled at the press. */
  kind: Kind;
  /** The last step at which a press would have given a dunk, and the last at which it would have given any finish. */
  dunkAt: number;
  layAt: number;
  /** Steps of being off balance left. */
  stun: number;
  /** Which hand the ball is dribbled in: -1 is the left, 1 the right. */
  side: number;
  /** Steps left of a crossover, while the ball travels to `side`, and which `Style` it is made in. */
  cross: number;
  legs: number;
  crossCool: number;
  /** Steps left of the sidestep that goes with a crossover, or of a hop, and which way: along x, and along z. */
  burst: number;
  burstDir: number;
  burstZ: number;
  /** Which of the moves that open in time it is in the middle of, for how many steps, and to which side. See ./tricks.ts. */
  trick: number;
  trickT: number;
  trickDir: number;
  /** The way it was going as a spin began. */
  goX: number;
  goZ: number;
  /** The button came down in the middle of a move, and means what it says once that is over. */
  wants: boolean;
  /** Shot step at which the thumb tapped for a ball that was thrown up to the ring, or -1. */
  tapped: number;
  /** The action button, and how long it has been down. */
  held: boolean;
  heldFor: number;
  /** The button went down in live play, so letting it go will count. */
  armed: boolean;
  /** It went down at a dribbler, so letting it go at once is a reach for the ball. */
  poked: boolean;
  /** Where the walk to a restart ends. */
  markX: number;
  markZ: number;
}

/** What a computer player is in the middle of. */
export interface Brain {
  /** The step of its next decision. */
  until: number;
  /** Where it is heading. */
  tx: number;
  tz: number;
  /** How far out it is in its judgement of where to stand in defence, as a share of its usual worst. */
  outX: number;
  outZ: number;
  /** Whether it is holding the button. */
  hold: boolean;
  /** Shot step at which it will let its own shot go, or -1. */
  shootAt: number;
  /** Match step at which it will let go to jump, or -1. */
  jumpAt: number;
  /** Match step at which it will tap to steal, or -1. */
  tapAt: number;
  /** A flick to send on its next command, and which move it stands for. */
  swipe: number;
  move: number;
  /** The side-to-side line it likes to attack down this possession. */
  lane: number;
  /**
   * What it means to do with the ball it has: whether it has set out for the basket, whether it
   * would take an open three, the side it is going round its defender on (-1 or 1, 0 before it has
   * met one), and the step it got the ball, so that it makes up its mind once each time.
   */
  driving: boolean;
  bold: boolean;
  round: number;
  mindedAt: number;
  /** Whether it has made up its mind about the shot in front of it: 0 no, 1 jump, 2 stay down. */
  shotCall: number;
  /** Steps left of a run to the basket without the ball, and steps before it may make another. */
  cutT: number;
  cutCool: number;
  /** The team-mate it has decided to pass to, or -1. */
  passTo: number;
  /** The ball handler it has left its own player to stop, or -1. */
  helpOn: number;
  /** For a player a person steers: steps the stick has pointed away from where they should stand. See ./guide.ts. */
  astray: number;
}

export interface TeamStats {
  shots: number;
  makes: number;
  perfects: number;
  steals: number;
  blocks: number;
  rebounds: number;
  /** Passes that reached a team-mate. */
  passes: number;
  /** Fouls it gave away, over the whole match. */
  fouls: number;
  freeThrows: number;
  freeThrowsMade: number;
}

/** The latest thing worth telling the person about. */
export const Play = { None: 0, Release: 1, Make: 2, Miss: 3, Steal: 4, Block: 5, Rebound: 6, Out: 7, ShotClock: 8, Fake: 9, Foul: 10 } as const;
export type Play = (typeof Play)[keyof typeof Play];

export interface LastPlay {
  kind: Play;
  team: number;
  tick: number;
  /** For a release: its grade, its error in steps, and how hard it was contested, 0 to 1. */
  grade: number;
  error: number;
  contest: number;
  /** For a basket, what it was worth. For a foul, how many free throws it gave: none is the ball back. */
  points: number;
  /** The player who did it: who let the shot go, who scored, who gave the foul. -1 when it was nobody's doing. */
  by: number;
  /** For a foul, whether it was a jump into a shooter rather than a reach. */
  jumped: boolean;
}

export interface MatchState {
  seed: number;
  /** Players a side. */
  size: number;
  /** How wide the timing windows are in this match, for both sides, against the usual. */
  windows: number;
  /** By team: which of the moves that open in time it may do. See ./tricks.ts. */
  open: number[];
  /** By team: baskets in a row, whoever scored them. A miss ends it. */
  run: number[];
  /** By team: the step at which it last threw one up at the ring. The other side watches for the next. */
  lobbed: number[];
  tick: number;
  /** For anything that must vary between matches. Never used to decide a shot. */
  rng: RngState;
  phase: MatchPhase;
  /** Steps left of a timed phase. */
  phaseT: number;
  stop: Stop;
  /** 1 or 2, or 3 when a tie is being settled by the next basket. */
  half: number;
  /** Steps left in the half. */
  clock: number;
  shotClock: number;
  score: number[];
  /** The team that has the ball, or is about to be given it. */
  offence: number;
  /** -1 until the match is over. */
  winner: number;
  /** By team: whether the computer plays all of it. */
  computer: boolean[];
  /** By team: the player its person steers, or -1 on a team the computer plays. */
  control: number[];
  /** By team: whether its person had the button down at the last step. */
  buttons: boolean[];
  /** By team: whether its person is away at this step, with the computer standing in. */
  away: boolean[];
  players: Athlete[];
  ball: Ball;
  ballMode: BallMode;
  /** The player with the ball in hand, or -1. */
  holder: number;
  /** The step at which that player got it. */
  heldSince: number;
  /** The player who shot it and at which basket, by the sign of its z. */
  shooter: number;
  target: number;
  /** The player who touched it last. */
  lastTouch: number;
  /**
   * A pass in the air: who threw it, who it is for, how many steps it should take and where it
   * is going. Before a restart, `passTo` is who the dead ball will be tossed to.
   */
  passFrom: number;
  passTo: number;
  passLen: number;
  passX: number;
  passZ: number;
  /** The pass in the air was thrown up to the ring, for whoever it is for to throw down. */
  lob: boolean;
  /** The team-mate who last had a way up to the ring, and the step they had it. */
  lobOn: number;
  lobAt: number;
  /** The shot in the air has already touched the rim. */
  rimSeen: boolean;
  /** Steps into the current dribble bounce. It stands still while the ball changes hands. */
  bounce: number;
  /** How far the dribble leads the player: 0 beside the feet, 1 well out in front. */
  lead: number;
  /** Steps left for the ball to settle into the hands that just took it, and how many there were to begin with. */
  catchT: number;
  catchN: number;
  /** How far the ball was from where those hands want it, when it began to. */
  gapX: number;
  gapY: number;
  gapZ: number;
  /** Steps a ball that was on its way down still has to the floor, before it comes up into both hands. */
  fall: number;
  /** Steps of its throw a pass still has to go, once the ball is in both hands of whoever is making it, or 0. And who it is for. */
  throwT: number;
  throwTo: number;
  /** Steps before a loose ball can be gathered. */
  graceT: number;
  /** Where a dead ball comes back into play. */
  spotX: number;
  spotZ: number;
  /** By team: fouls given away this half. Past its free fouls, each one costs free throws. */
  fouls: number[];
  /** Free throws still to come, counting the one in hand, and how many were given. */
  ftLeft: number;
  ftOf: number;
  /** Who takes them, or -1. */
  ftShooter: number;
  /** Steps before a free throw goes up by itself, or before the ball comes back for the next. */
  ftT: number;
  /** Who fouled the shot now going up, or -1. The call waits to see whether it goes in. */
  foulBy: number;
  /** The shot step a ball still in the hand was let go at, or -1. A dunk keeps it until it is over the ring. */
  sentT: number;
  /** What that moment did to its aim: metres past the middle of the ring, and to the right of it. */
  aimAlong: number;
  aimAcross: number;
  brains: Brain[];
  stats: TeamStats[];
  last: LastPlay;
}

/** So long ago that nothing is left of it. */
const NEVER = -1000;
/** Further back than anybody remembers in a match. */
const NEVER_YET = -100_000;

function createAthlete(team: number, role: number): Athlete {
  return {
    team, role,
    x: 0, z: 0, px: 0, pz: 0, vx: 0, vz: 0, fx: 0, fz: -1,
    act: Act.Free, t: 0, kind: Kind.Jumper, dunkAt: NEVER, layAt: NEVER, stun: 0,
    side: 1, cross: 0, legs: 0, crossCool: 0, burst: 0, burstDir: 0, burstZ: 0,
    trick: 0, trickT: 0, trickDir: 0, goX: 0, goZ: 0, wants: false, tapped: -1,
    held: false, heldFor: 0, armed: false, poked: false,
    markX: 0, markZ: 0,
  };
}

function createBrain(): Brain {
  return {
    until: 0, tx: 0, tz: 0, outX: 0, outZ: 0, hold: false, shootAt: -1, jumpAt: -1, tapAt: -1, swipe: 0, move: 0, lane: 0, shotCall: 0,
    driving: false, bold: false, round: 0, mindedAt: -1,
    cutT: 0, cutCool: 0, passTo: -1, helpOn: -1, astray: 0,
  };
}

export function teamOf(s: MatchState, player: number): number {
  return player < s.size ? 0 : 1;
}

export function roleOf(s: MatchState, player: number): number {
  return player < s.size ? player : player - s.size;
}

/** The opponent in the same role: the one this player guards, and is guarded by. */
export function matchupOf(s: MatchState, player: number): number {
  return player < s.size ? player + s.size : player - s.size;
}

/** The player who brings the ball up for `team`. */
export function pointOf(s: MatchState, team: number): number {
  return team * s.size;
}

/** How far in from its own baseline a team starts with the ball after a basket. */
export const INBOUND_DEPTH = 3;
/** Where the defender waits for it, measured from the centre line on the attackers' side. */
export const PICKUP_DEPTH = 1;

/** How far goal-side of its own player a defender waits while the ball is brought up. */
export const BREAK_GOAL_SIDE = 2.5;

/**
 * Sets the marks for a restart under the offence's own basket. The point player has the ball
 * there. Its team-mates wait about halfway, and each defender waits goal-side of its player.
 */
export function markInbound(s: MatchState): void {
  const sign = attackSign(s.offence);
  for (let i = 0; i < s.players.length; i++) {
    const p = s.players[i];
    if (!p) continue;
    const attacking = p.team === s.offence;
    if (p.role === 0) {
      p.markX = 0;
      p.markZ = attacking ? -sign * (HALF_LENGTH - INBOUND_DEPTH) : -sign * PICKUP_DEPTH;
    } else if (attacking) {
      p.markX = breakAcross(s.size, p.role);
      p.markZ = sign * breakAhead(s.size, p.role);
    } else {
      p.markX = breakAcross(s.size, p.role) * 0.8;
      p.markZ = sign * (breakAhead(s.size, p.role) + BREAK_GOAL_SIDE);
    }
  }
}

/** Puts the ball straight into player `i`'s hand. For the start of a half, with nobody watching where it came from. */
export function handBall(s: MatchState, i: number): void {
  const p = s.players[i];
  if (!p) return;
  const spot: Spot = { across: 0, ahead: 0, y: 0 };
  s.holder = i;
  s.heldSince = s.tick;
  s.ballMode = BallMode.Held;
  s.passTo = -1;
  s.catchT = 0;
  s.fall = 0;
  s.throwT = 0;
  s.bounce = DRIBBLE_TICKS >> 1;
  s.lead = 0;
  dribbleAt(s.bounce, s.lead, spot);
  s.ball.live = true;
  s.ball.x = s.ball.px = p.x - p.fz * spot.across * p.side + p.fx * spot.ahead;
  s.ball.y = s.ball.py = spot.y;
  s.ball.z = s.ball.pz = p.z + p.fx * spot.across * p.side + p.fz * spot.ahead;
}

export function createMatch(seed: number, rules: MatchRules): MatchState {
  const size = rules.teamSize;
  if (rules.skills.length !== 2 || rules.mates.length !== 2) throw new Error("A match is between two teams");
  if (!Number.isInteger(size) || size < 1 || size > 5) throw new Error("A team is one to five players");
  const players: Athlete[] = [];
  const brains: Brain[] = [];
  for (let i = 0; i < 2 * size; i++) {
    players.push(createAthlete(i < size ? 0 : 1, i < size ? i : i - size));
    brains.push(createBrain());
  }
  const computer = rules.skills.map((skill) => skill !== null);
  const s: MatchState = {
    seed: seed >>> 0,
    size,
    windows: rules.windows ?? 1,
    open: [rules.open?.[0] ?? ALL_OPEN, rules.open?.[1] ?? ALL_OPEN],
    run: [0, 0],
    lobbed: [NEVER_YET, NEVER_YET],
    tick: 0,
    rng: createRng(seed),
    phase: MatchPhase.Reset,
    phaseT: START_TICKS,
    stop: 0,
    half: 1,
    clock: rules.halfSeconds * SIM_HZ,
    shotClock: rules.shotClockSeconds * SIM_HZ,
    score: [0, 0],
    offence: 0,
    winner: -1,
    computer,
    // The person on the team with the ball steers whoever has it. The other steers its defender.
    control: [computer[0] ? -1 : 0, computer[1] ? -1 : size],
    buttons: [false, false],
    away: [false, false],
    players,
    ball: createBall(),
    ballMode: BallMode.Dead,
    holder: -1,
    heldSince: 0,
    shooter: -1,
    target: -1,
    lastTouch: 0,
    passFrom: -1,
    passTo: -1,
    passLen: 0,
    passX: 0,
    passZ: 0,
    lob: false,
    lobOn: -1,
    lobAt: NEVER,
    rimSeen: false,
    bounce: 0,
    lead: 0,
    catchT: 0,
    catchN: 0,
    gapX: 0,
    gapY: 0,
    gapZ: 0,
    fall: 0,
    throwT: 0,
    throwTo: -1,
    graceT: 0,
    spotX: 0,
    spotZ: 0,
    fouls: [0, 0],
    ftLeft: 0,
    ftOf: 0,
    ftShooter: -1,
    ftT: 0,
    foulBy: -1,
    sentT: -1,
    aimAlong: 0,
    aimAcross: 0,
    brains,
    stats: [0, 1].map(() => ({
      shots: 0, makes: 0, perfects: 0, steals: 0, blocks: 0, rebounds: 0, passes: 0, fouls: 0, freeThrows: 0, freeThrowsMade: 0,
    })),
    last: { kind: 0, team: 0, tick: 0, grade: 0, error: 0, contest: 0, points: 0, by: -1, jumped: false },
  };
  markInbound(s);
  for (const p of s.players) {
    // Each starts on its mark, facing the basket it attacks.
    p.x = p.px = p.markX;
    p.z = p.pz = p.markZ;
    p.fz = attackSign(p.team);
  }
  handBall(s, 0);
  return s;
}
