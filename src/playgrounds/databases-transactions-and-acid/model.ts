// Crash a transfer: the same three statements, once as three commits and once as one transaction.
//
// After this, the reader can answer: which states can a power cut leave behind, and which part of
// that is the database's promise and which is mine? (One transaction leaves all of the transfer or
// none of it, and keeps it once COMMIT has returned. It does not make a retry safe, and it does
// not notice that the code credited the wrong amount.)
//
// The rules follow PostgreSQL. Without BEGIN each statement commits on its own. A transaction
// counts as committed once its commit record is flushed to the log; before that a crash leaves
// nothing of it. With synchronous_commit off, COMMIT returns before the flush, and this model takes
// the bad case where the power goes before the log writer gets to it.
//
// Ana has $500, Ben has $200, and $100 should move once.

export type Design = "each" | "tx";
/** The power goes right after this step. 5 means the client has already heard "done". */
export type Point = 1 | 2 | 3 | 4 | 5;
export type Retry = "same" | "new";
export type Guess = "both" | "each" | "none";

export const AMOUNT = 100;
export const BUG_CREDIT = 90;
export const START = { ana: 500, ben: 200, records: 0 };
export const TOTAL = START.ana + START.ben;

export const STEPS: { at: Point; label: string; short: string }[] = [
  { at: 1, label: "INSERT the transfer record", short: "record" },
  { at: 2, label: "UPDATE Ana: − $100", short: "debit" },
  { at: 3, label: "UPDATE Ben: + $100", short: "credit" },
  { at: 4, label: "COMMIT returns", short: "commit" },
  { at: 5, label: "Client hears “done”", short: "reply" },
];

export interface Books { ana: number; ben: number; records: number }
export interface Settings { flush: boolean; bug: boolean }
export interface State {
  crash: Point | null;
  retry: Retry | null;
  settings: Settings;
  guess: Guess | null;
  /** True once the reader has crashed between the debit and the credit with the default settings. */
  revealed: boolean;
  /** Crash points tried with the default settings, which fill in the map. */
  tried: Point[];
  doubled: boolean;
  forgot: boolean;
  wrongCredit: boolean;
}

export const init = (): State => ({
  crash: null, retry: null, settings: { flush: true, bug: false }, guess: null, revealed: false,
  tried: [], doubled: false, forgot: false, wrongCredit: false,
});

const transfer = (b: Books, upTo: number, bug: boolean): Books => ({
  records: b.records + (upTo >= 1 ? 1 : 0),
  ana: b.ana - (upTo >= 2 ? AMOUNT : 0),
  ben: b.ben + (upTo >= 3 ? (bug ? BUG_CREDIT : AMOUNT) : 0),
});

/** What the database holds after it restarts. */
export function afterCrash(design: Design, at: Point, set: Settings): Books {
  if (design === "each") return transfer(START, at, set.bug);
  const committed = at >= 4 && set.flush;
  return committed ? transfer(START, 3, set.bug) : START;
}

/** The client never got an answer and sends the transfer again. */
export function afterRetry(b: Books, retry: Retry, set: Settings): Books {
  if (retry === "same" && b.records > 0) return b; // the transfer id is already there
  return transfer(b, 3, set.bug);
}

export type Outcome = "untouched" | "once" | "twice" | "recordOnly" | "missing" | "forgotten";
export interface Result { books: Books; outcome: Outcome; good: boolean; label: string; why: string }

export const booksRight = (b: Books) => b.ana + b.ben === TOTAL && START.ana - b.ana === b.records * AMOUNT;

