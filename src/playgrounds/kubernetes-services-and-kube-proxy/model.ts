// Services and kube-proxy: checkout pods keep connections open to the pricing Service.
//
// After this, the reader can answer: I doubled the replicas, so why are the old pods still
// overloaded? (The Service address is rewritten to a pod once, when a connection starts. The node
// remembers that choice for the life of the connection. New pods only get new connections.)
//
// The reader scales the Service, waits, deletes pods or makes them not ready, and compares three
// clients: one that keeps its connections, one whose server closes them after 60 s, and one that
// uses a headless Service and picks a pod for every request.
//
// Rules: a new connection goes to a ready pod at random, as kube-proxy does by default. An open
// connection stays on its pod, even when that pod stops being ready. Deleting a pod breaks its
// connections, and the client opens new ones at once. Every connection carries the same share of
// the requests. Simplified: pods start instantly, and endpoint updates reach nodes at once.
// Time moves only when the reader waits. The random numbers are seeded, so runs repeat.
// Pure state + step, tested in tests/kubernetes-services-and-kube-proxy.test.ts.

export const VIP = "10.96.0.20:50051";
export const CAPACITY = 250; // requests per second that one pod can handle
export const TOTAL = 900; // requests per second from all clients together
export const MAX_AGE = 60;
export const MAX_PODS = 8;
export const TICK = 10;

export type Mode = "keep" | "age" | "client";
export interface Pod { id: number; ready: boolean; born: number }
export interface Conn { id: number; pod: number; opened: number }
export interface Goals { newIdle: boolean; aged: boolean; perRequest: boolean; unready: boolean }
export interface State {
  t: number;
  mode: Mode;
  conns: number;
  pods: Pod[];
  table: Conn[];
  seq: number;
  seed: number;
  /** the last scale-up: when, from how many pods, to how many */
  scaled: { at: number; from: number; to: number } | null;
  note: string;
  found: Goals;
}
export type Action =
  | { type: "scale"; by: number }
  | { type: "wait"; seconds: number }
  | { type: "ready"; pod: number }
  | { type: "delete"; pod: number }
  | { type: "mode"; mode: Mode }
  | { type: "conns"; n: number }
  | { type: "reset" };

export const podIp = (id: number) => `10.244.${1 + (id % 3)}.${10 + id}`;

function random(s: State): number { // mulberry32
  s.seed = (s.seed + 0x6d2b79f5) >>> 0;
  let x = s.seed;
  x = Math.imul(x ^ (x >>> 15), x | 1);
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
}

const ready = (s: State) => s.pods.filter((p) => p.ready);

function open(s: State, id: number, opened: number): Conn | null {
  const r = ready(s);
  return r.length ? { id, opened, pod: r[Math.floor(random(s) * r.length)].id } : null;
}

/** Every connection the clients want, on a pod that exists. */
function connect(s: State): void {
  const alive = s.table.filter((c) => s.pods.some((p) => p.id === c.pod)).slice(0, s.conns);
  const taken = new Set(alive.map((c) => c.id));
  for (let id = 0; id < s.conns; id++) if (!taken.has(id)) {
    const c = open(s, id, s.t);
    if (c) alive.push(c);
  }
  s.table = alive.sort((a, b) => a.id - b.id);
}

function start(mode: Mode, conns: number): State {
  const s: State = {
    t: 0, mode, conns, pods: [0, 1, 2].map((id) => ({ id, ready: true, born: 0 })), table: [], seq: 3, seed: 5, scaled: null,
    note: "Three pods, and every connection is open. Scale up and wait.", found: { newIdle: false, aged: false, perRequest: false, unready: false },
  };
  connect(s);
  return s;
}
export const init = (): State => start("keep", 12);

