import { beforeEach, describe, expect, it } from "vitest";
import { backdrop, type Desk, type Ear, MatchSound, type Scene } from "../../src/audio/matchSound";
import { AWAY, CrowdMood, HOME } from "../../src/render/crowdMood";
import { EventType } from "../../src/sim/events";
import { Kind } from "../../src/sim/finish";
import { Match } from "../../src/sim/match/match";
import { BallMode, MatchPhase, type MatchState, Stop } from "../../src/sim/match/state";
import { Trick } from "../../src/sim/match/tricks";
import { FIVE } from "../match/rules";

interface Played {
  name: string;
  level: number;
  pan: number;
  rate: number;
}

/** What comes out of the loudspeakers, written down. */
class Tape implements Desk {
  played: Played[] = [];
  readonly beds: Record<string, number> = {};
  hz = 0;
  tuneLevel = 0;
  play(name: string, level = 1, rate = 1, pan = 0): void {
    this.played.push({ name, level, pan, rate });
  }
  bed(name: string, level: number): void {
    this.beds[name] = level;
  }
  tone(hz: number): void {
    this.hz = hz;
  }
  tune(level: number): void {
    this.tuneLevel = level;
  }
  of(name: string): Played[] {
    return this.played.filter((p) => p.name === name);
  }
}

const HERE: Ear = { x: 0, z: 0, rx: 1, rz: 0 };
const DT = 1 / 60;

let tape: Tape;
let sound: MatchSound;
let s: MatchState;
let mood: CrowdMood;

beforeEach(() => {
  tape = new Tape();
  sound = new MatchSound(tape, "arena", () => 0.5);
  s = new Match(5, FIVE).state;
  s.phase = MatchPhase.Live;
  mood = new CrowdMood();
});

const event = (type: number, strength = 1, x = 0, z = 0, by = -1) => ({ type, x, y: 0, z, strength, by });
const run = (seconds: number, scene: Scene = "play"): void => {
  for (let i = 0; i < seconds * 60; i++) {
    mood.update(DT, { live: scene === "play", attacking: s.offence === 0 ? HOME : AWAY, late: false, over: false, hoping: -1, line: -1, end: 0 });
    sound.update(DT, s, 0, mood, HERE, scene);
  }
};
const scored = (team: number, points: number, kind: Kind = Kind.Jumper): void => {
  s.last.team = team;
  s.last.by = team * s.size;
  s.players[s.last.by]!.kind = kind;
  sound.shown(event(EventType.Score, points, 0, 0, s.last.by), s, 0);
};

describe("where somebody shoots alone", () => {
  it("there is the street round it, and music on its pages but not over the shooting", () => {
    backdrop(tape, "street", "menu");
    const page = { tune: tape.tuneLevel, city: tape.beds["city"] ?? 0 };
    backdrop(tape, "street", "play");
    const play = { tune: tape.tuneLevel, city: tape.beds["city"] ?? 0 };
    expect(page.tune).toBeGreaterThan(0.3);
    expect(play.tune).toBe(0);
    expect(play.city).toBeGreaterThan(page.city);
    expect(page.city).toBeGreaterThan(0.1);
    // Nobody has come to watch.
    expect(Object.keys(tape.beds)).toEqual(["city"]);
  });
});

describe("while the teams are chosen", () => {
  it("the ball is heard in the captain's hand, but quieter than in a match", () => {
    sound.shown(event(EventType.Dribble), s, 0);
    const [loud] = tape.of("floor");
    tape.played.length = 0;
    sound.waiting(event(EventType.Dribble));
    const [quiet] = tape.of("floor");
    expect(quiet?.level).toBeGreaterThan(0.05);
    expect(quiet?.level).toBeLessThan((loud?.level ?? 0) * 0.7);
  });

  it("his shoes are heard as he takes it through his legs", () => {
    sound.waiting(event(EventType.Cross));
    expect(tape.of("squeak")).toHaveLength(1);
  });

  it("the hall is glad of the person's own team, and those who came with the other of theirs", () => {
    sound.hailed(true);
    expect(tape.of("cheer")).toHaveLength(1);
    expect(tape.of("few")).toHaveLength(0);
    tape.played.length = 0;
    sound.hailed(false);
    expect(tape.of("cheer")).toHaveLength(0);
    expect(tape.of("few")).toHaveLength(1);
  });

  it("the change is always heard, and the cheering is not begun again with every one of them", () => {
    for (let i = 0; i < 5; i++) {
      sound.hailed(true);
      run(0.2, "menu");
    }
    expect(tape.of("whoosh")).toHaveLength(5);
    expect(tape.of("cheer")).toHaveLength(1);
  });

  it("there are only a few voices to be glad on the street", () => {
    const outside = new MatchSound(tape, "street", () => 0.5);
    outside.hailed(true);
    expect(tape.of("cheer")).toHaveLength(0);
    expect(tape.of("few")).toHaveLength(1);
    outside.waiting(event(EventType.Dribble));
    expect(tape.of("stone")).toHaveLength(1);
  });
});

