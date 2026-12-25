// One file through three environments, or a new build for each.
//
// After this, the reader can answer: we build the same commit again for production, so what is
// wrong with that? (The tests looked at another file. What they proved does not carry over.) And:
// why can we not simply promote? (If the settings are inside the file, it takes the settings of the
// test environment along. They have to come from outside.)
//
// Each build gives a new number and may contain a difference that nobody asked for. Checks are
// remembered for the number they ran on. Differences and their effects are fixed examples.
// Pure state + step, tested in tests/delivery-and-cloud-build-once-promote.test.ts.

export type Way = "promote" | "rebuild";
export interface Setup { settings: "inside" | "outside"; check: boolean; staging: Way; production: Way }
export const TESTS = "1,200 tests", LOAD = "load test";
export interface Stop { env: string; file: string; how: string; settings: string; checks: string[] }
export interface Run { setup: Setup; stops: Stop[]; /** checks that looked at the file in production */ proof: string[]; faults: string[]; blocked: string | null; builds: number }
export interface State { setup: Setup; run: Run | null; runs: number; seen: { unproven: boolean; wrongSettings: boolean; clean: boolean; blocked: boolean } }
export type Action = { type: "set"; value: Partial<Setup> } | { type: "run" } | { type: "reset" };

const FILES = ["a41f", "c07b", "e93d"];

export function ship(p: Setup): Run {
  const proof: Record<string, string[]> = {}, faults: string[] = [], stops: Stop[] = [];
  let builds = 1, file = FILES[0], inside = "test";
  const stop = (env: string, how: string, checks: string[]) => {
    proof[file] = [...(proof[file] ?? []), ...checks];
    stops.push({ env, file, how, settings: p.settings === "inside" ? `${inside}, inside the file` : `${env}, from outside`, checks });
  };
  stop("test", "built", [TESTS]);
  let rounding = false;
  if (p.staging === "rebuild") { file = FILES[builds++]; inside = "staging"; rounding = true; }
  stop("staging", p.staging === "rebuild" ? "built again" : "same file", [LOAD]);
  let blocked: string | null = null;
  if (p.settings === "outside" && p.check) blocked = "PAYMENT_TIMEOUT is missing in production. The new version refuses to start, and the old one goes on serving. You add the setting and start again.";
  if (p.production === "rebuild") {
    file = FILES[builds++]; inside = "production"; rounding = true;
    faults.push("The new build took a base image from this morning. Under load it runs out of memory. The load test had another file.");
  }
  stop("production", p.production === "rebuild" ? "built again" : "same file", []);
  if (rounding) faults.push("A package had a new version on the day of the second build. Invoices are off by a cent. The 1,200 tests ran before that, on another file.");
  if (p.settings === "inside" && inside !== "production") faults.push(`The file still carries the settings for ${inside}. Customers' payments go to the practice account of the payment service.`);
  if (p.settings === "outside" && !p.check) faults.push("PAYMENT_TIMEOUT is missing in production, and the program takes 0. Every payment is given up at once. Customers notice first.");
  return { setup: p, stops, proof: proof[file], faults, blocked, builds };
}

export const init = (): State => ({ setup: { settings: "inside", check: false, staging: "rebuild", production: "rebuild" }, run: null, runs: 0, seen: { unproven: false, wrongSettings: false, clean: false, blocked: false } });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "set": return { ...s, setup: { ...s.setup, ...a.value }, run: null };
    case "run": {
      const run = ship(s.setup), n = s.seen;
      return { ...s, run, runs: s.runs + 1, seen: {
        unproven: n.unproven || run.proof.length === 0,
        wrongSettings: n.wrongSettings || (s.setup.settings === "inside" && s.setup.production === "promote"),
        clean: n.clean || (run.faults.length === 0 && run.proof.length === 2),
        blocked: n.blocked || run.blocked !== null,
      } };
    }
  }
}
