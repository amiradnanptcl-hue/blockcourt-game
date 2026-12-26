// Copying a piece of text for the person to paste elsewhere.

/** Copies `text` by whichever way this page has. False if it has none. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Refused, as some apps' web views do.
  }
  // A page that did not come over a secure connection has no clipboard to write to, but can copy what is selected on it.
  const box = document.createElement("textarea");
  box.value = text;
  // So that no keyboard comes up for it.
  box.readOnly = true;
  box.style.cssText = "position:fixed;top:0;left:0;opacity:0;user-select:text;-webkit-user-select:text";
  document.body.append(box);
  box.select();
  box.setSelectionRange(0, text.length);
  let done = false;
  try {
    done = document.execCommand("copy");
  } catch {
    // Not that way either.
  }
  box.remove();
  return done;
}
