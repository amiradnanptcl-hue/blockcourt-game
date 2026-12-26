// The pictures of the guide's first scene (ui/storyScenes.ts): the arena with nobody on its floor, the captain
// who runs and shoots, cut out of the picture step by step, and the basket as the ball goes through it. All of
// it is one shot of the real match, seen by the real picture through one camera that stands still. Opened with
// ?proof=story&take while developing, and in no build. It goes to tools/art/story.py, which packs it.
import { Color, type Object3D, type PerspectiveCamera, type Scene, Vector3 } from "three";
import { courtFor } from "../levels/courts";
import { teamLevels } from "../levels/fiveASide";
import { DEFAULT_CLUBS } from "../levels/teams";
import { AthleteModel } from "../render/athlete";
import { ArenaModel } from "../render/arena";
import { Cast } from "../render/cast";
import { MatchView } from "../render/matchView";
import { headsOf } from "../render/people";
import { BALL_RADIUS, RIM_HEIGHT, SIM_HZ } from "../sim/constants";
import { timing } from "../sim/finish";
import { packCommand } from "../sim/match/command";
import { HOOP_Z } from "../sim/match/court";
import { Match } from "../sim/match/match";
import { DRIBBLE_TICKS } from "../sim/match/tuning";
import { Act, BallMode, handBall, MatchPhase, type MatchState } from "../sim/match/state";
import { clearPage, pinUp, send, taking } from "./booth";

/** The whole picture, as wide and high as the glass of the phone that is drawn in the guide, and what is cut out of it. */
const WIDE = 460;
const HIGH = 794;
const MAN = { wide: 240, high: 420, foot: 0.95 };
const NET = { wide: 88, high: 132 };
/** Where the camera stands, what it looks at, and how much it sees from top to bottom. */
const EYE = [0.15, 3.3, -HOOP_Z + 17] as const;
const TO = [0.15, 1.2, -HOOP_Z] as const;
const LENS = 29.5;
/** So many steps go by between two pictures of the captain, and of the net. */
const EVERY = 8;
const NET_EVERY = 5;
/** Where he begins, in metres before the basket and to the side: in the middle, clear of the two thumbs. */
const START = { out: 8.1, across: -0.02 };
/** One bounce of the ball where he stands, which can be shown over and over. Then he runs, stops, and shoots. */
const STAND = DRIBBLE_TICKS;
const RUN = 88;
const STILL = 32;
/** So many steps are shown after the ball has left his hands: until he is down again. */
const AFTER = 52;
const NETS = 15;
/** The ball is drawn by itself until it is well inside the pictures of the net. */
const OVER = 2 * NET_EVERY;
/** What is behind the picture in the game, where the floor lets it through. */
const PAGE = "#0a1424";

/** To look at the whole shot as the game shows it, markers and meter and all. */
const whole = new URLSearchParams(window.location.search).has("whole");
const say = clearPage();
const host = document.createElement("div");
host.style.cssText = `position:relative;width:${WIDE}px;height:${HIGH}px;flex:none`;
document.getElementById("app")?.append(host);

const flat = document.createElement("canvas");
const pen = flat.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
flat.width = WIDE;
flat.height = HIGH;
const blob = (from: HTMLCanvasElement): Promise<Blob> => new Promise((done, failed) => from.toBlob((b) => (b ? done(b) : failed(new Error("No picture"))), "image/png"));

const heads = headsOf(DEFAULT_CLUBS, 5);
const [athletes, arena] = await Promise.all([AthleteModel.load(heads), ArenaModel.load()]);
const view = new MatchView(host, courtFor("arena", 5), 1, { onContextLost() {}, onContextRestored() {} }, DEFAULT_CLUBS, 0, 5, arena, athletes);
view.resize();
const scene = view["scene"] as Scene;
const camera = view["camera"] as PerspectiveCamera;
const cast = view["players"] as Cast;
const ball = view["ball"] as Object3D;

const rules = teamLevels(5)[1]?.rules;
if (!rules) throw new Error("No rules");
const match = new Match(5, { ...rules, skills: rules.skills.map((skill, slot) => (slot === 0 ? null : skill)) });
const s = match.state;

/** Everybody else is sent far away, step after step, so that nobody runs into the picture or puts a hand up. */
function alone(state: MatchState): void {
  state.players.forEach((p, i) => {
    if (i === 0) return;
    p.x = p.px = (i % 2 ? 1 : -1) * 6.4;
    p.z = p.pz = HOOP_Z - 1 - (i % 5) * 0.9;
    p.vx = p.vz = 0;
  });
}

