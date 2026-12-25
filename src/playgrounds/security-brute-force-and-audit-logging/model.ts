// Guessing at a login: what does each counter see?
//
// After this, the reader can answer: we lock an account after five wrong passwords, so why did
// an attacker get in without a single lock, and why are honest customers locked out?
// (A counter only sees what it adds up. A row of guesses on one account trips the account
// counter. The same guesses spread over the accounts leave every row below the limit. And a
// lock that anyone can trigger is a weapon against the owner.)
//
// Ten accounts are rows, ten addresses are columns, and an attack is a shape on that grid.
// Four attacks are the same 40 guesses. The fifth only wants to lock people out.
// Pure state + step, tested in tests/security-brute-force-and-audit-logging.test.ts.

export const ACCOUNTS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"];
export const ADDRESSES = 10;
export const ACCOUNT_LIMIT = 5, ADDRESS_LIMIT = 10, SITE_LIMIT = 20;
/** Position of an account's password on the list of common passwords. The others are not on it. */
export const RANK: Record<number, number> = { 1: 4, 2: 23, 5: 2 };
/** These two customers share address 1 with the attacker (one mobile network). */
export const SHARED = [7, 8];
/** This customer signs in from a new phone, so the site has never seen the device. */
export const NEW_PHONE = 8;

export type Attack = "deep" | "deepSpread" | "spray" | "spraySpread" | "lockout";
export const ATTACKS: { id: Attack; name: string; note: string }[] = [
  { id: "deep", name: "One account, one address", note: "40 common passwords on account C" },
  { id: "deepSpread", name: "One account, ten addresses", note: "40 common passwords on account C, 4 from each address" },
  { id: "spray", name: "Every account, one address", note: "the 4 most common passwords on each of 10 accounts" },
  { id: "spraySpread", name: "Every account, ten addresses", note: "the same 4 passwords, and only 4 tries from each address" },
  { id: "lockout", name: "Lock people out", note: "5 nonsense passwords on every account, on purpose" },
];

export interface Defence { account: boolean; address: boolean; site: boolean; devices: boolean }
export interface Try { account: number; address: number; rank: number | null }
export type Verdict = "checked" | "address" | "account" | "site";
export type Owner = "in" | "refused" | "extra";
export interface Run {
  n: number; attack: Attack; defence: Defence; sent: number; checked: number;
  cells: number[][]; stopped: Record<Exclude<Verdict, "checked">, number>;
  opened: number[]; owners: Owner[];
}
export interface State { defence: Defence; attack: Attack; runs: Run[] }
export type Action = { type: "toggle"; key: keyof Defence } | { type: "attack"; attack: Attack } | { type: "run" } | { type: "reset" };

export const init = (): State => ({ defence: { account: true, address: false, site: false, devices: false }, attack: "deep", runs: [] });

export function plan(a: Attack): Try[] {
  const out: Try[] = [];
  if (a === "deep" || a === "deepSpread")
    for (let i = 0; i < 40; i++) out.push({ account: 2, address: a === "deep" ? 0 : i % ADDRESSES, rank: i + 1 });
  else
    for (let round = 0; round < (a === "lockout" ? 5 : 4); round++)
      for (let acc = 0; acc < ACCOUNTS.length; acc++)
        out.push({ account: acc, address: a === "spray" ? 0 : (acc + round) % ADDRESSES, rank: a === "lockout" ? null : round + 1 });
  return out;
}

const rowSum = (c: number[][], r: number) => c[r].reduce((x, y) => x + y, 0);
const colSum = (c: number[][], k: number) => c.reduce((x, r) => x + r[k], 0);
export const sums = (c: number[][]) => ({
  rows: c.map((_, r) => rowSum(c, r)), cols: Array.from({ length: ADDRESSES }, (_, k) => colSum(c, k)), all: c.reduce((x, _, r) => x + rowSum(c, r), 0),
});

/** Send one attack against one defence. The attacker's device is never a known one. */
export function simulate(attack: Attack, d: Defence): Omit<Run, "n"> {
  const cells = ACCOUNTS.map(() => Array<number>(ADDRESSES).fill(0)); // failed guesses that were checked
  const stopped = { address: 0, account: 0, site: 0 }, opened: number[] = [], tries = plan(attack);
  for (const t of tries) {
    if (d.address && colSum(cells, t.address) >= ADDRESS_LIMIT) { stopped.address++; continue; }
    if (d.account && rowSum(cells, t.account) >= ACCOUNT_LIMIT) { stopped.account++; continue; }
    if (d.site && sums(cells).all >= SITE_LIMIT) { stopped.site++; continue; }
    if (t.rank !== null && RANK[t.account] === t.rank) { if (!opened.includes(t.account)) opened.push(t.account); }
    else if (!opened.includes(t.account)) cells[t.account][t.address]++;
  }
  // Afterwards the ten owners sign in with the right password.
  const owners = ACCOUNTS.map((_, i): Owner => {
    if (d.devices && i !== NEW_PHONE) return "in"; // a known device has counters of its own
    if (d.address && SHARED.includes(i) && colSum(cells, 0) >= ADDRESS_LIMIT) return "refused";
    if (d.account && rowSum(cells, i) >= ACCOUNT_LIMIT) return "refused";
    return d.site && sums(cells).all >= SITE_LIMIT ? "extra" : "in";
  });
  const blocked = stopped.address + stopped.account + stopped.site;
  return { attack, defence: d, sent: tries.length, checked: tries.length - blocked, cells, stopped, opened, owners };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "toggle": return { ...s, defence: { ...s.defence, [a.key]: !s.defence[a.key] } };
    case "attack": return { ...s, attack: a.attack };
    case "run": return { ...s, runs: [...s.runs, { n: s.runs.length + 1, ...simulate(s.attack, s.defence) }] };
    case "reset": return init();
  }
}

export const refused = (r: Run) => r.owners.filter((o) => o === "refused").length;
export const extra = (r: Run) => r.owners.filter((o) => o === "extra").length;
const allOn = (d: Defence) => d.account && d.address && d.site && d.devices;

export function goals(s: State) {
  const any = (f: (r: Run) => boolean) => s.runs.some(f);
  return {
    held: any((r) => r.attack === "deep" && r.defence.account && r.opened.length === 0),
    past: any((r) => (r.attack === "spray" || r.attack === "spraySpread") && r.defence.account && r.opened.length === 2),
    weapon: any((r) => refused(r) === 10),
    spared: any((r) => r.attack === "lockout" && r.defence.account && r.defence.devices),
    left: any((r) => allOn(r.defence) && r.opened.length > 0),
  };
}
