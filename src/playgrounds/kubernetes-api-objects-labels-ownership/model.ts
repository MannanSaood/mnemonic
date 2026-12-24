// Objects, labels and owners: take a hung pod out of service without killing it.
//
// After this, the reader can answer: what happens to a pod when I change one of its labels?
// (The process is not touched. Every selector is evaluated again: the Service stops or keeps
// sending it traffic, the ReplicaSet releases it and starts a replacement, and the owner
// reference that went away means a later delete of the Deployment no longer reaches it.)
//
// Real rules kept: the Service selects on app; the ReplicaSet on app and pod-template-hash; a
// ReplicaSet releases an owned pod that stops matching, adopts an unowned one that matches, then
// creates or deletes pods to reach its count. Garbage collection follows owner references.
// Simplified: controllers act at once; new pods are ready at once; surplus pods are removed
// newest first (Kubernetes looks at readiness and placement before age).
// Pure state + step, tested in tests/kubernetes-api-objects-labels-ownership.test.ts.

export const WANT = 3;
export const HASH = "7d4f";
export type Key = "app" | "hash" | "note";
export interface Pod { name: string; app: string; hash: string | null; note: boolean; owned: boolean; hung: boolean; born: number }
export interface Found { quarantine: boolean; half: boolean; ignored: boolean; survivor: boolean }
export interface State {
  pods: Pod[];
  deployment: boolean; rs: boolean;
  next: number; edits: number;
  log: { id: number; ok: boolean; text: string; path: string[] }[];
  found: Found;
}
export type Action =
  | { type: "label"; pod: string; key: Key }
  | { type: "delete"; pod: string }
  | { type: "deleteDeployment"; orphan: boolean }
  | { type: "reset" };

const NAMES = ["x7k2p", "m4c9d", "q8w5t", "b6z3n", "h2v7r", "f9j4s", "t5g8l", "c3n6k", "w7d2m", "k9p5x"];
const pod = (i: number, hung = false): Pod => ({ name: `payments-${HASH}-${NAMES[i % NAMES.length]}${i >= NAMES.length ? i : ""}`, app: "payments", hash: HASH, note: false, owned: true, hung, born: i });

export function init(): State {
  return { pods: [pod(0), pod(1, true), pod(2)], deployment: true, rs: true, next: 3, edits: 0, log: [], found: { quarantine: false, half: false, ignored: false, survivor: false } };
}

/** The Service's selector is app=payments. */
export const served = (p: Pod) => p.app === "payments";
/** The ReplicaSet's selector is app=payments,pod-template-hash=7d4f. */
export const matchesRs = (p: Pod) => p.app === "payments" && p.hash === HASH;

/** Of 100 payments spread evenly over the Service's pods, how many reach the hung one. */
export function hungShare(s: State): number {
  const to = s.pods.filter(served);
  return to.length ? Math.round((100 * to.filter((p) => p.hung).length) / to.length) : 100;
}
export const hungPod = (s: State) => s.pods.find((p) => p.hung);

/** One pass of the ReplicaSet controller: release, adopt, then fix the count. */
export function reconcile(s: State): { state: State; notes: string[] } {
  if (!s.rs) return { state: s, notes: [] };
  const notes: string[] = [];
  let next = s.next;
  let pods = s.pods.map((p) => {
    if (p.owned && !matchesRs(p)) { notes.push(`The ReplicaSet releases ${short(p)}: the owner reference is removed.`); return { ...p, owned: false }; }
    if (!p.owned && matchesRs(p)) { notes.push(`The ReplicaSet adopts ${short(p)}: it matches and has no owner.`); return { ...p, owned: true }; }
    return p;
  });
  while (pods.filter((p) => p.owned).length < WANT) {
    const fresh = pod(next++);
    pods = [...pods, fresh];
    notes.push(`It counts too few pods and creates ${short(fresh)}.`);
  }
  while (pods.filter((p) => p.owned).length > WANT) {
    const newest = pods.filter((p) => p.owned).reduce((a, b) => (b.born > a.born ? b : a));
    pods = pods.filter((p) => p !== newest);
    notes.push(`It counts one too many and deletes ${short(newest)}.`);
  }
  return { state: { ...s, pods, next }, notes };
}

export const short = (p: Pod) => p.name.split("-").pop()!;

export function step(s: State, a: Action): State {
  if (a.type === "reset") return init();
  let t: State, text: string, path: string[], ok = true;
  if (a.type === "deleteDeployment") {
    if (!s.deployment) return s;
    if (a.orphan) {
      t = { ...s, deployment: false };
      text = "The Deployment is gone. Its ReplicaSet lost its owner, and still keeps its 3 pods.";
      path = ["Deployment", "ReplicaSet kept"];
    } else {
      const left = s.pods.filter((p) => !p.owned);
      t = { ...s, deployment: false, rs: false, pods: left };
      text = left.length ? `The garbage collector follows owner references: Deployment, ReplicaSet, owned pods. ${left.map(short).join(", ")} has no owner and keeps running.` : "The garbage collector follows owner references: Deployment, ReplicaSet, and all pods.";
      path = ["Deployment", "ReplicaSet", "owned pods"];
      ok = left.length > 0;
    }
  } else {
    const target = s.pods.find((p) => p.name === a.pod);
    if (!target) return s;
    if (a.type === "delete") {
      t = { ...s, pods: s.pods.filter((p) => p !== target) };
      text = `You deleted ${short(target)}${target.hung ? ", and the evidence with it" : ""}.`;
      path = ["you", "pod deleted"];
      ok = !target.hung;
    } else {
      const changed: Pod = a.key === "app" ? { ...target, app: target.app === "payments" ? "debug" : "payments" }
        : a.key === "hash" ? { ...target, hash: target.hash ? null : HASH }
        : { ...target, note: !target.note };
      t = { ...s, edits: s.edits + 1, pods: s.pods.map((p) => (p === target ? changed : p)) };
      text = `You changed a label on ${short(target)}. Its process did not notice.`;
      if (served(target) !== served(changed)) text += served(changed) ? " The Service sends it traffic again." : " The Service stops sending it new connections.";
      path = ["label", served(changed) ? "Service: match" : "Service: no match", matchesRs(changed) ? "ReplicaSet: match" : "ReplicaSet: no match"];
      if (a.key === "note") text += " No selector mentions this label.";
    }
  }
  const r = reconcile(t);
  t = r.state;
  t = { ...t, log: [{ id: (s.log[0]?.id ?? 0) + 1, ok, text: [text, ...r.notes].join(" "), path }, ...s.log].slice(0, 5) };
  const h = hungPod(t);
  const good = t.pods.filter((p) => served(p) && !p.hung).length;
  return { ...t, found: {
    quarantine: s.found.quarantine || (!!h && !served(h) && good >= WANT),
    half: s.found.half || t.pods.some((p) => served(p) && !p.owned && t.rs),
    ignored: s.found.ignored || (a.type === "label" && a.key === "note"),
    survivor: s.found.survivor || (!t.rs && t.pods.length > 0),
  } };
}
