// The Demo: a guided tour of the game for somebody who has never played it. Every move is shown first, from
// start to end and at the pace of a match, by two thumbs on the screen. Everybody goes back to their places,
// and then it is the person's go at the very same thing. There is always one thing to do and a word for it,
// and on their own go time all but stands still until it has been done. This holds no picture and no page:
// match.ts runs it, and src/ui/tourHud.ts draws the hands and what is said.
import { TEAM_MATE, teamRules } from "../levels/fiveASide";
import { GUIDE } from "../levels/oneOnOne";
import { SIM_HZ } from "../sim/constants";
import { EventType } from "../sim/events";
import { Kind } from "../sim/finish";
import { commandHeld, commandLag, commandMove, commandMx, commandMz, commandPass, commandSwipe, NEUTRAL, packCommand, PASS, withStick } from "../sim/match/command";
import { attackSign, HOOP_Z } from "../sim/match/court";
import { guided } from "../sim/match/guide";
import { Match } from "../sim/match/match";
import type { MatchRules, Skill } from "../sim/match/rules";
import { Act, BallMode, MatchPhase, type MatchState, Stop } from "../sim/match/state";
import { FT_WAIT } from "../sim/match/tuning";
import { Reel } from "./reel";
import { command, type Cue, Does, FLICKS, Hand, type Lean, NOWHERE, Point, rightOf, Tap, Way, type Words } from "./script";
import { setScene } from "./stage";
import { AT_LIGHT, Part, type Step, STEPS, type Tally, TIPS } from "./steps";

/** Whose turn it is: it is being shown or told, it is the person's own go, or they have done it. */
export const Turn = { Watch: 0, Yours: 1, Done: 2 } as const;
export type Turn = (typeof Turn)[keyof typeof Turn];

/** The big word in the middle of the picture, for a moment: watch this, or now you. */
export const Shout = { None: 0, Watch: 1, Yours: 2 } as const;
export type Shout = (typeof Shout)[keyof typeof Shout];

/** Everybody a lesson has nothing to say about: they shift their feet where the scene has put them, and leave the ball alone. */
const STILL: Skill = { ...TEAM_MATE, pace: 0.12, stealRate: 0, blockRate: 0, pass: 0, positionError: 0 };
/** Where everybody plays: the person's own side keeps up with them, and the other side is a step behind. */
const OURS: Skill = { ...TEAM_MATE, stealRate: 0, blockRate: 0 };
const THEIRS: Skill = { ...OURS, pace: 0.66 };
/** A real five a side, with a pair of thumbs on either side. */
const RULES: MatchRules = { ...teamRules(TEAM_MATE), skills: [null, null], mates: [STILL, STILL], guide: 0 };
/** What helps a person's feet in defence, exactly as it does in a match. */
const HELP: MatchRules = { ...RULES, mates: [TEAM_MATE, TEAM_MATE], guide: GUIDE };

/** The most steps it takes to walk to a mark. */
const SETUP = 2000;
/** Steps to enjoy it once it is done, and when the next thing follows on the same spot. */
const DONE_FOR = 156;
const FOLLOW_FOR = 48;
/** Steps to see how it went once it has not come off, or once it has been shown. */
const MISSED_FOR = 100;
const SHOWN_FOR = 66;
/** The fewest steps that a showing takes from start to end. Some of what there is to see is over with one tap. */
const SHOWN_LEAST = 220;
/** After this many misses in a row it is shown again. */
const PATIENT = 2;
/** With this little left of a clock that is being talked about, it starts again. */
const REFILL = 3 * SIM_HZ;
/** Steps before a touch counts as having read what is told: one may be left over from whatever was there before. */
const SETTLE_TOLD = 30;
/** Steps with the ball dead before it is clear that nothing more will come of a scene. */
const DEAD_FOR = 80;

