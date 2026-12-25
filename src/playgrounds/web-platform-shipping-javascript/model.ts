// Purpose: after this, the reader can answer "why is this module in the first file, and what gets it out?"
// Insight: one static path is enough to keep a module in the first file. Splitting a page off brings little while an
// index file still names the same heavy things.
//
// A small simulation. A small bundler follows the imports of a made-up shop. Sizes are made up as well, before
// compression. On the wire a file has about 30% of its size. The phone gets 200 kB per second and runs 1 kB per ms.

export interface Choice { map: boolean; admin: boolean; direct: boolean; apart: boolean }
export interface Module { kB: number; imports: string[]; later: string[] }
export type Graph = Record<string, Module>;

export function graph(c: Choice): Graph {
  const via = (...names: string[]) => (c.direct ? names : ["ui/index"]);
  const m = (kB: number, imports: string[] = [], later: string[] = []): Module => ({ kB, imports, later });
  const [now, later]: [string[], string[]] = [[], []];
  (c.map ? later : now).push("map");
  (c.admin ? later : now).push("admin");
  return {
    main: m(4, ["framework", "shop", ...now], later),
    shop: m(36, via("button", "dialog")),
    framework: m(140),
    "ui/index": m(1, ["button", "dialog", "chart", "editor"]),
    button: m(4), dialog: m(10),
    chart: m(8, ["chart-lib"]), "chart-lib": m(170),
    editor: m(20, ["editor-lib"]), "editor-lib": m(150),
    map: m(12, ["map-lib"]), "map-lib": m(230),
    admin: m(105, via("button", "chart", "editor")),
  };
}

export function reach(g: Graph, from: string, without: Set<string> = new Set()): Set<string> {
  const seen = new Set<string>(), todo = [from];
  while (todo.length) {
    const name = todo.pop()!;
    if (seen.has(name) || without.has(name)) continue;
    seen.add(name);
    todo.push(...g[name].imports);
  }
  return seen;
}

export interface File { name: string; modules: string[]; kB: number }
/** One file for the start, one for each import() that is not in it already, and maybe one for the framework. */
export function bundle(c: Choice): File[] {
  const g = graph(c), start = reach(g, "main");
  const file = (name: string, mods: Iterable<string>): File => { const modules = [...mods]; return { name, modules, kB: modules.reduce((n, m) => n + g[m].kB, 0) }; };
  const files = c.apart ? [file("start", [...start].filter((m) => m !== "framework")), file("framework", ["framework"])] : [file("start", start)];
  for (const name of g.main.later) if (!start.has(name)) files.push(file(name, reach(g, name, start)));
  return files;
}

/** The chain of imports that brings a module into the first file. */
export function path(g: Graph, to: string): string[] | null {
  const from: Record<string, string | null> = { main: null }, todo = ["main"];
  while (todo.length) {
    const name = todo.shift()!;
    if (name === to) { const way = []; for (let n: string | null = to; n; n = from[n]) way.unshift(n); return way; }
    for (const next of g[name].imports) if (!(next in from)) { from[next] = name; todo.push(next); }
  }
  return null;
}

export interface Result { first: number; again: number; ms: number }
export function result(c: Choice): Result {
  const files = bundle(c), start = files.filter((f) => f.name === "start" || f.name === "framework");
  const first = start.reduce((n, f) => n + f.kB, 0);
  // the next release changes one line in shop, so only the file with it gets a new name
  return { first, again: files.filter((f) => f.modules.includes("shop")).reduce((n, f) => n + f.kB, 0), ms: Math.round((first * 0.3) / 0.2 + first) };
}

export interface Run { choice: Choice; result: Result }
export interface State { choice: Choice; runs: Run[]; look: string; prediction: "gone" | "stays" | null }
export type Action =
  | { type: "toggle"; key: keyof Choice }
  | { type: "build" }
  | { type: "look"; name: string }
  | { type: "predict"; value: "gone" | "stays" }
  | { type: "reset" };
export const KEYS: (keyof Choice)[] = ["admin", "map", "direct", "apart"];
export const same = (a: Choice, b: Choice) => KEYS.every((k) => a[k] === b[k]);
export const init = (): State => ({ choice: { map: false, admin: false, direct: false, apart: false }, runs: [], look: "chart-lib", prediction: null });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "toggle": return { ...s, choice: { ...s.choice, [a.key]: !s.choice[a.key] } };
    case "build": return { ...s, runs: [...s.runs.filter((r) => !same(r.choice, s.choice)), { choice: s.choice, result: result(s.choice) }] };
    case "look": return { ...s, look: a.name };
    case "predict": return s.runs.some((r) => r.choice.admin) ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
