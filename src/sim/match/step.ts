// One 120 Hz step of a match: thumbs in, new state out. No luck anywhere in here: the same
// state and the same commands always give the same next state.
import { launchAt, stepBall } from "../ball";
import { BALL_RADIUS, DT, GRAVITY, RIM_HEIGHT, SIM_HZ } from "../constants";
import { emit, EventType, type SimEvents } from "../events";
import { type Carry, carried, DUNK_GRAB, DUNK_OVER, dunks, finishes, Kind, launchFinish, leaves, overRing, reachAhead, rise, timing } from "../finish";
import { clamp, lerp } from "../math";
import { pointsFrom } from "../rules";
import { type AimError, aimError, Grade, gradeRelease, HOT_STREAK, REACH, strayFrom, tooFar, windowScale } from "../shot";
import { commandAway, commandHeld, commandLag, commandMove, commandMx, commandMz, commandPass, commandSwipe, Move, NEUTRAL, packCommand, STICK_MAX } from "./command";
import { attackSign, FREE_THROW_OUT, HALF_LENGTH, HALF_WIDTH, HOOP_Z, PLAYER_RADIUS, toHoop, toWorld } from "./court";
import { think, thinkAtLine } from "./cpu";
import { guided } from "./guide";
import { CATCH_TICK, crossAt, crossFloor, crossTicks, dribbleAt, PUSH_TICK, type Spot, Style } from "./dribble";
import { type Glide, glide, handFor, kindGiven, offer } from "./finishing";
import { spotAcross, spotOut } from "./formation";
import { ahead, pickReceiver } from "./read";
import type { MatchRules, Skill } from "./rules";
import { Act, type Athlete, BallMode, type Brain, handBall, markInbound, matchupOf, MatchPhase, type MatchState, Play, pointOf, Stop, teamOf } from "./state";
import { easeOf, tempered } from "./temper";
import {
  around,
  endTrick,
  fading,
  flourish,
  LOB_IDEAL,
  LOB_MEET,
  lobCall,
  lobOffered,
  lobTo,
  meeting,
  onFire,
  rounded,
  runUp,
  shake,
  sideStep,
  speedTo,
  spin,
  SPIN_TICKS,
  spinHold,
  stepBack,
  Trick,
  whirl,
} from "./tricks";
import {
  ACCEL,
  AIR_DRAG,
  BACK_OWN,
  BACK_OWN_ACROSS,
  BACK_SPEED,
  BACK_THEIRS,
  BACK_THEIRS_ACROSS,
  BACK_TICKS,
  BASKET_HOLD,
  BLOCK_ASIDE,
  BLOCK_BACK,
  BLOCK_GRACE,
  BLOCK_OVER,
  BLOCK_OWN,
  BLOCK_REACH,
  BLOCK_TICKS,
  BLOCK_UP,
  BREAK_TICKS,
  BURST_SPEED,
  BURST_TICKS,
  CATCH_HEIGHT,
  CATCH_REACH,
  CATCH_TICKS,
  CHEST_AHEAD,
  CHEST_HEIGHT,
  CHEST_TICKS,
  CLOSE_FADE,
  CLOSE_RANGE,
  CLOSE_SCALE,
  CONTEST_CONE,
  CONTEST_FAR,
  CONTEST_NEAR,
  CONTEST_SHRINK,
  COVER_GAP,
  CROSS_COOL,
  DECEL,
  DRIBBLE_SPEED,
  DRIBBLE_TICKS,
  DUNK_CONTEST,
  EURO_PAST,
  EURO_PUSH,
  EURO_SHIELD,
  EURO_SPEED,
  FADE_CALL,
  FADE_CLEAR,
  FADE_SOONER,
  FADE_SPEED,
  FADE_TIGHT,
  FALL_FASTER,
  FOUL_BODY,
  FOUL_CLOSING,
  FOUL_HEIGHT,
  FOUL_HOLD,
  FREE_FOULS,
  FT_GAP,
  FT_RETURN,
  FT_WAIT,
  GATHER_TICKS,
  GIVE_AND_GO,
  GUARD_START,
  HANDS_DOWN,
  HANDS_UP_SPEED,
  HAND_REACH,
  INTERCEPT_REACH,
  INTERCEPT_UP,
  JUMP_CROUCH,
  JUMP_LAND,
  JUMP_RISE,
  LANE_ACROSS,
  LANE_HIGH,
  LANE_LOW,
  LANE_MID,
  LEAD_STEP,
  LEGS_BURST,
  LEGS_SPEED,
  LINE_WAIT,
  LOB_AHEAD,
  LOB_CALL,
  LOB_HEIGHT,
  LOB_LEAST,
  LOB_MOST,
  LOB_PUSH,
  LOB_SPEED,
  LOB_TAKE,
  LOWER_TICKS,
  MARK_GAP,
  MATE_REACH,
  MAX_RESET,
  MIN_RESET,
  MIN_THROW,
  OFF_BALANCE,
  OUT_MARGIN,
  PASS_FAST,
  PASS_GAIN,
  PASS_GRACE,
  PASS_HEIGHT,
  PASS_LEAD,
  PASS_OVERRUN,
  PASS_OWN,
  PASS_SLOW,
  PICKUP_REACH,
  PUSH_TICKS,
  REACH_HIT,
  REACH_MISS_STUN,
  RESTART_CLOCK,
  ROUND_TIGHT,
  RUN_SPEED,
  SEATS_BOUNCE,
  SEATS_OUT,
  SETTLE_SPEED,
  SHIELD_FAR,
  SHIELD_LEAD,
  SHIELD_NEAR,
  SHOT_BRAKE,
  SLIDE_SPEED,
  SPACING,
  SPIN_ASIDE,
  SPIN_PACE,
  SPIN_TAKE,
  SPOT_INSET,
  STANCE_FAR,
  STANCE_NEAR,
  STANCE_TURN,
  STEAL_HEIGHT,
  STEAL_REACH,
  STOLEN_STUN,
  TAP_TICKS,
  THROW_AHEAD,
  THROW_HEIGHT,
  TOSS_LEAST,
  TOSS_MOST,
  TOSS_SPEED,
  TOSS_STILL,
  TURN,
  WALK_ACCEL,
  WALK_BRAKE,
  WALK_CLEAR,
  WALK_MOST,
  WALK_SETTLE,
  WALK_SPEED,
  WALK_STROLL,
  WHISTLE_HOLD,
} from "./tuning";

export const JUMP_END = JUMP_CROUCH + 2 * JUMP_RISE + JUMP_LAND;

/** Where a dribble has the ball in the hand and going neither up nor down: where one starts. */
const IN_HAND = DRIBBLE_TICKS >> 1;

const hands: Carry = { f: 0, s: 0, y: 0 };
const spot: Spot = { across: 0, ahead: 0, y: 0 };
const aim: AimError = { along: 0, across: 0 };
const run: Glide = { vx: 0, vz: 0, rate: 0 };
/** How well the players nobody steers play at this step, by team: a computer that gives way is written into the second. */
const minds: (Skill | undefined)[] = [undefined, undefined];
const soft: Skill = {
  react: 0, aimSpread: 0, guardGap: 0, positionError: 0, stealRate: 0, blockRate: 0, fakeBite: 0, shotRange: 0, openNeed: 0, pace: 0, care: 0, pass: 0, drive: 0, three: 0, tricks: 0,
};
const facing = { c: 1, n: 0 };
const meet = { x: 0, y: 0, z: 0 };

/** Height of the feet in a block or rebound jump, `t` steps after the button was let go. */
export function leap(t: number): number {
  const s = (t - JUMP_CROUCH) / SIM_HZ;
  const rise = JUMP_RISE / SIM_HZ;
  if (s <= 0 || s >= 2 * rise) return 0;
  return GRAVITY * s * (rise - s / 2);
}

/** Height of a player's feet above the floor. */
export function feetHeight(p: Pick<Athlete, "act" | "t" | "kind">): number {
  if (p.act === Act.Shoot) return rise(p.kind, p.t);
  if (p.act === Act.Jump) return leap(p.t);
  return 0;
}

/** How wide the timing windows are from `distance`, before any defender is counted. */
export function rangeScale(distance: number, streak: number): number {
  const close = lerp(CLOSE_SCALE, 1, clamp((distance - CLOSE_RANGE) / CLOSE_FADE, 0, 1));
  return windowScale(distance, streak) * close;
}

/** How much the defence is bothering a shot by player `i`, from 0 to 1: its most bothersome defender. */
export function contestOn(s: MatchState, i: number): number {
  const p = s.players[i];
  if (!p) return 0;
  const hx = -p.x;
  const hz = attackSign(p.team) * HOOP_Z - p.z;
  const h = Math.sqrt(hx * hx + hz * hz);
  const from = p.team === 0 ? s.size : 0;
  let most = 0;
  for (let k = from; k < from + s.size; k++) {
    const q = s.players[k];
    if (!q) continue;
    const rx = q.x - p.x;
    const rz = q.z - p.z;
    const d = Math.sqrt(rx * rx + rz * rz);
    if (d < 1e-6 || h < 1e-6) return 1;
    // Only a defender on the basket side of the shooter is in the way.
    const cos = (rx * hx + rz * hz) / (d * h);
    const inFront = clamp(cos / CONTEST_CONE, 0, 1);
    const near = clamp((CONTEST_FAR - d) / (CONTEST_FAR - CONTEST_NEAR), 0, 1);
    const up = q.act === Act.Up || q.act === Act.Jump ? 1 : q.act === Act.Free ? HANDS_DOWN : OFF_BALANCE;
    const c = inFront * near * up;
    if (c > most) most = c;
  }
  return p.trick === Trick.Fade ? most * FADE_CLEAR : most;
}

/** How much that counts against the way the ball is being put up: not at all at the line, and half as much for a dunk. */
function bother(s: MatchState, i: number): number {
  if (s.phase === MatchPhase.FreeThrow) return 0;
  return contestOn(s, i) * (dunks(s.players[i]?.kind ?? Kind.Jumper) ? DUNK_CONTEST : 1);
}

/** How far a player is from the ring they attack, over the floor. */
export function hoopDistance(p: Pick<Athlete, "team" | "x" | "z">): number {
  const hz = attackSign(p.team) * HOOP_Z - p.z;
  return Math.sqrt(p.x * p.x + hz * hz);
}

/** The timing window scale the shot player `i` is taking would get if it were let go now. */
export function shotScale(s: MatchState, i: number): number {
  const p = s.players[i];
  if (!p) return 1;
  let distance = hoopDistance(p);
  // A kinder window is for shots that anybody takes. From the other half it is no help to anyone.
  const wide = lerp(s.windows, 1, strayFrom(distance) - 1);
  // A finish is let go up at the ring, wherever it began.
  if (finishes(p.kind) && distance > CLOSE_RANGE) distance = CLOSE_RANGE;
  const hard = p.trick === Trick.Round ? ROUND_TIGHT : p.trick === Trick.Fade ? FADE_TIGHT : 1;
  // At the line a run of makes in play counts for nothing.
  const hot = s.phase !== MatchPhase.FreeThrow && onFire(s, p.team);
  return rangeScale(distance, hot ? HOT_STREAK : 0) * wide * hard * (1 - CONTEST_SHRINK * bother(s, i));
}

function setLast(s: MatchState, kind: Play, team: number, by = -1): void {
  s.last.kind = kind;
  s.last.team = team;
  s.last.tick = s.tick;
  s.last.by = by;
}

function fullShotClock(rules: MatchRules): number {
  return rules.shotClockSeconds * SIM_HZ;
}

/** How well the players of `team` that nobody steers play just now: a person's team-mates, or the computer against them. */
function mindOf(s: MatchState, rules: MatchRules, team: number): Skill | undefined {
  const skill = rules.skills[team];
  if (!skill) return rules.mates[team];
  const ease = easeOf(s, rules, team);
  return ease === 0 ? skill : tempered(skill, ease, soft);
}

