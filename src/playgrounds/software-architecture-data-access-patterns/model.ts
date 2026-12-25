// Purpose: after this, the reader can answer: "This column changes. Which files do I edit, and is
// that a reason to put a mapper between my objects and the table?"
// Core insight: a schema change breaks the code that names the column. SQL in one place keeps that
// to one place, as long as the names do not travel on with the rows. A mapper stops them for good
// and charges for it on every new field.
//
// The same invoice feature is written in four ways. Each version is a handful of real lines. The
// reader changes the schema, edits every file that needs it, and collects the counts. Which files
// change is worked out by comparing the code before and after, not typed in by hand.
//
// Plain state + pure functions, so it can be tested without a browser.

export type Pattern = "sql" | "gateway" | "record" | "mapper";
export type Change = "rename" | "field" | "lines";
export const PATTERNS: Pattern[] = ["sql", "gateway", "record", "mapper"];
export const CHANGES: Change[] = ["rename", "field", "lines"];

export const PATTERN_LABEL: Record<Pattern, string> = {
  sql: "SQL in each place", gateway: "Table gateway", record: "Active Record", mapper: "Data Mapper",
};
export const CHANGE_LABEL: Record<Change, string> = {
  rename: "Rename due_date to due_on", field: "Add a purchase order number", lines: "Give invoice lines a table",
};
export const CHANGE_TEXT: Record<Change, string> = {
  rename: "The column due_date becomes due_on. Nothing else changes.",
  field: "A new column, po_number, must appear on the invoice page.",
  lines: "Amounts move to invoice_lines, because the late fee must no longer count shipping. An invoice is now one row plus several others.",
};

export type Code = Record<string, string[]>;

const BASE: Record<Pattern, Code> = {
  sql: {
    "page.py": [
      'row = db.one("SELECT due_date, cents FROM invoices WHERE id = ?", id)',
      "fee = row.cents * 2 // 100 if row.due_date < today else 0",
      "show(row.due_date, row.cents + fee)",
    ],
    "reminders.py": [
      'rows = db.all("SELECT email, cents FROM invoices WHERE due_date < ? AND paid_at IS NULL", today)',
      "for row in rows: send(row.email, row.cents + row.cents * 2 // 100)",
    ],
    "payments.py": [
      'row = db.one("SELECT due_date, cents FROM invoices WHERE id = ?", id)',
      "fee = row.cents * 2 // 100 if row.due_date < today else 0",
      'if paid >= row.cents + fee: db.run("UPDATE invoices SET paid_at = ? WHERE id = ?", now, id)',
    ],
  },
  gateway: {
    "invoices_table.py": [
      'def find(id): return db.one("SELECT due_date, cents FROM invoices WHERE id = ?", id)',
      'def overdue(day): return db.all("SELECT email, due_date, cents FROM invoices WHERE due_date < ? AND paid_at IS NULL", day)',
      'def mark_paid(id, at): db.run("UPDATE invoices SET paid_at = ? WHERE id = ?", at, id)',
    ],
    "fees.py": ["def owed(due, cents, today): return cents + (cents * 2 // 100 if due < today else 0)"],
    "page.py": ["row = invoices.find(id)", "show(row.due_date, owed(row.due_date, row.cents, today))"],
    "reminders.py": ["for row in invoices.overdue(today): send(row.email, owed(row.due_date, row.cents, today))"],
    "payments.py": ["row = invoices.find(id)", "if paid >= owed(row.due_date, row.cents, today): invoices.mark_paid(id, now)"],
  },
  record: {
    "invoice.py": [
      'class Invoice(Record): table = "invoices"',
      "    due_date = Column()",
      "    cents = Column()",
      "    def owed(self, today): return self.cents + (self.cents * 2 // 100 if self.due_date < today else 0)",
      '    def overdue(day): return Invoice.where("due_date < ? AND paid_at IS NULL", day)',
    ],
    "page.py": ["invoice = Invoice.find(id)", "show(invoice.due_date, invoice.owed(today))"],
    "reminders.py": ["for invoice in Invoice.overdue(today): send(invoice.email, invoice.owed(today))"],
    "payments.py": ["invoice = Invoice.find(id)", "if paid >= invoice.owed(today): invoice.paid_at = now; invoice.save()"],
  },
  mapper: {
    "invoice.py": [
      "class Invoice: id, email, due, cents, paid_at",
      "    def owed(self, today): return self.cents + (self.cents * 2 // 100 if self.due < today else 0)",
    ],
    "invoice_mapper.py": [
      'SELECT = "SELECT id, email, due_date, cents, paid_at FROM invoices"',
      'def get(id): return to_invoice(db.one(SELECT + " WHERE id = ?", id))',
      'def overdue(day): return map(to_invoice, db.all(SELECT + " WHERE due_date < ? AND paid_at IS NULL", day))',
      "def to_invoice(row): return Invoice(row.id, row.email, row.due_date, row.cents, row.paid_at)",
      'def save(i): db.run("UPDATE invoices SET email = ?, due_date = ?, cents = ?, paid_at = ? WHERE id = ?", i.email, i.due, i.cents, i.paid_at, i.id)',
    ],
    "page.py": ["invoice = invoices.get(id)", "show(invoice.due, invoice.owed(today))"],
    "reminders.py": ["for invoice in invoices.overdue(today): send(invoice.email, invoice.owed(today))"],
    "payments.py": ["invoice = invoices.get(id)", "if paid >= invoice.owed(today): invoice.paid_at = now; invoices.save(invoice)"],
  },
};

