// A link that invites a friend to a match brings them the game's own page, but what a chat shows for it is an invitation.
// A chat's reader runs no code, so this has to be in the page as it comes: vite.config.ts makes join.html of index.html
// with it, and vercel.json gives that to whoever has a code in the address.

const SAYS = {
  title: "Your Friend Wants to Play You",
  description: "Open the link to meet them on the court: five a side in BlockCourt, free, in your browser, with nothing to install",
};

/**
 * The game's page with the invitation's words. It does not name /slam as its address either: some apps open that when the
 * picture is tapped, and the friend would arrive without the code.
 */
export function invitation(page) {
  let text = page.replace(/\s*<meta\s[^>]*"og:url"[^>]*>/, "");
  for (const [name, words] of Object.entries(SAYS))
    for (const tag of [`og:${name}`, `twitter:${name}`]) text = text.replace(new RegExp(`(<meta\\s[^>]*"${tag}"\\s[^>]*content=")[^"]*`), `$1${words}`);
  return text;
}
