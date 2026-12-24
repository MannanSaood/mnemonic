// ConfigMaps and Secrets: rotate a leaked key under load.
//
// After this, the reader can answer: I changed the Secret, so which running pods use the new
// value, and when? (Environment variables and subPath mounts: only pods started afterwards. A
// mounted directory: after the kubelet's delay, and only if the app reads the file again.) And:
// who can read it? (Base64 stops nobody. Encryption at rest covers etcd and its backups. Access
// rules cover the API, and permission to create pods is permission to read.)
//
// Three Deployments of 10 pods get the same Secret in three ways. The Secret changes at 0 s. The
// provider accepts both keys until it revokes the old one.
// Simplified: each pod takes one payment per second; the kubelets' delays are spread evenly up to
// the chosen maximum; a rollout replaces one pod every 10 s.
// Pure state + step, tested in tests/kubernetes-config-and-secrets.test.ts.

export const PODS = 10, END = 900, PER_POD = 10;
export const LANES = ["env", "subPath", "dir"] as const;
export type Lane = (typeof LANES)[number];

export interface Settings {
  /** seconds until the provider refuses the old key */
  overlap: number;
  /** the longest time a kubelet takes to refresh the mounted files */
  delay: number;
  /** does the app read the file for each payment, or once at start-up? */
  reread: boolean;
  /** second at which a rollout restart begins, or null for none */
  rollout: number | null;
}
export interface Access { encrypted: boolean; canGet: boolean; canCreatePods: boolean }
export interface LaneRun { lane: Lane; newAt: (number | null)[]; failed: number; doneAt: number | null }
export interface Found { quiet: boolean; rolled: boolean; stale: boolean; locked: boolean }
export interface State { settings: Settings; access: Access; key: string; rotated: boolean; lanes: LaneRun[]; found: Found }
export type Action =
  | { type: "set"; patch: Partial<Settings> }
  | { type: "access"; patch: Partial<Access> }
  | { type: "key"; key: string }
  | { type: "rotate" }
  | { type: "reset" };

export const TOTAL = PODS * END;

/** When pod i of this lane starts using the new key, or null if it never does. */
export function newAt(lane: Lane, i: number, s: Settings): number | null {
  const mounted = lane === "dir" && s.reread ? Math.round((s.delay * (i + 1)) / PODS) : Infinity;
  const replaced = s.rollout === null ? Infinity : s.rollout + PER_POD * (i + 1);
  const t = Math.min(mounted, replaced);
  return t < END ? t : null;
}

export function runLane(lane: Lane, s: Settings): LaneRun {
  const at = Array.from({ length: PODS }, (_, i) => newAt(lane, i, s));
  const failed = at.reduce<number>((sum, t) => sum + Math.max(0, (t ?? END) - s.overlap), 0);
  return { lane, newAt: at, failed, doneAt: at.includes(null) ? null : Math.max(...(at as number[])) };
}

/** What `data:` holds in the Secret. An encoding, with no key involved. */
export const encode = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));

export interface Reader { who: string; how: string; reads: boolean; needed: boolean; stop: string }
export function readers(a: Access): Reader[] {
  return [
    { who: "The payments pod", how: "mounts the Secret", reads: true, needed: true, stop: "It needs the key." },
    { who: "Someone with an etcd backup", how: "opens the file", reads: !a.encrypted, needed: false, stop: "The stored bytes are encrypted." },
    { who: "A developer", how: "kubectl get secret -o yaml", reads: a.canGet, needed: false, stop: "RBAC refuses get and list." },
    { who: "The same developer", how: "starts a pod that prints it", reads: a.canCreatePods, needed: false, stop: "RBAC refuses creating pods here." },
  ];
}

const DEFAULTS: Settings = { overlap: 300, delay: 120, reread: true, rollout: null };
export function init(): State {
  return { settings: DEFAULTS, access: { encrypted: false, canGet: true, canCreatePods: true }, key: "pay-key-2", rotated: false, lanes: [], found: { quiet: false, rolled: false, stale: false, locked: false } };
}

function finish(s: State): State {
  const lanes = s.rotated ? LANES.map((l) => runLane(l, s.settings)) : [];
  const by = (l: Lane) => lanes.find((x) => x.lane === l);
  const st = s.settings;
  return { ...s, lanes, found: {
    quiet: s.found.quiet || (st.rollout === null && by("dir")?.failed === 0 && st.overlap < END),
    rolled: s.found.rolled || (st.rollout !== null && by("env")?.failed === 0 && st.overlap < END),
    stale: s.found.stale || (st.rollout === null && !st.reread && !!by("dir")?.failed),
    locked: s.found.locked || readers(s.access).every((r) => r.reads === r.needed),
  } };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "set": return finish({ ...s, settings: { ...s.settings, ...a.patch } });
    case "access": return finish({ ...s, access: { ...s.access, ...a.patch } });
    case "key": return { ...s, key: a.key.slice(0, 40) };
    case "rotate": return finish({ ...s, rotated: true });
  }
}