// ---------------------------------------------------------------- teams

function resetBrain(brain: Brain): void {
  brain.until = 0;
  brain.hold = false;
  brain.shootAt = -1;
  brain.jumpAt = -1;
  brain.tapAt = -1;
  brain.swipe = 0;
  brain.move = Move.Cross;
  brain.shotCall = 0;
  brain.driving = false;
  brain.round = 0;
  brain.mindedAt = -1;
  brain.cutT = 0;
  brain.passTo = -1;
  brain.helpOn = -1;
  brain.astray = 0;
}

/** Puts the person on `team` in charge of player `to`. The one they leave plays on by itself. */
function setControl(s: MatchState, team: number, to: number): void {
  if (s.computer[team]) return;
  const old = s.control[team] ?? -1;
  if (old === to) return;
  s.control[team] = to;
  // While the person is away the computer has both players, and neither is disturbed. Who
  // the person would be steering is still kept, for the step they come back.
  if (s.away[team]) return;
  const was = s.players[old];
  const brain = s.brains[old];
  // Whatever the thumb was in the middle of stays behind with the old player, and comes to nothing.
  if (was) was.armed = false;
  if (brain) resetBrain(brain);
  const now = s.players[to];
  if (now) {
    // A thumb still down does nothing with the new player until it is lifted and pressed again.
    now.held = s.buttons[team] === true;
    now.armed = false;
  }
}

/** Whether the person on `team` is at the controls: it has one, and they are not away. */
function steered(s: MatchState, team: number): boolean {
  return !s.computer[team] && !s.away[team];
}

/**
 * Notes who is away at this step. The computer stands in from the step the mark appears to
 * the step it goes, with the player the person was steering.
 */
function noteAway(s: MatchState, commands: readonly number[]): void {
  for (let t = 0; t < 2; t++) {
    const away = !s.computer[t] && commandAway(commands[t] ?? NEUTRAL);
    if (away === s.away[t]) continue;
    s.away[t] = away;
    // Whatever the thumb, or the computer, was in the middle of with that player comes to nothing.
    const i = s.control[t] ?? -1;
    const p = s.players[i];
    const brain = s.brains[i];
    if (p) p.armed = false;
    if (brain) resetBrain(brain);
  }
}

/** Each person follows the ball: the one whose team has it steers player `i`, who has it, and the other its defender. */
function follow(s: MatchState, i: number): void {
  const team = teamOf(s, i);
  setControl(s, team, i);
  setControl(s, 1 - team, matchupOf(s, i));
}

/** From the next step the ball eases from wherever it is to where the hands want it, over `ticks` steps or more. */
function settle(s: MatchState, ticks: number): void {
  s.catchT = s.catchN = ticks;
  s.fall = 0;
}

/**
 * The ball that `p` dribbles is wanted in both hands. A ball in the air has nobody's hand on it: one
 * that is on its way down goes on to the floor, only faster, and is gathered as it comes up.
 */
function gather(s: MatchState, p: Athlete, ticks: number): void {
  const loose = s.catchT === 0;
  settle(s, ticks);
  if (!loose) return;
  let left = -1;
  if (p.cross > 0) left = p.cross - CATCH_TICK;
  else if (s.bounce === 0) left = 0;
  else if (s.bounce >= PUSH_TICK) left = DRIBBLE_TICKS - s.bounce;
  if (left >= 0) s.fall = Math.ceil((left + 1) / FALL_FASTER);
}

/** Player `i` has the ball in its hands. */
function takeBall(s: MatchState, i: number): void {
  const p = s.players[i];
  if (p) {
    p.cross = 0;
    endTrick(p);
  }
  s.lob = false;
  s.holder = i;
  s.heldSince = s.tick;
  s.offence = teamOf(s, i);
  s.lastTouch = i;
  s.ballMode = BallMode.Held;
  s.shooter = -1;
  s.rimSeen = false;
  s.passTo = -1;
  s.throwT = 0;
  settle(s, CATCH_TICKS);
  s.bounce = IN_HAND;
  follow(s, i);
}

/** Gives the person on `team` the team-mate nearest the ball, other than the one they have. */
function switchPlayer(s: MatchState, team: number): void {
  const now = s.control[team] ?? -1;
  const from = team * s.size;
  let best = -1;
  let bestD = 0;
  for (let k = from; k < from + s.size; k++) {
    const p = s.players[k];
    if (!p || k === now) continue;
    const dx = s.ball.x - p.x;
    const dz = s.ball.z - p.z;
    const d = dx * dx + dz * dz;
    if (best < 0 || d < bestD) {
      best = k;
      bestD = d;
    }
  }
  if (best >= 0) setControl(s, team, best);
}

// ---------------------------------------------------------------- the ball

/** Moves the ball one step, seen from the basket at z = sign * HOOP_Z. */
function fly(s: MatchState, sign: number, ev: SimEvents): void {
  const b = s.ball;
  const from = ev.count;
  toHoop(b, sign);
  stepBall(b, ev);
  toWorld(b, sign);
  // Whatever the ball hit was reported in that basket's own terms.
  for (let k = from; k < ev.count; k++) {
    const e = ev.items[k];
    if (!e) continue;
    e.x = -sign * e.x;
    e.z = sign * (HOOP_Z - e.z);
    // It is whoever shot it who scores, or misses.
    e.by = s.shooter;
  }
}

/** Nobody's ball: it goes where it goes, as far as the seats. */
function coast(s: MatchState, ev: SimEvents): void {
  const b = s.ball;
  b.done = true;
  fly(s, b.z < 0 ? -1 : 1, ev);
  const x = HALF_WIDTH + SEATS_OUT;
  const z = HALF_LENGTH + SEATS_OUT;
  if (b.x > x || b.x < -x) {
    b.x = b.x > 0 ? x : -x;
    b.vx *= -SEATS_BOUNCE;
  }
  if (b.z > z || b.z < -z) {
    b.z = b.z > 0 ? z : -z;
    b.vz *= -SEATS_BOUNCE;
  }
}

/** Keeps the ball in the holder's hands: bouncing at the side, or carried up into a shot. */
function carry(s: MatchState, ev: SimEvents): void {
  const p = s.players[s.holder];
  const b = s.ball;
  if (!p) return;
  b.px = b.x;
  b.py = b.y;
  b.pz = b.z;

  // Where the dribble has the ball: beside the body, further ahead at speed unless somebody is
  // in the way, or going from one hand to the other.
  const speed = Math.sqrt(p.vx * p.vx + p.vz * p.vz);
  const free = clamp((ahead(s, s.holder) - SHIELD_NEAR) / (SHIELD_FAR - SHIELD_NEAR), 0, 1);
  const lead = clamp(speed / DRIBBLE_SPEED, 0, 1) * lerp(SHIELD_LEAD, 1, free);
  s.lead += clamp(lead - s.lead, -LEAD_STEP, LEAD_STEP);
  let side = p.side;
  let floor = false;
  // On its way down when both hands want it. It is the rest of these steps that this one skips.
  const falling = s.fall > 0;
  if (falling) {
    s.fall--;
    if (p.cross > 0) p.cross = Math.max(CATCH_TICK, p.cross - FALL_FASTER + 1);
    else s.bounce = s.fall === 0 ? DRIBBLE_TICKS : s.bounce + FALL_FASTER - 1;
  }
  if (p.cross > 0) {
    const step = crossTicks(s.bounce) - p.cross;
    crossAt(s.bounce, step, s.lead, p.legs, spot);
    side = -side;
    floor = step === crossFloor(s.bounce);
  } else {
    // On the way round it is held, once the hand has it.
    const round = p.trick === Trick.Spin && !falling;
    if (round) spinHold(p.trickT, spot);
    else dribbleAt(s.bounce, s.lead, spot);
    floor = !round && (s.bounce === 0 || s.bounce === DRIBBLE_TICKS);
  }
  let x = p.x - p.fz * spot.across * side + p.fx * spot.ahead;
  let y = spot.y;
  let z = p.z + p.fx * spot.across * side + p.fz * spot.ahead;
  // The last step of a change of hands: from the next, the bounce goes on in the other one.
  if (p.cross === 1) s.bounce = CATCH_TICK;

  if (falling) {
    // Straight down from where it is, and along with the body. Which hand is to have it next is no business of its.
    x = b.x + p.x - p.px;
    z = b.z + p.z - p.pz;
    if (s.fall === 0) {
      p.cross = 0;
      s.bounce = 0;
      emit(ev, EventType.Dribble, x, 0, z, speed, s.holder);
    } else if (p.cross === 0) s.bounce++;
  } else if (s.throwT > 0) {
    // In front of the chest, and pushed out towards the one it is for: slowly at first, and up before out.
    const q = s.players[s.throwTo];
    const dx = q ? q.x - p.x : p.fx;
    const dz = q ? q.z - p.z : p.fz;
    const d = Math.sqrt(dx * dx + dz * dz);
    const push = s.lob ? LOB_PUSH : PUSH_TICKS;
    const u = (push - s.throwT) / (push - 1);
    const out = s.lob ? LOB_AHEAD : lerp(CHEST_AHEAD, THROW_AHEAD, u * u);
    x = p.x + (d > 1e-6 ? dx / d : p.fx) * out;
    y = lerp(CHEST_HEIGHT, s.lob ? LOB_HEIGHT : THROW_HEIGHT, u * (2 - u));
    z = p.z + (d > 1e-6 ? dz / d : p.fz) * out;
  } else if (p.act === Act.Shoot) {
    carried(p.kind, p.t, hands);
    const hx = -p.x;
    const hz = attackSign(p.team) * HOOP_Z - p.z;
    const h = Math.sqrt(hx * hx + hz * hz);
    const ux = h > 1e-6 ? hx / h : p.fx;
    const uz = h > 1e-6 ? hz / h : p.fz;
    let f = finishes(p.kind) ? reachAhead(p.kind, hands.f, h) : hands.f;
    let to = hands.s * p.side;
    if (p.trick === Trick.Round) {
      // The ball goes round with the body that has it.
      around(rounded(p.t, p.t - p.trickT), facing);
      const n = facing.n * p.trickDir;
      const ahead = f * facing.c - to * n;
      to = to * facing.c + f * n;
      f = ahead;
    }
    x = p.x + ux * f - uz * to;
    y = hands.y;
    z = p.z + uz * f + ux * to;
  } else if (p.act === Act.Jump) {
    // Caught in the air: held high until the feet are down.
    x = p.x + p.fx * 0.25;
    y = 1.75 + leap(p.t);
    z = p.z + p.fz * 0.25;
  } else {
    if (floor && (s.phase === MatchPhase.Live || s.phase === MatchPhase.FreeThrow)) emit(ev, EventType.Dribble, x, 0, z, speed, s.holder);
    // A ball still settling into the hand waits there for it, and so does one that is carried round.
    if (p.cross === 0 && s.catchT === 0 && p.trick !== Trick.Spin) {
      s.bounce++;
      if (s.bounce >= DRIBBLE_TICKS) s.bounce = 0;
    }
  }

  if (s.catchT > 0 && !falling) {
    // On its way to the hands from wherever it was, as a ball flies. One tossed to somebody still walking is thrown to where they will be.
    if (s.phase === MatchPhase.Reset) {
      const still = clamp((s.catchT - 1) / TOSS_STILL, 0, 1);
      x += (p.markX - p.x) * still;
      z += (p.markZ - p.z) * still;
    }
    if (s.catchT === s.catchN) {
      s.gapX = b.x - x;
      s.gapY = b.y - y;
      s.gapZ = b.z - z;
      const far = Math.sqrt(s.gapX * s.gapX + s.gapY * s.gapY + s.gapZ * s.gapZ);
      s.catchT = s.catchN = Math.max(s.catchN, Math.ceil((far / SETTLE_SPEED) * SIM_HZ));
    }
    s.catchT--;
    const off = s.catchT / s.catchN;
    x += s.gapX * off;
    y += s.gapY * off + (GRAVITY * DT * DT * s.catchT * (s.catchN - s.catchT)) / 2;
    z += s.gapZ * off;
  }
  b.x = x;
  b.y = y;
  b.z = z;
  b.vx = p.vx;
  b.vy = 0;
  b.vz = p.vz;
}

