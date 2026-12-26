// The players of a match as motion-captured athletes. The simulation stays in charge: it says
// where each player is, which way it faces, what it is doing and where the ball is. This file
// only decides how a body gets there.
//
// A body is mixed twice over, once for the hips and legs and once for all above the waist. Legs
// come from how fast and which way the player is going: a walk, a jog and a run kept in step with
// each other (gait.ts), a slide to either side, or a backpedal. Above the waist it is the same
// clips, or a captured dribble kept to the simulation's bounce. Over the top of both goes whatever
// is being done just now: a shot, a lay-up, a dunk, a leap, a change of hands, a pass, a catch, or
// a cheer. moves.ts says which moment of each clip goes with each step of the simulation. Then the
// hands are brought the last few centimetres onto the simulation's ball, because the ball that is
// drawn is the one that is played. Hands up, a reach and a stagger have no clip: there the arms are
// placed by hand over a captured stance.
import { Group, Matrix4, type Object3D, Quaternion, type SkinnedMesh, Vector3, type Vector4 } from "three";
import { BACKBOARD_FACE_Z, RIM_HEIGHT, RIM_INNER_RADIUS, RIM_TUBE_RADIUS, SIM_HZ } from "../sim/constants";
import { DUNK_DROP, DUNK_GRAB, dunks, finishes, Kind, rise, timing } from "../sim/finish";
import { clamp, lerp, smoothstep } from "../sim/math";
import { attackSign, HOOP_Z } from "../sim/match/court";
import { CATCH_TICK, crossFloor, crossTicks, PUSH_TICK, Style } from "../sim/match/dribble";
import { Act, type Athlete as Player, BallMode, MatchPhase, type MatchState, Play } from "../sim/match/state";
import { leap, topSpeed, toThrow } from "../sim/match/step";
import { rounded, sideStep, Trick, whirled } from "../sim/match/tricks";
import { ACCEL, CATCH_REACH, DRIBBLE_TICKS, REACH_MISS_STUN } from "../sim/match/tuning";
import { type Athlete, type AthleteModel, type ClipInfo, type Hand, type Layer, MIRROR } from "./athlete";
import { Contacts } from "./contact";
import { Face, feeling } from "./feelings";
import { Fingers, Grip } from "./fingers";
import { Footing } from "./footing";
import { Gait } from "./gait";
import { mirrorBall, mirrorOf, mirrorWear } from "./mirrorCast";
import { crossTime, dribbleTime, finishTime, jumpTime, shotTime, spinTime } from "./moves";
import type { Lineups, Person } from "./people";
import { Pivot, wrap } from "./pivot";
import { EYES, manner, Reactions, scorerOf } from "./reactions";
import { palmTo, reach, setWorldTurn, turnWorld, worldTurn } from "./rig";
import { raise, Settled, settle, settleAll, settleRest } from "./settle";
import { type Look, Loose, type Shirt, SWAYS } from "./shirt";
import { TOSSED } from "./spin";
import { Sway } from "./sway";
import { CUP_HOLD } from "./trophy";
import { Weight } from "./weight";

// The clips a body is mixed from, in the order its layers are kept: the stances, the ways of getting
// about, the dribble in either hand, and two places for whatever is being done just now, so that one
// thing can fade out as the next fades in.
const STAND = 0;
const GUARD = 1;
const WALK = 2;
const JOG = 3;
const RUN = 4;
const SLIDE_R = 5;
const SLIDE_L = 6;
const BACK = 7;
const HOLD_R = 8;
const HOLD_L = 9;
const DRIVE_R = 10;
const DRIVE_L = 11;
const ONCE = 12;
const SLOTS = 14;

/** What a player is doing over and above standing or getting about. */
const Do = { Nothing: 0, Shot: 1, Finish: 2, Fall: 3, Leap: 4, Cross: 5, Pass: 6, Catch: 7, React: 8, Spin: 9 } as const;
type Do = (typeof Do)[keyof typeof Do];
/** How fast the body goes into each, and out of the last one, as a share of what is left a second. */
const INTO: readonly number[] = [11, 22, 23, 16, 24, 36, 32, 18, 5, 30];
/** It gets up to that over so many seconds, so that nobody's shoulders jump as they start on something. */
const EASE_IN = 0.075;
/** A shot is begun on the way to it, with the chest side on to where it is going to be: there is time for a slower start. */
const EASE_SHOT = 0.13;
/** How long the shoulders go on swinging after the last bounce, in seconds. */
const SWING_ON = 0.3;
/** The ways of getting about: forwards, sliding to the right or the left, and backing off. */
const Way = { Ahead: 0, Right: 1, Left: 2, Back: 3 } as const;
type Way = (typeof Way)[keyof typeof Way];
const WAYS: readonly number[] = [RUN, SLIDE_R, SLIDE_L, BACK];

/** A defender this near the ball, in metres, is set as low as it goes. Past the second distance it is about half as low, as all defenders were before. */
const ON_BALL = 2.5;
const OFF_BALL = 7;
const OFF_BALL_STANCE = 0.55;

/** Sizes by place in the team, point player first: 1.91 m up to 2.04 m. */
const HEIGHTS: readonly number[] = [0.955, 0.97, 0.985, 1.0, 1.02];
/** Nearer the camera than this, in metres, the close mesh is drawn, and only that has a face that moves. For no more than so many, the nearest: with all ten the picture is over its 200,000 triangles. */
const NEAR = 7.5;
const MOST_NEAR = 6;
/** Slower than this, in m/s, a player is standing. */
const STILL = 0.35;
/** A team-mate off the ball runs straight once it is going this fast. A defender slides for longer. */
const CUT_SPEED = 2.0;
const CHASE_SPEED = 4.2;
/** Once at a run they keep to it until they are this much slower. For a defender that is still above the fastest slide. */
const RUN_ON = 0.4;
/** How much better another way of moving has to be, in radians, before the body changes to it. */
const STICK = 0.35;
/**
 * A way of moving is kept for so many seconds, a step or so, and is not left until another has been better for so long.
 * That is unless it has come to be this far out, in radians, for somebody going at this speed or more, or is this much too slow, in m/s.
 */
const KEPT = 0.4;
const MEANT = 0.16;
const WRONG = 1.7;
const WRONG_FROM = 1.4;
const TOO_SLOW = 1.1;
/** Somebody setting off is judged by how fast they will be going this many seconds from now. */
const SOON = 0.12;
/** And the way of moving they go over to, by which way they will be going this many seconds from now. That can come round by so many radians a second at the most. */
const VEER = 0.05;
const VEER_MOST = 12;
const VEER_EASE = 24;
/** Stands for no direction at all, after a stop. */
const NOWHERE = 99;
/** What is between the hips and a turn that the simulation makes goes at this share a second, once the turn has begun. */
const CAUGHT = 13;
/** A step-back is a hop this high, in metres, and down again after so many steps. */
const HOP = 0.12;
const HOP_TICKS = 25;
/** How far over a body goes, in radians: back from the ring for a fadeaway, and to the side of a euro step. */
const FADE_BACK = 0.21;
/** A fadeaway turns about the shoulders, this high up: the legs swing out in front, and the shoulders stay under the ball. */
const FADE_ABOUT = 1.5;
const EURO_OVER = 0.24;
/** How fast a body turns, in radians a second, and how fast it gets up to that. The next two are for whoever has the ball, or is in the air, and the last for a pass to somebody behind. */
const SPIN = 10.5;
const SPIN_PUSH = 130;
const SPIN_BALL = 13.5;
const SPIN_BALL_PUSH = 230;
const SPIN_THROW = 15.5;
const SPIN_THROW_PUSH = 420;
/** Off the floor there is nothing to turn against. */
const SPIN_AIR = 1.6;
/** Turning on the spot the feet take small steps: from this fast a turn to that, in radians a second, and at most this much of a stride. */
const STEP_FROM = 0.8;
const STEP_FULL = 3;
const STEP_MOST = 0.55;
const STEPS = 1.7;
/** The furthest the eyes go from the way the hips point, and from the way the chest does, in radians, and how far down and up. */
const LOOK = 1.3;
const NECK = 1.25;
/** A body that turns fast leaves the eyes behind, at most so far, and then takes them round with it. With `LOOK` it is less than half a turn, so they never come round behind the back. */
const LEFT_BEHIND = 1.8;
/** What is further round than this is behind them. On the run they look where they are going, and back over a shoulder for a third of the time. */
const BEHIND = 1.9;
const RIGHT_BEHIND = 2.5;
const AHEAD = 0.15;
const EYES_DOWN = -0.7;
const EYES_UP = 0.72;
/** Whoever has the ball looks up the court: at most this far round to the basket, and a little below level. */
const COURT_ROUND = 0.8;
const COURT = -0.07;
/** A dribbled ball is watched by watching whoever dribbles it, this high up. When play has stopped nobody stares at the floor either. */
const WATCHED = 1.2;
const STARED = 1.35;
/** And a face, for those who look at one another. */
const FACE = 1.75;
/** How fast a head turns to something else, in radians a second, and how fast it gets up to that: to look, and to throw a pass. How fast it comes up or down, as a share of what is left a second. */
const GLANCE = 10;
const GLANCE_PUSH = 190;
const SNAP = 20;
const SNAP_PUSH = 700;
const NOD = 9;
/** How much of what the head has to turn is done by the neck: round, and up or down. */
const NECK_ROUND = 0.5;
const NECK_TIP = 0.78;
/** How far each half of a dribbler's back is straightened, standing, and at a run or as the ball changes hands, in radians. The captured ones are bent over the ball. */
const STRAIGHT = 0.05;
const STRAIGHT_RUN = 0.13;
/** How far a defender's chest is brought up from the captured stance, which bends to nearly fifty degrees at the hips. */
const CHEST_UP = 0.22;
/** A shot started faster than this, in m/s, is pulled up into. */
const PULL_UP = 1.8;
/** What a pass does in its clip until the ball goes is played this much faster than it was captured, and it is over so many seconds after. */
const PASS_FASTER = 1.5;
const PASS_FOR = 0.42;
/** For so many seconds after it has gone they still look at whoever it is for. */
const FOLLOW = 0.1;
/** How far the chest turns from the hips to throw, in radians. For somebody further round than that the hips turn too. */
const PASS_TURN = 0.9;
/** How much of the turn from the hips to what is looked at each half of the back does: for anyone who watches the ball, and for a pass, where it is the chest that has to come round. */
const BACK_ROUND = 0.16;
const BACK_THROW = 0.45;
/** The hands start out for a ball this long before it arrives, in seconds, and keep it in both this long. */
const CATCH_LEAD = 0.34;
const CATCH_KEEP = 0.12;
/** In a clip of the whole body with both feet further off the floor than this, in metres, somebody is jumping. In a run they may only be between two strides, unless it is more than the second. */
const OFF_FLOOR = 0.05;
const LEAPING = 0.14;
/** For feet that are not under the body the hips go down by so much at most, in metres, and no leg is straighter than this share of its length. */
const DROP = 0.08;
const STRAIGHTEST = 0.985;
/** How much lower somebody stands with the ball, in metres, while a defender is this near, in metres. From the second distance on nobody is guarding them, as when the takes were captured. */
const BALL_LOW = 0.055;
const GUARDED = 1.8;
const ALONE = 4.5;
/** How far the body leans into a change of speed: radians for each m/s it is short of, at most so many. */
const LEAN = 0.045;
const LEAN_MOST = 0.17;
/** In a leap, a hand goes to a ball this far past the end of the arm or nearer, in metres, and starts out for it this much sooner. */
const STRETCH = 0.16;
const STRETCH_FROM = 0.4;
/** How far the trunk goes over after a ball the arm alone is too short for, in radians. */
const STRAIN = 0.46;
/** A hand that has knocked the ball away stays with it this long, and swings on down until so many seconds after. */
const SWAT = 0.035;
const SWING = 0.26;
/** From the floor to the ball as a lay-up and as a dunk leave the hand of an athlete of full size. */
const LAY_HEIGHT = 2.78;
const DUNK_HEIGHT = 3.21;
/** Where the eyes go when they are on no one: up at the stands, down at the floor, and at somebody of the same height, in radians. */
const AT_STANDS = 0.17;
const AT_FLOOR = -0.44;
const AT_FACES = 0.02;
/** From the middle of the ring to the middle of what it is made of, and how far above that a finger lies that is hooked over it. */
const RING = RIM_INNER_RADIUS + RIM_TUBE_RADIUS;
const HOOKED = 0.018;

