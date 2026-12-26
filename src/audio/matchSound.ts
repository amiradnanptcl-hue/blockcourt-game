// What a match sounds like: the ball, the ring, the floor and the officials, each from where it
// happened, and the people watching, who go by the same mood the pictures of them do (crowdMood.ts).
// It decides what is played and how loud. Making the noise is sound.ts.
import type { CrowdMood } from "../render/crowdMood";
import { EventType, type SimEvent } from "../sim/events";
import { DUNK_DROP, dunks, Kind } from "../sim/finish";
import { Act, BallMode, MatchPhase, type MatchState, Stop } from "../sim/match/state";
import { Trick } from "../sim/match/tricks";
import type { BedName, SoundName } from "./sound";
import type { Space } from "./space";
import { Shoes, type Tread } from "./shoes";

/** What the noise is made on. */
export interface Desk {
  play(name: SoundName, level?: number, rate?: number, pan?: number): void;
  /** How loud something that never stops is, from 0 to 1. */
  bed(name: BedName, level: number): void;
  /** The highest pitch the crowd is heard at: a far-off murmur is dull, a roar is not. */
  tone(hz: number): void;
  /** The music, from 0 to 1. `hall` plays it over the arena's own loudspeakers. */
  tune(level: number, hall: boolean): void;
}

/** Where the picture is seen from, on the floor, and which way is right in it. */
export interface Ear {
  x: number;
  z: number;
  rx: number;
  rz: number;
}

/** On the court, behind the menu, stopped, or done and showing the result. */
export type Scene = "play" | "menu" | "paused" | "after" | "replay";

/** What a place sounds like, whoever is playing in it. */
interface Air {
  /** The ball on its floor. */
  floor: SoundName;
  /** A shoe turning on it. Shoes squeak on boards, not on asphalt or painted stone. */
  turn: SoundName;
  /** What never stops there, and how loud it is. */
  around: { bed: BedName; level: number } | null;
  /** How loud the people watching are as one: a full hall, a few stands, or a few dozen by a fence. */
  people: number;
  /** Somebody in the stands has brought a drum. */
  drum: boolean;
  gulls: boolean;
}

const AIR: Record<Space, Air> = {
  arena: { floor: "floor", turn: "squeak", around: null, people: 1, drum: true, gulls: false },
  street: { floor: "stone", turn: "step", around: { bed: "city", level: 0.85 }, people: 0.35, drum: false, gulls: false },
  beach: { floor: "stone", turn: "step", around: { bed: "surf", level: 0.8 }, people: 0.8, drum: false, gulls: true },
};

/** With fewer people than this nobody cheers or groans as one: there are only a few voices. */
const A_CROWD = 0.5;
/** Seconds from one gull to the next: at least this many, and up to this many more. */
const GULL = 8;
const GULL_MORE = 15;
/** How far to either side one can be. */
const GULL_ASIDE = 0.8;

/** Sounds this near, in metres, are at their full loudness. */
const NEAR = 10;
/** How far to one side a sound can seem to be, from 0 to 1. */
const ASIDE = 0.6;
/** The mood's noise with everybody sitting, and with everybody up. */
const HUSH = 0.17;
const UPROAR = 0.82;
/** The crowd holds its breath and then some while a shot by its own side is in the air. */
const EXPECTING = 0.12;
/** The crowd does not say the same thing again within this many seconds. */
const AGAIN = 1.6;
/** How loud the crowd is when the match is not being played. */
const BEHIND: Record<Scene, number> = { play: 1, after: 1, menu: 0.45, paused: 0.4, replay: 0.75 };
const TUNE: Record<Scene, number> = { play: 0, after: 0.3, menu: 0.5, paused: 0, replay: 0 };
/** How loud a replay is against the play itself, and how fast. */
const AGAIN_LEVEL = 0.55;
const AGAIN_RATE = 0.62;
/** At half time it comes from the arena's loudspeakers. */
const BREAK_TUNE = 0.34;
/** Below this they are not clapping together yet. */
const TOGETHER = 0.3;

