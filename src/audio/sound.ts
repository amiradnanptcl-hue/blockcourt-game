// Makes the noise: from the first moment that the browser lets this page be heard, which with most of them is
// the first touch, and never while the page is hidden.
// Recorded sounds come packed in a few files (takes.ts), fetched after the game is on the screen.
// Until they are here, and if they never come, the sounds made from maths (synth.ts) stand in.
//
//   court sounds -> near --+--> master -> limiter -> out
//                          +--> echo of the place --^
//   crowd -> stands -> dull -----------------------^
//   music -> tune (straight, or through the arena's loudspeakers into near) --^
import { address, insist } from "../files";
import { clickAt, Deck } from "./bank";
import type { Desk } from "./matchSound";
import { echo, type Space } from "./space";
import { SOUNDS, type SoundName as Voice, synthesise } from "./synth";
import { type Take, TAKES } from "./takes";

export type Place = keyof typeof TAKES;
export type BedName = "murmur" | "roar" | "city" | "surf";
/** Everything that can be played once. */
export type SoundName =
  | Voice
  | keyof typeof TAKES.court
  | Exclude<keyof typeof TAKES.arena, BedName>
  | Exclude<keyof typeof TAKES.street, BedName>
  | Exclude<keyof typeof TAKES.beach, BedName>;

type AudioCtor = typeof AudioContext;
type OfflineCtor = typeof OfflineAudioContext;

/** Plenty for the sounds made here, and half the work of a phone's native 48 kHz. */
const RATE = 24000;
/** How finely each file is unpacked, in samples a second: no finer than it was packed (tools/sound/build.py). */
const FINE: Record<Place, number> = { court: 44100, arena: 32000, street: 32000, beach: 32000, music: 32000 };
/** What stands in for a recorded sound of another name. Those not here and not made in synth.ts are left out. */
const STANDS_IN: Partial<Record<SoundName, Voice>> = { stone: "floor", catch: "slap", dunk: "board", horn: "buzzer" };
/** The crowd at its dullest, in hertz, before anyone has said otherwise. */
const DULL = 1500;
/** What is heard from the stands and not from the court. */
const STANDS: ReadonlySet<SoundName> = new Set<SoundName>(["big", "cheer", "few", "groan", "claps", "drum"]);
/** Beds that are not people: nobody quietens them. */
const OUTSIDE: ReadonlySet<string> = new Set<BedName>(["city", "surf"]);
/** What is in the listener's hand, not in the hall: no echo. */
const CLOSE: ReadonlySet<SoundName> = new Set<SoundName>(["tick", "perfect", "whoosh", "gather"]);
/** How much of the court is heard back from the walls. */
const ECHO: Record<Space, number> = { arena: 0.5, street: 0.4, beach: 0.3 };
const CHANNELS = 24;
const VOLUME = 1;
/** The mix: the ball and the shoes stand clear of the people watching, on a phone's small loudspeaker too. */
const COURT = 2;
const CROWD = 0.62;
/** The stand-ins were made a little louder than the recordings are. */
const STAND_IN = 0.75;
/** Seconds a bed or the music takes to get about two thirds of the way to a new level. */
const EASE = 0.14;
const TUNE_EASE = 0.45;
/** Where a loop is joined, in seconds after its start. Every loop runs on for 0.3 s past its end. */
const JOIN = 0.1;

interface Pack {
  buffer: AudioBuffer;
  /** Where its click stands, in seconds. */
  zero: number;
}

interface Channel {
  gain: GainNode;
  pan: StereoPannerNode | null;
}

interface Loop {
  gain: GainNode;
  source: AudioBufferSourceNode;
  level: number;
}

const PLACES = Object.keys(TAKES) as Place[];

/** The file a recorded sound is in, and its takes. */
const WHERE = new Map<string, { place: Place; takes: readonly Take[] }[]>();
for (const place of PLACES) {
  for (const [name, takes] of Object.entries(TAKES[place]) as [string, readonly Take[]][]) {
    const all = WHERE.get(name) ?? [];
    all.push({ place, takes });
    WHERE.set(name, all);
  }
}

