// Two programs record the payout for one supplier invoice, and a key decides what the table accepts.
//
// After this, the reader can answer: why can a check in the code not stop a double payment, and
// which columns must the key name? (Between the look and the insert, the other program can insert.
// Only the table sees every write. The key has to name what makes two rows the same thing in the
// world: too few columns refuse real invoices, and a made-up id refuses nothing.)
//
// Each program takes three steps: look, insert, commit. A look sees committed rows only, as in
// PostgreSQL at its default isolation level. An insert that meets the same key in a row that is not
// committed yet waits for that transaction to end, and then decides.

export type Rule = "none" | "number" | "pair";
export type Prog = "portal" | "import";
export type Phase = "start" | "looked" | "inserted" | "waiting" | "paid" | "skipped" | "refused" | "failed";
export type Supplier = "Acme" | "Birch";
export type Guess = "one" | "two" | "zero";
export const AMOUNT = 1200;
export const PROGS: Prog[] = ["portal", "import"];

export interface Row { id: number; supplier: Supplier; no: string; by: Prog | "Birch"; committed: boolean }
export interface Tally { invoices: number; twice: number; refusedReal: number }
export interface State {
  invoice: number;
  rule: Rule;
  /** The import file spells the invoice number in lower case. */
  lower: boolean;
  rows: Row[];
  phase: Record<Prog, Phase>;
  nextId: number;
  birch: "none" | "paid" | "refused";
  /** Invoices finished before this one. */
  past: Tally;
  said: string;
  guess: Guess | null;
  revealed: boolean;
}

export const init = (): State => ({
  invoice: 204, rule: "none", lower: false, rows: [], phase: { portal: "start", import: "start" }, nextId: 1, birch: "none",
  past: { invoices: 0, twice: 0, refusedReal: 0 },
  said: "Acme's invoice INV-204 arrived twice: once through the portal, once in the nightly file.", guess: null, revealed: false,
});

const other = (p: Prog): Prog => (p === "portal" ? "import" : "portal");
const NAME: Record<Prog, string> = { portal: "Portal", import: "Import" };
export const numberOf = (s: Pick<State, "invoice" | "lower">, p: Prog) => `${p === "import" && s.lower ? "inv" : "INV"}-${s.invoice}`;
export const finished = (p: Phase) => ["paid", "skipped", "refused", "failed"].includes(p);
export const allDone = (s: State) => PROGS.every((p) => finished(s.phase[p]));
export const acmePayouts = (s: State) => s.rows.filter((r) => r.supplier === "Acme" && r.committed).length;

/** The row that the key says is the same thing, if any. */
export function clash(rule: Rule, rows: Row[], supplier: Supplier, no: string): Row | undefined {
  if (rule === "none") return undefined;
  return rows.find((r) => r.no === no && (rule === "number" || r.supplier === supplier));
}

/** What the insert of program p does now. */
function insert(s: State, p: Prog): State {
  const no = numberOf(s, p), hit = clash(s.rule, s.rows, "Acme", no);
  if (hit && !hit.committed) return { ...s, phase: { ...s.phase, [p]: "waiting" }, said: `${NAME[p]} inserts ${no}. The same key is in a row that is not committed yet, so the database makes it wait.` };
  if (hit) {
    const real = hit.supplier !== "Acme";
    return { ...s, phase: { ...s.phase, [p]: "refused" }, said: real
      ? `${NAME[p]} inserts Acme's ${no} and is refused, because Birch has the same number. Acme does not get its money.`
      : `${NAME[p]} inserts ${no}. The key exists already, so no second row is stored.` };
  }
  return { ...s, nextId: s.nextId + 1, rows: [...s.rows, { id: s.nextId, supplier: "Acme", no, by: p, committed: false }], phase: { ...s.phase, [p]: "inserted" },
    said: `${NAME[p]} inserts ${no} as row ${s.nextId}. Nobody else can see it before the commit.` };
}

/** After p's transaction ended, a program that waited for it continues. */
function wake(s: State, p: Prog): State {
  if (s.phase[other(p)] !== "waiting") return s;
  const next = insert(s, other(p));
  return { ...next, said: `${s.said} ${NAME[other(p)]} waited for this. ${next.said}` };
}

function run(s: State, p: Prog): State {
  switch (s.phase[p]) {
    case "start": {
      const no = numberOf(s, p), seen = s.rows.some((r) => r.committed && r.supplier === "Acme" && r.no === no);
      return seen
        ? { ...s, phase: { ...s.phase, [p]: "skipped" }, said: `${NAME[p]} looks for ${no}, finds it, and does nothing.` }
        : { ...s, phase: { ...s.phase, [p]: "looked" }, said: `${NAME[p]} looks for ${no} and finds no committed row. It will insert next.` };
    }
    case "looked": return insert(s, p);
    case "inserted": {
      const rows = s.rows.map((r) => (r.by === p ? { ...r, committed: true } : r));
      return wake({ ...s, rows, phase: { ...s.phase, [p]: "paid" }, said: `${NAME[p]} commits. The money goes out.` }, p);
    }
    default: return s;
  }
}

