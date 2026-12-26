// When the stand-ins for a person let go of a shot, and leave the floor for one: by the clock of
// whichever way the ball is being put up, as a person reads it off the meter and the other player.
import { DT } from "../../src/sim/constants";
import { finishes, timing } from "../../src/sim/finish";
import { kindGiven } from "../../src/sim/match/finishing";
import type { Athlete, MatchState } from "../../src/sim/match/state";

/** The shot step to let go at for a press made now, `off` steps from the best one. Never so soon that it is a fake. */
export function letGoStep(s: MatchState, i: number, off: number): number {
  const clock = timing(kindGiven(s, i, 0));
  return Math.max(clock.takeoff + 3, Math.round(clock.ideal + off));
}

/** The step of `foe`'s shot to jump at: a little before the ball goes, or as a run at the basket leaves the floor. */
export function jumpStep(foe: Athlete, off: number): number {
  const clock = timing(foe.kind);
  return Math.round((finishes(foe.kind) ? clock.takeoff - 8 : clock.ideal - 14) + off);
}

/**
 * What a person sees of the player they guard: where that player was `late` steps ago, led along
 * the way they were going then. So a steady run is followed well enough, and a change of direction
 * is not seen until it is over.
 */
export class Eyes {
  private readonly log: { x: number; z: number; vx: number; vz: number }[] = [];
  private on = -1;

  constructor(private readonly late: number) {}

  see(foe: Athlete, who: number): { x: number; z: number } {
    if (who !== this.on) {
      this.on = who;
      this.log.length = 0;
    }
    this.log.push({ x: foe.x, z: foe.z, vx: foe.vx, vz: foe.vz });
    const back = Math.min(this.late, this.log.length - 1);
    const was = this.log[this.log.length - 1 - back]!;
    return { x: was.x + was.vx * back * DT, z: was.z + was.vz * back * DT };
  }
}
