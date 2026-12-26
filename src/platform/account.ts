// What somebody has been given for playing. Until the Atoshi app is linked this is a test: a number on the
// phone, which the pages call a test balance. No token, no wallet and no server hangs on it, so whoever
// changes it on their own phone has changed nothing but what they see.
import type { Memory } from "../season/desk";
import type { Due } from "../season/due";
import { FORCE } from "../season/rewards";

export interface Account {
  /** ATOS that are still to be verified. */
  readonly atos: number;
  /** Until when the force of the day's first match lasts, or 0 if there was none. */
  readonly boostUntil: number;
  /** Gives whatever of this has not been given before, and says what that was. */
  give(due: readonly Due[]): readonly Due[];
}

const KEY = "blockcourt.account";
/** So many names are remembered of what comes every day and every week. A season that is over stays due for good, so those are all kept. */
const KEPT = 24;
const FOR_GOOD = "league:";
const HOUR = 3_600_000;

interface Kept {
  readonly atos: number;
  readonly until: number;
  readonly given: readonly string[];
}

const EMPTY: Kept = { atos: 0, until: 0, given: [] };
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

function read(text: string): Kept {
  try {
    const kept = JSON.parse(text) as Partial<Record<keyof Kept, unknown>> | null;
    const { atos, until, given } = kept ?? {};
    return isCount(atos) && isCount(until) && Array.isArray(given) && given.every((id) => typeof id === "string") ? { atos, until, given } : EMPTY;
  } catch {
    return EMPTY;
  }
}

export class TestAccount implements Account {
  private kept: Kept;

  constructor(
    private readonly memory: Memory,
    private readonly now: () => number,
  ) {
    this.kept = read(memory.read(KEY));
  }

  get atos(): number {
    return this.kept.atos;
  }

  get boostUntil(): number {
    return this.kept.until;
  }

  give(due: readonly Due[]): readonly Due[] {
    const { given } = this.kept;
    const fresh = due.filter(({ id }) => !given.includes(id));
    if (fresh.length === 0) return fresh;
    const names = [...given, ...fresh.map(({ id }) => id)];
    const passing = names.filter((id) => !id.startsWith(FOR_GOOD)).slice(-KEPT);
    this.kept = {
      atos: this.kept.atos + fresh.reduce((sum, { atos }) => sum + atos, 0),
      until: fresh.some(({ boost }) => boost > 0) ? this.now() + FORCE.boost.hours * HOUR : this.kept.until,
      given: [...names.filter((id) => id.startsWith(FOR_GOOD)), ...passing],
    };
    this.memory.save(KEY, JSON.stringify(this.kept));
    return fresh;
  }
}
