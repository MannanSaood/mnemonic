// Orders for a parcel service. For two parts of an order, the lines and the carrier, the reader
// decides: keep it inside the order document, or in a table of its own.
//
// After this, the reader can answer: which parts belong inside a document? (Those that are read with
// it, belong to it alone and are not needed without it. A part that many documents share is copied,
// and each change has to reach every copy. And documents of different ages have different shapes,
// so every program that reads them has to know all shapes.)
//
// Costs are records read or written: a document counts as one, a row counts as one. Six orders are
// shown. "Stored orders" repeats the same six, so counts for all of them grow in proportion.
// Orders are found by index where that is possible. The products inside a document have no index.
// (With one, the report would read only the documents that contain the product.)

export type Place = "inside" | "own";
export type Part = "lines" | "carrier";
export type Design = Record<Part, Place>;
export type Carrier = "Northbound" | "Swift";
export type Guess = "open" | "phone" | "both";
export type Reader = "new" | "both";
export const SIZES = [6, 600, 60000] as const;
export type Size = (typeof SIZES)[number];
export const PRODUCT = "antenna";

export interface Line { product: string; count: number; field: "qty" | "units" }
export interface Order { id: number; carrier: Carrier; /** The copy, if the carrier is inside. */ phone: string; lines: Line[] }
export interface State {
  design: Design;
  orders: Order[];
  carriers: Record<Carrier, string>;
  size: Size;
  release: 1 | 2;
  reader: Reader;
  phones: number;
  requests: number;
  report: { counted: number; real: number } | null;
  said: string;
  guess: Guess | null;
  revealed: boolean;
}

const START: [Carrier, [string, number][]][] = [
  ["Northbound", [["router", 2], ["cable", 4]]],
  ["Northbound", [["router", 1], ["switch", 1], ["cable", 2]]],
  ["Swift", [["cable", 1], ["switch", 1]]],
  ["Northbound", [["router", 3], ["antenna", 1]]],
  ["Swift", [["antenna", 2]]],
  ["Northbound", [["router", 1], ["cable", 1]]],
];
const PHONES: Record<Carrier, string> = { Northbound: "555-0100", Swift: "555-0200" };

const data = () => ({
  orders: START.map(([carrier, lines], i): Order => ({ id: i + 1, carrier, phone: PHONES[carrier], lines: lines.map(([product, count]) => ({ product, count, field: "qty" })) })),
  carriers: { ...PHONES }, release: 1 as 1 | 2, phones: 0, report: null,
});
export const init = (): State => ({
  design: { lines: "inside", carrier: "inside" }, ...data(), size: 6, reader: "new", requests: 0,
  said: "Each order is one document, with its lines and its carrier inside. Send a request.", guess: null, revealed: false,
});

// ---- what a request costs ----
export interface Costs { open: number; phone: number; report: number }
const per = (n: number, size: number) => Math.round((n * size) / START.length);
/** Records read or written per request, for the six orders of the start and for more of the same. */
export function costs(d: Design, size: number): Costs {
  const north = START.filter(([c]) => c === "Northbound").length;
  const sold = START.filter(([, lines]) => lines.some(([p]) => p === PRODUCT)).length;
  return {
    // order 2 is the one opened: it has three lines
    open: 1 + (d.lines === "own" ? START[1][1].length : 0) + (d.carrier === "own" ? 1 : 0),
    phone: d.carrier === "own" ? 1 : per(north, size),
    report: d.lines === "own" ? per(sold, size) : size,
  };
}
export const ALL_INSIDE: Design = { lines: "inside", carrier: "inside" };
export const ALL_OWN: Design = { lines: "own", carrier: "own" };

/** Phone numbers that the orders give for a carrier. More than one is a contradiction. */
export const phonesOf = (s: State, c: Carrier): string[] =>
  s.design.carrier === "own" ? [s.carriers[c]] : [...new Set(s.orders.filter((o) => o.carrier === c).map((o) => o.phone))];
/** Different shapes of a line among the stored orders. */
export const shapes = (s: State): string[] => [...new Set(s.orders.flatMap((o) => o.lines.map((l) => l.field)))];

export function report(s: State): { counted: number; real: number } {
  const lines = s.orders.flatMap((o) => o.lines).filter((l) => l.product === PRODUCT);
  const name = s.release === 2 ? "units" : "qty";
  const total = (ls: Line[]) => ls.reduce((n, l) => n + l.count, 0);
  return { real: total(lines), counted: total(lines.filter((l) => l.field === name || s.reader === "both")) };
}