describe("a replay", () => {
  it("sounds like the play it is of, slower and further off, and nobody cheers it twice", () => {
    run(0.1);
    for (const [type, name] of [
      [EventType.Grab, "dunk"],
      [EventType.Score, "net"],
      [EventType.Rim, "rim"],
      [EventType.Board, "board"],
      [EventType.Block, "slap"],
      [EventType.Dribble, "floor"],
    ] as const) {
      tape.played = [];
      s.last.team = 0;
      sound.shown(event(type, 5), s, 0);
      const live = tape.of(name)[0];
      tape.played = [];
      sound.replayed(event(type, 5), s);
      expect(tape.played.map((p) => p.name), name).toEqual([name]);
      expect(tape.played[0]?.level, name).toBeLessThan((live?.level ?? 0) * 0.8);
      expect(tape.played[0]?.rate, name).toBeLessThan((live?.rate ?? 0) * 0.8);
    }
  });

  it("leaves the crowd at it, and nobody's shoes", () => {
    run(1, "play");
    const loud = tape.beds["murmur"] ?? 0;
    s.players.forEach((p) => Object.assign(p, { vx: 4, vz: 2 }));
    tape.played = [];
    run(3, "replay");
    expect(tape.played.filter((p) => p.name === "squeak" || p.name === "step" || p.name === "claps")).toEqual([]);
    expect(tape.beds["murmur"] ?? 0).toBeGreaterThan(loud * 0.4);
    expect(tape.tuneLevel).toBe(0);
  });

  it("comes and goes with a rush of air", () => {
    sound.wipe();
    expect(tape.of("whoosh")).toHaveLength(1);
  });
});

describe("where a sound comes from", () => {
  it("is the side of the picture it happened on, and further is quieter", () => {
    run(0.1);
    sound.shown(event(EventType.Floor, 6, 6, -4), s, 0);
    sound.shown(event(EventType.Floor, 6, -6, -4), s, 0);
    sound.shown(event(EventType.Floor, 6, 0, -22), s, 0);
    const [right, left, far] = tape.of("floor");
    expect(right!.pan).toBeGreaterThan(0.2);
    expect(left!.pan).toBeCloseTo(-right!.pan);
    expect(far!.level).toBeLessThan(0.7 * right!.level);
    expect(far!.level).toBeGreaterThan(0.2 * right!.level);
  });
});

