// One service in a cluster, changed by hand, by a pipeline and through Git.
//
// After this, the reader can answer: what happens to a change by hand when an agent pulls from Git?
// (It is undone on the next pass.) And: what can somebody steal from the pipeline? (With push the
// key to the cluster. With pull only the right to propose a commit.)
//
// A small simulation, no real cluster. Pure state + step, tested in tests/delivery-and-cloud-gitops.test.ts.

export type Mode = "push" | "pull";
export interface Spec { version: number; copies: number }
export interface Event { id: number; minute: number; who: "you, by hand" | "pipeline" | "agent" | "commit" | "thief"; text: string; recorded: boolean }
export interface State {
  mode: Mode; minute: number; git: Spec; cluster: Spec; log: Event[]; undone: number;
  /** changes made in the cluster, and how many of them Git explains */
  changes: number; explained: number; handInPull: boolean; stolen: Mode | null;
}
export type Action =
  | { type: "mode"; value: Mode } | { type: "handScale" } | { type: "handBack" } | { type: "release" } | { type: "revert" }
  | { type: "scaleInGit" } | { type: "wait" } | { type: "steal" } | { type: "reset" };
export const PASS = 3;
export const init = (mode: Mode = "pull"): State => ({ mode, minute: 0, git: { version: 1, copies: 3 }, cluster: { version: 1, copies: 3 }, log: [], undone: 0, changes: 0, explained: 0, handInPull: false, stolen: null });
export const equal = (s: State) => s.git.version === s.cluster.version && s.git.copies === s.cluster.copies;
export const broken = (s: State) => s.cluster.version === 2;
const say = (s: State, who: Event["who"], text: string, recorded: boolean): State => ({ ...s, log: [{ id: s.log.length + 1, minute: s.minute, who, text, recorded }, ...s.log] });
const show = (x: Spec) => `version ${x.version}, ${x.copies} copies`;

function hand(s: State, to: Spec, text: string): State {
  if (to.version === s.cluster.version && to.copies === s.cluster.copies) return s;
  return say({ ...s, cluster: to, changes: s.changes + 1, handInPull: s.handInPull || s.mode === "pull" }, "you, by hand", text, false);
}
/** A commit. A pushing pipeline deploys it at once, an agent finds it on its next pass. */
function commit(s: State, to: Spec, text: string): State {
  if (to.version === s.git.version && to.copies === s.git.copies) return s;
  const c = say({ ...s, git: to }, "commit", text, true);
  return s.mode === "push" ? say({ ...c, cluster: to, changes: c.changes + 1, explained: c.explained + 1 }, "pipeline", `sets ${show(to)}`, true) : c;
}
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "mode": return init(a.value);
    case "handScale": return hand(s, { ...s.cluster, copies: 8 }, "8 copies, because of a peak");
    case "handBack": return hand(s, { ...s.cluster, version: 1 }, "back to version 1");
    case "release": return commit(s, { ...s.git, version: 2 }, "invoice: version 1 -> 2, approved");
    case "revert": return commit(s, { ...s.git, version: 1 }, "revert: version 2 -> 1");
    case "scaleInGit": return commit(s, { ...s.git, copies: 8 }, "invoice: 3 -> 8 copies, approved");
    case "steal": return say({ ...s, stolen: s.mode }, "thief", s.mode === "push" ? "has the key to the cluster and can change anything in it" : "finds no key. A commit without approval is all they can propose", false);
    case "wait": {
      const t = { ...s, minute: s.minute + PASS };
      if (s.mode === "push") return t;
      if (equal(s)) return say(t, "agent", "compared, nothing to do", true);
      const undo = s.log.find((e) => e.who !== "agent")?.who === "you, by hand";
      return say({ ...t, cluster: s.git, changes: s.changes + 1, explained: s.explained + 1, undone: s.undone + (undo ? 1 : 0) }, "agent", `cluster had ${show(s.cluster)}, sets ${show(s.git)}`, true);
    }
  }
}
