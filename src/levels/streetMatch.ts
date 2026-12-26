// The street court as a match sees it. A match is watched from both ends, so the sun stands
// off to one side of the court and not behind one basket: both baskets, and both teams, get
// the same light whichever way the camera faces. The sky gives more, so that what faces the
// camera is never left in the dark.
//
// The street's own light is worked out from the sun here by tools/art/street_set.py and kept in
// pictures, so after moving it run `npm run art:street`. The
// bounce is not part of that: it lights only the players, the ball and the baskets, and is
// set by eye so that the side of a player the sun does not reach can still be read.
import { level1 } from "./level1";
import type { LevelConfig } from "./types";

export const streetMatch: LevelConfig = {
  ...level1,
  light: {
    ...level1.light,
    sunFrom: [-9, 7.5, 4],
    sunIntensity: 2.7,
    hemiIntensity: 1.55,
    bounce: "#ffd9bd",
    bounceIntensity: 1.1,
    // The street has air of its own (src/render/streetLight.ts). This is for what stands on the court, and none of that is far away.
    fogNear: 400,
    fogFar: 2000,
  },
};
