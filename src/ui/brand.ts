// The pictures the pages carry: the name of the game, the two kinds of match, and a ball. The ATOSHI
// logo is on none of them. It is in the world the match is played in: the floor, the boards, the
// shirts and the ball.

import { address } from "../files";
import type { CourtName } from "../levels/courts";
import { CUPS } from "../cup/cup";
import type { TeamId } from "../sim/match/teams";

const picture = (name: string): string => address(`brand/${name}.webp`);

/**
 * BLOCK over COURT, drawn by tools/art/title.py: the letters, with the light that runs over them, and the ball that comes
 * down on top of them and is the O. As the game opens the letters come together out of an explosion (render/nameBurst.ts).
 */
export const NAME = `<h1 class="wordmark" data-id="wordmark"><span><img src="${picture("title")}" alt="BlockCourt" width="1440" height="768" draggable="false" /><i></i></span><b><img src="${picture("title_ball")}" alt="" width="420" height="420" draggable="false" /></b></h1>`;

/** Who is on the card of a kind of match. tools/art/cards.py finishes these. */
export const cardFile = (kind: "five" | "one"): string => picture(`card_${kind}`);

/** A court as it is in the game, small and wide. tools/art/postcards.py finishes these. */
export const courtFile = (court: CourtName): string => picture(`court_${court}`);

/** A team's crest, on nothing. The same pictures are on the shirts and on the screens round the court. */
export const crestFile = (club: TeamId): string => picture(`crest_${club}`);

/** The cup of a championship: bronze, silver or gold. tools/art/cup.py builds and lights them. */
export const cupFile = (rank: number): string => picture(`cup_${CUPS[rank] ?? CUPS[0]}`);

/** The Weekly Cup: tools/art/cup.py builds and lights it too. The season's other pictures are on sheets, and ui/season.css asks for them. */
export const WEEKLY_FILE = picture("cup_weekly");

/** The ball with its logo to the front, and the same ball from the side with the seams, which is the button that shoots it. tools/art/ball.py builds and lights them. */
export const BALL_FILE = picture("ball");
export const SHOOT_FILE = picture("shoot");

/** The ball in all its looks, side by side: four across, in the order of goals/looks.ts. tools/art/looks.py packs them. */
export const BALLS_FILE = picture("balls");

/** The looks of a season, four across, in the order of season/track.ts. tools/art/season.py packs them. */
export const SEASON_FILE = picture("season");
/** The five badges of the league side by side, and the coin beside the bolt (tools/art/badges.py). ui/season.css shows them. */
export const BADGES_FILE = picture("badges");
export const REWARDS_FILE = picture("rewards");
/** All that the pages of a season are drawn with. */
export const SEASON_FILES = [BADGES_FILE, REWARDS_FILE, SEASON_FILE, WEEKLY_FILE] as const;

/** Two players and the ball between them, for playing somebody else. tools/art/rivals.py builds and lights them. */
export const RIVALS_FILE = picture("rivals");

/** The first scene of the guide to a season, on sheets: the arena, a shot step by step, and the net as the ball goes through. tools/art/story.py takes them. */
export const STORY_FILES = { arena: picture("story_arena"), man: picture("story_man"), net: picture("story_net") } as const;

/** The gloved hand that points at things in the Demo, and at the Demo itself the first time. tools/art/hand.py builds and lights it. */
export const HAND_FILE = picture("hand");
