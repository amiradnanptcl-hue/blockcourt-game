// Everything in the arena that never moves and gives no light of its own: the stands, the
// walls, the chairs, the table, the backs of the screens and the steel in the roof. It is one
// mesh in one draw call. Its light is worked out here once, corner by corner, from how the
// real thing is lit: the court is a bright floor under a bank of lamps, and what is near it
// catches its light while what is far away and high up is left in the dark.
import { BufferGeometry, Color, Float32BufferAttribute, Mesh, MeshBasicMaterial, Uint32BufferAttribute } from "three";
import { along, BOARDS, COURTSIDE, CUBE, type Deck, FLOOR_X, FLOOR_Z, hallLight, lengthAt, LOWER, outset, PIECES, type Place, RIBBON, ROOF, rowAt, UPPER, WALL_TOP } from "./arenaPlan";
import { paintRandom } from "./canvas";

type P = readonly [number, number, number];

const COLOURS = {
  carpet: new Color("#3d4048"),
  wall: new Color("#14304d"),
  stripe: new Color("#f8640f"),
  step: new Color("#5b6068"),
  riser: new Color("#33383f"),
  aisle: new Color("#9a9da2"),
  seat: new Color("#1c4470"),
  seatWarm: new Color("#c4541a"),
  chair: new Color("#20262e"),
  bench: new Color("#e2dfd6"),
  desk: new Color("#23272e"),
  steel: new Color("#3a414b"),
  back: new Color("#16191e"),
  suite: new Color("#ffc58a"),
  exit: new Color("#39d98a"),
};

class Builder {
  readonly at: number[] = [];
  readonly colour: number[] = [];
  readonly index: number[] = [];

  /** Corners anticlockwise from the front. `lit` is a light for each corner, or one for them all. */
  quad(a: P, b: P, c: P, d: P, colour: Color, lit: number | readonly [number, number, number, number]): void {
    const n = this.at.length / 3;
    const corners = [a, b, c, d];
    for (let i = 0; i < 4; i++) {
      const p = corners[i] as P;
      const l = typeof lit === "number" ? lit : (lit[i] as number);
      this.at.push(p[0], p[1], p[2]);
      this.colour.push(colour.r * l, colour.g * l, colour.b * l);
    }
    this.index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }

  /** A box square to the court, lit from the court's side and from above. Its underside is left out. */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, colour: Color, gain = 1): void {
    const x = (x0 + x1) / 2;
    const z = (z0 + z1) / 2;
    const out = outset(x, z);
    const side = (nx: number, nz: number): number => {
      const l = Math.hypot(x, z) || 1;
      return gain * hallLight(out, y1, 0, -(nx * x + nz * z) / l);
    };
    const top = gain * hallLight(out, y1, 1, 0.2);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], colour, top);
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], colour, side(0, 1));
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], colour, side(0, -1));
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], colour, side(1, 0));
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], colour, side(-1, 0));
  }

  mesh(): Mesh {
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(this.at, 3));
    g.setAttribute("color", new Float32BufferAttribute(this.colour, 3));
    g.setIndex(new Uint32BufferAttribute(this.index, 1));
    const mesh = new Mesh(g, new MeshBasicMaterial({ vertexColors: true }));
    mesh.name = "arena shell";
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
}

const at = (p: Place, y: number): P => [p.x, y, p.z];

/** Goes round the bowl in short straight steps, giving the places at each end of each. */
function round(step: number, each: (piece: number, u0: number, u1: number) => void): void {
  PIECES.forEach((piece, n) => {
    const parts = piece.length > 0 ? Math.max(piece.blocks, Math.round(piece.length / step)) : 8;
    for (let i = 0; i < parts; i++) each(n, i / parts, (i + 1) / parts);
  });
}

