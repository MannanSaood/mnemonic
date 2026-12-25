// Purpose: after this, the reader can answer "which commits exist after a rebase, and who gets hurt?"
// Insight: a rebase makes copies. A colleague with the originals ends up with both.
//
// Your branch "feature" (F1, F2), main (C1 to C3), the server's copy of feature, and Sam's copy.
import { addCommit, isAncestor, reachable, type Commits } from "../git-branches-are-pointers/graph.ts";

export type Prediction = "2" | "4" | "0";
export interface State {
  commits: Commits;
  mine: string; server: string; sam: string | null;
  /** Where the server's branch was when you last fetched or pushed. */
  seen: string;
  samPushed: boolean; rebased: boolean; forced: "none" | "force" | "lease"; samPulled: boolean;
  lostOnServer: string | null;
  note: string; ok: boolean;
  prediction: Prediction | null;
}
export type Action =
  | { type: "alone" } | { type: "samPush" } | { type: "rebase" }
  | { type: "push"; how: "plain" | "force" | "lease" } | { type: "samPull" }
  | { type: "predict"; value: Prediction } | { type: "reset" };

export const init = (): State => {
  let c = addCommit({}, "C1", []);
  c = addCommit(c, "C2", ["C1"]);
  c = addCommit(c, "C3", ["C2"], "Someone else's work on main");
  c = addCommit(c, "F1", ["C1"], "Read the tax id", 1);
  c = addCommit(c, "F2", ["F1"], "Print it on the invoice", 1);
  return { commits: c, mine: "F2", server: "F2", sam: "F2", seen: "F2", samPushed: false, rebased: false, forced: "none", samPulled: false, lostOnServer: null, note: "main has moved on to C3. Your branch starts at C1. Sam has pulled your branch.", ok: true, prediction: null };
};

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "alone": return s.rebased || s.samPushed ? s : { ...s, sam: s.sam ? null : "F2", note: s.sam ? "Nobody else has this branch now." : "Sam has pulled your branch.", ok: true };
    case "samPush":
      if (!s.sam || s.samPushed || s.forced !== "none") return s;
      return { ...s, commits: addCommit(s.commits, "S1", ["F2"], "Sam: round the tax", 1), sam: "S1", server: "S1", samPushed: true, note: "Sam committed S1 on top of your F2 and pushed it. You have not fetched.", ok: true };
    case "rebase": {
      if (s.rebased) return s;
      let c = addCommit(s.commits, "F1'", ["C3"], "Read the tax id (copy)", 0);
      c = addCommit(c, "F2'", ["F1'"], "Print it on the invoice (copy)", 0);
      return { ...s, commits: c, mine: "F2'", rebased: true, note: "Two new commits on top of C3, with the same changes. F1 and F2 were not touched.", ok: true };
    }
    case "push": {
      if (!s.rebased || s.forced !== "none") return s;
      if (a.how === "plain") return isAncestor(s.commits, s.server, s.mine) ? s : { ...s, note: `Rejected (non-fast-forward). The server has ${s.server}, and your ${s.mine} does not contain it.`, ok: false };
      if (a.how === "lease" && s.server !== s.seen) return { ...s, note: `Rejected (stale info). You last saw ${s.seen} on the server, and now it has ${s.server}. Fetch and look at it first.`, ok: false };
      const lost = [...reachable(s.commits, [s.server])].find((id) => id.startsWith("S")) ?? null;
      return { ...s, server: s.mine, seen: s.mine, forced: a.how, lostOnServer: lost, note: lost ? `The server now has ${s.mine}. ${lost} dropped out of the branch, and nobody was asked.` : `The server now has ${s.mine}. The old commits dropped out of its branch.`, ok: !lost };
    }
    case "samPull": {
      if (!s.sam || s.samPulled || s.forced === "none") return s;
      const c = addCommit(s.commits, "M", [s.sam, s.server], "Sam's merge", 1);
      return { ...s, commits: c, sam: "M", samPulled: true, note: "Sam's pull merged the old and the new branch. Nothing conflicted, because the changes are equal.", ok: false };
    }
    case "predict": return { ...s, prediction: a.value };
    case "reset": return init();
  }
}

/** Changes that a history holds twice: a commit and its copy. */
export function doubled(s: State, from: string | null): string[] {
  if (!from) return [];
  const have = reachable(s.commits, [from]);
  return ["F1", "F2"].filter((id) => have.has(id) && have.has(`${id}'`));
}
export const live = (s: State) => reachable(s.commits, ["C3", s.mine, s.server, ...(s.sam ? [s.sam] : [])]);
