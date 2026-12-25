// After this, the reader can answer: sales arrive late, so when may the total for 10 to 11 be
// published, and what stops it from being published at all? (When the slowest input is past 11:00
// plus the wait. A silent input is the slowest of all.)
//
// A small simulation. Input one has shop tills (online) and train tills, which
// have no connection until 11:00 and send those sales late. Input two is
// the web shop. Times are minutes of the day. The job handles events in the order in which they arrive.

export type Mode = "event" | "arrival";
export const FROM = 600, HOUR_END = 660, NEXT_END = 720, STOP = 810, EUROS = 10, IDLE_AFTER = 15;
export interface Sale { input: "tills" | "web"; kind: "shop" | "train" | "web"; at: number; seen: number }

export interface State { delay: number; wait: number; mode: Mode; silent: boolean; dropIdle: boolean; ran: boolean; guess: string | null }
export type Action =
  | { type: "guess"; value: string } | { type: "run" } | { type: "delay"; value: number } | { type: "wait"; value: number }
  | { type: "mode"; value: Mode } | { type: "silent"; on: boolean } | { type: "dropIdle"; on: boolean } | { type: "reset" };
export const init = (): State => ({ delay: 30, wait: 0, mode: "event", silent: false, dropIdle: false, ran: false, guess: null });

/** All sales, in the order in which they arrive. */
export function sales(s: State): Sale[] {
  const out: Sale[] = [];
  for (let at = FROM + 4; at < STOP; at += 10) out.push({ input: "tills", kind: "shop", at, seen: at });
  for (let at = FROM + 9; at < STOP; at += 15) out.push({ input: "tills", kind: "train", at, seen: at < HOUR_END ? at + s.delay : at });
  for (let at = FROM + 7; at < STOP; at += 10) if (!s.silent || at < 650) out.push({ input: "web", kind: "web", at, seen: at });
  return out.sort((a, b) => a.seen - b.seen || a.at - b.at);
}
export interface Total { truth: number; shown: number; published: number | null }
export interface Result { list: (Sale & { missed: boolean })[]; ten: Total; eleven: Total; behind: number }

export function result(s: State): Result {
  const list = sales(s), inHour = (t: number, end: number) => t >= end - 60 && t < end;
  const truth = (end: number) => list.filter((x) => inHour(x.at, end)).length * EUROS;
  if (s.mode === "arrival") {
    const by = (end: number): Total => ({ truth: truth(end), shown: list.filter((x) => inHour(x.seen, end)).length * EUROS, published: end });
    return { list: list.map((x) => ({ ...x, missed: inHour(x.at, HOUR_END) && x.seen >= HOUR_END })), ten: by(HOUR_END), eleven: by(NEXT_END), behind: 0 };
  }
  const newest: Record<Sale["input"], number> = { tills: 0, web: 0 }, seen: Record<Sale["input"], number> = { tills: FROM, web: FROM };
  let mark = 0;
  const closed = new Map<number, number>(), sums = new Map([[HOUR_END, 0], [NEXT_END, 0]]), missed = new Set<Sale>();
  for (const x of list) {
    if (x.seen > STOP) break;
    newest[x.input] = Math.max(newest[x.input], x.at);
    seen[x.input] = x.seen;
    const end = (Math.floor(x.at / 60) + 1) * 60;
    if (closed.has(end)) missed.add(x);
    else if (sums.has(end)) sums.set(end, sums.get(end)! + EUROS);
    const inputs = (["tills", "web"] as const).filter((i) => !s.dropIdle || x.seen - seen[i] <= IDLE_AFTER);
    mark = Math.max(mark, Math.min(...inputs.map((i) => newest[i])) - s.wait);
    for (const e of sums.keys()) if (mark >= e && !closed.has(e)) closed.set(e, x.seen);
  }
  const total = (end: number): Total => ({ truth: truth(end), shown: sums.get(end)!, published: closed.get(end) ?? null });
  return { list: list.map((x) => ({ ...x, missed: missed.has(x) && inHour(x.at, HOUR_END) })), ten: total(HOUR_END), eleven: total(NEXT_END), behind: STOP - mark };
}
const tens = (v: number, hi: number) => Math.min(hi, Math.max(0, Math.round(v / 5) * 5));
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.ran ? s : { ...s, guess: a.value };
    case "run": return { ...s, ran: true };
    case "delay": return { ...s, delay: tens(a.value, 90) };
    case "wait": return { ...s, wait: tens(a.value, 90) };
    case "mode": return { ...s, mode: a.value };
    case "silent": return { ...s, silent: a.on, dropIdle: a.on ? s.dropIdle : false };
    case "dropIdle": return { ...s, dropIdle: a.on };
    case "reset": return init();
  }
}
export const clock = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
