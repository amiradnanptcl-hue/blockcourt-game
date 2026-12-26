// Who stands where in a lesson: a match as somebody will play it, with all ten on the floor.
import { describe, expect, it } from "vitest";
import { attackSign, HALF_WIDTH, HOOP_Z } from "../../src/sim/match/court";
import type { MatchState } from "../../src/sim/match/state";
import { STEPS } from "../../src/tour/steps";
import { begin } from "./watch";

/** The lessons in play. At the line everybody walks to their places as they would in a match. */
const PLAYED = STEPS.filter((step) => !step.line);
/** Where player `i` is as whoever watches sees it: to the right, and out from the ring under attack. */
function seen(s: MatchState, i: number): { right: number; out: number } {
  const p = s.players[i];
  const way = attackSign(s.offence);
  return { right: -way * (p?.x ?? 0), out: HOOP_Z - way * (p?.z ?? 0) };
}
const apart = (a: { right: number; out: number }, b: { right: number; out: number }): number => Math.hypot(a.right - b.right, a.out - b.out);

describe("the floor of a lesson", () => {
  it("has two teams of five on it, all at the end where the ball is", () => {
    for (const step of PLAYED) {
      const s = begin(step.id).match.state;
      expect(s.players, step.id).toHaveLength(10);
      for (let i = 0; i < 10; i++) {
        const at = seen(s, i);
        expect(at.out, `${step.id}, player ${i}`).toBeGreaterThan(0.2);
        expect(at.out, `${step.id}, player ${i}`).toBeLessThan(13.5);
        expect(Math.abs(at.right), `${step.id}, player ${i}`).toBeLessThan(HALF_WIDTH - 0.5);
      }
    }
  });

  it("has nobody standing on anybody else's feet", () => {
    for (const step of PLAYED) {
      const s = begin(step.id).match.state;
      for (let i = 0; i < 10; i++) for (let k = 0; k < i; k++) expect(apart(seen(s, i), seen(s, k)), `${step.id}, players ${k} and ${i}`).toBeGreaterThan(0.8);
    }
  });

  it("has whoever is not part of it guarded as they would be, from between them and the ring", () => {
    for (const step of PLAYED) {
      const s = begin(step.id).match.state;
      const placed = new Set(step.places.map(([i]) => i));
      const from = s.offence * 5;
      for (let i = from; i < from + 5; i++) {
        const guard = i < 5 ? i + 5 : i - 5;
        if (placed.has(i) || placed.has(guard)) continue;
        const man = seen(s, i);
        const by = seen(s, guard);
        expect(Math.hypot(by.right, by.out), `${step.id}, player ${guard}`).toBeLessThan(Math.hypot(man.right, man.out));
        expect(apart(man, by), `${step.id}, player ${guard}`).toBeLessThan(2.6);
      }
    }
  });

  it("leaves the way to the ring to the person, wherever they are the one to score", () => {
    for (const step of PLAYED) {
      const s = begin(step.id).match.state;
      // Nobody goes there in the lesson on passing: it is over once a team-mate has the ball.
      if (s.offence !== 0 || step.id === "pass") continue;
      const placed = new Set(step.places.map(([i]) => i));
      const holder = seen(s, s.holder);
      for (let i = 0; i < 10; i++) {
        if (placed.has(i) || i === s.holder) continue;
        const at = seen(s, i);
        // How far to one side of the straight way from the ball to the ring they stand, if they are along it at all.
        const long = Math.hypot(holder.right, holder.out);
        const along = (at.right * holder.right + at.out * holder.out) / long;
        const aside = Math.abs(at.right * holder.out - at.out * holder.right) / long;
        if (along > 0 && along < long) expect(aside, `${step.id}, player ${i}`).toBeGreaterThan(2);
      }
    }
  });
});