function begin(): void {
  alone(s);
  const p = s.players[0];
  if (!p) return;
  p.x = p.px = START.across;
  p.z = p.pz = -(HOOP_Z - START.out);
  p.fx = 1;
  p.fz = 0;
  s.phase = MatchPhase.Live;
  s.offence = 0;
  s.shooter = s.passTo = s.foulBy = -1;
  s.shotClock = 14 * SIM_HZ;
  s.control[0] = 0;
  handBall(s, 0);
}

function step(command: number): void {
  match.setCommand(0, command);
  match.step();
  alone(s);
  for (let i = 0; i < match.events.count; i++) {
    const e = match.events.items[i];
    if (e) view.onEvent(e, s);
  }
  match.events.count = 0;
}

const spot = new Vector3();
/** Where a point of the court is on the picture, in pixels. */
function placed(x: number, y: number, z: number): [number, number] {
  spot.set(x, y, z).project(camera);
  return [((spot.x + 1) / 2) * WIDE, ((1 - spot.y) / 2) * HIGH];
}

/** Draws the match as it stands, and then once more through the camera that stands still. */
function draw(dt: number): void {
  view.render(s, 1, dt, 0, 0);
  camera.clearViewOffset();
  camera.fov = LENS;
  camera.aspect = WIDE / HIGH;
  camera.position.set(...EYE);
  camera.up.set(0, 1, 0);
  camera.lookAt(...TO);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}

const everything = scene.children.slice();
const shown = new Map<Object3D, boolean>();
/** Shows only what `keep` says yes to, until `again` is called. */
function only(keep: (o: Object3D) => boolean): void {
  for (const o of everything) {
    shown.set(o, o.visible);
    o.visible = o.visible && keep(o);
  }
}
function again(): void {
  for (const [o, was] of shown) o.visible = was;
  shown.clear();
}

const isLamp = (o: Object3D): boolean => (o as { isLight?: boolean }).isLight === true;
const behind = scene.background;
function against(colour: Color | null): Uint8ClampedArray {
  scene.background = colour ?? behind;
  view.renderer.render(scene, camera);
  pen.fillStyle = PAGE;
  pen.fillRect(0, 0, WIDE, HIGH);
  pen.drawImage(view.canvas, 0, 0, WIDE, HIGH);
  scene.background = behind;
  return pen.getImageData(0, 0, WIDE, HIGH).data;
}

/** The captain and the ball with nothing behind them. What a dark ground and a light one have in common is theirs. */
function cutOut(): ImageData {
  cast.group.children.forEach((o) => (o.visible = o === cast.athlete(0).root));
  only((o) => isLamp(o) || o === cast.group || o === ball);
  const dark = against(new Color(0, 0, 0)).slice();
  const light = against(new Color(1, 1, 1));
  again();
  const made = new ImageData(WIDE, HIGH);
  for (let i = 0; i < dark.length; i += 4) {
    let gap = 0;
    for (let c = 0; c < 3; c++) gap = Math.max(gap, (light[i + c] ?? 0) - (dark[i + c] ?? 0));
    const cover = 1 - gap / 255;
    for (let c = 0; c < 3; c++) made.data[i + c] = cover > 0 ? Math.min(255, (dark[i + c] ?? 0) / cover) : 0;
    made.data[i + 3] = Math.round(cover * 255);
  }
  return made;
}

const piece = document.createElement("canvas");
const knife = piece.getContext("2d") as CanvasRenderingContext2D;
async function cut(from: ImageData, x: number, y: number, wide: number, high: number): Promise<Blob> {
  piece.width = wide;
  piece.height = high;
  knife.putImageData(from, -x, -y);
  return blob(piece);
}

const hand = async (name: string, picture: Blob): Promise<void> => {
  if (!whole) pinUp(picture, name);
  if (taking) await send(name, picture).catch(() => say(`${name}: nobody took it. Start tools/art/story.py first.`));
};

const track: { at: number; corner: [number, number] }[] = [];
const flight: { at: number; to: [number, number]; size: number }[] = [];
let tick = 0;
let man = 0;
let gone = -1;
let net = 0;
let scored = -1;

const p = s.players[0];
if (!p) throw new Error("Nobody there");
const NONE = packCommand(0, 0, false, 0, 0);
const RUNS = packCommand(1, -7, false, 0, 0);
const HELD = packCommand(0, 0, true, 0, 0);
/** The step at which the ball is held. */
const last = STAND + RUN + STILL;

