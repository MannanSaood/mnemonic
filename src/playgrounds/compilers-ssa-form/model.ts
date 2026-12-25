// SSA playground: two short billing rules, renamed so that every name is assigned in one place.
//
// Purpose. After this, the reader can answer: "Where did this value come from?" In the renamed
// code each name has one assignment, so the answer is a lookup. The exception is a place where
// paths meet with different values. There a phi makes one new name and picks by the path taken.
//
// The parts are real: names are handed out in a walk over the dominator tree, a read takes the
// newest name that is certain to have been set, and both versions of the code are then run. The
// reader decides which phis exist, so a missing one shows up as a wrong amount.

export type Arg = string | number;
export type Op = "set" | "+" | "-" | ">" | ">=" | "if" | "return";
export interface Ins { op: Op; dst?: string; args: Arg[] }
export interface Block { ins: Ins[]; next: number[]; parent: number | null }
export type ProgramId = "ship" | "parts";
export interface Program { id: ProgramId; title: string; story: string; blocks: Block[]; join: number; choices: string[]; needs: string[]; inputs: number[]; asks: string }

const i = (dst: string | undefined, op: Op, ...args: Arg[]): Ins => ({ op, dst, args });
export const PROGRAMS: Record<ProgramId, Program> = {
  ship: {
    id: "ship", title: "Free shipping, a branch", story: "Shipping costs 500. Orders of 5,000 or more ship free.", asks: "amount due",
    blocks: [
      { ins: [i("ship", "set", 500), i("tax", "set", 20), i("big", ">=", "total", 5000), i(undefined, "if", "big")], next: [1, 2], parent: null },
      { ins: [i("ship", "set", 0)], next: [2], parent: 0 },
      { ins: [i("due", "+", "total", "ship"), i("due", "+", "due", "tax"), i(undefined, "return", "due")], next: [], parent: 0 },
    ],
    join: 2, choices: ["ship", "tax"], needs: ["ship"], inputs: [2000, 6000],
  },
  parts: {
    id: "parts", title: "Instalments, a loop", story: "Count how many payments of 300 it takes to pay the total.", asks: "payments",
    blocks: [
      { ins: [i("owed", "set", "total"), i("part", "set", 300), i("n", "set", 0)], next: [1], parent: null },
      { ins: [i("more", ">", "owed", 0), i(undefined, "if", "more")], next: [2, 3], parent: 0 },
      { ins: [i("owed", "-", "owed", "part"), i("n", "+", "n", 1)], next: [1], parent: 1 },
      { ins: [i(undefined, "return", "n")], next: [], parent: 1 },
    ],
    join: 1, choices: ["owed", "part", "n"], needs: ["owed", "n"], inputs: [900, 600],
  },
};
export const INPUT = "total";

/* ---------------- renaming ---------------- */
export interface Phi { dst: string; of: string; ways: { from: number; name: string }[] }
export interface Renamed { phis: Phi[][]; blocks: Block[] }

/** Gives every assignment a name of its own. Phis are only made where the reader asked for them. */
export function rename(p: Program, phis: string[]): Renamed {
  const count: Record<string, number> = {};
  const fresh = (v: string) => `${v}${count[v] = (count[v] ?? 0) + 1}`;
  const out: Renamed = { phis: p.blocks.map(() => []), blocks: p.blocks.map((b) => ({ ...b, ins: [] })) };
  const atEnd: Record<string, string>[] = [];
  const walk = (at: number, names: Record<string, string>) => {
    const now = { ...names }, read = (a: Arg) => typeof a === "string" ? now[a] ?? a : a;
    if (at === p.join) for (const v of p.choices) if (phis.includes(v)) { now[v] = fresh(v); out.phis[at].push({ dst: now[v], of: v, ways: [] }); }
    for (const it of p.blocks[at].ins) {
      const args = it.args.map(read);
      if (it.dst) now[it.dst] = fresh(it.dst);
      out.blocks[at].ins.push({ ...it, args, dst: it.dst && now[it.dst] });
    }
    atEnd[at] = now;
    p.blocks.forEach((b, j) => { if (b.parent === at) walk(j, now); });
  };
  walk(0, {});
  p.blocks.forEach((b, from) => { for (const n of b.next) for (const phi of out.phis[n]) phi.ways.push({ from, name: atEnd[from][phi.of] }); });
  return out;
}

const math = (op: Op, a: number, b: number) => op === "+" ? a + b : op === "-" ? a - b : op === ">" ? Number(a > b) : op === ">=" ? Number(a >= b) : a;

