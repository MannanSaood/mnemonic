// Purpose: after this, the reader can answer "what do I know about the server, and since when?"
// Insight: origin/main is a memory. Fetch refreshes it and touches nothing else. Pull also changes
// your branch.
import { addCommit, between, isAncestor, type Commits } from "../git-branches-are-pointers/graph.ts";

export type Who = "you" | "ana";
export interface Copy { main: string; memory: string }
export type Prediction = "old" | "new" | "error";
export interface State {
  commits: Commits;
  server: string;
  you: Copy; ana: Copy;
  made: number;
  merges: number; refused: number; fetched: number;
  /** The server moved while your memory did not. */
  stale: boolean;
  note: string; ok: boolean;
  prediction: Prediction | null;
}
export type Action =
  | { type: "commit"; who: Who } | { type: "push"; who: Who } | { type: "fetch"; who: Who }
  | { type: "pull"; who: Who; how: "merge" | "rebase" }
  | { type: "predict"; value: Prediction } | { type: "reset" };

export const MAX = 9;
export const init = (): State => {
  const c = addCommit(addCommit({}, "C1", []), "C2", ["C1"]);
  return { commits: c, server: "C2", you: { main: "C2", memory: "C2" }, ana: { main: "C2", memory: "C2" }, made: 0, merges: 0, refused: 0, fetched: 0, stale: false, note: "Both of you have a fresh clone. All five names point to C2.", ok: true, prediction: null };
};

export function step(s: State, a: Action): State {
  if (a.type === "predict") return { ...s, prediction: a.value };
  if (a.type === "reset") return init();
  const you = a.who === "you", me = s[a.who], their = you ? "your" : "her";
  const put = (c: Partial<Copy>) => ({ [a.who]: { ...me, ...c } });
  switch (a.type) {
    case "commit": {
      if (s.made >= MAX) return s;
      const letter = you ? "Y" : "A";
      const id = `${letter}${Object.keys(s.commits).filter((k) => k[0] === letter && !k.endsWith("'")).length + 1}`;
      return { ...s, commits: addCommit(s.commits, id, [me.main]), ...put({ main: id }), made: s.made + 1, note: `${you ? "You" : "Ana"} committed ${id}. Only ${their} main moved.`, ok: true };
    }
    case "push": {
      if (me.main === s.server) return { ...s, ...put({ memory: s.server }), note: "Everything up to date.", ok: true };
      if (!isAncestor(s.commits, s.server, me.main)) return { ...s, refused: s.refused + 1, note: `Rejected. The server has ${s.server}, which ${their} branch does not contain.`, ok: false };
      const n: State = { ...s, server: me.main, ...put({ memory: me.main }), note: `The server's main moved to ${me.main}, and so did ${their} origin/main.`, ok: true };
      return !you && n.you.memory !== n.server ? { ...n, stale: true, note: `${n.note} Your origin/main still says ${n.you.memory}.` } : n;
    }
    case "fetch": {
      if (me.memory === s.server) return { ...s, fetched: s.fetched + 1, note: "Nothing new on the server.", ok: true };
      const missing = between(s.commits, me.main, s.server).length, own = between(s.commits, s.server, me.main).length;
      return { ...s, ...put({ memory: s.server }), fetched: s.fetched + 1, note: `origin/main moved to ${s.server}. ${you ? "You are" : "Ana is"} ${own} ahead and ${missing} behind. No branch and no file changed.`, ok: true };
    }
    case "pull": {
      const up: State = { ...s, ...put({ memory: s.server }) };
      if (isAncestor(s.commits, s.server, me.main)) return { ...up, note: "Already up to date.", ok: true };
      if (isAncestor(s.commits, me.main, s.server)) return { ...up, ...put({ main: s.server, memory: s.server }), note: `Nothing of ${you ? "yours" : "hers"} was in the way, so main moved forward to ${s.server}.`, ok: true };
      if (s.made >= MAX) return s;
      if (a.how === "merge") {
        const id = `M${s.merges + 1}`;
        return { ...up, commits: addCommit(s.commits, id, [me.main, s.server]), ...put({ main: id, memory: s.server }), merges: s.merges + 1, made: s.made + 1, note: `${id} joins the two. Its message says only that a branch was merged.`, ok: true };
      }
      let c = s.commits, at = s.server;
      const own = between(s.commits, s.server, me.main).filter((id) => !id.startsWith("M"));
      for (const id of own) { const copy = `${id}'`; c = addCommit(c, copy, [at]); at = copy; }
      return { ...up, commits: c, ...put({ main: at, memory: s.server }), made: s.made + own.length, note: `${own.join(" and ")} ${own.length > 1 ? "were" : "was"} copied on top of ${s.server}. The history is a straight line.`, ok: true };
    }
  }
}
export const counts = (s: State, w: Who) => ({ ahead: between(s.commits, s[w].memory, s[w].main).length, behind: between(s.commits, s[w].main, s[w].memory).length, really: between(s.commits, s[w].main, s.server).length });
