# Security

## Found Something?

Please tell us where nobody else can read it: [report it privately](https://github.com/amiradnanptcl-hue/blockcourt-game/security/advisories/new). Say in the first line whether it can be used against the live game today, then what somebody could do and how you saw it.

Please try it against a server on your own computer (`npm run home`), and not against the live ones: a test there costs real players their day. No load tests, and no matches of other people.

Only the version on [blockcourt.vercel.app](https://blockcourt.vercel.app) is looked after.

## What Guards the Game

| Where | What holds |
| --- | --- |
| Secrets | There are none in the code, in its history or in the page. The servers make their own keys and tell nobody |
| The page | It runs the game's own code and nothing else, and talks only to its own host and its two servers (`tools/policy.mjs`). No other website can put it in a frame. It sets no cookies |
| The match server | Only the game's own pages may connect. Everything that arrives is checked before it is believed, and what one phone says of the result counts for that phone alone. Nobody can hold more than a share of the matches, of the lines or of the day from one network |
| Results | The season's server hands out the start of a match and plays it again from the thumbs. A score that is only claimed is worth nothing |
| Players | Nobody types a name, signs in or gives an address. What is kept is in the [privacy note](docs/privacy.md), and a button deletes it |
| Packages | One at run time. None may run anything when it is installed (`.npmrc`), and every change to the code looks for known holes in what ships |

Each was attacked before it was trusted. The attacks are tests now: `test/net/abuse.test.ts`, `test/tables/`, `test/policy.test.ts` and `test/match/strangeCommands.test.ts`.

## What Is Known, and Stays

- Everybody can read the code, here and in the browser. Nothing in it depends on being secret.
- A program that really plays the game counts like a person, and whoever is patient can ask for several starts and play the kindest. So nothing of value hangs on the tables.
- An online match in which the two phones disagree has no result, and a changed phone can bring that about. Nothing hangs on that result either.
- Stars, balls, cups and the test balance are kept on the phone, and whoever knows how can give them to themselves. That harms nobody else.
- The servers have a daily limit, and a crowd can reach it, or somebody who means to. Then the game against the computer goes on without them, and the tables open again the next day.