const UP = new Vector3(0, 1, 0);
// Scratch values, reused every frame.
const axis = new Vector3();
/** A cup in both hands, by its foot: how high the middle of that is over his own feet and how far ahead of him, at his chest and over his head, and how much further out it goes on the way, round his face. */
const CUP_AT = { chest: 1, ahead: 0.4, high: 2.26, over: 0.14, round: 0.215 };

const target = new Vector3();
const pole = new Vector3();
const carried = new Vector3();
const legs = new Float32Array(SLOTS);
const trunk = new Float32Array(SLOTS);
const ankle = new Vector3();
const ankles: Record<Hand, Vector3> = { l: new Vector3(), r: new Vector3() };
const SIDES: readonly Hand[] = ["l", "r"];
const grip = new Vector3();
const facing = new Vector3();
const tilt = new Quaternion();
const handTurn = new Quaternion();

interface Arm {
  /** Where the wrist is wanted, in the body's own terms: x to its right, y up from its feet, z ahead. */
  at: Vector3;
  /** How far the arm has left the clip for that place, and how far the palm has turned to the ball. */
  w: number;
  palm: number;
  /** How far the hand has gone from where the clip has it onto the ball, and which way that is. */
  hold: number;
  off: Vector3;
  /** It is the one that goes for a ball in the air. */
  swat: boolean;
}

/** A loop that covers ground: metres a second, radians to the left of straight ahead, and seconds. */
interface Pace {
  speed: number;
  yaw: number;
  length: number;
}

function paceOf(clip: ClipInfo): Pace {
  if (clip.kind !== "loop" || !clip.velocity) throw new Error("The athlete's clips have changed: this one needs its speed");
  return { speed: Math.hypot(clip.velocity[0], clip.velocity[1]), yaw: Math.atan2(clip.velocity[0], clip.velocity[1]), length: clip.duration };
}

interface Body {
  athlete: Athlete;
  shirt: Shirt;
  /** The vest, the shorts and the hair, each on a spring, and where that puts them in the athlete's own space for the shader to read. */
  loose: readonly Sway[];
  sway: readonly Vector3[];
  /** What is on the face. The shader reads that too. */
  face: Face;
  scale: number;
  layers: Layer[];
  /** Which way the hips point, in radians from +z. Not always the way the simulation says it faces. */
  hips: Pivot;
  /** Where the eyes are: which way, in radians from +z, and how far up. How much of that the head does, and not what the clip has it do. */
  gaze: Pivot;
  tip: number;
  eyes: number;
  /** How much of the turn to that each half of the back does, how far it is straightened, and how far it goes over after a ball. */
  round: number;
  straight: number;
  strain: number;
  /** What is still between the hips and a turn of the simulation's own, in radians, or `NOWHERE` when it makes none. */
  slack: number;
  /** Which way it throws a pass, in radians from +z. */
  aim: number;
  way: Way;
  /** For how many seconds it has gone that way, for how many another way would have been better, and how fast it was going a picture ago. */
  kept: number;
  meant: number;
  want: Way;
  ux: number;
  uz: number;
  /** Which way it goes against the way it faces, in radians, and how fast that is coming round. */
  off: number;
  veer: number;
  /** How far through a stride of the walk, jog and run, from 0 to 1. */
  step: number;
  /** Seconds into the slide, the backpedal and the stances. */
  slide: number;
  back: number;
  idle: number;
  /** What it is doing just now, in which of the two places, for how long, and whether the legs are in it too. */
  doing: Do;
  slot: 0 | 1;
  since: number;
  whole: boolean;
  /** For how long it has been doing that, or nothing. */
  changed: number;
  /** Seconds since it last had the ball bouncing. */
  done: number;
  /** The clip of a jump shot is chosen as it starts. */
  pulled: boolean;
  sincePass: number;
  /** Its velocity a moment ago. The body leans into the difference, and its knees take it up. */
  vx: number;
  vz: number;
  weight: Weight;
  footing: Footing;
  arms: Record<Hand, Arm>;
  fingers: Fingers;
  top: Vector3;
  /** How far from the camera, squared. */
  away: number;
  fresh: boolean;
}

/** How much of the way to go this frame, for something that closes on its goal at `rate` a second. */
function ease(fresh: boolean, rate: number, dt: number): number {
  return fresh ? 1 : 1 - Math.exp(-rate * dt);
}

/** How far off the nearest of the other team is, in metres. */
function nearest(s: MatchState, p: Player): number {
  let least = 99;
  for (const o of s.players) if (o.team !== p.team) least = Math.min(least, Math.hypot(o.x - p.x, o.z - p.z));
  return least;
}

const layer = (clip: string, weight = 0, yaw = 0): Layer => ({ clip, time: 0, weight, trunk: weight, yaw, pin: false });
const arm = (): Arm => ({ at: new Vector3(), w: 0, palm: 0, hold: 0, off: new Vector3(), swat: false });

export class Cast {
  readonly group = new Settled();
  /** The players as a polished floor shows them. Only a venue that has one adds this to its scene. */
  readonly mirror = new Group();
  /** The shade under everyone's shoes: the left and then the right of each player in turn. The last of it is the ball's. */
  readonly contacts: Contacts;
  private readonly mirrored: SkinnedMesh[] = [];
  private readonly ballBelow = mirrorBall();
  private readonly bodies: Body[] = [];
  private readonly grips: Record<Hand, Vector3>;
  /** From the wrist to the middle of a ball in the hand, for an athlete of full size. */
  private readonly gripLength: number;
  /** From the shoulder to the middle of a ball in the hand of a straight arm, for an athlete of full size. */
  private readonly armLength: number;
  /** How high the toe bones sit when the foot is flat on the floor. */
  private readonly floor: number;
  /** Straight ahead, in the head bone's own terms and in the chest bone's. */
  private readonly face = new Vector3(0, 0, 1);
  private readonly front = new Vector3(0, 0, 1);
  /** Going forwards: how much of the walk, the jog and the run at a speed, and how fast to play them. */
  private readonly gait: Gait;
  /** The slide and the backpedal: how fast each was captured, and which way it goes, as a turn from straight ahead. */
  private readonly slide: Pace;
  private readonly back: Pace;
  private lastMode = -1;
  /**
   * Where each ring is, the one at -z and then the one at +z: how far its front is bent down, in radians, how far it has
   * gone down where it is fixed, and how far out over the court, in metres. Whoever draws the baskets says.
   */
  readonly iron: readonly [Vector3, Vector3] = [new Vector3(), new Vector3()];
  /** Seconds since the match ended. */
  private over = 0;
  private readonly reactions = new Reactions();
  // The body being posed: where its feet are, its size, and the ball in its own terms.
  private px = 0;
  private py = 0;
  private pz = 0;
  private k = 1;
  private br = 0;
  private bu = 0;
  private bf = 0;
  // The arm being placed: where its wrist should go, in the body's own terms.
  private gr = 0;
  private gu = 0;
  private gf = 0;

