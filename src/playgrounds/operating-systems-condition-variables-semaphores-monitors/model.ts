// Purpose: after this, the reader can answer "A thread looked, saw nothing to do and went to
// sleep. How can it miss a wake that was sent in between, and what stops that?"
// Insight: a wake is not stored anywhere. So the kernel compares a word in memory at the moment
// it puts the thread in its queue, and refuses to let it sleep if the word has changed. A mark
// left in the same word tells the other side when it can skip the wake call altogether.

export type Version = "blind" | "compare" | "mark";
export const VERSIONS: Version[] = ["blind", "compare", "mark"];
export const VERSION_LABEL: Record<Version, string> = { blind: "Just sleep", compare: "Sleep if unchanged", mark: "Unchanged, with a mark" };
export type Word = "empty" | "events" | "asleep";
export type WriterAt = "look" | "sleep" | "asleep" | "take";
export type RequestAt = "put" | "wake";
export type Guess = "stuck" | "kept" | "never";
export type Who = "writer" | "request";

export interface State {
  version: Version;
  word: Word;
  waiting: number; // events in the buffer
  written: number;
  writer: WriterAt;
  request: RequestAt;
  old: Word; // what the word held when the request replaced it
  calls: number; // system calls by both threads
  steps: number;
  note: string;
  /** Versions in which the reader has left an event behind a sleeping writer. */
  stuckIn: Version[];
  refused: Version[];
  guess: Guess | null;
  tried: boolean; // the reader asked for every order
}
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "version"; version: Version }
  | { type: "step"; who: Who }
  | { type: "bad" }
  | { type: "all" }
  | { type: "reset" };

const machine = { word: "empty", waiting: 0, written: 0, writer: "look", request: "put", old: "empty", calls: 0, steps: 0, note: "" } as const;
export const init = (): State => ({ ...machine, version: "blind", stuckIn: [], refused: [], guess: null, tried: false });

/** An event is in the buffer, the writer sleeps, and no wake is on its way. */
export const stuck = (s: State) => s.writer === "asleep" && s.waiting > 0 && s.request === "put";

function writerStep(s: State): State {
  switch (s.writer) {
    case "look":
      if (s.word === "events") return { ...s, writer: "take", note: "The writer looks and sees events." };
      return s.version === "mark"
        ? { ...s, word: "asleep", writer: "sleep", note: "The writer finds nothing, and leaves a mark in the word: I am going to sleep." }
        : { ...s, writer: "sleep", note: "The writer looks and finds nothing. It is not asleep yet." };
    case "sleep": {
      const expected: Word = s.version === "mark" ? "asleep" : "empty";
      if (s.version !== "blind" && s.word !== expected)
        return { ...s, calls: s.calls + 1, writer: "look", refused: [...new Set([...s.refused, s.version])], note: "The kernel compares, sees that the word has changed, and sends the writer back to look." };
      return { ...s, calls: s.calls + 1, writer: "asleep", note: s.version === "blind" ? "The kernel puts the writer to sleep without a question." : "The word is unchanged, so the kernel puts the writer in its queue." };
    }
    case "take":
      return { ...s, word: "empty", written: s.written + s.waiting, waiting: 0, writer: "look", note: "The writer takes what is there and ships it." };
    case "asleep":
      return s;
  }
}

function requestStep(s: State): State {
  if (s.request === "put") return { ...s, old: s.word, word: "events", waiting: s.waiting + 1, request: "wake", note: "The request adds an event and sets the word." };
  if (s.version === "mark" && s.old !== "asleep") return { ...s, request: "put", note: "There was no mark, so nobody sleeps. The request skips the wake call." };
  const woke = s.writer === "asleep";
  return { ...s, calls: s.calls + 1, request: "put", writer: woke ? "look" : s.writer, note: woke ? "The kernel finds the writer in its queue and wakes it." : "The kernel looks in its queue, finds nobody, and does nothing." };
}

export function move(s: State, who: Who): State {
  if (who === "writer" && s.writer === "asleep") return s;
  const t = who === "writer" ? writerStep(s) : requestStep(s);
  const next = { ...t, steps: s.steps + 1 };
  return stuck(next) && !next.stuckIn.includes(next.version) ? { ...next, stuckIn: [...next.stuckIn, next.version] } : next;
}

/** The order in which a wake arrives between the look and the sleep. */
export const BAD: Who[] = ["writer", "request", "request", "writer"];
/** Every way to mix the two steps of the writer with the two steps of the request. */
export const ORDERS: Who[][] = (() => {
  const out: Who[][] = [];
  const go = (w: number, r: number, acc: Who[]) => {
    if (!w && !r) out.push(acc);
    if (w) go(w - 1, r, [...acc, "writer"]);
    if (r) go(w, r - 1, [...acc, "request"]);
  };
  go(2, 2, []);
  return out;
})();
export const fresh = (version: Version): State => ({ ...init(), version });
export const badOrders = (version: Version) => ORDERS.filter((o) => stuck(o.reduce(move, fresh(version)))).length;

export const EVENTS = 1000;
export const SHIP_US = 50; // one trip of the writer, whatever the batch size
export const PACE = { quiet: { gap: 200, label: "one every 200 µs" }, busy: { gap: 10, label: "one every 10 µs" } } as const;
export type Pace = keyof typeof PACE;

/** Wake calls for 1,000 events at a steady pace. The writer takes everything that waits, then ships it. */
export function wakeCalls(version: Version, pace: Pace): number {
  let freeAt = 0, slept = 0;
  for (let i = 0; i < EVENTS; ) {
    const at = i * PACE[pace].gap;
    if (at >= freeAt) { slept++; freeAt = at + SHIP_US; i++; continue; } // the writer was asleep
    while (i < EVENTS && i * PACE[pace].gap < freeAt) i++; // these wait for the next trip
    freeAt += SHIP_US;
  }
  return version === "mark" ? slept : EVENTS;
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return { ...s, guess: a.guess };
    case "version": return { ...s, ...machine, version: a.version };
    case "step": return move(s, a.who);
    case "bad": return BAD.reduce(move, { ...s, ...machine } as State);
    case "all": return { ...s, tried: true };
    case "reset": return init();
  }
}
