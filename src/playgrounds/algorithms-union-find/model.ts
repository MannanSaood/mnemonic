// Same customer: merge duplicate records as evidence arrives, and ask who belongs together.
//
// After this, the reader can answer: why does it matter which of two representatives points at the
// other, what does shortening the path on a lookup buy, and why can the structure not take a link
// back?
//
// Links arrive one at a time. For each one the reader decides which representative goes under the
// other. A lookup climbs from a record to its representative, one step per pointer.
// Plain state + a pure step function, so it can be tested without a browser.

export const N = 12;
export type Pair = readonly [number, number];
/** The evidence, in arrival order. Records are numbered 1 to 12. */
export const LINKS: readonly Pair[] = [[1, 2], [2, 3], [3, 4], [1, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10], [10, 11], [11, 12]];
/** The link that support asks to take back: it was a shared office phone. */
export const WRONG: Pair = [6, 7];

export type Rule = "small" | "large"; // the smaller group goes under the larger one, or the reverse
export type Prediction = "one" | "nine" | "same";
export type Undo = "none" | "cut" | "rebuild";
export interface Merge { link: Pair; child: number; root: number; moved: number }
export interface State {
  parent: number[]; // parent[r] === r for a representative; index 0 is unused
  next: number; // the link to handle next
  merges: Merge[];
  shorten: boolean;
  lookups: number;
  steps: number;
  trail: number[]; // the last lookup, from the record to its representative
  passes: number[]; // steps for each time all records were looked up
  undo: Undo;
  replayed: number;
  note: string;
  prediction: Prediction | null;
  revealed: boolean;
}
const empty = () => Array.from({ length: N + 1 }, (_, i) => i);
const fresh = () => ({
  parent: empty(), next: 0, merges: [] as Merge[], lookups: 0, steps: 0, trail: [] as number[], passes: [] as number[],
  undo: "none" as Undo, replayed: 0, note: "Twelve records, each its own representative. The first link says 1 and 2 are the same customer.",
});
export const init = (): State => ({ ...fresh(), shorten: false, prediction: null, revealed: false });

export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "under"; child: number } // put this representative under the other one
  | { type: "rest"; rule: Rule } // handle all remaining links by one rule
  | { type: "look"; id: number }
  | { type: "all" } // look up every record once
  | { type: "shorten"; on: boolean }
  | { type: "undo"; how: "cut" | "rebuild" }
  | { type: "restart" }
  | { type: "reset" };

export const rootOf = (parent: readonly number[], x: number) => { while (parent[x] !== x) x = parent[x]; return x; };
export const climb = (parent: readonly number[], x: number) => { const t = [x]; while (parent[x] !== x) t.push((x = parent[x])); return t; };
export const membersOf = (parent: readonly number[], r: number) => Array.from({ length: N }, (_, i) => i + 1).filter((x) => rootOf(parent, x) === r);
export const linksDone = (s: State) => s.next >= LINKS.length;
export const depth = (s: State) => Math.max(...s.parent.slice(1).map((_, i) => climb(s.parent, i + 1).length - 1));
const steps = (n: number) => `${n} ${n === 1 ? "step" : "steps"}`;

/** The two representatives the next link brings together, or null when no link is left. */
export function question(s: State) {
  if (linksDone(s)) return null;
  const link = LINKS[s.next], a = rootOf(s.parent, link[0]), b = rootOf(s.parent, link[1]);
  return { link, a, b, sizeA: membersOf(s.parent, a).length, sizeB: membersOf(s.parent, b).length };
}

/** Links that need no decision, because both records already have the same representative. */
function skipKnown(s: State): State {
  const q = question(s);
  return q && q.a === q.b
    ? { ...s, next: s.next + 1, note: `${s.note} The link ${q.link[0]}–${q.link[1]} came next, and both already lead to ${q.a}. Nothing to merge.` }
    : s;
}
function under(s: State, child: number): State {
  const q = question(s);
  if (!q || (child !== q.a && child !== q.b)) return s;
  const root = child === q.a ? q.b : q.a, moved = child === q.a ? q.sizeA : q.sizeB;
  const parent = [...s.parent];
  parent[child] = root;
  return skipKnown({
    ...s, parent, next: s.next + 1, trail: [], merges: [...s.merges, { link: q.link, child, root, moved }],
    note: `${child} now points at ${root}. ${moved === 1 ? "1 record is" : `${moved} records are`} one step further from the representative.`,
  });
}
function look(s: State, id: number): State {
  const trail = climb(s.parent, id), root = trail.at(-1)!, n = trail.length - 1;
  const moved = s.shorten ? trail.slice(0, -2) : [];
  const parent = [...s.parent];
  for (const x of moved) parent[x] = root;
  return {
    ...s, parent, trail, lookups: s.lookups + 1, steps: s.steps + n,
    note: `Record ${id} belongs to ${root}. ${n ? `${steps(n)} to find out.` : "It is the representative, so 0 steps."}${moved.length ? ` On the way back, ${moved.join(", ")} ${moved.length === 1 ? "was" : "were"} pointed straight at ${root}.` : ""}`,
  };
}

