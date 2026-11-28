// Back-of-envelope estimation: size a photo-sharing feed from seven assumptions.
//
// After this, the reader can answer: "Given daily users, actions per user, object size, peak
// factor, retention and replication, roughly what peak QPS, storage and bandwidth does this
// system need, to the nearest power of ten, and which assumption sets that power of ten?"
// Core insight: an estimate is a chain of multiplications. Users, actions and object size move
// the answer by orders of magnitude; the peak factor and replication only multiply it by 2 to 5,
// but leaving them out is exactly how a plan falls over at the busiest second or runs out of disk.
//
// The model is pure and deterministic. Every figure is an order-of-magnitude estimate built from
// the assumptions below, in decimal units (1 MB = 10^6 bytes, 1 Gbit/s = 10^9 bits per second).
//   average QPS   = daily users x actions per user / 86,400 s
//   peak QPS      = average x peak factor
//   storage       = users x uploads x photo size x 365 x years x replicas
//   peak egress   = peak feed loads x photos per load x photo size x 8 bits
//   machines      = demand / what one machine can carry (all three rounded up)

export const SECONDS_PER_DAY = 86_400; // about 10^5: the one number to remember
export const PHOTOS_PER_VIEW = 5;      // images one feed load fetches
export const QPS_PER_SERVER = 1_000;   // an app server at the load we are willing to run it (an assumption)
export const DRIVE_BYTES = 20e12;      // one 20 TB drive
export const LINK_BITS = 10e9;         // one 10 Gbit/s network link

export type Key = "users" | "views" | "uploads" | "size" | "peak" | "years" | "replicas";
export type Metric = "qps" | "storage" | "egress";
export type Assumptions = Record<Key, number>;

export const KEYS: Key[] = ["users", "views", "uploads", "size", "peak", "years", "replicas"];
export const METRICS: Metric[] = ["qps", "storage", "egress"];

export function count(n: number): string {
  if (n >= 1e9) return `${+(n / 1e9).toPrecision(2)}B`;
  if (n >= 1e6) return `${+(n / 1e6).toPrecision(2)}M`;
  if (n >= 1e3) return `${+(n / 1e3).toPrecision(2)}k`;
  return `${+n.toPrecision(2)}`;
}

/** Decimal bytes with two significant figures. */
export function bytes(b: number): string {
  const units: [number, string][] = [[1e18, "EB"], [1e15, "PB"], [1e12, "TB"], [1e9, "GB"], [1e6, "MB"], [1e3, "KB"]];
  for (const [u, name] of units) if (b >= u) return `${+(b / u).toPrecision(2)} ${name}`;
  return `${Math.round(b)} B`;
}

/** Bits per second with two significant figures. */
export function bits(b: number): string {
  const units: [number, string][] = [[1e12, "Tbit/s"], [1e9, "Gbit/s"], [1e6, "Mbit/s"], [1e3, "kbit/s"]];
  for (const [u, name] of units) if (b >= u) return `${+(b / u).toPrecision(2)} ${name}`;
  return `${Math.round(b)} bit/s`;
}

/** A rate per second, two significant figures, with thousands separators. */
export function perSec(q: number): string {
  if (q < 10) return `${+q.toPrecision(2)}/s`;
  const p = 10 ** (Math.floor(Math.log10(q)) - 1);
  return `${(Math.round(q / p) * p).toLocaleString("en-US")}/s`;
}

export const SPEC: Record<Key, { name: string; short: string; values: number[]; text: (v: number) => string; why: string }> = {
  users: { name: "Daily users", short: "users", values: [1e5, 1e6, 1e7, 1e8], text: count, why: "people who open the app on a typical day" },
  views: { name: "Feed loads per user per day", short: "feed loads", values: [1, 10, 100], text: (v) => `${v}`, why: "reads" },
  uploads: { name: "Uploads per user per day", short: "uploads", values: [0.01, 0.1, 1], text: (v) => `${v}`, why: "writes" },
  size: { name: "Photo size", short: "photo size", values: [2e5, 2e6, 1e7], text: bytes, why: "stored and served" },
  peak: { name: "Peak factor", short: "peak factor", values: [2, 3, 5], text: (v) => `${v}×`, why: "busiest second ÷ average second" },
  years: { name: "Retention", short: "retention", values: [1, 5, 10], text: (v) => `${v} yr`, why: "how long every photo is kept" },
  replicas: { name: "Replicas", short: "replicas", values: [2, 3], text: (v) => `${v}×`, why: "copies of every photo" },
};

export const DEFAULTS: Assumptions = { users: 1e7, views: 10, uploads: 0.1, size: 2e6, peak: 3, years: 5, replicas: 3 };

export interface Estimate {
  requestsPerDay: number;
  readAvg: number;      // feed loads per second, average
  writeAvg: number;     // uploads per second, average
  avgQps: number;
  peakQps: number;
  napkinAvg: number;    // requests per day / 10^5, the mental-math version
  bytesPerDay: number;  // new photo bytes per day, one copy
  storage: number;      // bytes after the retention period, all replicas
  egressAvg: number;    // bits per second
  egressPeak: number;   // bits per second
  servers: number;
  drives: number;
  links: number;
}

