// After this, the reader can answer: why does a restart page someone when the counters are added
// before the rate is taken, and what does a longer hold time cost when the outage is real?
// Four pods each keep a counter of failed payments that starts again from zero with the process.
// The reader's rule is run over two hours of those counters, read every 30 seconds.

export const PODS = 4;
export const STEP = 0.5; // minutes between two readings
export const LENGTH = 120; // minutes on the chart
const WARM = 15; // minutes of readings before the chart starts, so every window is full
export const LIMIT = 5; // failed payments a second
export const NORMAL = 0.8; // failed payments a second when all is well, over all pods
export const START = 40000; // failed payments each pod has counted since it started
export const DEPLOY_AT = 20;
export const BLIP_AT = 50;
export const BLIP = { minutes: 2, rate: 20 };
export const OUTAGE_AT = 80;
export const OUTAGE_RATE = 15;

export const WINDOWS = [1, 5, 15] as const;
export const HOLDS = [0, 2, 5, 15] as const;
export const OUTAGES = [4, 20, 40] as const;

export type Order = "sum-first" | "rate-first";
export interface Rule { order: Order; window: number; hold: number }
export interface Day { deploy: boolean; blip: boolean; outage: number }

/** Failed payments a second over all pods in the half minute that ends at minute t. */
export function failing(day: Day, t: number): number {
  if (day.blip && t > BLIP_AT && t <= BLIP_AT + BLIP.minutes) return BLIP.rate;
  if (t > OUTAGE_AT && t <= OUTAGE_AT + day.outage) {
    // every fourth minute the backend recovers for a moment, as real outages often do
    return (t - OUTAGE_AT - STEP) % 4 >= 3 ? NORMAL : OUTAGE_RATE;
  }
  return NORMAL;
}

/** The counter of each pod at every reading. */
export function counters(day: Day): number[][] {
  const pods = Array.from({ length: PODS }, () => [START]);
  for (let t = -WARM + STEP; t <= LENGTH; t += STEP) {
    const more = (failing(day, t) * STEP * 60) / PODS;
    pods.forEach((p, i) => {
      const restarted = day.deploy && t === DEPLOY_AT + i * 2;
      p.push((restarted ? 0 : p[p.length - 1]) + more);
    });
  }
  return pods;
}

/** Growth per second over the last `window` minutes. A drop is read as a restart from zero. */
export function rate(series: number[], at: number, window: number): number {
  let grown = 0;
  for (let i = at - window / STEP + 1; i <= at; i++) {
    const d = series[i] - series[i - 1];
    grown += d < 0 ? series[i] : d;
  }
  return grown / (window * 60);
}

export interface Page { from: number; to: number; needed: boolean }
export interface Result {
  /** What the rule computes, one value per reading from minute 0. */
  values: number[];
  /** True while the limit is exceeded and the hold time has not passed. */
  waiting: boolean[];
  firing: boolean[];
  pages: Page[];
  needless: number;
  /** Minutes from the start of the outage to the page, or null when nobody was told. */
  toldAfter: number | null;
  /** Payments the outage failed before the page (or in total, when nobody was told). */
  lost: number;
  peak: number;
}

export function run(rule: Rule, day: Day): Result {
  const pods = counters(day);
  const total = pods[0].map((_, i) => pods.reduce((a, p) => a + p[i], 0));
  const first = WARM / STEP;
  const values: number[] = [], waiting: boolean[] = [], firing: boolean[] = [], pages: Page[] = [];
  let since: number | null = null;
  for (let i = first; i < total.length; i++) {
    const t = (i - first) * STEP;
    const v = rule.order === "sum-first" ? rate(total, i, rule.window) : pods.reduce((a, p) => a + rate(p, i, rule.window), 0);
    since = v > LIMIT ? since ?? t : null;
    const fires = since !== null && t - since >= rule.hold;
    if (fires) {
      if (firing[firing.length - 1]) pages[pages.length - 1].to = t;
      else pages.push({ from: t, to: t, needed: t > OUTAGE_AT && t <= OUTAGE_AT + day.outage + rule.window });
    }
    values.push(v); waiting.push(since !== null && !fires); firing.push(fires);
  }
  const hit = pages.find((p) => p.needed);
  const toldAfter = hit ? hit.from - OUTAGE_AT : null;
  let lost = 0;
  for (let t = OUTAGE_AT + STEP; t <= OUTAGE_AT + Math.min(day.outage, toldAfter ?? day.outage); t += STEP) lost += (failing(day, t) - NORMAL) * STEP * 60;
  return { values, waiting, firing, pages, needless: pages.filter((p) => !p.needed).length, toldAfter, lost: Math.round(lost), peak: Math.max(...values) };
}

