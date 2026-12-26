// What the picture makes of a moment: the streak behind a shot, the ring as it leaves the hand, the
// sparks from the net, the shock of a dunk. Each says something that has happened, and who did it:
// it burns in the lights of their team, as on the scoreboard. How much of it there is goes by how
// good it was, so a perfect release looks like one before the ball comes down. What follows a ball
// that the person's own side has thrown is in the colours of the ball they have chosen, if that has
// any of its own (goals/looks.ts). Nothing here is asked by the match, and nothing is made once the
// picture is running.
import { Group, type Vector3 } from "three";
import type { TrailColours } from "../goals/looks";
import type { Glow } from "../levels/teams";
import { RIM_HEIGHT } from "../sim/constants";
import { EventType, type SimEvent } from "../sim/events";
import { dunks, finishes } from "../sim/finish";
import { BallMode, MatchPhase, type MatchState } from "../sim/match/state";
import { onFire } from "../sim/match/tricks";
import { Grade } from "../sim/shot";
import { type Burst, Bursts, Shape } from "./bursts";
import { Confetti } from "./confetti";
import { heroOf } from "./director";
import { type Fire, IRON, kindle, OURS, THEIRS, TRAIL, trail } from "./ink";
import { Sparks, type Spray } from "./sparks";
import { Streak, STREAKS } from "./streak";

const SPARKS = 220;
const BURSTS = 14;
const PAPER = 900;
/** A touch of the iron slower than this, in metres a second, is not worth a spark. */
const TOUCH = 1.6;
/** Seconds between one ember and the next from a ball on its way in, and between two puffs of flame from one in hot hands. */
const EMBERS = 0.022;
const PUFFS = 0.013;

export class Effects {
  readonly group = new Group();
  readonly streak = new Streak();
  readonly sparks = new Sparks(SPARKS);
  readonly bursts = new Bursts(BURSTS);
  readonly confetti = new Confetti(PAPER);
  /** The side the person is on. */
  private team = 0;
  /** The colours of the trail of the ball they have chosen, or null when it has none of its own. */
  private colours: TrailColours | null = null;
  /** Whether what is in the air was let go well enough to shed embers. */
  private burning = false;
  private ember = 0;
  /** Written over and handed on, so that nothing is made while the match runs. */
  private readonly spray: Spray = { count: 0, x: 0, y: 0, z: 0, dx: 0, dy: 1, dz: 0, spread: 1, speed: 1, life: 1, size: 0.02, fall: 0, drag: 1, fire: OURS, soft: false };
  private readonly burst: Burst = { shape: Shape.Ring, x: 0, y: 0, z: 0, from: 0, to: 1, life: 1, wait: 0, fire: OURS, strength: 1 };

  /** `calm` is for somebody who has asked for less motion: the streak stays, and nothing flashes. */
  constructor(private readonly calm: boolean) {
    this.group.add(this.bursts.mesh, this.streak.mesh, this.sparks.mesh, this.confetti.mesh);
  }

  /** Whose lights are whose: the person is on side `team`. What is up already takes them up as well. */
  dress(team: number, mine: Glow, theirs: Glow): void {
    this.team = team;
    kindle(OURS, mine);
    kindle(THEIRS, theirs);
    trail(this.colours);
    this.confetti.dress(mine);
  }

  /** The person has chosen a ball that leaves a trail in these colours, or one that leaves it in the lights of their team. */
  wear(colours: TrailColours | null): void {
    this.colours = colours;
    trail(colours);
  }

