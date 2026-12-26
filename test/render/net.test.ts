// The net is only for show: the ball never feels it. But it has to look like cord. It hangs
// still, it is pushed out by a ball going through it, it whips, and it settles again.
import { describe, expect, it } from "vitest";
import { BALL_RADIUS, RIM_INNER_RADIUS } from "../../src/sim/constants";
import { NetCord, NET_COLUMNS, NET_ROWS } from "../../src/render/net";

const STEP = 1 / 60;

function widest(net: NetCord, row: number): number {
  let most = 0;
  for (let j = 0; j < NET_COLUMNS; j++) {
    const i = (row * NET_COLUMNS + j) * 3;
    most = Math.max(most, Math.hypot(net.at[i]!, net.at[i + 2]!));
  }
  return most;
}

function lowest(net: NetCord): number {
  let low = 0;
  for (let i = 1; i < net.at.length; i += 3) low = Math.min(low, net.at[i]!);
  return low;
}

/** Drops a ball straight through the ring at this speed and calls back after every frame. */
function drop(net: NetCord, speed: number, x: number, each?: (y: number) => void): void {
  for (let y = 0.3; y > -1.2; y -= speed * STEP) {
    net.update(STEP, x, y, 0);
    each?.(y);
  }
}

const away = (net: NetCord, seconds: number): void => {
  for (let t = 0; t < seconds; t += STEP) net.update(STEP, 0, 9, 0);
};

describe("the net", () => {
  it("hangs from the ring, narrower at the hem, and does not move on its own", () => {
    const net = new NetCord();
    const before = Float32Array.from(net.at);
    away(net, 2);
    for (let i = 0; i < before.length; i++) expect(net.at[i]).toBeCloseTo(before[i]!, 2);
    expect(widest(net, 0)).toBeCloseTo(RIM_INNER_RADIUS, 2);
    expect(widest(net, NET_ROWS - 1)).toBeLessThan(RIM_INNER_RADIUS * 0.75);
    expect(lowest(net)).toBeLessThan(-0.38);
    expect(lowest(net)).toBeGreaterThan(-0.5);
  });

  it("is pushed out where the ball is, and is never inside the ball", () => {
    const net = new NetCord();
    let bulge = 0;
    drop(net, 6, 0.05, (y) => {
      for (let i = 0; i < net.at.length; i += 3) {
        const d = Math.hypot(net.at[i]! - 0.05, net.at[i + 1]! - y, net.at[i + 2]!);
        if (i >= NET_COLUMNS * 3) expect(d).toBeGreaterThan(BALL_RADIUS * 0.8);
      }
      bulge = Math.max(bulge, widest(net, NET_ROWS - 1));
    });
    expect(bulge).toBeGreaterThan(widest(new NetCord(), NET_ROWS - 1) * 1.06);
  });

  it("whips after a clean shot, then settles where it hung before", () => {
    const net = new NetCord();
    const rest = lowest(net);
    // The ball leaves the net at about three metres a second, whatever it came in with.
    let up = 0;
    let wide = 0;
    drop(net, 3, 0, (y) => {
      if (y > -0.7) return;
      up = Math.max(up, lowest(net) - rest);
      wide = Math.max(wide, widest(net, NET_ROWS - 1));
    });
    expect(up, "the whole hem flies up").toBeGreaterThan(0.13);
    expect(up, "but the net does not turn inside out").toBeLessThan(0.3);
    expect(wide, "and opens").toBeGreaterThan(RIM_INNER_RADIUS * 0.75);
    expect(wide).toBeLessThan(RIM_INNER_RADIUS * 1.35);
    away(net, 2);
    expect(lowest(net), "it hangs again").toBeCloseTo(rest, 2);
    away(net, 2);
    expect(net.still, "and costs nothing once it is still").toBe(true);
  });

  it("flies up most on the side the ball leaned on", () => {
    const net = new NetCord();
    let lead = 0;
    drop(net, 3, 0.05, (y) => {
      if (y > -0.7) return;
      const hem = (NET_ROWS - 1) * NET_COLUMNS * 3;
      let near = 0;
      let far = 0;
      for (let i = hem; i < net.at.length; i += 3) {
        if (net.at[i]! > 0.03) near = Math.max(near, net.at[i + 1]! + 0.43);
        if (net.at[i]! < -0.03) far = Math.max(far, net.at[i + 1]! + 0.43);
      }
      lead = Math.max(lead, near - far);
    });
    expect(lead).toBeGreaterThan(0.02);
  });

  it("shakes when the ring is struck", () => {
    const net = new NetCord();
    net.shake(1, 0.2, 0);
    let moved = 0;
    const hem = (NET_ROWS - 1) * NET_COLUMNS * 3;
    const was = net.at[hem]!;
    for (let t = 0; t < 0.4; t += STEP) {
      net.update(STEP, 0, 9, 0);
      moved = Math.max(moved, Math.abs(net.at[hem]! - was));
    }
    expect(moved).toBeGreaterThan(0.01);
  });

  it("stands anything: a stalled frame, a ball that jumps, a hundred shots", () => {
    const net = new NetCord();
    for (let n = 0; n < 100; n++) {
      drop(net, 4 + (n % 5) * 2, ((n % 7) - 3) * 0.03);
      net.update(1.5, 0.1, -0.2, 0.05);
    }
    for (const v of net.at) expect(Math.abs(v)).toBeLessThan(1);
    away(net, 4);
    expect(lowest(net)).toBeGreaterThan(-0.5);
  });
});
