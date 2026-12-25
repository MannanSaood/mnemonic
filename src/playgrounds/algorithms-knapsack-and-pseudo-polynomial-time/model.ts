// Pack the maintenance window: choose the most valuable jobs that fit, then change the unit of a number.
//
// After this, the reader can answer: why does a knapsack table grow 60,000 times when only the unit of
// the window changes, and what can be done when a number in the input is large?
//
// The best value for every possible window forms a staircase with few steps. A table by time cuts it
// into one column per time unit, so its size follows the size of the number. A table by value has one
// column per value unit and does not see the clock at all. When both numbers are large, rounding the
// value makes one of them small again and loses a bounded amount.
// Plain state + a pure step function, so it can be tested without a browser.

export interface Job { name: string; minutes: number; cents: number }
export const JOBS: readonly Job[] = [
  { name: "Reindex search", minutes: 35, cents: 64000 },
  { name: "Compact logs", minutes: 20, cents: 41050 },
  { name: "Rebuild reports", minutes: 45, cents: 90525 },
  { name: "Copy backups", minutes: 30, cents: 38000 },
  { name: "Send statements", minutes: 25, cents: 56075 },
  { name: "Dedupe contacts", minutes: 15, cents: 19020 },
  { name: "Warm the cache", minutes: 10, cents: 15000 },
];
export const WINDOW = { min: 40, max: 120, step: 5, start: 70 } as const;
export const CLOCK = { min: 1, s: 60, ms: 60000 } as const; // units per minute
export const MONEY = { hundred: 10000, cent: 1 } as const; // cents per column
export type Clock = keyof typeof CLOCK;
export type Money = keyof typeof MONEY;
export type Axis = "time" | "value";
export type Prediction = "same" | "digits" | "times";

export interface State {
  picked: number[]; // indexes of the reader's jobs
  window: number; // minutes
  shown: boolean; // the best answers are drawn
  axis: Axis;
  clock: Clock;
  money: Money;
  prediction: Prediction | null;
  revealed: boolean;
}
export const init = (): State => ({ picked: [], window: WINDOW.start, shown: false, axis: "time", clock: "min", money: "hundred", prediction: null, revealed: false });

export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "job"; i: number }
  | { type: "window"; minutes: number }
  | { type: "show" }
  | { type: "axis"; axis: Axis }
  | { type: "clock"; clock: Clock }
  | { type: "money"; money: Money }
  | { type: "reset" };

export const minutesOf = (p: readonly number[]) => p.reduce((s, i) => s + JOBS[i].minutes, 0);
export const centsOf = (p: readonly number[]) => p.reduce((s, i) => s + JOBS[i].cents, 0);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "job": {
      if (!JOBS[a.i]) return s;
      return { ...s, picked: s.picked.includes(a.i) ? s.picked.filter((i) => i !== a.i) : [...s.picked, a.i].sort((x, y) => x - y) };
    }
    case "window": return { ...s, window: Math.max(WINDOW.min, Math.min(WINDOW.max, Math.round(a.minutes / WINDOW.step) * WINDOW.step)) };
    case "show": return { ...s, shown: true };
    case "axis": return { ...s, axis: a.axis };
    case "clock": return { ...s, shown: true, clock: a.clock, revealed: s.revealed || (s.axis === "time" && a.clock !== "min") };
    case "money": return { ...s, shown: true, money: a.money };
    case "reset": return init();
  }
}

/** The lesson's first table: one column per time unit. Returns the chosen jobs. */
export function byTime(times: number[], values: number[], window: number): number[] {
  const best = new Array<number>(window + 1).fill(0), took: boolean[][] = [];
  times.forEach((time, i) => {
    took.push(new Array<boolean>(window + 1).fill(false));
    for (let t = window; t >= time; t--) if (best[t - time] + values[i] > best[t]) { best[t] = best[t - time] + values[i]; took[i][t] = true; }
  });
  const picked: number[] = [];
  for (let i = times.length - 1, t = window; i >= 0; i--) if (took[i][t]) { picked.unshift(i); t -= times[i]; }
  return picked;
}
/** The second table: one column per unit of value, holding the least time that earns it. */
export function byValue(times: number[], values: number[], window: number): number[] {
  const total = values.reduce((a, b) => a + b, 0), least = new Array<number>(total + 1).fill(Infinity), took: boolean[][] = [];
  least[0] = 0;
  times.forEach((time, i) => {
    took.push(new Array<boolean>(total + 1).fill(false));
    for (let v = total; v >= values[i]; v--) if (least[v - values[i]] + time < least[v]) { least[v] = least[v - values[i]] + time; took[i][v] = true; }
  });
  let v = total;
  while (least[v] > window) v--;
  const picked: number[] = [];
  for (let i = times.length - 1; i >= 0; i--) if (took[i][v]) { picked.unshift(i); v -= values[i]; }
  return picked;
}

