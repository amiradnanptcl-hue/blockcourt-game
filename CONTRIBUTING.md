# Working on BlockCourt

Thank you for looking in. [How to run it](README.md#run-it) is on the front page, and [how it hangs together](docs/architecture.md) in a document of its own.

## Before You Write Code

- **Something is wrong?** [Open an issue](https://github.com/amiradnanptcl-hue/blockcourt-game/issues/new/choose) and say on which phone. A fix for it is welcome at once.
- **An idea, or anything bigger than a fix?** Open an issue first and wait for an answer. The game has a plan of its own, and it would be a pity about your work.
- **A hole in the security?** Not in an issue. [`SECURITY.md`](SECURITY.md) says where.

## The Way of a Change

1. **Small steps.** One thing at a time, with a test that failed before it.
2. **Look at it.** Whatever can be seen is looked at on 390 x 844, in the arena, on the street and at the beach, before anybody calls it done.
3. **Commit** with a first line that says in plain words what is different now: *A phone that cannot reach the match server says so, and goes easy on it*.
4. **Open a pull request.** GitHub builds the game and runs the tests. Nothing goes live by it.

This repository gets one commit for each version, out of the workshop in which the game is made. So a pull request is not merged with the button: we take it into the workshop, and it comes back here in the next version, with your name on it.

## What Has to Hold

| | How it is checked |
| --- | --- |
| It builds, and no download has grown past its limit | `npm run build` |
| All tests pass | `npm test`, or `npx vitest run test/match` for a part |
| The simulation gives the same result everywhere, and knows no clock, no luck and no page | `test/simPurity.test.ts`, `test/determinism.test.ts` |
| Online phones and servers speak the same language | `test/match/onlineRules.test.ts`, `test/tables/edition.test.ts` |
| 60 pictures a second on a mid-range phone, 100 draw calls, 200,000 triangles | `?debug=1` on a real phone |

## Rules That Do Not Bend

- **A shot is decided by skill.** No hidden odds, no loot boxes, no stakes on a match, no paid way to win.
- **The computer is called the computer.** It never gets a name that could be a person's.
- **No real clubs, players or leagues,** in names, logos, kits or faces.
- **No licence, no use.** Every outside asset has its line in [`ASSETS.md`](ASSETS.md) before it goes in.
- **No keys, tokens or logins** in any file, picture or commit message.
- **Nothing from other websites at run time.** The game's own servers are the only connections it makes.
- **No new package at run time, no paid service and no blockchain code.** Ask first.

## Words

British English, short and plain, in the game as in its documents. No em dashes. ATOSHI is the project and ATOS the token. On buttons and names of pages every main word begins with a capital, and small joining words do not: *Back to the Menu*.

## Whose Work It Is

The code here is under the [AGPL](LICENSE), and so is what you add to it. With a pull request you say two things: that the work is yours to give, and that the makers of BlockCourt may also use it in versions of the game under other terms, such as the one inside the Atoshi app. It stays yours all the same.

[How we treat each other](CODE_OF_CONDUCT.md) is short, and holds for everybody.