export type Action =
  | { type: "guess"; guess: Guess } | { type: "place"; part: Part; place: Place } | { type: "size"; size: Size }
  | { type: "open" } | { type: "phone" } | { type: "phoneCrash" } | { type: "report" } | { type: "release" } | { type: "order" }
  | { type: "reader"; reader: Reader } | { type: "reset" };

const fmt = (n: number) => n.toLocaleString("en-US");
const records = (n: number) => `${fmt(n)} record${n === 1 ? "" : "s"}`;

function changePhone(s: State, crash: boolean): State {
  const phones = s.phones + 1, phone = `555-01${String(phones * 11).padStart(2, "0")}`;
  const base = { ...s, phones, requests: s.requests + 1, revealed: true, carriers: { ...s.carriers, Northbound: phone } };
  if (s.design.carrier === "own") return { ...base, said: `Northbound's number is now ${phone}. It stands in one row, so ${crash ? "there is nothing to stop halfway" : "one write was enough"}.` };
  const mine = s.orders.filter((o) => o.carrier === "Northbound").map((o) => o.id), reached = new Set(crash ? mine.slice(0, 2) : mine);
  const orders = s.orders.map((o) => (reached.has(o.id) ? { ...o, phone } : o));
  return { ...base, orders, said: crash
    ? `The program changed ${reached.size} of ${mine.length} documents and crashed. Which number you see now depends on the order you open.`
    : `Northbound's number is now ${phone}. ${mine.length} documents had a copy, and each was written.` };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    case "place": {
      if (s.design[a.part] === a.place) return s;
      const what = a.part === "lines" ? "The lines" : "The carrier";
      return { ...s, ...data(), design: { ...s.design, [a.part]: a.place }, said: a.place === "own"
        ? `${what} moved to a table of ${a.part === "lines" ? "their" : "its"} own. The order keeps what is needed to find ${a.part === "lines" ? "them" : "it"}.`
        : `${what} moved into the order document.` };
    }
    case "size": return { ...s, size: a.size };
    case "open": {
      const c = costs(s.design, s.size);
      return { ...s, requests: s.requests + 1, said: `Order 2 opened: ${records(c.open)} read. ${c.open === 1 ? "Everything was in the document." : "The parts were fetched by key and put together."}` };
    }
    case "phone": return changePhone(s, false);
    case "phoneCrash": return changePhone(s, true);
    case "report": {
      const r = report(s);
      const how = s.design.lines === "own" ? `only the lines with ${PRODUCT}s were read` : "every document was read, because the lines are inside";
      return { ...s, requests: s.requests + 1, report: r, said: `${r.counted} ${PRODUCT}s sold, says the report, and ${how}.${r.counted === r.real ? "" : ` In truth it is ${r.real}. Older documents call the field qty, and this report knows only units.`}` };
    }
    case "release": {
      if (s.release === 2) return s;
      const own = s.design.lines === "own";
      return { ...s, release: 2, report: null, requests: s.requests + 1,
        orders: own ? s.orders.map((o) => ({ ...o, lines: o.lines.map((l) => ({ ...l, field: "units" as const })) })) : s.orders,
        said: own ? "Release 2 calls the field units. The column was renamed, so all lines have the new name." : "Release 2 calls the field units. It writes new documents that way. The old ones stay as they are, and nothing complains." };
    }
    case "order": {
      const id = s.orders.length + 1, field = s.release === 2 ? "units" : "qty";
      const o: Order = { id, carrier: "Northbound", phone: s.carriers.Northbound, lines: [{ product: PRODUCT, count: 1, field }] };
      return { ...s, orders: [...s.orders, o], requests: s.requests + 1, report: null, said: `Order ${id} arrived, with one ${PRODUCT}. Its line calls the field ${field}.` };
    }
    case "reader": return { ...s, reader: a.reader, report: null };
    case "reset": return init();
  }
}

export function summary(s: State): string | null {
  if (!s.requests) return null;
  const small = costs(s.design, 6), big = costs(s.design, 60000), wrong = phonesOf(s, "Northbound").length > 1;
  const shape = shapes(s).length > 1 ? ` Your documents have ${shapes(s).length} shapes, and each program that reads them must know both.` : "";
  const grow = (a: number, b: number) => (a === b ? `${fmt(a)} at any size` : `${fmt(a)} for 6 orders and ${fmt(b)} for 60,000`);
  return `In your design, opening an order reads ${records(small.open)}, at any size. A new phone number writes ${grow(small.phone, big.phone)}.${wrong ? " Right now your orders give two numbers for Northbound." : ""}${shape}`;
}
