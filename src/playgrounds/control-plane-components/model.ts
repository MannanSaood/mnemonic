// The control plane and the node agents: a two-node cluster where every component is its own
// actor. The reader applies a Deployment and steps through the chain of watches: each step is
// one component noticing a change it watches, writing its own small change through
// kube-apiserver into etcd, and so waking the next component. Before each step the reader
// clicks the component they think acts next. Then they break the cluster: stop the scheduler,
// stop the controller-manager, kill one node's kubelet, or take away etcd's quorum, and see
// which part of the chain stops and what keeps serving traffic.
//
// After this, the reader can answer: who does what when a Deployment rolls out, and why does a
// control-plane outage freeze changes but not traffic? (No component calls another. Each
// watches the API server for objects in a state it is responsible for, and writes its result
// back through the API server, the only door to etcd. The pods, the kubelets and the
// kube-proxy rules on the nodes hold no dependency on the control plane to keep running.)
//
// Facts used (kubernetes.io, v1.3x defaults): the node lifecycle controller in
// kube-controller-manager marks a node whose heartbeats stop as Unknown after
// node-monitor-grace-period (50 s), taints it node.kubernetes.io/unreachable and marks its pods
// not ready. Pods get a default toleration of 300 s for that NoExecute taint, so they are
// evicted 300 s later. An evicted pod on a node without a kubelet stays Terminating: nothing is
// left to stop its containers and confirm. A ReplicaSet does not count pods that are being
// deleted. The scheduler only binds to Ready, untainted nodes. All writes need etcd quorum;
// kube-proxy only reads. Time moves only when the reader waits; steps are instantaneous.
// Pure state + step, tested in tests/control-plane-components.test.ts.

export const NODES = ["node-a", "node-b"] as const;
export const NOT_READY_AFTER = 50; // node-monitor-grace-period
export const EVICT_AFTER = 300; // default tolerationSeconds for node.kubernetes.io/unreachable
export const START_REPLICAS = 3;
export const MAX_REPLICAS = 6;
export const RS_NAME = "web-7d4b9";

export type Actor =
  | "deployment" | "replicaset" | "endpointslice" | "nodelifecycle"
  | "scheduler" | "kubelet-a" | "kubelet-b" | "kube-proxy";
export type Pick = Actor | "kube-apiserver" | "etcd" | "nobody";
export type Breakable = "scheduler" | "cm" | "quorum" | "kubelet-b";

export const ACTOR_INFO: Record<Actor, { name: string; idle: string }> = {
  deployment: { name: "deployment controller", idle: "its ReplicaSet already matches the Deployment, and the status is current" },
  replicaset: { name: "replicaset controller", idle: "the ReplicaSet already has as many live pods as it wants" },
  endpointslice: { name: "endpointslice controller", idle: "the EndpointSlice already lists exactly the ready pods" },
  nodelifecycle: { name: "node lifecycle controller", idle: "every node's heartbeat is fresh, or no timeout has run out yet" },
  scheduler: { name: "kube-scheduler", idle: "every pod already has a node" },
  "kubelet-a": { name: "kubelet on node-a", idle: "every pod bound to node-a is already running and reported" },
  "kubelet-b": { name: "kubelet on node-b", idle: "every pod bound to node-b is already running and reported" },
  "kube-proxy": { name: "kube-proxy", idle: "its rules already match the EndpointSlice" },
};
export const ACTORS = Object.keys(ACTOR_INFO) as Actor[];
/** The controllers that live inside kube-controller-manager. */
export const IN_CM: Actor[] = ["deployment", "replicaset", "endpointslice", "nodelifecycle"];

export interface Pod {
  name: string;
  node: number | null;
  /** the containers really run on the node (the data plane) */
  running: boolean;
  /** the Ready condition as the API server shows it */
  ready: boolean;
  /** has a deletionTimestamp: Terminating */
  deleting: boolean;
  evicted: boolean;
}

export interface NodeState { kubelet: boolean; silentSince: number | null; status: "Ready" | "Unknown"; taintedAt: number | null }