/** Requests per second that arrive at each pod. */
export function loads(s: State): Map<number, number> {
  const out = new Map(s.pods.map((p) => [p.id, 0]));
  if (s.mode === "client") {
    const r = ready(s);
    for (const p of r) out.set(p.id, TOTAL / r.length);
  } else for (const c of s.table) out.set(c.pod, (out.get(c.pod) ?? 0) + TOTAL / s.conns);
  return out;
}
export const connsOn = (s: State, pod: number) => s.table.filter((c) => c.pod === pod).length;
export const busiest = (s: State) => Math.max(0, ...loads(s).values());
export const overloaded = (s: State) => [...loads(s).values()].filter((v) => v > CAPACITY).length;
export const even = (s: State) => (ready(s).length ? TOTAL / ready(s).length : 0);
/** Load on the pods added by the last scale-up. */
export function newPods(s: State): { count: number; load: number } {
  if (!s.scaled) return { count: 0, load: 0 };
  const l = loads(s), mine = s.pods.filter((p) => p.born === s.scaled!.at && p.id >= 3);
  return { count: mine.length, load: mine.reduce((n, p) => n + (l.get(p.id) ?? 0), 0) };
}

function judge(s: State): void {
  const n = newPods(s), waited = s.scaled !== null && s.t - s.scaled.at >= MAX_AGE;
  s.found = {
    newIdle: s.found.newIdle || (s.mode === "keep" && waited && n.count > 0 && n.load === 0),
    aged: s.found.aged || (s.mode === "age" && waited && n.load > 0),
    perRequest: s.found.perRequest || (s.mode === "client" && n.count > 0 && overloaded(s) === 0),
    unready: s.found.unready || (s.mode !== "client" && s.pods.some((p) => !p.ready && connsOn(s, p.id) > 0)),
  };
}

export function step(prev: State, a: Action): State {
  if (a.type === "reset") return init();
  if (a.type === "mode") return { ...start(a.mode, prev.conns), found: prev.found };
  if (a.type === "conns") return { ...start(prev.mode, Math.min(24, Math.max(3, a.n))), found: prev.found };
  const s: State = { ...prev, pods: prev.pods.map((p) => ({ ...p })), table: [...prev.table] };
  switch (a.type) {
    case "scale": {
      const from = s.pods.length, to = Math.min(MAX_PODS, Math.max(1, from + a.by));
      if (to === from) return prev;
      if (to > from) {
        for (let k = from; k < to; k++) s.pods.push({ id: s.seq++, ready: true, born: s.t });
        // several clicks in the same moment count as one scale-up
        s.scaled = s.scaled?.at === s.t ? { ...s.scaled, to } : { at: s.t, from, to };
        s.note = `${to - from} new pod${to - from === 1 ? " is" : "s are"} ready and in every node's rules. ${s.mode === "client" ? "The client found them in DNS." : "No open connection moved."}`;
      } else {
        s.pods = s.pods.slice(0, to);
        s.note = "The newest pods are gone. Their connections broke and were opened again on other pods.";
        connect(s);
      }
      break;
    }
    case "wait": {
      let renewed = 0;
      for (let left = a.seconds; left > 0; left -= TICK) {
        s.t += TICK;
        if (s.mode === "age") {
          // ages are staggered, as in gRPC, so that not every connection closes in the same second
          s.table = s.table.map((c) => {
            if (s.t - c.opened < MAX_AGE + ((c.id * 7) % 3) * TICK - TICK) return c;
            renewed++;
            return open(s, c.id, s.t) ?? c;
          });
        }
      }
      s.note = s.mode === "client" ? "Each request picks a pod, so the load stays even."
        : s.mode === "age" ? `${renewed} connection${renewed === 1 ? "" : "s"} reached the age limit. Each new one could land on any ready pod.`
        : `${a.seconds} s passed. No connection closed, so nothing was rewritten again.`;
      break;
    }
    case "ready": {
      const p = s.pods.find((x) => x.id === a.pod);
      if (!p) return prev;
      p.ready = !p.ready;
      const n = connsOn(s, p.id);
      s.note = p.ready ? "Ready again. New connections may land on it."
        : s.mode === "client" ? "It left the endpoints, and the client stopped choosing it."
        : `It left the endpoints, so no new connection will reach it. Its ${n} open connection${n === 1 ? " still does" : "s still do"}.`;
      break;
    }
    case "delete": {
      if (s.pods.length <= 1) return prev;
      const n = connsOn(s, a.pod);
      // the Deployment replaces the pod at once
      s.pods = s.pods.map((p) => (p.id === a.pod ? { id: s.seq++, ready: true, born: s.t } : p));
      connect(s);
      s.note = `The pod was replaced. ${n} connection${n === 1 ? "" : "s"} broke and got a new pod, chosen at random.`;
      break;
    }
  }
  judge(s);
  return s;
}
