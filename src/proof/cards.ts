// The two big cards of the home screen, taken in the picture booth. Opened with ?proof=cards&take
// while developing, and in no build. The pictures go to tools/art/cards.py, which finishes them for
// public/brand.
import { DEFAULT_CLUBS } from "../levels/teams";
import { headsOf, lineupsOf } from "../render/people";
import { canvas, clearPage, openBooth, send, shoot, taking } from "./booth";
import { type Shot, SHOTS } from "./cardShots";

canvas.style.cssText = "width:100%;height:auto;background:#3a2a7a";
const say = clearPage(canvas);
const sides = lineupsOf(DEFAULT_CLUBS, 5, 0);
const model = await openBooth(headsOf(DEFAULT_CLUBS, 5));
const booth = {
  model,
  shoot: (shot: Shot) => shoot(model, shot, sides),
  /** Takes a picture and hands it over. Without a `shot`, the one of that name that the cards use. */
  take: async (name: string, shot = SHOTS[name]): Promise<string> => {
    if (!shot) throw new Error(`No shot called ${name}`);
    const picture = await shoot(model, shot, sides);
    await send(name, picture);
    return `${name}: ${shot.wide} x ${shot.high}, ${Math.round(picture.size / 1024)} KB`;
  },
};
Object.assign(window, { booth });
if (taking) {
  for (const name of Object.keys(SHOTS)) {
    say(await booth.take(name).catch(() => `${name}: nobody took it. Start tools/art/cards.py first.`));
  }
}
document.body.dataset["done"] = "yes";
