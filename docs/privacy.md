# Privacy

What the live game on [blockcourt.vercel.app](https://blockcourt.vercel.app) keeps, and for how long. The game shows the short version on the Leaderboard's page *Your Data*, with a button that deletes everything. This is the long one. Who runs the game, with an address to write to, is added before the launch.

**Nobody signs in.** No real names, email addresses or phone numbers are asked for, nobody types a name, and the game sets no cookies.

## What the Season's Server Keeps of a Player

- A fingerprint of a random key that the game makes up on the phone. Nobody gets from the fingerprint back to the key, or from either to a person.
- Two letters for the country, as Cloudflare tells them from the internet address of the request. The address itself is not kept.
- The season: points, the day's goals, match days, the ten best matches of the week, the Weekly Cup's three results, division, cups won.
- How often they have asked for another name, the number of the last match that was sent, and when that match was over.
- The first hundred of every table also stand on its list, with that fingerprint. Players see the made-up name and the points, never the fingerprint.

**What it does not keep:** internet addresses, what the thumbs did once a match has been checked, or anything about the phone. No advertiser and no other website gets anything.

**Counted without saying who:** how many had the game open for the first time on a day, and how many of those were back after so many days.

**For how long:** until whoever it is deletes it, or until sixty days after their last match. The server clears up by itself once a day. The table of a country that nobody plays from any more is only cleared when somebody from there comes back. What Weekly Cup matches are known by, so that nobody can send a copy, is thrown away after two weeks and says nothing of who played.

## What Stays on the Phone

The key, the season, what has been won and chosen, the test balance, and up to three matches that are waiting to be sent. Whoever deletes the browser's data deletes the key as well. From then on nobody can say which entry was theirs, and it goes after sixty days.

## Online Matches

The match server passes team, kit, shoes, celebration and what the thumbs do to the rival, and keeps them for as long as the match lasts. It gives out guest names and knows no others. Two things last longer, and neither has a name with it:

- **When two phones disagree about a match,** what the thumbs did in it is written into the server's log, so that the fault can be found. Cloudflare throws such a log away after a few days.
- **How much of the day each network has used** is remembered by its internet address, so that nobody can use up everybody's day. It is in the server's working memory only, and gone by midnight UTC.

## Who Else Is Involved

Cloudflare runs both servers, and Vercel hands out the game's files. Both see the internet address of whoever asks, as every host does. Cloudflare counts for a minute how often each address asks, against floods. The season's data lies in Cloudflare's region for South-East Asia.

Whoever puts up a copy of the game with servers of their own is responsible for what those keep.
