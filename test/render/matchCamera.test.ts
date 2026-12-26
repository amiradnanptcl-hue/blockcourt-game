// The camera stands behind whichever team has the ball and looks at the basket that team
// attacks, so the basket in play is always in front of the eye. These tests hold it to that.
import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { teamLevels } from "../../src/levels/fiveASide";
import { oneOnOne } from "../../src/levels/oneOnOne";
import { CUBE, HEAD_ROOM, outset, standTop } from "../../src/render/arenaPlan";
import { MatchCamera } from "../../src/render/matchCamera";
import { BACKBOARD_BOTTOM, BACKBOARD_FACE_Z, BACKBOARD_HEIGHT, BACKBOARD_WIDTH, RIM_HEIGHT } from "../../src/sim/constants";
import { DUNK_DROP, Kind, timing } from "../../src/sim/finish";
import { attackSign, HOOP_Z } from "../../src/sim/match/court";
import { spotAcross, spotOut } from "../../src/sim/match/formation";
import type { MatchRules } from "../../src/sim/match/rules";
import { Act, BallMode, createMatch, MatchPhase, type MatchState, Play } from "../../src/sim/match/state";

const PHONE = 390 / 844;
const FRAME = 1 / 60;
const FIVE = teamLevels(5)[0]?.rules as MatchRules;
const ONE = oneOnOne[0]?.rules as MatchRules;

const point = new Vector3();
const way = new Vector3();

class Rig {
  readonly lens = new PerspectiveCamera(58, PHONE, 0.1, 200);
  readonly cam: MatchCamera;
  readonly s: MatchState;

  constructor(rules: MatchRules, calm = false) {
    this.cam = new MatchCamera(this.lens, 0, calm);
    this.cam.resize(PHONE);
    this.s = createMatch(1, rules);
    this.s.phase = MatchPhase.Live;
  }

  /** Gives the ball to `team` at this spot, with the person's player beside it. */
  ball(team: number, x: number, z: number): void {
    const s = this.s;
    s.offence = team;
    s.ball.x = s.ball.px = x;
    s.ball.z = s.ball.pz = z;
    s.ball.y = s.ball.py = 1;
    const me = s.players[0];
    if (me) {
      me.x = me.px = x - attackSign(team);
      me.z = me.pz = z + attackSign(team);
    }
  }

  frame(): void {
    this.cam.update(this.s, 1, FRAME);
  }

  settle(seconds = 3): void {
    for (let i = 0; i < seconds * 60; i++) this.frame();
  }

  /** The way the camera looks along the court: -1 towards -z, 1 towards +z. */
  looksZ(): number {
    return this.lens.getWorldDirection(way).z;
  }

  inPicture(x: number, y: number, z: number, edge = 1): boolean {
    point.set(x, y, z).project(this.lens);
    return Math.abs(point.x) < edge && Math.abs(point.y) < edge && point.z > -1 && point.z < 1;
  }
}