function unpack(bytes: ArrayBuffer, rate: number): Promise<AudioBuffer> {
  const w = window as unknown as { OfflineAudioContext?: OfflineCtor; webkitOfflineAudioContext?: OfflineCtor };
  const Offline = w.OfflineAudioContext ?? w.webkitOfflineAudioContext;
  if (!Offline) return Promise.reject(new Error("no way to unpack sound"));
  const ctx = new Offline(1, 1, rate);
  // Older web views answer through the callbacks only.
  return new Promise((ok, no) => {
    const promise = ctx.decodeAudioData(bytes, ok, no) as Promise<AudioBuffer> | undefined;
    promise?.catch(no);
  });
}

/** What a tap makes of a switch for sound. One that says On while the browser keeps everything quiet is tapped to hear something, not to put it off. */
export function switched(on: boolean, asleep: boolean): boolean {
  return !on || asleep;
}

export class Sound implements Desk {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private stands: GainNode | null = null;
  private dull: BiquadFilterNode | null = null;
  private straight: GainNode | null = null;
  private speakers: GainNode | null = null;
  private readonly channels: Channel[] = [];
  private readonly packs = new Map<Place, Pack>();
  private readonly decks = new Map<string, Deck>();
  private readonly buffers = new Map<Voice, AudioBuffer>();
  private readonly loops = new Map<string, Loop>();
  /** What the match has asked for, whether or not it can be heard yet. */
  private readonly wanted = new Map<string, number>();
  private hz = DULL;
  private inHall = false;
  private turn = 0;
  private hidden = false;
  /** This device has no engine, or cannot start one. */
  private none = false;
  /** Somebody has only just touched the page, and the engine is on its way up. */
  private waking = false;
  private listeners: (() => void)[] = [];
  private on = true;
  private musicOn = true;

  constructor(private readonly space: Space = "arena") {}

  /** Makes the engine, and then the sounds that stand in for recorded ones, one at a time while the game loads. This needs no touch. */
  prepare(): void {
    this.start();
    const next = SOUNDS.find((name) => !this.buffers.has(name));
    if (!this.ctx || !next) return;
    const data = synthesise(next, RATE);
    const buffer = this.ctx.createBuffer(1, data.length, RATE);
    buffer.copyToChannel(data, 0);
    this.buffers.set(next, buffer);
    window.setTimeout(() => this.prepare(), 30);
  }

  /** Fetches the recorded sounds of these places, one after another. The game never waits for them. */
  async load(...places: Place[]): Promise<void> {
    for (const place of places) {
      if (this.packs.has(place)) continue;
      try {
        const bytes = await insist(async () => {
          const answer = await fetch(address(`audio/${place}.mp3`), { priority: "low" });
          if (!answer.ok) throw new Error(String(answer.status));
          return answer.arrayBuffer();
        });
        const buffer = await unpack(bytes, FINE[place]);
        const click = clickAt(buffer.getChannelData(0), buffer.sampleRate);
        if (click < 0) throw new Error("no click");
        this.packs.set(place, { buffer, zero: click / buffer.sampleRate });
        this.wake();
      } catch (err) {
        console.warn(`The sounds of ${place} did not load`, err);
      }
    }
  }

  /**
   * Makes the browser's sound engine, which starts by itself where the browser lets it. It takes a tenth
   * of a second on a laptop and several times that on a phone, so it is made before anybody taps.
   */
  private start(): void {
    if (this.ctx || this.none) return;
    const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
    const Ctor = w.AudioContext ?? w.webkitAudioContext;
    try {
      if (!Ctor) throw new Error("no sound engine");
      const ctx = new Ctor({ latencyHint: "interactive" });
      ctx.onstatechange = () => this.changed();
      this.build(ctx);
      if (this.hidden) void ctx.suspend().catch(() => {});
      this.wake();
    } catch {
      this.ctx = null;
      this.none = true;
    }
    this.changed();
  }

  /** It can be heard right now. */
  get heard(): boolean {
    return this.ctx?.state === "running";
  }

  /** There is an engine, and the browser is keeping it quiet: it takes a touch. */
  get asleep(): boolean {
    return this.ctx !== null && !this.heard;
  }

