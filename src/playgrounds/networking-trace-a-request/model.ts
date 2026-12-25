// After this, the reader can answer: where does the time of an HTTPS call go, and what would shorten it?
// Insight: a call to a far server is mostly round trips taken one after the other. A faster server
// removes little. A connection that stays open removes the setup trips, and only distance is left.

export type Rtt = 1 | 30 | 200;
export type Server = 40 | 4;
export type Client = "new" | "keep";
export type Proto = "tcp" | "h3";
export type Prediction = "most" | "half" | "little";

export interface Phase { kind: "dns" | "tcp" | "tls" | "quic" | "request"; label: string; ms: number; trips: number; server: number }
export interface Call { id: number; rtt: Rtt; server: Server; client: Client; proto: Proto; reused: boolean; phases: Phase[]; total: number }
export interface State {
  rtt: Rtt; server: Server; client: Client; proto: Proto;
  /** An idle connection waits in the pool. */
  open: boolean;
  /** The resolver of this machine still knows the address. */
  named: boolean;
  calls: Call[]; prediction: Prediction | null; revealed: boolean;
}
export type Action =
  | { type: "call" } | { type: "restart" } | { type: "reset" }
  | { type: "predict"; value: Prediction }
  | { type: "rtt"; value: Rtt } | { type: "server"; value: Server }
  | { type: "client"; value: Client } | { type: "proto"; value: Proto };

export const LOOKUP = 60;
export const LOOKUP_CACHED = 1;

export const init = (): State => ({
  rtt: 200, server: 40, client: "new", proto: "tcp", open: false, named: false, calls: [], prediction: null, revealed: false,
});

export function phasesOf(s: State): Phase[] {
  const request: Phase = { kind: "request", label: "request", ms: s.rtt + s.server, trips: 1, server: s.server };
  if (s.open) return [request];
  const dns: Phase = { kind: "dns", label: "name", ms: s.named ? LOOKUP_CACHED : LOOKUP, trips: 0, server: 0 };
  const trip = (kind: Phase["kind"], label: string): Phase => ({ kind, label, ms: s.rtt, trips: 1, server: 0 });
  return s.proto === "h3"
    ? [dns, trip("quic", "QUIC + TLS"), request]
    : [dns, trip("tcp", "TCP"), trip("tls", "TLS"), request];
}

export const total = (p: Phase[]) => p.reduce((n, x) => n + x.ms, 0);
export const trips = (c: Call) => c.phases.reduce((n, p) => n + p.trips, 0);
/** Share of the call in which the server worked on it. */
export const serverShare = (c: Call) => c.server / c.total;

/** The reader has compared both server speeds with everything else equal enough to see the effect. */
const compared = (calls: Call[]) =>
  calls.some((a) => a.server === 4 && calls.some((b) => b.server === 40 && b.rtt === a.rtt && b.reused === a.reused && b.proto === a.proto));

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "server": return { ...s, server: a.value };
    // A change of server, protocol or client setting means a new client, and so an empty pool.
    case "rtt": return { ...s, rtt: a.value, open: false, named: false };
    case "proto": return { ...s, proto: a.value, open: false };
    case "client": return { ...s, client: a.value, open: false };
    case "restart": return { ...s, open: false, named: false };
    case "reset": return init();
    case "call": {
      const phases = phasesOf(s);
      const call: Call = {
        id: (s.calls[0]?.id ?? 0) + 1, rtt: s.rtt, server: s.server, client: s.client, proto: s.proto,
        reused: s.open, phases, total: total(phases),
      };
      const calls = [call, ...s.calls];
      return { ...s, calls, open: s.client === "keep", named: true, revealed: s.revealed || compared(calls) };
    }
  }
}
