// Purpose: after this, the reader can answer "which parts of a long function should become
// routines of their own, and when does splitting make it harder to read?"
// Insight: extract when the name says more than the body. The measure is how much a reader must
// hold to answer one question, and it gets worse again when every line becomes a function.
//
// The model renders real code for any set of cuts, then simulates one reader: start at the top
// of closeInvoice, read down until the question is answered, open a routine only when needed.

export type CutId = "units" | "tiers" | "step" | "base" | "late" | "fee" | "settle";
export type QuestionId = "price" | "grace" | "total";
export type JumpCost = 1 | 3 | 6;

export interface CodeLine { text: string; cut: CutId | null; defs?: string[]; temps?: string[] }
interface Cut {
  id: CutId; name: string; params: string[]; body: CodeLine[]; call: CodeLine; tail?: string;
  /** Questions a reader cannot answer from the name alone, so the body must be opened. */
  opensFor: QuestionId[];
  /** It works on half-finished values of its caller, so it is opened whenever it is met. */
  entangled?: boolean;
  verdict: "earns" | "hollow" | "entangled";
  why: string;
}

const line = (cut: CutId, text: string, defs: string[] = [], temps: string[] = []): CodeLine => ({ cut, text, defs, temps });

export const CUTS: Record<CutId, Cut> = {
  units: {
    id: "units", name: "unitsInPeriod", params: ["usage", "sub"], opensFor: [], verdict: "earns",
    why: "Three lines of loop and date comparison become one phrase. Readers with another question skip it.",
    body: [
      line("units", "let units = 0", ["units"]),
      line("units", "for (const u of usage)", [], ["u"]),
      line("units", "  if (u.at >= sub.start && u.at < sub.end) units += u.count", [], ["u"]),
    ],
    call: line("units", "const units = unitsInPeriod(usage, sub)", ["units"]), tail: "return units",
  },
  tiers: {
    id: "tiers", name: "tieredCharge", params: ["units", "tiers"], opensFor: ["price"], verdict: "earns",
    why: "The loop and its running counter disappear behind a name. Two inputs, one output: a clean cut.",
    body: [], // built in render(), because applyTier may be cut out of its middle
    call: line("tiers", "const usageCents = tieredCharge(units, sub.tiers)", ["usageCents"]), tail: "return usageCents",
  },
  step: {
    id: "step", name: "applyTier", params: ["tier", "left", "usageCents"], opensFor: ["price"], entangled: true, verdict: "entangled",
    why: "Three inputs, two outputs, all half-finished values from the loop. You cannot read the loop without it, or it without the loop.",
    body: [
      line("step", "  const n = Math.min(left, tier.size)", [], ["tier", "n"]),
      line("step", "  usageCents += n * tier.cents", [], ["tier", "n"]),
      line("step", "  left -= n", [], ["tier", "n"]),
    ],
    call: line("step", "  [usageCents, left] = applyTier(tier, left, usageCents)", [], ["tier"]), tail: "return [usageCents, left]",
  },
  base: {
    id: "base", name: "addBase", params: ["sub", "usageCents"], opensFor: ["total"], verdict: "hollow",
    why: "The body is one addition that already reads as a sentence. The name repeats it and hides the operands.",
    body: [line("base", "const subtotal = sub.baseCents + usageCents", ["subtotal"])],
    call: line("base", "const subtotal = addBase(sub, usageCents)", ["subtotal"]), tail: "return subtotal",
  },
  late: {
    id: "late", name: "isLate", params: ["sub", "now"], opensFor: ["grace"], verdict: "earns",
    why: "Four facts become one yes-or-no word. Readers with another question skip them, and the late rule gets one address.",
    body: [
      line("late", "const daysLate = daysBetween(sub.dueAt, now)", ["daysLate"]),
      line("late", "const owes = sub.owedCents > 0", ["owes"]),
      line("late", "const excused = sub.disputed || sub.paused", ["excused"]),
      line("late", "const late = owes && !excused && daysLate > 3", ["late"]),
    ],
    call: line("late", "const late = isLate(sub, now)", ["late"]), tail: "return late",
  },
  fee: {
    id: "fee", name: "lateFee", params: ["late"], opensFor: ["total"], verdict: "hollow",
    why: "The body is shorter than the call. A reader who needs the amount has to jump to find 500.",
    body: [line("fee", "const feeCents = late ? 500 : 0", ["feeCents"])],
    call: line("fee", "const feeCents = lateFee(late)", ["feeCents"]), tail: "return feeCents",
  },
  settle: {
    id: "settle", name: "settle", params: ["sub", "subtotal", "feeCents"], opensFor: ["total"], verdict: "hollow",
    why: "The last two lines are the point of the function. Behind a vague name, the reader must leave to find the answer.",
    body: [
      line("settle", "const credit = Math.min(sub.creditCents, subtotal + feeCents)", ["credit"]),
      line("settle", "return subtotal + feeCents - credit"),
    ],
    call: line("settle", "return settle(sub, subtotal, feeCents)"),
  },
};
export const CUT_IDS = Object.keys(CUTS) as CutId[];
export const GOOD: CutId[] = ["units", "tiers", "late"];

