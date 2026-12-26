# How BlockCourt Is Built

For whoever is about to change it, or wants to know how it is done.

- [One rule carries everything](#one-rule-carries-everything)
- [The map](#the-map)
- [From a thumb to a basket](#from-a-thumb-to-a-basket)
- [One picture](#one-picture)
- [An online match](#an-online-match)
- [A result that counts](#a-result-that-counts)
- [What is kept, and where](#what-is-kept-and-where)
- [The look, inside its limits](#the-look-inside-its-limits)
- [The art comes out of scripts](#the-art-comes-out-of-scripts)
- [What was chosen, and what it costs](#what-was-chosen-and-what-it-costs)
- [If you change something](#if-you-change-something)
- [Tests](#tests)

## One Rule Carries Everything

**A match comes out of its rules, its seed and what the thumbs did at each of its 120 steps a second. It comes out of nothing else.** Run it twice, on two phones or on a server a week later, and every number in it is the same to the last bit.

Online play, instant replays, checked results and most of the tests are only possible because of that. So `src/sim`, where a match lives, is held to four things:

| It | Why | What watches over it |
| --- | --- | --- |
| asks nothing from outside itself: no file, no package, no page, no clock, no `Math.random()` | Two machines never agree on those | `test/simPurity.test.ts` |
| uses only `+ - * /` and `Math.sqrt` | `Math.sin` and its kind may differ between browsers in the last digits. `src/sim/math.ts` has versions of our own | `test/simPurity.test.ts` |
| keeps its state in numbers and flags of a fixed shape (`match/state.ts`) | It can be hashed, saved and put back in a fraction of a millisecond, and without creating an object | `test/match/replay.test.ts`, `teamreplay.test.ts` |
| tells what happens (`events.ts`) and never listens | Sound, effects and crowd can do what they like, and no score changes by it | `test/determinism.test.ts` |

What looks like chance, such as how far off a computer player's shot is, comes from a seeded generator (`rng.ts`) that is part of the state.

## The Map

| Folder | What it does | What it asks |
| --- | --- | --- |
| `src/sim` | The match: rules, ball, players, computer players. Also the league, the goals of a day and what a match is worth | Nothing |
| `src/levels` | What teams, courts and levels look like. Data only | `sim` |
| `src/input` | Two thumbs or a keyboard, turned into one number for each step | `sim` |
| `src/net` | The line to the match server, going back and running again, the post to the season's server | `sim` |
| `src/render` | Courts, players, crowd, camera, effects | `sim`, `levels`, Three.js |
| `src/audio` | Sound, music, vibration | `sim` |
| `src/ui` | Scoreboard, menus, results, pages. HTML and CSS over the canvas, with no framework | `sim` and the folders below |
| `src/tour` | The Demo: what each lesson sets up, shows and asks for | `sim`, `levels` |
| `src/progress`, `src/goals`, `src/cup`, `src/season` | Steps and moves that open, stars and balls, the championship, Season One, each as this phone has it | `sim`, `levels` |
| `src/platform` | The one place that knows about the Atoshi app. Until the app is linked: a stand-in, a guest lobby and a test balance | `sim`, `season` |
| `src/match.ts` | Where all of it meets: which page is up, and the loop that draws | Everything |
| `server` | The match server and the season's server, for a machine of our own and for Cloudflare | `src/sim`, and Node's own modules |

Every file begins with a few lines that say what it is for. They are the best documentation there is, because they stand where they are needed.

## From a Thumb to a Basket

1. **A thumb moves.** `input/matchControls.ts` knows which half of the screen it is on and whether it drags, holds or flicks. `input/pad.ts` makes one number of it, a command: where the stick points on the court, and which buttons are down. A press carries the moment at which the finger really landed or left, so a shot is judged on the finger and never on when a picture was drawn.
2. **The command goes into the record** of the match, at its step (`sim/match/command.ts`). This list is all that ever travels between phones, and all that a server needs to play the match again.
3. **One step runs** (`sim/match/step.ts`): everybody moves, whoever is played by the computer decides, the ball flies, the rules look at what happened.
4. **The ball leaves the hand** (`sim/shot.ts`). How far the moment was from the top of the jump sets how far off the aim is, and so do distance and a hand in the face. From there on it is physics (`sim/ball.ts`): ring, board, floor and spin. Once the ball is through, the net draws it to the middle and slows it. Before that the net does nothing.
5. **It is told.** The step writes events, and whoever cares reads them: the sound of the net, the call on the scoreboard, the sparks, the crowd, the vibration.

## One Picture

The simulation takes 120 steps a second, and a phone draws as many pictures as it can. `sim/clock.ts` turns the time since the last picture into a whole number of steps and keeps the rest. That rest says how far between the last two steps to draw, so movement is smooth at 60, 90 or 120 pictures a second and the match is the same at all of them. After a hitch of more than a quarter of a second the match stands still for the rest of it instead of jumping.

Nothing is created while a picture is drawn: vectors are used again and effects come from pools, so the browser never has to stop and clear up. If pictures come late for two seconds, `render/quality.ts` lowers the sharpness by a step. It never raises it again, because that would be seen as a pulse.

An instant replay is not a film. The match goes back to a saved state and plays its last seconds again from the record, with another camera.

## An Online Match

```mermaid
sequenceDiagram
    participant A as Phone A
    participant S as Match server
    participant B as Phone B
    S->>A: Seed, rules, and when step 0 is
    S->>B: The same
    Note over A: A presses.<br/>A's own match shows it at once
    A->>S: What A's thumbs do, from step 1,204
    S->>A: It counts from step 1,204
    S->>B: It counts from step 1,204
    Note over B: B's match goes back to 1,204<br/>and runs again to the present
    S->>A: Final up to step 1,212
    S->>B: Final up to step 1,212
    A->>S: Hash of step 1,200
    B->>S: Hash of step 1,200
    Note over S: If the two differ,<br/>the match is void
```

- **Each phone keeps the match twice** (`net/session.ts`). One is run only as far as everything is certain, and both phones hold exactly the same. The other is run on to the present with the person's own thumbs, and with the other person taken to go on as before. When their real input arrives and is something else, the second one starts again from the first. It may be 36 steps ahead, 300 ms, and no more.
- **The server is a relay** (`server/relay.ts`). It says at which step each input counts, tells how far the inputs are final, and keeps the record. A step is final once both phones have reached it, or 150 ms after its time, so nobody's match waits for a slow line. It never runs the match, which is why the free plan carries it.
- **Both phones know what step the present is** from the server's clock (`net/netMatch.ts`). Neither waits for the other.
- **What was shown may have to be taken back.** So what both people see, as a basket, a steal or a foul, is only called out once it is certain: a tenth of a second later on a quick line. Your own release is heard and felt at once.
- **A phone that says nothing for three seconds is away,** and the computer plays for its person. It may come back until the final whistle. Then it is sent the whole record and runs through what it missed.
- **There are two ways to the server,** by two ports, because some networks cut off one of them (`net/knock.ts`).
- **The computer is always called the computer.** People go by names that the server makes up.

## A Result That Counts

Against the computer everything counts on the phone at once, with or without a connection. For the Leaderboard a match has to be played again by our own server.

```mermaid
sequenceDiagram
    participant P as Phone
    participant D as Door
    participant C as Checker
    participant T as Tables
    P->>D: Here I am
    D->>T: The same
    T->>P: Three tickets, each with the seed of a match
    Note over P: Plays one of them.<br/>Everything counts on the phone
    P->>D: The ticket, the level, what the thumbs did
    D->>C: Play it again
    C->>T: What it came to
    Note over T: Is the ticket theirs, unused, and<br/>old enough for a match that long?
    T->>P: Their place, in the world and at home
```

- **A ticket** can only be written by the server (`server/season/tickets.ts`). It stands for whose it is, which of their matches it is for, the seed and the hour. So nobody can make a start up, use one twice, or hand in a match sooner than it can have been played.
- **The score is not even asked.** The checker makes the rules itself from the level and plays the match from the thumbs (`server/season/checker.ts`).
- **What it cannot tell** is who moved the thumbs. A program that really plays the game is a player to it, and so is somebody patient who asks for several starts and plays the kindest. So nothing of value may hang on these tables as they are.
- **On Cloudflare** the season has a server of its own beside the match server. It can be renewed without cutting a match, and a match that is being checked keeps nobody waiting. At home both run in one piece (`npm run server`).

## What Is Kept, and Where

| Where | What | For how long |
| --- | --- | --- |
| The phone (`ui/store.ts`) | Sound and court, best scores, steps, stars, cups, the season, the test balance, a random key, and up to three matches waiting to be sent | Until the browser's data is cleared. Without storage the game works too, and forgets |
| The match server | Who is online under which guest name, invitations, the matches that are on | As long as they last. An invitation closes ten minutes after its phone was last there |
| The season's server | A fingerprint of that key, a made-up name, two letters for the country, and the season's points | Until the button *Delete Everything*, or sixty days after the last match |

Nobody types a name, nobody signs in, and no address is written down. The whole [privacy note](privacy.md) is a document of its own.

## The Look, Inside Its Limits

At most 200,000 triangles and 100 draw calls in view, one light that throws shadows, no effect over the whole screen. The first screen is 8 MB at the most, and each later venue 6 MB more. What makes it look like more than that:

- **Players:** one skeleton and one body for all ten, with ten heads. A finer mesh is drawn near the camera and a coarser one far off. Kits are coloured by the shader from one drawing of the cloth. The movement is captured from real people and then put to the simulation's clock, so a hand meets the ball where the match has it.
- **Feet stand still** while they are down (`render/footing.ts`), and hips, knees and trunk take up a stop or a landing (`weight.ts`).
- **Courts:** the light on everything that stands still is worked out once in Blender and kept in a picture.
- **The crowd:** thousands of people as painted pictures that turn to the camera, in a few draw calls. What they feel follows the match (`crowdMood.ts`), and the sound goes by the same mood.
- **The ball** is worked out dot by dot on the graphics chip (`ballSkin.ts`), pebbles, seams and prints included.
- **The first visit:** everything heavy is compiled and sent to the graphics chip behind the loading screen (`warm.ts`), so that nothing stops the first match.

Add `?debug=1` to the address for pictures a second, draw calls, triangles and sharpness. Judge speed on a real phone. A computer without a graphics chip of its own gives false numbers, and a laptop on battery runs at a third of its speed.

## The Art Comes Out of Scripts

Nobody opens Blender by hand. `tools/art/blender.mjs` runs it in the background with the scripts beside it, and plain Python does the rest: `npm run art:athlete`, `art:street`, `art:title` and so on, all of them in `package.json`. Whatever a script has made can be made again from its sources, or changed in one number.

What numbers do not give began as pictures that AI tools made for this game, of nobody real: the players' faces, the crests, the crowd and the fronts of the street. Scripts cut them, light them and pack them, and [`ASSETS.md`](../ASSETS.md) names the tool for each.

The sources themselves are large and stay outside the repository, in `assets-src/`. What others have made can be fetched again: [`tools/art/SOURCES.md`](../tools/art/SOURCES.md) has the address, size and hash of each, and [`ASSETS.md`](../ASSETS.md) its licence. The pictures from the AI tools are not handed out, so the scripts that need them (heads, crowd, crests, the street and the poster) can be read here, but not run. What they made is in `public/`.

The film and the pictures on the front page of this repository are made in the same way, by `tools/page/`: matches are searched for a good moment, played again, and filmed by a camera that knows what is coming.

## What Was Chosen, and What It Costs

| Chosen | Instead of | Because | The price |
| --- | --- | --- | --- |
| The browser, with Three.js | Unity | The game is tested as a web page and shipped inside an app's web view, so one build does for both. The engine is 129 KB where an empty Unity project is about 10 MB | Every animation, effect and tool is our own work |
| Ball physics of our own | A physics engine | It gives the same result in every browser, and only has to know one ball and two baskets | It knows nothing else |
| Going back and running again | Waiting for the other phone | Your own shot never waits for the network | A wrong guess about the other person has to be hidden |
| A relay that runs no match | A server that runs each match | The release would travel over the network, and every match would cost server time | Results have to be compared, and checked afterwards |
| A server between the phones | Phone to phone | Mobile networks often block that, it shows each person's address to the other, and nobody would hold the record | A second system to look after |
| A server for the season alone | One for everything | It can be renewed at any time, and checking holds up nobody who plays | A second address |
| Names from the server | Names people type | Nobody can put a rude one there, and nobody has to watch over them | Friends cannot find each other by name before the Atoshi login |
| People in the stands as pictures | People as models | Thousands of them for a few draw calls | A camera must not come too near |

## If You Change Something

| What | Then |
| --- | --- |
| How an online match comes out, however little | `PROTOCOL` in `src/sim/match/online.ts` goes up. `test/match/onlineRules.test.ts` fails until it has, and says what to write down |
| How a match against the computer comes out, or what it counts | `EDITION` in `src/sim/season/talk.ts` goes up. `test/tables/edition.test.ts` fails until it has |
| The play, a good deal | `node tools/cup-scores.mjs` plays the matches of a championship that nobody watches again |
| What the page loads, or whom it talks to | `tools/policy.mjs`: the browser is told to refuse everything else |
| Anything in `public/models` or `public/brand` | Change the script and run it again. Files that say "Written by" are not edited by hand |
| Anything that can be seen | Look at it at 390 x 844, and in all three places |

After the first two, both servers and the game have to go up together, in the order that [`hosting.md`](hosting.md#the-game-itself) gives.

## Tests

`npm test` runs all of them, 2,772 when this was written. Many play whole matches, so it takes some minutes. What is where:

- `test/match`, `test/ball.test.ts`, `test/shot.test.ts`: play. Fouls, passes, moves, the computer's sense, and that a beginner wins about as often as intended.
- `test/net`: online play over lines that lag, lose and reorder, phones that lie, and every attack on the servers that we have tried ourselves.
- `test/tables`: checked results, and every way to cheat them that was thought of.
- `test/render`, `test/ui`, `test/tour`: what can be told about picture and pages without a screen, down to which way a palm faces.
- `test/season`, `test/cup`, `test/goals`, `test/progress`, `test/levels`: the game round the match.

Two of them measure time: `test/match/replay.test.ts` and `teamreplay.test.ts`. They need a machine with nothing else to do, and a laptop on mains.
