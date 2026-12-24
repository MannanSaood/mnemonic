// Key agreement: the reader is the relay between a backup agent and a storage vault.
//
// After this, the reader can answer: two servers sent each other one number and got the same
// key. Who could read the backup? (Someone who only listens cannot, if the numbers are large
// enough. Someone who can change the messages can, by agreeing on one key with each side,
// unless a signature shows whose number it is.) And: a disk is stolen later. Which old backups
// open? (With one fixed key pair, all recorded ones. With a fresh pair per backup, none.)
//
// The arithmetic is real, on numbers small enough to print: A = g^a mod p, B = g^b mod p.
// Simplified: the listener searches by trying each private number in turn. Better methods exist.
// Pure state + step, tested in tests/security-diffie-hellman-key-exchange.test.ts.

export interface Group { digits: 3 | 7 | 10; p: number; g: number }
/** p is prime and g generates every number from 1 to p - 1. */
export const GROUPS: Group[] = [
  { digits: 3, p: 467, g: 2 },
  { digits: 7, p: 1000003, g: 2 },
  { digits: 10, p: 2147483647, g: 7 },
];
export const groupOf = (digits: Group["digits"]) => GROUPS.find((x) => x.digits === digits)!;

export function modPow(base: number, exp: number, p: number): number {
  let r = 1n, b = BigInt(base), e = BigInt(exp);
  const m = BigInt(p);
  while (e > 0n) {
    if (e & 1n) r = (r * b) % m;
    b = (b * b) % m;
    e >>= 1n;
  }
  return Number(r);
}

/** A repeatable "random" private number from 2 to p - 2. */
export function secretNumber(who: string, night: number, p: number): number {
  let h = 2166136261;
  for (const c of `${who}/${night}/${p}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return 2 + ((h ^ (h >>> 16)) >>> 0) % (p - 3);
}

export interface Tonight { night: number; group: Group; a: number; b: number; m: number; A: number; B: number; M: number }
export interface Settings { digits: Group["digits"]; signed: boolean; fresh: boolean }
/** Which of the two messages the relay replaces with its own number. */
export interface Swaps { up: boolean; down: boolean }

export type Outcome = "stored" | "refused" | "broken";
export type Way = "middle" | "search" | "theft";
export interface Night extends Tonight, Settings {
  swaps: Swaps;
  /** null when the agent refused before making a key */
  agentKey: number | null;
  vaultKey: number | null;
  /** keys the relay can compute by itself, one per side */
  withAgent: number | null;
  withVault: number | null;
  outcome: Outcome;
  /** the ways in which this backup was read */
  read: Way[];
}
export interface Search { night: number; tried: number; value: number; found: number | null }
export interface Theft { nights: number; opened: number; fresh: boolean }

export interface State { settings: Settings; swaps: Swaps; nights: Night[]; search: Search | null; tries: number; thefts: Theft[] }
export type Action =
  | { type: "set"; patch: Partial<Settings> }
  | { type: "swap"; patch: Partial<Swaps> }
  | { type: "run" }
  | { type: "search"; count: number }
  | { type: "steal" }
  | { type: "reset" };

export const init = (): State => ({
  settings: { digits: 3, signed: false, fresh: false },
  swaps: { up: false, down: false },
  nights: [], search: null, tries: 0, thefts: [],
});

/** The numbers for the next backup. With a fixed pair, the vault uses night 0's number for ever. */
export function tonight(s: State): Tonight {
  const night = s.nights.length + 1, group = groupOf(s.settings.digits), { p, g } = group;
  const a = secretNumber("agent", night, p), b = secretNumber("vault", s.settings.fresh ? night : 0, p), m = secretNumber("relay", night, p);
  return { night, group, a, b, m, A: modPow(g, a, p), B: modPow(g, b, p), M: modPow(g, m, p) };
}

export function runNight(t: Tonight, set: Settings, swaps: Swaps): Night {
  const p = t.group.p, base = { ...t, ...set, swaps };
  const withAgent = swaps.down ? modPow(t.A, t.m, p) : null;
  const withVault = swaps.up ? modPow(t.B, t.m, p) : null;
  const vaultKey = modPow(swaps.up ? t.M : t.A, t.b, p);
  // The vault signs the pair of numbers it saw. Any swap makes that differ from what the agent saw.
  if (set.signed && (swaps.up || swaps.down)) return { ...base, agentKey: null, vaultKey, withAgent, withVault, outcome: "refused", read: [] };
  const agentKey = modPow(swaps.down ? t.M : t.B, t.a, p);
  return {
    ...base, agentKey, vaultKey, withAgent, withVault,
    // One swap leaves the two sides with different keys, so the vault cannot decrypt the backup.
    outcome: swaps.up === swaps.down ? "stored" : "broken",
    // Reading needs the key the agent used, which the relay has only after swapping the vault's number.
    read: swaps.down ? ["middle"] : [],
  };
}

const withRead = (s: State, open: (n: Night) => boolean, way: Way) =>
  s.nights.map((n) => (open(n) && !n.read.includes(way) ? { ...n, read: [...n.read, way] } : n));

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "set": return { ...s, settings: { ...s.settings, ...a.patch } };
    case "swap": return { ...s, swaps: { ...s.swaps, ...a.patch } };
    case "run": return { ...s, nights: [...s.nights, runNight(tonight(s), s.settings, s.swaps)], search: null };
    case "search": {
      const n = s.nights[s.nights.length - 1];
      if (!searchable(n) || s.search?.found) return s;
      const { p, g } = n.group;
      let { tried, value } = s.search ?? { tried: 0, value: 1 };
      let found: number | null = null;
      for (let i = 0; i < a.count && found === null && tried < p - 1; i++) {
        tried++;
        value = (value * g) % p; // stays below 2^53: value < 2^31 and g is small
        if (value === n.A) found = tried;
      }
      const t: State = { ...s, search: { night: n.night, tried, value, found }, tries: s.tries + tried - (s.search?.tried ?? 0) };
      return found === null ? t : { ...t, nights: withRead(t, (x) => x.night === n.night, "search") };
    }
    // The thief gets the vault's stored private number and a recording of every message.
    case "steal": {
      if (!s.nights.length) return s;
      const nights = withRead(s, opensWithDisk, "theft");
      return { ...s, nights, thefts: [...s.thefts, { nights: nights.length, opened: nights.filter(opensWithDisk).length, fresh: nights.every((n) => n.fresh) }] };
    }
    case "reset": return init();
  }
}

/** Is there a backup to search for? Not when the relay already has the agent's key, or none was made. */
export const searchable = (n: Night | undefined): n is Night => !!n && !n.swaps.down && n.outcome !== "refused";
/** The stored number makes the vault's key again, which helps only if the agent used that key too. */
export const opensWithDisk = (n: Night) => !n.fresh && n.outcome === "stored" && !n.swaps.down;

export const secretly = (n: Night) => n.read.includes("middle") && n.outcome === "stored";

export function goals(s: State) {
  return {
    listen: s.nights.some((n) => !n.swaps.up && !n.swaps.down),
    search: s.nights.some((n) => n.read.includes("search")),
    middle: s.nights.some(secretly),
    refused: s.nights.some((n) => n.outcome === "refused"),
    fresh: s.thefts.some((t) => t.nights >= 3 && t.opened === 0 && t.fresh),
  };
}

export const outcomeText: Record<Outcome, string> = {
  stored: "Stored. Both servers report success",
  broken: "Failed. The vault cannot decrypt it, and somebody will look into it",
  refused: "Refused. The signature does not fit the numbers the agent saw, so it sends nothing",
};
