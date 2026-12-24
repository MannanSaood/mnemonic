// Edge finder: a loader goroutine fills a price table and announces it. A handler goroutine waits
// for the announcement and reads the table. The reader picks the line each side uses, and the
// model works out what Go promises the handler will see.
//
// Purpose. After this, the reader can answer: "Is this read guaranteed to see that write, and
// which line gives the guarantee?" It is, when a path runs from the write to the read: down the
// loader, across one synchronisation edge, down the handler. Time and a plain flag draw no edge.
//
// The rules are the ones in go.dev/ref/mem: an atomic load that observes a store, a receive and
// its send, a receive and the close it sees, an unbuffered send that completes after its receive,
// and a Lock that returns after an earlier Unlock.

export type Signal = "flag" | "store" | "send" | "close" | "recv" | "unlock";
export type Wait = "sleep" | "flag" | "load" | "recv" | "send" | "lock";
export const SIGNALS: Signal[] = ["flag", "store", "send", "close", "recv", "unlock"];
export const WAITS: Wait[] = ["sleep", "flag", "load", "recv", "send", "lock"];

export interface Setup {
  signal: Signal;
  wait: Wait;
  /** capacity of the channel `done` */
  cap: 0 | 1;
  /** the loader signals before it fills the table */
  late: boolean;
}

export type Kind = "ordered" | "either" | "race" | "stuck" | "panic";
export interface Verdict {
  kind: Kind;
  /** a synchronisation edge joins the two lines */
  edge: boolean;
  outcomes: { text: string; bad: boolean }[];
  why: string;
}

const FULL = { text: "the full table", bad: false };
const OLD = { text: "no table yet: every price is 0", bad: true };
const HALF = { text: "a table whose contents are not visible yet", bad: true };
const NEVER = { text: "nothing: the loop may never end", bad: true };

export const usesChannel = (s: Setup) => ["send", "close", "recv"].includes(s.signal) || s.wait === "recv" || s.wait === "send";

/** What the two lines do to each other, with the write placed before the signal. */
function meet({ signal, wait, cap }: Setup): { kind: Kind; edge: boolean; why: string } {
  const race = (why: string) => ({ kind: "race" as const, edge: false, why });
  const stuck = (why: string) => ({ kind: "stuck" as const, edge: false, why });
  const edge = (why: string) => ({ kind: "ordered" as const, edge: true, why });
  switch (wait) {
    case "sleep":
      return race("Sleeping is not synchronisation. It makes the good result likely, and promises nothing.");
    case "flag":
      return signal === "flag"
        ? race("A plain write and a plain read draw no edge. Seeing ready = true says nothing about the table, and Go does not promise that the loop ever sees it.")
        : stuck("Nobody sets ready, so the handler loops forever.");
    case "load":
      return signal === "store"
        ? edge("The Load that returns true has observed the Store, so the Store is synchronized before it.")
        : stuck(signal === "flag" ? "The loader sets the plain ready, and the handler watches the atomic one." : "Nobody stores true, so the handler loops forever.");
    case "recv":
      if (signal === "send") return edge("A send is synchronized before the matching receive completes.");
      if (signal === "close") return edge("A close is synchronized before a receive that returns because the channel is closed.");
      return stuck("Nobody sends or closes, so the handler waits forever.");
    case "send":
      if (signal === "close") return { kind: "panic", edge: false, why: cap === 0 ? "Sending on a closed channel panics, and so does a send that is waiting when the channel closes." : "If the close comes first, the send panics. If the send comes first, it fits in the buffer and orders nothing." };
      if (signal === "recv") return cap === 0
        ? edge("On an unbuffered channel, the receive is synchronized before the send completes.")
        : race("With room in the buffer the send completes at once, before anybody has received.");
      if (cap === 0) return stuck("Nobody receives, so the handler's send waits forever.");
      return race("The send drops its value in the buffer and goes on. Nobody received, so nothing was ordered.");
    case "lock":
      return signal === "unlock"
        ? { kind: "either", edge: true, why: "Whoever locks second sees all that the first one did. A lock does not make the handler wait for the loader, so the handler may be first." }
        : race("Only the handler locks. A lock orders two goroutines when both take it.");
  }
}

/** The loader's own signal line has nobody on the other side, so the loader stops there. */
function loaderBlocks({ signal, wait, cap }: Setup): boolean {
  if (signal === "recv") return wait !== "send";
  if (signal === "send") return wait === "send" || (cap === 0 && wait !== "recv");
  return false;
}

