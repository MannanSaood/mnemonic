// After this, the reader can answer: why does a postmortem that stops at "someone typed the wrong
// command" change nothing, and which kinds of action help when the next incident is not the same?
// Deterministic. Three later incidents are replayed against the actions the reader approved. All
// durations are assumptions, and the view states them.

export const BUDGET = 4; // engineer-days the team can spend after this incident
export const DETECT_SUPPORT = 50; // minutes until customers complain
export const DETECT_ALERT = 5;
export const REBUILD = 90; // minutes to rebuild a purged queue from the ledger
export const PUT_BACK = 10; // minutes to move held messages back
export const ROLLBACK = 15;

export type WhyId = "possible" | "right" | "bad" | "late";
export type ActionId = "retrain" | "warning" | "access" | "prompt" | "hold" | "alert";
export const WHYS: { id: WhyId; ask: string; found: string; opens: ActionId }[] = [
  { id: "possible", ask: "Why was it possible?", found: "Every engineer and every script holds write access to production all day, needed or not.", opens: "access" },
  { id: "right", ask: "Why did it look right?", found: "The tool takes the environment from a saved setting. The staging and production sessions looked identical.", opens: "prompt" },
  { id: "bad", ask: "Why did it do so much harm?", found: "Purge deletes at once. 3,000 payouts had to be rebuilt from the ledger by hand.", opens: "hold" },
  { id: "late", ask: "Why did nobody notice for 50 minutes?", found: "No alert watches how many payouts go out. Support heard it from customers.", opens: "alert" },
];
export const ACTIONS: { id: ActionId; label: string; days: number }[] = [
  { id: "retrain", label: "Retrain Priya", days: 0.5 },
  { id: "warning", label: "Add \"be careful\" to the runbook", days: 0.5 },
  { id: "access", label: "No standing write access: request it per task", days: 3 },
  { id: "prompt", label: "Show the target and make people type its name", days: 1 },
  { id: "hold", label: "Purge moves messages aside for 24 hours", days: 2 },
  { id: "alert", label: "Page when payouts stop going out", days: 1 },
];
export const ALWAYS: ActionId[] = ["retrain", "warning"]; // all that the first story offers

export type Who = "marc" | "priya";
export type IncidentId = "terminal" | "script" | "worker";
export const INCIDENTS: { id: IncidentId; when: string; what: string }[] = [
  { id: "terminal", when: "3 weeks later, 02:10", what: "types purge in the wrong terminal" },
  { id: "script", when: "2 months later", what: "A cleanup script runs with the wrong environment and purges production" },
  { id: "worker", when: "4 months later", what: "A release marks payouts as done without sending them. Nobody purges anything" },
];

export interface Outcome { id: IncidentId; prevented: boolean; detect: number; repair: number; minutes: number; helped: ActionId[] }

export function replay(id: IncidentId, chosen: ActionId[], who: Who): Outcome {
  const has = (a: ActionId) => chosen.includes(a);
  const stoppedBy: ActionId[] = [];
  if (id !== "worker" && has("access")) stoppedBy.push("access"); // the session, or the script, has no right to write
  if (id === "terminal" && has("prompt")) stoppedBy.push("prompt"); // a script passes the name by itself
  if (id === "terminal" && who === "priya" && has("retrain")) stoppedBy.push("retrain");
  if (stoppedBy.length) return { id, prevented: true, detect: 0, repair: 0, minutes: 0, helped: stoppedBy };
  const detect = has("alert") ? DETECT_ALERT : DETECT_SUPPORT;
  const purge = id !== "worker";
  const repair = !purge ? ROLLBACK : has("hold") ? PUT_BACK : REBUILD;
  const helped: ActionId[] = [];
  if (has("alert")) helped.push("alert");
  if (purge && has("hold")) helped.push("hold");
  return { id, prevented: false, detect, repair, minutes: detect + repair, helped };
}
export const replayAll = (chosen: ActionId[], who: Who) => INCIDENTS.map((i) => replay(i.id, chosen, who));
export const total = (o: Outcome[]) => o.reduce((a, x) => a + x.minutes, 0);
export const BASELINE = total(replayAll([], "marc"));
export const daysOf = (chosen: ActionId[]) => ACTIONS.filter((a) => chosen.includes(a.id)).reduce((n, a) => n + a.days, 0);

export interface Run { id: number; chosen: ActionId[]; who: Who; outcomes: Outcome[]; minutes: number; days: number }
export interface State { asked: WhyId[]; chosen: ActionId[]; who: Who; prediction: string | null; runs: Run[] }
export type Action =
  | { type: "predict"; value: string }
  | { type: "ask"; why: WhyId }
  | { type: "toggle"; action: ActionId }
  | { type: "who"; who: Who }
  | { type: "replay" }
  | { type: "reset" };

export const init = (): State => ({ asked: [], chosen: ["retrain", "warning"], who: "marc", prediction: null, runs: [] });
export const isOpen = (s: State, a: ActionId) => ALWAYS.includes(a) || WHYS.some((w) => w.opens === a && s.asked.includes(w.id));
export const fits = (s: State, a: ActionId) => s.chosen.includes(a) || daysOf([...s.chosen, a]) <= BUDGET;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.runs.length ? s : { ...s, prediction: a.value };
    case "ask": return s.asked.includes(a.why) ? s : { ...s, asked: [...s.asked, a.why] };
    case "toggle":
      if (!isOpen(s, a.action) || !fits(s, a.action)) return s;
      return { ...s, chosen: s.chosen.includes(a.action) ? s.chosen.filter((x) => x !== a.action) : [...s.chosen, a.action] };
    case "who": return { ...s, who: a.who };
    case "replay": {
      const outcomes = replayAll(s.chosen, s.who);
      const run: Run = { id: (s.runs[0]?.id ?? 0) + 1, chosen: s.chosen, who: s.who, outcomes, minutes: total(outcomes), days: daysOf(s.chosen) };
      return { ...s, runs: [run, ...s.runs].slice(0, 6) };
    }
    case "reset": return init();
  }
}
