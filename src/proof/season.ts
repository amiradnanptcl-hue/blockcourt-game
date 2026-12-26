// A picture of every look on a season's track, taken in the picture booth: the balls by themselves, and the
// shoes, the kits and the celebrations on the game's own players. Opened with ?proof=season&take while
// developing, and in no build. The pictures go to tools/art/season.py, which packs them for public/brand.
import { DEFAULT_CLUBS } from "../levels/teams";
import { headsOf, lineupsOf } from "../render/people";
import { ballOf, dressFor, NOTHING } from "../season/looks";
import { type Stop, TRACKS } from "../season/track";
import { clearPage, openBooth, pinUp, send, shoot, shootBall, taking } from "./booth";
import type { Figure, Lamp, Shot } from "./cardShots";

const SIZE = 1024;
/** Warm from the front, with the game's pink and its teal behind to cut everybody out of the plate they stand on. */
const LAMPS: Lamp[] = [
  { from: [-1.2, 1.7, 3.4], colour: "#fff1de", power: 3.7, shadow: true },
  { from: [-3.2, 1.4, -2.4], colour: "#ff3fa6", power: 5 },
  { from: [3.2, 1.6, -2.4], colour: "#3ff0ff", power: 5 },
];
const SKY: Shot["sky"] = ["#c4baff", "#8a4ab0", 1.6];

type Look = Pick<Shot, "eye" | "to" | "lens"> & { figure: Omit<Figure, "team"> };

/** Down at the feet, from the side they step to. */
const FEET: Look = { eye: [0.5, 0.42, 1.55], to: [0.02, 0.135, 0.04], lens: 17, figure: { place: 1, clip: "stand", at: 0.4, x: 0, z: 0, turn: 0.95 } };
/** From the hips to the crown of the head. */
const FULL: Look = { eye: [0, 1.48, 4.6], to: [0.02, 1.46, 0], lens: 13.2, figure: { place: 0, clip: "stand", at: 0.5, trunk: "hips", trunkAt: 0.5, x: 0, z: 0, turn: 0.3, face: [0, 1.5, 4.6] } };
const DOES = (at: number, place: number, wide = 1, turn = 0.12): Look => ({ eye: [0, 1.55, 5.2], to: [0, 1.52, 0], lens: 10.8 * wide, figure: { place, clip: "", at, x: 0, z: 0, turn } });
/** Each at the height of what is done. */
const JOYS: Readonly<Record<string, Look>> = { salute: DOES(0.95, 2), dustoff: DOES(1, 1), wings: DOES(1.05, 3, 1.62), crown: DOES(1.05, 4, 1.18) };

function shotOf(stop: Stop): Shot {
  const { figure, ...lens } = stop.kind === "shoes" ? FEET : stop.kind === "kit" ? FULL : (JOYS[stop.id] ?? FULL);
  return { wide: SIZE, high: SIZE, ...lens, lamps: LAMPS, sky: SKY, figures: [{ team: 0, ...figure, clip: figure.clip || stop.id }] };
}

const say = clearPage();
const model = await openBooth(headsOf(DEFAULT_CLUBS, 5));
for (const stop of TRACKS.flat()) {
  const ball = ballOf(stop.id);
  const wear = stop.kind === "ball" ? NOTHING : { ...NOTHING, [stop.kind]: stop.id };
  const picture = ball ? await shootBall(ball.paint, SIZE) : await shoot(model, shotOf(stop), lineupsOf(DEFAULT_CLUBS, 5, 0, dressFor(DEFAULT_CLUBS[0], wear)));
  pinUp(picture, stop.name);
  if (taking) say(await send(stop.id, picture).then(() => `${stop.id} is taken`, () => `${stop.id}: nobody took it. Start tools/art/season.py first.`));
}
document.body.dataset["done"] = "yes";