/** How fast time slows down and picks up again, in shares of the way a second. */
const SLOWS = 12;
const QUICKENS = 24;
/** Seconds a thumb that has yet to begin, has stopped or goes the wrong way is left alone before a hand comes to help. */
const PATIENCE = 0.8;
/** The wrong way is more than sixty degrees off the right one. This is the cosine of that. */
const ASTRAY = 0.5;
/** While it is shown: seconds there are to see who stands where, seconds from one thing to do to the thumb that does it, or to one that has to go over to another control first, and how long it is down for a tap. */
const LEADS = 0.8;
const ANSWERS = 0.15;
const GOES_OVER = 0.3;
const TAPS = 0.12;
/** The moment that a move depends on goes by this fast in a showing, and everything that a person has more time for than this at their own pace. */
const SHOWS = 0.3;
const MATTERS = 0.5;
/** Where nobody is learning anything yet, nothing waits: the thumbs that nobody sees are so much quicker. */
const UNSEEN = 0.25;

/** Seconds it takes everybody to go back: more for a long scene, and nothing for one that has hardly begun. */
const BACK_LEAST = 0.35;
const BACK_MOST = 0.6;
const BACK_SHARE = 0.12;
const HARDLY = 12;
/** Seconds that the big word stays there: over the beginning of a showing, and for somebody who does not begin at once or cannot wait. */
const SHOUTS_WATCH = 1.1;
const SHOUTS = 0.7;
const NEVER = -9;
/** Seconds that a thumb takes to be seen to come up again after the last thing it does. */
const LINGERS = 0.35;

export class Tour {
  /** How well everybody plays whom nobody steers: read by the match at every step, and changed with the scene. */
  private readonly others: [Skill, Skill] = [STILL, STILL];
  readonly match = new Match(1, { ...RULES, mates: this.others });
  /** Which step it is at. Past the last one the tour is over. */
  at = 0;
  turn: Turn = Turn.Watch;
  /** Goes up each time there is something new on the floor. */
  scene = 0;
  /** How often the person has missed at this step, and why the last time. */
  misses = 0;
  tip: Words = "";
  /** The one thing there is to do, or nothing while there is only something to see. */
  cue: Cue | null = null;
  /** Which of the few things a move is made of that belongs to. Past the last of them it has come off. */
  row = 0;
  /** Which way to lean the stick for it. */
  readonly lean: Lean = { right: 0, up: 0 };
  /** Seconds, on a watch, since that came up. */
  up = 0;
  /** Somebody is doing it. */
  busy = false;
  /** Seconds that nobody has been doing it for. Below nothing, it has only just come up, or somebody only just was. */
  idle = 0;
  /** The person has a thumb on the stick. */
  leans = false;
  /** How fast time goes by, as a share of a match's own pace. */
  pace = 1;
  /** The thumbs that show it: whether the right one is down, whether the left one leans the stick, how often one has tapped or flicked, and what that was the last time. */
  readonly thumbs: { down: boolean; leans: boolean; taps: number; did: Tap } = { down: false, leans: false, taps: 0, did: Tap.None };
  /** What goes through the lessons that are only told. */
  readonly hand = new Hand();
  /** By step: whether the person has done it, or has been told all there is to it. */
  readonly done: boolean[] = STEPS.map(() => false);
  /** One part of it is behind them, and there is more: a good moment to ask what they would like. */
  rests = false;
  /** They have come for one lesson and not for all of it. */
  alone = false;
  private readonly rival = new Hand();
  private readonly tally: Tally = { steps: 0, mine: new Int32Array(32), theirs: new Int32Array(32), tricks: new Int32Array(8), points: 0, kind: Kind.Jumper, lights: 0, misses: 0 };
  /** A match with the ball in play, and one at the free throw line. */
  private readonly live: MatchState;
  private readonly line: MatchState;
  /** Steps left before it goes on by itself, or 0. */
  private wait = 0;
  /** Steps the ball has been dead for. */
  private dead = 0;
  /** The match has heard the button go down. It counts if that was the thing to do, and has for so many steps. */
  private heard = false;
  private counts = false;
  private downFor = 0;
  /** Of a tap: the thumb has gone down, and come up again. */
  private pressed = false;
  private tapped = false;
  /** The left thumb drags the stick, but not the way to go. */
  private strays = false;
  /** Something the showing thumbs do once, for the next step. */
  private pulse: Tap = Tap.None;
  /** What the right one of the thumbs that show it is at, and how long it takes over what there is to do. */
  private rightAt: Point | typeof NOWHERE = NOWHERE;
  private answers = ANSWERS;
  /** When the thumb that shows a tap went down, in seconds since there was one to do, or -1. */
  private tapAt = -1;
  /** Seconds since the scene was set, and whether anything has been done in it yet. */
  private since = 0;
  private begun = false;
  /** How many of them it was when somebody last touched the glass although it was being shown. */
  private touched = NEVER;
  /** What to change to once the page has covered the old scene, or -1 for nothing. */
  private nextAt = -1;
  /** What has gone by in this scene. */
  private readonly reel: Reel;
  /** How much of the way back to the start everybody has gone, up to 1, or -1 while they are not going back. How many seconds it takes, whose turn it is then, and the step of the match it began at. */
  private wound = -1;
  private windsFor = 0;
  private after: Turn = Turn.Yours;
  private tick = 0;
  /** What there was to do first in this scene, of the few things that the move is made of. */
  private first = 0;

