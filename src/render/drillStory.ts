// The drill's rules know one shooter, and a basket in the middle of a world of its own. The cast
// (cast.ts) knows matches. This tells it the drill as a match with one player in it, at the far
// basket of a full court: the same dribble, the same jump on the same clock, and the next ball
// thrown in from the side. It only watches the drill. Nothing here can change what happens in it.
// It has no Three.js in it, so what it says can be tested.
import { oneOnOne } from "../levels/oneOnOne";
import type { SimEvent } from "../sim/events";
import { Kind, timing } from "../sim/finish";
import { clamp, lerp, smoothstep } from "../sim/math";
import { attackSign, HOOP_Z } from "../sim/match/court";
import { CATCH_TICK, dribbleAt, type Spot as Place } from "../sim/match/dribble";
import { Act, BallMode, createMatch, MatchPhase, type MatchState } from "../sim/match/state";
import { DRIBBLE_TICKS } from "../sim/match/tuning";
import type { LevelRules } from "../sim/rules";
import { SIM_HZ } from "../sim/constants";
import { type HeldBall, heldBall } from "../sim/shot";
import { type GameState, Mode, Phase } from "../sim/state";

/** Where the next ball is thrown from, and where it is caught: across to the shooter's right, ahead, and up. */
const FEED = { across: 2.7, ahead: 1.5, y: 1.35 };
const CAUGHT = { across: 0.12, ahead: 0.42, y: 1.22 };
/** The longest a throw is in the air, in steps, and how far its middle rises above a straight line. */
const FLIGHT = 40;
const ARC = 0.12;
/** Steps for a ball to settle from wherever it was into a dribble, or into the shot. */
const INTO_DRIBBLE = 26;
const INTO_SHOT = 30;
/** Far enough away that nobody sees the player the match needs and the drill has not got. */
const AWAY = 400;

const place: Place = { across: 0, ahead: 0, y: 0 };
const hands: HeldBall = { f: 0, y: 0 };

/** Where the ball is in a bounce that has gone on for `steps`, which need not be whole. */
function bounceAt(steps: number, out: Place): void {
  dribbleAt(steps % DRIBBLE_TICKS, 0, out);
}

export class DrillStory {
  /** What the cast is told. */
  readonly match: MatchState;
  /** Where the ball in hand, or the one being thrown to the shooter, is drawn. On the match's court, like the rest. */
  readonly ball = { x: 0, y: 1, z: 0 };
  /** That there is such a ball. The ones already shot are the drill's own to draw. */
  inHand = true;
  /** The shooter is somewhere new, or a new run has begun: whatever was moving smoothly should start again. */
  cut = true;
  /** The dribble has met the floor since the last time. */
  bounced = false;

  private spot = -1;
  private tick = -1;
  private mode: number = -1;
  /** When the shooter last began on what it is doing, in steps. */
  private since = 0;
  /** How far the ball was then from where that wants it. */
  private readonly gap = { x: 0, y: 0, z: 0 };
  private bounce = 0;
  /** Steps the ball takes to settle into the dribble it is on: none for the one the run began with. */
  private wait = 0;
  private readonly was = { x: 0, y: 0, z: 0 };
  private readonly told: SimEvent = { type: 1, x: 0, y: 0, z: 0, strength: 0, by: 0 };

  constructor(private readonly rules: LevelRules) {
    const [level] = oneOnOne;
    if (!level) throw new Error("There is no match to tell the drill as");
    this.match = createMatch(1, { ...level.rules, skills: [null, null] });
    const other = this.match.players[1];
    if (other) other.x = other.px = AWAY;
  }

  /** The same moment as the match would tell it: done by the shooter, at the far basket. It is written over the next time. */
  retell(e: SimEvent, s: GameState): SimEvent {
    const { told } = this;
    this.match.run[0] = s.streak;
    told.type = e.type;
    told.x = e.x;
    told.y = e.y;
    told.z = e.z + attackSign(0) * HOOP_Z;
    told.strength = e.strength;
    return told;
  }

