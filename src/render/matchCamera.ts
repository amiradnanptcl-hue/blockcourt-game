// Behind the team with the ball, looking at the basket that team attacks. The basket in play
// is always ahead of the eye and seen from the front, at either end. When the ball changes
// hands the camera goes round the play to the other side, in one sweep the eye can follow,
// and the stick follows the picture, so up is always into the screen. One against one it
// stays with the person and never lets them drop off the bottom of the picture. Three a side
// it stays with the ball, from further back, so that the team-mates out wide are in the
// picture too. Five a side, in the arena, it rides low behind the ball with a wide lens, so
// that the players are large and the stands rise behind them, and it moves in as the ball
// nears the basket. For a lay-up or a dunk it comes right in, low, and looks up at the ring.
import { MathUtils, type PerspectiveCamera, Vector3 } from "three";
import { BACKBOARD_FACE_Z } from "../sim/constants";
import { finishes } from "../sim/finish";
import { attackSign, HALF_WIDTH, HOOP_Z } from "../sim/match/court";
import { Act, BallMode, MatchPhase, type MatchState, Play } from "../sim/match/state";

const HEIGHT = 7.4;
const BACK = 9.6;
/** How far beyond the ball, up the court, the camera aims. */
const AHEAD = 1.0;
const AIM_HEIGHT = 1.0;
/** The person is kept at least this far up from the bottom edge, in metres of court. */
const KEEP = 4.0;
/** Share of the person's sideways movement the camera follows. */
const PAN = 0.94;
/**
 * An upright phone sees a strip only five metres wide at the player's feet, so the camera
 * cannot slide across to the ball without losing the player. It stays with the player and
 * turns instead, towards the ball and the middle of the court, by up to this slope (about
 * nine degrees), which keeps the basket in the picture from out wide.
 */
const TURN = 0.165;
/** Metres off the camera's line at which the turn is complete. */
const TURN_OVER = 3.6;
/** With the ball this far from the person, in metres, the camera starts to draw back. */
const NEAR = 2.5;
const FAR = 8;
const DRAW_BACK = 4.2;
/** From a corner the basket is far off to one side, so the camera draws back until it fits. */
const BASKET_FIT = 2.75;
const DRAW_MOST = 7;
/** Metres the camera rises for each metre it draws back, to keep looking down at the same angle. */
const DRAW_UP = 0.76;
const FOLLOW = 4.6;
const PUNCH_FOV = 2.2;
/** A dunk is felt through the floor: how far the eye jumps, in metres, how fast it shakes, and how fast that dies away. */
const THUD = 0.075;
const THUD_SHAKE = 46;
const THUD_DIES = 11;

/**
 * Teams. Metres of court either side of the ball that have to be in the picture at the
 * ball's own depth: enough for the corners of a set attack of five, or the wings of three.
 * On an upright phone that puts the camera about twice as far back, and the players come
 * out about half the size.
 */
const TEAM_WIDE = 6.2;
const TEAM_WIDE_THREE = 5.5;
/** The camera never comes in closer than the one-against-one view, or goes further than this. */
const TEAM_MOST = 2.1;
/**
 * The camera stays on the middle of the court, where it shows both wings, until the ball is
 * this far out. Then it slides across only as far as it must to keep the ball in the picture.
 */
const TEAM_HOLD = 3.6;
const TEAM_ACROSS = 3.4;
/** Share of the camera's own offset that it looks at, so it turns in towards the middle. */
const TEAM_TURN = 0.7;
/** It stops this far short of the far basket and of the near one, so a shot does not drag it along. */
const TEAM_FAR = 5;
const TEAM_NEAR = 2.5;
const TEAM_FOLLOW = 3.4;

/**
 * Five a side. How far behind the ball it stands, how high, and how steeply it looks down, in
 * degrees: while the ball is brought up, at the top of a set attack, and at the basket. At the
 * top it draws back just far enough for the wings to be in the picture on an upright phone.
 */
