// What the graphics chip is told about each player: one kit drawn once, dyed in the colours of their
// team, with its name, its crest and the pattern in its cloth, their own number, skin, build, sleeves
// and shoes worked over it, and the pictures of their own head.
import { Color, DoubleSide, MeshLambertMaterial, ShaderLib, Texture, type Vector2, Vector3, Vector4 } from "three";
import { describe, expect, it } from "vitest";
import { LOGO } from "../../src/brand";
import { TEAMS } from "../../src/levels/teams";
import { paintFor } from "../../src/render/logo";
import { Part } from "../../src/render/look";
import { type Person, PLAIN } from "../../src/render/people";
import { BADGES, type Head, hue, type Look, type Placing, type Prints, Shirt, SWAYS } from "../../src/render/shirt";
import { TEAM_IDS, type TeamId } from "../../src/sim/match/teams";

const PLACING: Placing = {
  front: { centre: 1.445, tall: 0.115 },
  back: { centre: 1.45, tall: 0.21 },
  cell: 0.75,
  widths: [0.6, 0.3, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6],
  gap: 0.1,
  feels: [0.032, 0.02, 0.014, 0.017],
};
const HEAD: Head = { map: new Texture(), lie: new Texture(), tone: [1.4, 1.3, 1.2] };
const OTHER: Head = { map: new Texture(), lie: new Texture(), tone: [1, 0.9, 0.8] };
const PRINTS: Prints = { dye: new Texture(), marks: new Texture() };
const plain = (change: Partial<Person> = {}): Person => ({ ...PLAIN, ...change });
const looking = (club: TeamId = "dragons", second = false, who: Partial<Person> = {}): Look => ({ club, kit: TEAMS[club].kits[second ? 1 : 0], who: plain(who) });

interface Shader {
  uniforms: Record<string, { value: unknown }>;
  vertexShader: string;
  fragmentShader: string;
}

const make = (look: Look, base = new MeshLambertMaterial(), sway: Vector3[] | null = null): Shirt => new Shirt(base, PRINTS, PLACING, HEAD, look, sway);

/** What the renderer would be handed: its own shader for this kind of material, after the shirt has had its say. */
function compiled(material: MeshLambertMaterial): Shader {
  const shader: Shader = { uniforms: {}, vertexShader: ShaderLib.lambert.vertexShader, fragmentShader: ShaderLib.lambert.fragmentShader };
  material.onBeforeCompile(shader as never, null as never);
  return shader;
}
const told = (look: Look): Record<string, { value: unknown }> => compiled(make(look)).uniforms;
const wearing = (who: Partial<Person>): Record<string, { value: unknown }> => told(looking("dragons", false, who));
const near = (c: unknown, wanted: string): void => {
  const w = new Color(wanted);
  for (const channel of ["r", "g", "b"] as const) expect((c as Color)[channel]).toBeCloseTo(w[channel], 5);
};