// ---------------------------------------------------------------- stops and restarts

/** A dunk with no ball to put down, or no ring in reach, ends in an ordinary landing. */
function cutShort(p: Athlete): void {
  if (dunks(p.kind)) p.kind = Kind.Short;
}

function stopPlay(s: MatchState, rules: MatchRules, stop: Stop, next: number, x: number, z: number): void {
  const shooting = s.players[s.holder];
  if (shooting && shooting.act === Act.Shoot) {
    // The whistle came before the ball had gone. Still on its feet, the shooter stays there. In the air, it comes down.
    if (shooting.t < timing(shooting.kind).takeoff) {
      shooting.act = Act.Free;
      shooting.t = 0;
    } else cutShort(shooting);
  }
  if (next !== s.offence || stop === Stop.Basket) s.shotClock = fullShotClock(rules);
  else if (s.shotClock < RESTART_CLOCK) s.shotClock = Math.min(RESTART_CLOCK, fullShotClock(rules));
  s.offence = next;
  s.stop = stop;
  s.spotX = x;
  s.spotZ = z;
  s.phase = MatchPhase.Dead;
  s.phaseT = stop === Stop.Basket ? BASKET_HOLD : stop === Stop.Foul ? FOUL_HOLD : WHISTLE_HOLD;
  s.ballMode = BallMode.Dead;
  s.ball.done = true;
  s.holder = -1;
  s.shooter = -1;
  s.passTo = -1;
  s.fall = 0;
  s.throwT = 0;
  s.lob = false;
  s.rimSeen = false;
  s.sentT = -1;
}

/** Whether everybody has both feet on the floor. */
function grounded(s: MatchState): boolean {
  for (let i = 0; i < s.players.length; i++) {
    const p = s.players[i];
    if (p && feetHeight(p) > 0) return false;
  }
  return true;
}

/**
 * Marks for a restart where the ball went dead. The nearest attacker takes it there, with its
 * defender between it and the basket. The rest of that team take their places, clear of the
 * ball, and each of their defenders stands goal-side. Says who takes the ball.
 */
function markSpot(s: MatchState): number {
  const sign = attackSign(s.offence);
  const gz = sign * HOOP_Z;
  const first = s.offence * s.size;
  let taker = first;
  let least = 0;
  for (let k = first; k < first + s.size; k++) {
    const p = s.players[k];
    if (!p) continue;
    const dx = p.x - s.spotX;
    const dz = p.z - s.spotZ;
    const d = dx * dx + dz * dz;
    if (k === first || d < least) {
      taker = k;
      least = d;
    }
  }
  const mx = HALF_WIDTH - PLAYER_RADIUS;
  const mz = HALF_LENGTH - PLAYER_RADIUS;
  for (let k = first; k < first + s.size; k++) {
    const p = s.players[k];
    if (!p) continue;
    if (k === taker) {
      p.markX = s.spotX;
      p.markZ = s.spotZ;
      continue;
    }
    let x = spotAcross(s.size, p.role);
    let z = sign * (HOOP_Z - spotOut(s.size, p.role));
    let dx = x - s.spotX;
    let dz = z - s.spotZ;
    let d = Math.sqrt(dx * dx + dz * dz);
    if (d < SPACING) {
      if (d < 1e-6) {
        dx = s.spotX > 0 ? -1 : 1;
        dz = 0;
        d = 1;
      }
      x = s.spotX + (dx / d) * SPACING;
      z = s.spotZ + (dz / d) * SPACING;
    }
    p.markX = clamp(x, -mx, mx);
    p.markZ = clamp(z, -mz, mz);
  }
  const guard = matchupOf(s, taker);
  const other = (1 - s.offence) * s.size;
  for (let k = other; k < other + s.size; k++) {
    const p = s.players[k];
    const man = s.players[matchupOf(s, k)];
    if (!p || !man) continue;
    const hx = -man.markX;
    const hz = gz - man.markZ;
    const h = Math.sqrt(hx * hx + hz * hz);
    const want = k === guard ? GUARD_START : COVER_GAP;
    const gap = h > want + 1 ? want : h > 1 ? h - 1 : 0;
    p.markX = man.markX + (h > 1e-6 ? (hx / h) * gap : 0);
    p.markZ = man.markZ + (h > 1e-6 ? (hz / h) * gap : 0);
  }
  return taker;
}

/**
 * Marks for a free throw. The shooter is on the line. The defence has the place nearest the
 * basket on each side of the lane, the shooter's team the next place up on each side, and a
 * third defender the place above that. Everyone else waits behind the shooter.
 */
function markLine(s: MatchState): number {
  const taker = s.ftShooter;
  const shooter = s.players[taker];
  if (!shooter) return pointOf(s, s.offence);
  const sign = attackSign(shooter.team);
  const base = sign * HALF_LENGTH;
  let own = 0;
  let theirs = 0;
  for (let k = 0; k < s.players.length; k++) {
    const p = s.players[k];
    if (!p) continue;
    let across = 0;
    let out = HALF_LENGTH - HOOP_Z + FREE_THROW_OUT;
    if (k !== taker && p.team === shooter.team) {
      const n = own++;
      across = (n % 2 === 0 ? 1 : -1) * (n < 2 ? LANE_ACROSS : BACK_OWN_ACROSS);
      out = n < 2 ? LANE_MID : BACK_OWN;
    } else if (k !== taker) {
      const n = theirs++;
      across = (n % 2 === 0 ? -1 : 1) * (n < 3 ? LANE_ACROSS : BACK_THEIRS_ACROSS);
      out = n < 2 ? LANE_LOW : n === 2 ? LANE_HIGH : BACK_THEIRS;
    }
    p.markX = across;
    p.markZ = base - sign * out;
  }
  return taker;
}

/** Moves apart any two marks that are too close for two bodies. Whoever takes the ball keeps theirs. */
function spreadMarks(s: MatchState, taker: number): void {
  const mx = HALF_WIDTH - PLAYER_RADIUS;
  const mz = HALF_LENGTH - PLAYER_RADIUS;
  for (let pass = 0; pass < 6; pass++) {
    for (let i = 0; i < s.players.length; i++) {
      for (let j = i + 1; j < s.players.length; j++) {
        const a = s.players[i];
        const b = s.players[j];
        if (!a || !b) continue;
        let dx = b.markX - a.markX;
        let dz = b.markZ - a.markZ;
        let d = Math.sqrt(dx * dx + dz * dz);
        if (d >= MARK_GAP) continue;
        const short = MARK_GAP - d;
        if (d < 1e-6) {
          // On the very same spot: one of them stands off it, towards the middle of the court.
          dx = 0;
          dz = (a.markZ > 0 ? -1 : 1) * (j === taker ? -1 : 1);
          d = 1;
        }
        const share = i === taker ? 0 : j === taker ? 1 : 0.5;
        a.markX = clamp(a.markX - (dx / d) * short * share, -mx, mx);
        a.markZ = clamp(a.markZ - (dz / d) * short * share, -mz, mz);
        b.markX = clamp(b.markX + (dx / d) * short * (1 - share), -mx, mx);
        b.markZ = clamp(b.markZ + (dz / d) * short * (1 - share), -mz, mz);
      }
    }
  }
}

function beginReset(s: MatchState): void {
  let taker = pointOf(s, s.offence);
  if (s.ftLeft > 0) taker = markLine(s);
  else if (s.stop === Stop.Out || s.stop === Stop.ShotClock || s.stop === Stop.Foul) taker = markSpot(s);
  else markInbound(s);
  spreadMarks(s, taker);
  let far = 0;
  let least = MIN_RESET;
  for (let i = 0; i < s.players.length; i++) {
    const p = s.players[i];
    if (!p) continue;
    const dx = p.markX - p.x;
    const dz = p.markZ - p.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d > far) far = d;
    if (i === taker) least = Math.max(least, Math.round((d / WALK_SPEED) * SIM_HZ) + 2 * WALK_SETTLE);
    p.act = Act.Free;
    p.t = 0;
    p.stun = 0;
    p.armed = false;
    p.cross = 0;
    p.crossCool = 0;
    p.burst = 0;
    endTrick(p);
    const brain = s.brains[i];
    if (brain) {
      resetBrain(brain);
      brain.cutCool = 0;
    }
  }
  s.phase = MatchPhase.Reset;
  s.phaseT = Math.max(Math.min(Math.round((far / WALK_SPEED) * SIM_HZ) + WALK_SETTLE, MAX_RESET), least);
  s.lastTouch = taker;
  s.passTo = taker;
  follow(s, taker);
  s.graceT = 0;
  if (s.stop === Stop.Half) handBall(s, taker);
}

/** Tosses the dead ball to whoever takes the restart, in time to be there when they are. */
function toss(s: MatchState): void {
  const p = s.players[s.passTo];
  if (!p) return;
  const dx = p.markX - s.ball.x;
  const dz = p.markZ - s.ball.z;
  const ticks = clamp(Math.round((Math.sqrt(dx * dx + dz * dz) / TOSS_SPEED) * SIM_HZ), TOSS_LEAST, TOSS_MOST);
  if (s.phaseT >= ticks) return;
  s.holder = s.passTo;
  s.passTo = -1;
  s.heldSince = s.tick;
  s.ballMode = BallMode.Held;
  settle(s, s.phaseT + 1);
  s.bounce = IN_HAND;
  s.lead = 0;
}

function finish(s: MatchState, by: number, ev: SimEvents): void {
  // A person who is not there at the end has lost, whatever the score. With neither there, the score stands.
  const winner = s.away[0] !== s.away[1] ? (s.away[0] ? 1 : 0) : by;
  s.phase = MatchPhase.Over;
  s.winner = winner;
  if (s.ballMode === BallMode.Held) {
    s.ballMode = BallMode.Dead;
    s.holder = -1;
  }
  emit(ev, EventType.Over, 0, 0, 0, winner);
}

function endHalf(s: MatchState, ev: SimEvents): void {
  emit(ev, EventType.Buzzer, 0, 0, 0, s.half);
  if (s.half === 1) {
    s.phase = MatchPhase.Break;
    s.phaseT = BREAK_TICKS;
    s.ballMode = BallMode.Dead;
    s.ball.done = true;
    s.holder = -1;
    s.shooter = -1;
    return;
  }
  const a = s.score[0] ?? 0;
  const b = s.score[1] ?? 0;
  if (a !== b) finish(s, a > b ? 0 : 1, ev);
  // Level: play on, and the next basket wins.
  else s.half = 3;
}

function startSecondHalf(s: MatchState, rules: MatchRules): void {
  s.half = 2;
  s.fouls[0] = 0;
  s.fouls[1] = 0;
  s.clock = rules.halfSeconds * SIM_HZ;
  s.shotClock = fullShotClock(rules);
  s.offence = 1;
  s.stop = Stop.Half;
  beginReset(s);
}

// ---------------------------------------------------------------- shots

function basket(s: MatchState, rules: MatchRules, ev: SimEvents): void {
  const team = teamOf(s, s.shooter);
  const stats = s.stats[team];
  s.score[team] = (s.score[team] ?? 0) + s.ball.points;
  // Only a free throw is worth one. It is counted apart, and is no part of a run of makes.
  if (s.ball.points === 1) {
    if (stats) stats.freeThrowsMade++;
  } else {
    if (stats) stats.makes++;
    s.run[team] = (s.run[team] ?? 0) + 1;
  }
  setLast(s, Play.Make, team, s.shooter);
  s.last.points = s.ball.points;
  if (s.half === 3) {
    s.ballMode = BallMode.Dead;
    s.shooter = -1;
    finish(s, team, ev);
  } else stopPlay(s, rules, Stop.Basket, 1 - team, 0, 0);
}

