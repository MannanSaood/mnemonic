// Why distributed is hard: a checkout charges a card through a payment provider. The reader
// plays the network and the provider: drop the request, drop the reply, delay the request,
// pause the provider for GC, crash it before or after the charge, or let a proxy resend the
// request. The checkout's own view of every run is shown beside the hidden truth, and the
// reader guesses the truth from the checkout's view before revealing it.
//
// After this, the reader can answer: "My call to another service timed out. Did it happen?"
// Core insight: from the caller's side, a lost request, a lost reply, a slow network, a paused
// server and a crash before or after the work all produce the same symptom, a timeout. The
// caller cannot know, so "unknown" must be a real outcome: treating it as "failed" lies to
// customers, and retrying it blindly charges them twice.
//
// Plain state + a pure step function, so it can be tested without a browser.

export type Fault =
  | "none"
  | "dropRequest"
  | "dropReply"
  | "delayRequest"
  | "gcPause"
  | "crashBefore"
  | "crashAfter"
  | "duplicate";

export const FAULTS: Fault[] = ["none", "dropRequest", "dropReply", "delayRequest", "gcPause", "crashBefore", "crashAfter", "duplicate"];

export const FAULT_LABEL: Record<Fault, string> = {
  none: "Nothing goes wrong",
  dropRequest: "Drop the request",
  dropReply: "Drop the reply",
  delayRequest: "Delay the request 5 s",
  gcPause: "Pause the provider (GC)",
  crashBefore: "Crash before the charge",
  crashAfter: "Crash after the charge",
  duplicate: "A proxy resends the request",
};

/** One line on what really happened, shown when the truth is revealed. */
export const FAULT_WHY: Record<Fault, string> = {
  none: "Request, charge and reply all arrived in 0.2 s, well inside the deadline.",
  dropRequest: "The request never reached the provider, so nothing was charged. Retrying would have been safe.",
  dropReply: "The provider charged the card and answered. The answer was lost on the way back.",
  delayRequest: "The request sat in a congested queue for 5 s. The checkout gave up at 3 s; the charge landed at 5.2 s anyway.",
  gcPause: "The provider stopped for a 6 s garbage collection mid-request, then woke up and charged the card as if no time had passed.",
  crashBefore: "The provider crashed before the charge committed. On restart it had no record of the request.",
  crashAfter: "The provider committed the charge, then crashed before it could send the reply.",
  duplicate: "A proxy lost its connection after forwarding the request and sent it again. The provider cannot tell the copy from a new payment, and the checkout got a perfectly normal 200 OK.",
};

/** Client deadline and the time axis of the timeline, in milliseconds. */
export const DEADLINE = 3000;
export const AXIS = 9000;
/** The provider's clock runs this far behind real time (its log stamps are off by this much). */
export const PROVIDER_SKEW = -4000;
export const AMOUNT = 40;

export type Lane = "checkout" | "network" | "provider";
export type Kind = "send" | "arrive" | "lost" | "charge" | "crash" | "pause" | "reply" | "late" | "ok" | "timeout" | "restart";

export interface Ev {
  /** Real time since the checkout sent the request, ms. Nobody in the system can read this. */
  t: number;
  lane: Lane;
  kind: Kind;
  text: string;
  /** Length of a pause, ms (drawn as a bar). */
  dur?: number;
}

export interface Run {
  id: number;
  fault: Fault;
  /** The reader did not choose the fault (hidden mode). */
  hidden: boolean;
  /** What the checkout saw. */
  saw: "ok" | "timeout";
  /** When the checkout stopped waiting, ms. */
  doneAt: number;
  events: Ev[];
  /** Charges that landed on the card. */
  charges: number;
  /** A charge landed after the checkout gave up, so a lookup at the timeout would have missed it. */
  lateCharge: boolean;
  guess: number | null;
  revealed: boolean;
}

export type Mode = "pick" | "hidden";

export interface State {
  mode: Mode;
  runs: Run[];
  seed: number;
  /** The answer to the "predict first" question. */
  prediction: string | null;
}

