// What the crowd feels. It follows the match and says how many of each side's fans are on their
// feet and what they do there, how many are clapping, whether they clap as one, and how loud the
// hall is. Each thing that can happen is taken in its own way: a three is not a dunk, and a foul is
// not a miss. The pictures (arenaCrowd.ts) and the sound both work from this, so what is seen and
// what is heard agree.
import { SIM_HZ } from "../sim/constants";
import { EventType, type SimEvent } from "../sim/events";
import { dunks, Kind } from "../sim/finish";
import { attackSign } from "../sim/match/court";
import { BallMode, MatchPhase, type MatchState } from "../sim/match/state";

export const HOME = 0;
export const AWAY = 1;

/** The match as the crowd sees it this frame. */
export interface Moment {
  live: boolean;
  /** The side with the ball, or -1. */
  attacking: number;
  /** The last seconds of a half. */
  late: boolean;
  over: boolean;
  /** The side whose three is in the air, or -1. */
  hoping: number;
  /** The side with somebody at the free throw line, or -1, and which end of the court that is at: the sign of its z. */
  line: number;
  end: number;
}

/** How those of one side who are on their feet and glad show it. Whoever does none of these claps as they stand. */
export interface How {
  /** Shares with both fists up, clapping over their heads, and holding their heads because they cannot believe it. */
  fists: number;
  over: number;
  awe: number;
  /** How high they jump, in metres. */
  jump: number;
}

/** How one side takes something it likes: how many get up, for how many seconds, and what they do there. */
interface Cheer extends How {
  up: number;
  seconds: number;
}

const ONE: Cheer = { up: 0.22, seconds: 0.9, fists: 0.1, over: 0.05, awe: 0, jump: 0 };
/** An ordinary basket is taken one way and then another, so that no two running look the same. */
const TWOS: readonly Cheer[] = [
  { up: 0.52, seconds: 1.5, fists: 0.22, over: 0.1, awe: 0, jump: 0.02 },
  { up: 0.56, seconds: 1.6, fists: 0.42, over: 0.05, awe: 0, jump: 0.05 },
  { up: 0.48, seconds: 1.7, fists: 0.12, over: 0.4, awe: 0, jump: 0 },
];
const THREE: Cheer = { up: 0.92, seconds: 2.4, fists: 0.78, over: 0.12, awe: 0, jump: 0.17 };
/** Through and hard: they hold their heads first, and then it comes out of them. */
const DUNK: Cheer = { up: 0.94, seconds: 2.6, fists: 0.28, over: 0.08, awe: 0.52, jump: 0.21 };
const BLOCK: Cheer = { up: 0.68, seconds: 1.4, fists: 0.62, over: 0.06, awe: 0.18, jump: 0.09 };
const STEAL: Cheer = { up: 0.42, seconds: 1.3, fists: 0.18, over: 0.56, awe: 0, jump: 0.01 };
/** A defender has been left on the floor. Nobody jumps: they gasp. */
const SHAKE: Cheer = { up: 0.62, seconds: 1.5, fists: 0.06, over: 0, awe: 0.86, jump: 0 };
const WON: Cheer = { up: 0.95, seconds: 0, fists: 0.66, over: 0.24, awe: 0.04, jump: 0.19 };
/** How long the disbelief holds, how fast it turns into fists, in shares a second, and how fast one way of being glad becomes another. */
const AWED = 0.55;
const COMES_OUT = 0.5;
const CHANGE = 9;
/** Each basket in a row brings this many more of them up, as far as so many baskets, and has them jump that much higher. */
const MORE = 0.075;
const MOST_MORE = 5;
const HIGHER = 0.02;
/** How much later somebody a metre further from the basket gets up for a dunk, in seconds. */
const SPREAD = 0.02;
/** A three of their own is in the air: how many come out of their seats, and how fast. */
const HOPE_UP = 0.42;
const HOPE_RISE = 0.85;
/** Shares with their hands on their head when one of their own does not go in: a three, a dunk, and any other. */
const MISSED_THREE = 0.24;
const MISSED_DUNK = 0.3;
const MISSED = 0.07;
/** Shares that throw out a hand when a foul is given against them, and for how long. */
const GRIPE = 0.62;
const GRIPE_FOR = 1.9;
/** Shares that clap what the referee has just done for them. */
const THANKS = 0.55;
/** How fast those behind the basket start to wave at somebody on the line, and stop. */
const TEASE = 2.4;
/** The wave goes round when their side has scored this many without an answer: how soon, how fast in radians a second, and how far. */
const WAVE_AFTER = 7;
const WAVE_WAIT = 1.6;
const WAVE_PACE = 1.35;
const WAVE_END = 4 * Math.PI;
/** Longer ago than anybody is still getting up for. */
const LONG_AGO = 60;