for (const [name, rules] of [["five a side", FIVE], ["one against one", ONE]] as const) {
  describe(`the match camera, ${name}`, () => {
    it("stands behind the team with the ball and looks at the basket it attacks", () => {
      const r = new Rig(rules);
      r.ball(0, 0, 4);
      r.settle();
      expect(r.lens.position.z).toBeGreaterThan(4);
      expect(r.looksZ()).toBeLessThan(-0.5);

      r.ball(1, 0, -4);
      r.settle();
      expect(r.lens.position.z).toBeLessThan(-4);
      expect(r.looksZ()).toBeGreaterThan(0.5);
    });

    it("has the basket being attacked in the picture at either end", () => {
      for (const team of [0, 1]) {
        const r = new Rig(rules);
        const sign = attackSign(team);
        r.ball(team, 1.5, sign * 4);
        r.settle();
        expect(r.inPicture(0, RIM_HEIGHT, sign * HOOP_Z), `team ${team}`).toBe(true);
      }
    });

    it("shows the two ends alike: one is the other turned half way round", () => {
      const a = new Rig(rules);
      a.ball(0, 2, -5);
      a.settle();
      const b = new Rig(rules);
      b.ball(1, -2, 5);
      b.settle();
      expect(b.lens.position.x).toBeCloseTo(-a.lens.position.x, 3);
      expect(b.lens.position.y).toBeCloseTo(a.lens.position.y, 3);
      expect(b.lens.position.z).toBeCloseTo(-a.lens.position.z, 3);
    });

    it("keeps the ball in the picture all the way round when the ball changes hands", () => {
      for (const x of [-5, 0.5, 5]) {
        const r = new Rig(rules);
        r.ball(0, x, -6);
        r.settle();
        r.ball(1, x, -6);
        for (let i = 0; i < 150; i++) {
          r.frame();
          expect(r.inPicture(x, 1, -6), `x ${x}, frame ${i}`).toBe(true);
        }
        expect(r.looksZ()).toBeGreaterThan(0.5);
      }
    });

    it("turns smoothly, never in a jump", () => {
      const r = new Rig(rules);
      r.ball(0, 3, -6);
      r.settle();
      r.ball(1, 3, -6);
      let before = r.cam.heading;
      let most = 0;
      let frames = 0;
      for (let i = 0; i < 150; i++) {
        r.frame();
        // A heading is an angle, so a whole turn is no change at all.
        const by = r.cam.heading - before;
        const step = Math.abs(Math.atan2(Math.sin(by), Math.cos(by)));
        before = r.cam.heading;
        most = Math.max(most, step);
        if (step > 1e-4) frames++;
      }
      expect(most).toBeLessThan(0.16);
      // Long enough for the eye to follow, short enough not to hold the game up.
      expect(frames).toBeGreaterThan(30);
      expect(frames).toBeLessThan(75);
    });

    it("goes round the outside, so the court stays in the picture", () => {
      const right = new Rig(rules);
      right.ball(0, 5, -6);
      right.settle();
      right.ball(1, 5, -6);
      let most = -Infinity;
      for (let i = 0; i < 150; i++) {
        right.frame();
        most = Math.max(most, right.lens.position.x);
      }
      expect(most).toBeGreaterThan(8);

      const left = new Rig(rules);
      left.ball(0, -5, -6);
      left.settle();
      left.ball(1, -5, -6);
      let least = Infinity;
      for (let i = 0; i < 150; i++) {
        left.frame();
        least = Math.min(least, left.lens.position.x);
      }
      expect(least).toBeLessThan(-8);
    });

    it("watches a basket go in before it turns for the restart", () => {
      const r = new Rig(rules);
      r.ball(0, 0, -8);
      r.settle();
      // The ball is through the net: play is dead and it is the other team's ball.
      r.s.phase = MatchPhase.Dead;
      r.s.offence = 1;
      r.settle(1);
      expect(r.looksZ()).toBeLessThan(-0.5);
      r.s.phase = MatchPhase.Reset;
      r.settle();
      expect(r.looksZ()).toBeGreaterThan(0.5);
    });

    it("stays at the end that a lesson is about, whoever gets the ball there, until there is a cut", () => {
      const r = new Rig(rules);
      r.ball(1, 0, 6);
      r.settle();
      expect(r.looksZ()).toBeGreaterThan(0);
      r.cam.stays = true;
      r.ball(0, 0, 6);
      for (let i = 0; i < 120; i++) {
        r.frame();
        expect(r.looksZ()).toBeGreaterThan(0.4);
      }
      // The floor is set for the next one, which may be at the other end.
      r.cam.cut();
      r.frame();
      expect(r.looksZ()).toBeLessThan(0);
      // And in a match it goes with the ball again.
      r.cam.stays = false;
      r.ball(1, 0, -4);
      r.settle();
      expect(r.looksZ()).toBeGreaterThan(0);
    });

    it("cuts instead of sweeping for someone who has asked for less motion", () => {
      const r = new Rig(rules, true);
      r.ball(0, 0, -6);
      r.settle();
      r.ball(1, 0, -6);
      r.frame();
      expect(r.looksZ()).toBeGreaterThan(0.5);
    });
  });
}

