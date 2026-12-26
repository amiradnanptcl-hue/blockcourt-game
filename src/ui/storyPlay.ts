// The first scene of the guide: a phone, two thumbs, and one shot of a real match in it. What is on the phone was
// taken of the game itself, step by step (tools/art/story.py). It goes at the pace it was played at.
import { Grade } from "../sim/shot";
import { BALL_FILE, HAND_FILE, SHOOT_FILE, STORY_FILES } from "./brand";
import { type Cues, OUT, POP } from "./cues";
import { LABELS, RELEASES } from "./labels";
import { type Draw, GROW, img, SHOWN } from "./storyParts";
import { SHOT } from "./storyShot";

/** He bounces the ball where he stands for so many bounces, while the page is read, and then the shot begins. */
const BOUNCES = 3;
/** Seconds from the beginning of the scene to the first picture of the shot. */
const SHIFT = (BOUNCES - 1) * SHOT.runs[0];
const RUNS = SHOT.runs[0] + SHIFT;
const STOPS = SHOT.runs[1] + SHIFT;
const HOLDS = SHOT.holds + SHIFT;
const LETS_GO = SHOT.gone + SHIFT;
const PERFECT = RELEASES[Grade.Perfect];
const IN = SHOT.scored + 6 * SHOT.net.every + SHIFT;

/** One picture after the other of a sheet, each at its second and until the next one's. */
function flip(cues: Cues, sheet: Element, at: readonly (readonly [second: number, picture: number])[], across: number, down: number): void {
  const [first = 0] = at[0] ?? [];
  const last = at.at(-1)?.[0] ?? 0;
  cues.move(
    sheet,
    at.map(([second, k]) => ({ transform: `translate(${(-100 * (k % across)) / across}%, ${(-100 * Math.floor(k / across)) / down}%)`, offset: (second - first) / (last - first), easing: "steps(1, end)" })),
    first,
    last - first,
    "linear",
  );
}

/** Places on the glass, in hundredths of it, for something this wide and high: one after the other, with the way between. */
function along(cues: Cues, el: string, places: readonly (readonly [second: number, x: number, y: number, more?: string])[], wide: number, high: number): void {
  const first = places[0]?.[0] ?? 0;
  const lasts = (places.at(-1)?.[0] ?? 0) - first;
  cues.move(el, places.map(([second, x, y, more = ""]) => ({ transform: `translate(${((100 * x) / wide).toFixed(2)}%, ${((100 * y) / high).toFixed(2)}%)${more}`, offset: (second - first) / lasts })), first, lasts, "linear");
}

/** The arc beside the shooter, as render/meter.ts draws it: this far round either side of level, and this far out. */
const SPAN = 0.98;
const REACH = 62;
const turned = (share: number): number => SPAN * (2 * share - 1);
const point = (angle: number, out = REACH): string => `${(out * Math.cos(angle)).toFixed(2)} ${(-out * Math.sin(angle)).toFixed(2)}`;
const arc = (from: number, to: number, cls: string, more = ""): string => `<path class="${cls}" d="M${point(turned(from))}A${REACH} ${REACH} 0 0 0 ${point(turned(to))}" ${more}/>`;

const meter = (): string => {
  const { ideal, perfect, good } = SHOT.meter;
  return `<svg class="st-meter" data-p="meter" viewBox="26 -62 52 124">${arc(0, 1, "is-edge")}${arc(0, 1, "is-way")}${arc(ideal - good, ideal + good, "is-good")}${arc(0, 1, "is-fill", 'data-p="fill" pathLength="1"')}${arc(0, ideal, "is-lit", 'data-p="lit"')}<g class="is-gate" data-p="gate">${arc(ideal - perfect, ideal + perfect, "is-rim")}${arc(ideal - perfect, ideal + perfect, "is-gold")}</g><g data-p="needle"><path class="is-rim" d="M52.6 0H71.4"/><path class="is-needle" d="M53.4 0H70.6"/></g></svg>`;
};

const hand = (name: string, cls: string): string => `<i class="st-hand ${cls}" data-p="${name}">${img(HAND_FILE)}</i>`;

