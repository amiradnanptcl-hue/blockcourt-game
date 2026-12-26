// A team-mate who is off the edge of the picture is shown by an arrow at that edge, with their
// number in it. These tests hold where it may sit: at the edge they are beyond, and never on
// top of the scoreboard or the thumb buttons.
import { describe, expect, it } from "vitest";
import { createRng, nextRange } from "../../src/sim/rng";
import { APART, edgeSpot, makeRoom, pointing, type Spot } from "../../src/ui/edges";

const W = 390;
const H = 844;
// An upright phone's lens: how far the picture reaches across and up, a metre from the eye.
const TAN_X = 0.355;
const TAN_Y = 0.767;

const fresh = (): Spot => ({ x: 0, y: 0, toX: 0, toY: 0 });
const spot = fresh();
const off = (right: number, up: number, ahead: number): boolean => edgeSpot(right, up, ahead, TAN_X, TAN_Y, W, H, spot);

describe("the arrow for a player off the edge of the picture", () => {
  it("is not there while they can be seen", () => {
    expect(off(0, -3, 12)).toBe(false);
    expect(off(4, -3, 12)).toBe(false);
  });

  it("sits at the edge they are beyond, level with them, and points at them", () => {
    expect(off(-6.5, -2.5, 13)).toBe(true);
    expect(spot.x).toBeLessThan(40);
    expect(spot.y).toBeCloseTo(H * (0.5 + 0.5 * (2.5 / 13 / TAN_Y)), 0);
    expect(Math.abs(pointing(spot))).toBeCloseTo(Math.PI, 1);

    expect(off(6.5, -1.5, 13)).toBe(true);
    expect(spot.x).toBeGreaterThan(W - 40);
    expect(pointing(spot)).toBeCloseTo(0, 1);
  });

  it("sits at the foot of the picture and points down for someone behind the camera", () => {
    expect(off(1, -6, -3)).toBe(true);
    expect(spot.y).toBeGreaterThan(H * 0.7);
    expect(Math.sin(pointing(spot))).toBeGreaterThan(0.5);
  });

  it("keeps clear of the scoreboard above and of the thumb buttons on the right", () => {
    for (let right = -14; right <= 14; right += 1.4) {
      for (let up = -9; up <= 1; up += 1) {
        for (let ahead = -8; ahead <= 24; ahead += 1.6) {
          if (!off(right, up, ahead)) continue;
          expect(spot.x).toBeGreaterThanOrEqual(20);
          expect(spot.x).toBeLessThanOrEqual(W - 20);
          expect(spot.y).toBeGreaterThan(150);
          expect(spot.y).toBeLessThan(H - 120);
          // Pass and Shoot fill the right-hand side from here down.
          if (spot.x > W * 0.64) expect(spot.y).toBeLessThan(H * 0.61);
          expect(Number.isFinite(pointing(spot))).toBe(true);
        }
      }
    }
  });

  it("is never under a thumb button, however short the phone and however deep the bar at its foot", () => {
    // From match.css: Shoot with the ring round it, and Pass above it, from the right and the foot of the screen.
    for (const [w, h, bar] of [[360, 560, 0], [360, 640, 0], [390, 844, 34], [430, 932, 34], [768, 1024, 20]] as const) {
      const shoot = { left: w - 144, top: h - bar - 228, bottom: h - bar - 92 };
      const lift = Math.max(0.28 * h, 242);
      const pass = { left: w - 104, top: h - bar - lift - 82, bottom: h - bar - lift };
      const tanX = (TAN_Y * w) / h;
      for (let right = -14; right <= 14; right += 1.4) {
        for (let up = -9; up <= 1; up += 1) {
          for (let ahead = -8; ahead <= 24; ahead += 1.6) {
            if (!edgeSpot(right, up, ahead, tanX, TAN_Y, w, h, spot, bar)) continue;
            for (const b of [shoot, pass]) {
              const dx = Math.max(0, b.left - spot.x);
              const dy = Math.max(0, b.top - spot.y, spot.y - b.bottom);
              // The arrow's own round is 20 across from its middle, dark edge and all.
              expect(Math.sqrt(dx * dx + dy * dy), `${w} x ${h} at ${spot.x}, ${spot.y}`).toBeGreaterThanOrEqual(20);
            }
          }
        }
      }
    }
  });
});

