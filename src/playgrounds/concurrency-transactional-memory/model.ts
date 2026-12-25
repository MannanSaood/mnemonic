// Eight workers move money between accounts while an auditor adds everything up. The reader compares two locked
// steps with one transaction, changes how many accounts there are, and moves the mail in and out of the transaction.
//
// Purpose. After this, the reader can answer: "What does a transaction in memory give me, and what must not be in it?"
// Nobody sees a half-done transfer. In return a transfer may run more than once, so anything that cannot be taken
// back belongs after it.

export type Way = "steps" | "tx";
export const ACCOUNTS = [4, 20, 200] as const;
export type Accounts = (typeof ACCOUNTS)[number];
export type Mail = "inside" | "after";
export interface Setting { way: Way; accounts: Accounts; mail: Mail }

export const WORKERS = 8;
export const TRANSFERS = 1000;
export const START = 100;
/** Up to this many steps of other work between two transfers. */
const REST = 60;

export interface Run { /** looks of the auditor */ audits: number; wrong: number; /** transactions that had to run again */ reruns: number; mails: number; total: number }

interface Worker { /** next step of the transfer. Below 0 it does something else. */ at: number; from: number; to: number; seen: [number, number]; versions: [number, number] }
export function simulate({ way, accounts, mail }: Setting): Run {
  let x = 777;
  const rnd = (n: number) => { x = (x * 48271) % 2147483647; return Math.floor((x / 2147483647) * n); };
  const money = Array<number>(accounts).fill(START), version = Array<number>(accounts).fill(0);
  const fresh = (): Worker => { const from = rnd(accounts); return { at: -rnd(REST), from, to: (from + 1 + rnd(accounts - 1)) % accounts, seen: [0, 0], versions: [0, 0] }; };
  const all = Array.from({ length: WORKERS }, fresh), sum = () => money.reduce((a, b) => a + b, 0);
  let started = WORKERS, done = 0, audits = 0, wrong = 0, reruns = 0, mails = 0;
  for (let tick = 1; done < TRANSFERS; tick++) {
    const i = rnd(WORKERS), w = all[i];
    const finish = () => { done++; all[i] = started < TRANSFERS ? (started++, fresh()) : { ...fresh(), at: -Infinity }; };
    if (w.at < 0) w.at++;
    else if (way === "steps") {
      // Each of the two steps is safe by itself. Others can look in between.
      if (w.at === 0) { money[w.from] -= 1; w.at = 1; }
      else if (w.at === 1) { w.at = 2; if (mail === "inside") mails++; }
      else if (w.at === 2) w.at = 3;
      else { money[w.to] += 1; if (mail === "after") mails++; finish(); }
    } else if (w.at === 0) { w.seen[0] = money[w.from]; w.versions[0] = version[w.from]; w.at = 1; }
    else if (w.at === 1) { w.seen[1] = money[w.to]; w.versions[1] = version[w.to]; w.at = 2; }
    else if (w.at === 2) { if (mail === "inside") mails++; w.at = 3; }
    else if (version[w.from] === w.versions[0] && version[w.to] === w.versions[1]) {
      // Nobody has changed what it read, so both writes become visible in one step.
      money[w.from] = w.seen[0] - 1; money[w.to] = w.seen[1] + 1;
      version[w.from]++; version[w.to]++;
      if (mail === "after") mails++;
      finish();
    } else { reruns++; w.at = 0; }
    if (tick % 10 === 0) { audits++; if (sum() !== accounts * START) wrong++; }
  }
  return { audits, wrong, reruns, mails, total: sum() };
}

export type Guess = "same" | "more" | "many";
export const ANSWER: Guess = "many";
export interface State extends Setting { guess: Guess | null; tried: Setting[] }
export type Action = { type: "guess"; guess: Guess } | { type: "way"; way: Way } | { type: "accounts"; accounts: Accounts } | { type: "mail"; mail: Mail } | { type: "run" } | { type: "reset" };
export const init = (): State => ({ way: "steps", accounts: 4, mail: "inside", guess: null, tried: [] });
export const same = (a: Setting, b: Setting) => a.way === b.way && a.accounts === b.accounts && a.mail === b.mail;
export const has = (s: State, t: Setting) => s.tried.some((x) => same(x, t));
export const isRun = (s: State) => has(s, s);
export const revealed = (s: State) => has(s, { way: "tx", accounts: 4, mail: "inside" });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "way": return { ...s, way: a.way };
    case "accounts": return { ...s, accounts: a.accounts };
    case "mail": return { ...s, mail: a.mail };
    case "run": return isRun(s) ? s : { ...s, tried: [...s.tried, { way: s.way, accounts: s.accounts, mail: s.mail }].slice(-8) };
    case "reset": return init();
  }
}
