// What a wrong guess looks like once it is put right.
//
// A phone draws the other person as carrying on with what they were last heard to do. When it hears that they did something
// else, the match is run again from what is certain, and they turn out to have been elsewhere: by a few centimetres on a
// good line, by a metre and more on a long one. Nobody may jump there. The picture starts from where they were drawn
// and brings them over in about half a second. And the longer the line, the more of the guess is left out of the picture to
// begin with: nobody runs straight on for long. Only the picture: the match knows nothing of it.
import { copyInto } from "../sim/match/copy";
import { BallMode, type MatchState } from "../sim/match/state";

/** How long it takes to make up two thirds of the way, in seconds. A ball in the air is quicker: a pass heard of late has to be there to be caught. */
const FADE = 0.16;
const BALL_FADE = 0.1;
/** This near, in metres, and they are there. */
const THERE = 0.004;
/** Somebody this far out was not guessed wrong: it is another moment of the match. They are put there at once. The ball flies faster than anybody runs. */
const PLAYER_MOST = 2;
const BALL_MOST = 3.5;

/**
 * The player whom the other person steers is drawn this part of the way back to where they were when it was last certain,
 * once that is FAR steps ago, and not at all up to NEAR. Measured with two people who play, on model lines of up to 300 ms
 * there and back: with less than this they slide about more, whenever they turn, and with more they lag behind their own legs.
 */
const BACK = 0.25;
const NEAR = 10;
const FAR = 28;
/** Further than this, in metres, and it is another moment of the match. */
const BACK_MOST = 0.6;
/** How quickly that comes and goes, in seconds. */
const EASE = 0.06;

export class Glide {
  /** What to draw while somebody is on their way over. */
  private readonly copy: MatchState;
  /** By player, and the ball last: where they were drawn, and how far that still is from where they are. */
  private readonly was: Float64Array;
  private readonly off: Float64Array;
  private moving = false;
  /** Nobody has the ball in hand. In a hand it goes with whoever's hand that is. */
  private flying = false;
  /** By player, and the ball last: how far back they are drawn, along x and z. */
  private readonly back: Float64Array;
  private holding = false;
  /** Seconds since the last picture. */
  private gone = 0;

  /** `like` is a state of the match, to be kept and written over. `other` is the slot of the other person. */
  constructor(
    like: MatchState,
    private readonly other: number,
  ) {
    this.copy = like;
    this.was = new Float64Array(3 * (like.players.length + 1));
    this.off = new Float64Array(this.was.length);
    this.back = new Float64Array(2 * (like.players.length + 1));
  }

  /** The match as it has been shown is about to be run again. */
  before(s: MatchState): void {
    this.each(s, false);
  }

  /** The same step again, as it turns out to have been. */
  after(s: MatchState): void {
    this.each(s, true);
  }

  private each(s: MatchState, compare: boolean): void {
    const players = s.players;
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      if (p) this.one(i, p.x, 0, p.z, compare, PLAYER_MOST);
    }
    this.one(players.length, s.ball.x, s.ball.y, s.ball.z, compare, BALL_MOST);
  }

  private one(i: number, x: number, y: number, z: number, compare: boolean, most: number): void {
    const { was, off } = this;
    const at = 3 * i;
    if (!compare) {
      was[at] = x;
      was[at + 1] = y;
      was[at + 2] = z;
      return;
    }
    const dx = (was[at] ?? x) - x;
    const dy = (was[at + 1] ?? y) - y;
    const dz = (was[at + 2] ?? z) - z;
    if (dx === 0 && dy === 0 && dz === 0) return;
    if (dx * dx + dy * dy + dz * dz > most * most) {
      off[at] = off[at + 1] = off[at + 2] = 0;
      return;
    }
    off[at] = (off[at] ?? 0) + dx;
    off[at + 1] = (off[at + 1] ?? 0) + dy;
    off[at + 2] = (off[at + 2] ?? 0) + dz;
    this.moving = true;
  }

  /** `dt` more seconds have gone by. */
  fade(dt: number): void {
    this.gone += dt;
    if (!this.moving) return;
    const off = this.off;
    const ball = off.length - 3;
    const keep = Math.exp(-dt / FADE);
    const quick = this.flying ? Math.exp(-dt / BALL_FADE) : keep;
    let most = 0;
    for (let i = 0; i < off.length; i++) {
      const o = (off[i] ?? 0) * (i < ball ? keep : quick);
      off[i] = o;
      if (o > most) most = o;
      else if (-o > most) most = -o;
    }
    if (most >= THERE) return;
    off.fill(0);
    this.moving = false;
  }

  /** Works out how far back the other person's player is drawn, and the ball if they have it in hand. Whoever was so before is let go bit by bit. */
  private hold(s: MatchState, sure: MatchState): void {
    const who = s.control[this.other] ?? -1;
    const now = s.players[who];
    const then = sure.players[who];
    const ago = s.tick - sure.tick;
    let x = 0;
    let z = 0;
    if (now && then && ago > NEAR) {
      const part = ago < FAR ? (BACK * (ago - NEAR)) / (FAR - NEAR) : BACK;
      x = (then.x - now.x) * part;
      z = (then.z - now.z) * part;
      if (x * x + z * z > BACK_MOST * BACK_MOST) x = z = 0;
    }
    const back = this.back;
    const step = 1 - Math.exp(-this.gone / EASE);
    this.gone = 0;
    this.flying = s.ballMode !== BallMode.Held;
    const ball = s.players.length;
    let most = 0;
    for (let i = 0; i <= ball; i++) {
      const held = i === who || (i === ball && s.holder === who && !this.flying);
      const bx = back[2 * i] ?? 0;
      const bz = back[2 * i + 1] ?? 0;
      const nx = bx + ((held ? x : 0) - bx) * step;
      const nz = bz + ((held ? z : 0) - bz) * step;
      back[2 * i] = nx;
      back[2 * i + 1] = nz;
      most = Math.max(most, Math.abs(nx), Math.abs(nz));
    }
    this.holding = most >= THERE;
    if (!this.holding) back.fill(0);
  }

  /**
   * The match to draw: `s` itself, or while somebody is drawn elsewhere a copy that has them there. It is good until the
   * next. `sure` is the match as far as it is certain.
   */
  picture(s: MatchState, sure: MatchState = s): MatchState {
    this.hold(s, sure);
    if (!this.moving && !this.holding) return s;
    const { copy, off, back } = this;
    copyInto(copy, s);
    const players = copy.players;
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      if (!p) continue;
      const x = (off[3 * i] ?? 0) + (back[2 * i] ?? 0);
      const z = (off[3 * i + 2] ?? 0) + (back[2 * i + 1] ?? 0);
      p.x += x;
      p.px += x;
      p.z += z;
      p.pz += z;
    }
    const b = copy.ball;
    const n = players.length;
    const x = (off[3 * n] ?? 0) + (back[2 * n] ?? 0);
    const y = off[3 * n + 1] ?? 0;
    const z = (off[3 * n + 2] ?? 0) + (back[2 * n + 1] ?? 0);
    b.x += x;
    b.px += x;
    b.y += y;
    b.py += y;
    b.z += z;
    b.pz += z;
    return copy;
  }
}
