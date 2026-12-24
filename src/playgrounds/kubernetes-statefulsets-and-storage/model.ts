// StatefulSets and storage: a broker's node goes silent, and somebody has to decide.
//
// After this, the reader can answer: what does a StatefulSet keep for a pod that is replaced? (Its
// name and its disk.) And why does it start no replacement when the node is unreachable? (The old
// pod may still run. From outside, a cut cable and a dead machine look the same. Two pods with one
// identity are worse than one that is missing.)
//
// Two clusters get the same trouble. One runs three event log brokers as a Deployment with emptyDir
// volumes, the other as a StatefulSet with one claim per pod. Each broker holds a 40 GB log.
// Simplified: time runs in minutes. A silent node is marked unreachable after 1 minute (50 s by
// default) and its pods are evicted 5 minutes later. A pod starts in 1 minute. A volume that was
// never unmounted is detached by force after 6 minutes. The storage does not stop a cut-off node
// from writing.
// Pure state + step, tested in tests/kubernetes-statefulsets-and-storage.test.ts.

export const LOG_GB = 40, COPY_PER_MIN = 10, MARK = 1, EVICT = 6, DETACH = 6;
export type Truth = "cut" | "off";
export type Phase = "running" | "starting" | "copying" | "queued" | "unreachable" | "terminating" | "attaching" | "deleted";
export interface Pod { name: string; node: number; phase: Phase; /** minutes left in starting or attaching */ left: number; gb: number; born: number }
export interface Incident {
  truth: Truth; age: number;
  /** did the reader find out what happened, before deciding? */
  known: boolean;
  /** how the name of broker-1 was given free, or null while the old pod still holds it */
  freed: "force" | "taint" | null;
  /** was the truth known when the name was freed? */
  sure: boolean;
}
export interface LogEntry { id: number; ok: boolean; text: string; path: string[] }
export interface Totals {
  /** GB copied from the other brokers */ copied: number;
  /** minutes without broker-1 */ missing: number;
  /** minutes with two of broker-1 */ double: number;
}
export interface Found { sameDisk: boolean; waited: boolean; double: boolean; safe: boolean; blocked: boolean }
export interface State {
  now: number; seq: number;
  set: Pod[]; dep: Pod[];
  /** the Deployment's pod on the silent node, still listed until the node returns */
  depOld: Pod | null;
  incident: Incident | null;
  /** the old broker-1, still running after its name was given to another */
  ghost: boolean;
  totals: Totals; found: Found; log: LogEntry[];
}
export type Action =
  | { type: "delete"; i: number }
  | { type: "lose"; truth: Truth }
  | { type: "wait"; minutes: number }
  | { type: "look" }
  | { type: "powerOff" }
  | { type: "free"; how: "force" | "taint" }
  | { type: "back" }
  | { type: "reset" };

const ALPHABET = "bcdfghjklmnpqrstvwxz2456789";
/** A Deployment's pod gets a new random-looking suffix each time. */
export const suffix = (seed: number) => Array.from({ length: 5 }, (_, i) => ALPHABET[(seed * 7 + i * 11 + seed * i * 5) % ALPHABET.length]).join("");

const pod = (name: string, node: number, born = 0, phase: Phase = "running", gb = LOG_GB, left = 0): Pod => ({ name, node, phase, left, gb, born });

export function init(): State {
  return {
    now: 0, seq: 3,
    set: [0, 1, 2].map((i) => pod(`broker-${i}`, i + 1)),
    dep: [0, 1, 2].map((i) => pod(`broker-${suffix(i)}`, i + 1)),
    depOld: null, incident: null, ghost: false,
    totals: { copied: 0, missing: 0, double: 0 },
    found: { sameDisk: false, waited: false, double: false, safe: false, blocked: false }, log: [],
  };
}

/** What the control plane can see of the silent node. It never includes the truth. */
export const nodeStatus = (s: State) => (!s.incident ? "Ready" : s.incident.age < MARK ? "Ready (last heartbeat is old)" : "Unknown: unreachable");
export const canDecide = (s: State) => !!s.incident && s.incident.age >= MARK && !s.incident.freed;
const spare = (node: number) => (node === 4 ? 2 : 4);

