// Purpose: after this, the reader can answer "what can I get back after a hard reset, and how?"
// Insight: what was committed is still stored and the reflog has its id. What was never added is not.
//
// A small simulation of one machine: commits, one staged file, one edited file, the reflog and
// the clean-up with Git's default ages (30 days for entries no branch reaches, 90 for the rest).
import { addCommit, reachable, type Commits } from "../git-branches-are-pointers/graph.ts";

export type Prediction = "all" | "staged" | "commits";
export interface Entry { id: string; why: string }
export interface State {
  commits: Commits;
  main: string;
  branches: Record<string, string>;
  log: Entry[]; // newest first
  stashed: boolean; reset: boolean; days: number; cleaned: boolean;
  /** Where the staged and the edited file are: on the disk, back, or nowhere. */
  staged: "disk" | "hidden" | "back" | "gone";
  edited: "disk" | "back" | "gone";
  picked: number;
  searched: boolean;
  note: string;
  prediction: Prediction | null;
}
export type Action =
  | { type: "stash" } | { type: "hardReset" } | { type: "pick"; at: number } | { type: "rescue" } | { type: "fsck" }
  | { type: "pop" } | { type: "wait"; days: number } | { type: "gc" } | { type: "predict"; value: Prediction } | { type: "reset" };

const WORK = ["C3", "C4", "C5"];
export const init = (): State => {
  let c = addCommit({}, "C1", []);
  for (const id of ["C2", ...WORK]) c = addCommit(c, id, [`C${Number(id[1]) - 1}`]);
  return {
    commits: c, main: "C5", branches: {}, stashed: false, reset: false, days: 0, cleaned: false,
    log: [{ id: "C5", why: "commit: Pay by invoice" }, { id: "C4", why: "commit: Add the invoice table" }, { id: "C3", why: "commit: Read the tax id" }, { id: "C2", why: "commit: Send receipts" }],
    staged: "disk", edited: "disk", picked: 0, searched: false, note: "Three commits are not on the server yet. invoice.sql is staged. notes.md was edited and never added.", prediction: null,
  };
};
export const live = (s: State) => reachable(s.commits, [s.main, ...Object.values(s.branches)]);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "stash":
      if (s.reset || s.stashed) return s;
      return { ...s, stashed: true, note: "Both files are in a stash now. A stash is a commit, so Git has a copy of each." };
    case "hardReset":
      if (s.reset) return s;
      return {
        ...s, reset: true, main: "C2", picked: 0, log: [{ id: "C2", why: "reset: moving to HEAD~3" }, ...s.log],
        staged: "hidden", edited: s.stashed ? "disk" : "gone",
        note: s.stashed ? "main is back at C2 and your files are clean. The stash is untouched." : "main is back at C2. Both files are gone from the disk.",
      };
    case "pick": return s.log[a.at] ? { ...s, picked: a.at } : s;
    case "rescue": {
      const e = s.log[s.picked];
      if (!s.reset || !e || !s.commits[e.id]) return s;
      const branches = { rescue: e.id }, back = WORK.filter((id) => reachable(s.commits, [e.id]).has(id)).length;
      return { ...s, branches, note: back === 0 ? `rescue points to ${e.id}, where main already is. Look for the line before the reset.` : `rescue points to ${e.id}, and ${back} of the 3 commits can be seen again.` };
    }
    case "fsck":
      if (!s.reset || s.stashed) return s;
      if (s.cleaned && s.days > 14) return { ...s, searched: true, note: "git fsck finds nothing. The clean-up has removed the loose objects." };
      return { ...s, searched: true, staged: "back", note: "git fsck lists a dangling blob. It is the text of invoice.sql, without the name. For notes.md there is nothing to find." };
    case "pop":
      if (!s.reset || !s.stashed) return s;
      return { ...s, staged: "back", edited: "back", note: "Both files are back, with their names." };
    case "wait": return s.reset ? { ...s, days: Math.min(120, s.days + a.days), note: `${s.days + a.days} days later. Nothing was cleaned up yet.` } : s;
    case "gc": {
      if (!s.reset) return s;
      const now = live(s), keep = s.log.filter((e) => s.days < (now.has(e.id) ? 90 : 30));
      const logged = reachable(s.commits, keep.map((e) => e.id));
      const kept = Object.fromEntries(Object.entries(s.commits).filter(([id]) => now.has(id) || logged.has(id)));
      const dropped = Object.keys(s.commits).filter((id) => !kept[id]);
      const staged = s.staged === "hidden" && !s.stashed && s.days > 14 ? "gone" as const : s.staged;
      return { ...s, commits: kept, log: keep, picked: Math.min(s.picked, Math.max(0, keep.length - 1)), staged, cleaned: true, note: dropped.length ? `The diary entries were older than 30 days, so ${dropped.join(", ")} are removed for good.` : "Nothing you still need was removed." };
    }
    case "predict": return { ...s, prediction: a.value };
    case "reset": return init();
  }
}

export function saved(s: State) {
  const now = live(s), commits = WORK.filter((id) => now.has(id)).length;
  return { commits, lostForGood: WORK.filter((id) => !s.commits[id]).length, files: (s.staged === "back" ? 1 : 0) + (s.edited === "back" ? 1 : 0) };
}
export const revealed = (s: State) => s.reset && !s.stashed && s.searched && s.staged === "back" && saved(s).commits === 3;
