// Splitting-the-monolith playground: invoices move out of a shop, one working day at a time.
//
// After this, the reader can answer: at which step of a move can you no longer go back, and what
// keeps the way back open? (Switching the route back takes a second. From the day the new service
// takes the writes, the old database misses them, unless they are copied back.)
//
// Two faults are planted, and they always show up in the same way:
// - rounding: the new service gets some amounts wrong. Comparing answers finds it; so do customers.
// - load: the new service breaks down on its fourth day of taking writes. Comparing cannot find that.
// Plain state + a pure step function.

export type Reads = "shop" | "compare" | "service";
export type Writes = "shop" | "service" | "both";

export const OPENED = 1000; // invoices customers open per day
export const WRITTEN = 200; // invoices written per day
export const WRONG = 12; // of the opened ones, how many the new service gets wrong
export const BREAKS_AFTER = 3; // days of writes before the overload
export const MAX_DAYS = 14;

/** Which database holds the invoices written on that day. None: the day's writes failed. */
export interface Day { shop: boolean; service: boolean }
export type Prediction = "same" | "missing" | "amounts";
export interface State {
  reads: Reads;
  writes: Writes;
  days: Day[];
  rounding: "hidden" | "found" | "fixed";
  load: "hidden" | "down" | "fixed";
  /** days on which the new service took the writes */
  writeDays: number;
  wrongShown: number;
  failed: number;
  /** the most invoices that customers could not find at any moment */
  worstMissing: number;
  wentBack: number;
  retired: boolean;
  prediction: Prediction | null;
  revealed: boolean;
}
export type Action =
  | { type: "reads"; value: Reads }
  | { type: "writes"; value: Writes }
  | { type: "day" }
  | { type: "fix" }
  | { type: "back" }
  | { type: "retire" }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

export const init = (): State => ({
  reads: "shop", writes: "shop", days: [], rounding: "hidden", load: "hidden", writeDays: 0,
  wrongShown: 0, failed: 0, worstMissing: 0, wentBack: 0, retired: false, prediction: null, revealed: false,
});

/** The database whose answer the customer sees. */
export const answering = (s: State): keyof Day => (s.reads === "service" ? "service" : "shop");

/** Days written somewhere, and absent from the database that answers. */
export const lostDays = (s: State) => s.days.filter((d) => (d.shop || d.service) && !d[answering(s)]).length;
export const missing = (s: State) => lostDays(s) * WRITTEN;

/** What going back would cost right now. */
export const missingIfBack = (s: State) => s.days.filter((d) => d.service && !d.shop).length * WRITTEN;

export const canRetire = (s: State) =>
  s.reads === "service" && s.writes !== "shop" && s.rounding === "fixed" && s.load === "fixed" && !missing(s);

const seen = (s: State): State => {
  const m = missing(s);
  return { ...s, worstMissing: Math.max(s.worstMissing, m), revealed: s.revealed || m > 0 };
};
/** With the writes gone, the new service recovers and the team repairs the overload. */
const relieved = (s: State): State => (s.load === "down" && s.writes === "shop" ? { ...s, load: "fixed" } : s);

function day(s: State): State {
  const takes = s.writes !== "shop";
  const load = s.load === "hidden" && takes && s.writeDays >= BREAKS_AFTER ? "down" : s.load;
  const down = load === "down";
  const stored: Day = down ? { shop: false, service: false } : { shop: s.writes !== "service", service: true };
  const reading = !down && s.reads !== "shop";
  return seen({
    ...s, load,
    days: [...s.days, stored],
    writeDays: s.writeDays + (takes && !down ? 1 : 0),
    failed: s.failed + (down ? WRITTEN + (s.reads === "service" ? OPENED : 0) : 0),
    wrongShown: s.wrongShown + (reading && s.reads === "service" && s.rounding !== "fixed" ? WRONG : 0),
    rounding: reading && s.rounding === "hidden" ? "found" : s.rounding,
  });
}

export function step(s: State, a: Action): State {
  if (s.retired && a.type !== "reset") return s;
  switch (a.type) {
    case "reads": return seen({ ...s, reads: a.value });
    case "writes": return seen(relieved({ ...s, writes: a.value }));
    case "day": return s.days.length >= MAX_DAYS ? s : day(s);
    case "fix": return s.rounding === "found" ? { ...s, rounding: "fixed" } : s;
    case "back": {
      const moved = s.reads === "service" || s.writes !== "shop";
      if (!moved) return s;
      const t = seen(relieved({ ...s, reads: "shop", writes: "shop", wentBack: s.wentBack + 1 }));
      return { ...t, revealed: t.revealed || s.writeDays > 0 };
    }
    case "retire": return canRetire(s) ? { ...s, retired: true } : s;
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