describe("the crowd", () => {
  it("goes up for the home side, most of all for a dunk or a three", () => {
    scored(0, 2);
    const two = tape.played.filter((p) => p.name === "cheer" || p.name === "big");
    expect(two.map((p) => p.name)).toEqual(["cheer"]);
    for (const [points, kind] of [[3, Kind.Jumper], [2, Kind.Dunk]] as const) {
      tape = new Tape();
      sound = new MatchSound(tape, "arena", () => 0.5);
      scored(0, points, kind);
      expect(tape.of("big")).toHaveLength(1);
      expect(tape.of("groan")).toHaveLength(0);
    }
  });

  it("groans for the visitors, whose own few cheer", () => {
    scored(1, 2);
    expect(tape.of("groan")).toHaveLength(1);
    expect(tape.of("few")).toHaveLength(1);
    expect(tape.of("cheer")).toHaveLength(0);
  });

  it("says nothing twice when an online match goes over the same step again", () => {
    scored(0, 2);
    scored(0, 2);
    expect(tape.of("cheer")).toHaveLength(1);
  });

  it("groans at a miss by the home side, and is glad of one by the visitors", () => {
    s.last.team = 0;
    sound.shown(event(EventType.Miss), s, 0);
    expect(tape.of("groan")).toHaveLength(1);
    tape = new Tape();
    sound = new MatchSound(tape, "arena", () => 0.5);
    s.last.team = 1;
    sound.shown(event(EventType.Miss), s, 0);
    expect(tape.of("groan")).toHaveLength(0);
  });

  it("does not roar for a dunk that comes out, and minds it more than another miss", () => {
    const shooter = s.players[0]!;
    Object.assign(shooter, { act: 1, kind: Kind.Dunk, t: 114 });
    s.last.team = 0;
    s.last.by = 0;
    sound.shown(event(EventType.Grab), s, 0);
    expect(tape.of("big")).toHaveLength(0);
    sound.shown(event(EventType.Miss, 1, 0, 0, 0), s, 0);
    const dunk = tape.of("groan")[0]!;
    tape = new Tape();
    sound = new MatchSound(tape, "arena", () => 0.5);
    shooter.kind = Kind.Jumper;
    sound.shown(event(EventType.Miss, 1, 0, 0, 0), s, 0);
    expect(dunk.level).toBeGreaterThan(1.3 * tape.of("groan")[0]!.level);
  });

  it("roars for a dunk through a foul as it does for any other", () => {
    s.players[0]!.kind = Kind.Dunk;
    s.last.team = 0;
    // The foul was told over it in the same step.
    s.last.by = s.size + 2;
    sound.shown(event(EventType.Score, 2, 0, 0, 0), s, 0);
    const fouled = tape.of("big").length;
    tape = new Tape();
    sound = new MatchSound(tape, "arena", () => 0.5);
    s.last.by = 0;
    sound.shown(event(EventType.Score, 2, 0, 0, 0), s, 0);
    expect(tape.of("big").length).toBeGreaterThan(0);
    expect(fouled).toBe(tape.of("big").length);
  });

  it("is a murmur when nothing is going on and a roar when they are all on their feet", () => {
    run(2);
    const quiet = { ...tape.beds };
    const dull = tape.hz;
    mood.scored(HOME, 3);
    run(1);
    expect(quiet["roar"]).toBeLessThan(0.15);
    expect(quiet["murmur"]).toBeGreaterThan(0.2);
    expect(tape.beds["roar"]).toBeGreaterThan(0.6);
    expect(tape.hz).toBeGreaterThan(2 * dull);
  });

  it("claps in time while the home side defends, on the beat the hands meet", () => {
    s.offence = 1;
    run(3);
    tape.played.length = 0;
    const times: number[] = [];
    for (let i = 0; i < 180; i++) {
      const before = tape.of("claps").length;
      const beat = mood.beat;
      run(DT);
      if (tape.of("claps").length > before) {
        times.push(i / 60);
        expect(mood.beat).toBeLessThan(beat);
      }
    }
    expect(times.length).toBeGreaterThanOrEqual(5);
    expect(times.length).toBeLessThanOrEqual(6);
  });

  it("is quieter behind the menu and while the match is stopped", () => {
    run(2);
    const live = tape.beds["murmur"]!;
    run(2, "menu");
    expect(tape.beds["murmur"]).toBeLessThan(live);
    run(2, "paused");
    expect(tape.beds["murmur"]).toBeLessThan(live);
  });
});

describe("the match", () => {
  it("is a crash at the ring when a dunk takes hold, and a rattle when it lets go", () => {
    const p = s.players[0]!;
    Object.assign(p, { act: 1, kind: Kind.Dunk, t: 114 });
    sound.shown(event(EventType.Grab), s, 0);
    expect(tape.of("dunk")).toHaveLength(1);
    for (p.t = 116; p.t < 150; p.t += 2) run(DT);
    expect(tape.of("ring")).toHaveLength(1);
  });

  it("has the horn for a shot clock run out and for the end of a half, and the whistle for the rest", () => {
    sound.called(event(EventType.Whistle, Stop.Out), s);
    expect(tape.played.map((p) => p.name)).toEqual(["whistle"]);
    tape.played.length = 0;
    sound.called(event(EventType.Whistle, Stop.ShotClock), s);
    expect(tape.of("horn")).toHaveLength(1);
    tape.played.length = 0;
    sound.called(event(EventType.Buzzer), s);
    expect(tape.of("horn")).toHaveLength(1);
  });

  it("does not sound a ball leaving a hand that still has it", () => {
    s.ballMode = BallMode.Held;
    sound.shown(event(EventType.Release), s, 0);
    expect(tape.of("release")).toHaveLength(0);
    s.ballMode = BallMode.Shot;
    sound.shown(event(EventType.Release), s, 0);
    expect(tape.of("release")).toHaveLength(1);
  });

  it("has music on the menu and at half time, and none over the play", () => {
    run(1, "menu");
    expect(tape.tuneLevel).toBeGreaterThan(0.3);
    run(1);
    expect(tape.tuneLevel).toBe(0);
    s.phase = MatchPhase.Break;
    run(1);
    expect(tape.tuneLevel).toBeGreaterThan(0.1);
  });

  it("is played on stone in the street, with a few dozen who watch and no hall full of people", () => {
    sound = new MatchSound(tape, "street", () => 0.5);
    run(0.5);
    sound.shown(event(EventType.Floor, 6), s, 0);
    scored(0, 3);
    expect(tape.of("stone")).toHaveLength(1);
    expect(tape.of("floor")).toHaveLength(0);
    expect(tape.of("big")).toHaveLength(0);
    expect(tape.of("few")).toHaveLength(1);
    expect(tape.beds["city"]).toBeGreaterThan(0.1);
    expect(tape.beds["murmur"]).toBeGreaterThan(0.05);
    expect(tape.beds["murmur"]).toBeLessThan(0.4 * tape.beds["city"]!);
    // They are glad with a few voices whatever it was, and nobody groans as one.
    const own = tape.of("few")[0]!.level;
    tape.played = [];
    run(4);
    s.last.team = 1;
    scored(1, 3);
    sound.shown(event(EventType.Miss), s, 0);
    expect(tape.of("groan")).toHaveLength(0);
    expect(tape.of("cheer")).toHaveLength(0);
    expect(tape.of("few")[0]!.level).toBeLessThan(own);
  });
});

