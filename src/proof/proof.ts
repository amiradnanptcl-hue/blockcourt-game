// The proof of the athletes, opened with ?proof=1. Not part of the game: it exists so the athlete,
// the motion and the frame rate can be judged on a real phone before the match is built on them.
//
// Extra address options, for looking at one moment: cam=0..5 picks the camera, t=seconds runs
// the scene to that time and holds it, and az, d and h fix a close camera's angle (radians),
// distance and height (metres).
import "../style.css";
import "./proof.css";
import { AthleteModel } from "../render/athlete";
import { PLAIN } from "../render/people";
import { createQuality, updateQuality } from "../render/quality";
import { StreetModel } from "../render/street";
import { DebugOverlay, type DebugSample } from "../ui/debug";
import { Splash } from "../ui/splash";
import { Stage } from "./stage";

const host = document.getElementById("app") as HTMLElement;
const params = new URLSearchParams(window.location.search);
const number = (key: string): number | null => {
  const raw = params.get(key);
  if (raw === null || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
};

const ATHLETE_CHOICES = [6, 3, 1];
const freezeAt = number("t");
const orbit = { angle: number("az"), distance: number("d"), height: number("h") };

let cameraIndex = Math.max(0, Math.floor(number("cam") ?? 0));
let athleteChoice = 0;
let crowdChoice = 0;

const bar = document.createElement("div");
bar.className = "proof-bar";
const title = document.createElement("div");
title.className = "proof-title";
title.textContent = "Athlete proof";
const buttons = document.createElement("div");
buttons.className = "proof-buttons";
const button = (onTap: () => void): HTMLButtonElement => {
  const b = document.createElement("button");
  b.type = "button";
  b.addEventListener("click", onTap);
  buttons.append(b);
  return b;
};
const cameraButton = button(() => {
  if (!stage) return;
  cameraIndex = (cameraIndex + 1) % stage.cameraNames.length;
  stage.setCamera(cameraIndex);
  label();
});
const athleteButton = button(() => {
  athleteChoice = (athleteChoice + 1) % ATHLETE_CHOICES.length;
  stage?.setAthletes(athletes());
  label();
});
const crowdButton = button(() => {
  crowdChoice = (crowdChoice + 1) % 3;
  stage?.setCrowd(crowd());
  label();
});
const notice = document.createElement("div");
notice.className = "proof-notice";
bar.append(title, buttons);
host.append(bar, notice);

const athletes = (): number => ATHLETE_CHOICES[athleteChoice] ?? 6;
const crowd = (): number => {
  const full = stage?.crowdCapacity ?? 0;
  return crowdChoice === 0 ? full : crowdChoice === 1 ? Math.round(full / 2) : 0;
};
function label(): void {
  cameraButton.textContent = `Camera: ${stage?.cameraNames[cameraIndex] ?? ""}`;
  athleteButton.textContent = `Athletes: ${athletes()}`;
  crowdButton.textContent = `Crowd: ${crowd()}`;
}
function say(text: string | null): void {
  notice.textContent = text ?? "";
  notice.hidden = text === null;
}

const quality = createQuality(window.devicePixelRatio || 1);
const debug = params.get("debug") === "0" ? null : new DebugOverlay(host, 0, () => stage?.simulateContextLoss(), false);
const sample: DebugSample = { calls: 0, triangles: 0, pixelRatio: quality.pixelRatio, width: 0, height: 0, tick: 0, gpu: "" };

let model: AthleteModel | null = null;
let court: StreetModel | null = null;
let stage: Stage | null = null;
let running = false;
let rafId = 0;
let lastTime = -1;
let rebuildTimer = 0;

function frame(now: number): void {
  if (!running || !stage) return;
  rafId = requestAnimationFrame(frame);
  const frameMs = lastTime < 0 ? 1000 / 60 : now - lastTime;
  lastTime = now;
  stage.update(freezeAt === null ? Math.min(frameMs, 100) / 1000 : 0);
  stage.render();
  if (updateQuality(quality, frameMs)) stage.setPixelRatio(quality.pixelRatio);
  if (debug) {
    sample.calls = stage.stats.calls;
    sample.triangles = stage.stats.triangles;
    sample.pixelRatio = quality.pixelRatio;
    sample.width = stage.stats.width;
    sample.height = stage.stats.height;
    sample.tick = stage.steps;
    sample.gpu = stage.gpu;
    debug.frame(frameMs, sample);
  }
}

function start(): void {
  if (running || !stage || document.hidden) return;
  running = true;
  lastTime = -1;
  rafId = requestAnimationFrame(frame);
}

function stop(): void {
  running = false;
  cancelAnimationFrame(rafId);
}

function build(): boolean {
  if (!model) return false;
  try {
    stage = new Stage(
      host,
      model,
      quality.pixelRatio,
      {
        onContextLost: () => {
          stop();
          say("Restoring graphics");
          window.clearTimeout(rebuildTimer);
          rebuildTimer = window.setTimeout(rebuild, 3000);
        },
        onContextRestored: () => {
          window.clearTimeout(rebuildTimer);
          rebuild();
        },
      },
      { camera: cameraIndex, athletes: athletes(), crowd: crowdChoice === 0 ? null : crowd(), orbit },
      court,
    );
    // Held at one moment: run there in small steps, so every ball is where it would be.
    if (freezeAt !== null) for (let t = 0; t < freezeAt; t += 1 / 60) stage.update(1 / 60);
    label();
    return true;
  } catch (err) {
    console.error(err);
    stage = null;
    return false;
  }
}

function rebuild(): void {
  stop();
  stage?.dispose();
  stage = null;
  if (build()) {
    say(null);
    start();
  } else {
    say("Graphics stopped. Retrying");
    rebuildTimer = window.setTimeout(rebuild, 2000);
  }
}

document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
window.addEventListener("pagehide", stop);
window.addEventListener("pageshow", start);
const onResize = () => stage?.resize();
window.addEventListener("resize", onResize);
window.visualViewport?.addEventListener("resize", onResize);

// A handle for poking at the scene from the console while developing. Not in the built game.
if (import.meta.env.DEV) Object.defineProperty(window, "proofStage", { get: () => stage });

new Splash(document.getElementById("splash"), 1, 0).leave();
label();
say("Loading athletes");
// The athletes are what this page is for. The court is where they stand: without it they
// still show, on the plain painted court.
const street = StreetModel.load().catch((err: unknown) => {
  console.error(err);
  return null;
});
Promise.all([AthleteModel.load([PLAIN.head]), street]).then(
  ([loaded, place]) => {
    model = loaded;
    court = place;
    rebuild();
  },
  (err: unknown) => {
    console.error(err);
    say("The athlete file did not load");
  },
);