  /** With `calm` nobody is seen to go back to their places. They are simply there. */
  constructor(private readonly calm = false) {
    const m = this.match;
    const s = m.state;
    this.until(() => s.phase === MatchPhase.Live);
    this.live = m.snapshot();
    // Everybody walks to the line as they would after a foul.
    setScene(s, [[0, 0, 5]], 0, 5);
    s.stop = Stop.Foul;
    s.phase = MatchPhase.Dead;
    s.phaseT = 2;
    s.ballMode = BallMode.Dead;
    s.holder = -1;
    s.ftLeft = s.ftOf = 1;
    s.ftShooter = 0;
    this.until(() => s.phase === MatchPhase.FreeThrow && s.ballMode === BallMode.Held && s.catchT === 0);
    this.line = m.snapshot();
    this.reel = new Reel(m);
    this.go(0);
  }

  /** Runs the match on, out of sight, until something is so. */
  private until(so: () => boolean): void {
    for (let i = 0; i < SETUP && !so(); i++) {
      this.match.step();
      this.match.events.count = 0;
    }
  }

  get step(): Step | undefined {
    return STEPS[this.at];
  }

  get over(): boolean {
    return this.at >= STEPS.length;
  }

  /** It is waiting for somebody to tap and go on. */
  get told(): boolean {
    return this.turn === Turn.Watch && this.hand.told;
  }

  /** How many places there are to run to, and how many have been reached. */
  get lights(): number {
    return this.step?.lights?.length ?? 0;
  }

  get reached(): number {
    return this.tally.lights;
  }

  /** Where on the court the next place to run to is. False if there is none. */
  light(out: { x: number; z: number }): boolean {
    const light = this.step?.lights?.[this.tally.lights];
    if (!light) return false;
    const way = attackSign(this.match.state.offence);
    out.x = -way * light[0];
    out.z = way * (HOOP_Z - light[1]);
    return true;
  }

  /** What is said right now: what is only told, well done, or why it did not come off. That stays there for the next go: it is when it is needed. */
  get words(): Words {
    const { step } = this;
    if (!step) return "";
    if (!step.next) return this.hand.said;
    return this.turn === Turn.Done ? (step.praise ?? "") : this.tip;
  }

  /** The big word there is for a moment, or none. */
  get shout(): Shout {
    if (!this.step?.next) return Shout.None;
    if (this.rewinding) return this.after === Turn.Watch ? Shout.Watch : Shout.Yours;
    if (this.turn === Turn.Watch) return !this.past && (this.since < SHOUTS_WATCH || this.since < this.touched + SHOUTS) ? Shout.Watch : Shout.None;
    return this.turn === Turn.Yours && !this.begun && this.wait === 0 && this.since < SHOUTS ? Shout.Yours : Shout.None;
  }