export function result(design: Design, at: Point, set: Settings, retry: Retry | null): Result {
  const first = afterCrash(design, at, set);
  const books = retry ? afterRetry(first, retry, set) : first;
  const total = books.ana + books.ben;
  const heard = at === 5;
  const mk = (outcome: Outcome, good: boolean, label: string, why: string): Result => ({ books, outcome, good, label, why });

  if (total !== TOTAL) {
    const gone = TOTAL - total;
    if (set.bug && first.ben !== START.ben || (set.bug && retry && books.ben !== START.ben))
      return mk("missing", false, `$${gone} missing`, design === "tx"
        ? "The code credited the wrong amount, and the transaction saved that result whole. Atomic and durable do not mean correct."
        : "The code credited the wrong amount and the database kept it.");
    if (retry === "same") return mk("missing", false, `$${gone} missing`, "The record says this transfer exists, so the retry did nothing. The money is still gone, and now nobody will send it again.");
    return mk("missing", false, `$${gone} missing`, "The debit was its own commit, so it survived. The credit never ran.");
  }
  if (START.ana - books.ana === 2 * AMOUNT)
    return mk("twice", false, "Moved twice", "The first transfer had committed and only the answer was lost. The retry had a new id, so the database saw a second transfer.");
  if (books.records > 0 && books.ana === START.ana)
    return mk("recordOnly", false, "Record, no money", retry === "same"
      ? "The record makes the retry look like a duplicate, so the money never moves."
      : "The record was its own commit. The books now show a transfer that never happened.");
  if (books.records > 0) {
    if (START.ana - books.ana !== books.records * AMOUNT)
      return mk("recordOnly", false, "Extra record", "The retry moved the money once, but the record of the failed attempt is still there. The history shows two transfers.");
    return mk("once", true, "Moved once", retry
      ? first.records > 0 ? "The transfer id was already there, so the retry changed nothing." : "The crash left nothing behind, so the retry was a clean first attempt."
      : design === "tx" ? "The commit record was on disk, so recovery kept the whole transfer." : "All three statements had committed by then.");
  }
  if (heard) return mk("forgotten", false, "Told done, gone", "COMMIT returned before the log was flushed. The client heard done, and the transfer is lost. It is lost whole: no money is missing.");
  return mk("untouched", true, "Nothing moved", at === 4
    ? "COMMIT had returned but its log was not on disk yet. Nobody was told done, and nothing is half-finished."
    : "There was no commit record on disk, so none of the statements count.");
}

export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "crash"; at: Point }
  | { type: "retry"; retry: Retry }
  | { type: "flush"; on: boolean }
  | { type: "bug"; on: boolean }
  | { type: "reset" };

const note = (s: State): State => {
  if (s.crash === null) return s;
  const r = result("tx", s.crash, s.settings, s.retry);
  return {
    ...s,
    doubled: s.doubled || r.outcome === "twice",
    forgot: s.forgot || r.outcome === "forgotten",
    wrongCredit: s.wrongCredit || (s.settings.bug && r.outcome === "missing"),
  };
};

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    case "crash": {
      const plain = s.settings.flush && !s.settings.bug;
      return note({
        ...s, crash: a.at, retry: null,
        revealed: s.revealed || (plain && a.at === 2),
        tried: plain && !s.tried.includes(a.at) ? [...s.tried, a.at].sort() : s.tried,
      });
    }
    case "retry": return s.crash === null || s.crash === 5 ? s : note({ ...s, retry: a.retry });
    case "flush": return note({ ...s, settings: { ...s.settings, flush: a.on }, retry: null });
    case "bug": return note({ ...s, settings: { ...s.settings, bug: a.on }, retry: null });
    case "reset": return init();
  }
}

export const DEFAULTS: Settings = { flush: true, bug: false };
export const wrongAt = (d: Design, tried: Point[]) => tried.filter((p) => !booksRight(afterCrash(d, p, DEFAULTS)));

export function summary(s: State): string | null {
  if (!s.revealed) return null;
  const n = s.tried.length;
  const e = wrongAt("each", s.tried).length, t = wrongAt("tx", s.tried).length;
  const extra = [
    s.doubled && "a retry with a new id moved the money twice",
    s.forgot && "a commit that did not wait for the disk was forgotten",
    s.wrongCredit && "a wrong amount was saved faithfully",
  ].filter(Boolean);
  return `You cut the power at ${n} of 5 points. As three commits, the transfer left wrong books at ${e} of them. As one transaction, at ${t}.${extra.length ? ` Even with the transaction, ${extra.join(", and ")}.` : ""}`;
}
