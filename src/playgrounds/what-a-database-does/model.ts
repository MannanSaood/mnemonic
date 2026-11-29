// What a database does: one order service, two ways to store its orders, run side by side.
//
// After this, the reader can answer: what does a database do for me that a JSON file I read and
// rewrite does not? (It writes a log and fsyncs it before saying "saved", so a crash or power cut
// is recovered from the log. It makes the two writes of one order a single transaction. It locks
// the stock row, so two writers wait for each other instead of overwriting each other. And it
// keeps an index, so finding one customer's orders reads a few pages instead of every order.)
//
// The file design is the common first version: orders.json and stock.json, each read whole,
// changed in memory and written back whole (truncate, then write). "Careful writes" is the
// hand-built fix: write a temp file, fsync it, rename it over the old one, fsync the directory.
// The database follows PostgreSQL: a COMMIT returns after its WAL records are flushed (unless
// synchronous_commit is off, which can lose the last few commits but never half of one);
// recovery replays the WAL up to the last flushed record, and a transaction with no commit
// record stays invisible; UPDATE takes a row lock that a second UPDATE of the row waits on.
// Page counts use 8 KB pages. Plain state + pure functions, tested.

export type Experiment = "place" | "crash" | "power" | "race" | "query";
export type Outcome = "intact" | "lost" | "unreadable" | "stockOff" | "readAll" | "readFew";
export type Size = 2000 | 200000 | 2000000;
export type Design = "file" | "db";

export interface Settings {
  size: Size;
  /** file design: temp file + fsync + rename + fsync of the directory, instead of truncate and write */
  careful: boolean;
  /** database: COMMIT waits for the WAL flush (synchronous_commit = on, the default) */
  walFsync: boolean;
  /** database: CREATE INDEX orders_by_customer ON orders (customer_id, created_at) */
  index: boolean;
}

export type StepKind = "read" | "write" | "sync" | "lock" | "wait" | "reply" | "crash" | "recover";
export interface Step { kind: StepKind; text: string; who?: "A" | "B" }

export interface Side {
  outcome: Outcome;
  steps: Step[];
  /** What is on disk (or what the program finds) after the run, restart included. */
  disk: string[];
  /** Orders the customers were told were saved in this run. */
  acked: number;
  /** Of those, how many are still there after the run. */
  kept: number;
  /** Does the stock count match the orders the customers were told about? */
  stockRight: boolean;
  /** Can the program still load its orders? */
  readable: boolean;
  bytesRead: number;
  /** Bytes the program (or the database) wrote to save the order, durable or not. */
  bytesWritten: number;
  why: string;
}

export interface Run { id: number; exp: Experiment; settings: Settings; file: Side; db: Side; guess: Guess }
export interface Guess { file: Outcome | null; db: Outcome | null }

export interface State {
  settings: Settings;
  exp: Experiment;
  guess: Guess;
  /** The last run of the current experiment with the current settings, or null after a change. */
  current: Run | null;
  runs: Run[];
}

export type Action =
  | { type: "exp"; exp: Experiment }
  | { type: "size"; size: Size }
  | { type: "careful"; on: boolean }
  | { type: "walFsync"; on: boolean }
  | { type: "index"; on: boolean }
  | { type: "guess"; design: Design; outcome: Outcome }
  | { type: "run" }
  | { type: "reset" };

// ---------------------------------------------------------------- sizes

export const ORDER_JSON = 180; // bytes per order in orders.json
export const STOCK_JSON = 1_200; // stock.json: 40 SKUs
export const PAGE = 8_192;
export const ROWS_PER_PAGE = 60; // order rows per 8 KB table page
export const INDEX_FANOUT = 400; // index entries per 8 KB index page
export const CUSTOMER_ORDERS = 12; // orders the customer in the history query has
export const WAL_BYTES = 260; // WAL records for one order: stock update, order insert, commit
export const START_STOCK = 40;
export const SIZES: Size[] = [2000, 200000, 2000000];

export const fileBytes = (n: number) => n * ORDER_JSON;
export const tablePages = (n: number) => Math.ceil(n / ROWS_PER_PAGE);
export function indexHeight(n: number): number {
  let pages = Math.ceil(n / INDEX_FANOUT), h = 1;
  while (pages > 1) { pages = Math.ceil(pages / INDEX_FANOUT); h++; }
  return h;
}

