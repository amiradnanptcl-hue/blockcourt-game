// What every basket does, whatever it is made of and wherever it stands: its net is cord that the
// ball pushes through, its ring gives when the ball hits it, and the whole stand dips under somebody
// who hangs on it and swings when they let go. Looks only: what the ball does is the simulation's.
import { type ColorRepresentation, Group } from "three";
import { BACKBOARD_FACE_Z, RIM_HEIGHT } from "../sim/constants";
import { Net } from "./net";
import { RingSpring, StandSpring } from "./ringSpring";

/** How fast a basket comes and goes as the camera passes its edge, in shares a second. */
const FADE = 6;
/** The net begins just under the iron. */
const HOOKS = 0.012;
/** How hard the net jumps when the ring is struck, for each metre a second, at most, and when somebody lands on it. */
const RATTLE = 0.3;
const RATTLE_MOST = 1.6;

/** What a match needs of a basket. Places are in the basket's own space: the ring over the origin, the court towards +z. */
export interface Basket {
  readonly group: Group;
  /** The ball hit the ring at (x, z) with this speed. */
  hit(speed: number, x: number, z: number): void;
  /** A player hangs on the ring for so many seconds. */
  hang(seconds: number): void;
  /** How far the front of the ring is down, in radians from level. */
  readonly bent: number;
  /** How far the ring has gone down where it is fixed to the board, and how far out over the court, in metres. */
  readonly sunk: number;
  readonly leant: number;
  /** Steps out of the camera's way, or back into the picture, shadow and all. */
  show(on: boolean, dt: number): void;
  /** The ball is at (x, y, z). */
  update(dt: number, x: number, y: number, z: number): void;
}

export abstract class Sprung implements Basket {
  readonly group = new Group();
  /** Everything that tips with the stand. */
  protected readonly stand = new Group();
  /** Rim, bracket and net. Hinged at the board, so it can give when the ball hits it. */
  protected readonly ring = new Group();
  private readonly net: Net;
  private readonly spring = new RingSpring();
  private readonly steel: StandSpring;
  private shown = 1;

  /** `foot` is where along z the stand meets the floor, `dips` how far it tips under a player's weight, in radians, and `cord` the colour of its net. */
  constructor(
    private readonly foot: number,
    dips: number,
    cord: ColorRepresentation,
  ) {
    this.steel = new StandSpring(dips);
    this.net = new Net(cord);
    this.net.mesh.position.set(0, -HOOKS, -BACKBOARD_FACE_Z);
    this.net.mesh.renderOrder = 2;
    this.ring.position.set(0, RIM_HEIGHT, BACKBOARD_FACE_Z);
    this.ring.add(this.net.mesh);
    this.stand.add(this.ring);
    this.group.add(this.stand);
  }

  /** How much of it there is to be seen, 0 to 1. */
  protected abstract fade(share: number): void;

  hit(speed: number, x: number, z: number): void {
    this.spring.hit(speed);
    this.net.shake(Math.min(RATTLE_MOST, speed * RATTLE), x, z);
  }

  hang(seconds: number): void {
    this.spring.hang(seconds);
    this.steel.hang(seconds);
    this.net.shake(RATTLE_MOST, 0, 0.2);
  }

  get bent(): number {
    return this.spring.angle + this.steel.angle;
  }

  get sunk(): number {
    return this.steel.angle * (BACKBOARD_FACE_Z - this.foot);
  }

  get leant(): number {
    return this.steel.angle * RIM_HEIGHT;
  }

  show(on: boolean, dt: number): void {
    const to = on ? 1 : 0;
    if (this.shown === to) return;
    this.shown = on ? Math.min(1, this.shown + FADE * dt) : Math.max(0, this.shown - FADE * dt);
    this.fade(this.shown);
    this.net.opacity = this.shown;
    this.group.visible = this.shown > 0;
  }

  update(dt: number, x: number, y: number, z: number): void {
    this.net.update(dt, x, y - RIM_HEIGHT, z);
    this.spring.update(dt);
    this.ring.rotation.x = this.spring.angle;
    this.steel.update(dt);
    const { angle } = this.steel;
    // It tips about its foot, which stays where it is.
    this.stand.rotation.x = angle;
    this.stand.position.set(0, this.foot * Math.sin(angle), this.foot * (1 - Math.cos(angle)));
  }
}