function say(s: State, ok: boolean, path: string[], text: string): State {
  return { ...s, log: [{ id: s.log.length, ok, path, text }, ...s.log].slice(0, 30) };
}
const setPod = (list: Pod[], i: number, p: Partial<Pod>) => list.map((x, j) => (j === i ? { ...x, ...p } : x));

function minute(s0: State): State {
  let s: State = { ...s0, now: s0.now + 1, totals: { ...s0.totals }, set: s0.set.map((p) => ({ ...p })), dep: s0.dep.map((p) => ({ ...p })) };
  const inc = s.incident ? { ...s.incident, age: s.incident.age + 1 } : null;
  s.incident = inc;

  if (inc && inc.age === EVICT) {
    if (s.set[1].phase === "unreachable") {
      s.set[1].phase = "terminating";
      s = say(s, false, ["node silent", "evicted", "broker-1: Terminating"], "StatefulSet: broker-1 is marked for deletion. The kubelet that would confirm it cannot be reached, so the name stays taken and no replacement starts.");
    }
    if (s.dep[1].phase === "unreachable") {
      const old = { ...s.dep[1], phase: "terminating" as Phase };
      const fresh = pod(`broker-${suffix(s.seq)}`, spare(old.node), s.now, "starting", 0, 1);
      s = { ...s, seq: s.seq + 1, depOld: old, dep: setPod(s.dep, 1, fresh) };
      s = say(s, false, ["node silent", "evicted", fresh.name], `Deployment: ${fresh.name} starts at once on node ${fresh.node}, with a new name and an empty disk.`);
      return tail(s, 1);
    }
  }
  return tail(s);
}

/** Everything that just needs time. `skip` leaves out the Deployment pod that was created this minute. */
function tail(s: State, skip = -1): State {
  for (const p of s.set) {
    if ((p.phase === "starting" || p.phase === "attaching") && --p.left <= 0) {
      if (p.phase === "attaching") { p.phase = "starting"; p.left = 1; } else { p.phase = "running"; p.left = 0; }
    }
  }
  // Ordered start: a missing broker waits until every lower one runs.
  s.set.forEach((p, i) => { if (p.phase === "queued" && s.set.slice(0, i).every((q) => q.phase === "running")) { p.phase = "starting"; p.left = 1; } });
  s.dep.forEach((p, i) => {
    if (i === skip) return;
    if (p.phase === "starting" && --p.left <= 0) p.phase = "copying";
    else if (p.phase === "copying") {
      p.gb += COPY_PER_MIN; s.totals.copied += COPY_PER_MIN;
      if (p.gb >= LOG_GB) p.phase = "running";
    }
  });
  if (s.set[1].phase !== "running") s.totals.missing++;
  if (s.ghost && s.set[1].phase === "running") s.totals.double++;
  return judge(s);
}

function judge(s: State): State {
  const inc = s.incident, f = s.found;
  return { ...s, found: {
    sameDisk: f.sameDisk || s.set.some((p) => p.born > 0 && p.phase === "running"),
    waited: f.waited || (!!inc && inc.age >= 10 && !inc.freed),
    double: f.double || s.totals.double > 0,
    safe: f.safe || (!!inc && !!inc.freed && inc.sure && inc.truth === "off" && s.set[1].phase === "running"),
    blocked: f.blocked || s.set[2].phase === "queued",
  } };
}

