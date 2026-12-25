// eBPF on a Kubernetes node: whose connection is it?
//
// After this, the reader can answer: why can an agent not name the pod behind some events, and what
// must the kernel record, and the agent remember, so that it can?
//
// Six connections happen at time 0. Each process and each pod lives for some time. The agent looks
// at the events after a delay. A lookup works only for what still exists, or what was remembered.

export const FOREVER = Infinity;
export interface Conn { id: number; proc: string; pod: string | null; procMs: number; podMs: number; to: string }
export const CONNS: Conn[] = [
  { id: 1, proc: "node", pod: "checkout-7d9f", procMs: FOREVER, podMs: FOREVER, to: "10.0.4.12:5432" },
  { id: 2, proc: "curl", pod: "checkout-7d9f", procMs: 40, podMs: FOREVER, to: "10.0.7.3:80" },
  { id: 3, proc: "export", pod: "nightly-export", procMs: 3000, podMs: 4000, to: "10.0.4.12:5432" },
  { id: 4, proc: "dig", pod: "nightly-export", procMs: 20, podMs: 4000, to: "203.0.113.7:53" },
  { id: 5, proc: "sshd", pod: null, procMs: FOREVER, podMs: FOREVER, to: "10.0.1.9:636" },
  { id: 6, proc: "java", pod: "payments-5c2b", procMs: FOREVER, podMs: FOREVER, to: "10.0.9.1:443" },
];
export const SUSPECT = 4;

export type Record_ = "pid" | "cgroup";
export type Delay = 100 | 10000; // ms
export interface Setup { record: Record_; remember: boolean; delay: Delay }
export const START: Setup = { record: "pid", remember: false, delay: 100 };

export interface Named { ok: boolean; name: string; why: string }
/** What the agent finds out about one connection. */
export function resolve(c: Conn, s: Setup): Named {
  const name = c.pod ?? "the host";
  if (s.record === "pid") {
    return c.procMs > s.delay ? { ok: true, name, why: "The process still runs." }
      : { ok: false, name: "unknown", why: `The process ended after ${c.procMs} ms. The agent looked after ${s.delay.toLocaleString("en-US")} ms.` };
  }
  if (c.podMs > s.delay) return { ok: true, name, why: c.procMs > s.delay ? "The cgroup still exists." : "The process has ended. Its cgroup still exists." };
  return s.remember ? { ok: true, name, why: "The pod is gone. The agent had noted its cgroup before." }
    : { ok: false, name: "unknown", why: "The pod is gone, and its cgroup directory with it." };
}
export const named = (s: Setup) => CONNS.filter((c) => resolve(c, s).ok).length;
export const found = (s: Setup) => resolve(CONNS.find((c) => c.id === SUSPECT)!, s).ok;

export type Guess = "all" | "short" | "host";
export interface State { guess: Guess | null; setup: Setup; looked: boolean; tried: string[] }
export type Action = { type: "guess"; value: Guess } | { type: "set"; value: Partial<Setup> } | { type: "look" } | { type: "reset" };
export const init = (): State => ({ guess: null, setup: START, looked: false, tried: [] });
export const revealed = (s: State) => s.tried.length > 0;
export const key = (s: Setup) => `${s.record}-${s.remember}-${s.delay}`;

export function step(s: State, a: Action): State {
  const note = (st: State): State => (st.tried.includes(key(st.setup)) ? st : { ...st, tried: [...st.tried, key(st.setup)] });
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.value };
    case "set": { const next = { ...s, setup: { ...s.setup, ...a.value } }; return s.looked ? note(next) : next; }
    case "look": return note({ ...s, looked: true });
    case "reset": return init();
  }
}
