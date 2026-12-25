// After this, the reader can answer: which review questions change a launch, and what protects you
// from the problem that no question found?
// "Pay later" is launched on a day when an e-mail brings ten times the usual checkouts. Three
// problems can be found by asking. A fourth is one nobody on the team thought of. A launch is
// played minute by minute until it is stopped or complete.

export const BUSY = 2000; // checkouts a minute on launch day, ten times the usual 200
export const QUOTA = 600; // credit checks a minute the partner allows
export const OLD_APP = 0.05; // share of checkouts from an app version that sends no birth date
export const DOWN = { from: 45, to: 65 }; // minutes in which the partner is unreachable
export const NOTICE = 10; // failed checkouts before the alert fires
export const REDEPLOY = 40; // minutes to take the feature out without a switch
export const SWITCH = 1;
export const STEPS = [1, 10, 50, 100] as const; // percent of customers
export const STEP_MINUTES = 30;
export const LENGTH = STEPS.length * STEP_MINUTES;
export const TIME_FOR = 3; // questions the review has time for

export type FaultId = "quota" | "down" | "app";
export const FAULTS: Record<FaultId, string> = {
  quota: "The credit partner allows 600 checks a minute and refuses the rest",
  down: "The credit partner is unreachable for 20 minutes",
  app: "An old app version sends no birth date, and 1 checkout in 20 fails",
};

export type QuestionId = "load" | "down" | "off" | "docs" | "tests" | "logs" | "sign";
export interface Question { id: QuestionId; text: string; answer: string; changes: boolean }
export const QUESTIONS: Question[] = [
  { id: "docs", text: "Is the design document up to date?", answer: "Yes, since Tuesday. Nothing changes.", changes: false },
  { id: "load", text: "What happens at ten times the load?", answer: "The partner allows 600 credit checks a minute and we would send 2,000. The limit is raised before the launch.", changes: true },
  { id: "tests", text: "Is test coverage above 80%?", answer: "It is 84%. Nothing changes.", changes: false },
  { id: "down", text: "What happens when each dependency is down?", answer: "Checkout waits for the partner and fails. Now it hides “pay later” after 300 ms without an answer.", changes: true },
  { id: "logs", text: "Do the log fields follow the standard?", answer: "Two did not, and are renamed. Customers notice nothing.", changes: false },
  { id: "off", text: "How do we turn it off?", answer: "With a new deploy, which takes 40 minutes. A switch is added that works in 1 minute.", changes: true },
  { id: "sign", text: "Has every team signed the form?", answer: "All four have. Nothing changes.", changes: false },
];

export type Pace = "all" | "steps";
export interface Attempt {
  /** Percent of customers with the feature at each minute; 0 after it was turned off. */
  share: number[];
  /** Failed checkouts in each minute. */
  failing: number[];
  failed: number;
  found: FaultId[];
  /** Minute in which the alert fired and minute in which the feature was off. */
  noticed: number | null;
  off: number | null;
}

/** One launch with the problems that are still in it. */
export function launch(pace: Pace, asked: QuestionId[], fixed: FaultId[]): Attempt {
  const has = (f: FaultId) => !fixed.includes(f) && !(f === "quota" && asked.includes("load")) && !(f === "down" && asked.includes("down"));
  const takes = asked.includes("off") ? SWITCH : REDEPLOY;
  const a: Attempt = { share: [], failing: [], failed: 0, found: [], noticed: null, off: null };
  let first: number | null = null, share = 0;
  for (let m = 0; a.off === null && m < LENGTH; m++) {
    if (a.noticed === null) share = pace === "all" ? 100 : STEPS[Math.floor(m / STEP_MINUTES)];
    const offered = (BUSY * share) / 100;
    const bad: Record<FaultId, number> = {
      quota: has("quota") ? Math.max(0, offered - QUOTA) : 0,
      down: has("down") && m >= DOWN.from && m < DOWN.to ? offered : 0,
      app: has("app") ? offered * OLD_APP : 0,
    };
    const now = Math.min(offered, bad.quota + bad.down + bad.app);
    for (const f of Object.keys(bad) as FaultId[]) if (bad[f] > 0 && !a.found.includes(f)) a.found.push(f);
    if (now > 0) first ??= m;
    a.share.push(share); a.failing.push(now); a.failed += now;
    if (a.noticed === null && first !== null && a.failed >= NOTICE && m - first >= 1) a.noticed = m + 1;
    if (a.noticed !== null && m + 1 >= a.noticed + takes) a.off = m + 1;
  }
  a.failed = Math.round(a.failed);
  return a;
}