  /** Players a side. */
  private readonly size: number;

  /** `sides` says who plays, and in what. */
  constructor(
    private readonly model: AthleteModel,
    sides: Lineups,
  ) {
    const size = (this.size = sides[0].men.length);
    const names = ["walk", "jog", "run"] as const;
    const [walk, jog, run] = names.map((name) => model.clip(name)) as [ClipInfo, ClipInfo, ClipInfo];
    this.gait = new Gait(walk, jog, run);
    this.slide = paceOf(model.clip("slide"));
    this.back = paceOf(model.clip("backpedal"));
    /** Turned so that it carries the body straight ahead. */
    const straight = (name: string): number => -paceOf(model.clip(name)).yaw;
    const g = model.info.grips;
    this.grips = { l: new Vector3(g.l[0], g.l[1], g.l[2]), r: new Vector3(g.r[0], g.r[1], g.r[2]) };
    this.gripLength = this.grips.r.length();
    this.contacts = new Contacts(size * 4 + 1);
    this.group.add(this.contacts.mesh);
    this.ballBelow.mesh.renderOrder = -2;
    this.mirror.add(this.ballBelow.mesh);

    let floor = 0.03;
    let arms = 0.6;
    for (let i = 0; i < size * 2; i++) {
      const look = this.looks(sides, i);
      const athlete = model.spawn(look.who);
      const sway = Array.from({ length: SWAYS }, () => new Vector3());
      const face = new Face(i);
      const shirt = model.shirt(look, sway, face.shows);
      athlete.wear(shirt);
      athlete.root.updateMatrixWorld(true);
      const fingers = new Fingers(athlete.root, g);
      if (i === 0) {
        floor = Math.min(athlete.toes.l.matrixWorld.elements[13] ?? floor, athlete.toes.r.matrixWorld.elements[13] ?? floor);
        this.face.applyQuaternion(worldTurn(athlete.head, handTurn).invert());
        if (athlete.spine[2]) this.front.applyQuaternion(worldTurn(athlete.spine[2], handTurn).invert());
        const { upper, lower, end } = athlete.arms.r;
        axis.setFromMatrixPosition(lower.matrixWorld);
        arms = target.setFromMatrixPosition(upper.matrixWorld).distanceTo(axis) + grip.setFromMatrixPosition(end.matrixWorld).distanceTo(axis);
      }
      const scale = HEIGHTS[(i % size) % HEIGHTS.length] ?? 1;
      athlete.root.scale.setScalar(scale);
      athlete.detail(false);
      this.group.add(athlete.root);
      const below = mirrorOf(athlete.coarse, shirt);
      below.renderOrder = -2;
      this.mirrored.push(below);
      this.mirror.add(below);
      this.bodies.push({
        athlete,
        shirt,
        // In the order of `Loose`. The hem of a pair of shorts is heavy and slow, a vest is held at the waist, and the ends of braids are short and light.
        loose: [new Sway(4.2, 0.35, 0.03), new Sway(3.2, 0.3, 0.07), new Sway(3.2, 0.3, 0.07), new Sway(3.8, 0.25, 0.02)],
        sway,
        face,
        scale,
        layers: [
          layer("stand", 1),
          // The captured stance leans a little to one side. Half of them lean to the other.
          layer(i % 2 ? `guard${MIRROR}` : "guard"),
          layer("walk", 0, straight("walk")),
          layer("jog", 0, straight("jog")),
          layer("run", 0, straight("run")),
          layer("slide"),
          layer(`slide${MIRROR}`),
          layer("backpedal"),
          layer("dribble_stand"),
          layer(`dribble_stand${MIRROR}`),
          layer("dribble_run", 0, straight("dribble_run")),
          layer(`dribble_run${MIRROR}`, 0, straight(`dribble_run${MIRROR}`)),
          layer("jump_shot"),
          layer("jump_shot"),
        ],
        hips: new Pivot(),
        gaze: new Pivot(),
        tip: 0,
        eyes: 1,
        round: 0,
        straight: 0,
        strain: 0,
        aim: 0,
        way: Way.Ahead,
        kept: 0,
        meant: 0,
        want: Way.Ahead,
        ux: 0,
        uz: 0,
        off: NOWHERE,
        veer: 0,
        slack: NOWHERE,
        // Not everyone starts on the same foot, nor breathes in at once.
        step: (i * 0.27) % 1,
        slide: (i * 0.11) % this.slide.length,
        back: (i * 0.17) % this.back.length,
        idle: i * 1.37,
        doing: Do.Nothing,
        slot: 0,
        since: 0,
        whole: false,
        changed: 1,
        done: 9,
        pulled: false,
        sincePass: 10,
        vx: 0,
        vz: 0,
        weight: new Weight(),
        footing: new Footing(),
        arms: { l: arm(), r: arm() },
        fingers,
        top: new Vector3(0, 2, 0),
        away: 0,
        fresh: true,
      });
    }
    this.floor = floor;
    this.armLength = arms + this.gripLength;
  }

  athlete(slot: number): Athlete {
    const body = this.bodies[slot];
    if (!body) throw new Error(`No player ${slot}`);
    return body.athlete;
  }

  /** The clip a player is doing just now over and above getting about, or an empty name. */
  doing(slot: number): string {
    const body = this.bodies[slot];
    return !body || body.doing === Do.Nothing ? "" : (body.layers[ONCE + body.slot] as Layer).clip;
  }

  /** Where the top of a player's head is, for anything that has to sit above it. */
  head(slot: number): Vector3 {
    return (this.bodies[slot] ?? this.bodies[0])?.top ?? target;
  }

  /** What is on a player's face, 0 to 1 each: a shout, a smile, a let-down and a blink. */
  shows(slot: number): Vector4 {
    return (this.bodies[slot] as Body).face.shows;
  }

  /** Whoever holds a cup, or -1, how far up it is, from 0 at the chest to 1 over the head, and where it is then: its foot, standing upright. */
  cupBy = -1;
  cupUp = 0;
  readonly cup = new Matrix4();

  /** Forget the last match's poses, so nobody turns or slides in from where they stood. */
  reset(): void {
    for (const body of this.bodies) body.fresh = true;
  }

  /** How player `i` of the match looks: whose shirt, which man, which number. */
  private looks(sides: Lineups, i: number): Look {
    const { club, kit, men } = sides[i < this.size ? 0 : 1];
    return { club, kit, who: men[i % this.size] as Person };
  }

  /** What whoever scores for each side does about it, by side, or "" for what anybody would. */
  cheers(joys: readonly [string, string]): void {
    this.reactions.joys = joys;
  }

  /** Other teams, or the same two in other kits. The bodies stay where they are, and the faces have to be here: see `AthleteModel.meet`. */
  dress(sides: Lineups): void {
    this.bodies.forEach(({ athlete, shirt }, i) => {
      const look = this.looks(sides, i);
      athlete.become(look.who);
      this.model.redress(shirt, look);
      const below = this.mirrored[i];
      if (below) mirrorWear(below, athlete.coarse, shirt);
    });
  }

  dispose(): void {
    for (const body of this.bodies) {
      body.athlete.dispose();
      body.shirt.dispose();
    }
    for (const below of this.mirrored) (below.material as { dispose(): void }).dispose();
    this.ballBelow.mesh.geometry.dispose();
    this.ballBelow.mesh.material.dispose();
    this.contacts.dispose();
  }

  /** Where a player's loose cloth and hair hang, in the order of `Loose`. */
  sway(slot: number): readonly Vector3[] {
    return this.bodies[slot]?.sway ?? [];
  }

  /** For a picture: whatever they are doing, everybody looks into the camera. */
  posing = false;
  /** Who is not to be drawn, one bit for each player. They are posed all the same, and are where they should be when they come back. */
  without = 0;
  private readonly lens = new Vector3();

  /** `ball` is where the ball is drawn this frame. `dt` is in seconds. With `eye`, the camera's place, the near players get the close mesh. */
  update(s: MatchState, alpha: number, dt: number, ball: Vector3, eye: Vector3 | null = null): void {
    if (s.ballMode === BallMode.Pass && this.lastMode !== BallMode.Pass) {
      const from = this.bodies[s.passFrom];
      if (from) from.sincePass = 0;
    }
    this.lastMode = s.ballMode;
    if (eye) this.lens.copy(eye);
    this.over = s.phase === MatchPhase.Over ? this.over + dt : 0;
    for (let i = 0; i < this.bodies.length; i++) {
      const p = s.players[i];
      const body = this.bodies[i];
      if (!p || !body) continue;
      const drawn = this.drawn(i);
      const below = this.mirrored[i];
      body.athlete.root.visible = drawn;
      if (below) below.visible = drawn;
      this.pose(s, i, p, body, alpha, dt, ball);
      // The close bodies are for whoever can be seen.
      if (!drawn) body.away = Infinity;
      else if (eye) {
        const dx = eye.x - this.px;
        const dy = eye.y - 1;
        const dz = eye.z - this.pz;
        body.away = dx * dx + dy * dy + dz * dz;
      }
    }
    if (eye) this.detail();
    this.contacts.ball(this.bodies.length * 2, ball.x, ball.y, ball.z);
    this.contacts.done();
    this.ballBelow.set(ball);
  }