export function fmtBytes(b: number): string {
  if (b < 1_000) return `${b} B`;
  const [v, u] = b < 1e6 ? [b / 1e3, "KB"] : b < 1e9 ? [b / 1e6, "MB"] : [b / 1e9, "GB"];
  return `${v < 10 ? Math.round(v * 10) / 10 : Math.round(v)} ${u}`;
}
const num = (n: number) => n.toLocaleString("en-US");

// ---------------------------------------------------------------- experiments

export const EXPERIMENTS: { value: Experiment; label: string; what: string }[] = [
  { value: "place", label: "Place an order", what: "One customer buys one unit of sku-7. The order and the stock count both change." },
  { value: "crash", label: "Killed mid-write", what: "The process is killed (a deploy, the OOM killer) halfway through saving an order. It restarts at once." },
  { value: "power", label: "Power cut after \"saved\"", what: "An order is saved and the customer sees \"saved\". One second later the machine loses power." },
  { value: "race", label: "Two instances at once", what: "Two instances behind the load balancer each take an order for sku-7 at the same moment." },
  { value: "query", label: "One customer's orders", what: "The order history page asks for customer 4217's orders. They have 12." },
];

export const OUTCOME_LABEL: Record<Outcome, string> = {
  intact: "Everything kept",
  lost: "A \"saved\" order is gone",
  unreadable: "No order can be read",
  stockOff: "Stock and orders disagree",
  readAll: "Reads every order",
  readFew: "Reads a few pages",
};

export function optionsFor(exp: Experiment): Outcome[] {
  return exp === "query" ? ["readAll", "readFew"] : ["intact", "lost", "unreadable", "stockOff"];
}

function side(p: Partial<Side> & Pick<Side, "outcome" | "steps" | "disk" | "why">): Side {
  return { acked: 0, kept: 0, stockRight: true, readable: true, bytesRead: 0, bytesWritten: 0, ...p };
}

function saveSteps(careful: boolean, n: number, who?: "A" | "B"): Step[] {
  const files: [string, number][] = [["stock.json", STOCK_JSON], ["orders.json", fileBytes(n + 1)]];
  return files.flatMap(([f, b]): Step[] => careful
    ? [
        { kind: "write", text: `write ${f}.tmp (${fmtBytes(b)})`, who },
        { kind: "sync", text: `fsync ${f}.tmp, rename over ${f}, fsync the directory`, who },
      ]
    : [{ kind: "write", text: `truncate ${f}, write ${fmtBytes(b)}`, who }]);
}