/** Launch, fix what broke, launch again, until everyone has the feature. */
export function untilDone(pace: Pace, asked: QuestionId[]): { attempts: Attempt[]; failed: number } {
  const attempts: Attempt[] = [];
  let fixed: FaultId[] = [];
  do {
    attempts.push(launch(pace, asked, fixed));
    fixed = [...fixed, ...attempts[attempts.length - 1].found];
  } while (attempts[attempts.length - 1].off !== null);
  return { attempts, failed: attempts.reduce((n, x) => n + x.failed, 0) };
}

export interface State { asked: QuestionId[]; pace: Pace; prediction: string | null; attempts: Attempt[] }
export type Action =
  | { type: "predict"; value: string }
  | { type: "ask"; id: QuestionId }
  | { type: "pace"; value: Pace }
  | { type: "launch" }
  | { type: "replan" }
  | { type: "reset" };

export const init = (): State => ({ asked: [], pace: "all", prediction: null, attempts: [] });
export const finished = (s: State) => s.attempts.length > 0 && s.attempts[s.attempts.length - 1].off === null;
export const lost = (s: State) => s.attempts.reduce((n, a) => n + a.failed, 0);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.attempts.length ? s : { ...s, prediction: a.value };
    case "ask": return s.attempts.length || s.asked.includes(a.id) || s.asked.length >= TIME_FOR ? s : { ...s, asked: [...s.asked, a.id] };
    case "pace": return s.attempts.length ? s : { ...s, pace: a.value };
    case "launch": return finished(s) ? s : { ...s, attempts: [...s.attempts, launch(s.pace, s.asked, s.attempts.flatMap((x) => x.found))] };
    case "replan": return { ...init(), prediction: s.prediction };
    case "reset": return init();
  }
}

export const num = (n: number) => Math.round(n).toLocaleString("en");
export function takeaway(asked: QuestionId[], pace: Pace): string {
  const useful = asked.filter((q) => QUESTIONS.find((x) => x.id === q)!.changes).length;
  const mine = untilDone(pace, asked).failed;
  const other = untilDone(pace === "all" ? "steps" : "all", asked).failed;
  if (useful === TIME_FOR && pace === "steps") return `The review removed every problem you could ask about. The old app version was on nobody's list, and the 1% step found it for ${num(mine)} failed checkouts. With everyone at once it would have been ${num(other)}.`;
  if (useful === TIME_FOR) return `You asked the best three questions, and the launch still failed on something nobody thought of. The same review with small steps would have cost ${num(other)} failed checkouts instead of ${num(mine)}.`;
  if (pace === "steps" && !asked.includes("off")) return "Small steps kept the damage small at first. Without a switch every stop still took 40 minutes. Ask how to turn it off before anything else.";
  if (pace === "steps") return `The steps and the switch found the problems one at a time, for ${num(mine)} failed checkouts. The questions you did not ask would have found some of them for none.`;
  return `${asked.length === 0 ? "Nobody asked anything." : useful === 0 ? "Your questions changed nothing about the launch." : `Of ${asked.length} asked, ${useful} changed the launch.`} Everyone had the feature when the problems showed. The same review with small steps costs ${num(other)} failed checkouts, not ${num(mine)}.`;
}