  /** There is nothing more to press: it has come off or it has not, and all there is left is to see what comes of it. */
  get past(): boolean {
    return this.rewinding || (this.wait > 0 && this.up >= LINGERS);
  }

  /** Which way the stick is leant while something is shown. */
  get steer(): Readonly<Lean> {
    return !this.step?.next ? this.hand.lean : this.thumbs.leans ? this.lean : REST;
  }

  /** The person has just missed, and sees how. */
  get missed(): boolean {
    return this.turn === Turn.Yours && this.wait > 0;
  }

  /** Whether a thumb that comes down may take its time to flick, because there is nothing else that it could mean. */
  get unhurried(): boolean {
    return this.cue?.does === Does.Flick || (this.uses(Point.Flick) && !this.uses(Point.Main));
  }

  /** Whether this step has a use for a control. */
  uses(point: Point): boolean {
    return this.step?.uses.includes(point) ?? false;
  }

  // ---------------------------------------------------------------- going from one thing to another

  /** A change of scene is asked for, and waits for the page to cover the old one. */
  get leaving(): boolean {
    return this.nextAt >= 0;
  }

  /** Everybody is on the way back to where the scene began. */
  get rewinding(): boolean {
    return this.wound >= 0;
  }

  /** Whose turn it is, or is about to be. */
  get coming(): Turn {
    return this.rewinding ? this.after : this.turn;
  }

  /** That change is a moment to ask: they know enough to play, or that was the whole game, or the one thing they came for. */
  private get resting(): boolean {
    if (this.nextAt !== this.at + 1) return false;
    const from = this.step?.part;
    const to = STEPS[this.nextAt]?.part;
    return this.alone || (to !== undefined && from !== to && (from === Part.First || to === Part.Moves));
  }

  /** What the page is to say as it covers it, if anything. */
  get sign(): string {
    return this.nextAt > this.at && !this.resting ? (STEPS[this.nextAt]?.sign ?? "") : "";
  }

  /** They have looked at the list of lessons, and go on. Gives what the page is to say on the way, if anything. */
  carryOn(): string {
    const sign = this.rests ? (this.step?.sign ?? "") : "";
    this.rests = false;
    return sign;
  }

  private ask(at: number): void {
    if (this.leaving || this.over) return;
    this.nextAt = Math.max(0, Math.min(STEPS.length, at));
  }

  /** Has everybody go back to where the scene began, for whoever's turn it is then. */
  private again(turn: Turn): void {
    if (this.leaving || this.over || this.rewinding) return;
    const { reel, thumbs } = this;
    this.after = turn;
    this.tick = this.match.state.tick;
    this.wound = 0;
    this.windsFor = this.calm || reel.steps < HARDLY ? 0 : Math.min(BACK_MOST, BACK_LEAST + (reel.steps / SIM_HZ) * BACK_SHARE);
    this.cue = null;
    this.pace = 0;
    this.row = this.first;
    thumbs.down = thumbs.leans = false;
  }

  /** One picture of that. `down` is whether the person's right thumb is on the button. */
  private wind(dt: number, down: boolean): void {
    const u = this.windsFor > 0 ? Math.min(1, this.wound + dt / this.windsFor) : 1;
    this.wound = u;
    // Slowly at first, and to a soft stop.
    this.reel.show(1 - u * u * (3 - 2 * u));
    if (u < 1) return;
    this.wound = -1;
    // Only the scene has gone back. For whoever is there it is later than it was.
    this.match.state.tick = this.tick;
    this.start(this.after);
    // Everybody stands still for a blink, and off it goes.
    this.pace = this.after === Turn.Watch ? SHOWS : 0;
    // A thumb that has been down all the while has yet to press anything.
    this.heard = down;
  }

  /** Sets the next scene. Call it once nothing of the old one can be seen. */
  change(): void {
    if (!this.leaving) return;
    const { resting } = this;
    if (this.nextAt !== this.at) {
      this.misses = 0;
      this.tip = "";
    }
    this.at = this.nextAt;
    this.set();
    this.rests = resting;
  }