const ARENA_UP = { back: 9.4, up: 7.1, down: 21 };
const ARENA_SET = { back: 11.3, up: 8.1, down: 21.5 };
const ARENA_IN = { back: 8.5, up: 6.4, down: 20.5 };
/** For a lay-up or a dunk: in close behind it, and low. */
const ARENA_FINISH = { back: 4.6, up: 3.1, down: 14 };
/** It moves in between these two distances of the ball from the basket, in metres. */
const ARENA_NEAR = 1.6;
const ARENA_FAR = 7;
/** And it draws back for a set attack between these two. */
const ARENA_SETTING = 9;
const ARENA_COMING = 14;
/** The lens upright and on a wide screen, in degrees from top to bottom. */
const ARENA_LENS = 75;
const ARENA_LENS_WIDE = 50;
/** It stays on the middle of the court until the ball is this far out, and then goes across with it. */
const ARENA_HOLD = 0.9;
/** But never so far that the basket is less than this from the edge of the picture, in metres. */
const ARENA_BASKET = 0.9;
/** Share of its own offset by which it stands further out still, so that it looks in towards the middle. */
const ARENA_TURN = 0.22;
/** How near the attacked basket it follows the ball, and how near it follows a shot, so the shooter stays in the picture. */
const ARENA_SHORT = 1.2;
const ARENA_SHOT = 3.4;
/** It never backs further than this from halfway, which keeps it out of the seats. */
const ARENA_END = 8.6;
const ARENA_FOLLOW = 3.6;

/**
 * How quickly it goes in for a finish at the basket and comes out again, and for how many steps
 * after one goes in it stays to see who did it. Off the arena it comes in by this share.
 */
const RIM_IN = 7;
const RIM_OUT = 2.4;
const RIM_FOLLOW = 5;
const RIM_STAYS = 210;
const RIM_SHARE = 0.32;

/** Seconds the camera takes to go half way round the play when the ball changes hands. */
const SWING = 0.85;
/** A turn this close to half way round could go either way, so it goes round the outside. */
const EITHER_WAY = 0.35;
/**
 * A basket is drawn from the front only. From behind, its board and post would stand
 * between the camera and the play. It goes as the camera passes the line of its board, where
 * the board is edge on and there is nothing of it to see, and comes back the same way. This
 * much either side of that line, in metres, nothing changes, so it cannot flicker.
 */
const EDGE = 0.25;
const BOARD_Z = HOOP_Z - BACKBOARD_FACE_Z;

const wantLook = new Vector3();
const wantOff = new Vector3();
const aim = new Vector3();

/** One of the arena's three numbers, with the ball `near` the basket, `coming` up the court, or somebody at the `rim`. */
function view(k: keyof typeof ARENA_SET, near: number, coming: number, rim: number): number {
  const v = ARENA_SET[k] + (ARENA_IN[k] - ARENA_SET[k]) * near + (ARENA_UP[k] - ARENA_SET[k]) * coming;
  return v + (ARENA_FINISH[k] - v) * rim;
}

/** Whether somebody of `team` is going up at the basket, or has only just scored that way. */
function atTheRim(s: MatchState, team: number): boolean {
  for (let i = 0; i < s.players.length; i++) {
    const p = s.players[i];
    if (p && p.team === team && p.act === Act.Shoot && finishes(p.kind)) return true;
  }
  const by = s.last.kind === Play.Make && s.tick - s.last.tick < RIM_STAYS ? s.players[s.last.by] : undefined;
  return by !== undefined && by.team === team && finishes(by.kind);
}

