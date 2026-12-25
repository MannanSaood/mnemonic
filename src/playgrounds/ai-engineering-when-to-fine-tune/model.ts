// After this, the reader can answer: which means fits which gap, what happens to each when a fact
// changes or the model is retired, and when is the upkeep of a tuned model worth it?
// The rules are simple and stated here: a prompt fails when there are too many facts or a habit
// that words cannot teach; a lookup helps only with facts; training keeps the facts of its day.

export type Means = "prompt" | "lookup" | "tuned";
export const MEANS: Record<Means, string> = { prompt: "Prompt", lookup: "Lookup", tuned: "Tuned model" };
export interface Job { id: string; title: string; detail: string; facts: boolean; many: boolean; habit: boolean }
export const JOBS: Job[] = [
  { id: "prices", title: "Delivery prices for 900 places", detail: "They change now and then.", facts: true, many: true, habit: false },
  { id: "hours", title: "Opening hours of one shop", detail: "Seven short lines.", facts: true, many: false, habit: false },
  { id: "tone", title: "Friendly replies", detail: "Three good examples show it.", facts: false, many: false, habit: false },
  { id: "codes", title: "Sort tickets into 60 of our codes", detail: "The best prompt misses a fifth. 8,000 sorted tickets exist.", facts: false, many: false, habit: true },
  { id: "fields", title: "Fill four fixed fields", detail: "Name, date, amount, city.", facts: false, many: false, habit: false },
  { id: "small", title: "Summaries on a very small model", detail: "Millions of calls. 5,000 good summaries exist.", facts: false, many: false, habit: true },
];
export type Moment = "start" | "fact" | "retired";
export type Verdict = "works" | "weak" | "wrong";
export function verdict(j: Job, m: Means, at: Moment): Verdict {
  if (m === "prompt") return j.many || j.habit ? "weak" : "works";
  if (m === "lookup") return j.facts ? "works" : "weak";
  return j.facts && at !== "start" ? "wrong" : "works";
}
export function reason(j: Job, m: Means, at: Moment): string {
  if (m === "prompt") return j.many ? "900 prices are too much for every prompt." : j.habit ? "Words do not get the habit across." : at === "fact" && j.facts ? "Somebody edits a line of the prompt." : at === "retired" ? "Test the prompt with the new model." : "The rule fits in the prompt.";
  if (m === "lookup") return !j.facts ? "There is no fact to look up." : at === "fact" ? "The next answer uses the new fact." : at === "retired" ? "Test it with the new model." : "The right fact comes with each question.";
  if (at === "start") return j.facts ? "It has learned the facts of today." : j.habit ? "The examples taught the habit." : "It works. A prompt would have done, too.";
  if (j.facts) return at === "fact" ? "It says the old fact, and sounds sure." : "Trained again, and out of date with the next change.";
  return at === "fact" ? "No fact involved, nothing to do." : "The trained part does not fit the new model. Train and test again.";
}
/** Hours of work, invented: to set up, for each change of a fact, for each new base model. */
export const HOURS: Record<Means, [number, number, number]> = { prompt: [4, 1, 2], lookup: [40, 0.25, 4], tuned: [60, 12, 20] };
export const hours = (j: Job, m: Means, perMonth: number, models: number) => { const [a, b, c] = HOURS[m]; return a + (j.facts ? b * perMonth * 6 : 0) + c * models; };
/** The cheapest means that still works after both events. */
export function best(j: Job, perMonth: number, models: number): Means {
  return (Object.keys(MEANS) as Means[]).filter((m) => verdict(j, m, "retired") === "works").sort((a, b) => hours(j, a, perMonth, models) - hours(j, b, perMonth, models))[0];
}

export interface State { picks: Record<string, Means | undefined>; at: Moment; perMonth: number; models: number; prediction: string | null }
export type Action = { type: "predict"; value: string } | { type: "pick"; job: string; means: Means } | { type: "all"; means: Means } | { type: "at"; value: Moment } | { type: "perMonth" | "models"; value: number } | { type: "reset" };
export const init = (): State => ({ picks: {}, at: "start", perMonth: 2, models: 1, prediction: null });
export const complete = (s: State) => JOBS.every((j) => s.picks[j.id]);
const clamp = (v: number, hi: number) => Number.isFinite(v) ? Math.min(hi, Math.max(0, v)) : 0;
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.at === "start" ? { ...s, prediction: a.value } : s;
    case "pick": return { ...s, picks: { ...s.picks, [a.job]: a.means } };
    case "all": return { ...s, picks: Object.fromEntries(JOBS.map((j) => [j.id, a.means])) };
    case "at": return complete(s) ? { ...s, at: a.value } : s;
    case "perMonth": return { ...s, perMonth: clamp(a.value, 200) };
    case "models": return { ...s, models: clamp(a.value, 6) };
    case "reset": return init();
  }
}
