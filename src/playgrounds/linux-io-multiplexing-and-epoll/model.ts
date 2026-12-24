// Purpose: after this, the reader can answer "How can one thread watch 10,000 connections?" and
// "Why does edge-triggered epoll leave part of a message unread until the next one arrives?"
// Insight: the thread asks which connections are ready, so idle ones cost nothing. Level-triggered
// epoll reports a connection while data is left. Edge-triggered epoll reports new data once, so a
// handler that stops early leaves the rest waiting until that connection receives something more.
//
// The model: messages go into socket buffers, and one thread runs its loop until it has nothing to
// do. The loop's design can be changed at any time, and the same traffic is replayed through it.
// Rules follow epoll(7). Simplified: a read takes up to 4 KB, nothing arrives while the loop runs,
// and other wake-ups that a real kernel may add are left out.

export const READ_KB = 4;
export const SHOWN = 8;
export const SIZES = [2, 10] as const;
export const COUNTS = [8, 1000, 10000] as const;
export const MAX_KB = 60;
export type Design = "try" | "level" | "edge-once" | "edge-drain";
export const DESIGNS: Design[] = ["try", "level", "edge-once", "edge-drain"];
export type Guess = "0" | "6" | "10";
export type Move = { conn: number; kb: number } | "run";
export interface Conn { waiting: number; delivered: number; event: boolean }
export interface Entry { id: number; ok: boolean; text: string; path: string[] }
export interface Result { conns: Conn[]; calls: number; empty: number; waiting: number; delivered: number; events: Entry[] }
export interface State { moves: Move[]; design: Design; count: number; kb: number; prediction: Guess | null; revealed: boolean; seen: Design[] }
export type Action =
  | { type: "predict"; value: Guess }
  | { type: "design"; value: Design }
  | { type: "count"; value: number }
  | { type: "size"; value: number }
  | { type: "send"; conn: number }
  | { type: "run" }
  | { type: "reset" };

export const init = (): State => ({ moves: [], design: "edge-once", count: 1000, kb: 10, prediction: null, revealed: false, seen: [] });

/** One run of the loop, until it has nothing to do. Returns what it did, as system calls. */
function runLoop(conns: Conn[], design: Design, count: number) {
  let calls = 0, empty = 0;
  const path: string[] = [];
  const read = (i: number) => {
    const c = conns[i], kb = Math.min(READ_KB, c.waiting);
    calls++;
    if (kb === 0) empty++;
    c.waiting -= kb;
    c.delivered += kb;
    path.push(kb ? `read #${i + 1}: ${kb} KB` : `read #${i + 1}: EAGAIN`);
    return kb;
  };
  for (;;) {
    if (design === "try") {
      const got = conns.map((c, i) => (c.waiting > 0 ? read(i) : 0)).filter((kb) => kb > 0).length;
      const idle = count - got; // every other connection is asked too, and has nothing
      calls += idle;
      empty += idle;
      path.push(`${idle} empty reads`);
      if (got === 0) return { calls, empty, path };
      continue;
    }
    const ready = conns.flatMap((c, i) => ((design === "level" ? c.waiting > 0 : c.event) ? [i] : []));
    calls++;
    path.push(ready.length ? `epoll_wait: ${ready.length} ready` : "epoll_wait: sleep");
    if (ready.length === 0) return { calls, empty, path };
    for (const i of ready) {
      conns[i].event = false;
      if (design === "edge-drain") while (read(i) > 0); else read(i);
    }
  }
}

/** The whole traffic so far, handled by one design. */
export function replay(moves: Move[], design: Design, count: number): Result {
  const conns: Conn[] = Array.from({ length: SHOWN }, () => ({ waiting: 0, delivered: 0, event: false }));
  let calls = 0, empty = 0;
  const events: Entry[] = [];
  for (const m of moves) {
    if (m !== "run") {
      conns[m.conn].waiting += m.kb;
      conns[m.conn].event = true; // new data is the change that edge-triggered mode reports
      continue;
    }
    const r = runLoop(conns, design, count);
    calls += r.calls;
    empty += r.empty;
    const left = conns.reduce((n, c) => n + c.waiting, 0);
    const next = design === "try" ? `It has nothing to sleep on, so the next pass costs ${count} more.` : "The thread sleeps.";
    const text = left ? `${r.calls} system calls. The thread sleeps with ${left} KB unread, because no new event is due.` : `${r.calls} system calls, everything read. ${next}`;
    events.unshift({ id: events.length + 1, ok: left === 0, text, path: r.path.length > 7 ? [...r.path.slice(0, 5), "…", r.path[r.path.length - 1]] : r.path });
  }
  const waiting = conns.reduce((n, c) => n + c.waiting, 0), delivered = conns.reduce((n, c) => n + c.delivered, 0);
  return { conns, calls, empty, waiting, delivered, events: events.slice(0, 3) };
}

export const runs = (s: State) => s.moves.filter((m) => m === "run").length;
/** Is there traffic the loop has not looked at yet? */
export const pending = (s: State) => s.moves.length > 0 && s.moves[s.moves.length - 1] !== "run";

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "design": return { ...s, design: a.value, seen: runs(s) && !s.seen.includes(a.value) ? [...s.seen, a.value] : s.seen };
    case "count": return { ...s, count: a.value };
    case "size": return { ...s, kb: a.value };
    case "send": {
      if (replay(s.moves, s.design, s.count).conns[a.conn].waiting + s.kb > MAX_KB) return s;
      return { ...s, moves: [...s.moves, { conn: a.conn, kb: s.kb }] };
    }
    case "run": {
      if (!pending(s)) return s;
      return { ...s, moves: [...s.moves, "run"], revealed: true, seen: s.seen.includes(s.design) ? s.seen : [...s.seen, s.design] };
    }
  }
}
