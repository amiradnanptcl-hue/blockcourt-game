import "./style.css";
import { haptics } from "./audio/haptics";
import { backdrop, type Scene } from "./audio/matchSound";
import { Sound } from "./audio/sound";
import { onAnyTouch } from "./input/anyTouch";
import { attachControls } from "./input/controls";
import { eventTick } from "./input/timing";
import { streetMatch } from "./levels/streetMatch";
import { type AtoshiPlatform, MockPlatform } from "./platform/atoshi";
import { AthleteModel, headFiles } from "./render/athlete";
import { due } from "./render/downloads";
import { paceFor } from "./render/pace";
import { lineupsOf } from "./render/people";
import { createQuality, updateQuality } from "./render/quality";
import { STREET_FILES, StreetModel } from "./render/street";
import { View } from "./render/view";
import { Desk } from "./season/desk";
import { dressFor } from "./season/looks";
import { owned } from "./season/season";
import { advanceClock, createClock } from "./sim/clock";
import { SIM_HZ } from "./sim/constants";
import { EventType, type SimEvent } from "./sim/events";
import { Game } from "./sim/game";
import { Action, encodeInputs } from "./sim/input";
import { Grade } from "./sim/shot";
import { Mode, Phase } from "./sim/state";
import { readBest, saveBest } from "./ui/best";
import { DebugOverlay } from "./ui/debug";
import { Hud } from "./ui/hud";
import { Splash } from "./ui/splash";
import { readClubs, readLook, readSwitch, readText, saveText } from "./ui/store";

const host = document.getElementById("app");
if (!host) throw new Error("#app missing");

// The drill is the street court's, in the light its pictures were baked in.
const level = streetMatch;
const params = new URLSearchParams(window.location.search);
const debugOn = params.get("debug") === "1";

/**
 * What the eye sees is a little behind the simulation: one step of interpolation plus the
 * time a screen takes to show a frame. A release is judged this much earlier to make up for
 * it. Try other values on a real phone with ?latency=40.
 */
const DEFAULT_LATENCY_MS = 25;
const latencyParam = params.get("latency");
const latencyMs =
  latencyParam !== null && Number.isFinite(Number(latencyParam))
    ? Math.min(100, Math.max(0, Number(latencyParam)))
    : DEFAULT_LATENCY_MS;
const latencyTicks = (latencyMs * SIM_HZ) / 1000;

// The seed comes from outside the simulation. Later the server will issue it.
function pickSeed(): number {
  const fromUrl = Number(params.get("seed"));
  if (Number.isInteger(fromUrl) && fromUrl > 0) return fromUrl >>> 0;
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] ?? 1;
}

type Screen = "start" | "play" | "paused" | "results";
/** What each is to the ear. */
const SCENES: Readonly<Record<Screen, Scene>> = { start: "menu", play: "play", paused: "paused", results: "after" };

const platform: AtoshiPlatform = new MockPlatform();
const clock = createClock();
const quality = createQuality(window.devicePixelRatio || 1);
const sound = new Sound("street");
sound.setOn(readSwitch("sound"), readSwitch("music"));

/** Whoever shoots alone is the captain of the team this person last chose. */
const desk = new Desk({ read: readText, save: saveText }, () => Date.now(), platform.rewards);
const clubs = readClubs();
const SIDES = lineupsOf(clubs, 1, 0, dressFor(clubs[0], desk.wear));

/** What the court and the shooter are made from, once they have downloaded. Until then plainer ones stand in. */
let court: StreetModel | null = null;
let athletes: AthleteModel | null = null;
let game = new Game(pickSeed(), level.rules);
let screen: Screen = "start";
let view: View | null = null;
let rafId = 0;
let running = false;
let lastTime = -1;
let rebuildTimer = 0;
let resultsTimer = 0;
let lastSecond = -1;

const hud = new Hud(host, level.rules.target, level.rules.seconds, {
  onStart: () => {
    show("play");
    hud.hint("Hold, then let go at the top");
  },
  onResume: () => show("play"),
  onAgain: () => {
    game = new Game(pickSeed(), level.rules);
    lastSecond = -1;
    view?.reset();
    show("play");
    hud.hint("Hold, then let go at the top");
  },
});

function show(next: Screen): void {
  screen = next;
  hud.screen(next === "play" ? null : next);
}