describe("arrows for players who are off the same side", () => {
  /** The arrows for players at so many metres to the right, above and ahead of the camera, with room made for them all. */
  const all = (...players: [right: number, up: number, ahead: number][]): Spot[] => {
    const spots = players.map(([right, up, ahead]) => {
      const s = fresh();
      expect(edgeSpot(right, up, ahead, TAN_X, TAN_Y, W, H, s)).toBe(true);
      return s;
    });
    makeRoom(spots, spots.length, W, H);
    return spots;
  };

  it("stay where they are while there is room between them", () => {
    const [a, b] = all([-6.5, -2.4, 13], [-6.5, -1, 13]);
    const alone = fresh();
    edgeSpot(-6.5, -2.4, 13, TAN_X, TAN_Y, W, H, alone);
    expect(a).toEqual(alone);
    edgeSpot(-6.5, -1, 13, TAN_X, TAN_Y, W, H, alone);
    expect(b).toEqual(alone);
  });

  it("make room for each other by the same amount, and still point at their players", () => {
    const [a, b] = all([-6.5, -2.4, 13], [-7.5, -2.6, 13]);
    const wanted = [2.4, 2.6].map((up) => H * (0.5 + 0.5 * (up / 13 / TAN_Y)));
    expect(b!.y - a!.y).toBeCloseTo(APART, 5);
    expect(a!.y + b!.y).toBeCloseTo(wanted[0]! + wanted[1]!, 5);
    expect(b!.x).toBe(a!.x);
    // Pushed up, it points down a little at somebody who is lower than it. To the left, that is.
    expect(Math.cos(pointing(a!))).toBeLessThan(0);
    expect(Math.sin(pointing(a!))).toBeGreaterThan(0);
    expect(Math.sin(pointing(b!))).toBeLessThan(0);
  });

  it("keep the order their players are in, also when they are told of in another", () => {
    const [low, high] = all([6.5, -1, 13], [6.5, -0.9, 13]);
    expect(low!.y - high!.y).toBeCloseTo(APART, 5);
  });

  it("go up out of the way when they would be down among the buttons", () => {
    // All three belong lower than an arrow may be on that side, so all three want the same place.
    const three = all([6.5, -4, 13], [6.5, -5, 13], [6.5, -6, 13]);
    expect(three[1]!.y - three[0]!.y).toBeCloseTo(APART, 5);
    expect(three[2]!.y - three[1]!.y).toBeCloseTo(APART, 5);
    const alone = fresh();
    edgeSpot(6.5, -6, 13, TAN_X, TAN_Y, W, H, alone);
    expect(three[2]!.y).toBe(alone.y);
  });

  it("stand side by side at the foot of the picture for players behind the camera", () => {
    const [a, b] = all([-1.2, -6, -3], [-1, -6, -3]);
    expect(a!.y).toBe(b!.y);
    expect(b!.x - a!.x).toBeCloseTo(APART, 5);
  });

  it("are not drawn down from the top by two others who are in each other's way", () => {
    const [above] = all([0, 12, 13], [-6.5, -2.4, 13], [-6.5, -2.5, 13]);
    const alone = fresh();
    edgeSpot(0, 12, 13, TAN_X, TAN_Y, W, H, alone);
    expect(above).toEqual(alone);
  });

  it("never lie on each other or on a button, wherever the players are and whatever the phone", () => {
    const rng = createRng(20261224);
    let crowded = 0;
    for (const [w, h, bar] of [[360, 640, 0], [390, 844, 34], [430, 932, 34], [768, 1024, 20]] as const) {
      const shoot = { left: w - 144, top: h - bar - 228, bottom: h - bar - 92 };
      const lift = Math.max(0.28 * h, 242);
      const pass = { left: w - 104, top: h - bar - lift - 82, bottom: h - bar - lift };
      const tanX = (TAN_Y * w) / h;
      for (let draw = 0; draw < 4000; draw++) {
        const spots: Spot[] = [];
        // Somebody's four team-mates, near each other as often as not.
        const near = nextRange(rng, 0.3, 12);
        for (let i = 0; i < 4; i++) {
          const s = fresh();
          if (edgeSpot(nextRange(rng, -near, near), nextRange(rng, -6, -1), nextRange(rng, -4, 14), tanX, TAN_Y, w, h, s, bar)) spots.push(s);
        }
        const before = spots.map((s) => ({ ...s }));
        makeRoom(spots, spots.length, w, h, bar);
        spots.forEach((s, i) => {
          for (const o of spots.slice(0, i)) {
            const far = Math.hypot(s.x - o.x, s.y - o.y);
            // Round a corner of the picture two may be a little nearer: what they keep is the way along its edge.
            expect(far, `${w} x ${h}, draw ${draw}`).toBeGreaterThanOrEqual(s.x === o.x || s.y === o.y ? APART - 0.01 : APART * 0.7);
          }
          for (const b of [shoot, pass]) {
            const dx = Math.max(0, b.left - s.x);
            const dy = Math.max(0, b.top - s.y, s.y - b.bottom);
            expect(Math.hypot(dx, dy), `${w} x ${h}, draw ${draw}`).toBeGreaterThanOrEqual(20);
          }
          expect(s.x).toBeGreaterThanOrEqual(20);
          expect(s.y).toBeGreaterThan(h * 0.23);
          expect(s.y).toBeLessThanOrEqual(h * 0.8 + 0.01);
          if (s.x !== before[i]!.x || s.y !== before[i]!.y) crowded++;
        });
      }
    }
    // Otherwise this has looked at nothing.
    expect(crowded).toBeGreaterThan(1000);
  });
});
