// Purpose: after this, the reader can answer: "Our store confirms a write and syncs its log every ten
// seconds. What do we lose when a process, a machine or the whole room goes down?"
// Core insight: a write passes three places: the memory of the program, the memory of the operating
// system, and the disk. A crash wipes the first, a power cut the first two. What a copy on another
// machine is worth depends on whether both lose power together.
//
// Numbers worked out from stated assumptions: a sync takes 2 ms, one at a time. Every node takes every
// write, and a write is confirmed when two of three nodes have it in their log.
// Plain state + pure functions, tested without a browser.

export type Policy = "each" | "group" | "later";
export const POLICIES: Policy[] = ["each", "group", "later"];
export const POLICY_LABEL: Record<Policy, string> = { each: "Sync every write", group: "Sync a group every 5 ms", later: "Sync every 10 seconds" };
export type Crash = "process" | "machine" | "room";
export const CRASHES: Crash[] = ["process", "machine", "room"];
export const CRASH_LABEL: Record<Crash, string> = { process: "The program on one node", machine: "The power of one node", room: "The power of all three" };
export const SYNC_MS = 2;
export const GROUP_MS = 5;
export const LATER_S = 10;
export const RATES = [100, 1000, 5000]; // writes a second
export const NETWORK_MS = 1; // to the second node and back

export interface Speed { keepsUp: boolean; most: number; answer: number }
/** How many writes a second the log can take, and how long a customer waits for "saved". */
export function speed(policy: Policy, rate: number): Speed {
  if (policy === "each") {
    const most = 1000 / SYNC_MS, use = rate / most;
    // One sync at a time, evenly spaced writes: no queue below the limit.
    return { keepsUp: use < 1, most, answer: NETWORK_MS + SYNC_MS };
  }
  if (policy === "group") return { keepsUp: true, most: Infinity, answer: NETWORK_MS + GROUP_MS / 2 + SYNC_MS };
  return { keepsUp: true, most: Infinity, answer: NETWORK_MS };
}
export interface Damage { fromNode: number; forGood: number; where: string }
/** `since` is the time in seconds since the last sync, for the ten-second policy. */
export function crash(policy: Policy, kind: Crash, rate: number, since: number): Damage {
  // With the first two policies nothing is confirmed before it is on disk.
  const unsynced = policy === "later" ? Math.round(rate * since) : 0;
  if (kind === "process") return { fromNode: 0, forGood: 0, where: "The operating system still has the log and writes it out." };
  if (kind === "machine") return { fromNode: unsynced, forGood: 0, where: unsynced ? "This node lost them. The other nodes have them and send them again." : "Everything confirmed was on the disk." };
  return { fromNode: unsynced, forGood: unsynced, where: unsynced ? "All three had them only in memory." : "Everything confirmed was on the disk." };
}

/* ---------------- state ---------------- */

export interface State { policy: Policy; rate: number; since: number; crash: Crash | null; seen: string[]; predict: string | null; revealed: boolean }
export type Action =
  | { type: "policy"; policy: Policy } | { type: "rate"; rate: number } | { type: "since"; since: number }
  | { type: "crash"; crash: Crash } | { type: "predict"; value: string } | { type: "reset" };
export const PREDICT_ANSWER = "none";
export const init = (): State => ({ policy: "later", rate: 1000, since: 7, crash: null, seen: [], predict: null, revealed: false });
const note = (s: State): State => (s.crash ? { ...s, seen: [...new Set([...s.seen, `${s.policy}:${s.rate}:${s.crash}`])], revealed: s.revealed || (s.policy === "later" && s.crash === "process") } : s);
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    case "policy": return note({ ...s, policy: a.policy });
    case "rate": return note({ ...s, rate: a.rate });
    case "since": return { ...s, since: Math.min(LATER_S, Math.max(0, a.since)) };
    case "crash": return note({ ...s, crash: a.crash });
  }
}
export const CHALLENGES = [
  { id: "lose", text: "Lose confirmed writes for good." },
  { id: "slow", text: "Find a rate at which syncing every write no longer keeps up." },
  { id: "both", text: "Survive a power cut in the whole room at 5,000 writes a second." },
] as const;
export const challengeDone = (s: State, id: (typeof CHALLENGES)[number]["id"]) => s.seen.some((key) => {
  const [p, r, c] = key.split(":"), policy = p as Policy, rate = Number(r);
  if (id === "lose") return crash(policy, c as Crash, rate, 5).forGood > 0;
  if (id === "slow") return !speed(policy, rate).keepsUp;
  return policy === "group" && rate === 5000 && c === "room";
});
