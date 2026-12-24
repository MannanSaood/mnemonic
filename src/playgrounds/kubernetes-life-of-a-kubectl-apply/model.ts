// Life of a kubectl apply: seven records, one stuck rollout, find the first one missing.
//
// After this, the reader can answer: a rollout is stuck, so where do I look first, and what do I
// fix? (Each component writes one record and the next one waits for it. The first missing record
// names the component to look at. If that component left a message, it tried and was refused, so
// fix what the message names. If it left nothing, it never acted, so look at the component.)
//
// Every case shows the same symptom, 0 of 3 pods answering. The reader opens records, names the
// first missing one, then chooses a fix. Nothing is applied again, except when the very first
// record is missing, because then the API server never stored the intent.
//
// Simplified: a first deploy, so there is no old version; kube-proxy is left out because it
// writes no object. Messages follow the formats in the Kubernetes source.
// Pure state + step, tested in tests/kubernetes-life-of-a-kubectl-apply.test.ts.

export interface Record { what: string; by: string; cmd: string; written: string; missing: string }

export const RECORDS: Record[] = [
  { what: "Deployment stored", by: "kube-apiserver", cmd: "kubectl get deployment invoices", written: "invoices exists, 3 replicas wanted.", missing: 'Error from server (NotFound): deployments.apps "invoices" not found' },
  { what: "ReplicaSet created", by: "deployment controller", cmd: "kubectl get rs -l app=invoices", written: "invoices-6c9f wants 3 pods.", missing: "No resources found in prod namespace." },
  { what: "Pods created", by: "replicaset controller", cmd: "kubectl describe rs -l app=invoices", written: "3 pods created.", missing: "0 pods created. No event." },
  { what: "Node name set", by: "kube-scheduler", cmd: "kubectl get pods -o wide", written: "Every pod has a node.", missing: "NODE is <none>. No event." },
  { what: "Containers started", by: "kubelet", cmd: "kubectl describe pod", written: "All containers are running.", missing: "No container status." },
  { what: "Ready is True", by: "kubelet, from the probe", cmd: "kubectl get pods", written: "READY 1/1 on all 3 pods.", missing: "Ready is not True." },
  { what: "Endpoints listed", by: "endpointslice controller", cmd: "kubectl get endpointslices", written: "3 pod addresses.", missing: "No addresses." },
];

export type Fix = "message" | "component";
export interface Case {
  id: string;
  /** index of the first missing record */
  at: number;
  /** what the component left behind, or null when it never acted */
  message: string | null;
  /** the fix that the message (or the silence) points to */
  repair: string;
  why: string;
}

export const CASES: Case[] = [
  { id: "image", at: 4, message: 'ImagePullBackOff: Back-off pulling image "registry.internal/invoices:1.8.O"', repair: "Correct the image tag",
    why: "The kubelet tried, and the registry has no such tag. The last character is a letter O. Restarting anything would only pull the same wrong name again." },
  { id: "quota", at: 2, message: "FailedCreate: Error creating: pods \"invoices-6c9f-x7k2p\" is forbidden: exceeded quota: team, requested: pods=1, used: pods=10, limited: pods=10", repair: "Raise the quota or free some pods",
    why: "There is no pod to describe, so the reason sits one record earlier, on the ReplicaSet. Its controller tried to create pods and admission refused." },
  { id: "scheduler", at: 3, message: null, repair: "Get kube-scheduler running",
    why: "The pods have no node and nobody says why. A scheduler that finds no room writes a message. This one wrote nothing, because it is down." },
  { id: "room", at: 3, message: "FailedScheduling: 0/5 nodes are available: 5 Insufficient memory.", repair: "Lower the request or add a node",
    why: "The same missing record as with a dead scheduler, but now with a message. The scheduler looked at five nodes and none had room for the request." },
  { id: "selector", at: 6, message: "The Service selects app=invoice. The pods carry app=invoices.", repair: "Correct the Service selector",
    why: "All three pods are healthy. The endpointslice controller did its job on a selector that matches nothing." },
  { id: "controllers", at: 1, message: null, repair: "Get kube-controller-manager running",
    why: "The Deployment is stored and nothing followed. The deployment controller has written neither a ReplicaSet nor a reason, so it is the thing to look at." },
  { id: "rbac", at: 0, message: 'The CI log has it: Error from server (Forbidden): deployments.apps is forbidden: User "ci" cannot create resource "deployments" in API group "apps" in the namespace "prod"', repair: "Give the CI user the role, then apply again",
    why: "The intent was never stored, so no component had anything to react to. This is the one case where you must apply again." },
];

export interface Solved { id: string; looks: number; wrong: number; fromTop: number }
export interface State {
  index: number;
  looked: number[];
  phase: "find" | "fix" | "fixed";
  wrong: number;
  note: { ok: boolean; text: string } | null;
  solved: Solved[];
}
export type Action =
  | { type: "look"; row: number }
  | { type: "name"; row: number }
  | { type: "fix"; fix: Fix }
  | { type: "next" }
  | { type: "reset" };

export const init = (): State => ({ index: 0, looked: [], phase: "find", wrong: 0, note: null, solved: [] });
export const current = (s: State): Case => CASES[s.index];
export const isWritten = (s: State, row: number) => s.phase === "fixed" || row < current(s).at;
export const rightFix = (c: Case): Fix => (c.message === null ? "component" : "message");
export const done = (s: State) => s.solved.length === CASES.length;

/** What the reader sees after opening a record. */
export function evidence(s: State, row: number): string {
  const c = current(s), r = RECORDS[row];
  if (isWritten(s, row)) return r.written;
  return row === c.at && c.message ? c.message : r.missing;
}

export function step(s: State, a: Action): State {
  const c = current(s);
  switch (a.type) {
    case "look":
      if (s.phase !== "find" || s.looked.includes(a.row)) return s;
      return { ...s, looked: [...s.looked, a.row], note: null };
    case "name": {
      if (s.phase !== "find") return s;
      const looked = s.looked.includes(a.row) ? s.looked : [...s.looked, a.row];
      if (a.row === c.at) return { ...s, looked, phase: "fix", note: { ok: true, text: `Yes. Everything before it is written, and ${RECORDS[a.row].by} is next.` } };
      const text = a.row < c.at
        ? "That record is there. The break is further down."
        : "That record is missing, but so is an earlier one. Its component is only waiting.";
      return { ...s, looked, wrong: s.wrong + 1, note: { ok: false, text } };
    }
    case "fix": {
      if (s.phase !== "fix") return s;
      if (a.fix !== rightFix(c)) {
        const text = a.fix === "component"
          ? "Still stuck. The component was working. It came back, tried again and left the same message."
          : "There is no message to follow. Nothing has looked at this object yet.";
        return { ...s, wrong: s.wrong + 1, note: { ok: false, text } };
      }
      return {
        ...s, phase: "fixed", note: { ok: true, text: c.why },
        solved: [...s.solved, { id: c.id, looks: s.looked.length, wrong: s.wrong, fromTop: c.at + 1 }],
      };
    }
    case "next":
      if (s.phase !== "fixed" || s.index === CASES.length - 1) return s;
      return { ...init(), index: s.index + 1, solved: s.solved };
    case "reset":
      return init();
  }
}

export function totals(s: State) {
  const sum = (f: (x: Solved) => number) => s.solved.reduce((n, x) => n + f(x), 0);
  return { cases: s.solved.length, looks: sum((x) => x.looks), fromTop: sum((x) => x.fromTop), wrong: sum((x) => x.wrong) };
}
