// What stands over the play is painted by the browser itself, with small programs that it builds the first time
// a kind of paint is asked of it: a shadow with a soft edge, a ring with a hole, letters with a dark rim. While
// it builds one nothing else is drawn, the match included: at the tip-off, the first note, the first lay-up and
// the first basket up to six pictures in a row came late, on a fast laptop. So while the loading screen is up a
// copy of it all goes through everything it can show. It is really painted, and far too faint to be seen.

/** How long all of it may take at the most, in milliseconds. A page nobody is looking at draws nothing for as long as it likes. */
const MOST_MS = 900;

/** `showings` each change the copy they are given, one for every picture. */
export async function paintOnce(root: HTMLElement, showings: readonly ((copy: HTMLElement) => void)[]): Promise<void> {
  if (document.hidden) return;
  const copy = root.cloneNode(true) as HTMLElement;
  copy.className = "ui is-playing is-painted";
  copy.setAttribute("aria-hidden", "true");
  copy.inert = true;
  for (const page of copy.querySelectorAll(".screen")) page.remove();
  // Not beside the real one: that is under the loading screen, and what is covered need not be painted.
  document.body.append(copy);
  let late = false;
  let enough = (): void => {};
  const most = setTimeout(() => {
    late = true;
    enough();
  }, MOST_MS);
  const picture = (): Promise<void> =>
    new Promise((done) => {
      enough = done;
      requestAnimationFrame(() => done());
    });
  for (const show of showings) {
    await picture();
    if (late) break;
    show(copy);
  }
  // The last one has been painted when the next picture begins.
  if (!late) await picture();
  clearTimeout(most);
  copy.remove();
}
