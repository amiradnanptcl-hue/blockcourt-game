// Short vibration where the phone supports it. iPhones do not offer this to web pages.

const RELEASE = 10;
const PERFECT = 22;
const MAKE = [18, 45, 34];

function buzz(pattern: number | number[]): void {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // Some web views throw instead of returning false.
  }
}

export const haptics = {
  release: () => buzz(RELEASE),
  perfect: () => buzz(PERFECT),
  make: () => buzz(MAKE),
};