  /** Starts at a step, at once: on the way through all of it, or for that one `alone`. */
  go(at: number, alone = false): void {
    this.alone = alone;
    this.at = Math.max(0, Math.min(STEPS.length, at));
    this.misses = 0;
    this.tip = "";
    this.rests = false;
    this.set();
  }

  /** Shows once more how the step it is at is done. */
  watch(): void {
    if (this.step?.next && this.turn === Turn.Yours) this.again(Turn.Watch);
  }

  back(): void {
    if (!this.rewinding) this.ask(this.at - 1);
  }

  /** Goes on: to the next thing said, from the showing to the person's own go, or past this step to the next. */
  on(): void {
    const { hand, step } = this;
    if (this.leaving || this.over || this.rewinding) return;
    if (!step?.next) {
      hand.skip();
      if (hand.over) this.seen();
    } else if (this.turn === Turn.Watch && !step.watched) this.again(Turn.Yours);
    else this.ask(this.at + 1);
  }

  /** It has been told or seen to the end, which is all there is to it. */
  private seen(): void {
    this.done[this.at] = true;
    this.ask(this.at + 1);
  }

  /** A touch on the court, and not on a button: whoever has read what is told wants to go on. Whoever cannot wait to do what is shown is told once more that it is not their turn yet. */
  touch(): void {
    if (this.leaving || this.over || this.turn !== Turn.Watch) return;
    if (this.step?.next) this.touched = this.since;
    else if (this.hand.t >= SETTLE_TOLD) this.on();
  }

  /** Sets the floor for the step it is at, and begins by showing it. */
  private set(): void {
    const m = this.match;
    const s = m.state;
    const { step } = this;
    // Whoever is seen on the way back is at an earlier step than the match is.
    const tick = this.rewinding ? this.tick : s.tick;
    m.restore(step?.line ? this.line : this.live);
    s.tick = tick;
    s.score[0] = s.score[1] = 0;
    // Only the move that a lesson is about is open in it, and nothing else can come of a thumb that slips.
    s.open[0] = step?.open ?? 0;
    s.open[1] = 0;
    s.run[0] = step?.run ?? 0;
    m.events.count = 0;
    this.nextAt = this.wound = -1;
    this.others[0] = step?.watched ? OURS : STILL;
    this.others[1] = step?.watched ? THEIRS : STILL;
    if (step && !step.line) setScene(s, step.places, step.mine, step.theirs, step.watched);
    this.start(Turn.Watch);
  }

  /** Begins on the step it is at, with the floor as it is. */
  private start(turn: Turn): void {
    const { step, tally } = this;
    // What is only told has nothing for anybody to do.
    this.turn = step?.next ? turn : Turn.Watch;
    this.scene++;
    this.wait = this.dead = this.row = this.since = 0;
    this.touched = NEVER;
    this.begun = false;
    this.pace = 1;
    if (this.turn === Turn.Watch) this.tip = "";
    tally.steps = tally.points = tally.lights = 0;
    tally.kind = Kind.Jumper;
    tally.misses = this.misses;
    tally.mine.fill(0);
    tally.theirs.fill(0);
    tally.tricks.fill(0);
    this.heard = this.counts = this.strays = false;
    this.downFor = 0;
    this.thumbs.down = this.thumbs.leans = false;
    this.thumbs.did = this.pulse = Tap.None;
    this.rightAt = rightOf(step?.uses ?? []);
    this.hand.play(step?.show ?? []);
    this.rival.play(step?.rival ?? [], true);
    this.cue = null;
    this.look();
    this.first = this.row;
    this.reel.begin();
  }

  // ---------------------------------------------------------------- time, as whoever is there has it

  /**
   * One picture on the screen: `dt` seconds have gone by on a watch, and the person's right thumb is `down` or
   * not, and their left one is `leaning` the stick or not. Works out how fast time is to go by in the match.
   */
  flow(dt: number, down: boolean, leaning: boolean): void {
    this.leans = leaning;
    if (this.rewinding) this.wind(dt, down);
    else if (!this.showing) this.pass(dt, down, leaning);
  }