export function estimate(a: Assumptions): Estimate {
  const reads = a.users * a.views;
  const writes = a.users * a.uploads;
  const readAvg = reads / SECONDS_PER_DAY;
  const writeAvg = writes / SECONDS_PER_DAY;
  const avgQps = readAvg + writeAvg;
  const peakQps = avgQps * a.peak;
  const bytesPerDay = writes * a.size;
  const storage = bytesPerDay * 365 * a.years * a.replicas;
  const egressAvg = readAvg * PHOTOS_PER_VIEW * a.size * 8;
  const egressPeak = egressAvg * a.peak;
  return {
    requestsPerDay: reads + writes,
    readAvg, writeAvg, avgQps, peakQps,
    napkinAvg: (reads + writes) / 1e5,
    bytesPerDay, storage, egressAvg, egressPeak,
    servers: Math.ceil(peakQps / QPS_PER_SERVER - 1e-9),
    drives: Math.ceil(storage / DRIVE_BYTES - 1e-9),
    links: Math.ceil(egressPeak / LINK_BITS - 1e-9),
  };
}

export const metricValue = (e: Estimate, m: Metric) => (m === "qps" ? e.peakQps : m === "storage" ? e.storage : e.egressPeak);

/** The power of ten a value falls in: 3,500 -> 3. */
export const magnitude = (x: number) => Math.floor(Math.log10(x) + 1e-9);

/** The order-of-magnitude buckets the reader guesses from, by metric. */
export const GUESS: Record<Metric, { label: string; options: { exp: number; label: string }[] }> = {
  qps: { label: "Peak requests per second", options: [
    { exp: 2, label: "hundreds" }, { exp: 3, label: "thousands" }, { exp: 4, label: "tens of thousands" }, { exp: 5, label: "hundreds of thousands" }] },
  storage: { label: "Storage after the retention period", options: [
    { exp: 13, label: "tens of TB" }, { exp: 14, label: "hundreds of TB" }, { exp: 15, label: "a few PB" }, { exp: 16, label: "tens of PB" }] },
  egress: { label: "Peak egress (photos served)", options: [
    { exp: 9, label: "a few Gbit/s" }, { exp: 10, label: "tens of Gbit/s" }, { exp: 11, label: "hundreds of Gbit/s" }, { exp: 12, label: "Tbit/s" }] },
};

export interface Guess { exp: number; actual: number }

export interface Change { key: Key; from: number; to: number; prev: Assumptions }

export interface State {
  a: Assumptions;
  /** Break-it switches: the plan leaves the peak factor or the replicas out. */
  forgetPeak: boolean;
  forgetReplicas: boolean;
  guesses: Record<Metric, Guess | null>;
  last: Change | null;
  /** Largest move, in orders of magnitude on any headline metric, that one change of each key caused. */
  moved: Partial<Record<Key, number>>;
}

export type Action =
  | { type: "set"; key: Key; value: number }
  | { type: "guess"; metric: Metric; exp: number }
  | { type: "forgetPeak" }
  | { type: "forgetReplicas" }
  | { type: "reset" };

export function init(): State {
  return {
    a: { ...DEFAULTS },
    forgetPeak: false,
    forgetReplicas: false,
    guesses: { qps: null, storage: null, egress: null },
    last: null,
    moved: {},
  };
}

/** How many orders of magnitude (base-10 log of the ratio) each metric moved between two estimates. */
export function orders(from: Estimate, to: Estimate): Record<Metric, number> {
  const r = {} as Record<Metric, number>;
  for (const m of METRICS) r[m] = Math.log10(metricValue(to, m) / metricValue(from, m));
  return r;
}

export function step(s: State, act: Action): State {
  switch (act.type) {
    case "set": {
      if (!SPEC[act.key].values.includes(act.value) || s.a[act.key] === act.value) return s;
      const a = { ...s.a, [act.key]: act.value };
      const o = orders(estimate(s.a), estimate(a));
      const size = Math.max(...METRICS.map((m) => Math.abs(o[m])));
      return {
        ...s, a,
        last: { key: act.key, from: s.a[act.key], to: act.value, prev: s.a },
        moved: { ...s.moved, [act.key]: Math.max(s.moved[act.key] ?? 0, size) },
      };
    }
    case "guess": {
      if (s.guesses[act.metric]) return s; // a guess is final; Reset to guess again
      const actual = magnitude(metricValue(estimate(s.a), act.metric));
      return { ...s, guesses: { ...s.guesses, [act.metric]: { exp: act.exp, actual } } };
    }
    case "forgetPeak":
      return { ...s, forgetPeak: !s.forgetPeak };
    case "forgetReplicas":
      return { ...s, forgetReplicas: !s.forgetReplicas };
    case "reset":
      return init();
  }
}

export const allGuessed = (s: State) => METRICS.every((m) => s.guesses[m] !== null);
export const rightGuesses = (s: State) => METRICS.filter((m) => s.guesses[m] && s.guesses[m]!.exp === s.guesses[m]!.actual).length;