function missed(s: MatchState): void {
  if (s.shooter >= 0 && s.ball.points !== 1) s.run[teamOf(s, s.shooter)] = 0;
  setLast(s, Play.Miss, teamOf(s, s.shooter), s.shooter);
  s.ballMode = BallMode.Loose;
  s.graceT = 0;
}

/** A jumping defender whose fingertips are over the ball as it leaves the hand knocks it away. */
function tryBlock(s: MatchState, ev: SimEvents): boolean {
  const shooter = s.players[s.shooter];
  if (!shooter) return false;
  const from = shooter.team === 0 ? s.size : 0;
  for (let j = from; j < from + s.size; j++) {
    if (blockBy(s, j, shooter, ev)) return true;
  }
  return false;
}

function blockBy(s: MatchState, j: number, shooter: Athlete, ev: SimEvents): boolean {
  const q = s.players[j];
  const b = s.ball;
  if (!q || q.act !== Act.Jump) return false;
  const up = leap(q.t);
  if (up <= 0 || HAND_REACH + up < b.y + BLOCK_OVER) return false;
  const dx = b.x - q.x;
  const dz = b.z - q.z;
  const behind = shooter.trick === Trick.Euro && (q.x - shooter.x) * shooter.burstDir + (q.z - shooter.z) * shooter.burstZ < EURO_PAST;
  const reach = behind ? EURO_SHIELD : BLOCK_REACH;
  if (dx * dx + dz * dz > reach * reach) return false;

  // Knocked back the way it came, and a little to the side it was already on.
  let ax = shooter.x - q.x;
  let az = shooter.z - q.z;
  const a = Math.sqrt(ax * ax + az * az);
  if (a > 1e-6) {
    ax /= a;
    az /= a;
  } else {
    ax = 0;
    az = -s.target;
  }
  const side = -az * dx + ax * dz >= 0 ? 1 : -1;
  b.vx = ax * BLOCK_BACK - az * side * BLOCK_ASIDE;
  b.vy = BLOCK_UP;
  b.vz = az * BLOCK_BACK + ax * side * BLOCK_ASIDE;
  b.wx = b.wy = b.wz = 0;
  b.done = true;
  s.ballMode = BallMode.Loose;
  s.graceT = BLOCK_GRACE;
  s.lastTouch = j;
  s.run[shooter.team] = 0;
  const stats = s.stats[q.team];
  if (stats) stats.blocks++;
  setLast(s, Play.Block, q.team, j);
  emit(ev, EventType.Block, b.x, b.y, b.z, 0, j);
  return true;
}

function shotStep(s: MatchState, rules: MatchRules, ev: SimEvents): void {
  const b = s.ball;
  // The shooter is owed room to come down in: from letting go until the feet are back on the floor.
  const shooter = s.players[s.shooter];
  if (s.foulBy < 0 && b.points !== 1 && shooter && shooter.act === Act.Shoot) {
    s.foulBy = jumpedInto(s, s.shooter);
    // The whistle goes at once. The call waits for the shot.
    if (s.foulBy >= 0) emit(ev, EventType.Foul, shooter.x, 0, shooter.z, -1, s.foulBy);
  }
  if (b.age <= BLOCK_TICKS && tryBlock(s, ev)) {
    // Getting the ball does not excuse the body.
    if (s.foulBy >= 0) callFoul(s, rules, s.foulBy, s.shooter, b.points, true, ev);
    return;
  }
  fly(s, s.target, ev);
  if (b.touchedRim && !s.rimSeen) {
    s.rimSeen = true;
    s.shotClock = fullShotClock(rules);
  }
  if (!b.done) return;
  const by = s.foulBy;
  const on = s.shooter;
  if (b.scored) basket(s, rules, ev);
  else missed(s);
  s.foulBy = -1;
  // A shot that was fouled: the basket stands with one free throw, or a miss is shot again from the line.
  if (by >= 0 && s.phase !== MatchPhase.Over) callFoul(s, rules, by, on, b.scored ? 1 : b.points, true, ev);
}

/**
 * The defender who has jumped into shooter `i`, or -1. One who keeps its feet on the floor is
 * never at fault, and nor is one who goes straight up, however close. The fault is leaving
 * the floor while still running at the shooter: the body carries on, and there is no stopping it.
 */
function jumpedInto(s: MatchState, i: number): number {
  const p = s.players[i];
  if (!p) return -1;
  const from = p.team === 0 ? s.size : 0;
  for (let k = from; k < from + s.size; k++) {
    const q = s.players[k];
    if (!q || q.act !== Act.Jump) continue;
    const dx = p.x - q.x;
    const dz = p.z - q.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > FOUL_BODY * FOUL_BODY || d2 < 1e-12) continue;
    if ((q.vx * dx + q.vz * dz) / Math.sqrt(d2) > FOUL_CLOSING) return k;
  }
  return -1;
}

/**
 * Player `i` lets the ball go as if at shot step `t`, which may be a few steps ago. That moment
 * grades the shot and settles its aim, there and then. The ball goes with it, but in a dunk not
 * before the hand is over the ring. `error` is how far off the best moment it was, in steps.
 */
function release(s: MatchState, rules: MatchRules, i: number, t: number, ev: SimEvents, error = t - timing(s.players[i]?.kind ?? Kind.Jumper).ideal): void {
  const p = s.players[i];
  if (!p) return;
  const line = s.phase === MatchPhase.FreeThrow;
  const contest = bother(s, i);
  const scale = shotScale(s, i);
  const distance = hoopDistance(p);
  const grade = tooFar(distance) ? Grade.Far : gradeRelease(error, scale);
  aimError(error, scale, aim);
  const stray = strayFrom(distance);
  s.sentT = t;
  s.aimAlong = aim.along * stray;
  s.aimAcross = aim.across * stray;
  const stats = s.stats[p.team];
  if (stats && line) stats.freeThrows++;
  else if (stats) {
    stats.shots++;
    if (grade === Grade.Perfect) stats.perfects++;
  }
  setLast(s, Play.Release, p.team, i);
  s.last.grade = grade;
  s.last.error = error;
  s.last.contest = contest;
  s.last.points = line ? 1 : shotsFrom(p);
  const from = leaves(p.kind, t);
  const now = p.t >= from;
  if (now) launch(s, i, from);
  emit(ev, EventType.Release, s.ball.x, s.ball.y, s.ball.z, grade, i);
  if (now) catchUp(s, rules, i, from, ev);
}

/** Sends the ball on its way from where the hands had it at shot step `t`, with the aim it was let go with. */
function launch(s: MatchState, i: number, t: number): void {
  const p = s.players[i];
  if (!p) return;
  const b = s.ball;
  const sign = attackSign(p.team);
  // The shooter as the basket sees it: basket at the origin, court towards +z.
  const lx = -sign * p.x;
  const lz = HOOP_Z - sign * p.z;
  const distance = Math.sqrt(lx * lx + lz * lz);
  const ux = distance > 1e-6 ? -lx / distance : 0;
  const uz = distance > 1e-6 ? -lz / distance : -1;
  const rx = -uz;
  const rz = ux;
  aim.along = s.aimAlong;
  aim.across = s.aimAcross;
  carried(p.kind, t, hands);
  if (finishes(p.kind)) {
    const f = reachAhead(p.kind, hands.f, distance);
    const to = hands.s * p.side;
    const x = lx + ux * f + rx * to;
    const z = lz + uz * f + rz * to;
    if (!overRing(x, hands.y, z)) cutShort(p);
    launchFinish(b, p.kind, x, hands.y, z, aim);
  } else {
    // Right under the ring there is no room to throw: hold the ball back so it has some.
    let f = hands.f;
    if (distance - f < MIN_THROW) f = distance - MIN_THROW;
    let along = aim.along;
    if (distance - f + along < MIN_THROW / 2) along = MIN_THROW / 2 - (distance - f);
    // Out of anybody's reach it comes down short, and shorter still for being let go early or late.
    if (distance > REACH) along = REACH - distance - (along < 0 ? -along : along);
    launchAt(b, lx + ux * f, hands.y, lz + uz * f, ux * along + rx * aim.across, uz * along + rz * aim.across);
  }
  b.points = s.phase === MatchPhase.FreeThrow ? 1 : pointsFrom(lx, lz);
  toWorld(b, sign);

  s.ballMode = BallMode.Shot;
  s.holder = -1;
  s.shooter = i;
  s.target = sign;
  s.lastTouch = i;
  s.rimSeen = false;
  s.catchT = 0;
  s.sentT = -1;
  if (s.phase !== MatchPhase.FreeThrow) return;
  s.ftLeft--;
  if (s.ftLeft <= 0) {
    // The last one is in play from the moment it leaves the hand.
    s.ftLeft = 0;
    s.ftShooter = -1;
    s.phase = MatchPhase.Live;
  }
}

/** Brings a ball that left at shot step `t` up to the present, if the news of it came late. */
function catchUp(s: MatchState, rules: MatchRules, i: number, t: number, ev: SimEvents): void {
  const p = s.players[i];
  if (!p) return;
  for (let k = t; k < p.t && s.ballMode === BallMode.Shot; k++) {
    if (s.phase === MatchPhase.FreeThrow) lineFlight(s, ev);
    else shotStep(s, rules, ev);
  }
}

/** Whether a shot has been decided and only has to finish: let go, on its way, or fouled as it went up. */
function onItsWay(s: MatchState): boolean {
  return s.ballMode === BallMode.Shot || (s.ballMode === BallMode.Held && (s.sentT >= 0 || s.foulBy >= 0));
}

/**
 * A finish on its way up with the ball still in the hand. Unlike a jump shot, whose ball is out
 * of reach by then, it can be knocked away from here on, and the body can be jumped into.
 */
function goingUp(s: MatchState, rules: MatchRules, ev: SimEvents): void {
  const i = s.holder;
  const p = s.players[i];
  if (!p || p.act !== Act.Shoot || !finishes(p.kind) || p.t < timing(p.kind).takeoff) return;
  if (s.foulBy < 0) {
    s.foulBy = jumpedInto(s, i);
    // The whistle goes at once. The call waits for the shot.
    if (s.foulBy >= 0) emit(ev, EventType.Foul, p.x, 0, p.z, -1, s.foulBy);
  }
  s.target = attackSign(p.team);
  const from = p.team === 0 ? s.size : 0;
  for (let j = from; j < from + s.size; j++) {
    if (!blockBy(s, j, p, ev)) continue;
    // It was a shot all the same, whether or not the thumb had come up.
    const stats = s.stats[p.team];
    if (stats && s.sentT < 0) stats.shots++;
    s.sentT = -1;
    s.holder = -1;
    s.shooter = i;
    s.catchT = 0;
    cutShort(p);
    if (s.foulBy >= 0) callFoul(s, rules, s.foulBy, i, shotsFrom(p), true, ev);
    return;
  }
}

// ---------------------------------------------------------------- defending

function steal(s: MatchState, rules: MatchRules, i: number, ev: SimEvents): void {
  const p = s.players[i];
  const victim = s.players[s.holder];
  if (!p || !victim) return;
  victim.act = Act.Stun;
  victim.stun = STOLEN_STUN;
  victim.armed = false;
  victim.cross = 0;
  endTrick(victim);
  p.act = Act.Free;
  p.t = 0;
  s.shotClock = fullShotClock(rules);
  takeBall(s, i);
  p.armed = false;
  const stats = s.stats[p.team];
  if (stats) stats.steals++;
  setLast(s, Play.Steal, p.team, i);
  emit(ev, EventType.Steal, s.ball.x, s.ball.y, s.ball.z, 0, i);
}

