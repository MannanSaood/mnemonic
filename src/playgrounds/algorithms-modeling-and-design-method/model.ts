// Name that problem: seven requests from a team's backlog. Each one is a known problem in other words.
//
// After this, the reader can answer: how do I get from a request in plain words to an algorithm that
// already exists, and what happens to the algorithm when a new rule is added?
//
// For each request the reader sees the translation (things, links, what is asked) and picks the known
// problem. A wrong pick says what that problem would answer instead. A right pick shows the size of
// "try everything" next to the known method. The last request is the first one with one more rule, and
// it is still the same problem on other things.
// Plain state + a pure step function, so it can be tested without a browser.

export const PROBLEMS = {
  path: { name: "shortest path", answers: "the cheapest way from one thing to another along links" },
  order: { name: "topological order", answers: "an order in which everything comes after what it needs" },
  matching: { name: "matching", answers: "as many pairs as possible between two groups, each member used once" },
  intervals: { name: "interval scheduling", answers: "the largest number of time ranges that do not overlap" },
  seen: { name: "set membership", answers: "whether something was there before" },
  cover: { name: "set cover", answers: "the smallest number of sets that together contain everything" },
} as const;
export type Problem = keyof typeof PROBLEMS;
export type Prediction = "new" | "same" | "none";

/** log10 of n! */
export const logFactorial = (n: number) => { let s = 0; for (let i = 2; i <= n; i++) s += Math.log10(i); return s; };
/** Ways to go from release 0 to release n when each step moves up 1 to `ways` releases. */
export function chains(n: number, ways: number): number {
  const c = [1];
  for (let i = 1; i <= n; i++) c.push(c.slice(Math.max(0, i - ways), i).reduce((a, b) => a + b, 0));
  return c[n];
}
export const links = (n: number, ways: number) => { let s = 0; for (let i = 0; i < n; i++) s += Math.min(ways, n - i); return s; };

export interface Request {
  id: string; text: string; things: string; links: string; ask: string;
  answer: Problem;
  tries: number; // log10 of the number of combinations when you try everything
  steps: number; // order of magnitude of steps for the known method
  how: string;
}
export const REQUESTS: Request[] = [
  { id: "update", text: "A device runs an old release. Bring it to the newest one with the smallest download. There are 30 newer releases, and each can be updated to any of the next three.", things: "releases", links: "updates, each with a size", ask: "the cheapest chain from old to new", answer: "path", tries: Math.log10(chains(30, 3)), steps: links(30, 3), how: "Dijkstra's algorithm looks at each update once." },
  { id: "start", text: "Start 40 services. Each one lists the services that must be running before it. 100 such entries.", things: "services", links: "needs", ask: "an order that respects every need", answer: "order", tries: logFactorial(40), steps: 40 + 100, how: "Start what needs nothing, remove it, and repeat." },
  { id: "oncall", text: "Fill 60 on-call shifts. Each of 60 engineers takes one, and only on the days they marked, ten on average.", things: "engineers and shifts", links: "engineer can take shift", ask: "as many filled shifts as possible", answer: "matching", tries: logFactorial(60), steps: 60 * 600, how: "Add one pair at a time and let earlier pairs move." },
  { id: "rig", text: "One test machine, 40 booking requests with a start and an end. Accept as many as possible.", things: "bookings", links: "two bookings overlap", ask: "the most bookings without an overlap", answer: "intervals", tries: 40 * Math.log10(2), steps: Math.round(40 * Math.log2(40)) + 40, how: "Sort by end time and take each booking that still fits." },
  { id: "uploads", text: "Ten million files are uploaded. Skip each one whose content was uploaded before.", things: "files, by a hash of their content", links: "none", ask: "was this one here before", answer: "seen", tries: Math.log10((1e7 * (1e7 - 1)) / 2), steps: 1e7, how: "A hash set answers in one step per file." },
  { id: "devices", text: "300 features, 80 test devices, and each device supports some of the features. Buy as few devices as possible so that each feature can be tested.", things: "features and devices", links: "device supports feature", ask: "the fewest devices that support all", answer: "cover", tries: 80 * Math.log10(2), steps: 80 * 300 * 10, how: "This one is hard. No fast exact method is known. Taking the device that adds most each time is quick and close." },
  { id: "reboot", text: "The update again, with a new rule. Some updates restart the device, and a chain may contain at most one restart.", things: "a release together with the restarts used so far", links: "updates, some lead to one restart more", ask: "the cheapest chain from old to new", answer: "path", tries: Math.log10(chains(30, 3)), steps: links(30, 3) * 2, how: "The same algorithm, on twice as many things." },
];

export interface State { at: number; wrong: Problem | null; solved: Record<string, number>; tries: number; prediction: Prediction | null }
// solved: request id → picks needed; tries: picks so far on the open request
export const init = (): State => ({ at: 0, wrong: null, solved: {}, tries: 0, prediction: null });
export type Action = { type: "predict"; value: Prediction } | { type: "open"; at: number } | { type: "pick"; problem: Problem } | { type: "reset" };

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.solved.reboot ? s : { ...s, prediction: a.value };
    case "open": return a.at in REQUESTS && a.at !== s.at ? { ...s, at: a.at, wrong: null, tries: 0 } : s;
    case "pick": {
      const r = REQUESTS[s.at];
      if (s.solved[r.id]) return s;
      return r.answer === a.problem
        ? { ...s, wrong: null, tries: 0, solved: { ...s.solved, [r.id]: s.tries + 1 } }
        : { ...s, wrong: a.problem, tries: s.tries + 1 };
    }
    case "reset": return init();
  }
}

/** A power of ten in words that fit: small numbers in full, large ones as 10^n. */
export function count(log: number): string {
  return log < 9.5 ? Math.round(10 ** log).toLocaleString("en") : `about 10^${Math.round(log)}`;
}
export function summary(s: State): string {
  const done = REQUESTS.filter((r) => s.solved[r.id]);
  if (!done.length) return "";
  const first = done.filter((r) => s.solved[r.id] === 1).length;
  const big = done.reduce((a, b) => (b.tries - Math.log10(b.steps) > a.tries - Math.log10(a.steps) ? b : a));
  const head = `You named ${done.length} of ${REQUESTS.length} requests, ${first} at the first try. The largest gain was "${big.id === "start" ? "start the services" : big.id === "oncall" ? "fill the shifts" : big.id === "rig" ? "book the test machine" : big.id === "uploads" ? "skip known uploads" : big.id === "devices" ? "choose test devices" : "update the device"}", with ${count(big.tries)} combinations to try or ${big.steps.toLocaleString("en")} steps for the known method. `;
  return s.solved.reboot
    ? `${head}The rule about restarts changed what counts as a thing. The algorithm stayed.`
    : `${head}You wrote no algorithm for this. You said what the things are, what links them and what is asked.`;
}