/** The last seconds of a half, when everybody is on their feet. */
const LATE = 10;
/** Shares on their feet and clapping when nothing is going on. */
const IDLE_UP = 0.025;
const IDLE_CLAP = 0.05;
const LATE_UP = 0.78;
/** The chance of each camera in the stands going off at each of its ticks: in play, between play, and at most. */
const SNAP = 0.008;
const SNAP_BETWEEN = 0.03;
const SNAP_MOST = 1;
/** How fast they get up and how fast they sit, in shares a second. */
const RISE = 7;
const SIT = 1.7;
/** Shares of one side with their hands on their head when the other scores a two, a three, or dunks, and when the match is lost. */
const GLOOM_TWO = 0.06;
const GLOOM_THREE = 0.2;
const GLOOM_DUNK = 0.26;
const GLOOM_LOST = 0.42;
/** How fast it comes over them and how fast they get over it, in shares a second. */
const SINK = 1.1;
const RECOVER = 0.22;
/** Seconds the losers stand there before they sit down one by one. */
const LOST_FOR = 9;
/** How many of those on their feet are glad when they are only on edge. */
const ON_EDGE = 0.18;
/** Claps a second when they clap as one. */
const BEAT = 1.9;
/** Seconds the other side has to have been attacking before the clapping starts. */
const CHANT_AFTER = 1.2;
/** The home side is most of the hall, so it is most of the noise. */
const HOME_NOISE = 0.62;
const AWAY_NOISE = 0.14;

/** Whether the ball is in play and a half is in its last seconds. */
export function isLate(s: MatchState): boolean {
  return s.phase === MatchPhase.Live && s.clock > 0 && Math.ceil(s.clock / SIM_HZ) <= LATE;
}

/** Which side is ahead for those who are for `home`, or -1 when it is level. */
export function ahead(s: MatchState, home: number): number {
  const by = (s.score[home] ?? 0) - (s.score[1 - home] ?? 0);
  return by === 0 ? -1 : by > 0 ? HOME : AWAY;
}

const toward = (v: number, to: number, up: number, down: number, dt: number): number => (to > v ? Math.min(to, v + up * dt) : Math.max(to, v - down * dt));
const clamp = (v: number): number => Math.min(1, Math.max(0, v));