describe("a player's shirt", () => {
  it("is the one drawing of the kit, lit the way the kit is", () => {
    const map = new Texture();
    const lie = new Texture();
    const base = new MeshLambertMaterial({ map, normalMap: lie, alphaTest: 0.5, side: DoubleSide });
    base.normalScale.set(1, -1);
    base.alphaToCoverage = true;
    const look = looking();
    const made = make(look, base);
    expect(made).not.toBe(base);
    // The renderer picks its shader by this.
    expect(made.type).toBe("MeshLambertMaterial");
    expect(made.map).toBe(map);
    expect(made.normalMap).toBe(lie);
    expect(made.normalScale.y).toBe(-1);
    expect(made.alphaTest).toBe(0.5);
    expect(made.alphaToCoverage).toBe(true);
    expect(made.side).toBe(DoubleSide);
    expect(made.look).toEqual(look);
    expect(made.head).toBe(HEAD);
    expect(made.dye).toBe(PRINTS.dye);
  });

  it("is dyed in the colours of the team and of the kit it wears tonight", () => {
    for (const club of TEAM_IDS) {
      for (const second of [false, true]) {
        const u = told(looking(club, second));
        const kit = TEAMS[club].kits[second ? 1 : 0];
        near(u.uCloth?.value, kit.cloth);
        near(u.uWeave?.value, kit.weave);
        near(u.uTrim?.value, kit.trim);
        near(u.uInk?.value, kit.ink);
        expect(u.uClub?.value).toBe(TEAM_IDS.indexOf(club));
        expect(u.uDye?.value).toBe(PRINTS.dye);
        expect(u.uMarks?.value).toBe(PRINTS.marks);
      }
    }
  });

  it("fills the number and the name as the kit says, and the crest with the lighter of its two colours", () => {
    // In the order number, name, crest: 1 where it is filled with the trim and lined with the ink.
    const fills = (club: TeamId, second = false): number[] => (told(looking(club, second)).uFills?.value as Vector3).toArray();
    expect(fills("dragons")).toEqual([0, 0, 0]);
    // Orange letters lined with navy on the cream one, and a navy number lined with orange.
    expect(fills("dragons", true)).toEqual([0, 1, 1]);
    // Teal letters lined with cream, and a cream number. Cream is the lighter.
    expect(fills("riptide")).toEqual([0, 1, 0]);
    // Black for both. White is the lighter.
    expect(fills("voltage")).toEqual([1, 1, 0]);
  });

  it("splits a number into its digits, and a single digit has no tens", () => {
    const digits = (number: number): Vector3 => wearing({ number }).uNumber?.value as Vector3;
    expect([digits(23).x, digits(23).y]).toEqual([2, 3]);
    expect([digits(7).x, digits(7).y]).toEqual([-1, 7]);
    // Two digits are set a little smaller, so they fit between the armholes.
    expect(digits(23).z).toBeLessThan(digits(7).z);
    expect([digits(0).x, digits(0).y]).toEqual([-1, 0]);
  });

  it("sets two digits side by side by their own widths, a narrow 1 closer than a wide 0", () => {
    const middles = (number: number): Vector3 => wearing({ number }).uShift?.value as Vector3;
    // A lone digit sits on the middle line, with nothing to the left of anything.
    expect(middles(7).y).toBe(0);
    expect(middles(7).z).toBeLessThan(-5);
    // 20: two wide digits and the gap, shared evenly about the middle.
    expect(middles(20).x).toBeCloseTo(-0.35, 6);
    expect(middles(20).y).toBeCloseTo(0.35, 6);
    expect(middles(20).z).toBeCloseTo(0, 6);
    // 11: two narrow ones, closer together.
    expect(middles(11).x).toBeCloseTo(-0.2, 6);
    expect(middles(11).y).toBeCloseTo(0.2, 6);
    // 10: the pair is still centred as a whole, so the narrow one stands further out, and one digit
    // ends and the other begins half way across the gap between them, which is not on the middle line.
    expect(middles(10).x).toBeCloseTo(-0.35, 6);
    expect(middles(10).y).toBeCloseTo(0.2, 6);
    expect(middles(10).z).toBeCloseTo(-0.15, 6);
  });

  it("refuses a number a shirt cannot show", () => {
    for (const number of [-1, 100, 7.5]) expect(() => wearing({ number })).toThrow();
  });

  it("writes itself into both halves of the renderer's own shader", () => {
    const shader = compiled(make(looking("riptide", false, { number: 12 })));
    // If a new version of the renderer renames the places this hooks on to, the numbers would
    // vanish without a word. This fails instead.
    expect(shader.vertexShader).toContain("vShirt =");
    // Cloth swings once the bones have placed it. A first draft that swung it before would turn with the leg.
    expect(shader.vertexShader.indexOf("* uSway[ 3 ]")).toBeGreaterThan(shader.vertexShader.indexOf("#include <skinning_vertex>"));
    const read = shader.fragmentShader.indexOf("texture2D( map, vMapUv");
    expect(read).toBeGreaterThan(0);
    expect(shader.fragmentShader.indexOf("mix( uCloth, uWeave")).toBeGreaterThan(read);
    // The lie of the surface comes packed, and a head has one of its own: the renderer's own reading of it has to go.
    expect(shader.fragmentShader).not.toContain("#include <normal_fragment_maps>");
    expect(shader.fragmentShader).toContain("#define RE_Direct RE_Direct_Athlete");
    expect(shader.fragmentShader.lastIndexOf("#define RE_Direct ")).toBeGreaterThan(shader.fragmentShader.indexOf("#include <lights_lambert_pars_fragment>"));
    const front = shader.uniforms.uFront?.value as Vector2;
    expect([front.x, front.y]).toEqual([1.445, 0.115]);
    const tone = shader.uniforms.uTone?.value as Vector3;
    expect([tone.x, tone.y, tone.z]).toEqual([1.4, 1.3, 1.2]);
  });

  it("reads the drawing of the skin sharper than it is seen, and the kit's as it is seen", () => {
    // On the drawing a shoulder lies a few dots from white cloth. From three metres off the two ran into one another, and a pale line went round the arm.
    const { fragmentShader } = compiled(make(looking()));
    expect(fragmentShader).toContain("texture2D( map, vMapUv, vShirt.w > 1.5 && vShirt.w < 2.5 ? -2.0 : 0.0 )");
    // Once a dot is enough: the renderer's own reading of it is gone.
    expect(fragmentShader).not.toContain("#include <map_fragment>");
  });

  it("throws back the sky and the floor of the place at its edges, and keeps a fold or an armpit out of it", () => {
    const { fragmentShader } = compiled(make(looking()));
    const edge = fragmentShader.slice(fragmentShader.indexOf("NUM_HEMI_LIGHTS > 0", fragmentShader.indexOf("reflectedLight.indirectDiffuse *=")));
    // One fixed blue at the edges looked right in the arena, wrong on the beach, and lit up whatever was in the shade.
    expect(edge).toContain("hemisphereLights[ 0 ].skyColor");
    expect(edge).toContain("hemisphereLights[ 0 ].groundColor");
    expect(edge).toContain("athleteOpen");
    // What shines on skin is held back by the same shade.
    const lamp = fragmentShader.slice(fragmentShader.indexOf("void RE_Direct_Athlete"));
    expect(lamp.slice(0, lamp.indexOf("}"))).toMatch(/directSpecular \+= .*athleteOpen/);
  });

  it("looks at the sheet of names, numbers and crests once a dot, and once more for the cloth", () => {
    const { fragmentShader } = compiled(make(looking()));
    expect(fragmentShader.match(/uMarks,/g)).toHaveLength(2);
    // Which thing on the sheet is looked at changes from dot to dot, so how finely has to be said.
    expect(fragmentShader).toContain("textureGrad( uMarks,");
  });

  it("carries the logo on the chest, between the shoulders and on the shorts, in its own colours", () => {
    const { fragmentShader } = compiled(make(looking()));
    for (const badge of Object.values(BADGES)) expect(fragmentShader).toContain(`vec3( ${badge.x.toFixed(4)}, ${badge.y.toFixed(4)}, ${badge.wide.toFixed(4)} )`);
    // Not the kit's orange: the logo's own, painted so that the lamps show it as it is.
    for (const colour of LOGO.ground) expect(fragmentShader).toContain(paintFor(colour).g.toFixed(4));
    expect([BADGES.chest.part, BADGES.back.part, BADGES.leg.part]).toEqual([Part.Vest, Part.Vest, Part.Shorts]);
    expect([BADGES.chest.front, BADGES.back.front, BADGES.leg.front]).toEqual([true, false, true]);
  });

  it("sews the team's crest on the other leg of the shorts from the logo", () => {
    expect([BADGES.crest.part, BADGES.crest.front]).toEqual([Part.Shorts, true]);
    expect(BADGES.crest.x).toBe(-BADGES.leg.x);
    expect(BADGES.crest.y).toBe(BADGES.leg.y);
  });

  it("knows each part of the body by the same number as the file does", () => {
    const { vertexShader, fragmentShader } = compiled(make(looking()));
    // The shader tells parts apart by thresholds between their numbers, so their order is fixed.
    expect(Object.values(Part)).toEqual([0, 1, 2, 3, 4, 6, 7]);
    for (const source of [vertexShader, fragmentShader]) for (const slip of ["undefined", "NaN", "[object"]) expect(source).not.toContain(slip);
  });

  it("gives a player their own build, and the head they were given with the skin that goes with it", () => {
    const { uniforms, fragmentShader } = compiled(make(looking("dragons", false, { bulk: 0.01 }), new MeshLambertMaterial({ map: new Texture(), normalMap: new Texture() })));
    expect(uniforms.uBulk?.value).toBe(0.01);
    expect(uniforms.uHead?.value).toBe(HEAD.map);
    expect(uniforms.uHeadLie?.value).toBe(HEAD.lie);
    // Nothing in a head is cut out, and that has to be said before anything is thrown away.
    expect(fragmentShader.indexOf("diffuseColor.a = 1.0")).toBeLessThan(fragmentShader.indexOf("#include <alphatest_fragment>"));
    expect(fragmentShader.indexOf("diffuseColor.a = 1.0")).toBeGreaterThan(0);
  });

  it("puts sleeves and tights where the player wears them, and nowhere on one who wears none", () => {
    const u = wearing({ arms: { l: null, r: { from: 0.24, to: 0.93, shade: "black" } }, legs: { l: { from: 0.4, to: 0.7, shade: "white" }, r: null } });
    // In the order left arm, right arm, left leg, right leg: where it starts and where it ends.
    const covers = u.uCovers?.value as Vector2[];
    expect(covers).toHaveLength(4);
    expect([covers[1]!.x, covers[1]!.y]).toEqual([0.24, 0.93]);
    expect([covers[2]!.x, covers[2]!.y]).toEqual([0.4, 0.7]);
    for (const none of [covers[0]!, covers[3]!]) expect(none.x).toBeGreaterThan(none.y);
    const { kits } = TEAMS.dragons;
    const colours = u.uCoverInk?.value as Color[];
    near(colours[1], hue("black", kits[0]));
    near(colours[2], hue("white", kits[0]));
    // Black is black whatever it is worn with.
    expect(hue("black", kits[0])).toBe(hue("black", kits[1]));
  });

  it("reads how loose things swing from where the cast writes it, so nothing is copied as they play", () => {
    const sway = Array.from({ length: SWAYS }, () => new Vector3());
    expect(compiled(make(looking(), new MeshLambertMaterial(), sway)).uniforms.uSway?.value).toBe(sway);
    // Someone nobody swings hangs still.
    const still = compiled(make(looking())).uniforms.uSway?.value as Vector3[];
    expect(still).toHaveLength(SWAYS);
    for (const s of still) expect(s.length()).toBe(0);
  });

  it("reads what is on the face from where the cast writes it, and somebody nobody asks shows nothing", () => {
    const shows = new Vector4(0.5, 0.2, 0, 1);
    const { uniforms, vertexShader } = compiled(new Shirt(new MeshLambertMaterial(), PRINTS, PLACING, HEAD, looking(), null, shows));
    expect(uniforms.uFeel?.value).toBe(shows);
    expect((compiled(make(looking())).uniforms.uFeel?.value as Vector4).toArray()).toEqual([0, 0, 0, 0]);
    // The face moves before the bones do their part, so it goes with the head wherever that is.
    expect(vertexShader.indexOf("_feel_0.xyz")).toBeGreaterThan(vertexShader.indexOf("#include <begin_vertex>"));
    expect(vertexShader.indexOf("_feel_0.xyz")).toBeLessThan(vertexShader.indexOf("#include <skinning_vertex>"));
    // How far the whole of each look goes comes with the athlete file.
    for (const reach of PLACING.feels) expect(vertexShader).toContain(reach.toFixed(4));
  });

  it("becomes another team's, on another man, between two pictures and with nothing made again", () => {
    const sway = Array.from({ length: SWAYS }, () => new Vector3());
    const made = make(looking("dragons", false, { number: 23, shoes: "trim", arms: { l: { from: 0.24, to: 0.93, shade: "trim" }, r: null } }), new MeshLambertMaterial(), sway);
    const { uniforms } = compiled(made);
    const version = made.version;
    const next = looking("frost", true, { number: 4, bulk: 0.009, shoes: "ink", arms: { l: { from: 0.24, to: 0.93, shade: "trim" }, r: null } });
    made.dress(OTHER, next);
    // What the program was given is what has changed. A new version would have it compiled again.
    expect(made.version).toBe(version);
    const [, kit] = TEAMS.frost.kits;
    near(uniforms.uCloth?.value, kit.cloth);
    near((uniforms.uCoverInk?.value as Color[])[0], kit.trim);
    near(uniforms.uShoe?.value, kit.ink);
    expect(uniforms.uClub?.value).toBe(TEAM_IDS.indexOf("frost"));
    expect((uniforms.uNumber?.value as Vector3).toArray()).toEqual([-1, 4, 1]);
    expect(uniforms.uBulk?.value).toBe(0.009);
    expect(uniforms.uHead?.value).toBe(OTHER.map);
    expect(uniforms.uHeadLie?.value).toBe(OTHER.lie);
    expect((uniforms.uTone?.value as Vector3).toArray()).toEqual([1, 0.9, 0.8]);
    expect(uniforms.uSway?.value).toBe(sway);
    expect(made.look).toEqual(next);
    expect(made.head).toBe(OTHER);
  });

  it("has every shirt of every team share one compiled program", () => {
    const base = new MeshLambertMaterial();
    const all = TEAM_IDS.map((club, i) => make(looking(club, i % 2 === 1, { number: i * 7 }), base));
    const first = all[0] as Shirt;
    expect(first.customProgramCacheKey()).not.toBe(base.customProgramCacheKey());
    for (const other of all) {
      expect(other.customProgramCacheKey()).toBe(first.customProgramCacheKey());
      expect(compiled(other).fragmentShader).toBe(compiled(first).fragmentShader);
      expect(compiled(other).vertexShader).toBe(compiled(first).vertexShader);
    }
  });
});