/** How many free throws a foul on a shot from where `p` stands is worth. */
function shotsFrom(p: Athlete): number {
  const sign = attackSign(p.team);
  return pointsFrom(-sign * p.x, HOOP_Z - sign * p.z);
}

/**
 * Player `by` has fouled player `on`. `shots` is what the foul is worth by itself: none for
 * a foul away from a shot, which costs free throws only once the team has used up its free
 * fouls. Play stops, and the team that was fouled has the ball or the line.
 */
function callFoul(s: MatchState, rules: MatchRules, by: number, on: number, shots: number, jumped: boolean, ev: SimEvents): void {
  const q = s.players[by];
  const p = s.players[on];
  if (!q || !p) return;
  const given = (s.fouls[q.team] ?? 0) + 1;
  s.fouls[q.team] = given;
  const stats = s.stats[q.team];
  if (stats) stats.fouls++;
  if (shots === 0 && given > FREE_FOULS) shots = 2;
  setLast(s, Play.Foul, p.team, by);
  s.last.points = shots;
  s.last.jumped = jumped;
  emit(ev, EventType.Foul, p.x, 0, p.z, shots, by);
  const x = clamp(p.x, -(HALF_WIDTH - SPOT_INSET), HALF_WIDTH - SPOT_INSET);
  const z = clamp(p.z, -(HALF_LENGTH - SPOT_INSET), HALF_LENGTH - SPOT_INSET);
  stopPlay(s, rules, Stop.Foul, p.team, x, z);
  s.shotClock = fullShotClock(rules);
  s.ftLeft = s.ftOf = shots;
  s.ftShooter = shots > 0 ? on : -1;
  s.foulBy = -1;
}

/**
 * The reaching hand arrives. Down by the floor the ball is there to be taken. Up at the hand
 * it is not, and the reach lands on the hand or the arm: a foul. In between it meets nothing.
 * Which of the three is a matter of when the tap was made, and of nothing else.
 */
function resolveReach(s: MatchState, rules: MatchRules, i: number, ev: SimEvents): void {
  const p = s.players[i];
  if (!p) return;
  p.act = Act.Stun;
  p.stun = REACH_MISS_STUN;
  if (s.phase !== MatchPhase.Live || s.ballMode !== BallMode.Held || s.holder < 0 || teamOf(s, s.holder) === p.team) return;
  const victim = s.players[s.holder];
  const dx = s.ball.x - p.x;
  const dz = s.ball.z - p.z;
  if (!victim || dx * dx + dz * dz > STEAL_REACH * STEAL_REACH) return;
  if (s.ball.y <= STEAL_HEIGHT) steal(s, rules, i, ev);
  // A shooter has both hands on the ball from the moment the shot starts.
  else if (victim.act === Act.Shoot) callFoul(s, rules, i, s.holder, shotsFrom(victim), false, ev);
  else if (s.ball.y >= FOUL_HEIGHT) callFoul(s, rules, i, s.holder, 0, false, ev);
}

function reachHeight(p: Athlete): number {
  return p.act === Act.Jump ? HAND_REACH + leap(p.t) : CATCH_HEIGHT;
}

function pickUp(s: MatchState, rules: MatchRules, i: number, ev: SimEvents): void {
  const p = s.players[i];
  if (!p) return;
  if (p.team !== s.offence || s.rimSeen) s.shotClock = fullShotClock(rules);
  if (s.shooter >= 0) {
    const stats = s.stats[p.team];
    if (stats) stats.rebounds++;
    setLast(s, Play.Rebound, p.team, i);
  }
  takeBall(s, i);
  // Hands that were up for the catch come down with the ball. Letting go of the button now does nothing.
  if (p.act === Act.Up) p.act = Act.Free;
  p.armed = false;
  emit(ev, EventType.Pickup, s.ball.x, s.ball.y, s.ball.z, 0, i);
}

function looseStep(s: MatchState, rules: MatchRules, ev: SimEvents): void {
  const b = s.ball;
  coast(s, ev);
  if (s.phase !== MatchPhase.Live) return;
  if (s.graceT > 0) s.graceT--;
  else {
    let best = -1;
    let bestD = 0;
    for (let i = 0; i < s.players.length; i++) {
      const p = s.players[i];
      if (!p || (p.act !== Act.Free && p.act !== Act.Up && p.act !== Act.Jump)) continue;
      if (s.last.kind === Play.Block && s.last.by === i && s.tick - s.last.tick < BLOCK_OWN) continue;
      const dx = b.x - p.x;
      const dz = b.z - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > PICKUP_REACH * PICKUP_REACH || b.y > reachHeight(p)) continue;
      if (best < 0 || d2 < bestD) {
        best = i;
        bestD = d2;
      }
    }
    if (best >= 0) {
      pickUp(s, rules, best, ev);
      return;
    }
  }

  const ox = (b.x < 0 ? -b.x : b.x) - HALF_WIDTH;
  const oz = (b.z < 0 ? -b.z : b.z) - HALF_LENGTH;
  const over = ox > oz ? ox : oz;
  if (over <= 0 || (b.y > BALL_RADIUS + 0.03 && over < OUT_MARGIN)) return;
  const next = 1 - teamOf(s, s.lastTouch);
  setLast(s, Play.Out, next);
  emit(ev, EventType.Whistle, b.x, 0, b.z, Stop.Out);
  stopPlay(
    s,
    rules,
    Stop.Out,
    next,
    clamp(b.x, -(HALF_WIDTH - SPOT_INSET), HALF_WIDTH - SPOT_INSET),
    clamp(b.z, -(HALF_LENGTH - SPOT_INSET), HALF_LENGTH - SPOT_INSET),
  );
}

// ---------------------------------------------------------------- passing

/** Player `i` starts a pass to the team-mate the stick picks: the ball comes into both hands and is pushed from the chest. In the air it is there already, and goes at once. */
function startPass(s: MatchState, i: number, mx: number, mz: number, up: number, ev: SimEvents): void {
  const j = up >= 0 ? up : pickReceiver(s, i, mx, mz);
  const p = s.players[i];
  if (!p || !s.players[j]) return;
  s.lob = up >= 0;
  s.throwTo = j;
  p.armed = false;
  if (p.act === Act.Shoot) {
    if (p.t >= timing(p.kind).takeoff) {
      cutShort(p);
      throwPass(s, i, ev);
      return;
    }
    // Thrown out of a shot that had not left the floor.
    p.act = Act.Free;
    p.t = 0;
    if (s.fall === 0) settle(s, CHEST_TICKS);
  } else gather(s, p, CHEST_TICKS);
  s.throwT = s.lob ? LOB_PUSH : PUSH_TICKS;
}

/** Steps until the pass that is being made leaves the hands, or -1 if nobody is making one. A ball still on its way down may take a few more. */
export function toThrow(s: MatchState): number {
  return s.throwT > 0 ? s.fall + s.catchT + s.throwT : -1;
}

/** The ball leaves the hands of player `i` for the one it was meant for. */
function throwPass(s: MatchState, i: number, ev: SimEvents): void {
  const j = s.throwTo;
  const p = s.players[i];
  const q = s.players[j];
  const b = s.ball;
  if (!p || !q) return;
  // Somebody has got in the way of it since, or the one it is for has lost their feet: they get it on the floor.
  if (s.lob && (lobTo(s, i) !== j || q.act !== Act.Free)) s.lob = false;
  if (s.lob) {
    throwUp(s, i, j, ev);
    return;
  }
  let dx = q.x - b.x;
  let dz = q.z - b.z;
  let d = Math.sqrt(dx * dx + dz * dz);
  const speed = clamp(PASS_SLOW + PASS_GAIN * d, PASS_SLOW, PASS_FAST);
  // Thrown to where the catcher is going, most of the way. It comes to meet the rest.
  const lead = (d / speed) * PASS_LEAD;
  const tx = clamp(q.x + q.vx * lead, -(HALF_WIDTH - PLAYER_RADIUS), HALF_WIDTH - PLAYER_RADIUS);
  const tz = clamp(q.z + q.vz * lead, -(HALF_LENGTH - PLAYER_RADIUS), HALF_LENGTH - PLAYER_RADIUS);
  dx = tx - b.x;
  dz = tz - b.z;
  d = Math.sqrt(dx * dx + dz * dz);
  const ticks = Math.max(8, Math.round((d / speed) * SIM_HZ));
  const time = ticks / SIM_HZ;
  b.vx = dx / time;
  b.vz = dz / time;
  // Up and over, to come down to chest height as it arrives.
  b.vy = (PASS_HEIGHT - b.y) / time + 0.5 * GRAVITY * time;
  b.wx = b.wy = b.wz = 0;
  b.age = 0;
  b.done = true;
  s.ballMode = BallMode.Pass;
  s.holder = -1;
  s.passFrom = i;
  s.passTo = j;
  s.passLen = ticks;
  s.passX = tx;
  s.passZ = tz;
  s.lastTouch = i;
  s.catchT = 0;
  s.fall = 0;
  s.throwT = 0;
  emit(ev, EventType.Pass, b.x, b.y, b.z, d, i);
}

/** Player `i` throws the ball up at the ring for player `j` to meet there. The thumbs of its person go with it. */
function throwUp(s: MatchState, i: number, j: number, ev: SimEvents): void {
  const b = s.ball;
  const q = s.players[j];
  if (!q) return;
  q.side = handFor(s, j);
  const far = Math.sqrt((q.x - b.x) * (q.x - b.x) + (q.z - b.z) * (q.z - b.z));
  s.passLen = clamp(Math.round((far / LOB_SPEED) * SIM_HZ), LOB_LEAST, LOB_MOST);
  meeting(q, s.passLen, meet);
  b.vx = speedTo(b.x, meet.x, s.passLen);
  b.vz = speedTo(b.z, meet.z, s.passLen);
  b.vy = speedTo(b.y, meet.y, s.passLen) + (GRAVITY * DT * s.passLen) / 2;
  b.wx = b.wy = b.wz = 0;
  b.age = 0;
  b.done = true;
  s.ballMode = BallMode.Pass;
  s.holder = -1;
  s.passFrom = i;
  s.passTo = j;
  s.passX = meet.x;
  s.passZ = meet.z;
  s.lastTouch = i;
  s.catchT = 0;
  s.fall = 0;
  s.throwT = 0;
  s.lobbed[q.team] = s.tick;
  follow(s, j);
  endTrick(q);
  q.trick = Trick.Lob;
  const brain = s.brains[j];
  if (brain) {
    brain.shootAt = -1;
    brain.hold = false;
  }
  emit(ev, EventType.Pass, b.x, b.y, b.z, far, i);
  emit(ev, EventType.Trick, q.x, 1, q.z, Trick.Lob, j);
}

/** The one a ball was thrown up to: sets off for the ring, leaves the floor in time, and has it in the hand as they get there. */
function lobStep(s: MatchState, rules: MatchRules, ev: SimEvents): void {
  const b = s.ball;
  const j = s.passTo;
  const q = s.players[j];
  const left = s.passLen - b.age;
  if (!q || q.trick !== Trick.Lob || (q.act !== Act.Free && q.act !== Act.Shoot)) {
    // They lost their feet on the way. It comes down where it will, for anybody.
    s.lob = false;
    if (q) endTrick(q);
    return;
  }
  if (left <= LOB_MEET && q.act === Act.Free) {
    q.act = Act.Shoot;
    q.kind = Kind.Dunk;
    q.t = LOB_MEET - left;
    s.sentT = -1;
    s.foulBy = -1;
  }
  if (left > 0) {
    // Thrown to a hand that is on its way: the rest of its flight comes to meet it.
    meeting(q, left, meet);
    b.vx = speedTo(b.x, meet.x, left);
    b.vz = speedTo(b.z, meet.z, left);
    b.vy = speedTo(b.y, meet.y, left) + (GRAVITY * DT * (left + 1)) / 2;
    return;
  }
  const stats = s.stats[q.team];
  if (stats) stats.passes++;
  s.lob = false;
  s.holder = j;
  s.heldSince = s.tick;
  s.offence = q.team;
  s.lastTouch = j;
  s.ballMode = BallMode.Held;
  s.shooter = -1;
  s.rimSeen = false;
  s.passTo = -1;
  settle(s, LOB_TAKE);
  emit(ev, EventType.Catch, b.x, b.y, b.z, 0, j);
  if (q.tapped >= 0) release(s, rules, j, q.t, ev, q.tapped - LOB_IDEAL);
}