/** An upright band facing the court, `out` metres from the wall's line, from `y0` to `y1`. */
function band(b: Builder, out: number, y0: number, y1: number, colour: Color, low: number, high: number): void {
  round(6, (n, u0, u1) => {
    const piece = PIECES[n] as (typeof PIECES)[number];
    const p = along(piece, u0, out);
    const q = along(piece, u1, out);
    // Seen from the court, the way round the bowl runs from right to left.
    b.quad(at(q, y0), at(p, y0), at(p, y1), at(q, y1), colour, [low, low, high, high]);
  });
}

/** A level ring, seen from above, from `in_` to `out`. */
function ring(b: Builder, in_: number, out: number, y: number, colour: Color, near: number, far: number): void {
  round(6, (n, u0, u1) => {
    const piece = PIECES[n] as (typeof PIECES)[number];
    b.quad(at(along(piece, u1, in_), y), at(along(piece, u0, in_), y), at(along(piece, u0, out), y), at(along(piece, u1, out), y), colour, [near, near, far, far]);
  });
}

function buildDeck(b: Builder, deck: Deck, from: number): void {
  let below = from;
  for (let r = 0; r < deck.rows; r++) {
    const { out, y } = rowAt(deck, r);
    const face = hallLight(out, y, 0, 1);
    const tread = hallLight(out, y, 1, 0.15);
    band(b, out, below, y, COLOURS.riser, face * 0.6, face);
    ring(b, out, out + deck.tread, y, COLOURS.step, tread, tread * 0.45);
    // The seats, as one strip of backs a row: people cover nearly all of it.
    PIECES.forEach((piece) => {
      const length = lengthAt(piece, out + 0.66);
      const pad = 0.62 / length;
      for (let k = 0; k < piece.blocks; k++) {
        const parts = piece.length > 0 ? 1 : 4;
        // A few rows at the front of each block are in the brand's colour.
        const colour = r < 3 && deck === LOWER ? COLOURS.seatWarm : COLOURS.seat;
        for (let i = 0; i < parts; i++) {
          const a = k / piece.blocks + pad + ((1 / piece.blocks - 2 * pad) * i) / parts;
          const z = k / piece.blocks + pad + ((1 / piece.blocks - 2 * pad) * (i + 1)) / parts;
          const p = along(piece, a, out + 0.66);
          const q = along(piece, z, out + 0.66);
          b.quad(at(q, y + 0.36), at(p, y + 0.36), at(p, y + 0.84), at(q, y + 0.84), colour, [face * 0.7, face * 0.7, face * 1.15, face * 1.15]);
        }
        // The stairs down the edge of the block.
        const mid = k / piece.blocks;
        const p0 = along(piece, Math.max(0, mid - 0.45 / length), out);
        const p1 = along(piece, Math.min(1, mid + 0.45 / length), out);
        const q0 = along(piece, Math.max(0, mid - 0.45 / length), out + deck.tread);
        const q1 = along(piece, Math.min(1, mid + 0.45 / length), out + deck.tread);
        b.quad(at(p1, y + 0.015), at(p0, y + 0.015), at(q0, y + 0.015), at(q1, y + 0.015), COLOURS.aisle, tread * 0.9);
        const drop = (y - below) / 2;
        const s0 = along(piece, Math.max(0, mid - 0.45 / length), out - 0.32);
        const s1 = along(piece, Math.min(1, mid + 0.45 / length), out - 0.32);
        if (r > 0) {
          b.quad(at(s1, below + drop), at(s0, below + drop), at(p0, below + drop), at(p1, below + drop), COLOURS.aisle, tread * 0.8);
          b.quad(at(s1, below), at(s0, below), at(s0, below + drop), at(s1, below + drop), COLOURS.aisle, face * 0.6);
        }
      }
    });
    below = y;
  }
}

