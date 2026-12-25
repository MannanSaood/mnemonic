// Purpose: after this, the reader can answer "a lower part changed: what has to move, and how many
// commands is that?"
// Insight: a changed commit is a new one, so all above it stand on the old one. One rebase with
// --update-refs moves the row and its names.
import { addCommit, reachable, type Commits } from "../git-branches-are-pointers/graph.ts";

export const STACK = ["table", "code", "screen"] as const;
export type Branch = (typeof STACK)[number];
export type Prediction = "none" | "one" | "both";
export interface State {
  commits: Commits;
  local: Record<Branch, string>; server: Record<Branch, string>;
  /** Commands typed since the remark came in. */
  typed: string[];
  amended: boolean; how: "hand" | "once" | null;
  note: string; ok: boolean;
  parts: number; remarks: number;
  prediction: Prediction | null;
}
export type Action =
  | { type: "amend" } | { type: "rebase"; branch: "code" | "screen" } | { type: "push"; branch: Branch }
  | { type: "once" } | { type: "pushAll" }
  | { type: "parts"; value: number } | { type: "remarks"; value: number } | { type: "predict"; value: Prediction } | { type: "reset" };

export const init = (): State => {
  let c = addCommit({}, "M", [], "main");
  c = addCommit(c, "T1", ["M"], "Add the table", 0);
  c = addCommit(c, "C1", ["T1"], "Add the code", 0);
  c = addCommit(c, "S1", ["C1"], "Add the screen", 0);
  const at = { table: "T1", code: "C1", screen: "S1" };
  return { commits: c, local: at, server: { ...at }, typed: [], amended: false, how: null, note: "Three changes, each on top of the one before. A reviewer writes: the table lacks an index.", ok: true, parts: 3, remarks: 4, prediction: null };
};

export function step(s: State, a: Action): State {
  const type = (...commands: string[]) => [...s.typed, ...commands];
  switch (a.type) {
    case "amend":
      if (s.amended) return s;
      return { ...s, commits: addCommit(s.commits, "T2", ["M"], "Add the table (with index)", 1), local: { ...s.local, table: "T2" }, amended: true, how: "hand", typed: type("git switch table", "git commit --amend"), note: "The table has a new commit, T2. code and screen still stand on T1.", ok: false };
    case "rebase": {
      const below = a.branch === "code" ? "table" : "code", id = a.branch === "code" ? "C2" : "S2";
      if (s.how !== "hand" || s.commits[id]) return s;
      if (a.branch === "screen" && s.local.code === "C1") return { ...s, typed: type("git rebase code screen"), note: "Nothing happened. code is still the old one, and screen stands on it already. The order counts.", ok: false };
      const done = a.branch === "screen";
      return { ...s, commits: addCommit(s.commits, id, [s.local[below]], `Add the ${a.branch}`, 1), local: { ...s.local, [a.branch]: id }, typed: type(`git rebase --onto ${below} ${a.branch === "code" ? "T1" : "C1"} ${a.branch}`), note: done ? "The row is in line again on your machine. The server still has the old one." : "code stands on the new table. You had to know the old id, T1, to leave it out.", ok: done };
    }
    case "push":
      if (s.how !== "hand" || s.server[a.branch] === s.local[a.branch]) return s;
      return finish({ ...s, server: { ...s.server, [a.branch]: s.local[a.branch] }, typed: type(`git push --force-with-lease origin ${a.branch}`) }, `The server has the new ${a.branch}.`);
    case "once": {
      if (s.how) return s;
      let c = addCommit(s.commits, "T2", ["M"], "Add the table (with index)", 1);
      c = addCommit(c, "C2", ["T2"], "Add the code", 1);
      c = addCommit(c, "S2", ["C2"], "Add the screen", 1);
      return { ...s, commits: c, local: { table: "T2", code: "C2", screen: "S2" }, amended: true, how: "once", typed: type("git commit --fixup table", "git rebase --autosquash --update-refs main"), note: "You never left screen. The repair is part of T2, and all three names moved.", ok: true };
    }
    case "pushAll":
      if (s.how !== "once" || synced(s)) return s;
      return finish({ ...s, server: { ...s.local }, typed: type("git push --force-with-lease --atomic origin table code screen") }, "The server took all three at once.");
    case "parts": return { ...s, parts: a.value };
    case "remarks": return { ...s, remarks: a.value };
    case "predict": return { ...s, prediction: a.value };
    case "reset": return init();
  }
}
const finish = (s: State, note: string): State => {
  const line = inLine(s, s.server);
  return { ...s, note: line ? `${note} Reviewers see one story again.` : `${note} On the server, the row does not fit together at the moment.`, ok: line };
};
const inLine = (s: State, at: Record<Branch, string>) => s.commits[at.code].parents[0] === at.table && s.commits[at.screen].parents[0] === at.code;
export const synced = (s: State) => STACK.every((b) => s.local[b] === s.server[b]);
export const done = (s: State) => s.amended && synced(s) && inLine(s, s.server);
export const live = (s: State) => reachable(s.commits, [...Object.values(s.local), ...Object.values(s.server)]);
export const byHand = (parts: number, remarks: number) => (2 * parts + 1) * remarks;
export const atOnce = (remarks: number) => 3 * remarks;