export class CrowdMood {
  /** Shares of each side's fans on their feet. */
  readonly up: [number, number] = [IDLE_UP, IDLE_UP];
  /** Shares of those who sit that are clapping. */
  readonly clap: [number, number] = [IDLE_CLAP, IDLE_CLAP];
  /** How many of those on their feet are glad. The others are only on edge. */
  readonly joy: [number, number] = [1, 1];
  /** What those do who are glad. */
  readonly how: [How, How] = [{ ...TWOS[0]! }, { ...TWOS[0]! }];
  /** Shares of each side's fans with their hands on their head. */
  readonly dismay: [number, number] = [0, 0];
  /** Shares of those who sit that throw out a hand at the referee. */
  readonly gripe: [number, number] = [0, 0];
  /** Where the last thing they got up for happened, how many seconds ago, and how much later it reaches somebody a metre further away. */
  readonly from = { x: 0, z: 0, since: LONG_AGO, slow: 0 };
  /** Shares on their feet just before it. */
  readonly was: [number, number] = [IDLE_UP, IDLE_UP];
  /** How far those behind one basket wave their arms at whoever is on the line there, 0 to 1, and which end that is. */
  tease = 0;
  end = 0;
  /** How far the wave has come round the court, in radians, or below nought when there is none. */
  wave = -1;
  /** How far the last seconds have everybody on edge, 0 to 1. */
  nerves = 0;
  /** How far they clap as one, 0 to 1, and where in the beat they are, 0 to 1. */
  together = 0;
  beat = 0;
  /** How loud the hall is, 0 to 1. */
  noise = 0.2;
  /** How many of them are taking a picture. */
  flash = SNAP;
  /** What each side is still cheering for: how much, and for how much longer. */
  private readonly level: [number, number] = [0, 0];
  private readonly left: [number, number] = [0, 0];
  /** And what each side has to get over, for how much longer. */
  private readonly gloom: [number, number] = [0, 0];
  private readonly grieves: [number, number] = [0, 0];
  /** What each side has against the referee, and what it thanks him for, for how much longer. */
  private readonly cross: [number, number] = [0, 0];
  private readonly thanks: [number, number] = [0, 0];
  /** The way each side is being glad, how much higher than that it jumps, and how long the disbelief still holds. */
  private readonly way: [How, How] = [TWOS[0]!, TWOS[0]!];
  private readonly extra: [number, number] = [0, 0];
  private readonly awed: [number, number] = [0, 0];
  /** Baskets and points of each side since the other last scored. */
  private readonly row: [number, number] = [0, 0];
  private readonly points: [number, number] = [0, 0];
  private twos = 0;
  /** Seconds until the wave starts, or below nought when it is not to. */
  private waveIn = -1;
  private pressed = 0;
  private winner = -1;
  private readonly now: Moment = { live: false, attacking: -1, late: false, over: false, hoping: -1, line: -1, end: 0 };

  /** `full` says that there are people all the way round the court: only then does a wave go round. */
  constructor(private readonly full = false) {}

  /** A new match: everyone sits. */
  reset(): void {
    for (let i = 0; i < 2; i++) {
      this.level[i] = this.left[i] = this.gloom[i] = this.grieves[i] = this.cross[i] = this.thanks[i] = 0;
      this.row[i] = this.points[i] = 0;
    }
    this.pressed = 0;
    this.wave = this.waveIn = -1;
    this.winner = -1;
  }

  /** A replay begins, and it has not happened yet. The noise takes its own time to die down. */
  settle(): void {
    for (let i = 0; i < 2; i++) {
      this.level[i] = this.left[i] = this.gloom[i] = this.grieves[i] = this.dismay[i] = 0;
      this.cross[i] = this.gripe[i] = this.thanks[i] = 0;
      this.up[i] = IDLE_UP;
      this.clap[i] = IDLE_CLAP;
    }
    this.tease = 0;
  }

  /** What has just happened in the match. `home` is the team most of the hall is for. */
  saw(e: SimEvent, s: MatchState, home: number): void {
    const side = s.last.team === home ? HOME : AWAY;
    const kind = s.players[e.by]?.kind ?? Kind.Jumper;
    const whose = s.players[e.by]?.team;
    const theirs = whose === undefined ? -1 : whose === home ? HOME : AWAY;
    if (e.type === EventType.Score) {
      // A dunk counts once it is through. One that comes out is a miss, however he hangs from the ring.
      if (dunks(kind)) this.dunked(side, e.strength, e.x, e.z);
      else this.scored(side, e.strength);
    } else if (e.type === EventType.Block) this.blocked(side);
    else if (e.type === EventType.Steal) this.stole(side);
    else if (e.type === EventType.Shake && theirs >= 0) this.shaken(theirs);
    else if (e.type === EventType.Foul && theirs >= 0) this.fouled(theirs);
    else if (e.type === EventType.Miss && theirs >= 0) this.missed(theirs, dunks(kind) ? 0 : s.last.points);
  }

  scored(side: number, points: number): void {
    this.count(side, points);
    if (points >= 3) this.cheer(side, THREE);
    else if (points === 2) this.cheer(side, TWOS[this.twos++ % TWOS.length]!);
    else this.cheer(side, ONE);
    if (points >= 2) this.sink(side, points >= 3 ? GLOOM_THREE : GLOOM_TWO, points >= 3 ? 1.6 : 1);
  }

  /** From the basket at `x`, `z`: those nearest it are up first. */
  dunked(side: number, points = 2, x = 0, z = 0): void {
    this.count(side, points);
    this.cheer(side, DUNK, SPREAD, x, z);
    this.sink(side, GLOOM_DUNK, 1.6);
  }

