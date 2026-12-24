// Unlock desk: four goroutines loop on one mutex. At every unlock the lock can be left open, so
// the goroutine that is already running takes it again, or it can be handed to the one that has
// waited longest. First the reader decides by hand, then lets a rule decide for 10 ms.
//
// Purpose. After this, the reader can answer: "Why does Go let a running goroutine jump the queue,
// and what stops the others from waiting forever?" Waking a sleeper costs time in which nobody
// holds the lock. So Go leaves the lock open until some waiter has waited 1 ms, then hands it over.
//
// The simulation follows internal/sync/mutex.go: a woken waiter competes and goes back to the
// front when it loses; one that finds the lock held after more than 1 ms switches the mutex to
// starvation mode; in that mode the lock is handed to the front of the queue and newcomers join
// the tail; a waiter that gets it after 1 ms or less, or that is the last one, switches it back.
// Spinning is left out. WAKE is an assumption, not a measurement. All times are in microseconds.

export const N = 4;
export const WAKE = 5;
export const STARVE = 1000;
export const RUN = 10_000;

export type Policy = "open" | "hand" | "go";
export type Choice = "open" | "hand";
export type Hold = 2 | 20 | 100;
export type Pause = 1 | 10;
export interface Setup { hold: Hold; pause: Pause }

export interface Span { who: number; from: number; to: number }
export interface Result {
  turns: number[];
  spans: Span[];
  /** longest wait for the lock, counting those still waiting at the end */
  worst: number;
  worstWho: number;
  /** how often the lock was handed over */
  handed: number;
  /** when the run stopped */
  at: number;
  /** the goroutine that released last, and the queue, front first */
  holder: number;
  queue: { who: number; since: number }[];
}

/**
 * Runs until `until`, or in "choices" mode until the reader's choices run out at an unlock.
 */
export function simulate(setup: Setup, policy: Policy | Choice[], until = RUN): Result {
  const { hold, pause } = setup;
  const turns = Array.from({ length: N }, () => 0);
  const spans: Span[] = [];
  const queue: { who: number; since: number }[] = [];
  let worst = 0, worstWho = 0, handed = 0, now = 0;
  let starving = policy === "hand";
  let locked = false;
  let unlockAt = Infinity;
  let holder = 0;
  let woken: { who: number; since: number; at: number } | null = null;
  let hand: { who: number; since: number; at: number } | null = null;
  const back = Array.from({ length: N }, (_, i) => i); // when each goroutine asks for the lock
  let next = 0;

  const waited = (who: number, since: number, t: number) => { if (t - since > worst) { worst = t - since; worstWho = who; } };
  const take = (who: number, t: number) => { locked = true; holder = who; unlockAt = t + hold; turns[who]++; spans.push({ who, from: t, to: t + hold }); };

  for (;;) {
    const ask = Math.min(...back);
    const t = Math.min(ask, unlockAt, woken?.at ?? Infinity, hand?.at ?? Infinity);
    if (t >= until) { now = until; break; }
    now = t;
    if (t === unlockAt) {
      let choice: Choice = starving ? "hand" : "open";
      if (Array.isArray(policy)) {
        if (next >= policy.length) break;
        choice = policy[next++];
      }
      locked = false;
      unlockAt = Infinity;
      back[holder] = t + pause;
      if (choice === "hand" && woken) { queue.unshift({ who: woken.who, since: woken.since }); woken = null; }
      const front = queue[0];
      if (front && choice === "hand") {
        queue.shift();
        hand = { ...front, at: t + WAKE };
        handed++;
      } else if (front && !woken) {
        queue.shift();
        woken = { ...front, at: t + WAKE };
      }
    } else if (hand && t === hand.at) {
      waited(hand.who, hand.since, t);
      if (policy === "go" && (t - hand.since <= STARVE || queue.length === 0)) starving = false;
      const who: number = hand.who;
      hand = null;
      take(who, t);
    } else if (woken && t === woken.at) {
      const w: { who: number; since: number } = woken;
      woken = null;
      if (!locked && !hand) { waited(w.who, w.since, t); take(w.who, t); }
      else {
        queue.unshift({ who: w.who, since: w.since });
        if (policy === "go" && t - w.since > STARVE) starving = true;
      }
    } else {
      const who = back.indexOf(ask);
      back[who] = Infinity;
      if (!locked && !hand && !(starving && queue.length > 0)) take(who, t);
      else queue.push({ who, since: t });
    }
  }
  const left = woken ? [{ who: woken.who, since: woken.since }, ...queue] : queue;
  if (hand) left.unshift({ who: hand.who, since: hand.since });
  for (const q of left) waited(q.who, q.since, now);
  return { turns, spans, worst, worstWho, handed, at: now, holder, queue: left };
}

export const total = (r: Result) => r.turns.reduce((a, b) => a + b, 0);

/* ---------------- the playground ---------------- */

export const HAND_SETUP: Setup = { hold: 100, pause: 1 };
/** How many unlocks the reader decides. */
export const ROUNDS = 12;

export type Guess = "same" | "half" | "more";
export const ANSWER: Guess = "half";

export interface Run extends Setup { key: string; policy: Policy; turns: number; worst: number; least: number; handed: number }
export interface State extends Setup { choices: Choice[]; policy: Policy; shown: string | null; runs: Run[]; guess: Guess | null }
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "choose"; choice: Choice }
  | { type: "again" }
  | { type: "set"; hold?: Hold; pause?: Pause }
  | { type: "run"; policy: Policy }
  | { type: "reset" };

export const init = (): State => ({ hold: 2, pause: 1, choices: [], policy: "open", shown: null, runs: [], guess: null });
export const keyOf = (policy: Policy, s: Setup) => `${policy}/${s.hold}/${s.pause}`;
export const find = (s: State, policy: Policy, x: Setup = s) => s.runs.find((r) => r.key === keyOf(policy, x));
/** The prediction is about 2 µs turns with a 1 µs pause. */
export const revealed = (s: State) => (["open", "hand"] as Policy[]).every((p) => find(s, p, { hold: 2, pause: 1 }));

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "choose": return s.choices.length >= ROUNDS ? s : { ...s, choices: [...s.choices, a.choice] };
    case "again": return { ...s, choices: [] };
    case "set": return { ...s, hold: a.hold ?? s.hold, pause: a.pause ?? s.pause, shown: null };
    case "run": {
      const key = keyOf(a.policy, s);
      if (s.runs.some((r) => r.key === key)) return { ...s, policy: a.policy, shown: key };
      const r = simulate(s, a.policy);
      const run: Run = { key, policy: a.policy, hold: s.hold, pause: s.pause, turns: total(r), worst: r.worst, least: Math.min(...r.turns), handed: r.handed };
      return { ...s, policy: a.policy, shown: key, runs: [...s.runs, run] };
    }
    case "reset": return init();
  }
}
