// Purpose: after this, the reader can answer "how long can clients still get the old answer after I
// change a name, when do I have to lower the TTL, and why is my new name missing for some people?"
// Insight: a change to a name takes effect when the copies expire. A copy keeps the TTL it was made
// with, so a TTL lowered shortly before the move is too late for copies made before that. "No such
// name" is an answer too, and it is kept in the same way.

export const RESOLVERS = 12;
export const LOW = 60;
export type Kind = "move" | "create";
export const TTLS = [300, 3600, 86_400] as const;
export type Ttl = (typeof TTLS)[number];
/** Seconds between lowering the TTL and the change. 0 is never lowered. */
export const LEADS = [0, 600, 3600, 86_400] as const;
export type Lead = (typeof LEADS)[number];
export const OFFS = [300, 3600, 86_400] as const;
export type Off = (typeof OFFS)[number];
export type Prediction = "minute" | "fifty" | "hour";

export interface State {
  kind: Kind;
  ttl: Ttl;
  lead: Lead;
  /** How long the old server runs after the change. */
  off: Off;
  /** Create only: somebody asked for the name before it existed. */
  early: boolean;
  ran: boolean;
  t: number;
  prediction: Prediction | null;
  revealed: boolean;
}

export type Action =
  | { type: "kind"; value: Kind }
  | { type: "ttl"; value: Ttl }
  | { type: "lead"; value: Lead }
  | { type: "off"; value: Off }
  | { type: "early"; value: boolean }
  | { type: "run" }
  | { type: "time"; value: number }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

export const init = (): State => ({
  kind: "move", ttl: 3600, lead: 600, off: 300, early: true, ran: false, t: 0, prediction: null, revealed: false,
});

/**
 * For each resolver, the second after the change at which its old copy expires. The resolvers are
 * busy: they fetch again as soon as a copy runs out, and their fetches are spread evenly. The first
 * one fetched a moment before the TTL was lowered, which is the worst case.
 */
export function expiries(s: Pick<State, "kind" | "ttl" | "lead" | "early">): number[] {
  return Array.from({ length: RESOLVERS }, (_, i) => {
    if (s.kind === "create" && !s.early) return 0;
    const rest = 1 - i / RESOLVERS;
    const long = s.ttl * rest - s.lead;
    // A long copy that ended before the change was replaced by short ones.
    return long > 0 ? long : LOW * rest;
  });
}

export interface Outcome { ends: number[]; worst: number; down: number; hit: number; horizon: number }
export function outcome(s: State): Outcome {
  const ends = expiries(s);
  const worst = Math.max(...ends);
  const limit = s.kind === "move" ? s.off : 0;
  return { ends, worst, down: Math.max(0, worst - limit), hit: ends.filter((e) => e > limit).length, horizon: Math.max(worst, LOW) };
}

export type Cell = "old" | "dead" | "new";
/** What a client behind this resolver gets at time t. */
export function cellAt(s: State, end: number, t: number): Cell {
  if (t >= end) return "new";
  return s.kind === "create" || t >= s.off ? "dead" : "old";
}

export function span(sec: number): string {
  const s = Math.round(sec);
  if (s < 60) return `${s} s`;
  const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
  if (h === 0) return m === 60 ? "1 h" : `${m} min`;
  return m === 60 ? `${h + 1} h` : m ? `${h} h ${m} min` : `${h} h`;
}

export function step(s: State, a: Action): State {
  const fresh = { ...s, ran: false, t: 0 };
  switch (a.type) {
    case "kind": return { ...fresh, kind: a.value };
    case "ttl": return { ...fresh, ttl: a.value };
    case "lead": return { ...fresh, lead: a.value };
    case "off": return { ...fresh, off: a.value };
    case "early": return { ...fresh, early: a.value };
    case "run": return { ...s, ran: true, t: 0, revealed: true };
    case "time": return s.ran ? { ...s, t: Math.min(Math.max(0, a.value), outcome(s).horizon) } : s;
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
