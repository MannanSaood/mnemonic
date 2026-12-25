// Purpose: after this, the reader can answer: "Our retry passes every test. How do I find out if a
// customer can still be charged twice?"
// Core insight: an ordinary test runs one order of events, the friendly one, however often you
// repeat it. Let a seed decide which messages are lost, late or cut off by a crash, check a rule
// after each run, and the bad order turns up. The seed plays it again, event by event.
//
// A small simulator: a shop charges a card at a provider over a network that misbehaves. Time is
// virtual and every choice comes from the seed. Pure functions, tested without a browser.

export type Code = "fresh" | "memory" | "order";
export const CODES: Code[] = ["fresh", "memory", "order"];
export const CODE_LABEL: Record<Code, string> = { fresh: "Send it again", memory: "Again, with a random key", order: "Again, with a key from the order id" };
export type Fault = "lose" | "delay" | "crash";
export const FAULTS: Fault[] = ["lose", "delay", "crash"];
export const FAULT_LABEL: Record<Fault, string> = { lose: "Lose messages", delay: "Delay messages", crash: "Crash the shop" };
const CHANCE: Record<Fault, number> = { lose: 0.1, delay: 0.1, crash: 0.1 };
export const TIMEOUT = 300; // ms until the shop sends again

export type Where = "shop" | "network" | "provider";
export interface Event { at: number; where: Where; text: string; tone?: "bad" | "fault" }
export interface Run { seed: number; events: Event[]; charges: number; ok: boolean; tries: number }

function dice(seed: number) {
  let a = Math.imul(seed, 0x9e3779b1) | 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Plays one payment. The same seed, code and faults always give the same run. */
export function simulate(seed: number, code: Code, faults: Fault[]): Run {
  const roll = dice(seed), events: Event[] = [], seen = new Set<string>();
  const queue: { at: number; n: number; go: () => void }[] = [];
  let now = 0, n = 0, charges = 0, tries = 0, paid = false, life = 0, memoryKey = "";
  const log = (where: Where, text: string, tone?: Event["tone"]) => events.push({ at: Math.round(now), where, text, tone });
  const later = (ms: number, go: () => void) => queue.push({ at: now + ms, n: n++, go });
  const happens = (f: Fault) => { const r = roll(); return faults.includes(f) && r < CHANCE[f]; };
  const send = (what: string, arrive: () => void) => {
    const lost = happens("lose"), late = happens("delay"), ms = 10 + roll() * 30 + (late ? 200 + roll() * 300 : 0);
    if (lost) return later(5, () => log("network", `loses the ${what}`, "fault"));
    if (late) later(5, () => log("network", `delays the ${what} by ${Math.round(ms)} ms`, "fault"));
    later(ms, arrive);
  };
  const provider = (key: string, answer: () => void) => {
    if (seen.has(key)) log("provider", `knows key ${key}, does not charge again`);
    else { seen.add(key); charges++; log("provider", charges === 1 ? "charges the card" : `charges the card AGAIN (${charges} times)`, charges > 1 ? "bad" : undefined); }
    send("answer", answer);
  };
  const attempt = () => {
    if (paid) return;
    tries++;
    const mine = life, key = code === "order" ? "ord_812" : code === "memory" ? (memoryKey ||= `k${Math.floor(roll() * 900 + 100)}`) : `try-${tries}`;
    log("shop", `${tries === 1 ? "sends the charge" : "sends the charge again"}${code === "fresh" ? "" : `, key ${key}`}`);
    send("charge", () => provider(key, () => {
      if (mine !== life || paid) return log("shop", "ignores an answer nobody waits for");
      if (happens("crash")) {
        life++; memoryKey = "";
        log("shop", "gets the answer and crashes before it can save it", "fault");
        return later(100, () => { log("shop", "is back, and the order is still open"); attempt(); });
      }
      paid = true; log("shop", "marks the order as paid");
    }));
    later(TIMEOUT, () => { if (mine === life && !paid) { log("shop", `has waited ${TIMEOUT} ms`); attempt(); } });
  };
  attempt();
  while (queue.length && tries < 40) {
    queue.sort((a, b) => a.at - b.at || a.n - b.n);
    const next = queue.shift()!;
    now = next.at; next.go();
  }
  return { seed, events, charges, ok: paid && charges === 1, tries };
}
export const RUNS = 100;
export function runMany(from: number, code: Code, faults: Fault[]): Run[] {
  return Array.from({ length: RUNS }, (_, i) => simulate(from + i, code, faults));
}

/* ---------------- state ---------------- */

export interface State { code: Code; faults: Fault[]; runs: Run[]; open: number | null; total: number; everFailed: string[]; proven: boolean; replayed: boolean; predict: string | null; revealed: boolean }
export type Action = { type: "code"; code: Code } | { type: "fault"; fault: Fault } | { type: "run" } | { type: "open"; seed: number } | { type: "predict"; value: string } | { type: "reset" };
export const PREDICT_ANSWER = "many";
export const init = (): State => ({ code: "fresh", faults: [], runs: [], open: null, total: 0, everFailed: [], proven: false, replayed: false, predict: null, revealed: false });
export const failures = (runs: Run[]) => runs.filter((r) => !r.ok);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    // The same seeds again under other code: that is what makes the comparison fair.
    case "code": return after({ ...s, code: a.code, runs: s.runs.length ? runMany(s.runs[0].seed, a.code, s.faults) : [] });
    case "fault": { const faults = FAULTS.filter((f) => s.faults.includes(f) !== (f === a.fault)); return { ...s, faults, runs: [], open: null }; }
    case "run": return after({ ...s, runs: runMany((s.runs[0]?.seed ?? 1 - RUNS) + RUNS, s.code, s.faults), total: s.total + RUNS, open: null });
    case "open": return { ...s, open: a.seed, replayed: s.replayed || !!s.runs.find((r) => r.seed === a.seed && !r.ok) };
  }
}
function after(s: State): State {
  if (!s.runs.length) return s;
  const bad = failures(s.runs).length;
  return {
    ...s, revealed: s.revealed || (s.code === "fresh" && s.faults.length > 0), everFailed: bad ? [...new Set([...s.everFailed, s.code])] : s.everFailed,
    proven: s.proven || (s.code === "order" && s.faults.length === FAULTS.length && bad === 0),
  };
}
export const CHALLENGES = [
  { id: "replay", text: "Find a run that charges twice, and play it event by event." },
  { id: "memory", text: "Break the version with a random key." },
  { id: "proven", text: "Get 100 clean runs with all three faults on." },
] as const;
export const challengeDone = (s: State, id: (typeof CHALLENGES)[number]["id"]) => (id === "replay" ? s.replayed : id === "memory" ? s.everFailed.includes("memory") : s.proven);