export interface Entry { id: number; ok: boolean; text: string; path: string[] }

export interface Goals { rollout: boolean; pending: boolean; cmScale: boolean; evict: boolean; quorum: boolean }

export interface State {
  t: number;
  applied: boolean;
  replicas: number; // Deployment spec.replicas
  statusReady: number; // Deployment status.availableReplicas, written by the deployment controller
  rs: { replicas: number } | null;
  pods: Pod[];
  podSeq: number;
  endpoints: string[];
  rules: string[];
  nodes: NodeState[];
  up: { scheduler: boolean; cm: boolean; quorum: boolean };
  writes: number;
  failed: number;
  steps: number;
  right: number;
  wrong: number;
  log: Entry[];
  logSeq: number;
  last: Actor | null;
  found: Goals;
  /** what the reader did, for the closing sentence */
  scaledTo: number | null;
  evictedAt: number | null;
}

export type Action =
  | { type: "apply" }
  | { type: "scale"; delta: number }
  | { type: "step" }
  | { type: "guess"; who: Pick }
  | { type: "settle" }
  | { type: "wait"; seconds: number }
  | { type: "toggle"; what: Breakable }
  | { type: "reset" };

/* ---------------- setup ---------------- */

export function init(): State {
  return {
    t: 0, applied: false, replicas: 0, statusReady: 0, rs: null, pods: [], podSeq: 0, endpoints: [], rules: [],
    nodes: NODES.map(() => ({ kubelet: true, silentSince: null, status: "Ready" as const, taintedAt: null })),
    up: { scheduler: true, cm: true, quorum: true },
    writes: 0, failed: 0, steps: 0, right: 0, wrong: 0, log: [], logSeq: 0, last: null,
    found: { rollout: false, pending: false, cmScale: false, evict: false, quorum: false },
    scaledTo: null, evictedAt: null,
  };
}

/* ---------------- queries ---------------- */

export const live = (s: State) => s.pods.filter((p) => !p.deleting);
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
/** Pods the EndpointSlice should list: Ready in the API and not being deleted. */
export const readyNames = (s: State) => s.pods.filter((p) => p.ready && !p.deleting && p.node !== null).map((p) => p.name).sort();
/** Pods that actually answer Service traffic: in kube-proxy's rules, with containers running. */
export const serving = (s: State) => s.rules.filter((n) => s.pods.some((p) => p.name === n && p.running)).length;
export const schedulable = (s: State, i: number) => s.nodes[i].status === "Ready" && s.nodes[i].taintedAt === null;
const kubeletActor = (i: number): Actor => (i === 0 ? "kubelet-a" : "kubelet-b");
const actorUp = (s: State, a: Actor) =>
  IN_CM.includes(a) ? s.up.cm : a === "scheduler" ? s.up.scheduler : a === "kubelet-a" ? s.nodes[0].kubelet : a === "kubelet-b" ? s.nodes[1].kubelet : true;
/** What `kubectl get pod` would print in the STATUS column. */
export function podStatus(s: State, p: Pod): string {
  if (p.deleting) return "Terminating";
  if (p.node === null) return "Pending";
  if (!p.running) return "ContainerCreating";
  if (s.nodes[p.node].status === "Unknown") return "Unknown";
  return "Running";
}

/* ---------------- the work each component would do now ---------------- */

export interface Work { actor: Actor; text: string; write: boolean; blockedBy: string | null; run: (s: State) => void }

