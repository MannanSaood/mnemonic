// Purpose: after this, the reader can answer "what does this network error already rule out, and
// which command splits what is left?"
// Insight: the error is a finished test. It clears whole parts of the path. After that one
// well-chosen command names the cause, while a habit such as ping often leaves the list as it is.
//
// Twelve causes, each with the error it gives and the output of each command. A suspect stays on
// the list as long as it would have produced everything seen so far.

export type ErrorId = "nohost" | "refused" | "timeout" | "reset";
export type Part = "name" | "path" | "port" | "connection";
export type TestId = "dig" | "ping" | "ss" | "tcpdump" | "curl";
export interface Cause { id: string; part: Part; name: string; error: ErrorId; out: Record<TestId, string> }

export const PART_NAME: Record<Part, string> = { name: "Name", path: "Path", port: "Port", connection: "Connection" };
export const ERROR: Record<ErrorId, { text: string; after: string; why: string }> = {
  nohost: { text: "no such host: ledger.internal", after: "3 ms", why: "The lookup failed, so nothing was sent to the ledger. Path, port and connection are cleared." },
  refused: { text: "connect: connection refused", after: "1 ms", why: "A machine answered. The name resolved, and packets travel both ways. Nothing accepts on the port, or it is the wrong machine." },
  timeout: { text: "connect: timed out", after: "2,000 ms", why: "Nobody answered. A running machine without a listener would have refused, so that is cleared, and so is the lookup." },
  reset: { text: "read: connection reset by peer", after: "4 ms", why: "A connection existed. Name, path and port did their job, and something ended the connection later." },
};
export const TESTS: Record<TestId, { cmd: string; where: string }> = {
  ping: { cmd: "ping ledger.internal", where: "on the client" },
  dig: { cmd: "dig +short ledger.internal", where: "on the client, then in the old network" },
  curl: { cmd: "curl -v http://ledger.internal:8080/", where: "on the client, a new connection" },
  ss: { cmd: "ss -tln", where: "on the server" },
  tcpdump: { cmd: "tcpdump -ni any tcp port 8080", where: "on the server" },
};

const GOOD = "10.0.9.30 in both";
const cause = (id: string, part: Part, name: string, error: ErrorId, out: Record<TestId, string>): Cause => ({ id, part, name, error, out });
const NAME_FAILS = { ping: "Name or service not known", curl: "Could not resolve host", ss: "0.0.0.0:8080, queue empty", tcpdump: "no packet from the client" };
const NO_LOGIN = "cannot log in to the server";
export const CAUSES: Cause[] = [
  cause("typo", "name", "Typo in the configured name", "nohost", { ...NAME_FAILS, dig: "empty in both" }),
  cause("zone", "name", "Record missing in the new network", "nohost", { ...NAME_FAILS, dig: "empty here, 10.0.9.30 in the old network" }),
  cause("stale", "name", "DNS still gives the old machine", "refused", { dig: "10.0.3.9 in both, the old address", ping: "answered", curl: "Connection refused", ss: "0.0.0.0:8080, queue empty", tcpdump: "no packet from the client" }),
  cause("firewall", "path", "Firewall drops the packets", "timeout", { dig: GOOD, ping: "no answer", curl: "Connection timed out", ss: "0.0.0.0:8080, queue empty", tcpdump: "no packet from the client" }),
  cause("route", "path", "No route back to the client", "timeout", { dig: GOOD, ping: "no answer", curl: "Connection timed out", ss: "0.0.0.0:8080, queue empty", tcpdump: "SYN in, SYN-ACK out, again and again" }),
  cause("down", "path", "Server is switched off", "timeout", { dig: GOOD, ping: "no answer", curl: "Connection timed out", ss: NO_LOGIN, tcpdump: NO_LOGIN }),
  cause("stopped", "port", "Ledger process is stopped", "refused", { dig: GOOD, ping: "answered", curl: "Connection refused", ss: "nothing for the ledger", tcpdump: "SYN in, RST out" }),
  cause("local", "port", "It listens on 127.0.0.1 only", "refused", { dig: GOOD, ping: "answered", curl: "Connection refused", ss: "127.0.0.1:8080", tcpdump: "SYN in, RST out" }),
  cause("port", "port", "It listens on another port", "refused", { dig: GOOD, ping: "answered", curl: "Connection refused", ss: "0.0.0.0:9090", tcpdump: "SYN in, RST out" }),
  cause("queue", "port", "Process is stuck, accept queue full", "timeout", { dig: GOOD, ping: "answered", curl: "Connection timed out", ss: "0.0.0.0:8080, Recv-Q 129, Send-Q 128", tcpdump: "SYN in, nothing out" }),
  cause("crash", "connection", "Process crashes on each request", "reset", { dig: GOOD, ping: "answered", curl: "Connection reset by peer", ss: "0.0.0.0:8080, queue empty", tcpdump: "request in, RST out" }),
  cause("idle", "connection", "Proxy forgot an idle connection", "reset", { dig: GOOD, ping: "answered", curl: "200 OK", ss: "0.0.0.0:8080, queue empty", tcpdump: "no packet from the client" }),
];
export const CASES = ["local", "route", "zone", "idle", "queue"] as const;
export const byId = (id: string) => CAUSES.find((c) => c.id === id)!;

export type Prediction = "stopped" | "firewall" | "stale";
export interface State { which: number; read: boolean; tests: TestId[]; prediction: Prediction | null; revealed: boolean }
export type Action =
  | { type: "case"; which: number }
  | { type: "read" }
  | { type: "test"; id: TestId }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };
export const init = (): State => ({ which: 0, read: false, tests: [], prediction: null, revealed: false });

/** Causes that would have produced the same error (if it was read) and the same test results. */
export function fitting(truth: Cause, tests: TestId[], read: boolean): Cause[] {
  return CAUSES.filter((c) => (!read || c.error === truth.error) && tests.every((t) => c.out[t] === truth.out[t]));
}
export const truth = (s: State) => byId(CASES[s.which]);
export const left = (s: State) => fitting(truth(s), s.tests, s.read);
/** Commands that alone, after the error, leave a single suspect. */
export const enough = (c: Cause) => (Object.keys(TESTS) as TestId[]).filter((t) => fitting(c, [t], true).length === 1);
/** Suspects left after one command, averaged over all twelve causes. */
export const averageLeft = (t: TestId, read: boolean) => CAUSES.reduce((a, c) => a + fitting(c, [t], read).length, 0) / CAUSES.length;
/** How many suspects each test removed, in the order they were run. */
export function removed(s: State): number[] {
  return s.tests.map((_, i) => fitting(truth(s), s.tests.slice(0, i), s.read).length - fitting(truth(s), s.tests.slice(0, i + 1), s.read).length);
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "case": return { ...init(), which: a.which, prediction: s.prediction, revealed: s.revealed };
    case "read": return { ...s, read: true, revealed: s.revealed || truth(s).error === "refused" };
    case "test": return s.tests.includes(a.id) || left(s).length === 1 ? s : { ...s, tests: [...s.tests, a.id] };
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