/** The boxes for guests between the decks: a ring of lit rooms, no two quite alike. */
function buildSuites(b: Builder, out: number, y0: number, y1: number): void {
  const rand = paintRandom(21);
  const dark = new Color("#0b0d11");
  round(2.6, (n, u0, u1) => {
    const piece = PIECES[n] as (typeof PIECES)[number];
    const lit = rand() < 0.86 ? 0.16 + 0.34 * rand() : 0.03;
    const w = (u1 - u0) * 0.06;
    const p = along(piece, u0 + w, out);
    const q = along(piece, u1 - w, out);
    b.quad(at(q, y0), at(p, y0), at(p, y1), at(q, y1), COLOURS.suite, [lit * 0.45, lit * 0.45, lit, lit]);
    // people at the glass, as dark shapes against the light
    for (let i = 0; i < 3; i++) {
      if (rand() < 0.35) continue;
      const u = u0 + w + (u1 - u0 - 2 * w) * (0.12 + 0.3 * i + 0.12 * rand());
      const half = (0.2 / 2.6) * (u1 - u0);
      const s = along(piece, u - half, out - 0.05);
      const t = along(piece, u + half, out - 0.05);
      const top = y0 + (y1 - y0) * (0.62 + 0.2 * rand());
      b.quad(at(t, y0), at(s, y0), at(s, top), at(t, top), dark, 1);
    }
  });
}