/** Runs either version. Null means that it was still going after 40 blocks. */
export function run(blocks: Block[], input: number, phis: Phi[][] = []): number | null {
  const env: Record<string, number> = { [INPUT]: input };
  const read = (a: Arg) => typeof a === "number" ? a : env[a];
  for (let at = 0, from = -1, turns = 0; turns < 40; turns++) {
    // all phis of a block read their inputs before any of them writes
    const picked = (phis[at] ?? []).map((f) => [f.dst, env[f.ways.find((w) => w.from === from)!.name]] as const);
    for (const [dst, v] of picked) env[dst] = v;
    let way = 0;
    for (const { op, dst, args } of blocks[at].ins) {
      if (op === "return") return read(args[0]);
      if (op === "if") way = read(args[0]) ? 0 : 1;
      else env[dst!] = math(op, read(args[0]), args.length > 1 ? read(args[1]) : 0);
    }
    from = at; at = blocks[at].next[way];
  }
  return null;
}

export interface Row { input: number; want: number | null; got: number | null }
export const compare = (p: Program, phis: string[]): Row[] => {
  const r = rename(p, phis);
  return p.inputs.map((input) => ({ input, want: run(p.blocks, input), got: run(r.blocks, input, r.phis) }));
};
/** A phi whose ways all bring the same name, or its own, picks between nothing. */
export const idle = (f: Phi) => new Set(f.ways.map((w) => w.name).filter((n) => n !== f.dst)).size < 2;

export interface Lookup { name: string; block: number; kind: "phi" | "constant" | "computed"; uses: number; phi?: Phi; ins?: Ins }
/** One name, one assignment. The answer to "where did this come from?" */
export function lookup(r: Renamed, name: string): Lookup | null {
  const uses = r.blocks.flatMap((b) => b.ins.flatMap((x) => x.args)).filter((a) => a === name).length + r.phis.flat().flatMap((f) => f.ways).filter((w) => w.name === name).length;
  for (let block = 0; block < r.blocks.length; block++) {
    const phi = r.phis[block].find((f) => f.dst === name), ins = r.blocks[block].ins.find((x) => x.dst === name);
    if (phi) return { name, block, kind: "phi", uses, phi };
    if (ins) return { name, block, kind: ins.op === "set" && typeof ins.args[0] === "number" ? "constant" : "computed", uses, ins };
  }
  return null;
}
export const assignments = (r: Renamed) => [...r.phis.flat().map((f) => f.dst), ...r.blocks.flatMap((b) => b.ins.flatMap((x) => x.dst ?? []))];

/* ---------------- playground state ---------------- */
export type Goal = "miss" | "ship" | "parts" | "look";
export const GOALS: { id: Goal; text: string }[] = [
  { id: "miss", text: "Run the shipping rule without a φ, and see which order is wrong" },
  { id: "ship", text: "Place the φ it needs, and no other" },
  { id: "look", text: "Press a name to find its one assignment" },
  { id: "parts", text: "Do the same for the loop" },
];
export interface State {
  program: ProgramId; phis: string[]; ran: boolean; name: string | null;
  wrong: Record<ProgramId, number>; solved: Record<ProgramId, boolean>; goals: Record<Goal, boolean>;
}
export type Action = { type: "program"; id: ProgramId } | { type: "phi"; of: string } | { type: "run" } | { type: "name"; name: string } | { type: "reset" };
export const init = (): State => ({
  program: "ship", phis: [], ran: false, name: null, wrong: { ship: 0, parts: 0 }, solved: { ship: false, parts: false },
  goals: { miss: false, ship: false, parts: false, look: false },
});

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "program": return { ...s, program: a.id, phis: [], ran: false, name: null };
    case "phi": return { ...s, phis: s.phis.includes(a.of) ? s.phis.filter((v) => v !== a.of) : [...s.phis, a.of], ran: false, name: null };
    case "name": return { ...s, name: a.name, goals: { ...s.goals, look: true } };
    case "run": {
      const p = PROGRAMS[s.program], bad = compare(p, s.phis).filter((r) => r.got !== r.want).length;
      const right = bad === 0 && !rename(p, s.phis).phis.flat().some(idle);
      const goals = { ...s.goals };
      if (p.id === "ship" && bad > 0) goals.miss = true;
      if (right) goals[p.id] = true;
      return { ...s, ran: true, wrong: { ...s.wrong, [p.id]: Math.max(s.wrong[p.id], bad) }, solved: { ...s.solved, [p.id]: s.solved[p.id] || right }, goals };
    }
    case "reset": return init();
  }
}