/** Moves a pass along, and gives it to whoever it reaches: the one it is for, or whoever is in its way. */
function passStep(s: MatchState, rules: MatchRules, ev: SimEvents): void {
  const b = s.ball;
  if (s.lob) {
    lobStep(s, rules, ev);
    if (s.ballMode !== BallMode.Pass) return;
  }
  b.px = b.x;
  b.py = b.y;
  b.pz = b.z;
  b.vy -= GRAVITY * DT;
  b.x += b.vx * DT;
  b.y += b.vy * DT;
  b.z += b.vz * DT;
  b.age++;
  const team = teamOf(s, s.passFrom);
  let best = -1;
  let bestD = 0;
  for (let k = 0; k < s.players.length; k++) {
    const p = s.players[k];
    if (!p || (p.act !== Act.Free && p.act !== Act.Up && p.act !== Act.Jump)) continue;
    // One that goes up to the ring is for one of them only.
    if (s.lob && p.team === team) continue;
    let reach = CATCH_REACH;
    if (k !== s.passTo) {
      if (p.team === team) {
        if (k === s.passFrom && b.age <= PASS_OWN) continue;
        reach = MATE_REACH;
      } else {
        if (b.age <= PASS_GRACE) continue;
        reach = p.act === Act.Free ? INTERCEPT_REACH : INTERCEPT_UP;
      }
    }
    if (b.y > reachHeight(p)) continue;
    const dx = b.x - p.x;
    const dz = b.z - p.z;
    let d = (dx * dx + dz * dz) / (reach * reach);
    if (d > 1) continue;
    // Within reach of the one it is for, it is caught, whoever else is near.
    if (k === s.passTo) d = -1;
    if (best < 0 || d < bestD) {
      best = k;
      bestD = d;
    }
  }
  const taker = s.players[best];
  if (taker) {
    const stats = s.stats[taker.team];
    if (taker.team === team) {
      if (stats) stats.passes++;
      takeBall(s, best);
      // Pass and go: whoever gave it runs to the basket.
      const giver = s.brains[s.passFrom];
      if (giver && best !== s.passFrom) giver.cutT = GIVE_AND_GO;
      emit(ev, EventType.Catch, b.x, b.y, b.z, 0, best);
    } else {
      // Picked off: the other team's ball, and a fresh shot clock.
      s.shotClock = fullShotClock(rules);
      const up = s.lob ? s.players[s.passTo] : undefined;
      if (up) {
        cutShort(up);
        endTrick(up);
      }
      takeBall(s, best);
      if (stats) stats.steals++;
      setLast(s, Play.Steal, taker.team, best);
      emit(ev, EventType.Steal, b.x, b.y, b.z, 0, best);
    }
    if (taker.act === Act.Up) taker.act = Act.Free;
    taker.armed = false;
    return;
  }
  const out = b.x > HALF_WIDTH || b.x < -HALF_WIDTH || b.z > HALF_LENGTH || b.z < -HALF_LENGTH;
  if (out || b.y <= BALL_RADIUS || b.age > s.passLen + PASS_OVERRUN) {
    // Nobody took it. It is anyone's ball now.
    if (b.y < BALL_RADIUS) b.y = BALL_RADIUS;
    s.ballMode = BallMode.Loose;
    s.passTo = -1;
    s.graceT = 0;
  }
}

// ---------------------------------------------------------------- the players

function crossover(s: MatchState, p: Athlete, swipe: number, ev: SimEvents): void {
  // The ball goes to the hand on the side of the swipe. Side-on to the swipe, it just changes hands.
  const rightX = -p.fz;
  const next = rightX > 0.3 || rightX < -0.3 ? (rightX * swipe > 0 ? 1 : -1) : -p.side;
  if (next !== p.side) {
    p.side = next;
    p.cross = crossTicks(s.bounce);
  }
  p.legs = p.vx * p.vx + p.vz * p.vz < LEGS_SPEED * LEGS_SPEED ? Style.Legs : Style.Front;
  p.crossCool = CROSS_COOL;
  p.burst = BURST_TICKS;
  p.burstDir = swipe;
  p.burstZ = 0;
  emit(ev, EventType.Cross, p.x, 0, p.z, swipe, s.holder);
  shake(s, s.holder, swipe, 0, ev);
}

/** A flick with the ball on the floor: whichever move it stands for. */
function dribbleMove(s: MatchState, i: number, cmd: number, ev: SimEvents): void {
  const p = s.players[i];
  if (!p || p.crossCool > 0) return;
  const move = commandMove(cmd);
  if (move === Move.Back) stepBack(s, i, commandMx(cmd), commandMz(cmd), ev);
  else if (move === Move.Spin) {
    spin(s, i, ev);
    if (p.trick === Trick.Spin) gather(s, p, SPIN_TAKE);
  } else crossover(s, p, commandSwipe(cmd), ev);
}

/** Moves whatever player `i` is in the middle of along by a step, and ends it when its time is up. */
function trickStep(s: MatchState, i: number, has: boolean): void {
  const p = s.players[i];
  if (!p || p.trick === Trick.None) return;
  p.trickT++;
  if (p.trick === Trick.Back) {
    if (p.burst === 0) endTrick(p);
  } else if (p.trick === Trick.Spin) {
    if (p.act === Act.Free && p.trickT < SPIN_TICKS) return;
    // Round, and the ball is in the other hand. A button that is still down goes up with it.
    const up = p.act === Act.Free && has && p.wants && p.held && s.phase === MatchPhase.Live;
    p.side = -p.side;
    endTrick(p);
    if (!has) return;
    s.bounce = IN_HAND;
    settle(s, LOWER_TICKS);
    if (!up) return;
    goUp(s, i, 0);
    p.armed = true;
  } else if (p.act !== Act.Shoot && p.trick !== Trick.Lob) endTrick(p);
  else if (p.trick === Trick.Lob && p.act === Act.Free && !s.lob) endTrick(p);
}

/** Player `i` starts to put the ball up, whichever way it goes from here. The thumb came down `lag` steps ago. */
function goUp(s: MatchState, i: number, lag: number): void {
  const p = s.players[i];
  if (!p) return;
  p.kind = kindGiven(s, i, lag);
  if (finishes(p.kind)) p.side = handFor(s, i);
  if (p.trick !== Trick.Back) endTrick(p);
  p.act = Act.Shoot;
  p.t = 0;
  s.sentT = -1;
  s.foulBy = -1;
  gather(s, p, GATHER_TICKS);
}

/** Whether an opponent of `p` has the ball and is dribbling it. */
function dribbledAt(s: MatchState, p: Athlete): boolean {
  const q = s.ballMode === BallMode.Held ? s.players[s.holder] : undefined;
  return q !== undefined && q.team !== p.team && q.act !== Act.Shoot;
}

/** Reads one player's button and swipe, and moves its action along by a step. */
function act(s: MatchState, rules: MatchRules, i: number, cmd: number, ev: SimEvents): void {
  const p = s.players[i];
  if (!p) return;
  const live = s.phase === MatchPhase.Live || (s.phase === MatchPhase.FreeThrow && i === s.ftShooter);
  const held = commandHeld(cmd);
  const pressed = held && !p.held;
  const released = !held && p.held;
  const lag = commandLag(cmd);
  p.held = held;
  if (p.crossCool > 0) p.crossCool--;
  if (p.cross > 0) p.cross--;
  let has = s.holder === i && s.ballMode === BallMode.Held;
  trickStep(s, i, has);
  if (p.trick === Trick.Spin) {
    // Both hands and both feet are busy until it is round. A button that comes down meanwhile means what it says after.
    if (pressed) p.wants = true;
    else if (!held) p.wants = false;
    return;
  }
  // The second button with the ball in hand: a pass, on the floor or out of a shot that is not yet decided.
  if (has && live && s.throwT === 0 && commandPass(cmd) && (p.act === Act.Free || p.act === Act.Shoot) && p.trick !== Trick.Lob && !onItsWay(s)) {
    // The computer says when it means to throw it up. For a person it is what the button says.
    const mine = i === s.control[p.team] && steered(s, p.team);
    const up = p.act !== Act.Free ? -1 : mine ? lobCall(s, i, commandMx(cmd), commandMz(cmd)) : s.brains[i]?.move === LOB_CALL ? lobOffered(s, i) : -1;
    startPass(s, i, commandMx(cmd), commandMz(cmd), up, ev);
  } else if (has && s.throwT > 0 && s.fall === 0 && s.catchT === 0) {
    s.throwT--;
    if (s.throwT === 0) throwPass(s, i, ev);
  }
  // From the button until the ball is gone the hands are busy with it.
  if (has && s.throwT > 0) return;
  if (s.holder !== i) has = false;

  if (p.act === Act.Free) {
    if (live && has) {
      if (commandSwipe(cmd) !== 0) dribbleMove(s, i, cmd, ev);
      offer(s, i);
      const up = lobTo(s, i);
      if (up >= 0) {
        s.lobOn = up;
        s.lobAt = s.tick;
      }
      if (pressed && p.trick === Trick.Spin) p.wants = true;
      else if (pressed) {
        goUp(s, i, lag);
        p.t = lag;
        p.armed = true;
      }
    } else if (live && pressed && p.trick !== Trick.Lob) {
      p.act = Act.Up;
      p.t = 0;
      p.armed = true;
      p.poked = dribbledAt(s, p);
    }
  } else if (p.act === Act.Shoot && p.trick === Trick.Lob) {
    // A ball that was thrown up is thrown down by a tap, as it gets there. One a little early counts all the same.
    if (pressed && p.tapped < 0) {
      p.tapped = p.t > lag ? p.t - lag : 0;
      if (has && s.sentT < 0) release(s, rules, i, p.t, ev, p.tapped - LOB_IDEAL);
    }
  } else if (p.act === Act.Shoot) {
    if (has && commandSwipe(cmd) !== 0 && s.sentT < 0) flourish(s, i, commandSwipe(cmd), ev);
    // The computer keeps going where it was going as it shoots, and only fades when it means to.
    if (has && live && ((i === s.control[p.team] && steered(s, p.team)) || s.brains[i]?.move === FADE_CALL)) fading(s, i, commandMx(cmd), commandMz(cmd), ev);
    if (has && released && s.sentT < 0) {
      const t = p.t > lag ? p.t - lag : 0;
      if (t < timing(p.kind).takeoff) {
        // Let go before leaving the floor: a pump fake. The ball stays in hand.
        p.act = Act.Free;
        p.t = 0;
        p.armed = false;
        settle(s, LOWER_TICKS);
        s.bounce = IN_HAND;
        setLast(s, Play.Fake, p.team, i);
        emit(ev, EventType.Fake, p.x, 1, p.z, 0, i);
      } else release(s, rules, i, t, ev);
    }
  } else if (p.act === Act.Up) {
    if (!held) {
      if (!live || !p.armed || !released) p.act = Act.Free;
      else if (dribbledAt(s, p)) {
        // A quick tap at a dribbler is a reach for the ball. A long hold was only hands up, and so
        // was one that began with the ball going up: a fake brings the hands down again.
        if (p.poked && p.t <= TAP_TICKS) {
          p.act = Act.Reach;
          emit(ev, EventType.Reach, p.x, 1, p.z, 0, i);
        } else p.act = Act.Free;
      } else if (s.ballMode === BallMode.Shot && s.ball.age > BLOCK_TICKS && s.ball.vy > 0) {
        // The shot has gone and is still on its way up: out of anyone's reach. Letting go
        // only brings the hands down. Nobody is sent into a shooter by a thumb coming off late.
        p.act = Act.Free;
      } else {
        // A shot going up, or a ball coming down: letting go is the jump.
        p.act = Act.Jump;
        emit(ev, EventType.Leap, p.x, 0, p.z, 0, i);
      }
      p.t = 0;
      p.armed = false;
    }
  }

  // Time passes in whatever it is now doing.
  if (p.act === Act.Shoot) {
    p.t++;
    const clock = timing(p.kind);
    if (p.t === clock.takeoff && p.kind !== Kind.Set) emit(ev, EventType.Takeoff, p.x, 0, p.z, 0, i);
    if (s.holder === i && s.ballMode === BallMode.Held) {
      if (s.sentT < 0) {
        if (p.t >= clock.auto) release(s, rules, i, p.t, ev, p.trick === Trick.Lob ? p.t - LOB_IDEAL : p.t - clock.ideal);
      } else if (p.t >= DUNK_OVER) {
        launch(s, i, DUNK_OVER);
        catchUp(s, rules, i, DUNK_OVER, ev);
      }
    }
    if (p.t === DUNK_GRAB && dunks(p.kind)) emit(ev, EventType.Grab, 0, RIM_HEIGHT, attackSign(p.team) * HOOP_Z, 0, i);
    if (p.t >= clock.end) {
      p.act = Act.Free;
      p.t = 0;
    }
  } else if (p.act === Act.Up) p.t++;
  else if (p.act === Act.Jump) {
    p.t++;
    if (p.t >= JUMP_END) {
      p.act = Act.Free;
      p.t = 0;
      if (has) settle(s, LOWER_TICKS);
    }
  } else if (p.act === Act.Reach) {
    p.t++;
    if (p.t >= REACH_HIT) resolveReach(s, rules, i, ev);
  } else if (p.act === Act.Stun) {
    p.stun--;
    if (p.stun <= 0) {
      p.act = Act.Free;
      p.t = 0;
    }
  }
}