export function buildShell(): Mesh {
  const b = new Builder();

  // The floor between the wood and the stands.
  const lie = -0.004;
  round(6, (n, u0, u1) => {
    const piece = PIECES[n] as (typeof PIECES)[number];
    const p = along(piece, u0, 0);
    const q = along(piece, u1, 0);
    const edge = (o: Place): P => [Math.max(-FLOOR_X, Math.min(FLOOR_X, o.x)), lie, Math.max(-FLOOR_Z, Math.min(FLOOR_Z, o.z))];
    b.quad(edge(q), edge(p), at(p, lie), at(q, lie), COLOURS.carpet, [0.62, 0.62, 0.34, 0.34]);
  });

  // The wall in front of the first row, with its stripe.
  band(b, 0, 0, WALL_TOP - 0.16, COLOURS.wall, 0.34, 0.5);
  band(b, 0, WALL_TOP - 0.16, WALL_TOP - 0.04, COLOURS.stripe, 0.62, 0.62);
  band(b, 0, WALL_TOP - 0.04, WALL_TOP, COLOURS.wall, 0.4, 0.4);
  ring(b, 0, LOWER.front, WALL_TOP, COLOURS.step, 0.35, 0.2);

  buildDeck(b, LOWER, LOWER.base - 0.2);
  const last = rowAt(LOWER, LOWER.rows - 1);
  const back = last.out + LOWER.tread;
  // Behind the last row: a dark wall, the guest boxes over it, then the front of the upper deck.
  const dim = hallLight(back, last.y, 0, 1);
  band(b, back + 0.6, last.y, last.y + 1.5, COLOURS.back, dim * 1.4, dim);
  ring(b, back, back + 0.6, last.y, COLOURS.step, dim, dim * 0.5);
  buildSuites(b, back + 0.55, last.y + 1.5, RIBBON.low - 0.25);
  ring(b, UPPER.front, back + 0.6, RIBBON.low, COLOURS.back, dim, dim);
  band(b, UPPER.front, RIBBON.low - 0.1, UPPER.base + 0.35, COLOURS.back, dim * 1.6, dim * 1.6);
  buildDeck(b, UPPER, UPPER.base - 0.2);
  // The way out, a green sign over each stair at the back.
  const top = rowAt(UPPER, UPPER.rows - 1);
  band(b, top.out + UPPER.tread, top.y, ROOF, COLOURS.back, 0.05, 0.02);
  for (const piece of PIECES) {
    for (let k = 0; k < piece.blocks; k++) {
      const length = lengthAt(piece, top.out);
      const u = k / piece.blocks;
      const p = along(piece, Math.min(1, u + 0.45 / length), top.out + UPPER.tread - 0.05);
      const q = along(piece, Math.max(0, u - 0.45 / length), top.out + UPPER.tread - 0.05);
      b.quad(at(p, top.y + 2.5), at(q, top.y + 2.5), at(q, top.y + 2.8), at(p, top.y + 2.8), COLOURS.exit, 0.7);
    }
  }

  // Steel in the roof: long beams both ways, just lighter than the dark behind them.
  for (let i = -4; i <= 4; i++) b.box(-26, 26, ROOF - 1.9, ROOF - 1.5, i * 7.5 - 0.15, i * 7.5 + 0.15, COLOURS.steel, 1.2);
  for (const x of [-16, -5.4, 5.4, 16]) b.box(x - 0.15, x + 0.15, ROOF - 2.3, ROOF - 1.9, -36, 36, COLOURS.steel, 1.2);

  // The screens' own backs and frames. Their faces are lit and are drawn elsewhere (arenaScreens.ts).
  for (const board of BOARDS) {
    const [ax, az] = board.from;
    const [bx, bz] = board.to;
    const deep = 0.16;
    const sx = Math.abs(ax - bx) < 0.01 ? Math.sign(ax) : 0;
    const sz = Math.abs(az - bz) < 0.01 ? Math.sign(az) : 0;
    b.box(
      Math.min(ax, bx) + (sx > 0 ? 0.012 : sx < 0 ? -deep : 0),
      Math.max(ax, bx) + (sx > 0 ? deep : sx < 0 ? -0.012 : 0),
      0,
      board.height + 0.03,
      Math.min(az, bz) + (sz > 0 ? 0.012 : sz < 0 ? -deep : 0),
      Math.max(az, bz) + (sz > 0 ? deep : sz < 0 ? -0.012 : 0),
      COLOURS.back,
      1,
    );
  }
  // The table: a top behind its screen, with a few monitors on it.
  const table = BOARDS[5];
  if (table) {
    const x = table.from[0];
    const half = Math.abs(table.from[1]);
    b.box(x - 0.75, x - 0.1, 0.72, 0.78, -half, half, COLOURS.desk, 1.3);
    for (let i = 0; i < 7; i++) {
      const z = (i - 3) * 1.2;
      b.box(x - 0.5, x - 0.44, 0.95, 1.22, z - 0.24, z + 0.24, COLOURS.back, 1.2);
    }
  }
  for (const c of COURTSIDE) {
    const colour = c.who === "fan" ? COLOURS.chair : c.who === "team" ? COLOURS.bench : COLOURS.chair;
    const w = 0.23;
    const bx = -Math.sin(c.facing);
    const bz = -Math.cos(c.facing);
    b.box(c.x - w, c.x + w, 0.4, 0.46, c.z - w, c.z + w, colour);
    // The back of the chair stands on the side away from the way it faces.
    if (Math.abs(bx) > 0.5) b.box(c.x + bx * w - 0.02, c.x + bx * w + 0.02, 0.46, 0.92, c.z - w, c.z + w, colour);
    else b.box(c.x - w, c.x + w, 0.46, 0.92, c.z + bz * w - 0.02, c.z + bz * w + 0.02, colour);
  }

  // What the big screen hangs in.
  const { x, z, low, high } = CUBE;
  b.box(-x - 0.12, x + 0.12, high, high + 0.35, -z - 0.12, z + 0.12, COLOURS.steel, 0.9);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(sx * x - 0.12, sx * x + 0.12, low - 0.1, high, sz * z - 0.12, sz * z + 0.12, COLOURS.steel, 0.9);
  // Its underside, the one face of it seen from the floor.
  b.quad([-x, low - 0.1, -z], [x, low - 0.1, -z], [x, low - 0.1, z], [-x, low - 0.1, z], COLOURS.back, 1.6);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(sx * x * 0.7 - 0.03, sx * x * 0.7 + 0.03, high + 0.35, ROOF - 2, sz * z * 0.7 - 0.03, sz * z * 0.7 + 0.03, COLOURS.steel, 0.8);
  return b.mesh();
}
