// What the arena's screens show of the two teams: for each a strip with its crest and its name in its
// own lights, for a basket and for a win, and one that says it was a three. They are painted when it is
// known who plays. The strips that are the same in every match are a picture (tools/art/arena_paint.py).
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from "three";
import type { Banner } from "../levels/matchUp";
import { CLUB_STRIPS } from "./arenaFloor";
import { makeCanvas } from "./canvas";
import { crestOf } from "./crests";

const WIDE = 1024;
const TALL = 128;
const FACE = '900 88px "Big Shoulders", "Arial Narrow", Impact, sans-serif';
/** A crest, and the space between it and the word. */
const CREST = 116;
const GAP = 18;
/** The arrowheads: from one to the next, how thick they are, and how far they point. */
const STEP = 80;
const THICK = 32;
const POINT = 36;
/** The letters on a team's own light, as on its slab on the page. */
const LETTERS = "#12063a";
const EDGE = "#04060a";

export class ClubStrips {
  readonly texture: CanvasTexture;
  private readonly g: CanvasRenderingContext2D;
  private sides: readonly Banner[] = [];
  private shown = "";

  constructor() {
    const [canvas, g] = makeCanvas(WIDE, TALL * CLUB_STRIPS);
    this.g = g;
    this.texture = new CanvasTexture(canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.wrapS = RepeatWrapping;
    this.texture.magFilter = LinearFilter;
    this.texture.minFilter = LinearMipmapLinearFilter;
    this.texture.anisotropy = 4;
    // A canvas does not wait for a font. What was painted before it came is painted again.
    void document.fonts?.load(FACE).then(() => this.paint());
  }

  /** The person's own side, and the other. */
  show(...sides: readonly [mine: Banner, theirs: Banner]): void {
    const shown = sides.map(({ club, glow }) => club + glow.foot).join();
    if (shown === this.shown) return;
    this.shown = shown;
    this.sides = sides;
    this.paint();
  }

  private paint(): void {
    this.sides.forEach((side, i) => {
      const { rim, top, foot, edge } = side.glow;
      this.strip(i, side, side.name.toUpperCase(), foot, top, LETTERS);
      this.strip(i + this.sides.length, side, "FOR THREE", edge, foot, rim);
    });
    if (this.sides.length > 0) this.texture.needsUpdate = true;
  }

  private strip(row: number, { club }: Banner, word: string, back: string, arrows: string, letters: string): void {
    const { g } = this;
    const y = row * TALL;
    g.fillStyle = back;
    g.fillRect(0, y, WIDE, TALL);
    g.font = FACE;
    g.textAlign = "left";
    g.textBaseline = "middle";
    const held = CREST + GAP + g.measureText(word).width;
    const from = (WIDE - held) / 2;
    g.fillStyle = arrows;
    for (let x = 12; x < from - THICK - POINT; x += STEP) {
      this.arrow(x, y);
      this.arrow(WIDE - from + x, y);
    }
    const crest = crestOf(club, () => this.paint());
    if (crest) g.drawImage(crest, from, y + (TALL - CREST) / 2, CREST, CREST);
    g.fillStyle = letters;
    g.fillText(word, from + CREST + GAP, y + TALL / 2 + 5);
    // A dark edge, so that no strip runs into the next when the picture is shrunk.
    g.fillStyle = EDGE;
    g.fillRect(0, y, WIDE, 4);
    g.fillRect(0, y + TALL - 4, WIDE, 4);
  }

  private arrow(x: number, y: number): void {
    const { g } = this;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + THICK, y);
    g.lineTo(x + THICK + POINT, y + TALL / 2);
    g.lineTo(x + THICK, y + TALL);
    g.lineTo(x, y + TALL);
    g.lineTo(x + POINT, y + TALL / 2);
    g.fill();
  }
}