export function work(s: State): Work[] {
  const out: Omit<Work, "blockedBy">[] = [];

  // node lifecycle controller: heartbeats, taints, evictions
  s.nodes.forEach((n, i) => {
    const name = NODES[i];
    if (!n.kubelet && n.silentSince !== null && n.status === "Ready" && s.t - n.silentSince >= NOT_READY_AFTER)
      out.push({ actor: "nodelifecycle", write: true, text: `${name}'s heartbeat is ${s.t - n.silentSince} s old: marks it Unknown, taints it unreachable, and marks its pods not ready`, run: (x) => {
        x.nodes[i].status = "Unknown"; x.nodes[i].taintedAt = x.t;
        for (const p of x.pods) if (p.node === i) p.ready = false;
      } });
    else if (n.taintedAt !== null && n.status === "Unknown" && s.t - n.taintedAt >= EVICT_AFTER && s.pods.some((p) => p.node === i && !p.deleting))
      out.push({ actor: "nodelifecycle", write: true, text: `the ${EVICT_AFTER} s toleration on ${name} ran out: evicts its pods`, run: (x) => {
        for (const p of x.pods) if (p.node === i && !p.deleting) { p.deleting = true; p.evicted = true; }
        if (x.evictedAt === null) x.evictedAt = x.t;
      } });
    else if (n.kubelet && n.status === "Unknown")
      out.push({ actor: "nodelifecycle", write: true, text: `${name}'s heartbeat is back: marks it Ready and removes the taint`, run: (x) => {
        x.nodes[i].status = "Ready"; x.nodes[i].taintedAt = null;
      } });
  });

  // deployment controller: owns the ReplicaSet's size
  if (s.applied && (s.rs === null || s.rs.replicas !== s.replicas))
    out.push({ actor: "deployment", write: true,
      text: s.rs === null ? `sees a Deployment with no ReplicaSet: creates ReplicaSet ${RS_NAME} with replicas ${s.replicas}` : `sees spec.replicas ${s.replicas}: scales ReplicaSet ${RS_NAME} from ${s.rs.replicas} to ${s.replicas}`,
      run: (x) => { x.rs = { replicas: x.replicas }; } });

  // replicaset controller: owns the pod count
  if (s.rs && live(s).length !== s.rs.replicas) {
    const want = s.rs.replicas, have = live(s).length;
    out.push({ actor: "replicaset", write: true,
      text: want > have ? `counts ${have} live pods for ${want} wanted: creates ${want - have} Pod object${want - have > 1 ? "s" : ""} with no node` : `counts ${have} live pods for ${want} wanted: deletes ${have - want}`,
      run: (x) => {
        const w = x.rs!.replicas, h = live(x).length;
        for (let k = h; k < w; k++) x.pods.push({ name: `${RS_NAME}-${++x.podSeq}`, node: null, running: false, ready: false, deleting: false, evicted: false });
        if (h > w) {
          const load = (n: number | null) => live(x).filter((p) => p.node === n).length;
          const rank = (p: Pod) => (p.node === null ? 0 : !p.running ? 1 : 2);
          const order = [...live(x)].sort((a, b) => rank(a) - rank(b) || load(b.node) - load(a.node) || x.pods.indexOf(b) - x.pods.indexOf(a));
          for (const p of order.slice(0, h - w)) {
            if (p.node === null) x.pods = x.pods.filter((q) => q !== p); // never scheduled: nothing to stop
            else p.deleting = true;
          }
        }
      } });
  }

  // scheduler: owns spec.nodeName of pods that have none
  const unbound = s.pods.filter((p) => p.node === null && !p.deleting);
  if (unbound.length) {
    const fits = NODES.some((_, i) => schedulable(s, i));
    out.push({ actor: "scheduler", write: true,
      text: fits ? `finds ${unbound.length} pod${unbound.length > 1 ? "s" : ""} with no node: writes a binding for each` : `finds ${unbound.length} unbound pod${unbound.length > 1 ? "s" : ""}, but no node is Ready and untainted`,
      run: (x) => {
        for (const p of x.pods.filter((q) => q.node === null && !q.deleting)) {
          let best: number | null = null, bestLoad = Infinity;
          NODES.forEach((_, i) => {
            if (!schedulable(x, i)) return;
            const l = live(x).filter((q) => q.node === i).length;
            if (l < bestLoad) { best = i; bestLoad = l; }
          });
          p.node = best;
        }
      } });
    if (!fits) (out[out.length - 1] as Work).blockedBy = "no node is Ready and untainted";
  }

  // kubelets: own the containers on their node and the pods' status
  NODES.forEach((name, i) => {
    const mine = s.pods.filter((p) => p.node === i);
    const start = mine.filter((p) => !p.deleting && !p.running);
    const report = mine.filter((p) => !p.deleting && p.running && !p.ready && s.nodes[i].status === "Ready");
    const stop = mine.filter((p) => p.deleting);
    if (!start.length && !report.length && !stop.length) return;
    const parts = [
      start.length ? `starts containers for ${start.map((p) => p.name).join(", ")} and reports them Running` : "",
      report.length ? `reports ${report.map((p) => p.name).join(", ")} Ready again` : "",
      stop.length ? `stops ${stop.map((p) => p.name).join(", ")} and confirms the deletion` : "",
    ].filter(Boolean);
    out.push({ actor: kubeletActor(i), write: true, text: `sees work bound to ${name}: ${parts.join("; ")}`, run: (x) => {
      for (const p of x.pods) if (p.node === i && !p.deleting) { p.running = true; if (x.nodes[i].status === "Ready") p.ready = true; }
      x.pods = x.pods.filter((p) => !(p.node === i && p.deleting));
    } });
  });

  // endpointslice controller: owns the Service's list of ready pods
  const want = readyNames(s);
  if (!same(want, s.endpoints))
    out.push({ actor: "endpointslice", write: true, text: want.length ? `updates the EndpointSlice to the ${want.length} ready pod${want.length > 1 ? "s" : ""}` : "empties the EndpointSlice: no pod is ready",
      run: (x) => { x.endpoints = readyNames(x); } });

  // kube-proxy: reads the EndpointSlice, programs the node's rules, writes nothing
  if (!same(s.endpoints, s.rules))
    out.push({ actor: "kube-proxy", write: false, text: `sees the EndpointSlice change: reprograms Service rules on both nodes (${s.endpoints.length} backend${s.endpoints.length === 1 ? "" : "s"})`,
      run: (x) => { x.rules = [...x.endpoints]; } });

  // deployment controller again: status flows back
  if (s.applied && s.rs && s.statusReady !== Math.min(readyNames(s).length, s.replicas))
    out.push({ actor: "deployment", write: true, text: `writes Deployment status: ${Math.min(readyNames(s).length, s.replicas)} of ${s.replicas} available`,
      run: (x) => { x.statusReady = Math.min(readyNames(x).length, x.replicas); } });

  return out.map((w) => {
    const blockedBy = (w as Work).blockedBy
      ?? (!actorUp(s, w.actor) ? `${IN_CM.includes(w.actor) ? "kube-controller-manager" : ACTOR_INFO[w.actor].name} is stopped`
      : w.write && !s.up.quorum ? "etcd has no quorum, so the write fails" : null);
    return { ...w, blockedBy };
  });
}