  /** Brings the story up to the drill as it is `alpha` of the way from its last step to this one. */
  follow(s: GameState, alpha: number): void {
    const m = this.match;
    const p = m.players[0];
    const at = this.rules.spots[s.player.spot];
    if (!p || !at) return;
    const again = s.tick < this.tick;
    this.cut = again || s.player.spot !== this.spot;
    this.spot = s.player.spot;
    this.tick = s.tick;
    const now = s.tick - 1 + alpha;
    const { mode } = s.player;
    m.tick = s.tick;
    m.phase = s.phase === Phase.Over ? MatchPhase.Over : MatchPhase.Live;
    m.winner = s.phase !== Phase.Over ? -1 : s.score >= this.rules.target ? 0 : 1;

    // The shooter stands where the shots are taken from. Between two spots the picture cuts.
    const far = Math.sqrt(at.x * at.x + at.z * at.z);
    p.x = p.px = at.x;
    p.z = p.pz = at.z + attackSign(0) * HOOP_Z;
    p.fx = -at.x / far;
    p.fz = -at.z / far;
    const up = mode === Mode.Shoot || (mode === Mode.Follow && s.player.t < timing(Kind.Jumper).end);
    p.act = up ? Act.Shoot : Act.Free;
    p.kind = Kind.Jumper;
    p.t = s.player.t;
    m.run[0] = s.streak;

    const fresh = again || this.mode < 0;
    const changed = fresh || mode !== this.mode;
    if (changed) {
      this.since = mode === Mode.Shoot ? now - Math.max(0, s.player.t - 1 + alpha) : now;
      this.bounce = CATCH_TICK;
      this.wait = fresh ? 0 : INTO_DRIBBLE;
    }
    this.mode = mode;
    this.bounced = false;
    this.inHand = true;
    const along = now - this.since;

    if (mode === Mode.Ready) {
      m.ballMode = BallMode.Held;
      m.holder = 0;
      if (changed) m.heldSince = s.tick;
      // A ball still settling into the hand waits there for it.
      const steps = CATCH_TICK + Math.max(0, along - this.wait);
      const bounce = steps % DRIBBLE_TICKS;
      this.bounced = bounce < this.bounce;
      this.bounce = bounce;
      // The cast takes the ball to be drawn between the last step and this one.
      m.catchT = along < this.wait ? 1 : 0;
      m.bounce = along < this.wait ? CATCH_TICK : (Math.round(bounce - alpha) + 2) % DRIBBLE_TICKS;
      bounceAt(steps, place);
      this.put(p, place.across, place.ahead, place.y);
      if (changed) this.leave(fresh);
      this.settle(1 - smoothstep(0, INTO_DRIBBLE, along));
    } else if (mode === Mode.Shoot) {
      m.ballMode = BallMode.Held;
      m.holder = 0;
      m.catchT = 0;
      const t = Math.max(0, s.player.t - 1 + alpha);
      heldBall(t, hands);
      if (changed) {
        // Measured from where the hands would have it at that moment, not a step or two later.
        this.put(p, 0, hands.f, hands.y);
        this.leave(fresh);
        this.since = now;
      }
      this.put(p, 0, hands.f, hands.y);
      this.settle(1 - smoothstep(0, INTO_SHOT, now - this.since));
    } else if (mode === Mode.Wait && s.phase !== Phase.Over) {
      const whole = Math.min(s.player.waitTotal, FLIGHT);
      const left = Math.max(0, s.player.wait - alpha);
      const k = clamp(1 - left / whole, 0, 1);
      m.holder = -1;
      this.inHand = left < whole;
      m.ballMode = this.inHand ? BallMode.Pass : BallMode.Dead;
      m.passTo = 0;
      m.passFrom = 1;
      this.put(p, lerp(FEED.across, CAUGHT.across, k), lerp(FEED.ahead, CAUGHT.ahead, k), lerp(FEED.y, CAUGHT.y, k) + 4 * ARC * k * (1 - k));
      // How soon it is there, as the cast works it out: by how far it has to go and how fast it is going.
      const across = ((CAUGHT.across - FEED.across) * SIM_HZ) / whole;
      const ahead = ((CAUGHT.ahead - FEED.ahead) * SIM_HZ) / whole;
      m.ball.vx = -p.fz * across + p.fx * ahead;
      m.ball.vz = p.fx * across + p.fz * ahead;
    } else {
      // In the air: everybody watches it go.
      m.ballMode = mode === Mode.Follow ? BallMode.Shot : BallMode.Dead;
      m.holder = -1;
      this.inHand = false;
      const shot = s.balls[s.current];
      if (shot) {
        this.ball.x = shot.x;
        this.ball.y = shot.y;
        this.ball.z = shot.z + attackSign(0) * HOOP_Z;
      }
    }
    m.ball.x = m.ball.px = this.ball.x;
    m.ball.y = m.ball.py = this.ball.y;
    m.ball.z = m.ball.pz = this.ball.z;
  }

  /** Puts the ball beside the shooter: this far to their right, ahead of them, and up. */
  private put(p: { x: number; z: number; fx: number; fz: number }, across: number, ahead: number, y: number): void {
    this.was.x = this.ball.x;
    this.was.y = this.ball.y;
    this.was.z = this.ball.z;
    this.ball.x = p.x - p.fz * across + p.fx * ahead;
    this.ball.y = y;
    this.ball.z = p.z + p.fx * across + p.fz * ahead;
  }

  /** Notes how far the ball has to come from where it was last drawn. */
  private leave(fresh: boolean): void {
    this.gap.x = fresh ? 0 : this.was.x - this.ball.x;
    this.gap.y = fresh ? 0 : this.was.y - this.ball.y;
    this.gap.z = fresh ? 0 : this.was.z - this.ball.z;
  }

  private settle(share: number): void {
    this.ball.x += this.gap.x * share;
    this.ball.y += this.gap.y * share;
    this.ball.z += this.gap.z * share;
  }
}
