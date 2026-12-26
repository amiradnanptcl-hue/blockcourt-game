// The captain and the cup, measured on his own skeleton: both hands are on its foot the whole way, it
// goes round his face and not through it, and it ends over his head.
import { type Bone, Vector3 } from "three";
import { beforeAll, describe, expect, it } from "vitest";
import type { Clubs } from "../../src/levels/matchUp";
import type { AthleteModel } from "../../src/render/athlete";
import { Cast } from "../../src/render/cast";
import { lineupsOf } from "../../src/render/people";
import { Podium } from "../../src/render/podium";
import { CUP_HIGH, CUP_HOLD } from "../../src/render/trophy";
import { TEAM_IDS } from "../../src/sim/match/teams";
import { loadAthlete } from "./model";

let model: AthleteModel;
beforeAll(async () => {
  model = await loadAthlete();
});

const lens = new Vector3(0, 1.1, 6);
const ball = new Vector3();
/** How thick the cup is on its way up: metres over its foot, and metres out from its middle. */
const OUTLINE = [[0, 0.121], [0.045, 0.121], [0.06, 0.1], [0.14, 0.09], [0.19, 0.032], [0.22, 0.035], [0.3, 0.095], [0.38, 0.125], [0.44, 0.14], [0.52, 0.11], [0.59, 0.03]] as const;
/** His head, near enough: a ball of this many metres, that far over the joint of it. */
const HEAD = { round: 0.115, over: 0.09 };

/** Hands the cup over to this team and calls `see` for every picture of it, sixty a second. */
function handOver(club: (typeof TEAM_IDS)[number], seconds: number, see: (at: { cast: Cast; podium: Podium; t: number; foot: Vector3; head: Vector3; hands: [Vector3, Vector3] }) => void): void {
  const clubs: Clubs = [club, club === "frost" ? "dragons" : "frost"];
  const podium = new Podium(5);
  podium.bring(clubs, [12, 8]);
  const cast = new Cast(model, lineupsOf(clubs, 5, 0));
  const foot = new Vector3();
  const head = new Vector3();
  const hands: [Vector3, Vector3] = [new Vector3(), new Vector3()];
  for (let frame = 0; frame < seconds * 60; frame++) {
    podium.step();
    podium.step();
    podium.events.count = 0;
    cast.cupBy = podium.hero;
    cast.cupUp = podium.up(1);
    const b = podium.state.ball;
    cast.update(podium.state, 1, 1 / 60, ball.set(b.x, b.y, b.z), lens);
    const athlete = cast.athlete(podium.hero);
    foot.setFromMatrixPosition(cast.cup);
    head.setFromMatrixPosition((athlete.root.getObjectByName("head") as Bone).matrixWorld);
    athlete.grip("r", hands[0]);
    athlete.grip("l", hands[1]);
    see({ cast, podium, t: frame / 60, foot, head, hands });
  }
}

describe("the captain lifts the cup", () => {
  it("and has his face over it before that, for everybody to see", () => {
    for (const club of TEAM_IDS) {
      let over = 9;
      handOver(club, 1, ({ podium, foot, head }) => {
        if (podium.up(1) < 0.01) over = Math.min(over, head.y + 0.02 - foot.y - CUP_HIGH);
      });
      expect(over, club).toBeGreaterThan(0.06);
    }
  });

  it("while the others clap, and when it is up none of them stands there with his arms down", () => {
    const seen = new Set<string>();
    handOver("cobras", 12, ({ cast, podium, t }) => {
      for (let i = 0; i < 5; i++) {
        if (i === podium.hero) continue;
        const doing = cast.doing(i);
        if (t > 0.5 && t < 1) expect(["clap", ""]).toContain(doing);
        if (t > 4) expect(["clap", "arms_up"]).toContain(doing);
        if (t > 4) seen.add(doing);
      }
    });
    expect(seen.size).toBe(2);
  });

  it("in both hands, on its foot, all the way: every captain there is", () => {
    for (const club of TEAM_IDS) {
      let worst = 0;
      handOver(club, 4, ({ t, foot, hands }) => {
        // It is put into his hands before there is anything to see.
        if (t < 0.25) return;
        for (const hand of hands) worst = Math.max(worst, hand.distanceTo(new Vector3(foot.x, foot.y + CUP_HOLD, foot.z)));
      });
      expect(worst, club).toBeLessThan(0.05);
    }
  });

  it("from his chest, round his face, to over his head, and stands it upright", () => {
    for (const club of TEAM_IDS) {
      let first = 9;
      let last = -9;
      let clear = 9;
      let top = 0;
      handOver(club, 4, ({ cast, t, foot, head }) => {
        if (t > 0.25 && t < 0.6) first = Math.min(first, foot.y - head.y);
        if (t > 1.6) {
          last = Math.max(last, head.y + 0.12 - foot.y);
          top = Math.max(top, foot.y + CUP_HIGH);
        }
        for (const [up, out] of OUTLINE) {
          const away = Math.max(0, Math.hypot(head.x - foot.x, head.z - foot.z) - out);
          clear = Math.min(clear, Math.hypot(away, head.y + HEAD.over - foot.y - up) - HEAD.round);
        }
        const up = new Vector3(0, 1, 0).transformDirection(cast.cup);
        expect(up.y).toBeGreaterThan(0.95);
      });
      expect(first, club).toBeLessThan(-0.15);
      expect(last, club).toBeLessThan(-0.08);
      expect(top, club).toBeGreaterThan(2.4);
      expect(clear, club).toBeGreaterThan(0.02);
    }
  });

  it("and nobody has a cup when none is being handed over", () => {
    const podium = new Podium(5);
    podium.bring(["cobras", "frost"], [12, 8]);
    const cast = new Cast(model, lineupsOf(["cobras", "frost"], 5, 0));
    expect(cast.cupBy).toBe(-1);
    cast.update(podium.state, 1, 1 / 60, ball, lens);
    expect(cast.doing(podium.hero)).not.toBe("arms_up");
  });
});