export const doable = (s: State) => work(s).filter((w) => w.blockedBy === null);
/** Which components could act right now (several at once is normal: they run in parallel). */
export const nextActors = (s: State) => [...new Set(doable(s).map((w) => w.actor))];

/* ---------------- helpers ---------------- */

function clone(s: State): State {
  return {
    ...s, rs: s.rs ? { ...s.rs } : null, pods: s.pods.map((p) => ({ ...p })), endpoints: [...s.endpoints], rules: [...s.rules],
    nodes: s.nodes.map((n) => ({ ...n })), up: { ...s.up }, log: [...s.log], found: { ...s.found },
  };
}

function say(s: State, ok: boolean, text: string, path: string[]) {
  s.log = [{ id: ++s.logSeq, ok, text, path }, ...s.log].slice(0, 10);
}

function wakes(s: State): string {
  const n = nextActors(s);
  if (n.length) return `watch → ${n.map((a) => ACTOR_INFO[a].name).join(", ")}`;
  return work(s).length ? "watch → (blocked)" : "watch → nothing left to do";
}

function perform(s: State, w: Work, note = "") {
  w.run(s);
  s.steps++;
  s.last = w.actor;
  const path = w.write ? [ACTOR_INFO[w.actor].name, "kube-apiserver", "etcd", wakes(s)] : ["kube-apiserver", ACTOR_INFO[w.actor].name, "node rules"];
  if (w.write) s.writes++;
  say(s, true, `${ACTOR_INFO[w.actor].name} ${w.text}.${note}`, path);
}

