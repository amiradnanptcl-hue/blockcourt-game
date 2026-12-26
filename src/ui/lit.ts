/**
 * Changes the words of an element that holds nothing else. Where there are some they are changed as they
 * stand: to put new ones in has the browser build that corner of the page again, and takes five times as long.
 */
export function put(el: HTMLElement, text: string): void {
  const words = el.firstChild;
  if (text !== "" && words?.nodeType === 3 && words === el.lastChild) (words as Text).data = text;
  else el.textContent = text;
}

/** Writes a word in lit letters: once to be lit, and once to be the dark edge under it (`.lit` in style.css). */
export function lit(el: HTMLElement, text: string): void {
  el.dataset["text"] = text;
  if (el.firstElementChild) put(el.firstElementChild as HTMLElement, text);
}

/** How wide words are on the page. To ask has the whole page laid out, so it is asked once for each. */
export class Widths {
  private readonly known = new Map<string, number>();

  /** `el` holds the words `text` and nothing else. */
  of(el: HTMLElement, text: string): number {
    const known = this.known.get(text);
    if (known !== undefined) return known;
    const wide = el.offsetWidth;
    if (wide > 0) this.known.set(text, wide);
    return wide;
  }
}

/** What is to begin at the end of this piece of work, and the class that has it move. */
const due = new Map<HTMLElement, string>();

/** Plays a CSS animation from the beginning, even if it is still running. */
export function restart(el: HTMLElement, cls: string): void {
  el.classList.remove(cls);
  if (due.size === 0) queueMicrotask(begin);
  due.set(el, cls);
}

/** Ends one, or one that was about to begin. */
export function stop(el: HTMLElement, cls: string): void {
  el.classList.remove(cls);
  due.delete(el);
}

function begin(): void {
  // The browser has to have seen them without it first. To ask for a style makes it look, once for all of
  // them. To ask for a size, as is often done, would have it lay the whole page out in the middle of a picture.
  const [first] = due.keys();
  if (first) void getComputedStyle(first).animationName;
  for (const [el, cls] of due) el.classList.add(cls);
  due.clear();
}
