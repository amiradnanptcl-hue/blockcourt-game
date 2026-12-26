// What players are called on the tables. Nobody types a name, so nobody can put a rude one there, and nobody
// has to be asked for theirs: it is worked out from who they are, and somebody who does not care for it gets
// another one. No animal is the name of a team in a real league, or an insult in one of the languages
// that this is played in.
import { createRng, nextU32 } from "../../src/sim/rng";

export const ADJECTIVES = [
  "Agile", "Amber", "Azure", "Bold", "Brave", "Breezy", "Bright", "Calm", "Clever", "Cosmic", "Crimson", "Daring",
  "Dashing", "Eager", "Gentle", "Golden", "Grand", "Happy", "Humble", "Jolly", "Keen", "Lively", "Loyal", "Lucky",
  "Lunar", "Merry", "Mighty", "Nimble", "Noble", "Plucky", "Polar", "Proud", "Quick", "Rapid", "Royal", "Scarlet",
  "Sharp", "Silver", "Smooth", "Solar", "Starry", "Steady", "Stellar", "Sunny", "Swift", "Tidal", "Violet", "Zippy",
] as const;

export const ANIMALS = [
  "Antelope", "Badger", "Bison", "Caracal", "Cheetah", "Condor", "Crane", "Dolphin", "Eagle", "Elephant", "Elk", "Falcon",
  "Finch", "Firefly", "Gazelle", "Gecko", "Giraffe", "Heron", "Ibex", "Impala", "Jaguar", "Kangaroo", "Kestrel", "Koala",
  "Leopard", "Lion", "Macaw", "Manta", "Markhor", "Marlin", "Meerkat", "Moose", "Mustang", "Narwhal", "Ocelot", "Orca",
  "Oryx", "Osprey", "Otter", "Panda", "Panther", "Parrot", "Penguin", "Puffin", "Puma", "Stallion", "Tiger", "Zebra",
] as const;

/** Which name somebody goes by. `turn` counts how often they have asked for another one. */
export function nameOf(id: string, turn: number): string {
  let sum = 0x811c9dc5;
  for (const c of `${id}:${turn}`) sum = Math.imul(sum ^ c.charCodeAt(0), 0x01000193) >>> 0;
  const r = createRng(sum);
  const one = (words: readonly string[]): string => words[nextU32(r) % words.length] ?? "";
  return `${one(ADJECTIVES)} ${one(ANIMALS)} ${10 + (nextU32(r) % 90)}`;
}