function stuckText(s: State): string {
  const all = work(s);
  if (!all.length) return s.applied ? "Nothing changes: every component's view matches what it wants. The cluster is settled." : "Nothing happens until someone writes a desired state. Apply the Deployment.";
  return `Nobody can act. ${all.map((w) => `${ACTOR_INFO[w.actor].name} has work, but ${w.blockedBy}`).join(". ")}.`;
}

function check(s: State) {
  const f = s.found;
  if (s.applied && s.replicas > 0 && s.statusReady === s.replicas && s.rules.length === s.replicas && live(s).every((p) => p.running)) f.rollout = true;
  if (!s.up.scheduler && s.pods.some((p) => p.node === null && !p.deleting)) f.pending = true;
  if (!s.up.cm && s.applied && s.rs !== null && s.rs.replicas !== s.replicas) f.cmScale = true;
  if (s.pods.some((p) => p.evicted) && s.endpoints.length === s.replicas && s.rules.length === s.replicas && s.replicas > 0) f.evict = true;
  if (!s.up.quorum && s.failed > 0 && serving(s) > 0) f.quorum = true;
}

/* ---------------- step ---------------- */

export function step(st: State, a: Action): State {
  if (a.type === "reset") return init();
  const s = clone(st);
  switch (a.type) {
    case "apply": {
      if (s.applied) return st;
      if (!s.up.quorum) { s.failed++; say(s, false, "kubectl apply fails: kube-apiserver cannot commit the Deployment without etcd quorum.", ["kubectl", "kube-apiserver", "etcd ✕"]); break; }
      s.applied = true; s.replicas = START_REPLICAS; s.writes++; s.last = null;
      say(s, true, `kubectl sends Deployment web (replicas ${START_REPLICAS}). kube-apiserver authenticates, authorizes, admits and validates it, then stores it in etcd. kubectl is done; it created nothing else.`, ["kubectl", "kube-apiserver", "etcd", wakes(s)]);
      break;
    }
    case "scale": {
      if (!s.applied) return st;
      const v = Math.max(0, Math.min(MAX_REPLICAS, s.replicas + a.delta));
      if (v === s.replicas) return st;
      if (!s.up.quorum) { s.failed++; say(s, false, `kubectl scale --replicas=${v} fails: no etcd quorum, so nothing can be written. The running pods do not notice.`, ["kubectl", "kube-apiserver", "etcd ✕"]); break; }
      s.replicas = v; s.writes++; s.scaledTo = v;
      say(s, true, `kubectl scale writes spec.replicas = ${v} into the Deployment. That is all it does.`, ["kubectl", "kube-apiserver", "etcd", wakes(s)]);
      break;
    }
    case "step": {
      const d = doable(s);
      if (!d.length) { say(s, false, stuckText(s), ["nobody"]); break; }
      perform(s, d[0]);
      break;
    }
    case "settle": {
      let n = 0;
      for (let w = doable(s); w.length && n < 40; w = doable(s), n++) perform(s, w[0]);
      if (n === 0) say(s, false, stuckText(s), ["nobody"]);
      break;
    }
    case "guess": {
      const d = doable(s);
      if (a.who === "kube-apiserver" || a.who === "etcd") {
        s.wrong++;
        say(s, false, a.who === "etcd"
          ? "etcd only stores what kube-apiserver writes. Nothing but kube-apiserver talks to it, and it never starts work."
          : "kube-apiserver never starts work on its own. It checks and stores what others write, and sends watch events. Which watcher cares about the last change?",
        [a.who, "?"]);
        break;
      }
      if (a.who === "nobody") {
        if (!d.length) { s.right++; say(s, true, `Right. ${stuckText(s)}`, ["nobody"]); }
        else { s.wrong++; say(s, false, `Not yet: ${d.map((w) => ACTOR_INFO[w.actor].name).join(" and ")} can act now.`, ["nobody", "?"]); }
        break;
      }
      const mine = d.find((w) => w.actor === a.who);
      if (mine) {
        s.right++;
        const others = [...new Set(d.filter((w) => w.actor !== a.who).map((w) => ACTOR_INFO[w.actor].name))];
        perform(s, mine, others.length ? ` (${others.join(" and ")} could act now too: components work in parallel.)` : "");
        break;
      }
      s.wrong++;
      const blocked = work(s).find((w) => w.actor === a.who);
      const who = ACTOR_INFO[a.who].name;
      const why = blocked ? `it has work, but ${blocked.blockedBy}` : `${ACTOR_INFO[a.who].idle}`;
      say(s, false, `Not ${who}: ${why}. ${d.length ? `Who can act: ${[...new Set(d.map((w) => ACTOR_INFO[w.actor].name))].join(", ")}.` : "Nobody can act right now."}`, [who, "?"]);
      break;
    }
    case "wait": {
      const secs = Math.max(1, Math.min(600, Math.round(a.seconds)));
      for (let i = 0; i < secs; i++) {
        s.t++;
        for (let n = 0, w = doable(s); w.length && n < 40; w = doable(s), n++) perform(s, w[0]);
        check(s);
      }
      // components whose writes fail keep retrying with backoff; count one failed attempt each
      const failing = work(s).filter((w) => actorUp(s, w.actor) && w.write && !s.up.quorum);
      s.failed += failing.length;
      if (failing.length) say(s, false, `${secs} s pass. ${[...new Set(failing.map((w) => ACTOR_INFO[w.actor].name))].join(", ")} keep${failing.length === 1 ? "s" : ""} retrying writes that fail without etcd quorum. ${serving(s)} pods still answer traffic.`, ["kube-apiserver", "etcd ✕"]);
      else say(s, true, `${secs} s pass. t = ${s.t} s.`, ["clock"]);
      break;
    }
    case "toggle": {
      const w = a.what;
      if (w === "scheduler") {
        s.up.scheduler = !s.up.scheduler;
        say(s, s.up.scheduler, s.up.scheduler ? "kube-scheduler is back. It lists unbound pods and carries on: everything it needs is in the API." : "kube-scheduler stopped. With one replica there is no standby to take over the lease.", ["kube-scheduler"]);
      } else if (w === "cm") {
        s.up.cm = !s.up.cm;
        say(s, s.up.cm, s.up.cm ? "kube-controller-manager is back. Every controller re-lists and compares." : "kube-controller-manager stopped: the deployment, replicaset, endpointslice and node lifecycle controllers stop with it.", ["kube-controller-manager"]);
      } else if (w === "quorum") {
        s.up.quorum = !s.up.quorum;
        say(s, s.up.quorum, s.up.quorum ? "etcd has a majority again. Writes commit, and blocked components catch up." : "etcd lost quorum: 2 of 3 members are down. No write can commit, and kube-apiserver cannot serve consistent reads.", ["etcd"]);
      } else {
        const n = s.nodes[1];
        n.kubelet = !n.kubelet;
        n.silentSince = n.kubelet ? null : s.t;
        say(s, n.kubelet, n.kubelet ? "node-b's kubelet is back. It renews its lease and reconciles the pods bound to its node." : "node-b's kubelet died. Its containers keep running; nothing reports for them or renews the node's lease.", ["kubelet on node-b"]);
      }
      break;
    }
  }
  check(s);
  return s;
}

export const CHALLENGES: { id: keyof Goals; text: string }[] = [
  { id: "rollout", text: "Apply the Deployment and step through until the Service has 3 backends." },
  { id: "pending", text: "Stop the scheduler, then scale up. The new pods exist, but have no node." },
  { id: "cmScale", text: "Stop the controller-manager, then scale. Only the spec changes." },
  { id: "evict", text: "Kill node-b's kubelet and wait. Its pods leave the Service, then get replaced." },
  { id: "quorum", text: "Take away etcd's quorum and try to change something. Traffic still flows." },
];