const clamp = (v: number): number => Math.min(1, Math.max(0, v));

/** A place where nobody has come to watch: what never stops there, and the music on its pages. */
export function backdrop(desk: Desk, space: Space, scene: Scene): void {
  const { around } = AIR[space];
  desk.tune(TUNE[scene], scene === "after");
  if (around) desk.bed(around.bed, around.level * BEHIND[scene]);
}

export class MatchSound implements Tread {
  private readonly shoes: Shoes;
  private readonly said = new Map<SoundName, number>();
  private readonly dropped: number[] = [];
  private ear: Ear = { x: 0, z: 0, rx: 1, rz: 0 };
  private players: MatchState["players"] = [];
  private time = 0;
  private lastBeat = 0;
  private beats = 0;
  private wasOver = false;
  private readonly air: Air;
  private gull: number;

  constructor(
    private readonly desk: Desk,
    space: Space,
    /** For the ear only: the simulation never sees it. */
    private readonly random: () => number = Math.random,
  ) {
    this.shoes = new Shoes(random);
    this.air = AIR[space];
    this.gull = 0.4 * GULL + GULL_MORE * random();
  }

  /** A little spread in pitch, so that nothing sounds stamped out. */
  private vary(by = 0.04): number {
    return 1 - by + 2 * by * this.random();
  }

  /** Plays something from where it happened. */
  private at(name: SoundName, x: number, z: number, level: number, rate = this.vary()): void {
    const dx = x - this.ear.x;
    const dz = z - this.ear.z;
    const far = Math.hypot(dx, dz);
    const side = far > 0.01 ? (dx * this.ear.rx + dz * this.ear.rz) / far : 0;
    this.desk.play(name, level * Math.min(1, NEAR / Math.max(far, 1)), rate, ASIDE * side);
  }

  /** Something the crowd does as one. Not said again at once, however many times it is reported. */
  private crowd(name: SoundName, level: number, rate = this.vary(0.03)): void {
    if (this.time - (this.said.get(name) ?? -AGAIN) < AGAIN) return;
    this.said.set(name, this.time);
    this.desk.play(name, name === "few" ? level : level * this.air.people, rate, 0);
  }

  /** What they do when they are glad: all of them as one, or the few there are. */
  private glad(level: number): void {
    this.crowd(this.air.people < A_CROWD ? "few" : "cheer", level);
  }

  private sorry(level: number): void {
    if (this.air.people >= A_CROWD) this.crowd("groan", level);
  }

  squeak(who: number, level: number): void {
    const p = this.players[who];
    if (p && this.air.turn === "squeak") this.at("squeak", p.x, p.z, 0.42 * level, this.vary(0.09));
  }

  step(who: number, level: number): void {
    const p = this.players[who];
    if (p) this.at("step", p.x, p.z, 0.2 * level, this.vary(0.08));
  }

  land(who: number, level: number): void {
    const p = this.players[who];
    if (p) this.at("land", p.x, p.z, 0.55 * level, this.vary(0.08));
  }