function rollback(s: State, p: Prog): State {
  if (s.phase[p] !== "inserted") return s;
  return wake({ ...s, rows: s.rows.filter((r) => r.by !== p), phase: { ...s.phase, [p]: "failed" }, said: `${NAME[p]} crashes before its commit, and its row is gone.` }, p);
}

export const TOGETHER: Prog[] = ["portal", "import", "portal", "import", "portal", "import"];
export const IN_TURN: Prog[] = ["portal", "portal", "portal", "import", "import", "import"];

export const tally = (s: State): Tally => {
  const real = s.birch === "refused" || (s.rule === "number" && s.birch === "paid" && PROGS.some((p) => s.phase[p] === "refused") && acmePayouts(s) === 0);
  return {
    invoices: s.past.invoices + (allDone(s) ? 1 : 0), twice: s.past.twice + (acmePayouts(s) > 1 ? 1 : 0), refusedReal: s.past.refusedReal + (real ? 1 : 0),
  };
};

/** Start over with this invoice, or go on to the next one. */
const fresh = (s: State, invoice: number, past: Tally): State => ({
  ...s, invoice, past, rows: [], phase: { portal: "start", import: "start" }, nextId: 1, birch: "none", said: `Acme's invoice INV-${invoice} arrives through the portal and in the file.`,
});

/** All orders in which two programs can take three steps each, and how many of them pay twice. */
export function everyOrder(rule: Rule, lower: boolean): { orders: number; twice: number } {
  let orders = 0, twice = 0;
  const go = (left: Record<Prog, number>, path: Prog[]) => {
    if (!left.portal && !left.import) {
      orders++;
      let s = path.reduce(run, { ...init(), rule, lower });
      while (!allDone(s)) s = PROGS.reduce(run, s); // a program that had to wait finishes later
      if (acmePayouts(s) > 1) twice++;
      return;
    }
    for (const p of PROGS) if (left[p]) go({ ...left, [p]: left[p] - 1 }, [...path, p]);
  };
  go({ portal: 3, import: 3 }, []);
  return { orders, twice };
}

export type Action =
  | { type: "guess"; guess: Guess } | { type: "step"; prog: Prog } | { type: "crash"; prog: Prog } | { type: "both"; how: "together" | "turn" }
  | { type: "birch" } | { type: "rule"; rule: Rule } | { type: "spelling"; lower: boolean } | { type: "next" } | { type: "reset" };

const reveal = (s: State): State => (allDone(s) && acmePayouts(s) > 1 ? { ...s, revealed: true } : s);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    case "step": return reveal(run(s, a.prog));
    case "crash": return rollback(s, a.prog);
    case "both": {
      const from = PROGS.every((p) => s.phase[p] === "start") ? s : fresh(s, s.invoice + 1, tally(s));
      const end = (a.how === "together" ? TOGETHER : IN_TURN).reduce(run, from), n = acmePayouts(end);
      const how = a.how === "together" ? "Both programs took their steps in turn" : "Import started after Portal had finished";
      return reveal({ ...end, said: `${how}. INV-${end.invoice} has ${n === 1 ? "one payout" : n ? "two payouts, and Acme got the money twice" : "no payout"}.` });
    }
    case "birch": {
      if (s.birch !== "none" || s.rows.some((r) => !r.committed)) return s;
      const no = `INV-${s.invoice}`;
      if (clash(s.rule, s.rows, "Birch", no)) return { ...s, birch: "refused", said: `Birch also has an ${no}. It is another invoice, and the key refuses it, because it looks at the number only.` };
      return { ...s, birch: "paid", nextId: s.nextId + 1, rows: [...s.rows, { id: s.nextId, supplier: "Birch", no, by: "Birch", committed: true }], said: `Birch also has an ${no}. It is another invoice, and it is paid.` };
    }
    case "rule": return { ...fresh(s, s.invoice + (s.rows.length ? 1 : 0), tally(s)), rule: a.rule };
    case "spelling": return { ...fresh(s, s.invoice + (s.rows.length ? 1 : 0), tally(s)), lower: a.lower };
    case "next": return fresh(s, s.invoice + 1, tally(s));
    case "reset": return init();
  }
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
export function summary(s: State): string | null {
  const t = tally(s);
  if (!t.invoices) return null;
  const none = everyOrder("none", s.lower), now = everyOrder(s.rule, s.lower);
  const real = t.refusedReal ? ` ${t.refusedReal === 1 ? "One real invoice was" : `${t.refusedReal} real invoices were`} refused.` : "";
  const orders = s.rule === "none"
    ? `The two programs can take their steps in ${none.orders} orders, and ${none.twice} of them pay twice.`
    : `The two programs can take their steps in ${none.orders} orders. ${none.twice} of them pay twice without a key, and ${now.twice} with yours.`;
  return `You ran ${count(t.invoices, "invoice")}, and ${t.twice} ${t.twice === 1 ? "was" : "were"} paid twice: $${(t.twice * AMOUNT).toLocaleString("en-US")} too much.${real} ${orders}`;
}
