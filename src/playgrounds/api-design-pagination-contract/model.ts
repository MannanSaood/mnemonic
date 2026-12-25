// After this, the reader can answer: what goes wrong when a list changes while I page through it,
// and why must only the server know what a cursor means?
export const SIZE = 4;
export const FIRST = 101;
export const START = 12;
const LAST_AT_START = FIRST + START - 1;

export interface Reader { pages: number[][]; done: boolean; error: boolean }
export interface State {
  /** live orders, newest first */
  live: number[];
  next: number;
  offset: Reader;
  cursor: Reader;
  builtBy: "server" | "client";
  /** whether the server has changed what a cursor holds since the cursor client got its last one */
  changed: boolean;
  events: string[];
  prediction: string | null;
}
export type Action =
  | { type: "predict"; value: string }
  | { type: "read" }
  | { type: "arrive" }
  | { type: "remove"; id: number }
  | { type: "builtBy"; value: "server" | "client" }
  | { type: "change" }
  | { type: "finish" }
  | { type: "reset" };

const reader = (): Reader => ({ pages: [], done: false, error: false });
export const init = (): State => ({
  live: Array.from({ length: START }, (_, i) => LAST_AT_START - i), next: LAST_AT_START + 1,
  offset: reader(), cursor: reader(), builtBy: "server", changed: false, events: [], prediction: null,
});

const got = (r: Reader) => r.pages.flat();
export const repeats = (r: Reader): number => got(r).length - new Set(got(r)).size;
/** Orders that were there from the start, still exist, and lie in the part the reader believes it has read. */
export function missed(s: State, which: "offset" | "cursor"): number[] {
  const r = s[which], have = new Set(got(r)), old = s.live.filter((id) => id <= LAST_AT_START && !have.has(id));
  if (which === "offset") return r.done ? old : old.filter((id) => s.live.indexOf(id) < r.pages.length * SIZE);
  const last = got(r).at(-1);
  return last === undefined ? [] : old.filter((id) => id > last);
}

function readOffset(s: State): Reader {
  const r = s.offset;
  if (r.done) return r;
  const page = s.live.slice(r.pages.length * SIZE, (r.pages.length + 1) * SIZE);
  return { ...r, pages: page.length ? [...r.pages, page] : r.pages, done: page.length < SIZE };
}
function readCursor(s: State): Reader {
  const r = s.cursor;
  if (r.done || r.error) return r;
  if (s.changed && s.builtBy === "client" && r.pages.length > 0) return { ...r, error: true };
  const last = got(r).at(-1) ?? Infinity;
  const rest = s.live.filter((id) => id < last), page = rest.slice(0, SIZE);
  return { ...r, pages: page.length ? [...r.pages, page] : r.pages, done: rest.length <= SIZE };
}
const note = (s: State, text: string): string[] => [text, ...s.events].slice(0, 6);
const read = (s: State): State => {
  const offset = readOffset(s), cursor = readCursor(s);
  return { ...s, offset, cursor, events: note(s, `Both clients asked for page ${Math.max(offset.pages.length, cursor.pages.length)}.`) };
};
export const finished = (s: State) => s.offset.done && (s.cursor.done || s.cursor.error);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return { ...s, prediction: a.value };
    case "read": return finished(s) ? s : read(s);
    case "arrive": return s.live.length >= 20 ? s : { ...s, live: [s.next, ...s.live], next: s.next + 1, events: note(s, `Order ${s.next} arrived. Everything moved down by one.`) };
    case "remove": return s.live.includes(a.id) ? { ...s, live: s.live.filter((x) => x !== a.id), events: note(s, `Order ${a.id} was deleted. Everything below it moved up by one.`) } : s;
    case "builtBy": return { ...s, builtBy: a.value, cursor: { ...s.cursor, error: false } };
    case "change": return { ...s, changed: true, events: note(s, "You changed what a cursor holds.") };
    case "finish": { let t = s; for (let i = 0; i < 12 && !finished(t); i++) t = read(t); return t; }
    case "reset": return init();
  }
}