export const QUESTIONS: Record<QuestionId, { ask: string; answer: string; at: CutId }> = {
  price: { ask: "How is usage priced?", answer: "Tier by tier: each tier takes what fits, and the rest moves to the next.", at: "tiers" },
  grace: { ask: "After how many days is a customer late?", answer: "More than 3 days, if money is owed and the account is neither disputed nor paused.", at: "late" },
  total: { ask: "What exactly makes up the total?", answer: "Base plus usage, plus a flat 500 cents if late, minus credit up to that sum.", at: "settle" },
};
export const QUESTION_IDS = Object.keys(QUESTIONS) as QuestionId[];

export interface State {
  cuts: Record<CutId, boolean>;
  question: QuestionId;
  jumpCost: JumpCost;
  vague: boolean;
  /** Distinct sets of cuts the reader has looked at, by key. */
  tried: string[];
}
export type Action =
  | { type: "toggle"; id: CutId }
  | { type: "preset"; which: "whole" | "everything" }
  | { type: "ask"; id: QuestionId }
  | { type: "jumpCost"; value: JumpCost }
  | { type: "vague" }
  | { type: "reset" };

export const cutsOf = (ids: readonly CutId[]) => Object.fromEntries(CUT_IDS.map((id) => [id, ids.includes(id)])) as Record<CutId, boolean>;
export const keyOf = (cuts: Record<CutId, boolean>) => CUT_IDS.filter((id) => cuts[id]).join("+") || "whole";
export const init = (): State => ({ cuts: cutsOf([]), question: "grace", jumpCost: 3, vague: false, tried: ["whole"] });

export function step(s: State, a: Action): State {
  const withCuts = (cuts: State["cuts"]): State => {
    const k = keyOf(cuts);
    return { ...s, cuts, tried: s.tried.includes(k) ? s.tried : [...s.tried, k] };
  };
  switch (a.type) {
    case "toggle": return withCuts({ ...s.cuts, [a.id]: !s.cuts[a.id] });
    case "preset": return withCuts(cutsOf(a.which === "whole" ? [] : CUT_IDS));
    case "ask": return { ...s, question: a.id };
    case "jumpCost": return { ...s, jumpCost: a.value };
    case "vague": return { ...s, vague: !s.vague };
    case "reset": return init();
  }
}

export interface Fn { id: CutId | "main"; name: string; params: string[]; lines: CodeLine[] }

const tierBody = (stepCut: boolean): CodeLine[] => [
  line("tiers", "let usageCents = 0", ["usageCents"]),
  line("tiers", "let left = units", ["left"]),
  line("tiers", "for (const tier of tiers) {", [], ["tier"]),
  ...(stepCut ? [CUTS.step.call] : CUTS.step.body),
  line("tiers", "}"),
];
const VAGUE: Record<CutId, string> = { units: "prepare", tiers: "process", step: "handle", base: "update", late: "check", fee: "compute", settle: "finish" };
export const nameOf = (id: CutId, vague: boolean) => (vague ? VAGUE[id] : CUTS[id].name);