export function step(s: State, a: Action): State {
  const inc = s.incident;
  switch (a.type) {
    case "reset": return init();
    case "wait": { let t = s; for (let i = 0; i < a.minutes; i++) t = minute(t); return t; }
    case "delete": {
      let t = s;
      const old = s.set[a.i], od = s.dep[a.i];
      if (old.phase === "running") {
        const wait = !s.set.slice(0, a.i).every((q) => q.phase === "running");
        t = { ...t, set: setPod(t.set, a.i, { phase: wait ? "queued" : "starting", left: wait ? 0 : 1, born: s.now + 1 }) };
        t = say(t, !wait, [`delete ${old.name}`, wait ? "waits" : old.name, "data intact"], wait
          ? `StatefulSet: ${old.name} is not started again yet. Pods start in order, and a lower one is not running.`
          : `StatefulSet: a new pod gets the name ${old.name} and the claim data-${old.name}. Its ${LOG_GB} GB are still there.`);
      }
      if (od.phase === "running") {
        const fresh = pod(`broker-${suffix(t.seq)}`, od.node, s.now + 1, "starting", 0, 1);
        t = { ...t, seq: t.seq + 1, dep: setPod(t.dep, a.i, fresh) };
        t = say(t, false, [`delete ${od.name}`, fresh.name, "0 GB"], `Deployment: ${fresh.name} replaces ${od.name}. The emptyDir went with the old pod, so ${LOG_GB} GB must be copied from the others.`);
      }
      return judge(t);
    }
    case "lose": {
      if (inc || s.set[1].phase !== "running" || s.dep[1].phase !== "running") return s;
      const t: State = { ...s, incident: { truth: a.truth, age: 0, known: false, freed: null, sure: false }, set: setPod(s.set, 1, { phase: "unreachable" }), dep: setPod(s.dep, 1, { phase: "unreachable" }) };
      return say(t, false, [`node ${s.set[1].node}`, "no heartbeat"], `Node ${s.set[1].node}, which runs broker-1, stops answering. Nobody knows why yet.`);
    }
    case "look": {
      if (!inc || inc.known) return s;
      return say({ ...s, incident: { ...inc, known: true } }, true, ["machine console", inc.truth === "cut" ? "running" : "no power"],
        inc.truth === "cut" ? "The machine is up. Only its network is cut, and broker-1 is still running on it." : "The machine has no power. Nothing runs on it.");
    }
    case "powerOff": {
      if (!inc) return s;
      const t = { ...s, incident: { ...inc, truth: "off" as Truth, known: true }, ghost: false };
      return say(t, true, ["power off", "node down"], s.ghost ? "The machine is off. The second broker-1 has stopped, and what it wrote has to be sorted out by hand." : "The machine is off. Whatever ran on it has stopped, so nobody has to guess any more.");
    }
    case "free": {
      if (!canDecide(s) || !inc) return s;
      const old = s.set[1], attach = a.how === "force";
      const t: State = { ...s, ghost: inc.truth === "cut", incident: { ...inc, freed: a.how, sure: inc.known },
        set: setPod(s.set, 1, { node: spare(old.node), phase: attach ? "attaching" : "starting", left: attach ? DETACH : 1, born: s.now + 1 }) };
      return say(t, inc.truth === "off", [a.how === "force" ? "force delete" : "taint out-of-service", "name free", "broker-1"], attach
        ? `You told Kubernetes that broker-1 is gone. A new one is placed on node ${spare(old.node)} and waits up to ${DETACH} minutes for the disk.`
        : `You told Kubernetes that the node is shut down. The disk is detached at once, and broker-1 starts on node ${spare(old.node)}.`);
    }
    case "back": {
      if (!inc) return s;
      const p = s.set[1];
      const next: Partial<Pod> = p.phase === "unreachable" ? (inc.truth === "cut" ? { phase: "running" } : { phase: "starting", left: 1 })
        : p.phase === "terminating" ? { phase: "starting", left: 1, born: s.now + 1 }
        : p.phase === "attaching" ? { phase: "starting", left: 1 } : {};
      const d = s.dep[1];
      // An emptyDir belongs to the pod, so it is still there if the pod was not evicted yet.
      const dn: Partial<Pod> = d.phase === "unreachable" ? { phase: "running" } : {};
      const t: State = { ...s, incident: null, ghost: false, depOld: null, set: setPod(s.set, 1, next), dep: setPod(s.dep, 1, dn) };
      return judge(say(t, true, ["node back", "kubelet confirms", "broker-1"], s.ghost
        ? "The node is back. Its kubelet finds that the old broker-1 no longer exists in the API and stops it."
        : p.phase === "terminating" ? "The node is back. Its kubelet confirms that the old pod is gone, and broker-1 starts again with its disk." : "The node is back, and its kubelet reports again."));
    }
  }
}

export type Verdict = "none" | "waiting" | "lucky" | "double" | "sure" | "working";
export function verdict(s: State): Verdict {
  const inc = s.incident;
  if (s.totals.double > 0) return "double";
  if (!inc) return "none";
  if (!inc.freed) return "waiting";
  if (s.set[1].phase !== "running") return "working";
  return inc.sure ? "sure" : "lucky";
}
