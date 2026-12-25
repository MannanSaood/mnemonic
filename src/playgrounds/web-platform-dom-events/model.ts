// Purpose: after this, the reader can answer "which listeners hear this click, and why does the new row work or not?"
// Insight: an event passes every parent on its way up, so one listener on the table also serves rows that
// did not exist when it was added.
//
// The view uses a real table with real listeners. This model holds the same rules, so that the outcome of
// each setting can be tested, and remembers what the reader's own clicks did.

export type Mode = "each" | "one";
export const PATH = ["page", "table", "row", "cell", "button"] as const;
export type Stop = (typeof PATH)[number];

/** The trip of a click: down the path, then up. `stopAt` calls stopPropagation on the way up. */
export function trip(stopAt: Stop | null): { down: Stop[]; up: Stop[] } {
  const up = [...PATH].reverse();
  return { down: [...PATH], up: stopAt ? up.slice(0, up.indexOf(stopAt) + 1) : up };
}

export interface Row { id: number; /** arrived after the listeners were added */ late: boolean; shipped: boolean }
export interface Click { id: number; late: boolean; shipped: boolean; seen: boolean; path: string[]; mode: Mode; stopped: boolean }
export interface State {
  mode: Mode;
  stop: boolean;
  rows: Row[];
  clicks: number;
  /** clicks that the page heard */
  seen: number;
  last: Click | null;
  /** did a late row work, for each way */
  late: { each: boolean | null; one: boolean | null };
  measured: { each: number; one: number } | null;
  prediction: "yes" | "no" | "error" | null;
}
export const init = (): State => ({
  mode: "each", stop: false, rows: [4180, 4181, 4182].map((id) => ({ id, late: false, shipped: false })),
  clicks: 0, seen: 0, last: null, late: { each: null, one: null }, measured: null, prediction: null,
});

/** What a click on this row's button does. */
export function outcome(s: State, row: Row): { shipped: boolean; seen: boolean } {
  const up = trip(s.stop ? "button" : null).up;
  const heard = s.mode === "one" ? up.includes("table") : !row.late;
  return { shipped: heard, seen: up.includes("page") };
}

export function why(c: Click): string {
  if (c.mode === "one") return c.shipped ? `The event came up to the table, whose listener found the button of order ${c.id}.` : "The button stopped the event, so it never came up to the table.";
  if (c.shipped) return `The button of order ${c.id} has a listener of its own.`;
  return `The button of order ${c.id} was not in the page when the listeners were added. The event passed, and nobody was waiting for it.`;
}

export type Action =
  | { type: "mode"; mode: Mode }
  | { type: "stop" }
  | { type: "add" }
  | { type: "clicked"; id: number; shipped: boolean; seen: boolean; path: string[] }
  | { type: "measured"; each: number; one: number }
  | { type: "predict"; value: "yes" | "no" | "error" }
  | { type: "reset" };

export function step(s: State, a: Action): State {
  switch (a.type) {
    // the page is set up again: rows that are there now count as present from the start only for "each"
    case "mode": return { ...s, mode: a.mode, last: null };
    case "stop": return { ...s, stop: !s.stop };
    case "add": return s.rows.length >= 6 ? s : { ...s, rows: [{ id: Math.max(...s.rows.map((r) => r.id)) + 1, late: true, shipped: false }, ...s.rows] };
    case "clicked": {
      const row = s.rows.find((r) => r.id === a.id);
      if (!row) return s;
      const last: Click = { id: a.id, late: row.late, shipped: a.shipped, seen: a.seen, path: a.path, mode: s.mode, stopped: s.stop };
      return {
        ...s, last, clicks: s.clicks + 1, seen: s.seen + (a.seen ? 1 : 0),
        rows: s.rows.map((r) => (r.id === a.id ? { ...r, shipped: r.shipped || a.shipped } : r)),
        late: row.late && !s.stop ? { ...s.late, [s.mode]: a.shipped } : s.late,
      };
    }
    case "measured": return { ...s, measured: { each: a.each, one: a.one } };
    case "predict": return s.late.each !== null ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