export function judge(s: Setup): Verdict {
  const m = meet(s);
  if (m.kind === "stuck") return { ...m, outcomes: [{ text: "nothing: the handler never gets to the read", bad: true }] };
  if (m.kind === "panic") return { ...m, outcomes: [{ text: "a panic: send on closed channel", bad: true }, ...(s.cap === 1 ? [FULL, OLD, HALF] : [])] };
  if (s.late && loaderBlocks(s)) return { kind: "stuck", edge: false, outcomes: [OLD], why: "The loader blocks on its signal and never gets as far as filling the table." };
  if (s.late && m.edge) return {
    kind: "race", edge: true, outcomes: [FULL, OLD, HALF],
    why: "The edge is there, but the write now comes after it. An edge carries only what the loader did before the signal.",
  };
  if (m.kind === "ordered") return { ...m, outcomes: [FULL] };
  if (m.kind === "either") return { ...m, outcomes: [FULL, { ...OLD, text: "no table yet, when the handler locks first" }] };
  return { ...m, outcomes: [FULL, OLD, HALF, ...(s.wait === "flag" ? [NEVER] : [])] };
}

/* ---------------- source lines ---------------- */

export const signalText: Record<Signal, string> = {
  flag: "ready = true", store: "ok.Store(true)", send: "done <- struct{}{}", close: "close(done)", recv: "<-done", unlock: "mu.Unlock()",
};
export const waitText: Record<Wait, string> = {
  sleep: "time.Sleep(time.Second)", flag: "for !ready {}", load: "for !ok.Load() {}", recv: "<-done", send: "done <- struct{}{}", lock: "mu.Lock()",
};

export type Line = { id: "lock" | "write" | "signal" | "wait" | "read" | "unlock"; text: string };
export function loader(s: Setup): Line[] {
  const write: Line = { id: "write", text: "table = fetchPrices()" };
  const signal: Line = { id: "signal", text: signalText[s.signal] };
  const body = s.late ? [signal, write] : [write, signal];
  return s.signal === "unlock" ? [{ id: "lock", text: "mu.Lock()" }, ...body] : body;
}
export function handler(s: Setup): Line[] {
  const out: Line[] = [{ id: "wait", text: waitText[s.wait] }, { id: "read", text: 'p := table["EUR"]' }];
  return s.wait === "lock" ? [...out, { id: "unlock", text: "mu.Unlock()" }] : out;
}

/* ---------------- the playground ---------------- */

export type Guess = "full" | "broken" | "arm";
export const ANSWER: Guess = "broken";

export interface Try extends Setup { key: string; kind: Kind }
export interface State extends Setup { asked: boolean; tries: Try[]; guess: Guess | null }
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "set"; signal?: Signal; wait?: Wait; cap?: 0 | 1; late?: boolean }
  | { type: "ask" }
  | { type: "reset" };

export const init = (): State => ({ signal: "flag", wait: "flag", cap: 0, late: false, asked: false, tries: [], guess: null });

export const keyOf = (s: Setup) => `${s.signal}/${s.wait}/${usesChannel(s) ? s.cap : "-"}/${s.late ? "late" : "first"}`;
export const revealed = (s: State) => s.tries.some((t) => t.signal === "flag" && t.wait === "flag");
/** Different pairs of lines that gave the guarantee. */
export const found = (s: State) => new Set(s.tries.filter((t) => t.kind === "ordered").map((t) => `${t.signal}/${t.wait}`)).size;
/** The channel swap: ordered without a buffer, a race with one. */
export const swapSeen = (s: State) =>
  [0, 1].every((cap) => s.tries.some((t) => t.signal === "recv" && t.wait === "send" && t.cap === cap && !t.late));
/** Go has this many pairs here that order the read. */
export const POSSIBLE = SIGNALS.flatMap((signal) => WAITS.map((wait) => judge({ signal, wait, cap: 0, late: false }))).filter((v) => v.kind === "ordered").length;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "set": return { ...s, signal: a.signal ?? s.signal, wait: a.wait ?? s.wait, cap: a.cap ?? s.cap, late: a.late ?? s.late, asked: false };
    case "ask": {
      const key = keyOf(s);
      const { signal, wait, cap, late } = s;
      const tries = s.tries.some((t) => t.key === key) ? s.tries : [...s.tries, { key, signal, wait, cap, late, kind: judge(s).kind }];
      return { ...s, asked: true, tries };
    }
    case "reset": return init();
  }
}
