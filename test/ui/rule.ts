/** Words that only join others. In the middle of a label they stay small. */
const SMALL = ["a", "an", "the", "and", "or", "of", "on", "in", "to", "at", "by", "for", "with", "as"];

/** The rule for whatever a button says: the first word, the last word and every main word between them begin with a capital. */
export function asTheRuleSays(label: string): string {
  const words = label.split(" ");
  return words
    .map((word, i) => {
      const middle = i > 0 && i < words.length - 1;
      return middle && SMALL.includes(word.toLowerCase()) ? word.toLowerCase() : word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}