export interface State { rule: Rule; day: Day; prediction: string | null; started: boolean; seen: { rule: Rule; day: Day }[] }
export type Action =
  | { type: "predict"; value: string }
  | { type: "start" }
  | { type: "rule"; patch: Partial<Rule> }
  | { type: "day"; patch: Partial<Day> }
  | { type: "reset" };

export const init = (): State => ({
  rule: { order: "sum-first", window: 5, hold: 0 },
  day: { deploy: true, blip: true, outage: 20 },
  prediction: null, started: false, seen: [],
});

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.started ? s : { ...s, prediction: a.value };
    case "start": return { ...s, started: true, seen: [{ rule: s.rule, day: s.day }] };
    case "rule": case "day": {
      if (!s.started) return s;
      const next = a.type === "rule" ? { rule: { ...s.rule, ...a.patch }, day: s.day } : { rule: s.rule, day: { ...s.day, ...a.patch } };
      return { ...s, ...next, seen: [...s.seen, next] };
    }
    case "reset": return init();
  }
}

export const CHALLENGES = [
  { id: "hide", text: "Keep “add, then rate” and silence the deploy with hold time alone. Look at what the outage costs then." },
  { id: "good", text: "With everything switched on, get exactly one page, within 7 minutes of a 20-minute outage." },
  { id: "flap", text: "Miss a 20-minute outage completely, using a 1-minute window." },
] as const;

export function challengeDone(s: State, id: (typeof CHALLENGES)[number]["id"]): boolean {
  return s.seen.some(({ rule, day }) => {
    const r = run(rule, day);
    if (id === "hide") return rule.order === "sum-first" && day.deploy && r.needless === 0;
    if (id === "good") return day.deploy && day.blip && day.outage === 20 && r.pages.length === 1 && r.toldAfter !== null && r.toldAfter <= 7;
    return rule.window === 1 && day.outage === 20 && r.toldAfter === null;
  });
}

const s = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
export const minutes = (n: number) => `${n % 1 ? n.toFixed(1) : n} min`;
export const num = (n: number) => Math.round(n).toLocaleString("en");

export function takeaway(rule: Rule, day: Day): string {
  const mine = run(rule, day), other = run({ ...rule, order: "rate-first" }, day);
  if (rule.order === "sum-first" && day.deploy) {
    if (mine.needless > other.needless) return `The deploy failed no payments, and your rule saw ${num(mine.peak)} failures a second. Take the rate of each pod first and that spike is gone, because each pod's restart is then visible as a restart.`;
    return `The hold time hides the false spike, and the price shows in the outage: ${mine.toldAfter === null ? "nobody was told" : `the page came after ${minutes(mine.toldAfter)}`}. Fix the order of the sum and the rate, then choose the hold time for real blips only.`;
  }
  if (mine.toldAfter === null) return rule.window === 1 && day.outage > 4 ? "The outage lets up for a minute now and then. With a window that short the value drops below the limit each time and the hold time starts again, so it never runs out. A longer window smooths over the gaps." : `Nobody was told about an outage of ${day.outage} minutes. The problem was over before the rule had waited long enough.`;
  if (mine.needless > 0) return `One page was for a blip that ended by itself. A short hold time filters it. Each minute you add also delays the page you want.`;
  if (mine.toldAfter >= day.outage) return `The page came after ${minutes(mine.toldAfter)}, when the outage of ${day.outage} minutes was already over. A window and a hold time decide the shortest problem a rule can catch in time.`;
  if (mine.toldAfter > 7) return `No needless pages, and the outage ran for ${minutes(mine.toldAfter)} before anyone knew. Try a shorter hold time or window and see whether the blip really comes back.`;
  if (mine.pages.length > 1) return `${mine.pages.length} pages for one outage. The value drops below the limit whenever the outage lets up for a minute. A longer window smooths over the gaps.`;
  return `One page, for the outage, after ${minutes(mine.toldAfter)}.${day.deploy ? " Taking each pod's rate first keeps the deploy quiet, and that costs no time." : ""}${day.blip ? " Your window and hold time keep the blip quiet, and those cost minutes." : ""}`;
}
export const verdict = (r: Result) => `${s(r.pages.length, "page")}, ${r.needless === 0 ? "none" : r.needless} of them needless. ${r.toldAfter === null ? "Nobody was told about the outage" : `Told about the outage after ${minutes(r.toldAfter)}`}, ${num(r.lost)} payments failed ${r.toldAfter === null ? "in it" : "by then"}.`;
