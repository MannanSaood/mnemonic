// Purpose. After this, the reader can answer: "I have to change a function that has no tests, and I
// may not have time to cover it. Where do I put the new code?" Ask what the old code does with the
// result. Nothing: wrap it. It takes an ordinary value: sprout. It gives the value a meaning of its
// own: cover the old code first, because tests of the new code cannot see that.
//
// The model: a billing function that really runs on eight accounts. Three requests can each be done
// in four ways. Every way builds the code that a careful engineer would write without knowing the
// trap, runs it, and compares each invoice with what was asked for. Nothing is scripted.
//
// All amounts are whole cents.

export type Request = "copy" | "billed" | "charity";
export type Move = "inside" | "sprout" | "wrap" | "cover";
export const REQUESTS: Request[] = ["copy", "billed", "charity"];
export const MOVES: Move[] = ["inside", "sprout", "wrap", "cover"];

export interface Line { id: string; cents: number }
export interface Account { name: string; lines: Line[]; abroad?: boolean; charity?: boolean; paper?: boolean }
/** Exported from the old system, which pads its numbers with zeros. */
export const OLD_SYSTEM = ["0042", "777"];
export const ACCOUNTS: Account[] = [
  { name: "Account 1", lines: [{ id: "10", cents: 40000 }] },
  { name: "Account 2", lines: [{ id: "11", cents: 150000 }] },
  { name: "Account 3", lines: [{ id: "12", cents: 220000 }], paper: true },
  { name: "Account 4", lines: [{ id: "42", cents: 10000 }, { id: "43", cents: 30000 }] },
  { name: "Account 5", lines: [{ id: "777", cents: 5000 }, { id: "14", cents: 20000 }] },
  { name: "Account 6", lines: [{ id: "15", cents: 50000 }], abroad: true },
  { name: "Account 7", lines: [{ id: "16", cents: 10000 }], charity: true },
  { name: "Account 8", lines: [{ id: "17", cents: 60000 }], charity: true, paper: true },
];

export interface Invoice { total: number; abroadNote: boolean; copied: boolean }

/** What the new code does at each of the three places. The default is today's behaviour. */
export interface Hooks {
  skip?: (id: string) => boolean;
  /** charities pay no tax: set the tax to zero, or also tell the abroad check about it */
  charity?: "tax-only" | "tax-and-check";
  /** the copy for Finance: next to the email line, or after the whole function */
  copy?: "by-email" | "after";
}

export function bill(a: Account, h: Hooks): Invoice {
  const lines = a.lines.filter((l) => !h.skip?.(l.id));
  const net = lines.reduce((n, l) => n + l.cents, 0);
  const tax = a.abroad || (h.charity && a.charity) ? 0 : (net * 20) / 100;
  // The old code asks "is the tax zero?" when it means "is this customer abroad?"
  const abroadNote = h.charity === "tax-and-check" ? !!a.abroad : tax === 0;
  const total = net + tax + (abroadNote ? 200 : 0);
  let copied = false;
  if (!a.paper && h.copy === "by-email") copied = total > 100000;
  if (h.copy === "after") copied = total > 100000;
  return { total, abroadNote, copied };
}

const asText = (id: string) => OLD_SYSTEM.includes(id);
const asNumber = (id: string) => OLD_SYSTEM.some((o) => Number(o) === Number(id));

/** The code as asked for. */
export const RIGHT: Record<Request, Hooks> = {
  copy: { copy: "after" },
  billed: { skip: asNumber },
  charity: { charity: "tax-and-check" },
};
/** The first, reasonable version written inside the old function. */
const FIRST: Record<Request, Hooks> = {
  copy: { copy: "by-email" },
  billed: { skip: asText },
  charity: { charity: "tax-only" },
};

/** What ships, or null when the move cannot do the request. */
export function shipped(r: Request, m: Move, covered: boolean): Hooks | null {
  if (m === "wrap") return r === "copy" ? RIGHT.copy : null;
  // With the old function under test, a test of the new behaviour runs all of it and goes red.
  if (m === "cover" || covered) return RIGHT[r];
  // A sprout's own test uses a real exported number, so it corrects the rule. It never runs the old code.
  if (m === "sprout" && r === "billed") return RIGHT.billed;
  return FIRST[r];
}

export interface Wrong { name: string; got: Invoice; want: Invoice }
export function wrongInvoices(r: Request, h: Hooks): Wrong[] {
  return ACCOUNTS.flatMap((a) => {
    const got = bill(a, h), want = bill(a, RIGHT[r]);
    return got.total === want.total && got.abroadNote === want.abroadNote && got.copied === want.copied ? [] : [{ name: a.name, got, want }];
  });
}

/** Database, mail and clock have to be passed in before the old function can run in a test. */
export const COVER_EDITS = 3;

export interface Try { move: Move; fits: boolean; wrong: Wrong[]; untested: number; covered: boolean }
export interface State {
  request: Request;
  last: Partial<Record<Request, Try>>;
  covered: boolean;
  /** edits made to old lines while no test could run them */
  untested: number;
  /** wrong invoices sent over all tries */
  sent: number;
  /** the requests that have shipped with nothing wrong */
  solved: Partial<Record<Request, Move>>;
}
export const init = (): State => ({ request: "copy", last: {}, covered: false, untested: 0, sent: 0, solved: {} });

export type Action = { type: "pick"; request: Request } | { type: "do"; move: Move } | { type: "reset" };

export function step(s: State, a: Action): State {
  if (a.type === "reset") return init();
  if (a.type === "pick") return { ...s, request: a.request };
  const r = s.request, m = a.move;
  if (s.solved[r]) return s;
  const h = shipped(r, m, s.covered);
  if (!h) return { ...s, last: { ...s.last, [r]: { move: m, fits: false, wrong: [], untested: 0, covered: s.covered } } };
  const wrong = wrongInvoices(r, h);
  const untested = s.covered || m === "wrap" ? 0 : m === "cover" ? COVER_EDITS : 1;
  const covered = s.covered || m === "cover";
  return {
    ...s, covered,
    last: { ...s.last, [r]: { move: m, fits: true, wrong, untested, covered: s.covered } },
    untested: s.untested + untested,
    sent: s.sent + wrong.length,
    solved: wrong.length ? s.solved : { ...s.solved, [r]: m },
  };
}
export const allSolved = (s: State) => REQUESTS.every((r) => s.solved[r]);
