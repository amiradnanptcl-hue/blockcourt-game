import { launchAt, stepBall } from "./ball";
import { SIM_HZ } from "./constants";
import { emit, EventType, type SimEvents } from "./events";
import { Action } from "./input";
import { lerp, smoothstep } from "./math";
import { distanceToHoop, type LevelRules, pointsFrom } from "./rules";
import {
  type AimError,
  AUTO_RELEASE_TICK,
  aimError,
  Grade,
  gradeRelease,
  type HeldBall,
  heldBall,
  IDEAL_TICK,
  TAKEOFF_TICK,
  windowScale,
} from "./shot";
import { BALLS, type GameState, Mode, Phase } from "./state";

/** Pause between a settled shot and the next ball in hand. */
const NEXT_BALL_TICKS = 24;
/** The same, when the shooter also walks to a new spot. */
const NEXT_SPOT_TICKS = 72;

const hands: HeldBall = { f: 0, y: 0 };
const aim: AimError = { along: 0, across: 0 };

function startShot(s: GameState, t: number): void {
  s.player.mode = Mode.Shoot;
  s.player.t = t;
  if (s.phase === Phase.Warmup) s.phase = Phase.Live;
}

/** Lets the ball go as if at shot tick `t`, which may be a few ticks ago. */
function releaseShot(s: GameState, t: number, ev: SimEvents): void {
  const p = s.player;
  const distance = distanceToHoop(p.x, p.z);
  const scale = windowScale(distance, s.streak);
  const error = t - IDEAL_TICK;
  const grade = gradeRelease(error, scale);
  aimError(error, scale, aim);
  heldBall(t, hands);

  // Unit vector from the shooter to the hoop, and its right-hand side.
  const ux = -p.x / distance;
  const uz = -p.z / distance;
  const rx = -uz;
  const rz = ux;

  s.current = (s.current + 1) % BALLS;
  const ball = s.balls[s.current];
  if (!ball) return;
  launchAt(
    ball,
    p.x + ux * hands.f,
    hands.y,
    p.z + uz * hands.f,
    ux * aim.along + rx * aim.across,
    uz * aim.along + rz * aim.across,
  );
  ball.points = pointsFrom(p.x, p.z);

  s.shots++;
  if (grade === Grade.Perfect) s.perfects++;
  const l = s.last;
  l.grade = grade;
  l.error = error;
  l.points = ball.points;
  l.settled = false;
  l.made = false;
  emit(ev, EventType.Release, ball.x, ball.y, ball.z, grade);

  // Catch the ball up with the present if the news of the release came late.
  for (let i = t; i < p.t; i++) stepBall(ball, ev);
  p.mode = Mode.Follow;
}

export function applyAction(s: GameState, code: number, lag: number, ev: SimEvents): void {
  if (s.phase === Phase.Over) return;
  const p = s.player;
  if (code === Action.ShootDown) {
    p.held = true;
    if (p.mode === Mode.Ready) startShot(s, lag);
  } else if (code === Action.ShootUp) {
    p.held = false;
    if (p.mode !== Mode.Shoot) return;
    const t = p.t > lag ? p.t - lag : 0;
    if (t < TAKEOFF_TICK) {
      p.mode = Mode.Ready;
      emit(ev, EventType.Fake, p.x, 1, p.z, 0);
    } else releaseShot(s, t, ev);
  }
}

function settleShot(s: GameState, rules: LevelRules): void {
  const p = s.player;
  const ball = s.balls[s.current];
  if (!ball?.done) return;
  s.last.settled = true;
  s.last.made = ball.scored;
  if (ball.scored) {
    s.score += ball.points;
    s.makes++;
    s.streak++;
    if (s.streak > s.bestStreak) s.bestStreak = s.streak;
  } else s.streak = 0;

  // Each spot has an equal share of the time. Move on once this one's share is used up.
  const played = rules.seconds * SIM_HZ - s.timeLeft;
  const share = (rules.seconds * SIM_HZ) / rules.spots.length;
  let next = Math.floor(played / share);
  if (next > rules.spots.length - 1) next = rules.spots.length - 1;
  const moving = next !== p.spot;
  p.spot = next;
  p.fromX = p.x;
  p.fromZ = p.z;
  p.mode = Mode.Wait;
  p.wait = p.waitTotal = moving ? NEXT_SPOT_TICKS : NEXT_BALL_TICKS;
}

function stepPlayer(s: GameState, rules: LevelRules, ev: SimEvents): void {
  const p = s.player;
  p.px = p.x;
  p.pz = p.z;
  if (p.mode === Mode.Shoot) {
    p.t++;
    if (p.t === TAKEOFF_TICK) emit(ev, EventType.Takeoff, p.x, 0, p.z, 0);
    if (p.t >= AUTO_RELEASE_TICK) releaseShot(s, p.t, ev);
  } else if (p.mode === Mode.Follow) {
    p.t++;
    settleShot(s, rules);
  } else if (p.mode === Mode.Wait) {
    p.wait--;
    const spot = rules.spots[p.spot];
    if (spot) {
      const k = smoothstep(p.waitTotal, 0, p.wait);
      p.x = lerp(p.fromX, spot.x, k);
      p.z = lerp(p.fromZ, spot.z, k);
    }
    if (p.wait <= 0) {
      p.mode = Mode.Ready;
      p.t = 0;
      if (s.timeLeft > 0) {
        emit(ev, EventType.BallReady, p.x, 1, p.z, 0);
        if (p.held) startShot(s, 0);
      }
    }
  }
}

export function stepWorld(s: GameState, rules: LevelRules, ev: SimEvents): void {
  if (s.phase === Phase.Live && s.timeLeft > 0) s.timeLeft--;
  if (s.phase !== Phase.Over) stepPlayer(s, rules, ev);
  for (let i = 0; i < BALLS; i++) {
    const b = s.balls[i];
    if (b?.live) stepBall(b, ev);
  }
  // A shot begun before the buzzer still counts. Nothing new may start.
  const idle = s.player.mode === Mode.Ready || s.player.mode === Mode.Wait;
  if (s.phase === Phase.Live && s.timeLeft === 0 && idle) {
    s.phase = Phase.Over;
    emit(ev, EventType.Over, 0, 0, 0, s.score);
  }
  s.tick++;
}
