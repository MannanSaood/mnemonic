// Purpose: after this, the reader can answer "When does an I/O scheduler pay for itself?"
// Insight: on a hard disk the order of the requests decides how far the arm travels, so sorting
// saves milliseconds. An NVMe disk has no arm and takes many requests at once, so the same order
// saves nothing, and the lock around the sorted list becomes the limit.
//
// The model: arithmetic, not measurements. A strip of 100 places stands for a hard disk. A move
// costs 5 ms plus 0.18 ms per place, and nothing when the next request starts where the last one
// ended. An NVMe disk answers a read in 80 µs and takes up to 64 at a time. The time a scheduler
// spends on one request under its lock is from the kernel's BFQ document (0.7 and 1.9 µs).

export const PLACES = 100;
export const HEAD = 30;
/** Pages that are missing, in the order in which the programs asked for them. */
export const PAGES = [62, 9, 91, 63, 15, 40, 10, 77, 64, 16];
export const HDD = { move: 5, perPlace: 0.18 };
export const NVME_MS = 0.08;

export interface Req { id: number; from: number; to: number }
/** Each page alone, or neighbours joined into one request. Order: first asked for, first in the list. */
export function requests(merge: boolean): Req[] {
  if (!merge) return PAGES.map((p) => ({ id: p, from: p, to: p }));
  const out: Req[] = [];
  const has = new Set(PAGES), done = new Set<number>();
  for (const p of PAGES) {
    if (done.has(p)) continue;
    let from = p, to = p;
    while (has.has(from - 1)) from--;
    while (has.has(to + 1)) to++;
    for (let x = from; x <= to; x++) done.add(x);
    out.push({ id: from, from, to });
  }
  return out;
}

/** Milliseconds a hard disk needs for these requests in this order. */
export function hddMs(order: Req[]): number {
  let at = HEAD, ms = 0;
  for (const r of order) {
    if (r.from !== at + 1) ms += HDD.move + HDD.perPlace * Math.abs(r.from - at);
    at = r.to;
  }
  return ms;
}
/** An NVMe disk takes all of them at once, so the order does not matter. */
export const nvmeMs = (order: Req[]) => Math.ceil(order.length / 64) * NVME_MS;

/** Go up from where the arm is, then start again at the lowest place. */
export const sweep = (rs: Req[]): Req[] => {
  const up = [...rs].sort((a, b) => a.from - b.from);
  return [...up.filter((r) => r.from >= HEAD), ...up.filter((r) => r.from < HEAD)];
};

export type Sched = "none" | "deadline" | "bfq";
export const SCHEDS: Record<Sched, { label: string; lockUs: number }> = {
  none: { label: "none", lockUs: 0 },
  deadline: { label: "mq-deadline", lockUs: 0.7 },
  bfq: { label: "bfq", lockUs: 1.9 },
};
export type Disk = "hdd" | "nvme";
export const CORES = [1, 4, 16] as const;
export const CORE_US = 2;
export const NVME_MAX = 2_000_000;

export interface Rate { perSecond: number; limit: "cores" | "lock" | "disk" }
/** Small random reads per second when this many cores do nothing else. */
export function rate(disk: Disk, sched: Sched, cores: number): Rate {
  const { lockUs } = SCHEDS[sched], rs = requests(true);
  const device = disk === "nvme" ? NVME_MAX : (1000 * rs.length) / hddMs(sched === "none" ? rs : sweep(rs));
  const asked = (cores * 1e6) / (CORE_US + lockUs);
  const lock = lockUs === 0 ? Infinity : 1e6 / lockUs;
  const perSecond = Math.min(device, asked, lock);
  return { perSecond, limit: perSecond === device ? "disk" : perSecond === lock ? "lock" : "cores" };
}

export type Guess = "same" | "some" | "none";
export interface State { prediction: Guess | null; merge: boolean; picked: number[]; finished: boolean; disk: Disk; cores: number }
export type Action =
  | { type: "predict"; value: Guess }
  | { type: "merge"; value: boolean }
  | { type: "pick"; id: number }
  | { type: "again" }
  | { type: "disk"; value: Disk }
  | { type: "cores"; value: number }
  | { type: "reset" };

export const init = (): State => ({ prediction: null, merge: true, picked: [], finished: false, disk: "nvme", cores: 16 });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.finished ? s : { ...s, prediction: a.value };
    case "merge": return a.value === s.merge ? s : { ...s, merge: a.value, picked: [] };
    case "again": return { ...s, picked: [] };
    case "disk": return { ...s, disk: a.value };
    case "cores": return { ...s, cores: a.value };
    case "pick": {
      const all = requests(s.merge);
      if (!all.some((r) => r.id === a.id) || s.picked.includes(a.id)) return s;
      const picked = [...s.picked, a.id];
      return { ...s, picked, finished: s.finished || picked.length === all.length };
    }
  }
}
export const orderOf = (s: State): Req[] => s.picked.map((id) => requests(s.merge).find((r) => r.id === id)!);
export const complete = (s: State) => s.picked.length === requests(s.merge).length;
export const ms = (x: number) => `${x < 1 ? x.toFixed(2) : Math.round(x)} ms`;
export const count = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} million` : n >= 1000 ? `${Math.round(n / 1000)},000` : `${Math.round(n)}`);
