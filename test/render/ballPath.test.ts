import { describe, expect, it } from "vitest";
import { fiveASide } from "../../src/levels/fiveASide";
import { BallPath } from "../../src/render/ballPath";
import { BALL_RADIUS, SIM_HZ } from "../../src/sim/constants";
import { EventType } from "../../src/sim/events";
import { AWAY } from "../../src/sim/match/command";
import { Match } from "../../src/sim/match/match";
import { Act, BallMode, MatchPhase, type MatchState } from "../../src/sim/match/state";

const rules = (fiveASide[1] as (typeof fiveASide)[number]).rules;

interface Seen {
  s: MatchState;
  /** What was heard since the last picture. */
  heard: number[];
  x: number;
  y: number;
  z: number;
  /** How much the drawn ball changed its speed in this picture, in metres a second. */
  kick: number;
  /** How far the drawn ball is from where the match has it. */
  off: number;
  /** Seconds since whoever has it last turned sharply. */
  straight: number;
}

/** Plays a match between computers, drawn `fps` times a second. */
function draw(seed: number, fps: number, seconds: number, look: (now: Seen) => void): void {
  const m = new Match(seed, rules);
  const path = new BallPath();
  const was = [0, 0, 0];
  const v = [0, 0, 0];
  let clock = 0;
  let done = 0;
  let straight = 0;
  let fx = 0;
  let fz = 0;
  for (let f = 0; f < seconds * fps && m.state.phase !== MatchPhase.Over; f++) {
    const heard: number[] = [];
    clock += SIM_HZ / fps;
    while (done + 1 <= clock) {
      m.setCommand(0, AWAY);
      m.step();
      done++;
      for (let i = 0; i < m.events.count; i++) heard.push(m.events.items[i]?.type ?? 0);
      m.events.count = 0;
    }
    const s = m.state;
    const b = s.ball;
    const alpha = clock - done;
    const at = path.update(s, alpha, 1 / fps);
    const now = [at.x, at.y, at.z];
    let kick = 0;
    for (let k = 0; k < 3; k++) {
      const speed = ((now[k] as number) - (was[k] as number)) * fps;
      kick += (speed - (v[k] as number)) ** 2;
      v[k] = speed;
      was[k] = now[k] as number;
    }
    const p = s.players[s.holder];
    straight = p && p.fx * fx + p.fz * fz > Math.cos(3 / fps) ? straight + 1 / fps : 0;
    fx = p?.fx ?? 0;
    fz = p?.fz ?? 0;
    if (f < 3) continue;
    const off = Math.hypot(b.px + (b.x - b.px) * alpha - at.x, b.py + (b.y - b.py) * alpha - at.y, b.pz + (b.z - b.pz) * alpha - at.z);
    look({ s, heard, x: at.x, y: at.y, z: at.z, kick: Math.sqrt(kick), off, straight });
  }
}

const dribbling = (s: MatchState): boolean => {
  const p = s.players[s.holder];
  return s.phase === MatchPhase.Live && s.ballMode === BallMode.Held && s.catchT === 0 && p?.act === Act.Free;
};