describe("the match camera in the arena", () => {
  /** How far down the picture a point is: 0 at the top edge, 1 at the bottom. */
  const down = (r: Rig, x: number, y: number, z: number): number => {
    point.set(x, y, z).project(r.lens);
    return 0.5 - point.y / 2;
  };

  it("is as close as it can be with the wings in the picture, and comes in closer at the basket", () => {
    const r = new Rig(FIVE);
    // Bringing the ball up, at the top of a set attack, and at the basket.
    for (const [out, share] of [[14, 0.095], [7.6, 0.082], [1.5, 0.11]] as const) {
      r.ball(0, 0, -(HOOP_Z - out));
      r.settle();
      const tall = down(r, 0, 0, -(HOOP_Z - out)) - down(r, 0, 1.95, -(HOOP_Z - out));
      expect(tall, `${out} m out`).toBeGreaterThan(share);
    }
  });

  it("has both wings in the picture when the ball is at the top of a set attack", () => {
    for (const team of [0, 1]) {
      const r = new Rig(FIVE);
      const sign = attackSign(team);
      r.ball(team, 0, sign * (HOOP_Z - spotOut(5, 0)));
      r.settle();
      // The two wings and the post. The one deep in the corner may be off the edge, and an arrow shows them.
      for (const role of [1, 2, 4]) {
        const z = sign * (HOOP_Z - spotOut(5, role));
        expect(r.inPicture(spotAcross(5, role), 1, z), `team ${team}, role ${role}`).toBe(true);
      }
    }
  });

  it("has both the ball and the basket in the picture from everywhere a shot is taken", () => {
    const r = new Rig(FIVE);
    for (let x = -7; x <= 7; x += 1) {
      for (let out = -0.9; out <= 9; out += 1.1) {
        const z = -(HOOP_Z - out);
        r.ball(0, x, z);
        r.settle(2);
        expect(r.inPicture(x, 1, z, 0.97), `the ball at ${x}, ${out} m out`).toBe(true);
        expect(r.inPicture(0, RIM_HEIGHT, -HOOP_Z, 0.97), `the basket from ${x}, ${out} m out`).toBe(true);
        // The top of the board, and the height a shot climbs to.
        expect(down(r, 0, 5.4, -HOOP_Z), `the shot from ${x}, ${out} m out`).toBeGreaterThan(0.13);
      }
    }
  });

  it("keeps the player with the ball above the thumbs and below the middle", () => {
    const r = new Rig(FIVE);
    for (let z = 9.5; z >= -8.5; z -= 1) {
      r.ball(0, 0, z);
      r.settle(2);
      const at = down(r, 0, 1, z);
      expect(at, `at ${z}`).toBeGreaterThan(0.5);
      expect(at, `at ${z}`).toBeLessThan(0.75);
    }
  });

  it("never goes in among the crowd, not even on the way round", () => {
    const r = new Rig(FIVE);
    const clear = (what: string): void => {
      const at = r.lens.position;
      if (outset(at.x, at.z) > 0) expect(at.y - standTop(at.x, at.z), what).toBeGreaterThan(HEAD_ROOM + 1);
    };
    for (const z of [-13, -9, -4, 0, 4, 9, 13]) {
      for (const x of [-7, -3, 0, 3, 7]) {
        r.ball(0, x, z);
        r.settle(2);
        clear(`team 0 at ${x}, ${z}`);
        r.ball(1, x, z);
        for (let i = 0; i < 120; i++) {
          r.frame();
          clear(`going round at ${x}, ${z}, frame ${i}`);
        }
      }
    }
  });

  it("keeps the hanging scoreboard out of the way of the play", () => {
    const r = new Rig(FIVE);
    for (let z = -11; z <= 11; z += 2) {
      for (const x of [-6, 0, 6]) {
        r.ball(0, x, z);
        r.settle(2);
        for (const cx of [-CUBE.x, 0, CUBE.x]) {
          for (const cz of [-CUBE.z, CUBE.z]) expect(r.inPicture(cx, CUBE.low, cz), `ball at ${x}, ${z}`).toBe(false);
        }
      }
    }
  });
});