const debug = debugOn ? new DebugOverlay(host, latencyMs, () => view?.simulateContextLoss()) : null;
let byHand = false;
if (debugOn) {
  // Read-only windows into the game for test scripts, in debug mode only, and a way to step it by hand: see match.ts.
  Object.defineProperty(window, "blockcourt", { get: () => game.state });
  Object.defineProperty(window, "blockcourtView", { get: () => view });
  Object.defineProperty(window, "blockcourtAdvance", {
    value: (frames: number, ms = 1000 / 60) => {
      byHand = frames >= 0;
      for (let i = 0; i < frames; i++) draw((lastTime < 0 ? performance.now() : lastTime) + ms);
      lastTime = performance.now();
      return game.state.tick;
    },
  });
}
const sample = { calls: 0, triangles: 0, pixelRatio: 0, width: 0, height: 0, tick: 0, gpu: "" };

function finish(): void {
  const s = game.state;
  const before = readBest(level.id);
  const newBest = s.score > before;
  if (newBest) saveBest(level.id, s.score);
  hud.results({
    score: s.score,
    target: level.rules.target,
    makes: s.makes,
    shots: s.shots,
    perfects: s.perfects,
    bestStreak: s.bestStreak,
    best: Math.max(before, s.score),
    newBest,
  });
  void platform.submitRun({ level: level.id, seed: s.seed, inputs: encodeInputs(game.log), score: s.score });
  // A beat to see the last ball land before the panel covers the court.
  window.clearTimeout(resultsTimer);
  resultsTimer = window.setTimeout(() => {
    if (game.state === s) show("results");
  }, 900);
}

function onEvent(e: SimEvent): void {
  const s = game.state;
  view?.onEvent(e, s);
  // A little pitch spread, for the ear only. The simulation never sees it.
  const vary = 0.96 + Math.random() * 0.08;
  switch (e.type) {
    case EventType.Floor:
      sound.play("stone", e.strength / 8.5, vary);
      break;
    case EventType.Rim:
      sound.play("rim", 0.12 + e.strength / 6, vary);
      break;
    case EventType.Board:
      sound.play("board", 0.1 + e.strength / 7, vary);
      break;
    case EventType.BallReady:
      sound.play("catch", 0.5, vary);
      break;
    case EventType.Takeoff:
      sound.play("step", 0.4, vary);
      hud.hint(null);
      break;
    case EventType.Release:
      sound.play("release", 0.8, vary);
      hud.released(e.strength);
      if (e.strength === Grade.Perfect) {
        sound.play("perfect", 0.8);
        haptics.perfect();
      } else haptics.release();
      debug?.release(s.last.error, game.log.lags[game.log.length - 1] ?? 0);
      break;
    case EventType.Score:
      sound.play("net", s.balls[s.current]?.touchedRim ? 0.6 : 0.95, vary);
      haptics.make();
      hud.scored(e.strength);
      break;
    case EventType.Miss:
      hud.missed(s);
      break;
    case EventType.Fake:
      hud.faked();
      break;
    case EventType.Over:
      sound.play("buzzer", 0.7);
      finish();
      break;
  }
}

function tickClock(): void {
  const s = game.state;
  const second = Math.ceil(s.timeLeft / SIM_HZ);
  if (second === lastSecond) return;
  lastSecond = second;
  if (s.phase === Phase.Live && second > 0 && second <= 5) sound.play("tick", 0.8);
}

function frame(now: number): void {
  rafId = requestAnimationFrame(frame);
  if (!byHand) draw(now);
}

function draw(now: number): void {
  if (!view) return;
  const frameMs = lastTime < 0 ? 0 : Math.max(0, now - lastTime);
  lastTime = now;

  // Before the start the clock stands still, and the shooter dribbles and waits.
  const live = screen !== "paused";
  const pace = live ? paceFor(game.state, level.rules.target) : 0;
  const steps = advanceClock(clock, frameMs * pace);
  for (let i = 0; i < steps; i++) game.step();
  const { events } = game;
  for (let i = 0; i < events.count; i++) {
    const e = events.items[i];
    if (e) onEvent(e);
  }
  events.count = 0;
  tickClock();
  hud.update(game.state);
  // Effects and camera follow drawn time, so slow motion slows them too.
  const dt = Math.min(frameMs, 100) / 1000;
  view.render(game.state, clock.alpha, live ? dt * pace : dt);
  if (view.bounced && screen === "play") sound.play("stone", 0.3, 0.97 + Math.random() * 0.06);
  backdrop(sound, "street", SCENES[screen]);

  if (updateQuality(quality, frameMs)) view.setPixelRatio(quality.pixelRatio);

  if (debug) {
    sample.calls = view.stats.calls;
    sample.triangles = view.stats.triangles;
    sample.pixelRatio = quality.pixelRatio;
    sample.width = view.stats.width;
    sample.height = view.stats.height;
    sample.tick = game.state.tick;
    sample.gpu = view.gpu;
    debug.frame(frameMs, sample);
  }
}