  blocked(side: number): void {
    this.cheer(side, BLOCK);
    this.sink(side, GLOOM_DUNK * 0.3, 1.2);
  }

  stole(side: number): void {
    this.cheer(side, STEAL);
  }

  /** One of this side has left a defender on the floor. */
  shaken(side: number): void {
    this.cheer(side, SHAKE);
  }

  /** A foul is given against this side. */
  fouled(side: number): void {
    const i = side === HOME ? 0 : 1;
    this.cross[i] = GRIPE_FOR;
    this.thanks[1 - i] = GRIPE_FOR;
  }

  /** One of this side's own has not gone in. `points` is what it would have given, or nought for a dunk. */
  missed(side: number, points: number): void {
    this.sink(side === HOME ? AWAY : HOME, points === 0 ? MISSED_DUNK : points >= 3 ? MISSED_THREE : MISSED, 0.9);
  }

  won(side: number): void {
    this.winner = side;
    this.wave = this.waveIn = -1;
    this.sink(side, GLOOM_LOST, LOST_FOR);
  }

  /** How long one side has been scoring without an answer. */
  private count(side: number, points: number): void {
    const i = side === HOME ? 0 : 1;
    const before = this.points[i]!;
    this.row[i]!++;
    this.points[i] = before + points;
    this.row[1 - i] = this.points[1 - i] = 0;
    if (i === 1) this.waveIn = -1;
    else if (this.full && before < WAVE_AFTER && before + points >= WAVE_AFTER) this.waveIn = WAVE_WAIT;
  }

  /** The side that did not do it takes it hard. */
  private sink(glad: number, much: number, seconds: number): void {
    const i = glad === HOME ? 1 : 0;
    this.gloom[i] = Math.max(this.gloom[i], much);
    this.grieves[i] = Math.max(this.grieves[i], seconds);
  }

  /** Follows a match from one picture to the next. `home` is the team most of them are for. */
  follow(s: MatchState, dt: number, home: number): void {
    const now = this.now;
    const over = s.phase === MatchPhase.Over;
    if (over && !now.over) {
      const side = ahead(s, home);
      if (side >= 0) this.won(side);
    } else if (!over && now.over) this.reset();
    now.over = over;
    now.live = s.phase === MatchPhase.Live;
    now.attacking = s.offence === home ? HOME : AWAY;
    now.late = isLate(s);
    now.hoping = now.live && s.ballMode === BallMode.Shot && s.last.points === 3 ? now.attacking : -1;
    const shooter = s.phase === MatchPhase.FreeThrow ? s.players[s.ftShooter] : undefined;
    now.line = shooter ? (shooter.team === home ? HOME : AWAY) : -1;
    now.end = shooter ? attackSign(shooter.team) : 0;
    this.update(dt, now);
  }

  private cheer(side: number, what: Cheer, slow = 0, x = 0, z = 0): void {
    const i = side === HOME ? 0 : 1;
    const more = Math.min(MOST_MORE, Math.max(0, this.row[i]! - 1));
    const level = clamp(what.up + MORE * more);
    // Something small does not calm down those who are up for something big.
    if (level >= this.level[i]!) {
      this.way[i] = what;
      this.extra[i] = what.jump > 0 ? HIGHER * more : 0;
      this.awed[i] = what.awe > 0 ? AWED : 0;
    }
    this.level[i] = Math.max(this.level[i]!, level);
    this.left[i] = Math.max(this.left[i]!, what.seconds + 0.12 * more);
    this.was[0] = this.up[0];
    this.was[1] = this.up[1];
    const from = this.from;
    from.x = x;
    from.z = z;
    from.since = 0;
    from.slow = slow;
  }

