// Cores answer cache lookups and count every one. The reader picks the number of cores, the work
// between two counts and where the count is kept, then runs it and asks for the total.
//
// Purpose. After this, the reader can answer: "Why did more cores make a counter slower, and what
// do I pay for the fix?" A shared counter is one cache line that only one core can have at a time.
// A slot per core lets each keep its line, and the total is then added up while the counting goes on.
//
// Costs in ns, round figures chosen for the model: an add on a line this core already has, and an
// add on a line that another core had last. A line serves one core after the other.

export const OWN_NS = 5;
export const FETCH_NS = 50;
export const CORES = [1, 2, 4, 8, 16, 32] as const;
export const WORK = [20, 200, 2000] as const;
export type Cores = (typeof CORES)[number];
export type Work = (typeof WORK)[number];
export type Place = "one" | "four" | "core";
export const PLACES: Place[] = ["one", "four", "core"];
export const PLACE_NAMES: Record<Place, string> = { one: "one counter", four: "4 slots", core: "a slot per core" };
export const RUN_NS = 20_000;
/** The reader of the total starts here and visits one slot after the other. */
export const ASK_AT = 10_000;
/** The part of the run that the timeline shows. */
export const SHOW_NS = 600;

export type Kind = "work" | "wait" | "add";
export interface Span { core: number; from: number; to: number; kind: Kind }
export interface Total { /** real count when the question came */ asked: number; reported: number; /** real count when the answer was ready */ ready: number; ns: number }
export interface Run { /** counts per second, in millions */ rate: number; /** part of the cores' time spent waiting for a line */ waiting: number; adds: number; spans: Span[]; total: Total }

export const slotCount = (p: Place, cores: number) => (p === "one" ? 1 : p === "four" ? 4 : cores);

const READER = -1;
const played = new Map<string, Run>();
export function simulate(cores: number, work: number, place: Place): Run {
  const key = `${cores}/${work}/${place}`;
  const run = played.get(key) ?? play(cores, work, slotCount(place, cores));
  played.set(key, run);
  return run;
}

/** Takes the next arrival at a line in order of time, so each line serves its line-up first come, first served. */
function play(cores: number, work: number, slots: number): Run {
  const free = Array<number>(slots).fill(0), last = Array.from({ length: slots }, (_, s) => (s < cores ? s : null) as number | null);
  /** when each core wants to add next */ const want = Array.from({ length: cores }, (_, c) => work + c * 7);
  const spans: Span[] = want.map((t, core) => ({ core, from: 0, to: Math.min(t, SHOW_NS), kind: "work" }));
  const times: number[] = [];
  const seen = Array<number>(slots).fill(0);
  let waited = 0, reported = 0, at = 0, ask = ASK_AT;
  const show = (core: number, from: number, to: number, kind: Kind) => { if (from < SHOW_NS && to > from) spans.push({ core, from, to: Math.min(to, SHOW_NS), kind }); };
  for (;;) {
    let c = READER, t = at < slots ? ask : Infinity;
    for (let i = 0; i < cores; i++) if (want[i] < t) { t = want[i]; c = i; }
    if (t >= RUN_NS && at >= slots) break;
    const s = c === READER ? at : c % slots;
    const start = Math.max(t, free[s]);
    const end = start + (last[s] === c ? OWN_NS : FETCH_NS);
    free[s] = end;
    last[s] = c;
    if (c === READER) { reported += seen[s]; at++; ask = end; continue; }
    seen[s]++;
    times.push(end);
    if (end <= RUN_NS) waited += start - t + (end - start - OWN_NS);
    show(c, t, start, "wait");
    show(c, start, end, "add");
    show(c, end, end + work, "work");
    want[c] = end + work;
  }
  const adds = times.filter((t) => t <= RUN_NS).length;
  const by = (t: number) => times.filter((x) => x <= t).length;
  return {
    rate: (adds / RUN_NS) * 1000, waiting: waited / (cores * RUN_NS), adds, spans,
    total: { asked: by(ASK_AT), reported, ready: by(ask), ns: ask - ASK_AT },
  };
}

/* ---------------- the playground ---------------- */

export type Guess = "300" | "40" | "20";
export const ANSWER: Guess = "20";
export interface Settings { cores: Cores; work: Work; place: Place }
export interface State extends Settings { guess: Guess | null; tried: Settings[]; asked: boolean }
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "cores"; cores: Cores }
  | { type: "work"; work: Work }
  | { type: "place"; place: Place }
  | { type: "run" }
  | { type: "ask" }
  | { type: "reset" };

export const MAX_TRIED = 8;
export const init = (): State => ({ cores: 1, work: 20, place: "one", guess: null, tried: [], asked: false });
export const same = (a: Settings, b: Settings) => a.cores === b.cores && a.work === b.work && a.place === b.place;
export const isRun = (s: State) => s.tried.some((t) => same(t, s));

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "cores": return { ...s, cores: a.cores, asked: false };
    case "work": return { ...s, work: a.work, asked: false };
    case "place": return { ...s, place: a.place, asked: false };
    case "run": return isRun(s) ? s : { ...s, tried: [...s.tried, { cores: s.cores, work: s.work, place: s.place }].slice(-MAX_TRIED) };
    case "ask": return isRun(s) ? { ...s, asked: true } : s;
    case "reset": return init();
  }
}

/** The answer shows once 8 cores have shared one counter with short work. */
export const revealed = (s: State) => s.tried.some((t) => t.cores === 8 && t.place === "one" && t.work === 20);
export const run = (s: Settings) => simulate(s.cores, s.work, s.place);

export function verdict(s: Settings): { good: boolean; text: string } {
  const r = run(s), one = simulate(1, s.work, "one").rate, w = Math.round(r.waiting * 100);
  if (s.cores === 1) return { good: true, text: `One core counts ${r.rate.toFixed(0)} million a second. It keeps the line, so an add takes ${OWN_NS} ns.` };
  const times = r.rate / one;
  if (times < 1) return { good: false, text: `${s.cores} cores together count ${r.rate.toFixed(0)} million a second. One core alone counts ${one.toFixed(0)}. The cores spend ${w}% of their time waiting for the line.` };
  const good = w < 15;
  return { good, text: `${s.cores} cores count ${r.rate.toFixed(0)} million a second, ${times.toFixed(1)} times as many as one core. ${good ? "They hardly wait" : "They wait"} for a line: ${w}% of their time.` };
}