export type Action =
  | { type: "run"; fault?: Fault }
  | { type: "guess"; charges: number }
  | { type: "reveal" }
  | { type: "setMode"; mode: Mode }
  | { type: "predict"; value: string }
  | { type: "reset" };

export function init(): State {
  return { mode: "pick", runs: [], seed: 16, prediction: null };
}

/** Small deterministic generator, so hidden runs are the same sequence for every reader. */
export function nextRandom(seed: number): { value: number; seed: number } {
  const t = (seed + 0x6d2b79f5) >>> 0;
  let x = Math.imul(t ^ (t >>> 15), t | 1);
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
  return { value: ((x ^ (x >>> 14)) >>> 0) / 4294967296, seed: t };
}

const L = 40; // one-way network latency
const W = 120; // time the provider needs to charge a card

/** Simulate one checkout through one fault. Pure: same fault, same run. */
export function simulate(fault: Fault): Pick<Run, "saw" | "doneAt" | "events" | "charges" | "lateCharge"> {
  const ev: Ev[] = [{ t: 0, lane: "checkout", kind: "send", text: `POST /charges $${AMOUNT}, ref ord_1042` }];
  const timeout: Ev = { t: DEADLINE, lane: "checkout", kind: "timeout", text: "timeout: no answer in 3 s, gives up" };
  let charges = 0;
  let saw: Run["saw"] = "timeout";
  let doneAt = DEADLINE;
  const charge = (t: number, text = "charges the card") => { charges++; ev.push({ t, lane: "provider", kind: "charge", text }); };

  switch (fault) {
    case "none":
      ev.push({ t: L, lane: "provider", kind: "arrive", text: "request arrives" });
      charge(L + W);
      ev.push({ t: L + W, lane: "network", kind: "reply", text: "201 Created on the wire" });
      ev.push({ t: 2 * L + W, lane: "checkout", kind: "ok", text: "201 Created: paid" });
      saw = "ok";
      doneAt = 2 * L + W;
      break;
    case "dropRequest":
      ev.push({ t: L / 2, lane: "network", kind: "lost", text: "request lost" });
      ev.push(timeout);
      break;
    case "dropReply":
      ev.push({ t: L, lane: "provider", kind: "arrive", text: "request arrives" });
      charge(L + W);
      ev.push({ t: L + W + L / 2, lane: "network", kind: "lost", text: "reply lost" });
      ev.push(timeout);
      break;
    case "delayRequest":
      ev.push({ t: L / 2, lane: "network", kind: "pause", dur: 5000, text: "request stuck in a congested queue" });
      ev.push(timeout);
      ev.push({ t: 5000 + L, lane: "provider", kind: "arrive", text: "request arrives, 5 s late" });
      charge(5000 + L + W, "charges the card, after the checkout gave up");
      ev.push({ t: 5000 + 2 * L + W, lane: "checkout", kind: "late", text: "late reply, nobody is waiting" });
      break;
    case "gcPause":
      ev.push({ t: L, lane: "provider", kind: "arrive", text: "request arrives" });
      ev.push({ t: L + 20, lane: "provider", kind: "pause", dur: 6000, text: "stop-the-world GC, 6 s" });
      ev.push(timeout);
      charge(6000 + L + W, "wakes up and charges the card");
      ev.push({ t: 6000 + 2 * L + W, lane: "checkout", kind: "late", text: "late reply, nobody is waiting" });
      break;
    case "crashBefore":
      ev.push({ t: L, lane: "provider", kind: "arrive", text: "request arrives" });
      ev.push({ t: L + 60, lane: "provider", kind: "crash", text: "crashes before the charge commits" });
      ev.push(timeout);
      ev.push({ t: 4500, lane: "provider", kind: "restart", text: "restarts, no record of ord_1042" });
      break;
    case "crashAfter":
      ev.push({ t: L, lane: "provider", kind: "arrive", text: "request arrives" });
      charge(L + W);
      ev.push({ t: L + W + 10, lane: "provider", kind: "crash", text: "crashes before replying" });
      ev.push(timeout);
      ev.push({ t: 4500, lane: "provider", kind: "restart", text: "restarts; the charge is on disk" });
      break;
    case "duplicate":
      ev.push({ t: L, lane: "provider", kind: "arrive", text: "request arrives" });
      charge(L + W);
      ev.push({ t: L + W + 10, lane: "network", kind: "lost", text: "proxy's connection resets, reply lost" });
      ev.push({ t: L + W + 20, lane: "network", kind: "send", text: "proxy resends the request" });
      ev.push({ t: L + W + 40, lane: "provider", kind: "arrive", text: "the copy arrives" });
      charge(2 * L + 2 * W, "charges the card again");
      ev.push({ t: 3 * L + 2 * W, lane: "checkout", kind: "ok", text: "201 Created: paid" });
      saw = "ok";
      doneAt = 3 * L + 2 * W;
      break;
  }
  ev.sort((a, b) => a.t - b.t);
  const lateCharge = ev.some((e) => e.kind === "charge" && e.t > DEADLINE);
  return { saw, doneAt, events: ev, charges, lateCharge };
}

