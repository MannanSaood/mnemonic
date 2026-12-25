// After this, the reader can answer: six teams want live data, so who needs it? (The one whose
// program acts at once and loses money by the minute. The others are served by a run every ten
// minutes or every night, since nobody would act sooner.)
//
// Euros are for one month. The figures are assumptions, and the reader can change those that matter.

export type Speed = "day" | "ten" | "sec";
export type Actor = "program" | "hour" | "morning" | "week" | "month";
export const SPEEDS: Speed[] = ["day", "ten", "sec"];
export const DELAY: Record<Speed, number> = { day: 24, ten: 1 / 6, sec: 0 };
/** Hours until this actor would do something, even if the data were perfectly fresh. */
export const ACTS: Record<Actor, number> = { program: 0, hour: 1, morning: 24, week: 168, month: 720 };
export const USES = [
  { id: "cards", name: "Block stolen cards", loss: 60000, actor: "program" as Actor },
  { id: "stock", name: "Hide sold-out products", loss: 6000, actor: "program" as Actor },
  { id: "staff", name: "Call in support staff", loss: 500, actor: "hour" as Actor },
  { id: "ads", name: "Set the budget for ads", loss: 800, actor: "morning" as Actor },
  { id: "report", name: "Report for management", loss: 300, actor: "week" as Actor },
  { id: "bills", name: "Monthly invoices", loss: 300, actor: "month" as Actor },
];
export interface Row { speed: Speed; actor: Actor }
export interface State { rows: Row[]; sec: number; ran: boolean; guess: string | null }
export type Action =
  | { type: "guess"; value: string } | { type: "run" } | { type: "speed"; use: number; value: Speed } | { type: "actor"; use: number; value: Actor }
  | { type: "all"; value: Speed } | { type: "sec"; value: number } | { type: "reset" };
export const init = (): State => ({ rows: USES.map((u) => ({ speed: "day", actor: u.actor })), sec: 4000, ran: false, guess: null });

export const price = (s: State, speed: Speed) => (speed === "sec" ? s.sec : speed === "ten" ? 400 : 100);
export const lost = (use: number, actor: Actor, speed: Speed) => Math.round(Math.max(0, DELAY[speed] - ACTS[actor]) * USES[use].loss);
export const cost = (s: State, use: number, speed: Speed = s.rows[use].speed) => price(s, speed) + lost(use, s.rows[use].actor, speed);
/** The cheapest speed. The slower one wins a tie. */
export const best = (s: State, use: number): Speed => SPEEDS.reduce((b, x) => (cost(s, use, x) < cost(s, use, b) ? x : b));
export interface Sum { running: number; delay: number; total: number }
export function sum(s: State, pick: (use: number) => Speed = (i) => s.rows[i].speed): Sum {
  let running = 0, delay = 0;
  s.rows.forEach((r, i) => { running += price(s, pick(i)); delay += lost(i, r.actor, pick(i)); });
  return { running, delay, total: running + delay };
}
const put = (s: State, i: number, row: Partial<Row>): State => ({ ...s, rows: s.rows.map((r, j) => (j === i ? { ...r, ...row } : r)) });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.ran ? s : { ...s, guess: a.value };
    case "run": return { ...s, ran: true, rows: s.rows.map((r) => ({ ...r, speed: "sec" })) };
    case "speed": return USES[a.use] ? put(s, a.use, { speed: a.value }) : s;
    case "actor": return USES[a.use] ? put(s, a.use, { actor: a.value }) : s;
    case "all": return { ...s, rows: s.rows.map((r) => ({ ...r, speed: a.value })) };
    case "sec": return { ...s, sec: Math.min(8000, Math.max(200, Math.round(a.value / 200) * 200)) };
    case "reset": return init();
  }
}
export const euro = (n: number) => `€${Math.round(n).toLocaleString("en")}`;