  update(dt: number, now: Moment): void {
    this.pressed = now.live && now.attacking === AWAY ? this.pressed + dt : 0;
    const chant = this.pressed > CHANT_AFTER && !now.late;
    this.together = toward(this.together, chant ? 1 : 0, 1.6, 2.2, dt);
    this.beat = (this.beat + BEAT * dt) % 1;
    this.from.since = Math.min(LONG_AGO, this.from.since + dt);
    for (let i = 0; i < 2; i++) {
      this.left[i]! -= dt;
      if (this.left[i]! <= 0) this.level[i] = 0;
      const cheering = this.level[i]!;
      const celebrates = now.over && this.winner === i;
      const hopes = now.hoping === i && cheering === 0;
      const shoots = now.line === i;
      const up = celebrates ? WON.up : Math.max(IDLE_UP, cheering, now.late && !now.over ? LATE_UP : 0);
      if (hopes && this.up[i]! < HOPE_UP) this.up[i] = Math.min(HOPE_UP, this.up[i]! + HOPE_RISE * dt);
      else if (!hopes || up > this.up[i]!) this.up[i] = toward(this.up[i]!, up, RISE, SIT, dt);
      this.thanks[i] = Math.max(0, this.thanks[i]! - dt);
      const still = shoots && cheering === 0;
      const clap = still ? 0 : Math.max(IDLE_CLAP, cheering > 0 || celebrates ? 0.85 : 0, i === HOME && chant ? 0.6 : 0, now.late ? 0.5 : 0, this.thanks[i]! > 0 ? THANKS : 0);
      this.clap[i] = toward(this.clap[i]!, clap, 3, 0.8, dt);
      this.joy[i] = toward(this.joy[i]!, cheering > 0 || celebrates || (!now.late && !hopes) ? 1 : ON_EDGE, 6, hopes ? 5 : 1.4, dt);
      this.show(i, celebrates ? WON : this.way[i]!, dt);
      this.grieves[i]! -= dt;
      if (this.grieves[i]! <= 0) this.gloom[i] = 0;
      this.dismay[i] = toward(this.dismay[i]!, cheering > 0 ? 0 : this.gloom[i]!, SINK, RECOVER, dt);
      this.cross[i] = Math.max(0, this.cross[i]! - dt);
      this.gripe[i] = toward(this.gripe[i]!, this.cross[i]! > 0 && cheering === 0 ? GRIPE : 0, 3, 0.6, dt);
    }
    this.nerves = toward(this.nerves, now.late && !now.over ? 1 : now.line === HOME ? 0.7 : 0, 1.4, 0.9, dt);
    const teasing = now.line === AWAY;
    if (teasing) this.end = now.end;
    this.tease = toward(this.tease, teasing ? 1 : 0, TEASE, TEASE, dt);
    this.roll(dt, now);
    const most = now.over && this.winner >= 0 ? 0.8 : Math.max(this.level[0], this.level[1]);
    this.flash = toward(this.flash, Math.max(now.live ? SNAP : SNAP_BETWEEN, SNAP_MOST * most * most), 2.4, 0.32, dt);
    const loud = 0.14 + HOME_NOISE * Math.max(this.up[0], 0.42 * this.together, 0.35 * this.clap[0], 0.3 * this.gripe[0], 0.34 * this.tease, this.wave >= 0 ? 0.4 : 0) + AWAY_NOISE * Math.max(this.up[1], 0.35 * this.clap[1]);
    this.noise = clamp(toward(this.noise, now.line === HOME ? 0.6 * loud : loud, 3.2, 0.55, dt));
  }

  /** What those do who are glad, on its way from what they did last. Disbelief holds for a moment, and then it comes out of them. */
  private show(i: number, way: How, dt: number): void {
    const how = this.how[i]!;
    this.awed[i]! -= dt;
    const gone = this.awed[i]! < 0 ? Math.min(way.awe, -this.awed[i]! * COMES_OUT) : 0;
    how.awe = toward(how.awe, way.awe - gone, CHANGE, CHANGE, dt);
    how.fists = Math.min(1 - how.awe, toward(how.fists, way.fists + gone, CHANGE, CHANGE, dt));
    how.over = Math.min(1 - how.awe - how.fists, toward(how.over, way.over, CHANGE, CHANGE, dt));
    how.jump = way.jump + this.extra[i]!;
  }

  /** The wave, on its way round. */
  private roll(dt: number, now: Moment): void {
    if (this.wave >= 0) {
      this.wave += WAVE_PACE * dt;
      if (this.wave > WAVE_END || now.over) this.wave = -1;
    } else if (this.waveIn >= 0) {
      this.waveIn -= dt;
      if (now.late || now.over) this.waveIn = -1;
      else if (this.waveIn < 0) this.wave = 0;
    }
  }
}