describe("the beach", () => {
  beforeEach(() => {
    sound = new MatchSound(tape, "beach", () => 0.5);
  });

  it("is played on stone, and nobody's shoes squeak", () => {
    run(0.1);
    sound.shown(event(EventType.Floor, 6), s, 0);
    sound.shown(event(EventType.Cross), s, 0);
    s.players.forEach((p) => Object.assign(p, { vx: 4, vz: 2 }));
    run(2);
    expect(tape.of("stone")).toHaveLength(1);
    expect(tape.of("floor")).toHaveLength(0);
    expect(tape.of("squeak")).toHaveLength(0);
    expect(tape.of("step").length).toBeGreaterThan(0);
  });

  it("has people watching who cheer, groan and murmur, as in the arena", () => {
    run(1);
    expect(tape.beds["murmur"]).toBeGreaterThan(0.1);
    scored(0, 2, Kind.Dunk);
    expect(tape.of("big")).toHaveLength(1);
    scored(1, 2);
    expect(tape.of("groan")).toHaveLength(1);
    expect(tape.of("few")).toHaveLength(1);
  });

  it("always has the sea, however loud they are, and less of it while the match is stopped", () => {
    run(1);
    const sea = tape.beds["surf"]!;
    expect(sea).toBeGreaterThan(0.2);
    mood.scored(HOME, 3);
    run(1);
    expect(tape.beds["surf"]).toBeCloseTo(sea);
    run(1, "paused");
    expect(tape.beds["surf"]).toBeGreaterThan(0.05);
    expect(tape.beds["surf"]).toBeLessThan(sea);
  });

  it("has a gull now and then, never two at a time, and none while the match is stopped", () => {
    let seed = 7;
    sound = new MatchSound(tape, "beach", () => (seed = (seed * 16807) % 2147483647) / 2147483647);
    const times: number[] = [];
    for (let i = 0; i < 180 * 60; i++) {
      const before = tape.of("gull").length;
      run(DT);
      if (tape.of("gull").length > before) times.push(i / 60);
    }
    expect(times.length).toBeGreaterThan(7);
    expect(times.length).toBeLessThan(26);
    for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeGreaterThan(4);
    const heard = tape.of("gull").length;
    run(60, "paused");
    expect(tape.of("gull")).toHaveLength(heard);
  });

  it("is where the arena's and the street's own noises are not", () => {
    run(30);
    expect(tape.beds["city"]).toBeUndefined();
    sound = new MatchSound(tape, "arena", () => 0.5);
    tape.played = [];
    delete tape.beds["surf"];
    run(30);
    expect(tape.beds["surf"]).toBeUndefined();
    expect(tape.of("gull")).toHaveLength(0);
  });
});

describe("the moves that open", () => {
  it("are heard in the shoes, and the hall gasps when somebody has lost their feet over one", () => {
    sound.shown(event(EventType.Trick, Trick.Spin, 1, 2, 0), s, 0);
    expect(tape.of("squeak")).toHaveLength(1);
    tape.played = [];
    s.players[0]!.team = 0;
    sound.shown(event(EventType.Shake, 6, 1, 2, 0), s, 0);
    expect(tape.of("cheer")).toHaveLength(1);
    expect(tape.of("cheer")[0]!.level).toBeGreaterThan(0.5);
    tape.played = [];
    run(8);
    tape.played = [];
    sound.shown(event(EventType.Shake, 0, 1, 2, 6), s, 0);
    expect(tape.of("cheer")).toHaveLength(0);
    expect(tape.of("groan")).toHaveLength(1);
  });

  it("the alley-oop leaves the hands with a whoosh, and so does a dunk that turns", () => {
    for (const trick of [Trick.Lob, Trick.Round]) {
      tape.played = [];
      sound.shown(event(EventType.Trick, trick, 1, 2, 0), s, 0);
      expect(tape.of("whoosh")).toHaveLength(1);
    }
  });

  it("the page for a new one comes in with the crowd behind it", () => {
    sound.opened();
    expect(tape.of("whoosh")).toHaveLength(1);
    expect(tape.of("cheer")).toHaveLength(1);
  });
});