  /** A move is being shown. That goes by the steps of the match and not by the pictures on the screen: it is the very same on every phone. */
  private get showing(): boolean {
    return this.turn === Turn.Watch && this.step?.next !== undefined;
  }

  /** `dt` seconds go by on a watch, for whoever's thumbs these are. */
  private pass(dt: number, down: boolean, leaning: boolean): void {
    this.up += dt;
    this.since += dt;
    const busy = this.doing(down, leaning);
    if (busy) this.begun = true;
    this.busy = busy;
    this.idle = busy ? -PATIENCE : this.idle + dt;
    const wanted = this.paced(busy);
    this.pace += (wanted - this.pace) * (1 - Math.exp(-dt * (wanted < this.pace ? SLOWS : QUICKENS)));
  }

  /** How fast time is to go by as things stand, with somebody doing what there is to do or not. */
  private paced(busy: boolean): number {
    const { cue, step } = this;
    if (this.turn === Turn.Done || this.wait > 0 || step?.watched) return 1;
    if (!step?.next) return this.hand.beat?.pace ?? 1;
    if (!cue || (cue.waits && busy)) return 1;
    if (this.turn === Turn.Yours) return cue.pace;
    return cue.pace < MATTERS ? Math.max(cue.pace, SHOWS) : 1;
  }

  /** Whether what there is to do is being done. */
  private doing(down: boolean, leaning: boolean): boolean {
    const { cue } = this;
    const presses = down && (this.counts || this.meant());
    if (presses) this.pressed = true;
    else if (this.pressed && !down) this.tapped = true;
    switch (cue?.does) {
      case Does.Drag:
        return leaning && !this.strays;
      case Does.Hold:
        return presses;
      case Does.LetGo:
        return !down;
      case Does.Tap:
        return this.tapped;
      default:
        return false;
    }
  }

  /**
   * Whether a thumb that is on the button now is doing what there is to do. To hold it, it may have been there
   * already. To tap it, it has to come down.
   */
  private meant(): boolean {
    const { cue } = this;
    return cue?.at === Point.Main && (cue.does === Does.Hold || (!this.heard && cue.does !== Does.Wait));
  }

  /** What the thumbs that show it do about what there is to do. */
  private show(): void {
    const { cue, thumbs, up } = this;
    if (!cue) {
      thumbs.down = thumbs.leans = false;
      return;
    }
    const quick = this.step?.watched ? UNSEEN : 1;
    if (this.begun ? up < this.answers * quick : this.since < LEADS) return;
    this.begun = true;
    switch (cue.does) {
      case Does.Drag:
        thumbs.leans = true;
        thumbs.down = cue.held === true;
        break;
      case Does.Hold:
        thumbs.down = true;
        thumbs.leans = false;
        break;
      case Does.LetGo:
        thumbs.down = false;
        break;
      case Does.Tap:
        if (cue.at === Point.Second) this.once(Tap.Second);
        else {
          if (this.tapAt < 0) this.tapAt = up;
          thumbs.down = up < this.tapAt + TAPS * quick;
        }
        break;
      case Does.Flick:
      case Does.Slide:
        this.once(FLICKS[cue.way ?? Way.Right]);
        break;
      default:
        thumbs.down = false;
    }
  }

  /** Does something that is over as soon as it is done, and only once for each time it is there to do. */
  private once(tap: Tap): void {
    if (this.tapped) return;
    this.tapped = true;
    this.pulse = this.thumbs.did = tap;
    this.thumbs.taps++;
  }

  // ---------------------------------------------------------------- a step of the match