  /** What is heard the moment it is seen. `me` is the person's team, which is the home side. */
  shown(e: SimEvent, s: MatchState, me: number): void {
    const home = s.last.team === me;
    const { floor, turn } = this.air;
    switch (e.type) {
      case EventType.Floor:
        this.at(floor, e.x, e.z, Math.min(1, e.strength / 8.5));
        break;
      case EventType.Dribble:
        this.at(floor, e.x, e.z, 0.42, this.vary() * 1.03);
        break;
      case EventType.Rim:
        this.at("rim", e.x, e.z, Math.min(1, 0.12 + e.strength / 6.5));
        break;
      case EventType.Board:
        this.at("board", e.x, e.z, Math.min(1, 0.12 + e.strength / 7));
        break;
      case EventType.Takeoff:
      case EventType.Leap:
        if (this.random() < 0.6) this.at(turn, e.x, e.z, 0.24, this.vary(0.09));
        break;
      case EventType.Cross:
        this.at(turn, e.x, e.z, 0.32, this.vary(0.09));
        break;
      case EventType.Release:
        // A dunk is let go while the ball is still in the hand, so nothing has left it yet to be heard.
        if (s.ballMode !== BallMode.Held) this.at("release", s.ball.x, s.ball.z, 0.6);
        break;
      case EventType.Grab:
        this.at("dunk", e.x, e.z, 1);
        break;
      case EventType.Score:
        this.at("net", e.x, e.z, s.ball.touchedRim ? 0.6 : 0.95);
        this.scored(e.strength, home, s.players[e.by]?.kind ?? Kind.Jumper);
        break;
      case EventType.Miss:
        // They wanted that one, and a dunk most of all.
        if (home) this.sorry(dunks(s.players[e.by]?.kind ?? Kind.Jumper) ? 0.65 : 0.4);
        break;
      case EventType.Pass:
        this.at("release", e.x, e.z, 0.35, this.vary() * 1.18);
        break;
      case EventType.Catch:
        this.at("catch", e.x, e.z, 0.6);
        break;
      case EventType.Pickup:
        this.at("catch", e.x, e.z, 0.5);
        break;
      case EventType.Steal:
        this.at("slap", e.x, e.z, 0.8);
        if (home) this.glad(0.45);
        else this.sorry(0.35);
        break;
      case EventType.Block:
        this.at("slap", e.x, e.z, 1, this.vary() * 0.94);
        if (home) this.glad(0.8);
        break;
      case EventType.Trick:
        // In the air there is nothing for a shoe to turn on.
        if (e.strength === Trick.Lob || e.strength === Trick.Round) this.at("whoosh", e.x, e.z, 0.42, this.vary(0.06));
        else this.at(turn, e.x, e.z, 0.46, this.vary(0.09));
        break;
      case EventType.Shake:
        if (s.players[e.by]?.team === me) this.glad(0.75);
        else this.sorry(0.45);
        break;
    }
  }

  /** A ball that is only bounced while the teams are chosen: there, and no louder than what is on the page. */
  waiting(e: SimEvent): void {
    if (e.type === EventType.Dribble) this.at(this.air.floor, e.x, e.z, 0.2, this.vary() * 1.03);
    else if (e.type === EventType.Cross) this.at(this.air.turn, e.x, e.z, 0.2, this.vary(0.09));
  }

  /** A move has opened, and the page that says so is coming in. */
  opened(): void {
    this.desk.play("whoosh", 0.55, 1.12, 0);
    this.glad(0.7);
  }

  /** A team has been chosen, for the person or for the other side. */
  hailed(mine: boolean): void {
    this.desk.play("whoosh", 0.36, this.vary(0.05), mine ? -ASIDE : ASIDE);
    if (mine) this.glad(0.5);
    else this.crowd("few", 0.5);
  }

  /** What is heard in a replay: the ball and the ring, slowly. The crowd has had its turn. */
  replayed(e: SimEvent, s: MatchState): void {
    const again = (name: SoundName, level: number): void => this.at(name, e.x, e.z, level * AGAIN_LEVEL, AGAIN_RATE);
    if (e.type === EventType.Grab) again("dunk", 1);
    else if (e.type === EventType.Score) again("net", s.ball.touchedRim ? 0.6 : 0.95);
    else if (e.type === EventType.Rim) again("rim", Math.min(1, 0.12 + e.strength / 6.5));
    else if (e.type === EventType.Board) again("board", Math.min(1, 0.12 + e.strength / 7));
    else if (e.type === EventType.Block) again("slap", 1);
    else if (e.type === EventType.Dribble) again(this.air.floor, 0.42);
  }

  /** The picture is on its way to a replay, or back from one. */
  wipe(): void {
    this.desk.play("whoosh", 0.6, 1, 0);
  }