/** The code for a set of cuts: closeInvoice first, then each routine in calling order. */
export function render(cuts: Record<CutId, boolean>, vague = false): Fn[] {
  const rename = (l: CodeLine): CodeLine => {
    let text = l.text;
    if (vague) for (const id of CUT_IDS) text = text.replace(CUTS[id].name + "(", VAGUE[id] + "(");
    return { ...l, text };
  };
  const bodyOf = (id: CutId) => (id === "tiers" ? tierBody(cuts.step) : CUTS[id].body);
  const main: CodeLine[] = (["units", "tiers", "base", "late", "fee", "settle"] as CutId[]).flatMap((id) =>
    cuts[id] ? [CUTS[id].call] : bodyOf(id).map((l) => (id === "tiers" ? { ...l, text: l.text.replace("of tiers", "of sub.tiers") } : l)));
  const fns: Fn[] = [{ id: "main", name: "closeInvoice", params: ["sub", "usage", "now"], lines: main.map(rename) }];
  for (const id of CUT_IDS) {
    if (!cuts[id]) continue;
    const c = CUTS[id];
    fns.push({ id, name: nameOf(id, vague), params: c.params, lines: [...bodyOf(id), ...(c.tail ? [{ text: c.tail, cut: id }] : [])].map(rename) });
  }
  return fns;
}

export interface Reading {
  /** "fnId:lineIndex" for every line read; index -1 is the signature. */
  read: Set<string>;
  lines: number; jumps: number; names: number; cost: number;
}

/** One reader, one question: read down from the top, open a routine only when its name is not enough. */
export function readFor(q: QuestionId, cuts: Record<CutId, boolean>, jumpCost: number, vague = false): Reading {
  const fns = new Map(render(cuts, vague).map((f) => [f.id, f]));
  const read = new Set<string>();
  let jumps = 0, names = 0, done = false;
  const visit = (id: Fn["id"], carried: number) => {
    const f = fns.get(id)!;
    const held = new Set(f.params);
    read.add(`${id}:-1`);
    for (let i = 0; i < f.lines.length && !done; i++) {
      const l = f.lines[i];
      l.defs?.forEach((d) => held.add(d));
      read.add(`${id}:${i}`);
      const now = new Set([...held, ...(l.temps ?? [])]).size + carried;
      names = Math.max(names, now);
      const callee = l.cut && l.cut !== id && fns.has(l.cut) ? l.cut : null;
      if (callee && (vague || CUTS[callee].entangled || CUTS[callee].opensFor.includes(q))) {
        jumps++;
        visit(callee, CUTS[callee].entangled ? now + 1 : 1); // 1 = remembering where to come back to
      }
    }
    // The answer is complete once the block that holds it has been read to its end.
    if (id === QUESTIONS[q].at) done = true;
  };
  // Inline answers: stop main after the last line of the answering block.
  const main = fns.get("main")!;
  const last = main.lines.reduce((acc, l, i) => (l.cut === QUESTIONS[q].at ? i : acc), -1);
  fns.set("main", { ...main, lines: main.lines.slice(0, last + 1) });
  visit("main", 0);
  const lines = read.size;
  return { read, lines, jumps, names, cost: lines + names + jumps * jumpCost };
}

export const totalCost = (cuts: Record<CutId, boolean>, jumpCost: number, vague = false) =>
  QUESTION_IDS.reduce((sum, q) => sum + readFor(q, cuts, jumpCost, vague).cost, 0);

/** Every one of the 128 possible sets of cuts, cheapest first. */
export function ranking(jumpCost: number) {
  return Array.from({ length: 1 << CUT_IDS.length }, (_, m) => cutsOf(CUT_IDS.filter((_, i) => m & (1 << i))))
    .map((cuts) => ({ cuts, key: keyOf(cuts), cost: totalCost(cuts, jumpCost) }))
    .sort((a, b) => a.cost - b.cost);
}
