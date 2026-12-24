// Pods and the sandbox: a payments API and an audit-log shipper share a pod. The reader records
// audit events, then crashes the API, the shipper or the sandbox, or deletes the pod, and sees what
// each event keeps and what it takes away. A counterfactual pod has no sandbox: the API container
// owns the namespaces itself.
//
// After this, the reader can answer: what do containers in a pod share, and what survives when one
// of them restarts? (The sandbox holds the network and IPC namespaces, so the pod's IP, localhost
// and shared memory outlive every container. An emptyDir volume belongs to the pod. A container's
// own files go with the container. Without a sandbox, one container's crash moves the pod to a new
// address and cuts its neighbour off.)
//
// Simplified: restarts are instant, every new network namespace gets a new IP, and the shipper
// uploads only when told to.

export type Owner = "sandbox" | "api";
export type Where = "own" | "volume";
export type Fate = "kept" | "new" | "lost" | "broken" | "empty";
export interface Row { name: string; belongs: string; fate: Fate; note: string }
export interface Entry { id: number; ok: boolean; text: string; path: string[] }

export interface State {
  owner: Owner;
  where: Where;
  sharePid: boolean;
  /** Pods created so far; each is a new pod with a new name. */
  pod: number;
  /** Network namespaces created so far. Each API or shipper process is in one of them. */
  nets: number;
  apiNet: number;
  shipperNet: number;
  apiRestarts: number;
  shipperRestarts: number;
  /** Audit events by where they are now. */
  own: number;
  volume: number;
  shipped: number;
  lost: number;
  recorded: number;
  crashed: boolean;
  /** API crashes that also changed the pod's IP. */
  ipMoves: number;
  rows: Row[];
  log: Entry[];
  next: number;
}

export type Action =
  | { type: "record" }
  | { type: "ship" }
  | { type: "crash"; who: "api" | "shipper" }
  | { type: "sandbox" }
  | { type: "delete" }
  | { type: "where"; to: Where }
  | { type: "owner"; to: Owner }
  | { type: "pid"; on: boolean }
  | { type: "reset" };

export const BATCH = 5;

export const init = (owner: Owner = "sandbox"): State => ({
  owner, where: "own", sharePid: false, pod: 1, nets: 1, apiNet: 1, shipperNet: 1, apiRestarts: 0, shipperRestarts: 0,
  own: 0, volume: 0, shipped: 0, lost: 0, recorded: 0, crashed: false, ipMoves: 0, rows: [], log: [], next: 1,
});

/** The pod's address is the address of the network namespace the API is in. */
export const ip = (net: number) => `10.4.2.${16 + net}`;
export const connected = (s: State) => s.apiNet === s.shipperNet;

const say = (s: State, ok: boolean, text: string, path: string[]): State => ({ ...s, log: [{ id: s.next, ok, text, path }, ...s.log].slice(0, 5), next: s.next + 1 });
const events = (n: number) => `${n} event${n === 1 ? "" : "s"}`;