/** The groups that the links really give, without the wrong one. */
export function truth(): number[] {
  const p = empty();
  for (const [a, b] of LINKS) if (a !== WRONG[0] || b !== WRONG[1]) p[rootOf(p, a)] = rootOf(p, b);
  return p;
}
/** Records whose group differs from the group the remaining links give. */
export function misplaced(parent: readonly number[]): number[] {
  const t = truth(), group = (p: readonly number[], x: number) => membersOf(p, rootOf(p, x)).join();
  return Array.from({ length: N }, (_, i) => i + 1).filter((x) => group(parent, x) !== group(t, x));
}
/** The groups as text, with runs shortened: "1 to 6, 8" */
export function groupsText(parent: readonly number[]): string {
  return parent.slice(1).flatMap((p, i) => (p === i + 1 ? [membersOf(parent, p)] : [])).map((g) => {
    const runs: number[][] = [];
    for (const x of g) if (runs.at(-1)?.at(-1) === x - 1) runs.at(-1)!.push(x); else runs.push([x]);
    return `[${runs.map((r) => (r.length > 1 ? `${r[0]} to ${r.at(-1)}` : `${r[0]}`)).join(", ")}]`;
  }).join(" and ");
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "under": return under(s, a.child);
    case "rest": {
      let t = s;
      for (let q = question(t); q; q = question(t)) {
        const aSmaller = q.sizeA < q.sizeB || (q.sizeA === q.sizeB && a.rule === "large");
        t = under(t, aSmaller === (a.rule === "small") ? q.a : q.b);
      }
      return t === s ? s : { ...t, note: `All ${LINKS.length} links are in. The furthest record is ${steps(depth(t))} from its representative.` };
    }
    case "look": return a.id >= 1 && a.id <= N ? look(s, a.id) : s;
    case "all": {
      if (!linksDone(s)) return s;
      let t = s;
      for (let i = N; i >= 1; i--) t = look(t, i);
      const cost = t.steps - s.steps;
      return { ...t, trail: [], revealed: true, passes: [...s.passes, cost], note: `Looked up all ${N} records in ${steps(cost)}.${s.shorten ? " Every record it passed now points at its representative." : ""}` };
    }
    case "shorten": return { ...s, shorten: a.on };
    case "undo": {
      if (!linksDone(s)) return s;
      if (a.how === "cut") {
        const m = s.merges.find((x) => x.link[0] === WRONG[0] && x.link[1] === WRONG[1]);
        if (!m || s.undo !== "none") return s;
        const parent = [...s.parent];
        parent[m.child] = m.child;
        const bad = misplaced(parent).length > 0;
        return { ...s, parent, undo: "cut", trail: [], note: bad ? `Cut the pointer from ${m.child}. The groups are now ${groupsText(parent)}, and that is wrong. Records from the other side of the link point past the cut, and nothing in the forest says which link put them there.` : `Cut the pointer from ${m.child}, and the groups came out right. That was luck. Turn on shortening or merge the other way, and the same cut leaves records behind.` };
      }
      let t: State = { ...s, parent: empty() };
      const keep = LINKS.filter(([x, y]) => x !== WRONG[0] || y !== WRONG[1]);
      const p = [...t.parent];
      for (const [x, y] of keep) {
        const rx = rootOf(p, x), ry = rootOf(p, y);
        if (rx === ry) continue;
        const sx = membersOf(p, rx).length, sy = membersOf(p, ry).length;
        if (sx > sy) p[ry] = rx; else p[rx] = ry;
      }
      t = { ...t, parent: p, undo: "rebuild", replayed: keep.length, trail: [], note: `Started again from 12 single records and replayed the ${keep.length} other links. Now there are two customers, 1 to 6 and 7 to 12.` };
      return t;
    }
    case "restart": return { ...s, ...fresh() };
    case "reset": return init();
  }
}

/** Steps to look up every record twice, for n records linked in a row, under each design. */
export function atScale(n: number) {
  const run = (rule: Rule, shorten: boolean) => {
    const p = Array.from({ length: n }, (_, i) => i), size = new Array<number>(n).fill(1);
    let steps = 0;
    const find = (x: number) => {
      let r = x;
      while (p[r] !== r) { r = p[r]; steps++; }
      if (shorten) while (p[x] !== r) { const up = p[x]; p[x] = r; x = up; }
      return r;
    };
    for (let i = 0; i + 1 < n; i++) {
      const a = find(i), b = find(i + 1);
      const aGoes = rule === "small" ? size[a] <= size[b] : size[a] >= size[b];
      const [child, root] = aGoes ? [a, b] : [b, a];
      p[child] = root; size[root] += size[child];
    }
    steps = 0;
    for (let round = 0; round < 2; round++) for (let i = 0; i < n; i++) find(i);
    return steps / (2 * n);
  };
  return { careless: run("large", false), shortened: run("large", true), sized: run("small", false), both: run("small", true) };
}

/** The closing sentence, from the reader's own merges and lookups. */
export function summary(s: State): string {
  if (!s.passes.length) return "";
  const moved = s.merges.reduce((n, m) => n + m.moved, 0);
  const avoid = s.merges.length; // the fewest possible: every record but one, one step away
  const first = s.passes[0], last = s.passes.at(-1)!;
  const parts = [`Your ${s.merges.length} merges pushed records one step down ${moved} times, and the first round of ${N} lookups took ${steps(first)}.`];
  if (first > avoid) parts.push(`With the smaller group always underneath, it is ${avoid} steps.`);
  else parts.push("Only the small side moved down, so the forest stayed flat.");
  if (s.passes.length > 1 && last < first) parts.push(`The last round took ${steps(last)}, because lookups shortened the paths they had climbed.`);
  if (s.undo === "rebuild") parts.push(`Taking one link back meant replaying the ${s.replayed} others. Keep the links, because the forest does not remember them.`);
  return parts.join(" ");
}