export function simulateFile(exp: Experiment, s: Settings): Side {
  const n = s.size;
  const read = STOCK_JSON + fileBytes(n);
  const written = STOCK_JSON + fileBytes(n + 1);
  const reads: Step[] = [{ kind: "read", text: `read stock.json and orders.json (${fmtBytes(read)}), parse ${num(n)} orders` }];
  switch (exp) {
    case "place":
      return side({
        outcome: "intact",
        steps: [...reads, ...saveSteps(s.careful, n), { kind: "reply", text: "reply \"saved\"" }],
        disk: [`orders.json: ${num(n + 1)} orders`, `stock.json: sku-7 = ${START_STOCK - 1}`],
        acked: 1, kept: 1, bytesRead: read, bytesWritten: written,
        why: `It works. To save one ${ORDER_JSON}-byte order it read ${fmtBytes(read)} and wrote ${fmtBytes(written)}${s.careful ? ", and waited for 4 fsyncs" : ""}.`,
      });
    case "crash":
      if (!s.careful) {
        return side({
          outcome: "unreadable",
          steps: [...reads, { kind: "write", text: "truncate stock.json, write it" }, { kind: "write", text: `truncate orders.json, write ${fmtBytes(fileBytes(n + 1) / 2)} of ${fmtBytes(fileBytes(n + 1))}` },
            { kind: "crash", text: "process killed" }, { kind: "recover", text: "restart: JSON.parse(orders.json) fails" }],
          disk: [`orders.json: cut off at ${fmtBytes(fileBytes(n + 1) / 2)}, not valid JSON`, `stock.json: sku-7 = ${START_STOCK - 1}, one unit sold`],
          stockRight: false, readable: false, bytesRead: read,
          why: "Writing in place truncates first, so a kill halfway leaves half a file. The kernel keeps the half it was given; the process dying does not undo it. Every order is unreadable, not just the new one.",
        });
      }
      return side({
        outcome: "stockOff",
        steps: [...reads, ...saveSteps(true, n).slice(0, 2), { kind: "write", text: `write orders.json.tmp, ${fmtBytes(fileBytes(n + 1) / 2)} so far` },
          { kind: "crash", text: "process killed" }, { kind: "recover", text: "restart: orders.json is the old, whole file" }],
        disk: [`orders.json: ${num(n)} orders, the old version, whole`, `stock.json: sku-7 = ${START_STOCK - 1}, one unit sold with no order`],
        stockRight: false, bytesRead: read,
        why: "Each file is now replaced in one step, so neither is ever half written. But one order changes two files, and nothing makes two renames happen together. The stock was taken, the order was not saved.",
      });
    case "power":
      if (!s.careful) {
        return side({
          outcome: "lost",
          steps: [...reads, ...saveSteps(false, n), { kind: "reply", text: "reply \"saved\": the bytes are in the page cache" },
            { kind: "crash", text: "power lost 1 s later, before writeback" }, { kind: "recover", text: "reboot: the dirty pages never reached the disk" }],
          disk: [`orders.json: ${num(n)} orders, the old version (or 0 bytes, if only the truncate reached the disk)`, `stock.json: sku-7 = ${START_STOCK}`],
          acked: 1, kept: 0, bytesRead: read, bytesWritten: written,
          why: "write() returned once the bytes were in the kernel's page cache. The kernel writes them to disk up to 30 s later. The customer was told \"saved\" about an order that only ever lived in memory.",
        });
      }
      return side({
        outcome: "intact",
        steps: [...reads, ...saveSteps(true, n), { kind: "reply", text: "reply \"saved\"" }, { kind: "crash", text: "power lost 1 s later" }, { kind: "recover", text: "reboot: both renames were fsynced" }],
        disk: [`orders.json: ${num(n + 1)} orders`, `stock.json: sku-7 = ${START_STOCK - 1}`],
        acked: 1, kept: 1, bytesRead: read, bytesWritten: written,
        why: "fsync before the rename and on the directory after it put both files on disk before the reply. That is four fsyncs per order, and it still does nothing for two writers or for a crash between the two files.",
      });
    case "race":
      return side({
        outcome: "lost",
        steps: [
          { kind: "read", text: `read both files: ${num(n)} orders, sku-7 = ${START_STOCK}`, who: "A" },
          { kind: "read", text: `read both files: ${num(n)} orders, sku-7 = ${START_STOCK}`, who: "B" },
          { kind: "write", text: `write its copy: ${num(n + 1)} orders (with A's), sku-7 = ${START_STOCK - 1}`, who: "A" },
          { kind: "reply", text: "reply \"saved\"", who: "A" },
          { kind: "write", text: `write its copy: ${num(n + 1)} orders (with B's), sku-7 = ${START_STOCK - 1}`, who: "B" },
          { kind: "reply", text: "reply \"saved\"", who: "B" },
        ],
        disk: [`orders.json: ${num(n + 1)} orders, B's copy; A's order is gone`, `stock.json: sku-7 = ${START_STOCK - 1}, but two units were sold`],
        acked: 2, kept: 1, stockRight: false, bytesRead: 2 * read, bytesWritten: 2 * written,
        why: `Each instance wrote back the whole file from the copy it read, so the last writer wins${s.careful ? ". Careful writes keep each file whole; they do nothing about two writers" : ". A mutex would not help: each instance has its own"}.`,
      });
    case "query":
      return side({
        outcome: "readAll",
        steps: [{ kind: "read", text: `read orders.json (${fmtBytes(fileBytes(n))})` }, { kind: "read", text: `parse ${num(n)} orders, keep the ${CUSTOMER_ORDERS} for customer 4217` }],
        disk: [`found ${CUSTOMER_ORDERS} orders after reading ${num(n)}`],
        bytesRead: fileBytes(n),
        why: `A file has no way to find one customer's orders except reading all of them. The cost grows with the store, not with the answer.`,
      });
  }
}