export const play: Draw = (cues, _, heard) => {
  const { man, net, track, flight } = SHOT;
  cues.stage.innerHTML = `<div class="st-phone" data-p="phone"><div class="st-glass"><div class="st-view" data-p="view">
    <i class="st-place"></i><i class="st-place is-up" data-p="up"></i><i class="st-place is-up is-again" data-p="again"></i>
    <i class="st-cut is-net" data-p="net" style="left:${net.at[0]}%;top:${net.at[1]}%;width:${net.size[0]}%;height:${net.size[1]}%">${img(STORY_FILES.net)}</i>
    <i class="st-man" data-p="man" style="width:${man.size[0]}%;height:${man.size[1]}%"><i class="st-floor" data-p="floor"></i><i class="st-cut">${img(STORY_FILES.man)}</i></i>
    <i class="st-flies" data-p="flies" style="width:${flight[0][3]}%">${img(BALL_FILE)}</i></div>
    <div class="st-board" data-p="board"><b><span data-p="mine"></span></b><b>0</b></div>${meter()}
    <b class="lit st-call" data-p="perfect" data-text="${PERFECT}"><em>${PERFECT}</em></b><b class="lit st-call is-two" data-p="two" data-text="+2"><em>+2</em></b>
    <i class="st-stick" data-p="stick"><i data-p="knob"></i></i><i class="st-main" data-p="main">${img(SHOOT_FILE)}<b>${LABELS.shoot}</b></i></div>
    <i class="st-press is-left" data-p="press"></i><i class="st-press" data-p="press"></i>${hand("left", "is-left")}${hand("right", "")}</div>`;
  cues.move("phone", [{ opacity: 0, transform: "translateY(46%) rotate(7deg)" }, { opacity: 1, transform: "none" }], 0, 0.62, "cubic-bezier(0.2, 1.2, 0.3, 1)");

  // The captain: the first bounce over and over, and then the shot as it was.
  const one = track.filter(([second]) => second < SHOT.runs[0] - 0.01);
  const pictures: [number, number][] = [];
  for (let bounce = 0; bounce < BOUNCES - 1; bounce++) one.forEach(([second], k) => pictures.push([second + bounce * SHOT.runs[0], k]));
  track.forEach(([second], k) => pictures.push([second + SHIFT, k]));
  const strip = (name: string): Element => cues.part(name).querySelector("img") as Element;
  flip(cues, strip("man"), pictures, man.across, man.down);
  along(cues, "man", track.map(([second, x, y]) => [second + SHIFT, x, y]), man.size[0], man.size[1]);
  cues.move("floor", [{ transform: "none" }, { transform: "scale(0.77)" }], RUNS, STOPS - RUNS + 0.2, "ease-in-out");
  // The picture goes with him a little.
  cues.move("view", [{ transform: "none" }, { transform: "scale(1.12)" }], RUNS, IN - RUNS, "ease-in-out");

  // The left thumb.
  const left = "cubic-bezier(0.3, 1.2, 0.4, 1)";
  const PUSH = "translate(6%, -13%)";
  cues.move("left", [{ opacity: 0, transform: "translate(-60%, 60%)" }, { opacity: 1, transform: "none" }], 0.75, 0.5, OUT);
  cues.move("left", [{ transform: "none" }, { transform: PUSH }], RUNS - 0.12, 0.16, left);
  cues.move("knob", [{ transform: "none" }, { transform: "translate(17%, -62%)" }], RUNS - 0.12, 0.16, left);
  cues.move("left", [{ transform: PUSH }, { transform: "none" }], STOPS - 0.02, 0.16, left);
  cues.move("knob", [{ transform: "translate(17%, -62%)" }, { transform: "none" }], STOPS - 0.02, 0.16, left);
  // And the right one, which holds the ball and lets it go.
  const DOWN = "scale(0.92)";
  cues.move("right", [{ opacity: 0, transform: "translate(60%, 60%)" }, { opacity: 1, transform: "translate(12%, 9%)" }], 1.05, 0.5, OUT);
  cues.move("right", [{ transform: "translate(12%, 9%)" }, { transform: DOWN }], HOLDS - 0.14, 0.14, "ease-in");
  cues.move("right", [{ transform: DOWN }, { transform: "translate(12%, 9%)" }], LETS_GO, 0.2, OUT);
  cues.move("main", [{ transform: "none" }, { transform: "scale(0.88)" }], HOLDS - 0.03, 0.08, "ease-out");
  cues.move("main", [{ transform: "scale(0.88)" }, { transform: "none" }], LETS_GO, 0.3, POP);
  cues.parts("press").forEach((el, k) => cues.move(el, [{ opacity: 1, transform: "scale(0.24)" }, { opacity: 0, transform: "none" }], k === 0 ? RUNS - 0.1 : HOLDS, 0.5, "cubic-bezier(0.1, 0.7, 0.3, 1)"));

  // The meter fills for as long as the ball is held. In the gold it is let go.
  const full = LETS_GO - HOLDS;
  const { ideal } = SHOT.meter;
  const round = (share: number): string => `rotate(${((-turned(share) * 180) / Math.PI).toFixed(1)}deg)`;
  cues.move("meter", [{ opacity: 0, transform: "translateX(-24%) scale(0.8)" }, { opacity: 1, transform: "none" }], HOLDS, 0.16, OUT);
  cues.move("fill", [{ strokeDashoffset: "1" }, { strokeDashoffset: String(1 - ideal) }], HOLDS, full, "linear");
  cues.move("needle", [{ transform: round(0) }, { transform: round(ideal) }], HOLDS, full, "linear");
  cues.move("lit", SHOWN, LETS_GO - 0.05, 0.05, "linear");
  cues.move("gate", [{ transform: "none" }, { transform: "scale(1.06)" }], LETS_GO - 0.05, 0.08, "ease-out");
  cues.move("meter", [{ opacity: 1 }, { opacity: 0 }], LETS_GO + 0.75, 0.25, "linear");
  cues.move("perfect", [{ opacity: 0, transform: "scale(0.4)" }, { opacity: 1, transform: "scale(1.12)", offset: 0.5 }, { opacity: 1, transform: "none" }], LETS_GO, 0.3, "ease-out");
  cues.move("perfect", [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-40%)" }], IN - 0.12, 0.14, "ease-in");

  // The ball is by itself from his hands to the ring, and there it is in the pictures of the net.
  const wide = flight[0][3];
  const high = wide * SHOT.shape;
  along(cues, "flies", flight.map(([second, x, y, size], k) => [second + SHIFT, x - wide / 2, y - high / 2, ` scale(${(size / wide).toFixed(3)}) rotate(${-34 * k}deg)`]), wide, high);
  const over = (flight.at(-1)?.[0] ?? 0) + SHIFT;
  cues.move("flies", [{ opacity: 0 }, { opacity: 1 }], LETS_GO, 0.01, "linear");
  cues.move("flies", [{ opacity: 1 }, { opacity: 0 }], over, 0.01, "linear");
  const nets = Array.from({ length: net.count }, (_n, k): [number, number] => [SHOT.scored + SHIFT + k * net.every, k]);
  cues.move("net", SHOWN, SHOT.scored + SHIFT, 0.01, "linear");
  flip(cues, strip("net"), nets, net.count, 1);

  // Two points, and everybody is up.
  cues.move("two", GROW, IN, 0.36, POP);
  const [none, two] = [document.createElement("i"), document.createElement("i")];
  none.textContent = "0";
  two.textContent = "2";
  cues.part("mine").append(none, two);
  cues.move(none, [{ opacity: 1 }, { opacity: 0 }], IN, 0.01, "linear");
  cues.move(two, [{ opacity: 0, transform: "scale(2)" }, { opacity: 1, transform: "none" }], IN, 0.3, POP);
  cues.move("up", SHOWN, IN + 0.06, 0.14, "linear");
  cues.sway("again", [{ opacity: 0, easing: "steps(1, end)" }, { opacity: 0, offset: 0.5, easing: "steps(1, end)" }, { opacity: 1 }], 0.44, IN + 0.24);

  for (let bounce = 1; bounce <= BOUNCES; bounce++) cues.say(bounce * SHOT.runs[0] - 0.02, () => heard("land"));
  cues.say(HOLDS, () => heard("tick"));
  cues.say(LETS_GO, () => heard("open", 3));
  cues.say(IN, () => heard("swish"));
  cues.say(IN + 0.1, () => heard("cheer"));
};
