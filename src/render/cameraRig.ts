// Behind and beside the shooter, looking at the rim. Leans in on the release and settles on
// the rim, then comes back for the next ball.
import { MathUtils, type PerspectiveCamera, Vector3 } from "three";
import { RIM_HEIGHT } from "../sim/constants";

const BACK = 4.3;
const SIDE = 0.62;
const HEIGHT = 2.25;
const LEAN = 1.5;
const LEAN_FOV = 5;
const PUNCH_FOV = 2.6;

const wantPos = new Vector3();
const wantLook = new Vector3();

export class CameraRig {
  private readonly pos = new Vector3();
  private readonly look = new Vector3();
  private lean = 0;
  private punch = 0;
  private baseFov = 58;
  private fresh = true;
  private readonly calm: boolean;

  constructor(private readonly camera: PerspectiveCamera) {
    this.calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  }

  resize(aspect: number): void {
    // Portrait keeps the full view; wider screens narrow it so the hoop stays large.
    this.baseFov = aspect < 0.75 ? 58 : 50;
    this.camera.aspect = aspect;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
  }

  /** The extra beat for a perfect release. */
  beat(): void {
    if (!this.calm) this.punch = 1;
  }

  /** Jump straight to the right place on the next frame instead of gliding there. */
  cut(): void {
    this.fresh = true;
  }

  /** The shooter is at (x, z), with the basket at the origin. `shot` says whether the ball is on its way there. */
  update(x: number, z: number, shot: boolean, dt: number): void {
    const d = Math.hypot(x, z);
    const ux = -x / d;
    const uz = -z / d;

    const following = shot && !this.calm;
    this.lean = MathUtils.damp(this.lean, following ? 1 : 0, following ? 2.6 : 5, dt);
    this.punch = MathUtils.damp(this.punch, 0, 7, dt);

    const back = BACK - LEAN * this.lean;
    wantPos.set(x - ux * back - uz * SIDE, HEIGHT + 0.12 * this.lean, z - uz * back + ux * SIDE);
    wantLook.set(0, RIM_HEIGHT - 0.95 + 0.55 * this.lean, 0);
    if (this.fresh) {
      this.fresh = false;
      this.pos.copy(wantPos);
      this.look.copy(wantLook);
    } else {
      const k = 1 - Math.exp(-11 * dt);
      this.pos.lerp(wantPos, k);
      this.look.lerp(wantLook, k);
    }
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
    const fov = this.baseFov - LEAN_FOV * this.lean - PUNCH_FOV * this.punch;
    if (Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();
  }
}