/** How fast player `i` can go towards (ux, uz), a unit vector. */
export function topSpeed(s: MatchState, i: number, ux: number, uz: number): number {
  const p = s.players[i];
  if (!p) return 0;
  if (s.holder === i) return DRIBBLE_SPEED;
  if (p.act === Act.Up) return HANDS_UP_SPEED;
  const q = s.ballMode === BallMode.Held ? s.players[s.holder] : undefined;
  if (!q || q.team === p.team) return RUN_SPEED;
  // In front of the ball a defender slides and backs off. Running is for going at it, or for catching up.
  const dx = q.x - p.x;
  const dz = q.z - p.z;
  const d = Math.sqrt(dx * dx + dz * dz);
  const far = clamp((d - STANCE_NEAR) / (STANCE_FAR - STANCE_NEAR), 0, 1);
  const at = d > 1e-6 ? clamp((ux * dx + uz * dz) / (d * STANCE_TURN), 0, 1) : 0;
  return lerp(SLIDE_SPEED, RUN_SPEED, far > at ? far : at);
}

/** Turns the stick into movement. Only a player on its feet and in balance can steer. */
function steer(s: MatchState, i: number, cmd: number): void {
  const p = s.players[i];
  if (!p) return;
  let tx = 0;
  let tz = 0;
  let rate = DECEL;
  const mx = commandMx(cmd);
  const mz = commandMz(cmd);
  if (p.act === Act.Free && p.trick !== Trick.None) {
    // A move that has begun carries the body by itself.
    if (p.trick === Trick.Spin) {
      const u = p.trickT / SPIN_TICKS;
      const aside = SPIN_ASIDE * 4 * u * (1 - u);
      tx = p.goX * SPIN_PACE + p.burstDir * aside;
      tz = p.goZ * SPIN_PACE + p.burstZ * aside;
    } else if (p.trick === Trick.Lob) {
      const pace = runUp(p, s.passLen - s.ball.age - LOB_MEET);
      const hz = attackSign(p.team) * HOOP_Z - p.z;
      const h = Math.sqrt(p.x * p.x + hz * hz);
      if (h > 1e-6) {
        tx = (-p.x / h) * pace;
        tz = (hz / h) * pace;
      }
      rate = ACCEL;
    }
  } else if ((p.act === Act.Free || p.act === Act.Up) && (mx !== 0 || mz !== 0)) {
    const len = Math.sqrt(mx * mx + mz * mz);
    const push = len > STICK_MAX ? 1 : len / STICK_MAX;
    const top = topSpeed(s, i, mx / len, mz / len);
    tx = (mx / len) * push * top;
    tz = (mz / len) * push * top;
    rate = ACCEL;
  } else if (p.act === Act.Shoot && finishes(p.kind)) {
    glide(s, i, run);
    tx = run.vx;
    tz = run.vz;
    rate = run.rate;
    if (p.trick === Trick.Euro) {
      const aside = EURO_SPEED * sideStep(p.trickT);
      tx += p.burstDir * aside;
      tz += p.burstZ * aside;
      rate = EURO_PUSH;
    }
  } else if (p.act === Act.Shoot) {
    rate = SHOT_BRAKE;
    const clock = timing(p.kind);
    if (p.trick === Trick.Fade && p.t >= clock.takeoff - FADE_SOONER && p.t < clock.land) {
      const hz = attackSign(p.team) * HOOP_Z - p.z;
      const h = Math.sqrt(p.x * p.x + hz * hz);
      if (h > 1e-6) {
        tx = (p.x / h) * FADE_SPEED;
        tz = (-hz / h) * FADE_SPEED;
      }
    }
  }
  else if (p.act === Act.Jump) rate = AIR_DRAG;

  const dx = tx - p.vx;
  const dz = tz - p.vz;
  const dv = Math.sqrt(dx * dx + dz * dz);
  const most = rate * DT;
  if (dv <= most) {
    p.vx = tx;
    p.vz = tz;
  } else {
    p.vx += (dx / dv) * most;
    p.vz += (dz / dv) * most;
  }
  p.x += p.vx * DT;
  p.z += p.vz * DT;
  if (p.burst > 0) {
    // The sidestep of a crossover, or a hop back: quick at first, then spent.
    const back = p.trick === Trick.Back;
    const v = back ? (BACK_SPEED * p.burst) / BACK_TICKS : (BURST_SPEED * (p.legs === Style.Legs ? LEGS_BURST : 1) * p.burst) / BURST_TICKS;
    p.x += p.burstDir * v * DT;
    p.z += p.burstZ * v * DT;
    p.burst--;
  }
}

function keepIn(p: Athlete): void {
  const mx = HALF_WIDTH - PLAYER_RADIUS;
  const mz = HALF_LENGTH - PLAYER_RADIUS;
  if (p.x > mx) {
    p.x = mx;
    if (p.vx > 0) p.vx = 0;
  } else if (p.x < -mx) {
    p.x = -mx;
    if (p.vx < 0) p.vx = 0;
  }
  if (p.z > mz) {
    p.z = mz;
    if (p.vz > 0) p.vz = 0;
  } else if (p.z < -mz) {
    p.z = -mz;
    if (p.vz < 0) p.vz = 0;
  }
}

function separate(s: MatchState): void {
  const n = s.players.length;
  for (let i = 0; i < n; i++) {
    const a = s.players[i];
    if (!a) continue;
    for (let j = i + 1; j < n; j++) {
      const b = s.players[j];
      if (b) apart(a, b);
    }
  }
}

/** Two bodies cannot share a spot. Whoever is running in gives way; whoever stands holds. */
function apart(a: Athlete, b: Athlete): void {
  let dx = b.x - a.x;
  let dz = b.z - a.z;
  const min = 2 * PLAYER_RADIUS;
  const d2 = dx * dx + dz * dz;
  if (d2 >= min * min) return;
  let d = Math.sqrt(d2);
  if (d < 1e-6) {
    dx = 0;
    dz = 1;
    d = 1;
  }
  const nx = dx / d;
  const nz = dz / d;
  const overlap = d2 < 1e-12 ? min : min - d;
  const ca = a.vx * nx + a.vz * nz;
  const cb = -(b.vx * nx + b.vz * nz);
  const ina = ca > 0 ? ca : 0;
  const inb = cb > 0 ? cb : 0;
  const share = (0.25 + ina) / (0.5 + ina + inb);
  a.x -= nx * overlap * share;
  a.z -= nz * overlap * share;
  b.x += nx * overlap * (1 - share);
  b.z += nz * overlap * (1 - share);
}

/** Turns the body part of the way towards a direction. */
function face(p: Athlete, tx: number, tz: number): void {
  const len = Math.sqrt(tx * tx + tz * tz);
  if (len < 1e-6) return;
  let ux = tx / len;
  let uz = tz / len;
  // Asked to face straight behind: start the turn to one side, or it would never start.
  if (p.fx * ux + p.fz * uz < -0.95) {
    ux -= p.fz * 0.5;
    uz += p.fx * 0.5;
  }
  const fx = p.fx + (ux - p.fx) * TURN;
  const fz = p.fz + (uz - p.fz) * TURN;
  const n = Math.sqrt(fx * fx + fz * fz);
  if (n < 1e-6) return;
  p.fx = fx / n;
  p.fz = fz / n;
}

function turn(s: MatchState, i: number): void {
  const p = s.players[i];
  if (!p) return;
  if (p.trick === Trick.Spin && p.act === Act.Free) {
    whirl(p, -p.trickDir);
    return;
  }
  const shotInHand = s.holder === i || (p.act === Act.Shoot && s.shooter === i);
  const to = s.holder === i && s.throwT > 0 ? s.players[s.throwTo] : undefined;
  if (to) {
    face(p, to.x - p.x, to.z - p.z);
    return;
  }
  if (s.holder === i && s.phase === MatchPhase.Reset && s.catchT > 0) {
    // The ball is being tossed to them: they turn to it, and hold still to take it.
    if (s.catchT > TOSS_STILL) face(p, s.ball.x - p.x, s.ball.z - p.z);
  } else if (p.act === Act.Shoot && finishes(p.kind)) {
    // Square to the ring on the way there, and no turning in the air once the ball is due to go.
    if (p.trick === Trick.Round) {
      const hx = -p.x;
      const hz = attackSign(p.team) * HOOP_Z - p.z;
      const h = Math.sqrt(hx * hx + hz * hz);
      const done = rounded(p.t, p.t - p.trickT);
      if (h > 1e-6 && done > 0 && done < 1) {
        around(done, facing);
        const n = facing.n * p.trickDir;
        p.fx = (hx / h) * facing.c - (hz / h) * n;
        p.fz = (hz / h) * facing.c + (hx / h) * n;
        return;
      }
    }
    if (p.t < timing(p.kind).ideal) face(p, -p.x, attackSign(p.team) * HOOP_Z - p.z);
  } else if (p.trick === Trick.Back || p.trick === Trick.Lob) face(p, -p.x, attackSign(p.team) * HOOP_Z - p.z);
  else if (shotInHand) {
    // With the ball: the way it is going, or the basket when standing or shooting.
    if (p.act !== Act.Shoot && p.vx * p.vx + p.vz * p.vz > 0.36) face(p, p.vx, p.vz);
    else face(p, -p.x, attackSign(p.team) * HOOP_Z - p.z);
  } else if (s.phase !== MatchPhase.Over || s.ballMode === BallMode.Shot) {
    // Everybody has an eye on the ball, until it is all over and it only rolls away.
    const dx = s.ball.x - p.x;
    const dz = s.ball.z - p.z;
    if (dx * dx + dz * dz > 0.04) face(p, dx, dz);
  }
}