export function simulateDb(exp: Experiment, s: Settings): Side {
  const n = s.size;
  const tx: Step[] = [
    { kind: "lock", text: "BEGIN; UPDATE stock SET qty = qty - 1 WHERE sku = 'sku-7' (row lock)" },
    { kind: "write", text: "INSERT INTO orders ... (in memory, plus WAL records)" },
  ];
  const commit: Step = s.walFsync
    ? { kind: "sync", text: `COMMIT: write ${WAL_BYTES} B of WAL, fsync it` }
    : { kind: "write", text: `COMMIT: ${WAL_BYTES} B of WAL handed to the WAL writer, no fsync wait` };
  const later: Step = { kind: "write", text: "later: the checkpoint writes the changed 8 KB table pages" };
  switch (exp) {
    case "place":
      return side({
        outcome: "intact",
        steps: [...tx, commit, { kind: "reply", text: "reply \"saved\"" }, later],
        disk: [`orders: ${num(n + 1)} rows`, `stock: sku-7 = ${START_STOCK - 1}`],
        acked: 1, kept: 1, bytesWritten: WAL_BYTES,
        why: s.walFsync
          ? `Before the reply only ${WAL_BYTES} B of log had to reach the disk. The table pages follow later; the log can rebuild them.`
          : "The reply did not wait for any disk write. Fast, and safe from a process crash; a power cut is another matter.",
      });
    case "crash":
      return side({
        outcome: "intact",
        steps: [...tx, { kind: "crash", text: "process killed before COMMIT" },
          { kind: "recover", text: "restart: replay the WAL to the last commit record" },
          { kind: "recover", text: "this transaction has no commit record: its rows stay invisible" }],
        disk: [`orders: ${num(n)} rows`, `stock: sku-7 = ${START_STOCK}`],
        why: "The two writes belong to one transaction, and the transaction counts only once its commit record is in the log. There was none, so neither write happened. The customer got an error and can retry.",
      });
    case "power":
      if (s.walFsync) {
        return side({
          outcome: "intact",
          steps: [...tx, commit, { kind: "reply", text: "reply \"saved\"" }, { kind: "crash", text: "power lost 1 s later, table pages not written" },
            { kind: "recover", text: "reboot: redo the WAL into the table pages" }],
          disk: [`orders: ${num(n + 1)} rows`, `stock: sku-7 = ${START_STOCK - 1}`],
          acked: 1, kept: 1, bytesWritten: WAL_BYTES,
          why: "The table pages were still only in memory, but the log was on disk before the reply. Recovery replays it and rebuilds both changes.",
        });
      }
      return side({
        outcome: "lost",
        steps: [...tx, commit, { kind: "reply", text: "reply \"saved\"" }, { kind: "crash", text: "power lost before the WAL writer flushed" },
          { kind: "recover", text: "reboot: replay the WAL to the last flushed commit" }],
        disk: [`orders: ${num(n)} rows`, `stock: sku-7 = ${START_STOCK}`],
        acked: 1, kept: 0, bytesWritten: WAL_BYTES,
        why: "With synchronous_commit off, COMMIT returns before its WAL is flushed (up to 3 × wal_writer_delay, 600 ms by default). The last commits can vanish, but whole: stock and orders still agree.",
      });
    case "race":
      return side({
        outcome: "intact",
        steps: [
          { kind: "lock", text: "BEGIN; UPDATE stock (takes the sku-7 row lock)", who: "A" },
          { kind: "wait", text: "BEGIN; UPDATE stock: waits for A's row lock", who: "B" },
          { kind: "write", text: "INSERT its order", who: "A" },
          { ...commit, who: "A" },
          { kind: "reply", text: "reply \"saved\"", who: "A" },
          { kind: "lock", text: `gets the lock, sees qty = ${START_STOCK - 1}, sets ${START_STOCK - 2}`, who: "B" },
          { kind: "write", text: "INSERT its order", who: "B" },
          { ...commit, who: "B" },
          { kind: "reply", text: "reply \"saved\"", who: "B" },
        ],
        disk: [`orders: ${num(n + 2)} rows, both new orders`, `stock: sku-7 = ${START_STOCK - 2}`],
        acked: 2, kept: 2, bytesWritten: 2 * WAL_BYTES,
        why: "Both instances talk to one server, and it changes rows, not files. B's UPDATE waited for A's row lock, about one commit, then ran on the new value.",
      });
    case "query": {
      if (s.index) {
        const h = indexHeight(n);
        return side({
          outcome: "readFew",
          steps: [{ kind: "read", text: `descend orders_by_customer: ${h} index pages` }, { kind: "read", text: `fetch ${CUSTOMER_ORDERS} rows: up to ${CUSTOMER_ORDERS} table pages` }],
          disk: [`found ${CUSTOMER_ORDERS} orders after reading ${h + CUSTOMER_ORDERS} pages`],
          bytesRead: (h + CUSTOMER_ORDERS) * PAGE,
          why: "The index is sorted by customer, so the planner goes straight to customer 4217's entries. The cost follows the answer, not the table.",
        });
      }
      const pages = tablePages(n);
      return side({
        outcome: "readAll",
        steps: [{ kind: "read", text: `no index on customer_id: sequential scan of ${num(pages)} table pages` }, { kind: "read", text: `check ${num(n)} rows, keep ${CUSTOMER_ORDERS}` }],
        disk: [`found ${CUSTOMER_ORDERS} orders after reading ${num(pages)} pages`],
        bytesRead: pages * PAGE,
        why: "Without an index the database is no smarter than the file: it reads the whole table. Its pages are denser than JSON, and that is all.",
      });
    }
  }
}