describe("where the ball is drawn", () => {
  it("is on the floor at the bottom of every bounce", () => {
    const lowest: number[] = [];
    let low = 9;
    draw(35, 60, 60, ({ s, y }) => {
      if (!dribbling(s)) low = 9;
      else if (s.bounce > 36 && s.bounce < 60 && low < 9) {
        lowest.push(low);
        low = 9;
      } else if (s.bounce < 20 || s.bounce > 60) low = Math.min(low, y);
    });
    expect(lowest.length).toBeGreaterThan(20);
    lowest.sort((a, b) => a - b);
    // Between one picture and the next a ball on its way up or down can be 9 cm off the floor. In most bounces it is seen nearer.
    expect(lowest[0]).toBeGreaterThan(BALL_RADIUS - 0.001);
    expect(lowest[lowest.length >> 1]).toBeLessThan(BALL_RADIUS + 0.06);
  });

  it("is where the match has it in a steady dribble", () => {
    const off: number[] = [];
    let quiet = 0;
    draw(35, 60, 90, ({ s, off: far, straight }) => {
      const p = s.players[s.holder];
      quiet = dribbling(s) && p?.cross === 0 ? quiet + 1 : 0;
      if (quiet > 15 && straight > 0.25) off.push(far);
    });
    expect(off.length).toBeGreaterThan(200);
    off.sort((a, b) => a - b);
    expect(off[off.length >> 1]).toBeLessThan(0.004);
    expect(off[Math.floor(off.length * 0.95)]).toBeLessThan(0.05);
  });

  it("is stopped by a hand and not by a wall, and is in the hand soon after", () => {
    const kicks: number[] = [];
    const later: number[] = [];
    let since = 99;
    for (const seed of [35, 12, 7, 19, 3, 28, 41, 52]) {
      draw(seed, 60, 90, ({ s, heard, kick, off, straight }) => {
        since = heard.includes(EventType.Catch) ? 0 : since + 1;
        if (since < 9 && s.ballMode === BallMode.Held) kicks.push(kick);
        // Unless something else has been started with it by then: a change of hands, a shot, another pass.
        const only = dribbling(s) && s.throwT === 0 && s.players[s.holder]?.cross === 0;
        if (since === 14 && only && straight > 0.2) later.push(off);
      });
    }
    expect(kicks.length).toBeGreaterThan(100);
    kicks.sort((a, b) => a - b);
    // A pass comes in at 11 m/s or so. A wall would take all of that off it in one picture.
    expect(kicks[Math.floor(kicks.length * 0.9)]).toBeLessThan(4.5);
    expect(kicks[Math.floor(kicks.length * 0.98)]).toBeLessThan(8.5);
    expect(later.length).toBeGreaterThan(3);
    expect(Math.max(...later), later.map((v) => v.toFixed(3)).join(" ")).toBeLessThan(0.05);
  });

  it("leaves a hand as if it had been pushed by it", () => {
    const kicks: number[] = [];
    let since = 99;
    draw(35, 60, 90, ({ s, heard, kick }) => {
      since = heard.includes(EventType.Pass) ? 0 : since + 1;
      if (since < 8 && s.ballMode === BallMode.Pass) kicks.push(kick);
    });
    expect(kicks.length).toBeGreaterThan(60);
    // The match has it leave at 11 m/s in one step, and at 22 from there if it was going the other way. Here that takes several pictures.
    expect(Math.max(...kicks)).toBeLessThan(12.5);
    kicks.sort((a, b) => a - b);
    expect(kicks[Math.floor(kicks.length * 0.8)]).toBeLessThan(6);
  });

  it("is exactly where the match has it once it is in the air, and bounces as hard", () => {
    let flown = 0;
    let far = 0;
    let hits = 0;
    let softened = 0;
    draw(35, 60, 90, ({ s, heard, off }) => {
      flown = s.ballMode === BallMode.Held ? 0 : flown + 1;
      if (flown < 16) return;
      far = Math.max(far, off);
      if (!heard.includes(EventType.Floor) && !heard.includes(EventType.Rim)) return;
      hits++;
      if (off > 0.003) softened++;
    });
    expect(hits).toBeGreaterThan(5);
    expect(softened).toBe(0);
    expect(far).toBeLessThan(0.006);
  });

  it("does not fly across the court to a restart", () => {
    const m = new Match(3, rules);
    const path = new BallPath();
    path.update(m.state, 1, 1 / 60);
    const b = m.state.ball;
    b.x = b.px = 6;
    b.z = b.pz = 9;
    const at = path.update(m.state, 1, 1 / 60);
    expect([at.x, at.z]).toEqual([6, 9]);
  });

  it("starts afresh when it is told to, and stays put while no time goes by", () => {
    const m = new Match(3, rules);
    const path = new BallPath();
    path.update(m.state, 1, 1 / 60);
    const b = m.state.ball;
    b.x += 0.3;
    b.px = b.x;
    const eased = path.update(m.state, 1, 1 / 60).x;
    expect(b.x - eased).toBeGreaterThan(0.1);
    expect(path.update(m.state, 1, 0).x).toBeCloseTo(eased, 6);
    path.reset();
    expect(path.update(m.state, 1, 1 / 60).x).toBe(b.x);
  });

  it("is much the same at thirty pictures a second as at a hundred and twenty", () => {
    const at = (seed: number, fps: number): number[] => {
      const out: number[] = [];
      let n = 0;
      draw(seed, fps, 20, ({ x, y, z }) => {
        n++;
        if ((n + 3) % (fps / 30) === 0) out.push(x, y, z);
      });
      return out;
    };
    const miss: number[] = [];
    for (const seed of [12, 35, 7, 19]) {
      const slow = at(seed, 30);
      const fast = at(seed, 120);
      // The first pictures are left out of both, and there are more of them to leave out at 120.
      const from = slow.length - fast.length;
      fast.forEach((v, i) => miss.push(Math.abs(v - (slow[i + from] ?? v))));
    }
    miss.sort((a, b) => a - b);
    expect(miss[miss.length >> 1]).toBeLessThan(0.004);
    expect(miss[Math.floor(miss.length * 0.9)]).toBeLessThan(0.05);
  });
});
