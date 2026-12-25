// Vec growth playground: a usage meter that keeps one counter per customer in a Vec.
//
// Purpose. After this, the reader can answer: "Why does Rust refuse to let me keep a reference
// into a Vec while I push?" The push may move the Vec to a bigger block and free the old one. A
// slot number stays right after the move, and a reference would not.
// Second outcome: count the key hashes that contains_key + insert, get + insert and entry need.
//
// Growth (1 to 4, then doubling) and the hash counts were measured with rustc 1.90. The growth
// rule is today's behaviour, not a promise. The model always moves when it grows; a real
// allocator can sometimes extend the block where it is. Hashes for resizing the map are left out.
//
// The state is the reader's list of events plus three choices, and the run is computed from them,
// so switching a choice replays the same events.

export type Hold = "raw" | "checked" | "index";
export type Find = "contains" | "get" | "entry";
export type Room = "full" | "spare";
export type Guess = "new" | "old" | "none";
export const ANSWER: Guess = "old";
export const UNITS = 10;
export const MAX_EVENTS = 14;
export const START = ["none", "c1", "c2", "c3"];

/** An event carries a customer, or null if it came without one. */
export interface Ev { customer: string | null }
export interface Block { name: string; cap: number; counters: { who: string; units: number }[] }
export interface Run {
  compiles: boolean;
  live: Block;
  old: Block[];
  /** The block the reference to counter 0 points into, or null when a slot number is used. */
  target: string | null;
  pushes: number;
  moves: number;
  copied: number;
  sent0: number;
  lost: number;
  hashes: Record<Find, number>;
}
export interface State { events: Ev[]; hold: Hold; find: Find; room: Room; guess: Guess | null; revealed: boolean; done: string[] }
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "known" } | { type: "fresh" } | { type: "anon" } | { type: "undo" }
  | { type: "hold"; hold: Hold }
  | { type: "find"; find: Find }
  | { type: "room"; room: Room }
  | { type: "reset" };

/** The capacity that push asks for when a Vec of 8-byte items is full. */
export const grow = (cap: number): number => Math.max(cap * 2, 4);

/** Keys hashed for one event: [customer already in the map, new customer]. */
export const HASHES: Record<Find, [number, number]> = { contains: [2, 3], get: [1, 2], entry: [1, 1] };

export function simulate(s: Pick<State, "events" | "hold" | "room">): Run {
  const name = (i: number) => `block ${String.fromCharCode(65 + i)}`;
  const live: Block = { name: name(0), cap: s.room === "full" ? 4 : 8, counters: START.map((who) => ({ who, units: 0 })) };
  const run: Run = {
    compiles: s.hold !== "checked", live, old: [], target: s.hold === "index" ? null : live.name,
    pushes: 0, moves: 0, copied: 0, sent0: 0, lost: 0, hashes: { contains: 0, get: 0, entry: 0 },
  };
  if (!run.compiles) return run;
  for (const e of s.events) {
    if (e.customer === null) {
      run.sent0 += UNITS;
      const at = run.target === null ? run.live : [run.live, ...run.old].find((b) => b.name === run.target)!;
      at.counters[0].units += UNITS;
      if (at !== run.live) run.lost += UNITS;
      continue;
    }
    let slot = run.live.counters.findIndex((c) => c.who === e.customer);
    const isNew = slot < 0;
    for (const f of Object.keys(HASHES) as Find[]) run.hashes[f] += HASHES[f][isNew ? 1 : 0];
    if (isNew) {
      if (run.live.counters.length === run.live.cap) {
        run.moves++;
        run.copied += run.live.counters.length;
        run.old.push(run.live);
        run.live = { name: name(run.moves), cap: grow(run.live.cap), counters: run.live.counters.map((c) => ({ ...c })) };
      }
      run.pushes++;
      run.live.counters.push({ who: e.customer, units: 0 });
      slot = run.live.counters.length - 1;
    }
    run.live.counters[slot].units += UNITS;
  }
  return run;
}

export const CHALLENGES = [
  { id: "lose", text: "Without the checker, make units disappear into a freed block." },
  { id: "lucky", text: "Without the checker, push a customer and lose nothing. This is the run your tests see." },
  { id: "strict", text: "Give the Vec room to spare, turn rustc on, and see whether it lets you through." },
  { id: "fixed", text: "Replay a run that lost units, with a slot number." },
  { id: "hash", text: "Find a run in which entry hashes at most half as many keys as contains_key + insert." },
];

export const init = (): State => ({ events: [{ customer: "c1" }, { customer: null }], hold: "raw", find: "contains", room: "full", guess: null, revealed: false, done: [] });

function settle(s: State): State {
  const run = simulate(s);
  const raw = simulate({ ...s, hold: "raw" });
  const anonAfterPush = s.events.findIndex((e) => e.customer !== null && !START.includes(e.customer));
  const won = [
    run.lost > 0 && "lose",
    s.hold === "raw" && run.lost === 0 && anonAfterPush >= 0 && s.events.slice(anonAfterPush).some((e) => e.customer === null) && "lucky",
    s.hold === "checked" && s.room === "spare" && "strict",
    s.hold === "index" && raw.lost > 0 && "fixed",
    s.find === "entry" && run.hashes.entry > 0 && run.hashes.entry * 2 <= run.hashes.contains && "hash",
  ].filter((x): x is string => !!x);
  return { ...s, revealed: s.revealed || run.lost > 0, done: [...new Set([...s.done, ...won])] };
}

export function step(s: State, a: Action): State {
  const add = (customer: string | null) => (s.events.length >= MAX_EVENTS ? s : settle({ ...s, events: [...s.events, { customer }] }));
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    case "known": return add(START[1 + (s.events.filter((e) => e.customer !== null && START.includes(e.customer)).length % 3)]);
    case "fresh": return add(`c${START.length + s.events.filter((e) => e.customer !== null && !START.includes(e.customer)).length}`);
    case "anon": return add(null);
    case "undo": return s.events.length ? settle({ ...s, events: s.events.slice(0, -1) }) : s;
    case "hold": return settle({ ...s, hold: a.hold });
    case "find": return settle({ ...s, find: a.find });
    case "room": return settle({ ...s, room: a.room });
    case "reset": return init();
  }
}