  /** Tells `act` once no touch is needed for it, or at once where that is so already: it can be heard, or there is nothing here that could be. */
  whenFree(act: () => void): void {
    if (this.heard || this.none) act();
    else this.listeners.push(act);
  }

  private changed(): void {
    if (this.heard) this.waking = false;
    else if (!this.none) return;
    for (const act of this.listeners.splice(0)) act();
  }

  /** Call from inside a touch or a key press, whichever it is: a browser that keeps the engine quiet lets it go for that. */
  unlock(): void {
    if (this.hidden) return;
    if (!this.ctx) this.start();
    if (!this.ctx || this.heard) return;
    this.waking = true;
    void this.ctx.resume().catch(() => {});
  }

  private build(ctx: AudioContext): void {
    // Rounds off the moments when the horn, the ring and the whole crowd come at once.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.knee.value = 8;
    limiter.ratio.value = 10;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.16;
    limiter.connect(ctx.destination);
    const master = ctx.createGain();
    master.gain.value = this.on ? VOLUME : 0;
    master.connect(limiter);

    const near = ctx.createGain();
    near.gain.value = COURT;
    near.connect(master);
    const walls = ctx.createConvolver();
    const [left, right] = echo(this.space, ctx.sampleRate);
    const back = ctx.createBuffer(2, left.length, ctx.sampleRate);
    back.copyToChannel(left, 0);
    back.copyToChannel(right, 1);
    walls.buffer = back;
    const send = ctx.createGain();
    send.gain.value = ECHO[this.space];
    // One ear's worth goes in: what comes back is already different on each side.
    send.channelCount = 1;
    send.channelCountMode = "explicit";
    near.connect(send).connect(walls).connect(master);

    const dull = ctx.createBiquadFilter();
    dull.type = "lowpass";
    dull.frequency.value = this.hz;
    dull.Q.value = 0.4;
    const stands = ctx.createGain();
    stands.gain.value = CROWD;
    stands.connect(master);
    dull.connect(stands);

    const straight = ctx.createGain();
    straight.connect(master);
    // The arena's loudspeakers: no bottom, no top, and heard off the walls.
    const speakers = ctx.createGain();
    const thin = ctx.createBiquadFilter();
    thin.type = "bandpass";
    thin.frequency.value = 1100;
    thin.Q.value = 0.45;
    speakers.connect(thin).connect(near);

    for (let i = 0; i < CHANNELS; i++) {
      const gain = ctx.createGain();
      const pan = typeof ctx.createStereoPanner === "function" ? ctx.createStereoPanner() : null;
      if (pan) gain.connect(pan).connect(near);
      else gain.connect(near);
      this.channels.push({ gain, pan });
    }
    this.ctx = ctx;
    this.master = master;
    this.stands = stands;
    this.dull = dull;
    this.straight = straight;
    this.speakers = speakers;
    this.route();
  }

  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    this.waking = false;
    if (!this.ctx) return;
    if (hidden) void this.ctx.suspend().catch(() => {});
    else void this.ctx.resume().catch(() => {});
  }

  /** All sound on or off, and the music by itself. */
  setOn(on: boolean, music: boolean): void {
    this.on = on;
    this.musicOn = music;
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(on ? VOLUME : 0, this.ctx.currentTime, 0.03);
    this.wake();
  }

  /** `level` is 0 to 1. `rate` shifts the pitch, so repeated hits do not sound stamped. `pan` is -1 to 1, left to right. */
  play(name: SoundName, level = 1, rate = 1, pan = 0): void {
    const { ctx, stands, master } = this;
    // The sound of the touch that wakes it is not lost. Anything before that is, or it would all come at once.
    if (!ctx || !stands || !master || !this.on || !(this.heard || this.waking) || level < 0.02) return;
    const source = ctx.createBufferSource();
    source.playbackRate.value = rate;
    const found = this.find(name);
    let from = 0;
    let long = 0;
    if (found) {
      const { pack, takes } = found;
      let deck = this.decks.get(name);
      if (!deck) this.decks.set(name, (deck = new Deck()));
      const take = takes[deck.next(takes.length, Math.random())];
      if (!take) return;
      source.buffer = pack.buffer;
      from = pack.zero + take[0];
      long = take[1];
    } else {
      const made = this.buffers.get((STANDS_IN[name] ?? name) as Voice);
      if (!made) return;
      source.buffer = made;
      long = made.duration;
    }
    const loud = Math.min(1, level) * (found || !WHERE.has(name) ? 1 : STAND_IN);
    if (STANDS.has(name) || CLOSE.has(name)) {
      const gain = ctx.createGain();
      gain.gain.value = loud;
      source.connect(gain).connect(STANDS.has(name) ? stands : master);
    } else {
      const channel = this.channels[this.turn++ % this.channels.length];
      if (!channel) return;
      channel.gain.gain.value = loud;
      if (channel.pan) channel.pan.pan.value = Math.max(-1, Math.min(1, pan));
      source.connect(channel.gain);
    }
    source.start(0, from, long);
  }

  /** A sound's recorded takes, if the file they are in has come. The street and the beach have their own of some. */
  private find(name: string): { pack: Pack; takes: readonly Take[] } | null {
    const all = WHERE.get(name);
    if (!all) return null;
    for (const { place, takes } of all) {
      const pack = this.packs.get(place);
      if (pack) return { pack, takes };
    }
    return null;
  }

  bed(name: BedName, level: number): void {
    this.want(name, level, EASE);
  }

  tone(hz: number): void {
    if (Math.abs(this.hz - hz) < 0.05 * hz) return;
    this.hz = hz;
    if (this.ctx && this.dull) this.dull.frequency.setTargetAtTime(hz, this.ctx.currentTime, EASE);
  }

  tune(level: number, hall: boolean): void {
    if (hall !== this.inHall && level > 0) {
      this.inHall = hall;
      this.route();
    }
    this.want("funk", level, TUNE_EASE);
  }

  private route(): void {
    if (!this.ctx || !this.straight || !this.speakers) return;
    const now = this.ctx.currentTime;
    this.straight.gain.setTargetAtTime(this.inHall ? 0 : 1, now, 0.1);
    this.speakers.gain.setTargetAtTime(this.inHall ? 0.9 : 0, now, 0.1);
  }

  private want(name: string, level: number, ease: number): void {
    const loop = this.loops.get(name);
    this.wanted.set(name, level);
    if (!loop) {
      if (level > 0.01) this.begin(name);
      return;
    }
    if (Math.abs(loop.level - level) < 0.012 && (level > 0 || loop.level === 0)) return;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    loop.level = level;
    loop.gain.gain.setTargetAtTime(this.amount(name, level), now, ease);
    if (level > 0) return;
    // Faded out: let go of it. It begins again from its start.
    loop.source.stop(now + 6 * ease);
    this.loops.delete(name);
  }

  private amount(name: string, level: number): number {
    return name === "funk" && !this.musicOn ? 0 : level;
  }

  /** Starts whatever has been asked for and could not be heard until now. */
  private wake(): void {
    for (const [name, level] of this.wanted) {
      const loop = this.loops.get(name);
      if (loop && this.ctx) loop.gain.gain.setTargetAtTime(this.amount(name, level), this.ctx.currentTime, EASE);
      else if (level > 0.01) this.begin(name);
    }
  }

  private begin(name: string): void {
    const { ctx, stands, dull, straight, speakers } = this;
    const found = this.find(name);
    const take = found?.takes[0];
    if (!ctx || !stands || !dull || !straight || !speakers || !found || !take) return;
    const source = ctx.createBufferSource();
    source.buffer = found.pack.buffer;
    source.loop = true;
    source.loopStart = found.pack.zero + take[0] + JOIN;
    source.loopEnd = source.loopStart + take[1];
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(gain);
    if (name === "funk") {
      gain.connect(straight);
      gain.connect(speakers);
    } else gain.connect(OUTSIDE.has(name) ? stands : dull);
    const level = this.wanted.get(name) ?? 0;
    gain.gain.setTargetAtTime(this.amount(name, level), ctx.currentTime, name === "funk" ? TUNE_EASE : 0.5);
    // The two beds of the crowd start in different places, so that they never go round together.
    source.start(0, name === "roar" ? source.loopStart + 0.5 * take[1] : found.pack.zero + take[0]);
    this.loops.set(name, { gain, source, level });
  }
}