/** The run the reader is looking at (the newest). */
export const currentRun = (s: State): Run | undefined => s.runs[s.runs.length - 1];
/** A new checkout can start only once the last one has been revealed. */
export const canRun = (s: State) => { const r = currentRun(s); return !r || r.revealed; };

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset":
      return init();

    case "predict":
      return s.prediction ? s : { ...s, prediction: a.value };

    case "setMode":
      return canRun(s) ? { ...s, mode: a.mode } : s;

    case "run": {
      if (!canRun(s)) return s;
      let fault = a.fault;
      let seed = s.seed;
      const hidden = s.mode === "hidden" || !fault;
      if (hidden) {
        const r = nextRandom(seed);
        seed = r.seed;
        fault = FAULTS[Math.floor(r.value * FAULTS.length)];
      }
      const run: Run = { id: s.runs.length + 1, fault: fault!, hidden, ...simulate(fault!), guess: null, revealed: false };
      return { ...s, seed, runs: [...s.runs, run] };
    }

    case "guess": {
      const r = currentRun(s);
      if (!r || r.revealed) return s;
      const charges = Math.max(0, Math.min(2, Math.round(a.charges)));
      return { ...s, runs: [...s.runs.slice(0, -1), { ...r, guess: charges }] };
    }

    case "reveal": {
      const r = currentRun(s);
      if (!r || r.revealed) return s;
      return { ...s, runs: [...s.runs.slice(0, -1), { ...r, revealed: true }] };
    }
  }
}

/* ---------------- what each checkout policy would have done ---------------- */

export type Policy = "declined" | "retry" | "unknown";
export const POLICIES: Policy[] = ["declined", "retry", "unknown"];
export const POLICY_LABEL: Record<Policy, string> = {
  declined: "Timeout = failed",
  retry: "Retry once",
  unknown: "Unknown, check later",
};

export interface Outcome {
  /** Charges on the card under this policy. */
  charges: number;
  /** What the customer was told in the end. */
  told: "paid" | "failed";
  /** Told the truth and charged at most once. */
  right: boolean;
}

/**
 * The same run under each policy. Retry once sends a second request on a network that is
 * healthy again, so it always lands and always charges. Unknown, check later looks the
 * payment up by its reference a minute later, after every request in this model has landed.
 */
export function outcome(r: Pick<Run, "saw" | "charges">, p: Policy): Outcome {
  if (r.saw === "ok") return { charges: r.charges, told: "paid", right: r.charges === 1 };
  switch (p) {
    case "declined":
      return { charges: r.charges, told: "failed", right: r.charges === 0 };
    case "retry":
      return { charges: r.charges + 1, told: "paid", right: r.charges === 0 };
    case "unknown":
      return { charges: r.charges, told: r.charges > 0 ? "paid" : "failed", right: r.charges <= 1 };
  }
}

/* ---------------- the reader's numbers ---------------- */

