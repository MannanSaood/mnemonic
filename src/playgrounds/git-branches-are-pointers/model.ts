// Purpose: after this, the reader can answer "which name moves when I commit, and where did my
// commit go when no name points to it?"
// Insight: a branch is a name for one commit. Making or deleting it never touches the commits.
import { addCommit, reachable, type Commits } from "./graph.ts";

export type Prediction = "main" | "fix" | "both";
/** HEAD holds the name of a branch, or a commit when it is detached. */
export type Head = { branch: string } | { commit: string };
export interface State {
  commits: Commits;
  branches: Record<string, string>;
  head: Head;
  made: number;
  picked: string;
  cmd: string; note: string;
  /** Set when the reader committed while a second branch stood on the same commit. */
  split: { moved: string; stayed: string } | null;
  lost: string | null; rescued: string | null;
  prediction: Prediction | null;
}
export type Action =
  | { type: "commit" }
  | { type: "branch" }
  | { type: "switch"; branch: string }
  | { type: "detach" }
  | { type: "delete"; branch: string }
  | { type: "pick"; id: string }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

export const NAMES = ["fix", "report", "retry", "idea"];
export const MAX = 9;

export const init = (): State => {
  let c = addCommit({}, "C1", [], "Add billing");
  c = addCommit(c, "C2", ["C1"], "Send receipts");
  return { commits: c, branches: { main: "C2" }, head: { branch: "main" }, made: 2, picked: "C2", cmd: "", note: "You are on main, at C2.", split: null, lost: null, rescued: null, prediction: null };
};
export const headCommit = (s: Pick<State, "head" | "branches">) => ("branch" in s.head ? s.branches[s.head.branch] : s.head.commit);
/** What some name leads to, HEAD included. */
export const live = (s: State) => reachable(s.commits, [...Object.values(s.branches), headCommit(s)]);
export const nextName = (s: State) => NAMES.find((n) => !(n in s.branches)) ?? null;

function after(prev: State, s: State): State {
  const now = live(s), gone = Object.keys(s.commits).filter((id) => live(prev).has(id) && !now.has(id));
  if (gone.length) return { ...s, lost: gone.at(-1)!, note: `${s.note} No name leads to ${gone.join(" and ")} any more. The ${gone.length > 1 ? "commits are" : "commit is"} still stored.` };
  if (s.lost && now.has(s.lost)) return { ...s, rescued: s.lost, lost: null, note: `${s.note} ${s.lost} can be reached again. It was never changed.` };
  return s;
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "commit": {
      if (s.made >= MAX) return s;
      const at = headCommit(s), id = `C${s.made + 1}`;
      const base = { ...s, commits: addCommit(s.commits, id, [at], `Commit ${s.made + 1}`), made: s.made + 1, picked: id, cmd: "git commit" };
      if ("commit" in s.head) return { ...base, head: { commit: id }, note: `HEAD moved to ${id}. HEAD is detached, so no branch followed.` };
      const here = s.head.branch, other = Object.keys(s.branches).find((b) => b !== here && s.branches[b] === at);
      return { ...base, branches: { ...s.branches, [here]: id }, split: s.split ?? (other ? { moved: here, stayed: other } : null), note: `${here} moved to ${id}. ${other ? `${other} stayed at ${at}.` : "No other name moved."}` };
    }
    case "branch": {
      const name = nextName(s);
      if (!name) return s;
      return after(s, { ...s, branches: { ...s.branches, [name]: s.picked }, cmd: `git branch ${name} ${s.picked}`, note: `The name ${name} points to ${s.picked}. You are where you were.` });
    }
    case "switch":
      if (!(a.branch in s.branches)) return s;
      return after(s, { ...s, head: { branch: a.branch }, picked: s.branches[a.branch], cmd: `git switch ${a.branch}`, note: `HEAD names ${a.branch}. No branch moved.` });
    case "detach": return after(s, { ...s, head: { commit: s.picked }, cmd: `git switch --detach ${s.picked}`, note: `HEAD names ${s.picked} directly, without a branch.` });
    case "delete": {
      if (!(a.branch in s.branches) || ("branch" in s.head && s.head.branch === a.branch)) return s;
      const { [a.branch]: _, ...branches } = s.branches;
      return after(s, { ...s, branches, cmd: `git branch -D ${a.branch}`, note: `The name ${a.branch} is gone.` });
    }
    case "pick": return s.commits[a.id] ? { ...s, picked: a.id } : s;
    case "predict": return { ...s, prediction: a.value };
    case "reset": return init();
  }
}
