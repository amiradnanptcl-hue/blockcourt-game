// A clip seen in a mirror: a slide to the right becomes a slide to the left, a right-handed
// dribble a left-handed one. The capture holds one side of most moves, so the other side is
// made here when the file loads, and costs nothing to download.
//
// Left and right bones are told apart by their names, which end in `_l` and `_r`. Their own
// axes need not mirror each other: only where they sit at rest has to. Every pose is taken as
// a turn away from rest in the body's own space, that turn is mirrored and handed to the bone
// on the other side.
import { AnimationClip, type KeyframeTrack, Matrix4, type Object3D, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack } from "three";
import type { Bounce, ClipInfo, Hand } from "./athlete";

/** The bone across the body from this one, or itself when it sits in the middle. */
export function opposite(name: string): string {
  if (name.endsWith("_l")) return `${name.slice(0, -2)}_r`;
  if (name.endsWith("_r")) return `${name.slice(0, -2)}_l`;
  return name;
}

interface Node {
  name: string;
  parent: number;
  across: number;
  /** At rest: its turn in its parent's space, and in the root's. */
  local: Quaternion;
  world: Quaternion;
  /** Where it is keyed in the clip, or null: four numbers a key. */
  turns: ArrayLike<number> | null;
  out: Float32Array | null;
}

/** Parents before children, with everything a mirror needs to know about the body at rest. */
function survey(root: Object3D): Node[] {
  const nodes: Node[] = [];
  const index = new Map<Object3D, number>();
  root.traverse((o) => {
    if (o === root) return;
    const parent = o.parent ? (index.get(o.parent) ?? -1) : -1;
    const world = o.quaternion.clone();
    const above = nodes[parent];
    if (above) world.premultiply(above.world);
    index.set(o, nodes.length);
    nodes.push({ name: o.name, parent, across: -1, local: o.quaternion.clone(), world, turns: null, out: null });
  });
  const byName = new Map(nodes.map((n, i) => [n.name, i] as const));
  nodes.forEach((n, i) => {
    n.across = byName.get(opposite(n.name)) ?? i;
  });
  return nodes;
}

const q = new Quaternion();
const p = new Vector3();
const inv = new Quaternion();

/**
 * `root` holds the skeleton at rest, and its left and right run along its own x. The clip it
 * returns shares nothing with the one it was given.
 */
export function mirrorClip(clip: AnimationClip, root: Object3D, name: string): AnimationClip {
  const nodes = survey(root);
  const byName = new Map(nodes.map((n, i) => [n.name, i] as const));
  const tracks: KeyframeTrack[] = [];
  let times: ArrayLike<number> | null = null;

  for (const track of clip.tracks) {
    const dot = track.name.lastIndexOf(".");
    const bone = track.name.slice(0, dot);
    const what = track.name.slice(dot + 1);
    const node = nodes[byName.get(bone) ?? -1];
    if (!node) throw new Error(`Clip ${clip.name} moves ${bone}, which the skeleton does not have`);
    if (what === "quaternion") {
      if (times && track.times.length !== times.length) throw new Error(`Clip ${clip.name} keys its bones at different times`);
      times = track.times;
      node.turns = track.values;
    } else if (what === "position") {
      // Where a bone sits is given in its parent's space. Take it to the root's, where left
      // and right are x, change sides, and bring it back.
      const above = nodes[node.parent];
      const frame = new Matrix4();
      for (let o: Object3D | null = root.getObjectByName(above?.name ?? "") ?? null; o && o !== root; o = o.parent) {
        o.updateMatrix();
        frame.premultiply(o.matrix);
      }
      const back = frame.clone().invert();
      const values = new Float32Array(track.values.length);
      for (let k = 0; k < values.length; k += 3) {
        p.fromArray(track.values, k).applyMatrix4(frame);
        p.x = -p.x;
        p.applyMatrix4(back).toArray(values, k);
      }
      tracks.push(new VectorKeyframeTrack(`${opposite(bone)}.position`, Array.from(track.times), Array.from(values)));
    } else throw new Error(`Clip ${clip.name} changes ${track.name}, which a mirror cannot handle`);
  }

  if (times) {
    const keys = times.length;
    for (const node of nodes) if (node.turns) node.out = new Float32Array(keys * 4);
    const was = nodes.map(() => new Quaternion());
    const now = nodes.map(() => new Quaternion());
    for (let k = 0; k < keys; k++) {
      // Where the clip has every bone, in the root's space.
      nodes.forEach((n, i) => {
        const w = was[i] as Quaternion;
        if (n.turns) w.fromArray(n.turns, k * 4);
        else w.copy(n.local);
        const above = was[n.parent];
        if (above) w.premultiply(above);
      });
      // Its turn away from rest, mirrored, becomes the turn away from rest of the bone across from it.
      nodes.forEach((n, i) => {
        q.copy(n.world).invert().premultiply(was[i] as Quaternion);
        q.set(q.x, -q.y, -q.z, q.w);
        const over = nodes[n.across] as Node;
        (now[n.across] as Quaternion).copy(over.world).premultiply(q);
      });
      nodes.forEach((n, i) => {
        if (!n.out) return;
        q.copy(now[i] as Quaternion);
        const above = now[n.parent];
        if (above) q.premultiply(inv.copy(above).invert());
        q.toArray(n.out, k * 4);
      });
    }
    for (const node of nodes) {
      if (node.out) tracks.push(new QuaternionKeyframeTrack(`${node.name}.quaternion`, Array.from(times), Array.from(node.out)));
    }
  }
  return new AnimationClip(name, clip.duration, tracks);
}

const otherHand = <T extends Hand | "both">(hand: T): T => (hand === "l" ? "r" : hand === "r" ? "l" : hand) as T;

/** What the clip's notes say, for the mirrored clip. */
export function mirrorInfo(info: ClipInfo): ClipInfo {
  const out: ClipInfo = {
    take: info.take,
    kind: info.kind,
    duration: info.duration,
    feet: { l: info.feet.r.map(([a, b]) => [a, b] as [number, number]), r: info.feet.l.map(([a, b]) => [a, b] as [number, number]) },
  };
  if (info.speed !== undefined) out.speed = info.speed;
  if (info.velocity) out.velocity = [-info.velocity[0], info.velocity[1]];
  if (info.travel) out.travel = [-info.travel[0], info.travel[1]];
  if (info.jump) out.jump = { ...info.jump };
  if (info.ball) {
    out.ball = {
      held: info.ball.held.map(([a, b, hand]) => [a, b, otherHand(hand)] as [number, number, Hand | "both"]),
      bounces: info.ball.bounces.map((bounce): Bounce => ({ ...bounce, hand: otherHand(bounce.hand), to_hand: otherHand(bounce.to_hand) })),
    };
    const release = info.ball.release;
    if (release) out.ball.release = { time: release.time, hand: otherHand(release.hand), from: [-release.from[0], release.from[1], release.from[2]] };
  }
  return out;
}