function start(): void {
  if (running || !view || document.hidden) return;
  running = true;
  lastTime = -1;
  rafId = requestAnimationFrame(frame);
}

function stop(): void {
  running = false;
  cancelAnimationFrame(rafId);
}

/** Leaving mid-run stops the clock and waits for a tap, so nobody loses time to a phone call. */
function leave(): void {
  stop();
  sound.setHidden(true);
  if (screen === "play" && game.state.phase === Phase.Live) show("paused");
}

function comeBack(): void {
  sound.setHidden(false);
  start();
}

function buildView(): boolean {
  try {
    view = new View(host as HTMLElement, level, quality.pixelRatio, {
      onContextLost: () => {
        stop();
        hud.notice("Restoring graphics");
        // Rebuild when the browser restores the context, or try anyway after a wait.
        window.clearTimeout(rebuildTimer);
        rebuildTimer = window.setTimeout(rebuild, 3000);
      },
      onContextRestored: () => {
        window.clearTimeout(rebuildTimer);
        rebuild();
      },
    }, SIDES, court, athletes);
    // It could only be picked with the stars for it.
    view.wear(readLook(Infinity, owned(desk.season)));
    return true;
  } catch (err) {
    console.error(err);
    view = null;
    return false;
  }
}

function rebuild(): void {
  stop();
  view?.dispose();
  view = null;
  if (buildView()) {
    hud.notice(null);
    start();
  } else {
    hud.notice("Graphics stopped. Retrying");
    rebuildTimer = window.setTimeout(rebuild, 2000);
  }
}

attachControls(host, {
  onAction: (action, at) => {
    if (screen !== "play") return;
    const now = performance.now();
    const tick = lastTime < 0 ? game.state.tick : eventTick(game.state.tick, clock.acc, lastTime, at, now);
    // Only a release is matched against what the player saw. A press just starts the jump.
    const timed = action === Action.ShootUp && game.state.player.mode === Mode.Shoot;
    game.act(action, timed ? tick - latencyTicks : tick);
  },
});

document.addEventListener("visibilitychange", () => (document.hidden ? leave() : comeBack()));
window.addEventListener("pagehide", leave);
window.addEventListener("pageshow", comeBack);

const onResize = () => view?.resize();
window.addEventListener("resize", onResize);
window.visualViewport?.addEventListener("resize", onResize);

if (document.hidden) sound.setHidden(true);
window.setTimeout(() => sound.prepare(), 200);

const wanted = params.get("plain") !== "1";
/** Whose face the shooter has: the only one to fetch. */
const faces = SIDES[0].men.map((man) => man.head);
/** The court and the shooter, or neither. */
const splash = new Splash(document.getElementById("splash"), wanted ? 2 : 0, due(...STREET_FILES, "athlete", ...headFiles(faces)));
// It opens with its sound, as a match does.
if (readSwitch("sound")) sound.whenFree(() => splash.enter());
else splash.enter();
onAnyTouch(
  () => undefined,
  () => {
    sound.unlock();
    splash.enter();
  },
);
if (buildView()) start();
else hud.notice("This device could not start 3D graphics. Try updating your browser.");
void sound.load("music");

// As in a match, the downloads come in beside the drill, which can be played in a plainer place without them.
if (wanted) {
  const more = (bytes: number): void => splash.more(bytes);
  const parts = [
    StreetModel.load(more).then((model) => {
      court = model;
      view?.useCourt(model);
    }),
    AthleteModel.load(faces, more).then((model) => {
      athletes = model;
      view?.useAthletes(model);
    }),
  ];
  for (const part of parts) part.catch((err: unknown) => console.warn("Part of the drill did not load", err)).then(() => splash.arrived());
  void Promise.allSettled(parts).then(() => sound.load("court", "street"));
} else void sound.load("court", "street");