  onEvent(e: SimEvent, s: MatchState): void {
    const by = s.players[e.by];
    const own = by?.team === this.team;
    const fire = own ? OURS : THEIRS;
    const tail = own ? TRAIL : THEIRS;
    const hot = by !== undefined && onFire(s, by.team) && s.phase !== MatchPhase.FreeThrow;
    switch (e.type) {
      case EventType.Release: {
        this.burning = e.strength === Grade.Perfect || hot;
        // A dunk is let go of in the hand. Its streak began on the way up and its moment is at the ring.
        if (by && dunks(by.kind)) return;
        this.streak.start(this.burning ? STREAKS.perfect : e.strength === Grade.Good ? STREAKS.good : STREAKS.plain, tail);
        if (e.strength !== Grade.Perfect) return;
        this.flash(Shape.Ring, e.x, e.y, e.z, 0.1, by && finishes(by.kind) ? 0.6 : 0.8, 0.36, tail, 1);
        this.throw_(14, e.x, e.y, e.z, 0, 0.3, 0, 0.9, 3.4, 0.42, 0.024, 3, 3.5, tail);
        return;
      }
      case EventType.Takeoff:
        if (by && dunks(by.kind)) this.streak.start(STREAKS.rise, tail);
        return;
      case EventType.Pass:
        this.burning = false;
        this.streak.start(STREAKS.pass, tail);
        return;
      case EventType.Catch:
      case EventType.Pickup:
        this.burning = false;
        this.streak.stop();
        return;
      case EventType.Cross:
        this.streak.start(STREAKS.cross, tail);
        return;
      case EventType.Rim:
      case EventType.Board:
        this.burning = false;
        this.streak.stop();
        if (e.type === EventType.Board || e.strength < TOUCH) return;
        this.flash(Shape.Star, e.x, e.y, e.z, 0.1, 0.12 + 0.04 * Math.min(e.strength, 6), 0.16, IRON, 0.7);
        this.throw_(5, e.x, e.y, e.z, 0, 0.5, 0, 0.85, 2.6, 0.3, 0.016, 8, 3, IRON);
        return;
      case EventType.Score: {
        this.burning = false;
        this.streak.stop();
        // One is hardly worth a glance. Three, or a dunk, is worth more than two.
        const slam = by !== undefined && dunks(by.kind) && e.strength > 1;
        const much = e.strength <= 1 ? 0.4 : e.strength === 3 || slam ? 1 : 0.7;
        const net = RIM_HEIGHT - 0.3;
        // From behind the net: what everybody wants to see just then is the ball going through it.
        if (much > 0.5) this.flash(Shape.Behind, e.x, slam ? RIM_HEIGHT : net, e.z, 0.2, slam ? 1.2 : 0.35 + 0.5 * much, 0.3, fire, 0.9);
        this.flash(Shape.Floor, e.x, RIM_HEIGHT + 0.02, e.z, 0.24, 0.55 + 0.75 * much, 0.5, fire, much);
        if (much === 1) this.flash(Shape.Floor, e.x, RIM_HEIGHT + 0.02, e.z, 0.24, 1.75, 0.6, fire, 0.8, 0.14);
        // A dunk is felt in the floor too.
        if (slam) this.flash(Shape.Floor, e.x, 0.03, e.z, 0.5, 2.1, 0.6, fire, 0.55);
        this.throw_(Math.round((slam ? 56 : 44) * much * much), e.x, net, e.z, 0, slam ? 0.1 : -0.35, 0, 0.8, 3 + (slam ? 3 : 1.6) * much, 0.8, 0.024, 6.5, 2.4, fire);
        return;
      }
      case EventType.Grab:
        // A hand hits the iron. Whether the ball goes down is another matter, and that is where the noise is.
        this.streak.stop();
        this.flash(Shape.Star, e.x, e.y, e.z, 0.2, 0.55, 0.22, fire, 0.9);
        this.throw_(16, e.x, e.y, e.z, 0, 0.2, 0, 0.95, 4.2, 0.4, 0.02, 8, 3.4, fire);
        return;
      case EventType.Block: {
        const v = s.ball;
        const fast = Math.max(Math.hypot(v.vx, v.vy, v.vz), 1e-3);
        this.burning = false;
        this.streak.start(STREAKS.struck, fire);
        this.flash(Shape.Star, e.x, e.y, e.z, 0.2, 0.85, 0.28, fire, 1);
        this.flash(Shape.Ring, e.x, e.y, e.z, 0.15, 1.1, 0.4, fire, 0.8);
        this.throw_(18, e.x, e.y, e.z, v.vx / fast, v.vy / fast, v.vz / fast, 0.4, 6, 0.4, 0.024, 6, 4, fire);
        return;
      }
      case EventType.Steal:
        this.burning = false;
        this.streak.start(STREAKS.struck, fire);
        this.flash(Shape.Star, e.x, e.y, e.z, 0.12, 0.5, 0.24, fire, 1);
        this.throw_(8, e.x, e.y, e.z, 0, 0.6, 0, 0.8, 3.2, 0.32, 0.02, 6, 4, fire);
        return;
    }
  }