  private scored(points: number, home: boolean, kind: number): void {
    const much = points >= 3 || dunks(kind);
    if (this.air.people < A_CROWD) {
      this.crowd("few", home ? (much ? 0.95 : 0.65) : much ? 0.4 : 0.25);
      return;
    }
    if (!home) {
      if (points > 1) this.crowd("groan", 0.4);
      this.crowd("few", points >= 3 ? 0.75 : 0.5);
    } else if (much) this.crowd("big", 0.95);
    else this.crowd("cheer", points === 2 ? 0.75 : 0.45);
  }

  /** What the officials do. Online it waits until it is final. */
  called(e: SimEvent, s: MatchState): void {
    if (e.type === EventType.Whistle) {
      if (e.strength === Stop.ShotClock) this.desk.play("horn", 0.42, 1.06);
      this.desk.play("whistle", 0.5, this.vary(0.015));
    } else if (e.type === EventType.Foul) this.desk.play("whistle", 0.6, this.vary(0.015));
    else if (e.type === EventType.Buzzer || (e.type === EventType.Over && s.half === 3)) this.desk.play("horn", 0.55);
  }

  /** A new match. */
  reset(): void {
    this.said.clear();
    this.dropped.length = 0;
    this.wasOver = false;
  }

  /** Every drawn frame. `mood` is the crowd's, or null where nobody has come to watch. */
  update(dt: number, s: MatchState, me: number, mood: CrowdMood | null, ear: Ear, scene: Scene): void {
    this.time += dt;
    this.ear = ear;
    this.players = s.players;
    const behind = BEHIND[scene];

    if (scene === "play") {
      this.shoes.update(dt, s.players, s.ballMode === BallMode.Held ? s.holder : (s.control[me] ?? -1), this);
      // Letting go of the ring. It is not reported, as nothing in the match turns on it.
      for (let i = 0; i < s.players.length; i++) {
        const p = s.players[i];
        if (!p) continue;
        const hung = p.act === Act.Shoot && dunks(p.kind) ? p.t : -1;
        if (hung >= DUNK_DROP && (this.dropped[i] ?? -1) >= 0 && (this.dropped[i] ?? -1) < DUNK_DROP) this.at("ring", 0, p.z, 0.6);
        this.dropped[i] = hung;
      }
    }

    const breaking = s.phase === MatchPhase.Break;
    const level = scene === "play" && breaking ? BREAK_TUNE : TUNE[scene];
    this.desk.tune(level, scene === "play" || scene === "after" || scene === "replay");

    const { around, people, drum, gulls } = this.air;
    if (around) this.desk.bed(around.bed, around.level * behind);
    if (gulls && scene !== "paused" && scene !== "replay" && (this.gull -= dt) <= 0) {
      this.gull = GULL + GULL_MORE * this.random();
      this.desk.play("gull", behind * (0.16 + 0.16 * this.random()), this.vary(0.05), GULL_ASIDE * (2 * this.random() - 1));
    }
    if (!mood) return;
    const waiting = scene === "play" && s.ballMode === BallMode.Shot && s.offence === me ? EXPECTING : 0;
    const loud = clamp((mood.noise - HUSH) / (UPROAR - HUSH) + waiting);
    this.desk.bed("murmur", people * behind * 0.6 * (1 - 0.55 * loud));
    this.desk.bed("roar", people * behind * loud * (0.35 + 0.65 * loud));
    this.desk.tone(1500 + 10500 * loud);

    const over = s.phase === MatchPhase.Over;
    if (over && !this.wasOver && scene !== "menu" && s.winner === me) this.crowd(people < A_CROWD ? "few" : "big", 1, 0.98);
    this.wasOver = over;

    // The hands meet as the beat comes round.
    if (mood.beat < this.lastBeat && mood.together > TOGETHER && scene === "play") {
      this.desk.play("claps", people * 0.55 * mood.together, this.vary(0.03), 0);
      if (drum && this.beats++ % 2 === 0) this.desk.play("drum", 0.34 * mood.together, 1, 0);
    }
    this.lastBeat = mood.beat;
  }
}
