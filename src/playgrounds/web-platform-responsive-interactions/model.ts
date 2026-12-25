// Purpose: after this, the reader can answer "the letter comes late: did it wait, was my code slow, or the drawing?"
// Insight: when keys come faster than the work is done, waiting grows from key to key. Showing the letter first and
// giving up outdated work removes the wait, although the search itself is as slow as before.
//
// The view measures real key presses in the reader's own browser. The search is made slow on purpose.
// `simulate` is a small copy of the same thing for tests and for the numbers in the lesson.

export type Way = "all" | "first";
export type Rows = "all" | "fifty";
export type Device = "phone" | "own";
export interface Setup { way: Way; rows: Rows; device: Device }

export const COUNT = 4000, LIMIT = 50, SLICE = 8, GOOD = 200, WORD = "chair", GAP = 120;
/** ms to look at all orders, and ms to draw one row. The second is only added for the phone. */
export const COST: Record<Device, { search: number; row: number }> = { phone: { search: 240, row: 0.03 }, own: { search: 60, row: 0 } };

const NAMES = ["Lena", "Tariq", "Mo", "Ines", "Piet", "Sana", "Karl"], THINGS = ["chair", "table", "lamp", "shelf", "bench"];
export const ORDERS = Array.from({ length: COUNT }, (_, i) => `${1000 + i} ${NAMES[i % NAMES.length]}, ${1 + (i % 4)} x ${THINGS[i % THINGS.length]}`);

/** One key press in three parts, and the time until the list belongs to it. */
export interface Key { wait: number; work: number; draw: number }
export const total = (k: Key) => k.wait + k.work + k.draw;
export const worst = (keys: Key[]) => keys.reduce((a, b) => (total(b) > total(a) ? b : a));

/** Orders that must be looked at, and rows that are drawn. */
export function effort(text: string, rows: Rows): { looked: number; drawn: number } {
  let drawn = 0;
  for (let i = 0; i < COUNT; i++) if (ORDERS[i].toLowerCase().includes(text) && ++drawn === LIMIT && rows === "fifty") return { looked: i + 1, drawn };
  return { looked: COUNT, drawn };
}

/** Five keys, one every GAP ms, one thread. */
export function simulate({ way, rows, device }: Setup): Key[] {
  const c = COST[device], keys: Key[] = [];
  let free = 0; // when the thread is free again
  for (let i = 0; i < WORD.length; i++) {
    const at = i * GAP, start = Math.max(at, free);
    const e = effort(WORD.slice(0, i + 1), rows), work = (e.looked / COUNT) * c.search, draw = e.drawn * c.row + 8;
    if (way === "all") {
      keys.push({ wait: start - at, work, draw });
      free = start + work + draw;
    } else {
      keys.push({ wait: start - at, work: 0, draw: 8 + SLICE }); // the letter; the search follows in slices
      const list = start + 8 + SLICE + work; // when the list is ready to be drawn, unless a newer key comes first
      free = i + 1 < WORD.length && list > at + GAP ? at + GAP + SLICE / 2 : list + draw;
    }
  }
  return keys;
}

export interface Run { setup: Setup; keys: Key[] }
export interface State { setup: Setup; runs: Run[]; prediction: keyof Key | null }
export type Action =
  | { type: "setup"; change: Partial<Setup> }
  | { type: "start" }
  | { type: "key"; setup: Setup; key: Key }
  | { type: "predict"; value: keyof Key }
  | { type: "reset" };

export const init = (): State => ({ setup: { way: "all", rows: "all", device: "phone" }, runs: [], prediction: null });
export const same = (a: Setup, b: Setup) => a.way === b.way && a.rows === b.rows && a.device === b.device;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "setup": return { ...s, setup: { ...s.setup, ...a.change } };
    case "start": return { ...s, runs: s.runs.filter((r) => !same(r.setup, s.setup)) };
    case "key": {
      const old = s.runs.find((r) => same(r.setup, a.setup));
      const run = { setup: a.setup, keys: [...(old?.keys ?? []), a.key].slice(-30) };
      return { ...s, runs: old ? s.runs.map((r) => (r === old ? run : r)) : [...s.runs, run] };
    }
    case "predict": return s.runs.length ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