/** One player on the way to its mark, with `left` seconds to get there: at the pace that takes, and round whoever is in the way. */
function approach(s: MatchState, i: number, left: number): void {
  const p = s.players[i];
  if (!p) return;
  const dx = p.markX - p.x;
  const dz = p.markZ - p.z;
  const d = Math.sqrt(dx * dx + dz * dz);
  let tx = 0;
  let tz = 0;
  if (d > 0.01) {
    let ux = dx / d;
    let uz = dz / d;
    let aside = 0;
    for (let j = 0; j < s.players.length; j++) {
      const q = s.players[j];
      if (!q || j === i) continue;
      const ax = q.x - p.x;
      const az = q.z - p.z;
      const ahead = ax * ux + az * uz;
      const r = Math.sqrt(ax * ax + az * az);
      if (r >= WALK_CLEAR || ahead <= 0 || ahead >= d) continue;
      // Round the side they are not on. Two walking straight at each other both keep to their own right.
      const across = az * ux - ax * uz;
      aside += (across > 0 ? -1 : 1) * (1 - r / WALK_CLEAR) * 2.2;
    }
    aside = clamp(aside, -1.6, 1.6);
    const px = -uz * aside;
    const pz = ux * aside;
    const n = Math.sqrt((ux + px) * (ux + px) + (uz + pz) * (uz + pz));
    ux = (ux + px) / n;
    uz = (uz + pz) / n;
    const pace = Math.min(Math.max(d / left, WALK_STROLL), WALK_MOST, Math.sqrt(2 * WALK_BRAKE * d));
    tx = ux * pace;
    tz = uz * pace;
  }
  const ex = tx - p.vx;
  const ez = tz - p.vz;
  const dv = Math.sqrt(ex * ex + ez * ez);
  const most = WALK_ACCEL * DT;
  const k = dv <= most ? 1 : most / dv;
  p.vx += ex * k;
  p.vz += ez * k;
  p.x += p.vx * DT;
  p.z += p.vz * DT;
}

function allThere(s: MatchState): boolean {
  for (let i = 0; i < s.players.length; i++) {
    const p = s.players[i];
    if (!p) continue;
    const dx = p.markX - p.x;
    const dz = p.markZ - p.z;
    if (dx * dx + dz * dz > 0.0004) return false;
  }
  return true;
}

/** Everyone walks to their marks for a restart. Nobody is at the controls. Play starts from wherever they have got to. */
function walk(s: MatchState, ev: SimEvents): void {
  s.phaseT--;
  const left = Math.max(s.phaseT - WALK_SETTLE, 1) * DT;
  for (let i = 0; i < s.players.length; i++) approach(s, i, left);
  separate(s);
  for (let i = 0; i < s.players.length; i++) {
    const p = s.players[i];
    if (p) keepIn(p);
    turn(s, i);
  }
  if (s.ballMode !== BallMode.Held) toss(s);
  if (s.ballMode === BallMode.Held) carry(s, ev);
  else coast(s, ev);
  if (s.phaseT > 0) return;
  // For a free throw everyone stands exactly where they should, and nobody shoots until they do.
  if (s.ftLeft > 0 && s.phaseT > -LINE_WAIT && !allThere(s)) return;
  const holder = s.players[s.holder];
  if (s.ftLeft > 0) {
    s.phase = MatchPhase.FreeThrow;
    s.ftT = FT_WAIT;
  } else s.phase = MatchPhase.Live;
  if (holder) emit(ev, EventType.BallReady, holder.x, 1, holder.z, s.offence, s.holder);
}

/** A free throw that is not the last has come down. Made or missed, the ball is dead. */
function lineFlight(s: MatchState, ev: SimEvents): void {
  const b = s.ball;
  fly(s, s.target, ev);
  if (!b.done) return;
  const team = teamOf(s, s.shooter);
  s.ballMode = BallMode.Dead;
  s.shooter = -1;
  s.ftT = FT_GAP;
  if (!b.scored) {
    setLast(s, Play.Miss, team);
    return;
  }
  const stats = s.stats[team];
  s.score[team] = (s.score[team] ?? 0) + 1;
  if (stats) stats.freeThrowsMade++;
  setLast(s, Play.Make, team);
  s.last.points = 1;
  // With the scores level and the next basket to win, this is that basket.
  if (s.half === 3) finish(s, team, ev);
}

/**
 * One step at the line. Everyone stands. Only the shooter is at the controls, and only its
 * button counts: the same hold and let go as any shot.
 */
function lineStep(s: MatchState, rules: MatchRules, commands: readonly number[], ev: SimEvents): void {
  const i = s.ftShooter;
  const p = s.players[i];
  if (!p) {
    s.phase = MatchPhase.Live;
    return;
  }
  for (let t = 0; t < 2; t++) s.buttons[t] = steered(s, t) && commandHeld(commands[t] ?? NEUTRAL);
  for (let k = 0; k < s.players.length; k++) {
    const q = s.players[k];
    if (!q || k === i) continue;
    q.held = k === s.control[q.team] && s.buttons[q.team] === true;
    q.armed = false;
  }
  let cmd = NEUTRAL;
  if (i === s.control[p.team] && steered(s, p.team)) cmd = commands[p.team] ?? NEUTRAL;
  else {
    const skill = mindOf(s, rules, p.team);
    if (skill) cmd = thinkAtLine(s, skill, i);
  }
  cmd = packCommand(0, 0, commandHeld(cmd), 0, commandLag(cmd));
  if (s.ballMode === BallMode.Held && p.act === Act.Free) {
    if (s.ftT > 0) s.ftT--;
    else {
      // Waited too long. Up it goes, and unless the thumb takes over it goes late.
      goUp(s, i, 0);
    }
  }
  act(s, rules, i, cmd, ev);
  for (let k = 0; k < s.players.length; k++) turn(s, k);

  if (s.ballMode === BallMode.Held) carry(s, ev);
  else if (s.ballMode === BallMode.Shot) {
    if (s.phase === MatchPhase.FreeThrow) lineFlight(s, ev);
    else shotStep(s, rules, ev);
  } else if (s.phase === MatchPhase.FreeThrow) {
    // Between two: the ball rolls where it will, then comes back to the shooter.
    coast(s, ev);
    if (s.ftT > 0) s.ftT--;
    else if (p.act === Act.Free) {
      s.holder = i;
      s.heldSince = s.tick;
      s.lastTouch = i;
      s.ballMode = BallMode.Held;
      settle(s, FT_RETURN);
      s.bounce = IN_HAND;
      s.ftT = FT_WAIT;
      emit(ev, EventType.BallReady, p.x, 1, p.z, s.offence, i);
    }
  }
}

/** Advances the match by one step. `commands` has one entry per team: what its person's thumbs are doing. */
export function stepMatch(s: MatchState, rules: MatchRules, commands: readonly number[], ev: SimEvents): void {
  for (let i = 0; i < s.players.length; i++) {
    const p = s.players[i];
    if (!p) continue;
    p.px = p.x;
    p.pz = p.z;
  }
  noteAway(s, commands);

  if (s.phase === MatchPhase.Reset || s.phase === MatchPhase.Break) {
    // Buttons are only watched, so that one held through the stop does nothing when play starts.
    for (let t = 0; t < 2; t++) s.buttons[t] = steered(s, t) && commandHeld(commands[t] ?? NEUTRAL);
    for (let i = 0; i < s.players.length; i++) {
      const p = s.players[i];
      if (!p) continue;
      p.held = i === s.control[p.team] && s.buttons[p.team] === true;
      p.armed = false;
    }
    if (s.phase === MatchPhase.Reset) walk(s, ev);
    else {
      for (let i = 0; i < s.players.length; i++) {
        // Whoever was in the air when the half ended still comes down.
        act(s, rules, i, NEUTRAL, ev);
        steer(s, i, NEUTRAL);
      }
      // Two who meet as they pull up stop short of each other.
      separate(s);
      for (let i = 0; i < s.players.length; i++) {
        const p = s.players[i];
        if (p) keepIn(p);
      }
      coast(s, ev);
      s.phaseT--;
      if (s.phaseT <= 0) startSecondHalf(s, rules);
    }
  } else if (s.phase === MatchPhase.FreeThrow) lineStep(s, rules, commands, ev);
  else {
    const over = s.phase === MatchPhase.Over;
    for (let t = 0; t < 2; t++) {
      if (!steered(s, t)) {
        s.buttons[t] = false;
        continue;
      }
      const cmd = commands[t] ?? NEUTRAL;
      s.buttons[t] = commandHeld(cmd);
      // The second button while the team is without the ball: a change of player.
      const ours = (s.ballMode === BallMode.Held && teamOf(s, s.holder) === t) || (s.ballMode === BallMode.Pass && teamOf(s, s.passFrom) === t);
      if (!ours && s.phase === MatchPhase.Live && commandPass(cmd)) switchPlayer(s, t);
    }
    for (let t = 0; t < 2; t++) minds[t] = mindOf(s, rules, t);
    for (let i = 0; i < s.players.length; i++) {
      const p = s.players[i];
      if (!p) continue;
      let cmd = NEUTRAL;
      if (!over) {
        if (i === s.control[p.team] && steered(s, p.team)) cmd = guided(s, rules, i, commands[p.team] ?? NEUTRAL);
        else {
          const skill = minds[p.team];
          if (skill) cmd = think(s, skill, i);
        }
      }
      act(s, rules, i, cmd, ev);
      steer(s, i, cmd);
    }
    for (let pass = 0; pass < 2; pass++) {
      separate(s);
      for (let i = 0; i < s.players.length; i++) {
        const p = s.players[i];
        if (p) keepIn(p);
      }
    }
    for (let i = 0; i < s.players.length; i++) turn(s, i);

    if (s.ballMode === BallMode.Held) {
      carry(s, ev);
      goingUp(s, rules, ev);
    } else if (s.ballMode === BallMode.Shot) shotStep(s, rules, ev);
    else if (s.ballMode === BallMode.Pass) passStep(s, rules, ev);
    else if (s.ballMode === BallMode.Loose) looseStep(s, rules, ev);
    else coast(s, ev);

    if (s.phase === MatchPhase.Live && (s.ballMode === BallMode.Held || s.ballMode === BallMode.Pass) && !onItsWay(s)) {
      s.shotClock--;
      if (s.shotClock <= 0) {
        const holder = s.players[s.holder];
        const next = 1 - s.offence;
        const x = holder ? holder.x : clamp(s.ball.x, -(HALF_WIDTH - SPOT_INSET), HALF_WIDTH - SPOT_INSET);
        const z = holder ? holder.z : clamp(s.ball.z, -(HALF_LENGTH - SPOT_INSET), HALF_LENGTH - SPOT_INSET);
        setLast(s, Play.ShotClock, next);
        emit(ev, EventType.Whistle, s.ball.x, 0, s.ball.z, Stop.ShotClock);
        stopPlay(s, rules, Stop.ShotClock, next, x, z);
      }
    } else if (s.phase === MatchPhase.Dead) {
      s.phaseT--;
      if (s.phaseT <= 0 && grounded(s)) beginReset(s);
    }
  }

  // The match clock runs through stops in play, but not through the walk that starts a half,
  // nor from the whistle for a foul until the ball is back in play.
  const opening = s.phase === MatchPhase.Reset && (s.stop === Stop.Start || s.stop === Stop.Half);
  // Stopped for a foul, the clock starts again when the ball is back in play: at the restart,
  // or when the last free throw comes down.
  const whistled = s.stop === Stop.Foul && (s.phase !== MatchPhase.Live || (s.ballMode === BallMode.Shot && s.ball.points === 1));
  if (s.half <= 2 && s.phase !== MatchPhase.Over && s.phase !== MatchPhase.Break && !opening && !whistled) {
    if (s.clock > 0) s.clock--;
    // A shot already in the air is allowed to finish.
    if (s.clock === 0 && !onItsWay(s)) endHalf(s, ev);
  }
  s.tick++;
}
