// A small commit graph, shared by the playgrounds of the git track.
// Commits are nodes with parents. Names (branches, HEAD) are kept apart, as in Git itself.

export interface Commit { id: string; parents: string[]; label?: string; x: number; lane: number }
export type Commits = Record<string, Commit>;

/** Add a commit. It goes one column to the right of its parents, in the first free lane. */
export function addCommit(all: Commits, id: string, parents: string[], label?: string, lane?: number): Commits {
  const x = parents.length ? Math.max(...parents.map((p) => all[p].x)) + 1 : 0;
  const taken = new Set(Object.values(all).filter((c) => c.x === x).map((c) => c.lane));
  // a lane is also blocked when it holds something further right that is not our own line
  let l = lane ?? (parents.length ? all[parents[0]].lane : 0);
  while (taken.has(l)) l++;
  return { ...all, [id]: { id, parents, label, x, lane: l } };
}

/** Every commit you meet when you follow parents from these starting points. */
export function reachable(all: Commits, from: string[]): Set<string> {
  const seen = new Set(from.filter((id) => all[id]));
  for (const id of seen) for (const p of all[id].parents) seen.add(p);
  return seen;
}
export const isAncestor = (all: Commits, a: string, b: string) => reachable(all, [b]).has(a);
/** Commits that b has and a does not, as in "git log a..b", oldest first. */
export function between(all: Commits, a: string, b: string): string[] {
  const have = reachable(all, [a]);
  return [...reachable(all, [b])].filter((id) => !have.has(id)).sort((p, q) => all[p].x - all[q].x);
}