/** What the reader's config provisions when it leaves a factor out. */
export function planned(s: State): Estimate {
  return estimate({ ...s.a, peak: s.forgetPeak ? 1 : s.a.peak, replicas: s.forgetReplicas ? 1 : s.a.replicas });
}

export interface Shortfall {
  servers: { have: number; need: number; refused: number } | null; // refused: share of peak requests with no server
  links: { have: number; need: number } | null;
  drives: { have: number; need: number; fullAfterYears: number } | null;
}

export function shortfall(s: State): Shortfall {
  const need = estimate(s.a), plan = planned(s);
  return {
    servers: s.forgetPeak ? { have: plan.servers, need: need.servers, refused: Math.max(0, 1 - (plan.servers * QPS_PER_SERVER) / need.peakQps) } : null,
    links: s.forgetPeak ? { have: plan.links, need: need.links } : null,
    // storage grows linearly, so the planned disks fill at (planned / needed) of the retention period
    drives: s.forgetReplicas ? { have: plan.drives, need: need.drives, fullAfterYears: (s.a.years * plan.storage) / need.storage } : null,
  };
}

/** The assumption whose change moved a headline number the most, if the reader changed anything. */
export function dominant(s: State): { key: Key; orders: number } | null {
  let best: { key: Key; orders: number } | null = null;
  for (const k of KEYS) {
    const v = s.moved[k];
    if (v !== undefined && (!best || v > best.orders)) best = { key: k, orders: v };
  }
  return best;
}

/** One sentence on the reader's own numbers, then the takeaway. */
export function summary(s: State): { numbers: string; takeaway: string } {
  const e = estimate(s.a);
  const a = s.a;
  const numbers =
    `${count(a.users)} daily users × ${a.views} feed loads ÷ 86,400 s × ${a.peak} at peak ≈ ${perSec(e.peakQps)}, so ${e.servers} app server${e.servers === 1 ? "" : "s"}. ` +
    `${bytes(e.bytesPerDay)} of new photos a day × 365 × ${a.years} yr × ${a.replicas} copies ≈ ${bytes(e.storage)}, so ${e.drives.toLocaleString("en-US")} drives of 20 TB. ` +
    `${bits(e.egressPeak)} of photos at peak, so ${e.links.toLocaleString("en-US")} links of 10 Gbit/s.`;

  const sf = shortfall(s);
  if (sf.servers && sf.servers.have < sf.servers.need)
    return { numbers, takeaway: `Planned from the average, the config orders ${sf.servers.have} app server${sf.servers.have === 1 ? "" : "s"} for a peak that needs ${sf.servers.need}: about ${Math.round(sf.servers.refused * 100)}% of requests in the busiest second find no capacity. The peak factor is only ${a.peak}×, and it is the ${a.peak}× your users feel.` };
  if (sf.drives)
    return { numbers, takeaway: `Without the ${a.replicas} copies, the drives you order fill after ${+sf.drives.fullAfterYears.toFixed(1)} years of the ${a.years} you promised to keep photos. Replication is a small multiplier, which is why it is easy to forget and expensive to discover.` };
  if (sf.servers)
    return { numbers, takeaway: `Leaving out the peak factor happened not to change the server count here, because ${perSec(e.peakQps)} still rounds up to the same number of servers. Raise daily users and it will.` };

  const d = dominant(s);
  if (d) {
    const small = KEYS.filter((k) => k !== d.key && s.moved[k] !== undefined && s.moved[k]! < d.orders - 0.3);
    const tail = small.length ? ` ${SPEC[small[0]].name} moved it by ${(10 ** s.moved[small[0]]!).toFixed(1)}× at most.` : "";
    return { numbers, takeaway: `Of your changes, ${SPEC[d.key].name.toLowerCase()} moved the answer the most: ${d.orders >= 0.95 ? `${+d.orders.toFixed(1)} order${d.orders >= 1.05 ? "s" : ""} of magnitude` : `${(10 ** d.orders).toFixed(1)}×`}.${tail} Users, actions and object size set the power of ten; peak factor, retention and replicas multiply it. Get the big ones right first, and never drop the small ones.` };
  }
  return { numbers, takeaway: "Change one assumption and watch which numbers move, and by how many powers of ten." };
}

export const CHALLENGES = [
  { id: "guess", text: "Guess the power of ten for all three numbers." },
  { id: "egress", text: "Keep 10M or more daily users and bring peak egress under 100 Gbit/s." },
  { id: "peak", text: "Set 100M daily users and plan from the average. How many peak requests find no server?" },
  { id: "replicas", text: "Forget the replicas. When do the drives fill up?" },
] as const;
export type ChallengeId = (typeof CHALLENGES)[number]["id"];

export function challengeDone(s: State, id: ChallengeId): boolean {
  switch (id) {
    case "guess":
      return allGuessed(s);
    case "egress":
      return s.a.users >= 1e7 && estimate(s.a).egressPeak < 1e11;
    case "peak":
      return s.forgetPeak && s.a.users === 1e8;
    case "replicas":
      return s.forgetReplicas;
  }
}
