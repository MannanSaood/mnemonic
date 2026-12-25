// After this, the reader can answer: which column should I partition by, and why did more partitions
// make the query slower? (Partition by what people filter on. Every file costs an open, so many small
// files make opening the main work, and merging them brings the time back to reading.)
//
// A small simulation. Assumptions: 1 million orders and 2 GB a day, one year, 20 workers that each
// need 20 ms to find and open a file and read 100 MB a second, and queries that read 5% of the bytes
// because they name few columns. A file is at most 512 MB.

export type Key = "none" | "day" | "hour" | "customer";
export type Every = "minute" | "hour" | "day";
export type QueryId = "day" | "customer" | "year";

export const DAYS = 365, ORDERS_PER_DAY = 1_000_000, MB_PER_DAY = 2000, MAX_MB = 512, WORKERS = 20, OPEN_S = 0.02, MB_S = 100, COLUMNS = 0.05;
export const CUSTOMERS = [2_000, 20_000, 200_000, 2_000_000];
export const WRITES: Record<Every, number> = { minute: 1440, hour: 24, day: 1 };
export const QUERIES: { id: QueryId; label: string }[] = [
  { id: "day", label: "Total of yesterday" }, { id: "customer", label: "All orders of one customer" }, { id: "year", label: "Total of the whole year" },
];

export interface State { key: Key; every: Every; compact: boolean; customers: number; guess: string | null; ran: boolean; worst: number; best: number }
export type Action =
  | { type: "guess"; value: string } | { type: "key"; value: Key } | { type: "every"; value: Every }
  | { type: "compact"; on: boolean } | { type: "customers"; value: number } | { type: "run" } | { type: "reset" };
export const init = (): State => ({ key: "day", every: "minute", compact: false, customers: 2, guess: null, ran: false, worst: 0, best: 0 });

const partitions = (s: State) => s.key === "none" ? 1 : s.key === "day" ? DAYS : s.key === "hour" ? DAYS * 24 : CUSTOMERS[s.customers];

/** Files after one year. A write makes at least one file in each partition that it touches. */
export function files(s: State): number {
  const totalMb = MB_PER_DAY * DAYS, parts = partitions(s);
  if (s.compact) return parts * Math.ceil(totalMb / parts / MAX_MB);
  const writes = WRITES[s.every] * DAYS, orders = ORDERS_PER_DAY / WRITES[s.every], n = CUSTOMERS[s.customers];
  const touched = s.key === "customer" ? n * (1 - Math.exp(-orders / n)) : s.key === "hour" && s.every === "day" ? 24 : 1;
  return Math.round(writes * touched * Math.max(1, Math.ceil(MB_PER_DAY / WRITES[s.every] / touched / MAX_MB)));
}
export const averageMb = (s: State) => (MB_PER_DAY * DAYS) / files(s);

export interface Timing { opened: number; mb: number; open: number; read: number; total: number }
export function timing(s: State, q: QueryId): Timing {
  const all = files(s), mbYear = MB_PER_DAY * DAYS * COLUMNS;
  let opened = all, mb = mbYear;
  if (q === "day") { mb = mbYear / DAYS; if (s.key === "day" || s.key === "hour") opened = all / DAYS; }
  if (q === "customer" && s.key === "customer") { opened = all / CUSTOMERS[s.customers]; mb = mbYear / CUSTOMERS[s.customers]; }
  opened = Math.max(1, Math.round(opened));
  const open = (Math.ceil(opened / WORKERS)) * OPEN_S, read = mb / (Math.min(WORKERS, opened) * MB_S);
  return { opened, mb, open, read, total: open + read };
}
const note = (s: State): State => {
  if (!s.ran) return s;
  const t = timing(s, "year").total;
  return { ...s, worst: Math.max(s.worst, t), best: s.best === 0 ? t : Math.min(s.best, t) };
};

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.ran ? s : { ...s, guess: a.value };
    case "key": return note({ ...s, key: a.value });
    case "every": return note({ ...s, every: a.value });
    case "compact": return note({ ...s, compact: a.on });
    case "customers": return note({ ...s, customers: Math.min(CUSTOMERS.length - 1, Math.max(0, a.value)) });
    case "run": return note({ ...s, ran: true });
    case "reset": return init();
  }
}
export const time = (sec: number) => sec < 1 ? "under 1 s" : sec < 100 ? `${Math.round(sec)} s` : sec < 6000 ? `${Math.round(sec / 60)} min` : sec < 172800 ? `${Math.round(sec / 3600)} h` : `${Math.round(sec / 86400)} days`;
export const size = (mb: number) => mb >= 1 ? `${Math.round(mb)} MB` : `${Math.max(1, Math.round(mb * 1000))} KB`;
export const count = (n: number) => n >= 1e6 ? `${Math.round(n / 1e6)} million` : Math.round(n).toLocaleString("en");