  private drawn(i: number): boolean {
    return ((this.without >> i) & 1) === 0;
  }

  /** Who is near enough to the camera for the close mesh. */
  private detail(): void {
    for (const body of this.bodies) {
      let nearer = 0;
      for (const other of this.bodies) if (other.away < body.away) nearer++;
      body.athlete.detail(body.away < NEAR * NEAR && nearer < MOST_NEAR);
    }
  }

  /** Lets what is loose on a body trail after it, and puts the shade under its shoes. Call once it is posed. */
  private trail(i: number, body: Body, dt: number): void {
    const a = body.athlete;
    const k = body.scale;
    const sin = Math.sin(body.hips.angle);
    const cos = Math.cos(body.hips.angle);
    for (let n = 0; n < SWAYS; n++) {
      const from = n === Loose.Vest ? a.spine[1] : n === Loose.LegL ? a.legs.l.lower : n === Loose.LegR ? a.legs.r.lower : a.head;
      const spring = body.loose[n];
      const out = body.sway[n];
      if (!from || !spring || !out) continue;
      if (body.fresh) spring.reset();
      spring.follow(target.setFromMatrixPosition(from.matrixWorld), dt);
      const { x, y, z } = spring.off;
      out.set((cos * x - sin * z) / k, y / k, (sin * x + cos * z) / k);
    }
    for (let n = 0; n < 2; n++) {
      if (!this.drawn(i)) {
        this.contacts.none(i * 2 + n);
        continue;
      }
      const side: Hand = n === 0 ? "l" : "r";
      ankle.setFromMatrixPosition(a.legs[side].end.matrixWorld);
      target.setFromMatrixPosition(a.toes[side].matrixWorld);
      // Under the ball of the foot, a little towards the heel.
      this.contacts.set(i * 2 + n, target.x + (ankle.x - target.x) * 0.3, target.y - this.floor * k, target.z + (ankle.z - target.z) * 0.3, target.x - ankle.x, target.z - ankle.z);
    }
  }

  /** Seconds until the ball is in the hands of player `i`, if it is on its way to them. A pass is caught at arm's length. */
  private arriving(s: MatchState, i: number, p: Player): number {
    if (s.ballMode === BallMode.Pass && s.passTo === i) {
      const b = s.ball;
      const dx = b.x - p.x;
      const dz = b.z - p.z;
      const speed = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
      return Math.max(0, Math.sqrt(dx * dx + dz * dz) - CATCH_REACH) / Math.max(speed, 1);
    }
    if (s.ballMode === BallMode.Held && s.holder === i && s.catchT > TOSSED) return s.catchT / SIM_HZ;
    return 99;
  }

  /** How a player takes what has just happened, as the name of a clip, or an empty one for getting on with it. */
  private mood(s: MatchState, i: number, p: Player, speed: number): string {
    if (this.cupBy === i) return "arms_up";
    if (this.cupBy >= 0) {
      // They clap for him until it goes up, and then there is no holding them. Round somebody with a cup nobody lets his arms hang.
      if (s.phase !== MatchPhase.Over) return p.team === s.last.team && i % 5 !== 3 ? "clap" : "";
      if (p.team === s.winner && this.over > 1.8 + 0.15 * (i % this.size)) return i % 2 === 0 ? "clap" : "arms_up";
    }
    return this.reactions.of(s, i, speed, this.over);
  }

  /** How far round from straight ahead a way of moving carries the body, in radians. */
  private sideways(way: Way): number {
    return way === Way.Ahead ? 0 : way === Way.Right ? this.slide.yaw : way === Way.Left ? -this.slide.yaw : this.back.yaw;
  }

  /** Starts player `i` on what it is now doing, if that has changed. `clip` is played over the legs too when it is `whole`. */
  private begin(body: Body, doing: Do, clip: string, whole: boolean, pin: boolean): void {
    const now = body.layers[ONCE + body.slot] as Layer;
    if (body.doing === doing && (doing === Do.Nothing || now.clip === clip)) return;
    body.doing = doing;
    body.changed = 0;
    if (doing === Do.Nothing) return;
    body.slot = body.slot === 0 ? 1 : 0;
    const next = body.layers[ONCE + body.slot] as Layer;
    next.clip = clip;
    next.time = 0;
    next.pin = pin;
    body.since = 0;
    body.whole = whole;
  }

  /** Leaves a foot that is down on its spot, whatever the clips and the body over it are doing, and lifts one that is on its way. */
  private plant(body: Body, k: number, vx: number, vz: number, air: boolean, dt: number): void {
    const a = body.athlete;
    const on = body.footing;
    const flat = this.floor * k;
    const l = a.toes.l.matrixWorld.elements;
    const r = a.toes.r.matrixWorld.elements;
    on.update(l[12] as number, (l[13] as number) - flat, l[14] as number, r[12] as number, (r[13] as number) - flat, r[14] as number, vx, vz, air, dt);
    // Where the two ankles go, and how much lower that takes the hips.
    let drop = 0;
    for (const side of SIDES) {
      const { ox, oz, lift } = on[side];
      const { upper, lower, end } = a.legs[side];
      const to = ankles[side].setFromMatrixPosition(end.matrixWorld);
      const knee = pole.setFromMatrixPosition(lower.matrixWorld);
      const hip = target.setFromMatrixPosition(upper.matrixWorld);
      const long = (hip.distanceTo(knee) + knee.distanceTo(to)) * STRAIGHTEST;
      to.x += ox;
      to.y += lift;
      to.z += oz;
      if (ox === 0 && oz === 0) continue;
      const over = Math.min(long * long, (to.x - hip.x) ** 2 + (to.z - hip.z) ** 2);
      drop = Math.max(drop, hip.y - to.y - Math.sqrt(long * long - over));
    }
    if (drop > 0.001) raise(a.root, -Math.min(drop, DROP));
    for (const side of SIDES) {
      const { ox, oz, lift } = on[side];
      if (drop > 0.001 || lift !== 0 || ox * ox + oz * oz > 1e-6) a.stand(side, ankles[side]);
    }
  }

  /** Wants the wrist at a place of the body's own: `r` to its right, `u` up from its feet, `f` ahead, for an athlete of full size. */
  private at(r: number, u: number, f: number): void {
    this.gr = r * this.k;
    this.gu = u * this.k;
    this.gf = f * this.k;
  }

  /** Wants the hand on the ball, the wrist out from the ball's middle in this direction of the body's own. */
  private hold(r: number, u: number, f: number): void {
    const reach = (this.gripLength * this.k) / Math.sqrt(r * r + u * u + f * f);
    this.gr = this.br + r * reach;
    this.gu = this.bu + u * reach;
    this.gf = this.bf + f * reach;
  }

  /** How far past the end of an arm the ball is, from a shoulder, in metres. */
  private beyond(shoulder: Object3D, ball: Vector3): number {
    return target.setFromMatrixPosition(shoulder.matrixWorld).distanceTo(ball) - this.armLength * this.k;
  }