function fates(before: State, after: State, ipc: Fate): Row[] {
  const moved = after.apiNet !== before.apiNet;
  const holder = before.owner === "sandbox" ? "sandbox" : "API container";
  const files = (n: number, kept: boolean, keptNote: string, lostNote: string): Pick<Row, "fate" | "note"> =>
    n === 0 ? { fate: "empty", note: "nothing was stored there" } : kept ? { fate: "kept", note: `${events(n)} ${keptNote}` } : { fate: "lost", note: `${events(n)} ${lostNote}` };
  return [
    { name: "Pod IP", belongs: holder, fate: moved ? "new" : "kept", note: moved ? `${ip(before.apiNet)} became ${ip(after.apiNet)}` : ip(after.apiNet) },
    { name: "localhost between the two", belongs: holder, fate: connected(after) ? (moved ? "new" : "kept") : "broken", note: connected(after) ? "both are in one network namespace" : "the shipper is still in the old network namespace" },
    { name: "Shared memory segment", belongs: holder, fate: ipc, note: ipc === "kept" ? "the IPC namespace is still there" : ipc === "broken" ? "it is in the old IPC namespace, which the API has left" : "it went with the IPC namespace" },
    { name: "Files in /audit", belongs: "pod (emptyDir)", ...files(before.volume, after.volume > 0, "still there", "deleted with the pod") },
    { name: "Files in the API's /var/log", belongs: "API container", ...files(before.own, after.own > 0, "still there", "went with the container") },
  ];
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "record": {
      const n = { ...s, recorded: s.recorded + BATCH, [s.where]: s[s.where] + BATCH };
      return s.where === "own"
        ? say(n, true, `The API wrote ${events(BATCH)} to /var/log/audit, in its own filesystem. The shipper cannot see that path's contents.`, ["api", "own files"])
        : say(n, connected(s), connected(s) ? `The API wrote ${events(BATCH)} to /audit and woke the shipper on 127.0.0.1:9600.` : `The API wrote ${events(BATCH)} to /audit, but nothing answered on 127.0.0.1:9600.`, ["api", "/audit", connected(s) ? "shipper" : "refused"]);
    }
    case "ship": {
      if (s.volume === 0) return say(s, false, s.own > 0 ? `The shipper found /audit empty. ${events(s.own)} sit in the API's own filesystem, where it cannot look.` : "The shipper found nothing new to upload.", ["shipper", "/audit", "empty"]);
      return say({ ...s, volume: 0, shipped: s.shipped + s.volume }, true, `The shipper read ${events(s.volume)} from /audit and uploaded them.`, ["shipper", "/audit", "store"]);
    }
    case "crash": {
      if (a.who === "shipper") {
        // A restarted shipper joins whatever network namespace the pod has now.
        const n = { ...s, shipperRestarts: s.shipperRestarts + 1, shipperNet: s.apiNet };
        return say({ ...n, rows: fates(s, n, "kept") }, true, "The shipper crashed and was restarted in the same pod. The API noticed only a failed wake-up call.", ["shipper", "restart"]);
      }
      const own = s.owner === "api";
      const nets = own ? s.nets + 1 : s.nets;
      const n: State = { ...s, crashed: true, apiRestarts: s.apiRestarts + 1, nets, apiNet: own ? nets : s.apiNet, ipMoves: s.ipMoves + (own ? 1 : 0), lost: s.lost + s.own, own: 0 };
      return say({ ...n, rows: fates(s, n, own ? "broken" : "kept") }, !own && s.own === 0,
        own ? "The API crashed and took the pod's namespaces with it. Its replacement has a new IP, and the shipper is left behind." : "The API crashed and was restarted. It joined the sandbox that was already there.",
        own ? ["api", "new namespaces"] : ["api", "restart", "same sandbox"]);
    }
    case "sandbox": {
      if (s.owner !== "sandbox") return s;
      const nets = s.nets + 1;
      const n: State = { ...s, nets, apiNet: nets, shipperNet: nets, apiRestarts: s.apiRestarts + 1, shipperRestarts: s.shipperRestarts + 1, lost: s.lost + s.own, own: 0 };
      return say({ ...n, rows: fates(s, n, "lost") }, false, "The sandbox died. The kubelet stopped both containers, made a new sandbox with a new IP and started them again. It is still the same pod on the same node.", ["sandbox", "new sandbox", "both restart"]);
    }
    case "delete": {
      const nets = s.nets + 1;
      const n: State = { ...s, pod: s.pod + 1, nets, apiNet: nets, shipperNet: nets, apiRestarts: 0, shipperRestarts: 0, lost: s.lost + s.own + s.volume, own: 0, volume: 0 };
      return say({ ...n, rows: fates(s, n, "lost") }, false, "The pod was deleted and its Deployment created another one. Nothing of the old pod is reused.", ["pod", "new pod"]);
    }
    case "where": return { ...s, where: a.to };
    case "owner": return { ...init(a.to), where: s.where, sharePid: s.sharePid, crashed: s.crashed };
    case "pid": return { ...s, sharePid: a.on };
    case "reset": return init();
  }
}

export interface Look { cmd: string; api: string; shipper: string; shared: boolean }

/** The same command run in each container. */
export function looks(s: State): Look[] {
  const all = "1 pause · 7 api · 15 shipper";
  return [
    { cmd: "hostname -i", api: ip(s.apiNet), shipper: ip(s.shipperNet), shared: connected(s) },
    { cmd: "connect 127.0.0.1:9600", api: connected(s) ? "connected" : "connection refused", shipper: "connected", shared: connected(s) },
    { cmd: "ls /audit", api: events(s.volume), shipper: events(s.volume), shared: true },
    { cmd: "ls /var/log/audit", api: events(s.own), shipper: "No such file or directory", shared: false },
    { cmd: "ps", api: s.sharePid ? all : "1 api", shipper: s.sharePid ? all : "1 shipper", shared: s.sharePid },
  ];
}