const swap = (lines: string[], from: string, to: string) => lines.map((l) => l.split(from).join(to));
const everywhere = (code: Code, f: (lines: string[], file: string) => string[]): Code =>
  Object.fromEntries(Object.entries(code).map(([file, lines]) => [file, f(lines, file)]));

/** Rename in the SQL only, and keep the old name in the code. */
const ALIASED: Record<Pattern, Code> = {
  sql: everywhere(BASE.sql, (l) => swap(swap(l, "SELECT due_date", "SELECT due_on AS due_date"), "WHERE due_date", "WHERE due_on")),
  gateway: everywhere(BASE.gateway, (l, f) => (f !== "invoices_table.py" ? l
    : swap(swap(swap(l, "SELECT due_date", "SELECT due_on AS due_date"), "email, due_date", "email, due_on AS due_date"), "WHERE due_date", "WHERE due_on"))),
  record: everywhere(BASE.record, (l, f) => (f !== "invoice.py" ? l
    : swap(swap(l, "due_date = Column()", 'due_date = Column("due_on")'), '"due_date <', '"due_on <'))),
  mapper: everywhere(BASE.mapper, (l) => swap(l, "due_date", "due_on")),
};

const FIELD: Record<Pattern, Code> = {
  sql: { ...BASE.sql, "page.py": swap(swap(BASE.sql["page.py"], "SELECT due_date,", "SELECT po_number, due_date,"), "show(", "show(row.po_number, ") },
  gateway: {
    ...BASE.gateway,
    "invoices_table.py": swap(BASE.gateway["invoices_table.py"], "SELECT due_date,", "SELECT po_number, due_date,"),
    "page.py": swap(BASE.gateway["page.py"], "show(", "show(row.po_number, "),
  },
  record: {
    ...BASE.record,
    "invoice.py": [...BASE.record["invoice.py"].slice(0, 3), "    po_number = Column()", ...BASE.record["invoice.py"].slice(3)],
    "page.py": swap(BASE.record["page.py"], "show(", "show(invoice.po_number, "),
  },
  mapper: {
    ...BASE.mapper,
    "invoice.py": swap(BASE.mapper["invoice.py"], "cents, paid_at", "cents, paid_at, po_number"),
    "invoice_mapper.py": swap(swap(swap(swap(BASE.mapper["invoice_mapper.py"], "cents, paid_at FROM", "cents, paid_at, po_number FROM"),
      "row.paid_at)", "row.paid_at, row.po_number)"), "paid_at = ? WHERE", "paid_at = ?, po_number = ? WHERE"), "i.paid_at, i.id", "i.paid_at, i.po_number, i.id"),
    "page.py": swap(BASE.mapper["page.py"], "show(", "show(invoice.po_number, "),
  },
};