describe("the baskets", () => {
  // Where each board stands. Seen from behind, a board and its post would hide the play.
  const BOARD = HOOP_Z - BACKBOARD_FACE_Z;

  it("are drawn from the front and never from behind", () => {
    for (const rules of [FIVE, ONE]) {
      for (const team of [0, 1]) {
        const r = new Rig(rules);
        for (let z = -11; z <= 11; z += 1) {
          for (const x of [-6, 0, 6]) {
            r.ball(team, x, z);
            r.settle(2);
            for (const sign of [-1, 1]) {
              const behindBy = sign * r.lens.position.z - BOARD;
              if (behindBy > 0.5) expect(r.cam.inTheWay(sign), `team ${team} at ${x}, ${z}, basket ${sign}`).toBe(true);
              if (behindBy < -0.5) expect(r.cam.inTheWay(sign), `team ${team} at ${x}, ${z}, basket ${sign}`).toBe(false);
            }
          }
        }
      }
    }
  });

  it("the basket being attacked is always drawn", () => {
    for (const rules of [FIVE, ONE]) {
      for (const team of [0, 1]) {
        const r = new Rig(rules);
        const sign = attackSign(team);
        for (let z = -11; z <= 11; z += 1) {
          r.ball(team, 2, z);
          r.settle(2);
          expect(r.cam.inTheWay(sign), `team ${team} at ${z}`).toBe(false);
        }
      }
    }
  });

  it("the one a team brings the ball out from under is out of the way", () => {
    for (const rules of [FIVE, ONE]) {
      const r = new Rig(rules);
      // Team 0 comes out from under the basket at +z.
      r.ball(0, 0, 9);
      r.settle();
      expect(r.cam.inTheWay(1)).toBe(true);
      expect(r.cam.inTheWay(-1)).toBe(false);
    }
  });

  it("each comes and goes as the camera passes its edge, where there is nothing of it to see", () => {
    const r = new Rig(FIVE);
    r.ball(0, 4, -6);
    r.settle();
    r.ball(1, 4, -6);
    const was = [r.cam.inTheWay(-1), r.cam.inTheWay(1)];
    for (let i = 0; i < 150; i++) {
      r.frame();
      for (const sign of [-1, 1]) {
        const k = sign < 0 ? 0 : 1;
        const now = r.cam.inTheWay(sign);
        // At the change the board is all but edge on: the eye is within six degrees of its plane.
        if (now !== was[k]) {
          const off = Math.atan2(Math.abs(sign * r.lens.position.z - BOARD), Math.abs(r.lens.position.x));
          expect(off * (180 / Math.PI)).toBeLessThan(6);
        }
        was[k] = now;
      }
    }
    expect(r.cam.inTheWay(1)).toBe(false);
    expect(r.cam.inTheWay(-1)).toBe(true);
  });
});

