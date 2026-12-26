// The ring underfoot and the pointer overhead, which tell the person who they are steering.
import { Color, type Mesh, type ShaderMaterial, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { teamLevels } from "../../src/levels/fiveASide";
import { TEAMS } from "../../src/levels/teams";
import { Markers } from "../../src/render/markers";
import { DUNK_DROP, DUNK_GRAB, Kind, timing } from "../../src/sim/finish";
import type { MatchRules } from "../../src/sim/match/rules";
import { pickReceiver } from "../../src/sim/match/read";
import { Act, type Athlete, BallMode, createMatch, handBall, MatchPhase, type MatchState } from "../../src/sim/match/state";

const FIVE = teamLevels(5)[0]?.rules as MatchRules;
const heads = { head: () => new Vector3(0, 2, 0) };

/** The pointer's size, `t` steps into what the player being steered is doing. */
function pointer(act: Act, kind: Kind, t: number): number {
  const s = createMatch(1, FIVE);
  s.phase = MatchPhase.Live;
  const p = s.players[s.control[0] as number];
  if (!p) throw new Error("nobody to steer");
  p.act = act;
  p.kind = kind;
  p.t = t;
  const markers = new Markers(10);
  markers.update(s, 1, 0, heads, 0, 0);
  return markers.pointer.visible ? markers.pointer.scale.y : 0;
}

describe("the marks on whoever the person steers", () => {
  it("are gone once the match is over", () => {
    const s = createMatch(1, FIVE);
    const markers = new Markers(10);
    const shown = () => markers.group.children.filter((c) => c.visible).length;
    s.phase = MatchPhase.Live;
    markers.update(s, 1, 0, heads, 0, 0);
    expect(shown()).toBeGreaterThan(1);
    s.phase = MatchPhase.Over;
    markers.update(s, 1, 0, heads, 0, 0);
    expect(shown()).toBe(0);
  });
});

/** Five a side with the ball in play, in the hands of player `slot`. */
function holding(slot: number): MatchState {
  const s = createMatch(1, FIVE);
  s.phase = MatchPhase.Live;
  s.offence = slot < s.size ? 0 : 1;
  if (s.offence === 0) s.control[0] = slot;
  handBall(s, slot);
  for (const p of s.players) {
    p.px = p.x;
    p.pz = p.z;
  }
  return s;
}

describe("with the ball", () => {
  const s = holding(0);
  const markers = new Markers(10);
  markers.update(s, 1, 0, heads, 0, 0);
  const to = pickReceiver(s, 0, 0, 0);
  const me = s.players[0] as Athlete;
  const mate = s.players[to] as Athlete;

  it("show who a pass would go to, and the way to them along the floor", () => {
    expect(markers.to.slot).toBe(to);
    expect(markers.aim.visible).toBe(true);
    expect([markers.aim.position.x, markers.aim.position.z]).toEqual([mate.x, mate.z]);
    expect(markers.way.visible).toBe(true);
    expect(markers.way.position.x).toBeCloseTo((me.x + mate.x) / 2, 5);
    expect(markers.way.position.z).toBeCloseTo((me.z + mate.z) / 2, 5);
  });

  it("draw that way from ring to ring and no further", () => {
    const apart = Math.hypot(mate.x - me.x, mate.z - me.z);
    expect(markers.way.scale.x).toBeLessThan(apart - 1);
    expect(markers.way.scale.x).toBeGreaterThan(apart - 2);
  });
});

describe("without the ball", () => {
  it("show which of the other side has it, and never as somebody to pass to", () => {
    const s = holding(7);
    const markers = new Markers(10);
    markers.update(s, 1, 0, heads, 0, 0);
    const them = s.players[7] as Athlete;
    expect(markers.aim.visible).toBe(true);
    expect([markers.aim.position.x, markers.aim.position.z]).toEqual([them.x, them.z]);
    expect(markers.to.slot).toBe(-1);
    expect(markers.way.visible).toBe(false);
  });

  it("show nobody while no one has it", () => {
    const s = holding(7);
    s.ballMode = BallMode.Loose;
    s.holder = -1;
    const markers = new Markers(10);
    markers.update(s, 1, 0, heads, 0, 0);
    expect(markers.aim.visible).toBe(false);
  });

  it("leave a match of one against one alone, where there is only one it could be", () => {
    const s = createMatch(1, { ...FIVE, teamSize: 1 });
    s.phase = MatchPhase.Live;
    s.offence = 1;
    handBall(s, 1);
    const markers = new Markers(2);
    markers.update(s, 1, 0, heads, 0, 0);
    expect(markers.ring.visible).toBe(true);
    expect(markers.aim.visible).toBe(false);
  });
});

describe("the two teams' colours", () => {
  const top = (mark: { material: ShaderMaterial }): string => `#${(mark.material.uniforms.uTop!.value as Color).getHexString()}`;
  const [cobras, ninjas, frost] = [TEAMS.cobras.glow[0], TEAMS.ninjas.glow[0], TEAMS.frost.glow[0]];

  it("are under the person's own player and under whoever of the other side has the ball", () => {
    const markers = new Markers(10);
    markers.dress(cobras, ninjas);
    const s = holding(7);
    markers.update(s, 1, 0, heads, 0, 0);
    expect(top(markers.ring)).toBe(cobras.top);
    expect(top(markers.aim)).toBe(ninjas.top);
    // And they change while a match is on the screen.
    markers.dress(ninjas, frost);
    markers.update(s, 1, 0, heads, 0, 0);
    expect(top(markers.ring)).toBe(ninjas.top);
    expect(top(markers.aim)).toBe(frost.top);
  });

  it("cut the jewel over the head from the same light", () => {
    const markers = new Markers(10);
    const stone = markers.pointer.children[1] as Mesh;
    const inks = (): Set<string> => {
      const at = stone.geometry.getAttribute("color");
      const c = new Color();
      return new Set(Array.from({ length: at.count }, (_, i) => `#${c.setRGB(at.getX(i), at.getY(i), at.getZ(i)).getHexString()}`));
    };
    markers.dress(cobras, ninjas);
    expect(inks()).toContain(cobras.top);
    expect(inks()).toContain(cobras.foot);
    markers.dress(frost, ninjas);
    expect(inks()).toContain(frost.foot);
    expect(inks()).not.toContain(cobras.foot);
  });

  it("leave the way to a team-mate green when it is clear, whoever plays", () => {
    const markers = new Markers(10);
    const s = holding(0);
    markers.update(s, 1, 0, heads, 0, 0);
    const clear = top(markers.way);
    markers.dress(ninjas, cobras);
    markers.update(s, 1, 0, heads, 0, 0);
    expect(top(markers.way)).toBe(clear);
  });
});

describe("the pointer over the head", () => {
  it("is there while they run, and while they take a jump shot", () => {
    expect(pointer(Act.Free, Kind.Jumper, 0)).toBe(1);
    expect(pointer(Act.Shoot, Kind.Jumper, 70)).toBe(1);
  });

  it("is out of the way of the ring for a lay-up or a dunk, and comes back as they land", () => {
    for (const kind of [Kind.Dunk, Kind.Slam]) {
      for (const t of [timing(kind).ideal, DUNK_GRAB, DUNK_DROP]) expect(pointer(Act.Shoot, kind, t), `kind ${kind} at ${t}`).toBe(0);
    }
    expect(pointer(Act.Shoot, Kind.Layup, timing(Kind.Layup).ideal)).toBe(0);
    for (const kind of [Kind.Layup, Kind.Dunk]) {
      expect(pointer(Act.Shoot, kind, 2), `kind ${kind}`).toBeGreaterThan(0.9);
      expect(pointer(Act.Shoot, kind, timing(kind).end), `kind ${kind}`).toBeGreaterThan(0.9);
    }
  });
});

describe("where a pass is not what it is about", () => {
  it("shows no way to anybody, though there are team-mates", () => {
    const s = holding(0);
    const markers = new Markers(10);
    markers.update(s, 1, 0, heads, 0, 0);
    expect(markers.aim.visible).toBe(true);
    expect(markers.way.visible).toBe(true);
    markers.passes = false;
    markers.update(s, 1, 0, heads, 0, 0);
    expect(markers.aim.visible).toBe(false);
    expect(markers.way.visible).toBe(false);
    // Whoever has the ball on the other side is still marked.
    markers.update(holding(5), 1, 0, heads, 0, 0);
    expect(markers.aim.visible).toBe(true);
  });
});

describe("a light to run to", () => {
  it("stands on the floor where it is asked for, and is gone when it is not", () => {
    const s = holding(0);
    const markers = new Markers(10);
    markers.update(s, 1, 0, heads, 0, 0);
    expect(markers.light.visible).toBe(false);
    markers.shine(2.5, -4);
    markers.update(s, 1, 0, heads, 0, 0);
    expect(markers.light.visible).toBe(true);
    expect([markers.light.position.x, markers.light.position.z]).toEqual([2.5, -4]);
    // It breathes, so that it is not taken for paint on the floor.
    const one = markers.light.scale.y;
    s.tick += 30;
    markers.update(s, 1, 0, heads, 0, 0);
    expect(markers.light.scale.y).not.toBe(one);
    markers.shine(NaN, 0);
    markers.update(s, 1, 0, heads, 0, 0);
    expect(markers.light.visible).toBe(false);
  });

  it("closes in on each new place and shoots up there, so that the eye goes with it", () => {
    const s = holding(0);
    const markers = new Markers(10);
    const { scale } = markers.light;
    const after = (steps: number): [number, number] => {
      s.tick += steps;
      markers.update(s, 1, 0, heads, 0, 0);
      return [scale.x, scale.y];
    };
    for (const z of [-4, -7]) {
      markers.shine(2.5, z);
      const [wide, low] = after(1);
      expect(wide).toBeGreaterThan(1.6);
      expect(low).toBeLessThan(0.4);
      // Nothing that is asked for again and again starts again and again.
      markers.shine(2.5, z);
      const [round, tall] = after(36);
      expect(round).toBe(1);
      expect(scale.z).toBe(1);
      expect(tall).toBeGreaterThan(0.85);
    }
  });
});