const SUMS = "SUM(l.cents) AS cents, SUM(l.cents) FILTER (WHERE l.kind = 'goods') AS goods";
const JOIN = "FROM invoices i JOIN invoice_lines l ON l.invoice_id = i.id";
const LINES: Record<Pattern, Code> = {
  sql: {
    "page.py": [
      `row = db.one("SELECT due_date, ${SUMS} ${JOIN} WHERE i.id = ? GROUP BY i.id", id)`,
      "fee = row.goods * 2 // 100 if row.due_date < today else 0",
      BASE.sql["page.py"][2],
    ],
    "reminders.py": [
      `rows = db.all("SELECT email, ${SUMS} ${JOIN} WHERE due_date < ? AND paid_at IS NULL GROUP BY i.id", today)`,
      "for row in rows: send(row.email, row.cents + row.goods * 2 // 100)",
    ],
    "payments.py": [
      `row = db.one("SELECT due_date, ${SUMS} ${JOIN} WHERE i.id = ? GROUP BY i.id", id)`,
      "fee = row.goods * 2 // 100 if row.due_date < today else 0",
      BASE.sql["payments.py"][2],
    ],
  },
  gateway: {
    "invoices_table.py": [
      `def find(id): return db.one("SELECT due_date, ${SUMS} ${JOIN} WHERE i.id = ? GROUP BY i.id", id)`,
      `def overdue(day): return db.all("SELECT email, due_date, ${SUMS} ${JOIN} WHERE due_date < ? AND paid_at IS NULL GROUP BY i.id", day)`,
      BASE.gateway["invoices_table.py"][2],
    ],
    "fees.py": ["def owed(due, cents, goods, today): return cents + (goods * 2 // 100 if due < today else 0)"],
    "page.py": swap(BASE.gateway["page.py"], "row.cents,", "row.cents, row.goods,"),
    "reminders.py": swap(BASE.gateway["reminders.py"], "row.cents,", "row.cents, row.goods,"),
    "payments.py": swap(BASE.gateway["payments.py"], "row.cents,", "row.cents, row.goods,"),
  },
  record: {
    ...BASE.record,
    "invoice.py": [
      BASE.record["invoice.py"][0], BASE.record["invoice.py"][1],
      '    lines = HasMany("InvoiceLine")',
      "    def owed(self, today): return sum(l.owed(self.due_date < today) for l in self.lines)",
      BASE.record["invoice.py"][4],
    ],
    "invoice_line.py": [
      'class InvoiceLine(Record): table = "invoice_lines"',
      "    kind = Column()",
      "    cents = Column()",
      '    def owed(self, late): return self.cents + (self.cents * 2 // 100 if late and self.kind == "goods" else 0)',
    ],
  },
  mapper: {
    ...BASE.mapper,
    "invoice.py": [
      "class Line: kind, cents",
      '    def owed(self, late): return self.cents + (self.cents * 2 // 100 if late and self.kind == "goods" else 0)',
      "class Invoice: id, email, due, lines, paid_at",
      "    def owed(self, today): return sum(l.owed(self.due < today) for l in self.lines)",
    ],
    "invoice_mapper.py": [
      'SELECT = "SELECT id, email, due_date, paid_at FROM invoices"',
      'def get(id): return load(db.all(SELECT + " WHERE id = ?", id))[0]',
      'def overdue(day): return load(db.all(SELECT + " WHERE due_date < ? AND paid_at IS NULL", day))',
      "def load(rows):",
      '    lines = db.all("SELECT invoice_id, kind, cents FROM invoice_lines WHERE invoice_id = ANY(?)", ids(rows))',
      "    return [to_invoice(row, [l for l in lines if l.invoice_id == row.id]) for row in rows]",
      "def to_invoice(row, lines): return Invoice(row.id, row.email, row.due_date, [Line(l.kind, l.cents) for l in lines], row.paid_at)",
      'def save(i): db.run("UPDATE invoices SET email = ?, due_date = ?, paid_at = ? WHERE id = ?", i.email, i.due, i.paid_at, i.id)',
    ],
  },
};

export function codeAfter(p: Pattern, c: Change, alias: boolean): Code {
  if (c === "field") return FIELD[p];
  if (c === "lines") return LINES[p];
  return alias || p === "mapper" ? ALIASED[p] : everywhere(BASE[p], (l) => swap(l, "due_date", "due_on"));
}
export const codeBefore = (p: Pattern): Code => BASE[p];

/** Marks the lines of `b` that are not in `a`, in order (longest common subsequence). */
export function changedLines(a: string[], b: string[]): boolean[] {
  const t = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--)
    t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const out = new Array<boolean>(b.length).fill(true);
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] === b[j]) { out[j] = false; i++; j++; } else if (t[i + 1][j] >= t[i][j + 1]) i++; else j++;
  }
  return out;
}

