/** The address of the page that is open, at `path`, with some of what is `asked` of it changed, or taken out where it says null. */
export function pageAddress(path: string, asked: URLSearchParams, changes: Readonly<Record<string, string | null>>): string {
  const next = new URLSearchParams(asked);
  for (const [name, value] of Object.entries(changes)) {
    if (value === null) next.delete(name);
    else next.set(name, value);
  }
  const query = next.toString();
  // With two strokes at its front, however they are written, a browser would take it for the address of another website.
  const here = path.replace(/^[\s/\\]+/, "/");
  return query === "" ? here : `${here}?${query}`;
}
