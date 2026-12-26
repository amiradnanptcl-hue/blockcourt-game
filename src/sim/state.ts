import { type Ball, createBall } from "./ball";
import { SIM_HZ } from "./constants";
import { createRng, type RngState } from "./rng";
import type { LevelRules } from "./rules";
import { Grade } from "./shot";

export const Phase = {
  /** Waiting for the first press. The clock is stopped. */
  Warmup: 0,
  Live: 1,
  Over: 2,
} as const;
export type Phase = (typeof Phase)[keyof typeof Phase];

export const Mode = {
  /** Getting the next ball, perhaps moving to the next spot. */
  Wait: 0,
  Ready: 1,
  Shoot: 2,
  /** The ball is in the air. */
  Follow: 3,
} as const;
export type Mode = (typeof Mode)[keyof typeof Mode];

export interface Player {
  mode: Mode;
  spot: number;
  x: number;
  z: number;
  /** Position at the start of the last step, for drawing between steps. */
  px: number;
  pz: number;
  fromX: number;
  fromZ: number;
  /** Ticks of waiting left, and how long the wait is in all. */
  wait: number;
  waitTotal: number;
  /** Ticks since the shot button went down. Runs on after the release, for the landing. */
  t: number;
  held: boolean;
}

export interface LastShot {
  grade: Grade;
  /** Release error in ticks: negative is early. */
  error: number;
  points: number;
  settled: boolean;
  made: boolean;
}

export const BALLS = 3;

export interface GameState {
  seed: number;
  tick: number;
  /** For anything that must vary between runs. Never used to decide a shot. */
  rng: RngState;
  phase: Phase;
  timeLeft: number;
  score: number;
  shots: number;
  makes: number;
  perfects: number;
  streak: number;
  bestStreak: number;
  player: Player;
  last: LastShot;
  /** The latest ball thrown, then older ones still bouncing. */
  balls: Ball[];
  current: number;
}

export function createState(seed: number, rules: LevelRules): GameState {
  const spot = rules.spots[0];
  if (!spot) throw new Error("A level needs at least one spot");
  return {
    seed: seed >>> 0,
    tick: 0,
    rng: createRng(seed),
    phase: Phase.Warmup,
    timeLeft: rules.seconds * SIM_HZ,
    score: 0,
    shots: 0,
    makes: 0,
    perfects: 0,
    streak: 0,
    bestStreak: 0,
    player: {
      mode: Mode.Ready,
      spot: 0,
      x: spot.x,
      z: spot.z,
      px: spot.x,
      pz: spot.z,
      fromX: spot.x,
      fromZ: spot.z,
      wait: 0,
      waitTotal: 1,
      t: 0,
      held: false,
    },
    last: { grade: Grade.None, error: 0, points: 0, settled: false, made: false },
    balls: Array.from({ length: BALLS }, createBall),
    current: 0,
  };
}
