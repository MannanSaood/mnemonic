// Page through a million events: the same page asked for with OFFSET and with a key.
//
// After this, the reader can answer: why is page 1,000 slow when page 1 is fast, and how does the
// plan show it? (OFFSET makes the database produce every skipped row and throw it away, so the
// scan under Limit returns offset + limit rows. A keyset condition starts the index scan right
// after the last row seen, so it returns one page of rows at any depth. Without an index in the
// sort order, both read everything.)
//
// One account has EVENTS audit events, newest first, 50 to a page. The queries:
//   offset: ORDER BY created_at DESC, id DESC LIMIT 50 OFFSET (page - 1) * 50
//   keyset: the same, with WHERE (created_at, id) < (last row of the previous page) and no OFFSET
// With an index on (account_id, created_at, id) the rows come out in order and Limit stops the
// scan early. Without one the server reads all events and keeps the best rows in a top-N sort.
// Row counts follow from the plan shape. Times are left out, because they depend on the machine.
// A real planner may switch to a sort for a very deep OFFSET, which reads even more rows.

export const EVENTS = 1_000_000, LIMIT = 50, LAST_PAGE = EVENTS / LIMIT;
export type Method = "offset" | "keyset";
export type Guess = "page" | "thousand" | "all";
export type NodeId = "limit" | "sort" | "scan";
export interface PlanNode { id: NodeId; title: string; detail: string; rows: number }
export interface State {
  page: number;
  index: boolean;
  /** Events that arrived after the reader opened the previous page. */
  arrived: number;
  guess: Guess | null;
  revealed: boolean;
  open: NodeId | null;
  /** Rows read so far by each method, over all requests. */
  spent: Record<Method, number>;
  requests: number;
  deepest: number;
  sawRepeat: boolean;
  sawNoIndex: boolean;
}

export const clampPage = (n: number) => Math.min(LAST_PAGE, Math.max(1, Math.round(Number.isFinite(n) ? n : 1)));
export const skipped = (page: number) => (page - 1) * LIMIT;

/** Rows the lowest scan of the plan hands up. */
export function rowsRead(method: Method, page: number, index: boolean): number {
  if (index) return method === "offset" ? skipped(page) + LIMIT : LIMIT;
  // no index in this order: every event is read, and the keyset condition filters them afterwards
  return EVENTS;
}

const n = (x: number) => x.toLocaleString("en-US");

export function plan(method: Method, page: number, index: boolean): PlanNode[] {
  const reach = skipped(page) + LIMIT;
  const after = method === "keyset" && page > 1;
  const limit: PlanNode = { id: "limit", title: "Limit", detail: method === "offset" && page > 1 ? `Takes ${n(reach)} rows from below, drops the first ${n(skipped(page))} and returns 50.` : "Takes 50 rows from below, returns them, and stops asking.", rows: LIMIT };
  if (index) {
    return [limit, {
      id: "scan", title: "Index Scan Backward", rows: rowsRead(method, page, true),
      detail: after ? "Index Cond: account_id = 7 AND (created_at, id) < (last row seen). It starts at the right place and needs no sort." : `Index Cond: account_id = 7. It starts at the newest event and hands up ${n(rowsRead(method, page, true))} rows, already in order.`,
    }];
  }
  return [limit,
    { id: "sort", title: "Sort", detail: `Sort Key: created_at DESC, id DESC. It has to see every row before it can return the first one, and keeps the best ${n(method === "offset" ? reach : LIMIT)}.`, rows: method === "offset" ? reach : LIMIT },
    { id: "scan", title: "Seq Scan", detail: after ? `Filter: account_id = 7 AND (created_at, id) < (last row seen). It reads all ${n(EVENTS)} events and removes ${n(skipped(page))}.` : `Filter: account_id = 7. It reads all ${n(EVENTS)} events.`, rows: after ? EVENTS - skipped(page) : EVENTS },
  ];
}

/** Position 1 is the newest event at the time the previous page was read. New ones push it down. */
export function firstShown(method: Method, page: number, arrived: number): number {
  return method === "offset" ? skipped(page) + 1 - arrived : skipped(page) + 1;
}
/** How many rows of this page the reader has already seen on the previous one. */
export const repeated = (method: Method, page: number, arrived: number) =>
  method === "keyset" || page === 1 ? 0 : Math.min(LIMIT, arrived);

/** Rows read to walk from page 1 to this page. */
export const walk = (method: Method, pages: number, index = true) => {
  if (!index) return pages * EVENTS;
  return method === "offset" ? (LIMIT * pages * (pages + 1)) / 2 : LIMIT * pages;
};

export const init = (): State => ({
  page: 1, index: true, arrived: 0, guess: null, revealed: false, open: null, requests: 1, deepest: 1,
  spent: { offset: LIMIT, keyset: LIMIT }, sawRepeat: false, sawNoIndex: false,
});

export type Action =
  | { type: "guess"; guess: Guess } | { type: "go"; page: number } | { type: "index"; on: boolean }
  | { type: "arrive" } | { type: "open"; node: NodeId } | { type: "reset" };

const fetch = (s: State): State => ({
  ...s, requests: s.requests + 1, deepest: Math.max(s.deepest, s.page),
  revealed: s.revealed || (s.index && s.page >= 1000),
  sawRepeat: s.sawRepeat || repeated("offset", s.page, s.arrived) > 0, sawNoIndex: s.sawNoIndex || !s.index,
  spent: { offset: s.spent.offset + rowsRead("offset", s.page, s.index), keyset: s.spent.keyset + rowsRead("keyset", s.page, s.index) },
});

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    case "go": { const page = clampPage(a.page); return page === s.page && s.arrived === 0 ? s : fetch({ ...s, page, arrived: 0 }); }
    case "index": return a.on === s.index ? s : fetch({ ...s, index: a.on });
    case "arrive": return s.page >= LAST_PAGE ? s : fetch({ ...s, page: s.page + 1, arrived: 10 });
    case "open": return { ...s, open: s.open === a.node ? null : a.node };
    case "reset": return init();
  }
}

export function summary(s: State): string | null {
  if (!s.revealed) return null;
  const parts = [`You asked for ${n(s.requests)} pages, down to page ${n(s.deepest)}. OFFSET read ${n(s.spent.offset)} rows for them and the keyset query ${n(s.spent.keyset)}.`];
  if (s.sawRepeat) parts.push("When 10 events arrived between two pages, OFFSET showed 10 rows twice.");
  if (s.sawNoIndex) parts.push("Without the index, both read all 1,000,000.");
  return parts.join(" ");
}