export interface FileEdit { file: string; before: string[]; after: string[]; old: boolean[]; fresh: boolean[]; lines: number; isNew: boolean }
/** Every file of the program, with what this change does to it. */
export function edits(p: Pattern, c: Change, alias: boolean): FileEdit[] {
  const a = BASE[p], b = codeAfter(p, c, alias);
  return Object.keys(b).map((file) => {
    const before = a[file] ?? [], after = b[file];
    const fresh = changedLines(before, after), old = changedLines(after, before);
    return { file, before, after, old, fresh, lines: Math.max(fresh.filter(Boolean).length, old.filter(Boolean).length), isNew: !a[file] };
  });
}
export interface Count { files: number; lines: number }
export function count(p: Pattern, c: Change, alias: boolean): Count {
  const e = edits(p, c, alias).filter((f) => f.lines > 0);
  return { files: e.length, lines: e.reduce((n, f) => n + f.lines, 0) };
}

/** Statements the reminder job runs for 50 overdue invoices, once lines have their own table. */
export const OVERDUE = 50;
export const REMINDER_QUERIES: Record<Pattern, number> = { sql: 1, gateway: 1, record: 1 + OVERDUE, mapper: 2 };
/** Can the test of "a full payment marks the invoice paid" run without a database? */
export const TEST_WITHOUT_DB: Record<Pattern, { ok: boolean; text: string }> = {
  sql: { ok: false, text: "No. The rule sits between two queries." },
  gateway: { ok: true, text: "Yes, with a fake gateway that returns rows." },
  record: { ok: false, text: "No. Invoice.find and save go to the database." },
  mapper: { ok: true, text: "Yes, with a fake repository that returns invoices." },
};

/* ---------------- state ---------------- */

export interface State {
  pattern: Pattern;
  change: Change;
  alias: boolean;
  fixed: string[];
  /** finished counts by `pattern/change`; a rename done both ways keeps the last one */
  done: Partial<Record<`${Pattern}/${Change}`, Count & { alias: boolean }>>;
  predict: string | null;
  revealed: boolean;
}
export type Action =
  | { type: "pattern"; pattern: Pattern }
  | { type: "change"; change: Change }
  | { type: "alias"; on: boolean }
  | { type: "fix"; file: string }
  | { type: "fixAll" }
  | { type: "predict"; value: string }
  | { type: "reset" };

export const PREDICT_ANSWER: Pattern = "mapper";
export const init = (): State => ({ pattern: "sql", change: "rename", alias: false, fixed: [], done: {}, predict: null, revealed: false });

export const toFix = (s: State) => edits(s.pattern, s.change, s.alias).filter((f) => f.lines > 0).map((f) => f.file);
export const finished = (s: State) => toFix(s).every((f) => s.fixed.includes(f));

function record(s: State): State {
  if (!finished(s)) return s;
  const done = { ...s.done, [`${s.pattern}/${s.change}`]: { ...count(s.pattern, s.change, s.alias), alias: s.alias && s.change === "rename" } };
  return { ...s, done, revealed: s.revealed || (!!done["mapper/rename"] && PATTERNS.some((p) => p !== "mapper" && done[`${p}/rename`])) };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    case "pattern": return a.pattern === s.pattern ? s : { ...s, pattern: a.pattern, fixed: [] };
    case "change": return a.change === s.change ? s : { ...s, change: a.change, fixed: [] };
    case "alias": return a.on === s.alias ? s : { ...s, alias: a.on, fixed: [] };
    case "fix":
      if (!toFix(s).includes(a.file) || s.fixed.includes(a.file)) return s;
      return record({ ...s, fixed: [...s.fixed, a.file] });
    case "fixAll": return record({ ...s, fixed: toFix(s) });
  }
}

export const CHALLENGES = [
  { id: "one", text: "Rename the column and edit a single file, without using a mapper." },
  { id: "dear", text: "Add the purchase order number under all four, and see which one costs most." },
  { id: "shape", text: "Give invoice lines a table under a gateway, and again under a mapper." },
] as const;
export function challengeDone(s: State, id: (typeof CHALLENGES)[number]["id"]): boolean {
  if (id === "one") return PATTERNS.some((p) => p !== "mapper" && s.done[`${p}/rename`]?.files === 1);
  if (id === "dear") return PATTERNS.every((p) => s.done[`${p}/field`]);
  return !!s.done["gateway/lines"] && !!s.done["mapper/lines"];
}