// The lights of the opening are over by then, and he has the ball in his dribble.
for (let i = 0; i < 150; i++) {
  for (let k = 0; k < 4; k++) step(NONE);
  if (i === 100) begin();
  draw(4 / SIM_HZ);
}
// The people in the seats stay as they are, so that every piece fits into the one picture.
const place = view["site"];
const asBefore = place.update;
place.update = () => {};
const extras = [view["markers"].group, view["effects"].group, view["meter"].mesh] as const;
const nobody = (): void => {
  for (const o of extras) o.visible = false;
  cast.group.visible = cast.mirror.visible = ball.visible = false;
};
const NET_AT = ((): [number, number] => {
  const [x, y] = placed(0, RIM_HEIGHT, -HOOP_Z);
  return [Math.round(x - NET.wide / 2), Math.round(y - NET.high * 0.42)];
})();

for (; tick < last + 900; tick++) {
  // The perfect moment, as the game itself has it.
  const holds = p.act === Act.Shoot && p.t < timing(p.kind).ideal;
  step(tick >= STAND && tick < STAND + RUN ? RUNS : tick >= last && gone < 0 && (tick === last || holds) ? HELD : NONE);
  draw(1 / SIM_HZ);
  if (whole && tick % 20 === 0) {
    against(null);
    pinUp(await blob(flat), `whole ${tick}`);
  }
  for (const o of extras) o.visible = false;
  if (gone < 0 && s.ballMode === BallMode.Shot) gone = tick;
  if (gone < 0 || tick < gone + AFTER) {
    if (tick % EVERY === 0) {
      const foot = placed(p.x, 0, p.z);
      const corner: [number, number] = [Math.round(foot[0] - MAN.wide / 2), Math.round(foot[1] - MAN.high * MAN.foot)];
      // From the moment it has left his hands the ball is drawn by itself.
      ball.visible = gone < 0;
      await hand(`man${String(man++).padStart(2, "0")}`, await cut(cutOut(), corner[0], corner[1], MAN.wide, MAN.high));
      ball.visible = true;
      track.push({ at: tick / SIM_HZ, corner });
    }
  }
  if (gone >= 0 && (scored < 0 || tick <= scored + OVER) && tick % 4 === 0) {
    const to = placed(s.ball.x, s.ball.y, s.ball.z);
    const edge = placed(s.ball.x + BALL_RADIUS, s.ball.y, s.ball.z);
    flight.push({ at: tick / SIM_HZ, to, size: 2 * (edge[0] - to[0]) });
  }
  if (gone >= 0 && s.ball.vy < 0 && s.ball.y < RIM_HEIGHT + 0.75) {
    if (scored < 0) scored = tick;
    if ((tick - scored) % NET_EVERY === 0 && net < NETS) {
      cast.group.visible = cast.mirror.visible = false;
      const piece = new ImageData(against(null).slice() as Uint8ClampedArray<ArrayBuffer>, WIDE, HIGH);
      cast.group.visible = cast.mirror.visible = true;
      await hand(`net${String(net++).padStart(2, "0")}`, await cut(piece, NET_AT[0], NET_AT[1], NET.wide, NET.high));
    }
  }
  if (net >= NETS) break;
}

// And the place itself, with nobody in it but the people in the seats: as they sat before it, and as they are after it.
nobody();
against(null);
await hand("arena0", await blob(flat));
place.update = asBefore;
for (const [name, steps] of [["arena1", 50], ["arena2", 26]] as const) {
  for (let i = 0; i < steps; i++) {
    step(NONE);
    draw(1 / SIM_HZ);
  }
  nobody();
  against(null);
  await hand(name, await blob(flat));
}
/** The meter as it stood: where the gold is on it, and how wide it is each way, in shares of the arc. */
const { ideal, auto } = timing(p.kind);
const meter = { ideal: ideal / auto, perfect: view["perfect"], good: view["good"] };
const seconds = (steps: number): number => steps / SIM_HZ;
const sheet = { wide: WIDE, high: HIGH, man: MAN, net: { ...NET, at: NET_AT, every: seconds(NET_EVERY) }, runs: [seconds(STAND), seconds(STAND + RUN)], holds: seconds(last), gone: seconds(gone), scored: seconds(scored), score: s.score.slice(), grade: s.last.grade, meter, track, flight };
await hand("data", new Blob([JSON.stringify(sheet)], { type: "application/json" }));
say(JSON.stringify({ ...sheet, track: track.length, flight: flight.length }));
document.body.dataset["done"] = "yes";