  /** The captain of a team that has just been chosen, by the middle of his chest. It goes off in front of him, where it covers his change of shirt, and behind him. */
  hail(x: number, y: number, z: number, mine: boolean): void {
    const fire = mine ? OURS : THEIRS;
    this.flash(Shape.Star, x, y, z + 0.3, 0.5, 1.05, 0.3, fire, 1);
    this.flash(Shape.Ring, x, y, z - 0.7, 0.3, 1.5, 0.5, fire, 1);
    this.flash(Shape.Ring, x, y, z - 0.7, 0.2, 1.15, 0.55, fire, 0.7, 0.1);
    this.throw_(40, x, y, z + 0.2, 0, 0.45, 0.2, 0.95, 4.4, 0.6, 0.022, 6, 3.4, fire);
  }

  /** `ball` is where the ball is drawn, and `dt` the seconds that have gone by in the picture. */
  update(s: MatchState, dt: number, ball: Vector3, eye: Vector3): void {
    this.streak.update(ball.x, ball.y, ball.z, dt, eye);
    if (!this.calm) this.burn(s, dt, ball);
    if (this.calm || s.phase !== MatchPhase.Over || s.winner !== this.team) this.confetti.stop();
    else if (!this.confetti.on) {
      const star = s.players[heroOf(s)];
      this.confetti.start(star?.x ?? 0, star?.z ?? 0);
    } else this.confetti.update(dt);
    this.sparks.update(dt);
    this.bursts.update(dt);
  }

  /** The picture is of something else now. */
  clear(): void {
    this.burning = false;
    this.ember = 0;
    this.streak.clear();
    this.sparks.clear();
    this.bursts.clear();
    this.confetti.stop();
  }

  /** A shot that was let go perfectly sheds embers all the way, and a ball in the hands of somebody who has not missed for a while is on fire. */
  private burn(s: MatchState, dt: number, ball: Vector3): void {
    const holder = s.ballMode === BallMode.Held && s.phase === MatchPhase.Live ? s.players[s.holder] : undefined;
    const held = holder !== undefined && onFire(s, holder.team);
    if (!held && !(this.burning && s.ballMode === BallMode.Shot)) {
      this.ember = 0;
      return;
    }
    const { spray } = this;
    spray.dx = spray.dz = 0;
    spray.dy = 1;
    spray.soft = held;
    spray.spread = held ? 0.3 : 0.6;
    spray.speed = held ? 1 : 0.5;
    spray.life = held ? 0.42 : 0.6;
    spray.size = held ? 0.13 : 0.02;
    spray.fall = held ? -2.2 : 1.2;
    spray.drag = 1.5;
    const every = held ? PUFFS : EMBERS;
    this.ember += dt;
    while (this.ember >= every) {
      this.ember -= every;
      this.sparks.ember(ball, held ? 0.07 : 0.09, holder ? (holder.team === this.team ? TRAIL : THEIRS) : this.streak.fire, spray);
    }
    spray.soft = false;
  }

  private flash(shape: Shape, x: number, y: number, z: number, from: number, to: number, life: number, fire: Fire, strength: number, wait = 0): void {
    if (this.calm) return;
    const b = this.burst;
    b.shape = shape;
    b.x = x;
    b.y = y;
    b.z = z;
    b.from = from;
    b.to = to;
    b.life = life;
    b.wait = wait;
    b.fire = fire;
    b.strength = strength;
    this.bursts.add(b);
  }

  private throw_(count: number, x: number, y: number, z: number, dx: number, dy: number, dz: number, spread: number, speed: number, life: number, size: number, fall: number, drag: number, fire: Fire): void {
    if (this.calm) return;
    const p = this.spray;
    p.count = count;
    p.x = x;
    p.y = y;
    p.z = z;
    p.dx = dx;
    p.dy = dy;
    p.dz = dz;
    p.spread = spread;
    p.speed = speed;
    p.life = life;
    p.size = size;
    p.fall = fall;
    p.drag = drag;
    p.fire = fire;
    this.sparks.spray(p);
  }
}