  private pose(s: MatchState, i: number, p: Player, body: Body, alpha: number, dt: number, ball: Vector3): void {
    const a = body.athlete;
    const k = body.scale;
    const fresh = body.fresh;
    const live = s.phase === MatchPhase.Live;
    const coming = this.arriving(s, i, p);
    // A ball still being thrown to somebody is not theirs yet.
    const has = s.ballMode === BallMode.Held && s.holder === i && coming > 90;
    const shooting = p.act === Act.Shoot;
    const jumping = p.act === Act.Jump;
    const acting = shooting || jumping;
    const finishing = shooting && finishes(p.kind);
    // Drawn time runs between the last step and this one, like everything else.
    const t = acting ? Math.max(0, p.t - 1 + alpha) : 0;
    const feet = shooting ? rise(p.kind, t) : jumping ? leap(t) : 0;
    const x = p.px + (p.x - p.px) * alpha;
    const z = p.pz + (p.z - p.pz) * alpha;
    const vx = (p.x - p.px) * SIM_HZ;
    const vz = (p.z - p.pz) * SIM_HZ;
    const speed = Math.sqrt(vx * vx + vz * vz);
    const right = p.side > 0;
    const crossing = has && p.cross > 0;
    const mate = has && s.throwT > 0 ? s.players[s.throwTo] : undefined;
    // The moves that open in time: round with the ball, back from the ring, round in the air, wide, and leaning away.
    const spinning = p.trick === Trick.Spin && p.act === Act.Free;
    const hopping = p.trick === Trick.Back && p.act === Act.Free;
    const spun = spinning ? whirled(p.trickT + alpha) : 0;
    const rounds = finishing && p.trick === Trick.Round ? rounded(t, p.t - p.trickT) : 0;
    const crossed = crossing ? crossTicks(s.bounce) - p.cross - 1 + alpha : 0;
    body.sincePass += dt;
    body.since += dt;
    body.changed += dt;
    body.idle += dt * (0.9 + 0.05 * (i % 5));

    // What it is doing just now.
    if (shooting) {
      if (!finishing) {
        if (body.doing !== Do.Shot) body.pulled = speed > PULL_UP;
        this.begin(body, Do.Shot, p.kind === Kind.Set ? "free_throw" : body.pulled ? "pull_up" : "jump_shot", true, p.kind !== Kind.Set && body.pulled);
      } else if (p.kind === Kind.Short && t > timing(Kind.Short).top) this.begin(body, Do.Fall, right ? "layup" : `layup${MIRROR}`, true, false);
      else {
        const clip = p.kind === Kind.Layup ? "layup" : p.kind === Kind.Slam ? "slam" : "dunk";
        this.begin(body, Do.Finish, right || clip === "slam" ? clip : clip + MIRROR, true, false);
      }
    } else if (jumping) this.begin(body, Do.Leap, "rebound", true, true);
    // It is captured from the right hand to the left. `side` is the hand it began in until it is over.
    else if (spinning) this.begin(body, Do.Spin, right ? "spin" : `spin${MIRROR}`, true, false);
    else if (crossing) {
      // The clips go from the right hand to the left. By now `side` is the hand the ball is going to.
      const clip = p.legs === Style.Legs ? "legs" : "cross";
      this.begin(body, Do.Cross, right ? clip + MIRROR : clip, p.legs === Style.Legs || speed < 1.5, false);
    } else if (mate || (body.sincePass < PASS_FOR && p.act === Act.Free && !has)) this.begin(body, Do.Pass, "pass", false, false);
    else if (p.act === Act.Free && (coming < CATCH_LEAD || (has && s.passFrom >= 0 && (s.tick - s.heldSince) / SIM_HZ < CATCH_KEEP && body.doing === Do.Catch))) {
      this.begin(body, Do.Catch, "catch", false, false);
    } else {
      const clip = p.act === Act.Free && !has ? this.mood(s, i, p, speed) : "";
      this.begin(body, clip ? Do.React : Do.Nothing, clip, clip !== "" && manner(clip).whole, false);
    }
    const doing = body.doing;

    // Which way the hips point. Standing, in the air and in a shot it is the way the simulation
    // faces. On the move the body is turned so that the clip carries it the way it is really
    // going: straight ahead for a run, side on for a slide.
    const faceYaw = Math.atan2(p.fx, p.fz);
    let wantYaw = faceYaw;
    let way: Way = Way.Ahead;
    body.kept += dt;
    const gait = this.gait;
    gait.mix(speed, k);
    const toRing = Math.atan2(-x, attackSign(p.team) * HOOP_Z - z);
    if (shooting && !finishing) wantYaw = toRing;
    else if (!acting && !spinning && !hopping && speed > STILL) {
      const travel = Math.atan2(vx, vz);
      const off = wrap(travel - faceYaw);
      const starting = body.off === NOWHERE;
      const veer = dt > 0 && !starting ? clamp(wrap(off - body.off) / dt, -VEER_MOST, VEER_MOST) : 0;
      body.veer += (veer - body.veer) * ease(fresh, VEER_EASE, dt);
      body.off = off;
      // Whoever is watching the ball keeps its chest to it, and slides or backs off, until it has to run.
      if (live && !has) {
        const limit = (p.team === s.offence ? CUT_SPEED : CHASE_SPEED) - (body.way === Way.Ahead ? RUN_ON : 0);
        const gain = dt > 0 && !fresh ? ((p.vx - body.ux) * vx + (p.vz - body.uz) * vz) / (speed * dt) : 0;
        // As fast as the rules let anyone go that way, and no faster: nobody breaks into a run to back off.
        const soon = Math.min(speed + clamp(gain, 0, ACCEL) * SOON, Math.max(speed, topSpeed(s, i, vx / speed, vz / speed)));
        if (soon < limit) {
          let least = 99;
          for (let n = 0; n < 4; n++) {
            const miss = Math.abs(wrap(off + body.veer * VEER - this.sideways(n as Way))) - (body.way === n ? STICK : 0);
            if (miss < least) {
              least = miss;
              way = n as Way;
            }
          }
        }
        // Nobody changes their feet twice in one step, nor turns to run and thinks better of it.
        body.meant = way === body.way || (way !== body.want && !starting) ? 0 : body.meant + dt;
        body.want = way;
        if (way !== body.way && (body.kept < KEPT || body.meant < MEANT)) {
          const out = body.way === Way.Ahead || speed < WRONG_FROM ? 0 : Math.abs(wrap(off - this.sideways(body.way)));
          if (out < WRONG && speed < limit + TOO_SLOW) way = body.way;
        }
      }
      wantYaw = faceYaw + wrap(off - this.sideways(way)) * smoothstep(STILL, 1.2, speed);
    } else {
      // Standing, whichever way comes next is as good as any other.
      way = body.way;
      body.kept = KEPT;
      body.meant = MEANT;
      body.veer = 0;
      body.off = NOWHERE;
    }
    body.ux = p.vx;
    body.uz = p.vz;
    if (mate) {
      body.aim = Math.atan2(mate.x - x, mate.z - z);
      wantYaw = body.aim + clamp(wrap(wantYaw - body.aim), -PASS_TURN, PASS_TURN);
    }
    if (way !== body.way) body.kept = 0;
    body.way = way;
    // A turn that is part of the move itself is the simulation's, step for step: it began it as far round as this.
    const driven = spinning || (rounds > 0 && rounds < 1);
    if (spinning) wantYaw = faceYaw + p.trickDir * 2 * Math.PI * (spun - whirled(p.trickT + 1));
    else if (driven) wantYaw = toRing - p.trickDir * 2 * Math.PI * rounds;
    if (!driven) body.slack = NOWHERE;
    else if (body.slack === NOWHERE) body.slack = fresh ? 0 : wrap(body.hips.angle - wantYaw);
    else body.slack *= Math.exp(-CAUGHT * dt);
    if (driven) body.hips.set(wantYaw + body.slack);
    else if (fresh) body.hips.set(wantYaw);
    else if (feet > 0.03) body.hips.turn(wantYaw, SPIN_AIR, SPIN_PUSH, dt);
    else if (mate) body.hips.turn(wantYaw, SPIN_THROW, SPIN_THROW_PUSH, dt);
    else if (has || acting) body.hips.turn(wantYaw, SPIN_BALL, SPIN_BALL_PUSH, dt);
    else body.hips.turn(wantYaw, SPIN, SPIN_PUSH, dt);
    const heading = body.hips.angle;

    /** How low it is set to defend, from 0 to 1. */
    let set = 0;
    // What the legs are mixed from. A stance, by what the player is up to, gives way to a walk, a
    // jog and a run as it gets going forwards, or to a slide or a backpedal.
    legs.fill(0);
    let stride = 0;
    if (speed > 0.2 && !acting && !hopping) {
      if (way === Way.Ahead) {
        const w = gait.weights;
        legs[WALK] = w[0] as number;
        legs[JOG] = w[1] as number;
        legs[RUN] = w[2] as number;
        stride = (w[0] as number) + (w[1] as number) + (w[2] as number);
        body.step = (body.step + dt * gait.rate) % 1;
      } else {
        const pace = way === Way.Back ? this.back : this.slide;
        let rate = lerp(0.75, 1.15, clamp(speed / 4, 0, 1));
        stride = speed / (pace.speed * k * rate);
        if (stride > 1) {
          rate *= stride;
          stride = 1;
        }
        if (way === Way.Back) body.back = (body.back + dt * rate) % pace.length;
        else body.slide = (body.slide + dt * rate) % pace.length;
        legs[WAYS[way] as number] = stride;
      }
    }
    if (!acting) {
      // Turning on the spot, the feet are picked up and put down again.
      const steps = STEP_MOST * smoothstep(STEP_FROM, STEP_FULL, Math.abs(body.hips.rate)) * (1 - smoothstep(0.3, 1, speed));
      if (steps > stride) {
        if (live && !has && p.team !== s.offence) {
          legs[body.hips.rate > 0 ? SLIDE_L : SLIDE_R] = steps - stride;
          body.slide = (body.slide + dt) % this.slide.length;
        } else {
          legs[WALK] = (legs[WALK] as number) + steps - stride;
          body.step = (body.step + dt * STEPS) % 1;
        }
        stride = steps;
      }
    }
    const still = 1 - stride;
    if (has) legs[right ? HOLD_R : HOLD_L] = still;
    else {
      // A little give in the knees. Play stopped: everyone stands up.
      let guard = 0.2;
      if (!live) guard = 0;
      else if (p.act === Act.Up) guard = 0.4;
      else if (p.act === Act.Reach || p.act === Act.Stun) guard = 0.6;
      else if (p.team !== s.offence) {
        // On the ball a defender is set low. Away from it, ready but more upright.
        const dx = ball.x - x;
        const dz = ball.z - z;
        guard = lerp(1, OFF_BALL_STANCE, smoothstep(ON_BALL, OFF_BALL, Math.sqrt(dx * dx + dz * dz)));
        set = guard;
      }
      legs[GUARD] = guard * still;
      legs[STAND] = (1 - guard) * still;
    }
    // Above the waist it is the same, but for a dribble or whatever else is being done.
    trunk.set(legs);
    if (doing !== Do.Nothing) {
      trunk.fill(0);
      trunk[ONCE + body.slot] = 1;
      if (body.whole) legs.set(trunk);
    } else if (has) {
      const drive = smoothstep(0.8, 3, speed);
      trunk.fill(0);
      trunk[right ? HOLD_R : HOLD_L] = 1 - drive;
      trunk[right ? DRIVE_R : DRIVE_L] = drive;
    }
    const layers = body.layers;
    const mix = ease(fresh, (INTO[doing] as number) * Math.min(1, (body.changed + dt * 0.5) / (shooting ? EASE_SHOT : EASE_IN)), dt);
    let below = 0;
    let above = 0;
    for (let n = 0; n < SLOTS; n++) {
      const one = layers[n] as Layer;
      one.weight += ((legs[n] as number) - one.weight) * mix;
      one.trunk += ((trunk[n] as number) - one.trunk) * mix;
      if (one.weight < 1e-4) one.weight = 0;
      if (one.trunk < 1e-4) one.trunk = 0;
      below += one.weight;
      above += one.trunk;
    }
    for (let n = 0; n < SLOTS; n++) {
      const one = layers[n] as Layer;
      one.weight /= below;
      one.trunk /= above;
    }

    // Where each clip has got to.
    (layers[STAND] as Layer).time = body.idle;
    (layers[GUARD] as Layer).time = body.idle;
    (layers[WALK] as Layer).time = gait.time(0, body.step);
    (layers[JOG] as Layer).time = gait.time(1, body.step);
    (layers[RUN] as Layer).time = gait.time(2, body.step);
    (layers[SLIDE_R] as Layer).time = body.slide;
    (layers[SLIDE_L] as Layer).time = body.slide;
    (layers[BACK] as Layer).time = body.back;
    // The bounce as it is drawn: the ball is where the step before put it, or on its way from there.
    let bounce = 0;
    if (has) {
      bounce = s.catchT > 0 || crossing ? s.bounce : s.bounce - 2 + alpha;
      if (bounce < 0) bounce += DRIBBLE_TICKS;
    }
    // A dribble that is over does not stop dead in one picture: the shoulders swing on, and come to rest.
    const bouncing = has && !acting && !mate;
    body.done = bouncing ? 0 : body.done + dt;
    const on = dt * (1 - smoothstep(0, SWING_ON, body.done));
    for (let n = HOLD_R; n <= DRIVE_L; n++) {
      const one = layers[n] as Layer;
      one.time = bouncing ? dribbleTime(this.model.clip(one.clip), bounce) : one.time + on;
    }
    const now = layers[ONCE + body.slot] as Layer;
    (layers[ONCE + 1 - body.slot] as Layer).time += dt;
    const clip = this.model.clip(now.clip);
    if (doing === Do.Shot) now.time = shotTime(clip, p.kind, t);
    else if (doing === Do.Finish) now.time = finishTime(t);
    else if (doing === Do.Fall) now.time = finishTime(fallen(t));
    else if (doing === Do.Leap) now.time = jumpTime(clip, t);
    else if (doing === Do.Cross) now.time = crossTime(clip, s.bounce, crossed);
    else if (doing === Do.Spin) now.time = spinTime(clip, spun);
    else if (doing === Do.Pass) {
      const gone = clip.ball?.release?.time ?? 0;
      now.time = mate ? Math.max(0, gone - ((toThrow(s) - alpha) / SIM_HZ) * PASS_FASTER) : gone + body.sincePass;
    }
    else if (doing === Do.Catch) {
      const met = clip.ball?.held[0]?.[0] ?? 0;
      now.time = coming < 90 ? Math.max(0, met - coming) : Math.max(met, now.time + dt);
    } else now.time += dt;
    a.pose(layers, SLOTS);
    a.hinge();

    // A body goes on for a moment the way it was going. How far it is behind its own change of speed:
    if (fresh) {
      body.vx = vx;
      body.vz = vz;
      body.weight.reset();
    }
    const lag = ease(fresh, 6, dt);
    body.vx += (vx - body.vx) * lag;
    body.vz += (vz - body.vz) * lag;
    const sx = vx - body.vx;
    const sz = vz - body.vz;
    const short = acting ? 0 : Math.sqrt(sx * sx + sz * sz);
    // the knees take that up, and a landing, and whoever has the ball in play keeps them bent,
    const ready = has && live && !acting ? BALL_LOW * (1 - smoothstep(GUARDED, ALONE, nearest(s, p))) * (1 - 0.5 * smoothstep(1, 3.5, speed)) : 0;
    a.sink(body.weight.update(short, feet, ready, dt));
    // and it leans into it, from the feet up.
    const root = a.root;
    root.position.set(x, 0, z);
    root.quaternion.setFromAxisAngle(UP, heading);
    const share = short > 0.05 ? Math.min(LEAN_MOST / short, LEAN) : 0;
    body.weight.lean(sz * share, -sx * share, dt);
    const over = Math.hypot(body.weight.x, body.weight.z);
    if (over > 1e-3) root.quaternion.premultiply(tilt.setFromAxisAngle(axis.set(body.weight.x / over, 0, body.weight.z / over), over));
    if (p.trick === Trick.Fade && shooting) {
      // The legs are back under it by the time they are down.
      const { takeoff, top, land } = timing(p.kind);
      const back = FADE_BACK * smoothstep(takeoff - 3, top - 6, t) * (1 - smoothstep(top + 6, land - 1, t));
      root.quaternion.premultiply(tilt.setFromAxisAngle(axis.set(-Math.cos(toRing), 0, Math.sin(toRing)), back));
      const out = FADE_ABOUT * k * Math.sin(back);
      root.position.x += Math.sin(toRing) * out;
      root.position.z += Math.cos(toRing) * out;
    } else if (p.trick === Trick.Euro && finishing) {
      root.quaternion.premultiply(tilt.setFromAxisAngle(axis.set(p.burstZ, 0, -p.burstDir), EURO_OVER * sideStep(p.trickT + alpha)));
    }
    settle(root);

    // On the floor, or as far off it as the simulation says. A lay-up and a dunk were made with
    // their own leap in them. For any other, the jump in the clip is taken out and the
    // simulation's put in, so the feet and the ball agree about how high it is.
    const lift = Math.min(a.toes.l.matrixWorld.elements[13] as number, a.toes.r.matrixWorld.elements[13] as number) - this.floor * k;
    let y = lift < 0 ? -lift : 0;
    if (doing === Do.Finish) {
      // A smaller body still has to get the ball to the same ring.
      const most = p.kind === Kind.Layup ? rise(Kind.Layup, timing(Kind.Layup).top) : rise(Kind.Dunk, timing(Kind.Dunk).ideal);
      y += (1 - k) * (p.kind === Kind.Layup ? LAY_HEIGHT : DUNK_HEIGHT) * Math.min(1, feet / most);
    } else if (doing === Do.Fall) y = Math.max(y, feet - rise(Kind.Layup, fallen(t)) * k);
    else if (feet > 0) y = Math.max(0, feet - Math.max(0, lift));
    else if (hopping) {
      const u = clamp((p.trickT + alpha) / HOP_TICKS, 0, 1);
      y += 4 * HOP * u * (1 - u);
    }
    if (y !== 0) raise(root, y);
    if (fresh) body.footing.reset();
    this.plant(body, k, vx, vz, feet > 0.02 || hopping || lift + y > (doing !== Do.Nothing && body.whole ? OFF_FLOOR : LEAPING), dt);
    const sin = Math.sin(heading);
    const cos = Math.cos(heading);
    this.px = x;
    this.pz = z;
    // Hands are placed from the feet up, so in the air they go up with the body.
    this.py = acting ? y + Math.max(0, lift) : 0;
    this.k = k;

    const [base, low, high, neck, head] = a.spine;
    if (!base || !low || !high || !neck || !head) return;
    const lifts = i === this.cupBy;
    if (lifts) {
      const { cupUp: up } = this;
      this.br = 0;
      this.bu = lerp(CUP_AT.chest, CUP_AT.high, up) * k;
      // It comes in over his head only once it is above it.
      this.bf = (lerp(CUP_AT.ahead, CUP_AT.over, up * up) + CUP_AT.round * Math.sin(Math.PI * clamp(up, 0, 1))) * k;
      carried.set(x + sin * this.bf, this.py + this.bu, z + cos * this.bf);
    }
    // A stagger sways the trunk over the feet.
    if (p.act === Act.Stun) {
      turnWorld(base, axis.set(sin, 0, cos), Math.sin((s.tick + alpha) * 0.11) * 0.16 * Math.min(1, p.stun / 20));
      settle(base);
    }

    // What the eyes are on. The back comes round with them a little, and the chest all the way for a pass.
    const passing = doing === Do.Pass;
    // Some of what they do is for the crowd, some for whoever scored, and whoever scored thanks who gave them the ball.
    const cheering = doing === Do.React;
    const eyes = cheering ? manner(now.clip).eyes : EYES.Ball;
    const by = eyes === EYES.Scorer ? scorerOf(s) : -1;
    const scorer = by !== i ? s.players[by] : s.passFrom !== i && s.players[s.passFrom]?.team === p.team ? s.players[s.passFrom] : undefined;
    let look = 0;
    let tip = COURT;
    /** The eyes are on whoever a pass is for until it is well on its way. After that they are on the ball, like anybody's. */
    const aiming = passing && (has || body.sincePass < FOLLOW);
    if (this.posing) {
      const ex = this.lens.x - x;
      const ez = this.lens.z - z;
      look = wrap(Math.atan2(ex, ez) - heading);
      tip = clamp(Math.atan2(this.lens.y - (head.matrixWorld.elements[13] as number), Math.sqrt(ex * ex + ez * ez)), EYES_DOWN, EYES_UP);
    } else if (aiming) {
      look = wrap(body.aim - heading);
      // Somebody who spins round to throw looks over the shoulder they are turning to.
      if (Math.abs(look) > BEHIND && look * body.hips.rate < 0 && Math.abs(body.hips.rate) > STEP_FULL) look = -look;
    }
    else if (has && jumping) tip = 0;
    else if (eyes === EYES.Stands || eyes === EYES.Floor || eyes === EYES.Ahead) tip = eyes === EYES.Stands ? AT_STANDS : eyes === EYES.Floor ? AT_FLOOR : AT_FACES;
    // A head goes round before the body does: straight to where the body is about to face.
    else if (has && !shooting && doing !== Do.Catch) look = clamp(wrap(Math.atan2(-x, attackSign(p.team) * HOOP_Z - z) - wantYaw), -COURT_ROUND, COURT_ROUND) + wrap(wantYaw - heading);
    else {
      const holder = s.ballMode === BallMode.Held && !has ? s.players[s.holder] : undefined;
      let ex = (holder ? holder.x : ball.x) - x;
      let ey = holder ? Math.max(ball.y, WATCHED) : live ? ball.y : Math.max(ball.y, STARED);
      let ez = (holder ? holder.z : ball.z) - z;
      if (shooting) {
        ex = -x;
        ey = RIM_HEIGHT;
        ez = attackSign(p.team) * HOOP_Z - z;
      } else if (scorer) {
        ex = scorer.x - x;
        ey = FACE;
        ez = scorer.z - z;
      } else if (lifts && this.cupUp < 0.3) {
        ex = carried.x - x;
        ey = carried.y;
        ez = carried.z - z;
      }
      const far = Math.sqrt(ex * ex + ez * ez);
      const was = wrap(body.gaze.angle - heading);
      tip = clamp(Math.atan2(ey - (head.matrixWorld.elements[13] as number), Math.max(far, 0.5)), EYES_DOWN, EYES_UP);
      // Right overhead there is no way to turn to.
      let to = far > 0.35 ? Math.atan2(ex, ez) : body.gaze.angle;
      const round = wrap(to - wantYaw);
      if (Math.abs(round) > BEHIND && speed > 1.5 && Math.sin(body.idle * 2.3 + i * 1.7) < 0.5) {
        const away = smoothstep(BEHIND, RIGHT_BEHIND, Math.abs(round));
        to = wantYaw + round * lerp(1, AHEAD, away);
        tip = lerp(tip, COURT, away);
      }
      look = wrap(to - heading);
      // Something straight behind could be looked at over either shoulder. Keep to the one in use.
      if (Math.abs(look) > 2.4 && was * look < 0) look = -look;
    }
    look = clamp(look, -LOOK, LOOK);
    if (fresh) body.gaze.set(heading + look);
    else {
      const behind = clamp(wrap(body.gaze.angle - heading), -LEFT_BEHIND, LEFT_BEHIND);
      if (Math.abs(behind) === LEFT_BEHIND) body.gaze.rate = body.hips.rate;
      body.gaze.angle = heading + behind;
      if (aiming) body.gaze.turn(heading + look, SNAP, SNAP_PUSH, dt, false);
      else body.gaze.turn(heading + look, GLANCE, GLANCE_PUSH, dt, false);
    }
    body.tip += (tip - body.tip) * ease(fresh, NOD, dt);
    const off = body.gaze.angle - heading;
    body.round += ((passing ? BACK_THROW : has || shooting ? 0 : BACK_ROUND) - body.round) * ease(fresh, passing ? 26 : 9, dt);
    // Nobody runs with the ball bent double over it.
    const upright = has && !acting && !passing ? lerp(STRAIGHT, STRAIGHT_RUN, crossing ? 1 : smoothstep(1, 3.5, speed)) : 0;
    body.straight += (upright - body.straight) * ease(fresh, 9, dt);
    if (Math.abs(off * body.round) > 0.003 || body.straight > 0.003) {
      turnWorld(low, UP, off * body.round);
      turnWorld(high, UP, off * body.round);
      settle(low);
      axis.set(-cos, 0, sin);
      turnWorld(low, axis, body.straight);
      turnWorld(high, axis, body.straight);
      settle(low);
      // The arms hang as they did.
      turnWorld(a.arms.l.upper, axis, -2 * body.straight);
      turnWorld(a.arms.r.upper, axis, -2 * body.straight);
      settle(a.arms.l.upper);
      settle(a.arms.r.upper);
    }

    const chest = CHEST_UP * ((layers[GUARD] as Layer).trunk + (layers[SLIDE_R] as Layer).trunk + (layers[SLIDE_L] as Layer).trunk);
    if (chest > 0.003) {
      axis.set(-cos, 0, sin);
      turnWorld(base, axis, chest);
      settle(base);
      turnWorld(a.arms.l.upper, axis, -chest);
      turnWorld(a.arms.r.upper, axis, -chest);
      settle(a.arms.l.upper);
      settle(a.arms.r.upper);
    }

    const dx = ball.x - x;
    const dz = ball.z - z;
    // In the air after a ball that is not a friend's: a hand goes for it if it is up there and near
    // enough, and the trunk goes over towards it if the arm is too short.
    const friend = s.ballMode === BallMode.Held ? s.players[s.holder] : s.ballMode === BallMode.Shot && s.ball.vy > 0 ? s.players[s.shooter] : undefined;
    const after = jumping && !has && friend?.team !== p.team && ball.y - this.py > 1.25 * k;
    const swiped = jumping && s.last.kind === Play.Block && s.last.by === i ? (s.tick - 1 + alpha - s.last.tick) / SIM_HZ : 99;
    let strain = 0;
    if (after && swiped > SWING) {
      const short = Math.min(this.beyond(a.arms.l.upper, ball), this.beyond(a.arms.r.upper, ball));
      strain = STRAIN * clamp((short + 0.06) / 0.4, 0, 1) * (1 - smoothstep(STRETCH + 0.25, STRETCH + STRETCH_FROM + 0.25, short)) * smoothstep(0.1, 0.35, Math.sqrt(dx * dx + dz * dz));
    } else if (swiped < SWING) strain = body.strain;
    body.strain += (strain - body.strain) * ease(fresh, strain > body.strain ? 26 : 8, dt);
    if (body.strain > 0.005) {
      axis.set(dz, 0, -dx).normalize();
      if (swiped < SWING) axis.set(p.fz, 0, -p.fx);
      turnWorld(low, axis, body.strain * 0.5);
      turnWorld(high, axis, body.strain * 0.5);
      settle(low);
    }

    // And last the head: from wherever the clip and the back have left it, to what the eyes are on.
    const own = this.posing ? 0.94 : cheering ? (scorer || lifts ? 0.8 : 0) : p.act === Act.Stun ? 0.5 : finishing ? 0.75 : 0.94;
    body.eyes += (own - body.eyes) * ease(fresh, 4, dt);
    if (body.eyes > 0.01) {
      facing.copy(this.face).applyQuaternion(worldTurn(head, handTurn));
      const nod = Math.asin(clamp(facing.y, -1, 1));
      const yaw = Math.atan2(facing.x, facing.z);
      facing.copy(this.front).applyQuaternion(worldTurn(high, handTurn));
      const chest = Math.atan2(facing.x, facing.z);
      const turn = wrap(chest + clamp(wrap(body.gaze.angle - chest), -NECK, NECK) - yaw) * body.eyes;
      turnWorld(neck, UP, turn * NECK_ROUND);
      turnWorld(head, UP, turn * (1 - NECK_ROUND));
      settle(neck);
      axis.set(-Math.cos(yaw + turn), 0, Math.sin(yaw + turn));
      turnWorld(neck, axis, (body.tip - nod) * body.eyes * NECK_TIP);
      turnWorld(head, axis, (body.tip - nod) * body.eyes * (1 - NECK_TIP));
      settle(neck);
    }

    // The ball, in the body's own terms. A cup is held as one is.
    if (!lifts) {
      this.br = -cos * dx + sin * dz;
      this.bu = ball.y - this.py;
      this.bf = sin * dx + cos * dz;
    }
    const held = lifts ? carried : ball;
    const reaching = p.act === Act.Reach || (p.act === Act.Stun && p.stun > REACH_MISS_STUN - 16);
    const kept = has && body.doing === Do.Catch;

    for (let n = 0; n < 2; n++) {
      const hand: Hand = n === 0 ? "r" : "l";
      const side = n === 0 ? 1 : -1;
      const limb = body.arms[hand];
      const bones = a.arms[hand];
      // The ball is on this hand's side of the body.
      const near = this.br * side >= 0;
      const main = side === p.side;

      // The shape of it. Loose, and half closed on a run, unless it has something to do.
      let shape: Grip = Grip.Easy;
      let other: Grip = Grip.Fist;
      let share = 0.32 * smoothstep(1.5, 4.5, speed);
      let quick = 11;
      const hung = doing === Do.Finish && dunks(p.kind) && (main || p.kind === Kind.Slam) ? smoothstep(DUNK_GRAB - 10, DUNK_GRAB - 1, t) * (1 - smoothstep(DUNK_DROP - 1, DUNK_DROP + 8, t)) : 0;
      if (hung > 0.01) {
        shape = Grip.Ring;
        share = 0;
        quick = 30;
      } else if (lifts || coming < CATCH_LEAD || kept || mate || (has && (acting || main || crossing || spinning))) {
        shape = Grip.Ball;
        share = 0;
        quick = 20;
      } else if (doing === Do.React) {
        shape = manner(now.clip).hands[hand === "l" ? 0 : 1];
        share = 0;
      } else if (has || acting || reaching || doing === Do.Pass || p.act === Act.Up || p.act === Act.Stun) {
        // An arm held out to keep somebody off, a hand after a ball, or one that has just let it go.
        shape = Grip.Open;
        other = Grip.Easy;
        share = has ? 0.6 : 0.15;
        quick = 18;
      } else if (set > 0 && speed < CHASE_SPEED - 0.5) {
        other = Grip.Open;
        share = 0.4 + 0.5 * set;
      }
      body.fingers.shape(hand, shape, other, share, ease(fresh, quick, dt));

      // Hands where no clip has them. The elbow bends back and out, unless the arm is up.
      let pr = 0.5 * side;
      let pu = -0.4;
      let pf = -0.75;
      let weight = 1;
      let palm = 0;
      let rate = 16;
      if (lifts) {
        // From either side and from under it, the elbows down at first and out to the sides over his head.
        this.hold(0.8 * side, -0.52, -0.3);
        pr = side;
        pu = lerp(-0.9, -0.1, this.cupUp);
        pf = lerp(-0.3, 0.3, this.cupUp);
        palm = 1;
        rate = 90;
      } else if (p.act === Act.Up) {
        // Hands up, the higher one on the ball's side.
        if (near) this.at(0.22 * side, 2.1, 0.22);
        else this.at(0.34 * side, 1.7, 0.26);
        pr = side;
        pu = -0.2;
        pf = 0.3;
        rate = 22;
      } else if (jumping && !has) {
        // Both hands for a ball in the air. For one in somebody's hands, one goes up at it.
        const single = (s.ballMode === BallMode.Held || swiped < 9) && !near;
        this.at(0.15 * side + clamp((this.br / k) * 0.3, -0.3, 0.3), single ? 1.9 : 2.3, single ? 0.24 : 0.14);
        pr = side;
        pu = -0.2;
        pf = 0.3;
        rate = 30;
        if (limb.swat && swiped > SWAT && swiped < SWING) {
          // It has knocked the ball away, and swings on down the way it was going.
          this.gr = limb.at.x - 0.05 * side * k;
          this.gu = limb.at.y - 0.42 * k;
          this.gf = limb.at.z + 0.16 * k;
          rate = 11;
        } else if (after && !single) {
          const close = 1 - smoothstep(STRETCH, STRETCH + STRETCH_FROM, this.beyond(bones.upper, ball));
          if (close > 0) {
            const { gr, gu, gf } = this;
            // For one in somebody's hands the palm comes from this side of it and from above. A loose one is taken between two.
            if (s.ballMode === BallMode.Held || s.ball.vy > 0) this.hold(0.12 * side - this.br, 1.72 * k - this.bu, -this.bf);
            else this.hold(0.95 * side, 0.1, -0.35);
            this.gr = lerp(gr, this.gr, close);
            this.gu = lerp(gu, this.gu, close);
            this.gf = lerp(gf, this.gf, close);
            palm = close;
            rate = 30 + 60 * close;
          }
          limb.swat = close > 0.3;
        } else limb.swat = false;
      } else if (reaching) {
        if (near) {
          this.hold(0.1 * side, 0.5, -0.85);
          palm = 1;
          rate = 60;
        } else this.at(0.3 * side, 0.95, -0.25);
      } else if (p.act === Act.Stun) {
        this.at(0.56 * side, 1.3 + side * 0.16 * Math.sin((s.tick + alpha) * 0.14), -0.08);
      } else weight = 0;
      if (weight > 0) {
        if (fresh || limb.w < 0.02) limb.at.set(this.gr, this.gu, this.gf);
        else {
          const e = 1 - Math.exp(-rate * dt);
          limb.at.x += (this.gr - limb.at.x) * e;
          limb.at.y += (this.gu - limb.at.y) * e;
          limb.at.z += (this.gf - limb.at.z) * e;
        }
      }
      limb.w += (weight - limb.w) * ease(fresh, weight > limb.w ? 25 : 9, dt);
      limb.palm += (palm - limb.palm) * ease(fresh, 20, dt);
      if (limb.w > 0.01) {
        target.set(x - cos * limb.at.x + sin * limb.at.z, this.py + limb.at.y, z + sin * limb.at.x + cos * limb.at.z);
        pole.set(-cos * pr + sin * pf, pu, sin * pr + cos * pf);
        reach(bones.upper, bones.lower, bones.end, target, pole, limb.w);
        if (limb.palm > 0.01) palmTo(bones.end, this.grips[hand], held, limb.palm * limb.w);
      }

      // Hands on the ball: from where the clip has them, the last of the way to where the ball is.
      let onto = 0;
      if (lifts) onto = 1;
      else if (coming < 0.14) onto = 1 - smoothstep(0.03, 0.14, coming);
      else if (!has) onto = 0;
      else if (jumping || kept) onto = 1;
      else if (mate) {
        // It comes up into both hands, and first into the one that had it.
        const off = s.fall > 0 ? 1 : s.catchT / s.catchN;
        onto = main ? 1 - smoothstep(0.6, 0.95, off) : 1 - smoothstep(0.3, 0.85, off);
      }
      else if (shooting) {
        if (main || p.kind === Kind.Jumper || p.kind === Kind.Set || p.kind === Kind.Slam) onto = 1;
        // It is gathered in both hands and goes up in one.
        else onto = 1 - smoothstep(10, 28, t);
      } else if (spinning) {
        // From the one hand to the other behind the back of whoever was turned away from.
        onto = main ? 1 - smoothstep(0.62, 0.8, spun) : smoothstep(0.5, 0.68, spun);
      } else if (crossing) {
        const floor = crossFloor(s.bounce);
        if (main) onto = smoothstep(floor + CATCH_TICK - 9, floor + CATCH_TICK, crossed);
        else if (s.bounce > CATCH_TICK - 6 && s.bounce < PUSH_TICK + 6) onto = 1 - smoothstep(0, floor * 0.6, crossed);
      } else if (main) onto = smoothstep(CATCH_TICK - 10, CATCH_TICK, bounce) * (1 - smoothstep(PUSH_TICK, PUSH_TICK + 8, bounce));
      limb.hold += (onto - limb.hold) * ease(fresh, onto > limb.hold ? 45 : 28, dt);
      if (limb.hold > 0.01) {
        // Once the ball has gone, the hand goes back to the clip from where it was, not after the ball.
        if (onto > 0) limb.off.subVectors(held, a.grip(hand, grip));
        worldTurn(bones.end, handTurn);
        target.setFromMatrixPosition(bones.end.matrixWorld).add(limb.off);
        reach(bones.upper, bones.lower, bones.end, target, null, limb.hold);
        setWorldTurn(bones.end, handTurn);
        settle(bones.end);
      }

      // Fingers over the ring for as long as a dunk hangs from it, and down with it as it gives.
      if (hung < 0.01) continue;
      const end = attackSign(p.team);
      settleAll(bones.end);
      grip.setFromMatrixPosition(a.fingers[hand].matrixWorld);
      const fromX = grip.x;
      const fromZ = grip.z - end * HOOP_Z;
      const part = RING / Math.max(0.01, Math.sqrt(fromX * fromX + fromZ * fromZ));
      // How far out from the board that place on the ring is, for how far down it goes.
      const reached = -end * fromZ * part - BACKBOARD_FACE_Z;
      const iron = this.iron[end < 0 ? 0 : 1];
      worldTurn(bones.end, handTurn);
      target.setFromMatrixPosition(bones.end.matrixWorld);
      target.x += fromX * part - fromX;
      target.y += RIM_HEIGHT + HOOKED - iron.x * reached - iron.y - grip.y;
      target.z += fromZ * part - fromZ - end * iron.z;
      reach(bones.upper, bones.lower, bones.end, target, null, hung);
      setWorldTurn(bones.end, handTurn);
      settle(bones.end);
    }
    settleRest(root);
    if (lifts) {
      // Wherever his hands really are: between the two of them.
      a.grip("r", grip).add(a.grip("l", target)).multiplyScalar(0.5);
      this.cup.makeRotationY(heading).setPosition(grip.x, grip.y - CUP_HOLD, grip.z);
    }

    this.trail(i, body, dt);
    if (fresh) body.face.reset();
    body.face.update(feeling(s, i, this.over), speed, dt);
    body.top.setFromMatrixPosition(a.head.matrixWorld);
    body.top.y += 0.17 * k;
    body.fresh = false;
  }
}

/** The step of a lay-up whose fall matches step `t` of a dunk that never got to the ring. */
function fallen(t: number): number {
  const from = timing(Kind.Short);
  const to = timing(Kind.Layup);
  return t <= from.land ? lerp(to.top, to.land, (t - from.top) / (from.land - from.top)) : to.land + t - from.land;
}
