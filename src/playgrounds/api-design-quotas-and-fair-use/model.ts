// After this, the reader can answer: what must a refusal say, and why does the client add a random wait?
export const CLIENTS = 30, BUDGET = 10, WINDOW = 10, BIG = 8;
/** These programs ask for a report, which is eight times the work of a single order. */
export const REPORTS = [4, 11, 20];
export type Wait = "second" | "double" | "told";
export interface State { wait: Wait; random: boolean; cost: boolean; ran: boolean; prediction: string | null }
export type Action =
  | { type: "predict"; value: string }
  | { type: "wait"; value: Wait }
  | { type: "random" }
  | { type: "cost" }
  | { type: "run" }
  | { type: "reset" };
export const init = (): State => ({ wait: "second", random: false, cost: false, ran: false, prediction: null });

export interface Second { ok: number; refused: number; work: number }
export interface Result { seconds: Second[]; requests: number; refused: number; done: number; crowd: number; hardest: number }
/** The same "random" number for the same program and try, so a run can be compared with the next. */
const luck = (client: number, tries: number) => { const x = Math.sin(client * 12.9898 + tries * 78.233) * 43758.5453; return x - Math.floor(x); };

export function result(s: State): Result {
  const next = Array.from({ length: CLIENTS }, () => 0), tries = next.map(() => 0);
  const finished = new Set<number>();
  const seconds: Second[] = [], work: number[] = [];
  let left = BUDGET;
  for (let t = 0; finished.size < CLIENTS && t < 400; t++) {
    if (t % WINDOW === 0) left = BUDGET;
    const now: Second = { ok: 0, refused: 0, work: 0 };
    for (let c = 0; c < CLIENTS; c++) {
      if (finished.has(c) || next[c] !== t) continue;
      const real = REPORTS.includes(c) ? BIG : 1, price = s.cost ? real : 1;
      if (price <= left) { left -= price; now.ok++; now.work += real; finished.add(c); continue; }
      now.refused++;
      const until = WINDOW - (t % WINDOW);
      const base = s.wait === "second" ? 1 : s.wait === "double" ? 2 ** tries[c] : until;
      tries[c]++;
      next[c] = t + base + (s.random ? Math.floor(luck(c, tries[c]) * Math.max(base, 2)) : 0);
    }
    seconds.push(now);
    work[Math.floor(t / WINDOW)] = (work[Math.floor(t / WINDOW)] ?? 0) + now.work;
  }
  const refused = seconds.reduce((n, x) => n + x.refused, 0);
  return {
    seconds, refused, requests: refused + finished.size, done: seconds.length - 1,
    crowd: Math.max(0, ...seconds.slice(1).map((x) => x.ok + x.refused)), hardest: Math.max(...work),
  };
}
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return { ...s, prediction: a.value };
    case "wait": return { ...s, wait: a.value };
    case "random": return { ...s, random: !s.random };
    case "cost": return { ...s, cost: !s.cost };
    case "run": return { ...s, ran: true };
    case "reset": return init();
  }
}
