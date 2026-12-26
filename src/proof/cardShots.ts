// What stands where in the pictures on the home screen's two big cards, and how each is lit. Places
// are in metres: x to the right of the picture, y up, z towards whoever is looking. Turns are in
// radians, and at none a player faces the camera.
import type { Hand } from "../render/athlete";

export interface Figure {
  /** 0 is the home side. */
  team: 0 | 1;
  place: number;
  clip: string;
  /** Seconds into the clip. */
  at: number;
  /** Another clip for all above the waist. */
  trunk?: string;
  trunkAt?: number;
  x: number;
  y?: number;
  z: number;
  turn: number;
  /** Turns of the back, then of the neck and head once the face is where it should be: round, and forwards. */
  twist?: number;
  bend?: number;
  /** A point the face is brought round to, and how much of the way. */
  face?: [number, number, number];
  faceShare?: number;
  look?: number;
  nod?: number;
  size?: number;
  ball?: Hand | "both";
  spin?: [number, number, number];
}

export interface Lamp {
  from: [number, number, number];
  colour: string;
  power: number;
  shadow?: boolean;
}

export interface Shot {
  wide: number;
  high: number;
  figures: Figure[];
  eye: [number, number, number];
  to: [number, number, number];
  /** Degrees from the top of the picture to the bottom. */
  lens: number;
  roll?: number;
  lamps: Lamp[];
  /** Light from above, light from below, and how much. */
  sky: [string, string, number];
  fill?: [string, number];
}

/** Warm from the front, with a pink lamp and a teal one behind to cut everybody out from the card. */
const LAMPS: Lamp[] = [
  { from: [-1.2, 2.6, 3.4], colour: "#fff1de", power: 2.6, shadow: true },
  { from: [-3.2, 1.4, -2.4], colour: "#ff3fa6", power: 6 },
  { from: [3.2, 1.6, -2.4], colour: "#3ff0ff", power: 5.6 },
  { from: [0, 4, -2.5], colour: "#ffd08a", power: 2.4 },
];
const SKY: Shot["sky"] = ["#8f7bff", "#5a1f86", 1];
/** Four pixels for each one kept, three of which make one of the page's on a phone. */
const SIZE = { wide: 2400, high: 1756 };
const LENS: [number, number, number] = [0, 1.32, 5.6];

export const SHOTS: Record<string, Shot> = {
  // The home five, the captain in front with the ball, all looking down the lens.
  five: {
    ...SIZE,
    lens: 15.1,
    eye: [0, 1.18, 5.6],
    to: [0, 1.5, 0],
    lamps: LAMPS,
    sky: SKY,
    figures: [
      { team: 0, place: 0, clip: "pass", at: 0.02, x: 0, z: 1.15, turn: 0.12, face: LENS, ball: "both" },
      { team: 0, place: 1, clip: "stand", at: 0.5, trunk: "hips", trunkAt: 0.5, x: -0.6, z: 0.45, turn: 0.34, face: LENS },
      { team: 0, place: 2, clip: "stand", at: 1.5, x: 0.6, z: 0.45, turn: -0.44, face: LENS },
      { team: 0, place: 3, clip: "stand", at: 2.5, x: -1, z: -0.45, turn: 0.46, face: LENS },
      { team: 0, place: 4, clip: "stand", at: 0.9, x: 1, z: -0.45, turn: -0.46, face: LENS },
    ],
  },
  // Home against away, close enough to hear each other breathe.
  one: {
    ...SIZE,
    lens: 14.4,
    eye: [0, 1.48, 4.4],
    to: [0, 1.48, 0],
    roll: -0.03,
    lamps: LAMPS,
    sky: SKY,
    figures: [
      { team: 0, place: 0, clip: "pass", at: 0.06, x: -0.37, z: 0.1, turn: 0.84, face: [0.6, 1.8, 0.45], ball: "both" },
      { team: 1, place: 4, clip: "stand", at: 1.5, trunk: "hips", trunkAt: 0.4, x: 0.41, z: -0.12, turn: -0.84, face: [-0.6, 1.8, 0.45] },
    ],
  },
};