// ---------------------------------------------------------------- state

export const DEFAULT_SETTINGS: Settings = { size: 200000, careful: false, walFsync: true, index: true };

export function init(): State {
  return { settings: { ...DEFAULT_SETTINGS }, exp: "race", guess: { file: null, db: null }, current: null, runs: [] };
}

const changed = (s: State, settings: Settings): State => ({ ...s, settings, current: null, guess: { file: null, db: null } });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "exp":
      return a.exp === s.exp ? s : { ...s, exp: a.exp, current: null, guess: { file: null, db: null } };
    case "size": return changed(s, { ...s.settings, size: a.size });
    case "careful": return changed(s, { ...s.settings, careful: a.on });
    case "walFsync": return changed(s, { ...s.settings, walFsync: a.on });
    case "index": return changed(s, { ...s.settings, index: a.on });
    case "guess":
      return s.current ? s : { ...s, guess: { ...s.guess, [a.design]: a.outcome } };
    case "run": {
      if (s.current) return s;
      const run: Run = {
        id: s.runs.length + 1, exp: s.exp, settings: { ...s.settings },
        file: simulateFile(s.exp, s.settings), db: simulateDb(s.exp, s.settings), guess: { ...s.guess },
      };
      return { ...s, current: run, runs: [...s.runs, run] };
    }
    case "reset":
      return init();
  }
}

// ---------------------------------------------------------------- the reader's numbers

export interface Tally {
  runs: number;
  acked: Record<Design, number>;
  kept: Record<Design, number>;
  stockWrong: Record<Design, number>;
  unreadable: number;
  guesses: number;
  right: number;
  /** The last history query: bytes each design read, and whether the database had its index. */
  query: { size: Size; file: number; db: number; index: boolean } | null;
}

export function tally(runs: Run[]): Tally {
  const t: Tally = {
    runs: runs.length, acked: { file: 0, db: 0 }, kept: { file: 0, db: 0 }, stockWrong: { file: 0, db: 0 },
    unreadable: 0, guesses: 0, right: 0, query: null,
  };
  for (const r of runs) {
    for (const d of ["file", "db"] as Design[]) {
      const sd = r[d];
      t.acked[d] += sd.acked;
      t.kept[d] += sd.kept;
      if (!sd.stockRight) t.stockWrong[d]++;
      const g = r.guess[d];
      if (g) { t.guesses++; if (g === sd.outcome) t.right++; }
    }
    if (!r.file.readable) t.unreadable++;
    if (r.exp === "query") t.query = { size: r.settings.size, file: r.file.bytesRead, db: r.db.bytesRead, index: r.settings.index };
  }
  return t;
}

const plural = (k: number, one: string, many = one + "s") => `${k} ${k === 1 ? one : many}`;

/** The closing sentence, built from the reader's own runs. Null until there are two. */
export function summary(runs: Run[]): string | null {
  if (runs.length < 2) return null;
  const t = tally(runs);
  const parts: string[] = [];
  parts.push(`In ${plural(t.runs, "run")}, customers were told ${plural(t.acked.file, "order")} were saved. The JSON files kept ${t.kept.file} of them`);
  const harms: string[] = [];
  if (t.stockWrong.file) harms.push(`left the stock count wrong ${plural(t.stockWrong.file, "time")}`);
  if (t.unreadable) harms.push(`became unreadable ${plural(t.unreadable, "time")}`);
  let first = parts[0] + (harms.length ? `, ${harms.join(" and ")}` : "") + ".";
  first += ` The database kept ${t.kept.db} of ${t.acked.db}${t.kept.db < t.acked.db ? " (you turned off its WAL fsync)" : ""} and never disagreed with itself.`;
  if (t.query) {
    first += ` Finding one customer's ${CUSTOMER_ORDERS} orders among ${num(t.query.size)} read ${fmtBytes(t.query.file)} from the file and ${fmtBytes(t.query.db)} from the database${t.query.index ? " through its index" : " without an index"}.`;
  }
  return first;
}