describe("a finish at the basket", () => {
  /** Somebody of `team` goes up for one with the ball over the ring, and it is `t` steps along. */
  function goUp(r: Rig, team: number, kind: Kind, t = 1): void {
    const sign = attackSign(team);
    r.ball(team, 0, sign * (HOOP_Z - 0.5));
    const p = r.s.players[team * r.s.size + 2];
    if (!p) throw new Error("nobody there");
    p.act = Act.Shoot;
    p.kind = kind;
    p.t = t;
    p.x = p.px = 0.2;
    p.z = p.pz = sign * (HOOP_Z - 0.6);
  }
  const away = (r: Rig, team: number): number => r.lens.position.distanceTo(point.set(0, 2, attackSign(team) * HOOP_Z));

  it("brings the camera in close and low, in the time it takes to get to the ring", () => {
    for (const team of [0, 1]) {
      for (const kind of [Kind.Layup, Kind.Dunk, Kind.Slam]) {
        const r = new Rig(FIVE);
        r.ball(team, 0, attackSign(team) * (HOOP_Z - 0.5));
        r.settle();
        const before = away(r, team);
        const high = r.lens.position.y;
        goUp(r, team, kind);
        r.settle(timing(kind).ideal / 120);
        expect(away(r, team), `team ${team}, kind ${kind}`).toBeLessThan(before * 0.72);
        expect(r.lens.position.y, `team ${team}, kind ${kind}`).toBeLessThan(high - 1.5);
      }
    }
  });

  it("has all of it in the picture: the board, the ring, and the feet, clear of the thumbs", () => {
    const r = new Rig(FIVE);
    goUp(r, 0, Kind.Dunk);
    r.settle(2);
    const top = BACKBOARD_BOTTOM + BACKBOARD_HEIGHT;
    for (const x of [-BACKBOARD_WIDTH / 2, BACKBOARD_WIDTH / 2]) {
      point.set(x, top, -(HOOP_Z - BACKBOARD_FACE_Z)).project(r.lens);
      expect(Math.abs(point.x)).toBeLessThan(0.95);
      expect(point.y).toBeLessThan(0.7);
    }
    point.set(0, RIM_HEIGHT, -HOOP_Z).project(r.lens);
    expect(point.y).toBeGreaterThan(0.1);
    point.set(0.2, 0, -(HOOP_Z - 0.6)).project(r.lens);
    expect(point.y).toBeGreaterThan(-0.4);
  });

  it("goes in and comes out smoothly, with no jump", () => {
    const r = new Rig(FIVE);
    r.ball(0, 0, -(HOOP_Z - 0.5));
    r.settle();
    const was = r.lens.position.clone();
    goUp(r, 0, Kind.Dunk);
    for (let i = 0; i < 240; i++) {
      if (i === 100) (r.s.players[2] as { act: number }).act = Act.Free;
      r.frame();
      expect(r.lens.position.distanceTo(was), `frame ${i}`).toBeLessThan(0.22);
      was.copy(r.lens.position);
    }
  });

  it("stays for a moment to see who scored, and then draws back", () => {
    const r = new Rig(FIVE);
    goUp(r, 0, Kind.Dunk);
    r.settle(1);
    const close = away(r, 0);
    // It is in, and the player is down again.
    const s = r.s;
    s.phase = MatchPhase.Dead;
    s.last.kind = Play.Make;
    s.last.by = 2;
    s.last.tick = s.tick = 1000;
    (s.players[2] as { act: number }).act = Act.Free;
    s.tick += DUNK_DROP;
    r.settle(0.4);
    expect(away(r, 0)).toBeLessThan(close + 0.6);
    s.tick += 300;
    r.settle(2.5);
    expect(away(r, 0)).toBeGreaterThan(close + 2);
  });

  it("goes with whoever scored as they run back, and not with the ball lying under the ring", () => {
    for (const team of [0, 1]) {
      const r = new Rig(FIVE);
      goUp(r, team, Kind.Dunk);
      r.settle(1);
      const s = r.s;
      const by = team * s.size + 2;
      const p = s.players[by];
      if (!p) throw new Error("nobody there");
      const sign = attackSign(team);
      s.phase = MatchPhase.Dead;
      s.last.kind = Play.Make;
      s.last.by = by;
      s.last.tick = s.tick = 1000;
      p.act = Act.Free;
      for (let i = 0; i < 90; i++) {
        // Back up the court and out to one side, at a good run.
        p.px = p.x;
        p.pz = p.z;
        p.x += 1.6 / 60;
        p.z -= (sign * 3.4) / 60;
        s.tick += 2;
        if (i === 40) {
          s.phase = MatchPhase.Reset;
          s.offence = 1 - team;
          s.ballMode = BallMode.Dead;
        }
        r.frame();
        expect(r.inPicture(p.x, 1.9, p.z, 0.85), `team ${team}, the head, frame ${i}`).toBe(true);
        expect(r.inPicture(p.x, 0, p.z, 0.85), `team ${team}, the feet, frame ${i}`).toBe(true);
      }
    }
  });

  it("is left alone for a jump shot, and for somebody who has asked for less motion", () => {
    for (const [calm, kind] of [[false, Kind.Jumper], [true, Kind.Dunk]] as const) {
      const r = new Rig(FIVE, calm);
      r.ball(0, 0, -(HOOP_Z - 0.5));
      r.settle();
      const before = away(r, 0);
      goUp(r, 0, kind);
      r.settle(1);
      expect(away(r, 0)).toBeCloseTo(before, 2);
    }
  });
});

describe("a dunk", () => {
  /** How far the eye strays from where it stood over the next so many seconds. */
  function stray(r: Rig, seconds: number): number {
    const was = r.lens.position.clone();
    let most = 0;
    for (let i = 0; i < seconds * 60; i++) {
      r.frame();
      most = Math.max(most, r.lens.position.distanceTo(was));
    }
    return most;
  }

  it("is felt: the camera jumps a little and is still again in half a second", () => {
    const r = new Rig(FIVE);
    r.ball(0, 0, -9);
    r.settle(6);
    expect(stray(r, 0.5)).toBeLessThan(0.002);
    r.cam.thud();
    const most = stray(r, 0.5);
    expect(most).toBeGreaterThan(0.03);
    expect(most).toBeLessThan(0.12);
    expect(stray(r, 0.5)).toBeLessThan(0.004);
  });

  it("moves nothing for somebody who has asked for less motion", () => {
    const r = new Rig(FIVE, true);
    r.ball(0, 0, -9);
    r.settle(6);
    r.cam.thud();
    expect(stray(r, 0.5)).toBeLessThan(0.002);
  });
});