const TIMES = JOBS.map((j) => j.minutes);
export const rounded = (m: Money) => JOBS.map((j) => Math.floor(j.cents / MONEY[m]));
/** The most valuable set of jobs, exact to the cent. */
export const bestPick = (window: number) => byTime(TIMES, JOBS.map((j) => j.cents), window);
/** What the table on screen returns. Only the value table works with rounded values. */
export const tablePick = (s: State) => (s.axis === "value" && s.money === "hundred" ? byValue(TIMES, rounded("hundred"), s.window) : bestPick(s.window));

/** Best value per window, as the points where it rises. */
export function stairs(max = WINDOW.max): { minutes: number; cents: number }[] {
  const out: { minutes: number; cents: number }[] = [];
  for (let t = 0; t <= max; t++) {
    const cents = centsOf(bestPick(t));
    if (!out.length || cents > out[out.length - 1].cents) out.push({ minutes: t, cents });
  }
  return out;
}

export const columns = (s: Pick<State, "axis" | "clock" | "money" | "window">) =>
  (s.axis === "time" ? s.window * CLOCK[s.clock] : rounded(s.money).reduce((a, b) => a + b, 0)) + 1;
export const cells = (s: Pick<State, "axis" | "clock" | "money" | "window">) => JOBS.length * columns(s);
/** How many digits the window has in the chosen unit: this is what grows in the input. */
export const windowText = (s: Pick<State, "clock" | "window">) => (s.window * CLOCK[s.clock]).toLocaleString("en");
export const money = (cents: number) => `$${(cents / 100).toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const num = (n: number) => n.toLocaleString("en");

/** One line on what the table's cost depends on right now. */
export function why(s: State): string {
  if (s.axis === "time") {
    return s.clock === "min" ? "One column per minute. Most columns repeat the one before, because the best value changes only at the steps."
      : `One column per ${s.clock === "s" ? "second" : "millisecond"}. The steps are where they were. Between them there are now ${num(CLOCK[s.clock])} columns for each minute, and all of them say the same.`;
  }
  return s.money === "hundred" ? "One column per $100 of value, each holding the least time that earns it. The clock is stored inside the cells, so its unit costs nothing."
    : "One column per cent of value. The answer is exact, and now this number is the large one.";
}

/** The closing sentence, from the reader's own choices. */
export function summary(s: State): string {
  if (!s.shown) return "";
  const top = centsOf(bestPick(s.window)), mine = centsOf(s.picked), fits = minutesOf(s.picked) <= s.window;
  const you = !s.picked.length ? "" : !fits ? `Your jobs run ${minutesOf(s.picked) - s.window} minutes too long. ` : mine === top ? `Your pick is worth ${money(mine)}, and no other is worth more. ` : `Your pick is worth ${money(mine)}, and the best one ${money(top)}. `;
  const n = cells(s), found = centsOf(tablePick(s));
  if (s.axis === "time") {
    if (s.clock === "min") return `${you}The table by time found the best jobs with ${num(n)} cells. Now store the same window in milliseconds.`;
    return `${you}You changed only the unit. The window went from ${s.window} to ${windowText(s)}, and the table went from ${num(cells({ ...s, clock: "min" }))} to ${num(n)} cells for the same jobs. Its size follows the size of the number, and a few more digits are enough to make it hopeless.`;
  }
  if (s.money === "hundred") {
    const lost = top - found;
    return `${you}The table by value needs ${num(n)} cells whether the clock counts minutes or milliseconds. ${lost ? `Rounding down to $100 cost you ${money(lost)}, ${((100 * lost) / top).toFixed(1)}% of the best value.` : "Rounding down to $100 did not change the choice here."} A table is cheap as long as one of the two numbers is small.`;
  }
  return `${you}Exact cents need ${num(n)} cells by value${s.clock === "min" ? "" : `, and the window of ${windowText(s)} needs ${num(cells({ ...s, axis: "time" }))} by time. Both numbers are large, and no table is small`}. ${s.clock === "min" ? "By time in minutes it is far fewer." : "This is where the problem shows that it is hard. Round one of the numbers."}`;
}
