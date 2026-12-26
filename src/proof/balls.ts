// The balls that stars open, each of them in the game's own surface with the logo to the front, taken in
// the picture booth. Opened with ?proof=balls&take while developing, and in no build. The pictures go to
// tools/art/looks.py, which finishes them for public/brand.
import { LOOKS } from "../goals/looks";
import { clearPage, pinUp, send, shootBall, taking } from "./booth";

/** Pixels each way: they are brought down from this, so that every edge is smooth. */
const SIZE = 1024;
const say = clearPage();
for (const { id, name, paint } of LOOKS) {
  const picture = await shootBall(paint, SIZE);
  pinUp(picture, name);
  if (taking) say(await send(id, picture).then(() => `${id} is taken`, () => `${id}: nobody took it. Start tools/art/looks.py first.`));
}
document.body.dataset["done"] = "yes";
