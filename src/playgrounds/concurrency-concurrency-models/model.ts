// One owner, one mailbox: a stock count belongs to a single thread, and customers send it messages.
//
// Purpose. After this, the reader can answer: "Only one thread touches the stock now. Why did we
// still sell units that we do not have?" Because the customers asked for the number and decided
// themselves. The owner handles each message alone, but between the question and the answer's
// return other messages get in. Send the decision to the owner as one message, and it cannot go
// stale. The second thing to see: the owner is one thread, so reads that go through its mailbox
// hold up the sales. Readers can look at a finished copy instead, which may be a little old.
//
// Model: the owner handles one message per tick, in the order they came. An answer needs REPLY
// ticks to come back and be acted on. One customer arrives per tick and wants one unit.
//
// Plain state + a pure step function, so it can be tested without a browser.

export const STOCK = 3;
export const CUSTOMERS = 6;
export const REPLY = 2;
export const READS_PER_TICK = 2;
export const READ_TICKS = 10;
export type Protocol = "ask" | "decide";
export type Reads = "none" | "owner" | "copy";
export interface Setup { protocol: Protocol; reads: Reads }

export type Kind = "get" | "set" | "reserve" | "read";
export interface Handled { tick: number; kind: Kind; from: number; value: number; left: number; sold: boolean; waited: number; queue: number }
export interface Run {
  handled: Handled[];
  /** units promised to customers */
  sold: number;
  left: number;
  /** the longest a customer's message lay in the mailbox */
  wait: number;
  longest: number;
  pageReads: number;
  /** reads of the copy; the copy shows the count as it was before the current tick */
  staleReads: number;
}

interface Msg { at: number; kind: Kind; from: number; value: number }

export function simulate({ protocol, reads }: Setup): Run {
  const later: Msg[] = [], box: Msg[] = [], handled: Handled[] = [];
  let left = STOCK, sold = 0, wait = 0, longest = 0, pageReads = 0, staleReads = 0;
  for (let c = 0; c < CUSTOMERS; c++) later.push({ at: c, kind: protocol === "ask" ? "get" : "reserve", from: c + 1, value: 1 });
  for (let tick = 0; later.length || box.length || (reads !== "none" && tick < READ_TICKS); tick++) {
    const before = left;
    if (reads !== "none" && tick < READ_TICKS) {
      pageReads += READS_PER_TICK;
      if (reads === "owner") for (let i = 0; i < READS_PER_TICK; i++) box.push({ at: tick, kind: "read", from: 0, value: 0 });
    }
    for (const m of later.filter((x) => x.at === tick)) { box.push(m); later.splice(later.indexOf(m), 1); }
    longest = Math.max(longest, box.length);
    const m = box.shift();
    if (m) {
      let won = false, value = m.value;
      if (m.kind === "get") {
        value = left;
        // the customer sees a number, decides, and sends the new number
        if (left > 0) later.push({ at: tick + REPLY, kind: "set", from: m.from, value: left - 1 });
      } else if (m.kind === "set") { left = m.value; won = true; }
      else if (m.kind === "reserve" && left > 0) { left--; won = true; }
      if (won) sold++;
      if (m.kind !== "read") wait = Math.max(wait, tick - m.at);
      handled.push({ tick, kind: m.kind, from: m.from, value, left, sold: won, waited: tick - m.at, queue: box.length });
    }
    if (reads === "copy" && tick < READ_TICKS && left !== before) staleReads += READS_PER_TICK;
  }
  return { handled, sold, left, wait, longest, pageReads, staleReads };
}

export type Guess = "3" | "4" | "6";
export const ANSWER = String(simulate({ protocol: "ask", reads: "none" }).sold) as Guess;

export interface Tried extends Setup { sold: number; left: number; wait: number }
export interface State extends Setup { shown: number; guess: Guess | null; tried: Tried[] }
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "set"; set: Partial<Setup> }
  | { type: "next" }
  | { type: "end" }
  | { type: "reset" };

export const init = (): State => ({ protocol: "ask", reads: "none", shown: 0, guess: null, tried: [] });
export const run = (s: Setup): Run => simulate({ protocol: s.protocol, reads: s.reads });
export const finished = (s: State) => s.shown === run(s).handled.length;
export const revealed = (s: State) => s.tried.some((t) => t.protocol === "ask");
const same = (a: Setup, b: Setup) => a.protocol === b.protocol && a.reads === b.reads;

function show(s: State, shown: number): State {
  const r = run(s);
  if (shown < r.handled.length) return { ...s, shown };
  const t: Tried = { protocol: s.protocol, reads: s.reads, sold: r.sold, left: r.left, wait: r.wait };
  return { ...s, shown: r.handled.length, tried: [...s.tried.filter((x) => !same(x, t)), t] };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "set": {
      const next = { protocol: s.protocol, reads: s.reads, ...a.set };
      return same(next, s) ? s : { ...s, ...next, shown: 0 };
    }
    case "next": return finished(s) ? s : show(s, s.shown + 1);
    case "end": return finished(s) ? s : show(s, run(s).handled.length);
  }
}

export function verdict(s: Setup): { good: boolean; text: string } {
  const r = run(s);
  if (r.sold > STOCK) return { good: false, text: `${r.sold} customers were told yes, and there were ${STOCK} units. No two threads ever touched the number at once. The customers decided on numbers that were old by the time their answer reached the owner.` };
  if (s.reads === "owner") return { good: false, text: `The right number was sold. But ${r.pageReads} page views stood in the same mailbox, so a customer waited up to ${r.wait} ticks for an answer.` };
  if (s.reads === "copy") return { good: true, text: `The right number was sold and nobody waited behind a page view. ${r.staleReads} of ${r.pageReads} views showed a count that was just changing. For a page that is fine, because the owner still decides.` };
  return { good: true, text: `${r.sold} units sold, ${r.left} left. The owner looked at the number and changed it while handling one message, so nothing could get in between.` };
}