/** An angle brought into the half turn either side of nought. */
function wrap(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export class MatchCamera {
  /** Where it looks, on the court. */
  private readonly look = new Vector3();
  /** Where it stands from there, in its own terms: across, up, and back. */
  private readonly off = new Vector3();
  /** How far past that point it aims, as a share of how far back it stands. */
  private past = 0;
  /** Players a side in the match it was last shown. */
  private size = 1;
  /** The team it stands behind, or -1 before the first frame. */
  private behind = -1;
  /** The way it looks: nought is towards -z, half a turn is towards +z. */
  private yaw = 0;
  private yawFrom = 0;
  private yawTo = 0;
  /** How far through a sweep it is, from 0 to 1. */
  private swing = 1;
  private swingFor = SWING;
  private readonly hidden: [boolean, boolean] = [false, false];
  private punch = 0;
  /** How far it has come in for a finish at the basket, from 0 to 1. */
  private rim = 0;
  /** How much of a thud is still being felt, and how far through its shaking it is. */
  private thump = 0;
  private thumped = 0;
  private baseFov = 58;
  private fresh = true;
  /** It is a lesson at one end of the court, and is not to go round to the other with the ball. */
  stays = false;
  /** Half the width of the picture, in metres, a metre from the camera. */
  private half = 0.26;

  constructor(
    private readonly camera: PerspectiveCamera,
    /** The team whose player the one-against-one view stays with. */
    public me: number,
    /** For someone who has asked for less motion: cut to the other side instead of sweeping. */
    private readonly calm: boolean,
  ) {}

  /** The way the camera looks, in radians: nought is towards -z, and it grows turning to the right. */
  get heading(): number {
    return this.yaw;
  }

  /** Whether the camera is behind the basket at z = sign * HOOP_Z, which is then not drawn. */
  inTheWay(sign: number): boolean {
    return this.hidden[sign < 0 ? 0 : 1];
  }

  resize(aspect: number): void {
    // Upright phones keep the tall view; wider screens narrow it so the players stay large.
    if (this.size > 3) this.baseFov = aspect < 0.75 ? ARENA_LENS : ARENA_LENS_WIDE;
    else this.baseFov = aspect < 0.75 ? 58 : 46;
    this.camera.aspect = aspect;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
    this.half = Math.tan(MathUtils.degToRad(this.baseFov / 2)) * aspect;
  }

  /** The extra beat for a perfect release. */
  beat(): void {
    if (!this.calm) this.punch = 1;
  }

  /** Somebody has hold of the ring. */
  thud(): void {
    if (this.calm) return;
    this.thump = 1;
    this.thumped = 0;
  }

  /** Jump straight to the right place on the next frame instead of gliding there. */
  cut(): void {
    this.fresh = true;
  }

  update(s: MatchState, alpha: number, dt: number): void {
    if (s.size !== this.size) {
      this.size = s.size;
      this.resize(this.camera.aspect);
    }
    // While the ball is dead it stays where it was, so a basket is watched all the way in. After
    // a lay-up or a dunk it stays longer, on whoever did it, while the rest walk back.
    const scored = this.behind >= 0 && s.last.kind === Play.Make && atTheRim(s, this.behind);
    const dead = s.phase === MatchPhase.Dead || s.phase === MatchPhase.Break || s.phase === MatchPhase.Over;
    const held = dead || (scored && s.phase === MatchPhase.Reset && s.ballMode !== BallMode.Held);
    const on = (scored && s.phase !== MatchPhase.Live && s.players[s.last.by]) || s.ball;
    const ballX = on.px + (on.x - on.px) * alpha;
    const ballZ = on.pz + (on.z - on.pz) * alpha;
    const team = this.behind < 0 || !(held || (this.stays && !this.fresh)) ? s.offence : this.behind;
    if (team !== this.behind) this.turnTo(team, ballX);
    const rim = !this.calm && atTheRim(s, team);
    this.rim = this.fresh ? 0 : MathUtils.damp(this.rim, rim ? 1 : 0, rim ? RIM_IN : RIM_OUT, dt);
    if (this.swing < 1) {
      this.swing = Math.min(1, this.swing + dt / this.swingFor);
      this.yaw = this.yawFrom + (this.yawTo - this.yawFrom) * MathUtils.smoothstep(this.swing, 0, 1);
      if (this.swing === 1) this.yaw = this.yawFrom = this.yawTo = team === 0 ? 0 : Math.PI;
    }

    // From here on everything is in that team's own terms: `end` is the sign of z at the end
    // it comes from, across is to the camera's right, and depth grows towards the camera.
    const end = -attackSign(team);
    const ballA = ballX * end;
    const ballD = ballZ * end;
    if (s.size > 3) {
      const short = s.ballMode === BallMode.Shot && !rim ? ARENA_SHOT : ARENA_SHORT;
      const depth = MathUtils.clamp(ballD, -(HOOP_Z - short), ARENA_END);
      const out = Math.hypot(ballA, depth + HOOP_Z);
      const near = 1 - MathUtils.smoothstep(out, ARENA_NEAR, ARENA_FAR);
      const coming = MathUtils.smoothstep(out, ARENA_SETTING, ARENA_COMING);
      const back = view("back", near, coming, this.rim);
      const up = view("up", near, coming, this.rim) - AIM_HEIGHT;
      const tilt = MathUtils.degToRad(view("down", near, coming, this.rim));
      // Half the width of the picture at the basket, which has to stay in it.
      const most = this.half * ((back + depth + HOOP_Z) * Math.cos(tilt) + up * Math.sin(tilt)) - ARENA_BASKET;
      const across = Math.sign(ballA) * MathUtils.clamp(Math.abs(ballA) - ARENA_HOLD, 0, Math.max(0, most));
      wantLook.set(across * end, AIM_HEIGHT, depth * end);
      wantOff.set(across * ARENA_TURN, up, back);
      this.settle(dt, rim ? RIM_FOLLOW : ARENA_FOLLOW, up / Math.tan(tilt) / back - 1);
      return;
    }
    if (s.size > 1) {
      // How much further back the team view has to stand for this shape of screen.
      const wide = s.size > 3 ? TEAM_WIDE : TEAM_WIDE_THREE;
      const k = MathUtils.clamp(wide / (this.half * Math.hypot(HEIGHT, BACK)), 1, TEAM_MOST);
      const depth = MathUtils.clamp(ballD, -(HOOP_Z - TEAM_FAR), HOOP_Z - TEAM_NEAR);
      const out = Math.abs(ballA) - TEAM_HOLD;
      const across = out > 0 ? Math.sign(ballA) * Math.min(out, TEAM_ACROSS) : 0;
      wantLook.set(across * TEAM_TURN * end, AIM_HEIGHT, (depth - AHEAD * k) * end);
      wantOff.set(across * (1 - TEAM_TURN), HEIGHT * k - AIM_HEIGHT, (BACK + AHEAD) * k).multiplyScalar(1 - RIM_SHARE * this.rim);
      this.settle(dt, TEAM_FOLLOW);
      return;
    }
    const p = s.players[this.me];
    if (!p) return;
    const meA = (p.px + (p.x - p.px) * alpha) * end;
    const meD = (p.pz + (p.z - p.pz) * alpha) * end;

    // How far the ball has got away from the person: across, and up the court past the picture.
    const gap = Math.abs(ballA - meA) + 0.5 * Math.max(0, meD - KEEP - ballD);
    const wide = MathUtils.clamp((gap - NEAR) / (FAR - NEAR), 0, 1);
    const depth = MathUtils.clamp(Math.max(ballD, meD - KEEP - 2 * wide), -HOOP_Z, HOOP_Z);
    const across = MathUtils.clamp(PAN * meA, -(HALF_WIDTH - 1.5), HALF_WIDTH - 1.5);
    const forBall = DRAW_BACK * wide;
    const forBasket = BASKET_FIT * Math.abs(across) - (depth + BACK + HOOP_Z);
    const draw = MathUtils.clamp(Math.max(forBall, forBasket), 0, DRAW_MOST);
    const turn = TURN * MathUtils.clamp((0.35 * ballA - across) / TURN_OVER, -1, 1);
    const reach = BACK + AHEAD + draw;
    wantLook.set((across + turn * reach) * end, AIM_HEIGHT, (depth - AHEAD) * end);
    wantOff.set(-turn * reach, HEIGHT + DRAW_UP * draw - AIM_HEIGHT, reach).multiplyScalar(1 - RIM_SHARE * this.rim);
    this.settle(dt, FOLLOW);
  }

  /** Starts round to the other side, behind `team`. */
  private turnTo(team: number, ballX: number): void {
    const target = team === 0 ? 0 : Math.PI;
    if (this.behind < 0 || this.fresh || this.calm) {
      this.fresh = true;
      this.yaw = this.yawFrom = this.yawTo = target;
      this.swing = 1;
    } else {
      let by = wrap(target - this.yaw);
      if (Math.abs(by) > Math.PI - EITHER_WAY) {
        // Half way round either way. It goes round the ball's side of the court, where it
        // looks back across the floor and not out at the street.
        const side = Math.sin(this.yaw + by / 2) < 0 ? 1 : -1;
        if (side !== (ballX >= 0 ? 1 : -1)) by -= Math.sign(by) * 2 * Math.PI;
      }
      this.yawFrom = this.yaw;
      this.yawTo = this.yaw + by;
      this.swing = 0;
      this.swingFor = SWING * Math.max(0.35, Math.abs(by) / Math.PI);
    }
    this.behind = team;
  }

  /** Glides to where the camera wants to be, and points it. `past` is how far beyond that point it aims. */
  private settle(dt: number, follow: number, past = 0): void {
    if (this.fresh) {
      this.fresh = false;
      this.look.copy(wantLook);
      this.off.copy(wantOff);
      this.past = past;
    } else {
      const k = 1 - Math.exp(-follow * dt);
      this.look.lerp(wantLook, k);
      this.off.lerp(wantOff, k);
      this.past += (past - this.past) * k;
    }
    this.punch = MathUtils.damp(this.punch, 0, 7, dt);
    const cos = Math.cos(this.yaw);
    const sin = Math.sin(this.yaw);
    const at = this.camera.position;
    const offX = this.off.x * cos - this.off.z * sin;
    const offZ = this.off.x * sin + this.off.z * cos;
    at.set(this.look.x + offX, this.look.y + this.off.y, this.look.z + offZ);
    this.camera.lookAt(aim.set(this.look.x - offX * this.past, this.look.y, this.look.z - offZ * this.past));
    if (this.thump > 0.004) {
      this.thumped += dt;
      this.thump *= Math.exp(-THUD_DIES * dt);
      at.y -= THUD * this.thump * Math.sin(THUD_SHAKE * this.thumped);
    }
    const fov = this.baseFov - PUNCH_FOV * this.punch;
    if (Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();

    for (let i = 0; i < 2; i++) {
      const behindBy = (i === 0 ? -1 : 1) * at.z - BOARD_Z;
      this.hidden[i] = behindBy > (this.hidden[i] ? -EDGE : EDGE);
    }
  }
}