  /** One step of the match. What the person's own thumbs are doing counts only when it is their turn. */
  run(own: number): void {
    if (this.rewinding) return;
    if (this.showing) {
      const { thumbs } = this;
      this.show();
      this.pass(1 / (SIM_HZ * this.pace), thumbs.down, thumbs.leans);
    }
    const m = this.match;
    const s = m.state;
    const { step } = this;
    if (!step?.board) {
      s.clock = this.live.clock;
      s.shotClock = this.live.shotClock;
    } else {
      if (s.clock < REFILL) s.clock = this.live.clock;
      if (s.shotClock < REFILL) s.shotClock = this.live.shotClock;
    }
    // A lesson is over with its play. The next attack would turn the picture round to the other end.
    if (s.phase === MatchPhase.Dead && s.phaseT < 2) s.phaseT = 2;
    // And nobody is hurried at the line, where a match lets the ball go by itself in the end.
    if (step?.line && s.phase === MatchPhase.FreeThrow && s.ballMode === BallMode.Held && s.players[s.holder]?.act === Act.Free && s.ftT < FT_WAIT / 2) s.ftT = FT_WAIT;
    let mine = this.turn !== Turn.Watch ? this.heed(own) : step?.next ? this.shown(s) : this.hand.command(s);
    if (step?.helped) mine = guided(s, HELP, s.control[0] ?? 0, mine);
    m.setCommand(0, mine);
    m.setCommand(1, step ? this.rival.command(s) : NEUTRAL);
    m.step();
    this.reel.keep();
    this.count();
    this.look();
    if (!this.leaving) this.judge();
  }

  /**
   * A person's command with only the controls this step is about. The big button counts from the moment there
   * is something to do with it: nobody gives away a foul in their first minute for being keen.
   */
  private heed(c: number): number {
    // A tap may be over before there is anything of it to see.
    const held = commandHeld(c) || (this.counts && this.downFor < (this.step?.tap ?? 0));
    if (!held) this.counts = false;
    else if (!this.counts) this.counts = this.meant();
    this.heard = held;
    this.downFor = this.counts ? this.downFor + 1 : 0;
    const tap = commandPass(c) ? (this.uses(Point.Second) ? PASS : 0) : this.uses(Point.Flick) || this.uses(Point.Main) ? commandSwipe(c) : 0;
    const mx = commandMx(c);
    const mz = commandMz(c);
    this.strays = this.astray(mx, mz);
    const own = packCommand(mx, mz, held && this.counts, tap, tap === 1 || tap === -1 ? commandMove(c) : commandLag(c));
    return this.stays() ? withStick(own, 0, 0) : own;
  }

  /** Whether a stick held like this leads away from where there is to go. One that is let go of leads nowhere. */
  private astray(mx: number, mz: number): boolean {
    const { lean } = this;
    const way = attackSign(this.match.state.offence);
    const along = way * (mz * lean.up - mx * lean.right);
    return along < ASTRAY * Math.hypot(mx, mz) * Math.hypot(lean.right, lean.up);
  }

  /** Whether their player is to stay where it is, whatever the left thumb does: at the ball with only the moment to wait for, or where the next lesson begins. */
  private stays(): boolean {
    const { cue } = this;
    if (!this.uses(Point.Stick) || (this.turn === Turn.Done && STEPS[this.at + 1]?.follows === true)) return true;
    return cue?.at === Point.Main && (cue.does === Does.Wait || cue.does === Does.Tap);
  }

  /** What the thumbs that show it come to. */
  private shown(s: MatchState): number {
    const { thumbs, pulse } = this;
    this.pulse = Tap.None;
    return command(thumbs.leans ? this.lean : REST, thumbs.down, pulse, attackSign(s.offence));
  }

  /** Works out what there is to do now. */
  private look(): void {
    const { cue, lean, step } = this;
    lean.right = lean.up = 0;
    const next = !step?.next || this.turn === Turn.Done || this.wait > 0 ? null : step.next(this.match.state, this.tally, lean);
    if (next?.does !== cue?.does || next?.at !== cue?.at || next?.way !== cue?.way) {
      this.up = 0;
      this.idle = -PATIENCE;
      this.busy = false;
      this.tapAt = -1;
      this.pressed = this.tapped = false;
      const other = next && next.at !== Point.Stick && next.at !== this.rightAt;
      this.answers = other ? GOES_OVER : ANSWERS;
      if (other) this.rightAt = next.at;
    }
    this.cue = next;
    if (next && step) this.mark(step, next);
  }

