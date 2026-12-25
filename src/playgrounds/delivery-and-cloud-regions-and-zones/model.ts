// A payment service in two zones, and four things that can go wrong.
//
// After this, the reader can answer: I have two copies of everything, so why am I down? (They are
// in the same zone.) And: what does the standby do about my own mistake? (It repeats it.)
//
// A small simulation. Hours and prices are the reader's own, and the start values are examples.
// Pure state + step, tested in tests/delivery-and-cloud-regions-and-zones.test.ts.

export type Zone = "A" | "B";
export type Backup = "none" | "region" | "elsewhere";
export type Fault = "disk" | "zone" | "region" | "mistake";
export const FAULTS: Fault[] = ["disk", "zone", "region", "mistake"];
export interface Setup { app1: Zone; app2: Zone; standby: "none" | Zone; queue: "A" | "both"; backup: Backup }
export interface Numbers { zoneHours: number; regionHours: number; restoreHours: number; backupEvery: number; appPrice: number; dbPrice: number; backupPrice: number }
export const START: Setup = { app1: "A", app2: "A", standby: "A", queue: "A", backup: "none" };
export const NUMBERS: Numbers = { zoneHours: 6, regionHours: 24, restoreHours: 4, backupEvery: 24, appPrice: 60, dbPrice: 200, backupPrice: 20 };
const SWITCH = 1 / 60; // one minute to switch over

/** down: hours. lost: hours of data, or Infinity when all of it is gone. */
export interface Outcome { down: number; lost: number; why: string }
export function outcome(s: Setup, n: Numbers, f: Fault): Outcome {
  const restore = (why: string): Outcome => ({ down: n.restoreHours, lost: n.backupEvery, why });
  const gone: Outcome = { down: Infinity, lost: Infinity, why: "There is no copy left anywhere. The data is gone." };
  if (f === "disk") {
    if (s.standby !== "none") return { down: SWITCH, lost: 0, why: "The standby has its own disk and takes over." };
    return s.backup === "none" ? gone : restore("Only the backup is left. You restore it and lose what came after it.");
  }
  if (f === "mistake") {
    if (s.backup === "none") return { ...gone, why: s.standby === "none" ? "The table is empty, and there is no backup." : "The standby has repeated the delete, and there is no backup." };
    return restore(s.standby === "none" ? "You restore the table from the backup." : "The standby has repeated the delete. The backup has not.");
  }
  if (f === "zone") {
    const left: string[] = [];
    if (s.app1 === "A" && s.app2 === "A") left.push("the app");
    if (s.standby !== "B") left.push("the database");
    if (s.queue === "A") left.push("the queue");
    if (left.length) return { down: n.zoneHours, lost: 0, why: `Everything of ${left.join(" and ")} was in zone A. You wait until the zone is back.` };
    return { down: SWITCH, lost: 0, why: "Each part has a copy in zone B. The standby takes over." };
  }
  if (s.backup === "elsewhere") return n.restoreHours < n.regionHours
    ? { down: n.restoreHours, lost: n.backupEvery, why: "Both zones are away. You build the service again in another region, from the backup." }
    : { down: n.regionHours, lost: 0, why: "Both zones are away. Waiting is quicker than building it again." };
  return { down: n.regionHours, lost: 0, why: "Both zones are away. You can only wait, and hope that the data comes back." };
}
export const price = (s: Setup, n: Numbers) => 2 * n.appPrice + n.dbPrice * (s.standby === "none" ? 1 : 2) + (s.backup === "none" ? 0 : s.backup === "region" ? n.backupPrice : 2 * n.backupPrice);
export const survived = (o: Outcome) => o.down <= SWITCH;

export interface State { setup: Setup; numbers: Numbers; fault: Fault | null; seen: Fault[]; sawAllInA: boolean }
export type Action = { type: "setup"; value: Partial<Setup> } | { type: "number"; key: keyof Numbers; value: number } | { type: "fail"; value: Fault } | { type: "reset" };
export const init = (): State => ({ setup: START, numbers: NUMBERS, fault: null, seen: [], sawAllInA: false });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "setup": return { ...s, setup: { ...s.setup, ...a.value }, fault: null, seen: [] };
    case "number": return Number.isFinite(a.value) && a.value >= 0 ? { ...s, numbers: { ...s.numbers, [a.key]: Math.min(100000, a.value) } } : s;
    case "fail": return { ...s, fault: a.value, seen: [...new Set([...s.seen, a.value])], sawAllInA: s.sawAllInA || (a.value === "zone" && s.setup.app1 === "A" && s.setup.app2 === "A") };
  }
}