export interface Tally {
  runs: number;
  timeouts: number;
  /** Timeouts where the card had been charged anyway. */
  chargedTimeouts: number;
  /** Charges that landed after the checkout gave up. */
  late: number;
  guessed: number;
  wrongGuesses: number;
  hiddenGuessed: number;
  hiddenWrong: number;
  /** Wrong outcomes per policy. */
  wrong: Record<Policy, number>;
  /** 200 OK, but the card was charged twice. */
  okButDoubled: number;
}

/** Only revealed runs count: the reader has seen the truth for them. */
export function tally(s: State): Tally {
  const rs = s.runs.filter((r) => r.revealed);
  const t: Tally = {
    runs: rs.length, timeouts: 0, chargedTimeouts: 0, late: 0, guessed: 0, wrongGuesses: 0, hiddenGuessed: 0, hiddenWrong: 0,
    wrong: { declined: 0, retry: 0, unknown: 0 }, okButDoubled: 0,
  };
  for (const r of rs) {
    if (r.saw === "timeout") {
      t.timeouts++;
      if (r.charges > 0) t.chargedTimeouts++;
    }
    if (r.lateCharge) t.late++;
    if (r.saw === "ok" && r.charges > 1) t.okButDoubled++;
    if (r.guess !== null) {
      t.guessed++;
      if (r.guess !== r.charges) t.wrongGuesses++;
      if (r.hidden) {
        t.hiddenGuessed++;
        if (r.guess !== r.charges) t.hiddenWrong++;
      }
    }
    for (const p of POLICIES) if (!outcome(r, p).right) t.wrong[p]++;
  }
  return t;
}

/** Faults whose checkout view is a timeout, grouped by what really happened. */
export const sameSymptom = (s: State) => {
  const rs = s.runs.filter((r) => r.revealed && r.saw === "timeout");
  return { notCharged: rs.filter((r) => r.charges === 0).length, charged: rs.filter((r) => r.charges > 0).length };
};

/* ---------------- logs stamped by each machine's own clock ---------------- */

export interface LogLine { stamp: number; t: number; lane: "checkout" | "provider"; text: string }

/**
 * What an engineer sees when merging both services' logs and sorting by timestamp. The
 * provider stamps with a clock that runs 4 s behind, so a charge that really happened after the
 * timeout can sort before it.
 */
export function mergedLogs(r: Pick<Run, "events">): LogLine[] {
  return r.events
    .filter((e) => e.lane !== "network" && e.kind !== "pause")
    .map((e) => ({ stamp: e.lane === "provider" ? e.t + PROVIDER_SKEW : e.t, t: e.t, lane: e.lane as LogLine["lane"], text: e.text }))
    .sort((a, b) => a.stamp - b.stamp || a.t - b.t);
}

/** The logs claim the charge came before the timeout, though in real time it came after. */
export function logsLie(r: Pick<Run, "events">): boolean {
  const logs = mergedLogs(r);
  const timeout = logs.findIndex((l) => l.text.startsWith("timeout"));
  if (timeout < 0) return false;
  return logs.some((l, i) => l.lane === "provider" && l.text.includes("charges") && i < timeout && l.t > DEADLINE);
}

/* ---------------- guided challenges ---------------- */

export const CHALLENGES = [
  { id: "twins", text: "Find two faults that look the same to the checkout but leave the card in different states." },
  { id: "late", text: "Get the card charged after the checkout has already given up." },
  { id: "okLies", text: "Charge the card twice while the checkout sees a normal 201 Created." },
  { id: "hidden", text: "Switch to Hidden fault and guess the truth for three timeouts." },
] as const;
export type ChallengeId = (typeof CHALLENGES)[number]["id"];

export function challengeDone(s: State, id: ChallengeId): boolean {
  const rs = s.runs.filter((r) => r.revealed);
  switch (id) {
    case "twins": {
      const x = sameSymptom(s);
      return x.charged > 0 && x.notCharged > 0;
    }
    case "late":
      return rs.some((r) => r.lateCharge);
    case "okLies":
      return rs.some((r) => r.saw === "ok" && r.charges > 1);
    case "hidden":
      return rs.filter((r) => r.hidden && r.saw === "timeout" && r.guess !== null).length >= 3;
  }
}