  /** Works out which of the few things a move is made of that is. */
  private mark(step: Step, cue: Cue): void {
    const { rows } = step;
    let row = step.row?.(this.match.state, this.tally) ?? -1;
    for (let i = 0; row < 0 && i < rows.length; i++) if (rows[i]?.does.includes(cue.does)) row = i;
    if (row >= 0) this.row = row;
  }

  /** Notes what has just happened. */
  private count(): void {
    const s = this.match.state;
    const ev = this.match.events;
    const { tally } = this;
    tally.steps++;
    for (let i = 0; i < ev.count; i++) {
      const e = ev.items[i];
      if (!e) continue;
      // A basket or a miss belongs to whoever let the ball go.
      const by = e.type === EventType.Score || e.type === EventType.Miss ? s.last.by : e.by;
      if (by < 0) continue;
      const list = by < s.size ? tally.mine : tally.theirs;
      list[e.type] = (list[e.type] ?? 0) + 1;
      if (by >= s.size) continue;
      if (e.type === EventType.Trick) tally.tricks[e.strength] = (tally.tricks[e.strength] ?? 0) + 1;
      if (e.type === EventType.Score) tally.points += e.strength;
      else if (e.type === EventType.Release) tally.kind = s.players[by]?.kind ?? Kind.Jumper;
    }
    const light = this.step?.lights?.[tally.lights];
    const p = s.players[s.control[0] ?? 0];
    if (!light || !p) return;
    const way = attackSign(s.offence);
    const dx = -way * p.x - light[0];
    const dz = HOOP_Z - way * p.z - light[1];
    if (dx * dx + dz * dz < AT_LIGHT * AT_LIGHT) tally.lights++;
  }

  /** Whether it is time to go on, and where to. */
  private judge(): void {
    const s = this.match.state;
    const { step } = this;
    if (!step) return;
    if (!step.next) {
      if (this.hand.over) this.seen();
      return;
    }
    if (this.wait > 0) {
      if (--this.wait > 0) return;
      // Whoever only watches sees the ball come down as well.
      if (this.turn === Turn.Watch && s.ballMode === BallMode.Shot) {
        this.wait = 1;
        return;
      }
      // It is over, and stays so until there is something new on the floor.
      this.wait = 1;
      if (step.watched) this.seen();
      else if (this.turn === Turn.Watch) this.again(Turn.Yours);
      else if (this.turn === Turn.Yours) this.again(this.misses % PATIENT === 0 ? Turn.Watch : Turn.Yours);
      else if (STEPS[this.at + 1]?.follows) {
        this.at++;
        this.misses = 0;
        this.start(Turn.Watch);
      } else this.ask(this.at + 1);
      return;
    }
    const won = step.won?.(s, this.tally) === true;
    // Whatever somebody has got up to, nothing more can come of it once play has stopped.
    this.dead = s.phase === MatchPhase.Live || s.phase === MatchPhase.FreeThrow ? 0 : this.dead + 1;
    const why = won ? null : (step.lost?.(s, this.tally) ?? (this.dead >= DEAD_FOR ? TIPS.again : null));
    if (!won && why === null) {
      if (this.turn === Turn.Yours) this.tip = step.nudge?.(s, this.tally) ?? this.tip;
      return;
    }
    if (this.cue) this.up = 0;
    this.cue = null;
    if (won) this.row = step.rows.length;
    if (this.turn === Turn.Watch) this.wait = Math.max(SHOWN_FOR, SHOWN_LEAST - this.tally.steps);
    else if (won) {
      this.turn = Turn.Done;
      this.tip = "";
      this.done[this.at] = true;
      this.wait = STEPS[this.at + 1]?.follows ? FOLLOW_FOR : DONE_FOR;
    } else {
      this.tip = why ?? TIPS.again;
      this.misses++;
      this.wait = MISSED_FOR;
    }
  }
}

const REST: Readonly<Lean> = { right: 0, up: 0 };
