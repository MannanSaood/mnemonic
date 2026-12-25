// After this, the reader can answer: why does a slow server pile up a queue when requests go
// round in turn, and why does "fewest in flight" fall for a server that fails at once?
// Four servers, 10 seconds, 240 requests a second. A server works on 4 requests at a time and
// takes about 40 ms for each, so it can finish 100 a second. The balancer knows only what it
// sent and what came back.

export const NAMES = ["A", "B", "C", "D"] as const;
export const RATE = 240;
export const SECONDS = 10;
export const FAULT_AT_MS = 1000;
export const WORKERS = 4;
export const WORK_MS = 40;
export const SLOW_FACTOR = 6;
export const FAIL_MS = 2;
export const EJECT_AFTER = 5;
export const EJECT_MS = 5000;
export const SAMPLE_MS = 100;

export type Rule = "turn" | "fewest" | "two";
export type Fault = "slow" | "broken" | "none";
export const RULES: Record<Rule, string> = { turn: "In turn", fewest: "Fewest in flight", two: "Best of two" };
export const FAULTS: Record<Fault, string> = { slow: "Slow disk", broken: "Fails at once", none: "Healthy" };

export interface Config { rule: Rule; fault: Fault; eject: boolean }
export interface Server { sent: number; errors: number; samples: number[]; ejected: boolean[] }
export interface Run { config: Config; servers: Server[]; sent: number; errors: number; p50: number; p99: number; unfinished: number }

function rng(seed: number) {
  let a = seed;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const kept = new Map<string, Run>();
export function simulate(c: Config): Run {
  const key = `${c.rule}/${c.fault}/${c.eject}`;
  const run = kept.get(key) ?? compute(c);
  kept.set(key, run);
  return run;
}

function compute(config: Config): Run {
  const work = rng(3), draw = rng(11), end = SECONDS * 1000;
  const servers = NAMES.map(() => ({ sent: 0, errors: 0, samples: [] as number[], ejected: [] as boolean[], queue: [] as { born: number; work: number }[], busy: [] as { born: number; done: number; ok: boolean }[], fails: 0, backAt: 0 }));
  const inFlight = (i: number) => servers[i].queue.length + servers[i].busy.length;
  const took: number[] = [];
  let turn = 0, due = 0, sent = 0;

  const pick = (now: number): number => {
    let up = servers.map((_, i) => i);
    if (config.eject) up = up.filter((i) => now >= servers[i].backAt);
    if (config.rule === "turn") return up[turn++ % up.length];
    if (config.rule === "two") {
      const a = up[Math.floor(draw() * up.length)], b = up[Math.floor(draw() * up.length)];
      return inFlight(b) < inFlight(a) ? b : a;
    }
    const least = Math.min(...up.map(inFlight));
    const ties = up.filter((i) => inFlight(i) === least);
    return ties[Math.floor(draw() * ties.length)];
  };

  for (let now = 0; now < end; now++) {
    const bad = now >= FAULT_AT_MS ? config.fault : "none";
    servers.forEach((s) => {
      for (const r of s.busy.filter((x) => x.done <= now)) {
        if (r.ok) { s.fails = 0; took.push(now - r.born); }
        else {
          s.errors++;
          if (++s.fails >= EJECT_AFTER) s.backAt = now + EJECT_MS;
        }
      }
      s.busy = s.busy.filter((x) => x.done > now);
    });
    for (due += RATE / 1000; due >= 1; due--) {
      const s = servers[pick(now)];
      s.sent++; sent++;
      s.queue.push({ born: now, work: WORK_MS * (0.5 + work()) });
    }
    servers.forEach((s, i) => {
      const fault = i === 3 ? bad : "none";
      while (s.busy.length < WORKERS && s.queue.length) {
        const r = s.queue.shift()!;
        const ms = fault === "broken" ? FAIL_MS : fault === "slow" ? r.work * SLOW_FACTOR : r.work;
        s.busy.push({ born: r.born, done: now + Math.ceil(ms), ok: fault !== "broken" });
      }
      if (now % SAMPLE_MS === 0) { s.samples.push(s.queue.length + s.busy.length); s.ejected.push(now < s.backAt); }
    });
  }
  // A request still waiting at the end has already waited this long.
  const left = servers.flatMap((s) => [...s.queue, ...s.busy]).map((r) => end - r.born);
  const all = [...took, ...left].sort((a, b) => a - b);
  const at = (q: number) => all[Math.min(all.length - 1, Math.floor(all.length * q))];
  return {
    config, sent, unfinished: left.length, p50: at(0.5), p99: at(0.99),
    errors: servers.reduce((n, s) => n + s.errors, 0),
    servers: servers.map(({ sent, errors, samples, ejected }) => ({ sent, errors, samples, ejected })),
  };
}

export const share = (r: Run, i: number) => Math.round((r.servers[i].sent / r.sent) * 100);

export interface State { config: Config; started: boolean; prediction: string | null; seen: Config[] }
export type Action = { type: "predict"; value: string } | { type: "start" } | { type: "set"; patch: Partial<Config> } | { type: "reset" };
export const init = (): State => ({ config: { rule: "turn", fault: "slow", eject: false }, started: false, prediction: null, seen: [] });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.started ? s : { ...s, prediction: a.value };
    case "start": return { ...s, started: true, seen: [s.config] };
    case "set": { const config = { ...s.config, ...a.patch }; return { ...s, config, seen: s.started ? [...s.seen, config] : s.seen }; }
    case "reset": return init();
  }
}

export const CHALLENGES = [
  { id: "worse", text: "Find a case where Fewest in flight gives more errors than In turn." },
  { id: "both", text: "Find one setting that copes with the slow disk and with the failing server." },
] as const;
export function challengeDone(s: State, id: (typeof CHALLENGES)[number]["id"]): boolean {
  const saw = (f: (c: Config) => boolean) => s.seen.some(f);
  if (id === "worse") return saw((c) => c.fault === "broken" && c.rule === "fewest" && !c.eject) && saw((c) => c.fault === "broken" && c.rule === "turn" && !c.eject);
  return (["fewest", "two"] as Rule[]).some((r) => saw((c) => c.rule === r && c.eject && c.fault === "slow") && saw((c) => c.rule === r && c.eject && c.fault === "broken"));
}
