// What each athlete in the proof does, on a loop: shoot from out on the floor, run laps or dribble laps.
// The shot's ball is thrown by the game's own ball physics from where the hand is at release.
import { Quaternion, Vector3 } from "three";
import type { Athlete } from "../render/athlete";
import { type Ball, createBall, launchAt, stepBall } from "../sim/ball";
import { BALL_RADIUS, DT } from "../sim/constants";
import { createEvents, EventType } from "../sim/events";
import type { BallSlot } from "./ballSet";
import { type Lap, type LapPose, lapPose, passArc, type Point, strideRate } from "./motion";

export interface Routine {
  readonly athlete: Athlete;
  readonly slot: BallSlot | null;
  update(dt: number): void;
}

export interface ShotHooks {
  /** The ball hit the ring. */
  rim(strength: number, x: number, z: number): void;
  score(): void;
  /** One 120 Hz step of ball physics ran. */
  step(): void;
}

/** After each shot's clip there is this long to watch the ball before the next one starts. */
const REST = 1.7;
/** The ball is back in the shooter's hand this long before the next shot starts. */
const CATCH_BEFORE_END = 0.25;
const PASS_SECONDS = 0.7;
/** The body eases from the end of one shot into the start of the next over this long. */
const FADE = 0.25;
/** Every third shot is aimed this far short, to show the ring and the miss. */
const SHORT_BY = 0.15;
/** A lap runner leans this share of what the bend asks: the capture ran in a straight line. */
const LEAN_SHARE = 0.8;
/** The shots taken from out here, one after the other. */
const SHOTS = ["jump_shot", "pull_up", "free_throw"];

const grip = new Vector3();
const axis = new Vector3();
const spin = new Quaternion();
const p: Point = { x: 0, y: 0, z: 0 };
const pose: LapPose = { x: 0, z: 0, heading: 0, lean: 0 };

export class ShotRoutine implements Routine {
  private readonly ball: Ball = createBall();
  private readonly events = createEvents();
  private readonly passFrom: Point = { x: 0, y: 0, z: 0 };
  private state: "held" | "flight" | "pass" | "away" = "held";
  private acc = 0;
  private shots = 0;
  private which: number;
  /** Seconds since the current shot's clip began. */
  private clock = 0;
  private release = 0;
  private length = 0;

  constructor(
    readonly athlete: Athlete,
    readonly slot: BallSlot,
    x: number,
    z: number,
    /** Which of the shots to begin with, so two shooters are not in step. */
    first: number,
    private readonly hooks: ShotHooks,
  ) {
    // Every shot leaves from its clip's own origin and goes down +Z. Stand there and face the hoop.
    athlete.root.position.set(x, 0, z);
    athlete.root.rotation.y = Math.atan2(-x, -z);
    this.which = first % SHOTS.length;
    this.begin(0);
    slot.shown = true;
  }

  private begin(fade: number): void {
    const name = SHOTS[this.which] ?? "jump_shot";
    const clip = this.athlete.clip(name);
    this.release = clip.ball?.release?.time ?? 0;
    this.length = clip.duration + REST;
    this.clock = 0;
    this.state = "held";
    this.athlete.play(name, 0, 1, fade);
  }

  /** Where the ball is while a hand has it. */
  private inHand(out: Vector3): void {
    const a = this.athlete;
    // While the body is easing between two clips, and once the clip's own ball has gone, the
    // clip's ball is no guide: the ball is in the shooting hand.
    if (this.clock >= FADE && this.clock <= this.release) a.ball(out);
    else a.grip("r", out);
  }

  update(dt: number): void {
    const a = this.athlete;
    const slot = this.slot;
    const b = this.ball;
    const before = this.clock;
    this.clock += dt;
    if (this.clock >= this.length) {
      this.which = (this.which + 1) % SHOTS.length;
      this.begin(FADE);
    }
    a.update(dt);
    const t = this.clock;
    const passAt = this.length - CATCH_BEFORE_END - PASS_SECONDS;

    if (this.state === "held" && before < this.release && t >= this.release) {
      a.ball(grip);
      const d = Math.hypot(grip.x, grip.z) || 1;
      const short = this.shots % 3 === 2 ? SHORT_BY : 0;
      launchAt(b, grip.x, grip.y, grip.z, (grip.x / d) * short, (grip.z / d) * short);
      this.shots++;
      this.state = "flight";
      this.acc = t - this.release - dt;
    }

    if (this.state === "flight") {
      this.acc += dt;
      while (this.acc >= DT) {
        this.acc -= DT;
        this.events.count = 0;
        stepBall(b, this.events);
        this.hooks.step();
        for (let i = 0; i < this.events.count; i++) {
          const e = this.events.items[i]!;
          if (e.type === EventType.Rim) this.hooks.rim(e.strength, e.x, e.z);
          else if (e.type === EventType.Score) this.hooks.score();
        }
      }
      const k = Math.max(0, this.acc / DT);
      slot.at.set(b.px + (b.x - b.px) * k, b.py + (b.y - b.py) * k, b.pz + (b.z - b.pz) * k);
      axis.set(b.wx, b.wy, b.wz);
      const speed = axis.length();
      if (speed > 1e-4) slot.turn.premultiply(spin.setFromAxisAngle(axis.multiplyScalar(1 / speed), speed * dt)).normalize();
      if (t >= passAt) {
        this.state = "pass";
        this.passFrom.x = slot.at.x;
        this.passFrom.y = slot.at.y;
        this.passFrom.z = slot.at.z;
      }
    }

    if (this.state === "pass") {
      const s = (t - passAt) / PASS_SECONDS;
      if (s >= 1) this.state = "held";
      else {
        // Aimed at where the hand is now, so it lands in the hand wherever that has moved to.
        passArc(this.passFrom, a.grip("r", grip), s, PASS_SECONDS, p);
        slot.at.set(p.x, p.y, p.z);
      }
    }

    if (this.state === "held") this.inHand(slot.at);
    slot.shown = true;
  }
}

/** Runs or dribbles round a circle at a set ground speed, whatever the athlete's height. */
export class LapRoutine implements Routine {
  private readonly speed: number;
  private readonly dribbling: boolean;
  private distance: number;

  constructor(
    readonly athlete: Athlete,
    readonly slot: BallSlot | null,
    private readonly lap: Lap,
    clip: string,
    startDistance: number,
    /** Ground speed as a share of the speed the clip was captured at. */
    pace: number,
  ) {
    const info = athlete.clip(clip);
    const captured = info.speed ?? 1;
    this.dribbling = info.ball !== undefined;
    this.speed = captured * pace;
    const rate = strideRate(this.speed, captured, athlete.root.scale.x);
    this.distance = startDistance;
    athlete.root.rotation.order = "YXZ";
    // Start each athlete at a different point in the stride.
    athlete.play(clip, (startDistance * 0.37) % info.duration, rate);
    if (slot) slot.shown = true;
  }

  update(dt: number): void {
    const a = this.athlete;
    this.distance += this.speed * dt;
    lapPose(this.lap, this.distance, this.speed, pose);
    a.root.position.set(pose.x, 0, pose.z);
    a.root.rotation.y = pose.heading;
    a.root.rotation.z = pose.lean * LEAN_SHARE;
    a.update(dt);

    const slot = this.slot;
    if (!slot) return;
    slot.shown = true;
    if (this.dribbling) {
      // The clip carries the ball: in the hand, off it, off the floor and back.
      a.ball(slot.at);
      if (slot.at.y < BALL_RADIUS) slot.at.y = BALL_RADIUS;
    } else a.grip("r", slot.at);
  }
}
