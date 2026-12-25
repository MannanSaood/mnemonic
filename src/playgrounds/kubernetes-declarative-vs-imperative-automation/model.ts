// Declarative, imperative and idempotent: run a setup script again on a host that is half done.
//
// After this, the reader can answer: a setup run was cut off. Is it safe to run it again? (Only if
// each step compares the host with the wanted result. "Is it already there?" asks whether an earlier
// run came this far, and half a file is there too.)
//
// One setup job, written three ways, runs on three hosts at the same moments. The reader cuts runs
// off, changes the wanted setting or edits a host by hand, and compares what each run reports with
// what is really on the host.
// Simplified: four steps, two places where a run can be cut, one setting.
// Pure state + step, tested in tests/kubernetes-declarative-vs-imperative-automation.test.ts.

export const SCRIPTS = ["steps", "skip", "compare"] as const;
export type Script = (typeof SCRIPTS)[number];
export type Cut = "none" | "download" | "settings";
/** When the comparing script restarts a running service. */
export type Restart = "changed" | "running";

export interface Host {
  user: boolean;
  app: "none" | "half" | "whole";
  /** the timeout in the settings file, in seconds */ file: number | null;
  /** what the running service was started with */ service: { app: "half" | "whole"; timeout: number } | null;
}
export type Outcome = "green" | "failed" | "cut";
export interface Run { outcome: Outcome; notes: string[] }
export interface Side { host: Host; last: Run | null; /** runs that said success and left a wrong host */ lied: number; green: number }
export interface Found { lie: boolean; follow: boolean; stale: boolean; healed: boolean }
export interface State {
  sides: Record<Script, Side>;
  wanted: number;
  cut: Cut;
  restart: Restart;
  runs: number;
  /** a run was cut in the download and a full run came after it */ predicted: boolean;
  cutBefore: Cut;
  found: Found;
}
export type Action =
  | { type: "run" }
  | { type: "cut"; cut: Cut }
  | { type: "want"; timeout: number }
  | { type: "hand"; timeout: number }
  | { type: "restart"; restart: Restart }
  | { type: "reset" };

export const empty = (): Host => ({ user: false, app: "none", file: null, service: null });

/** What is wrong with the host, compared with what was asked for. */
export function wrong(h: Host, wanted: number): string[] {
  const out: string[] = [];
  if (!h.user) out.push("no user");
  if (h.app === "none") out.push("no program");
  if (h.app === "half") out.push("half a program");
  if (h.file === null) out.push("no settings");
  else if (h.file !== wanted) out.push(`the file says ${h.file} s`);
  if (!h.service) out.push("not running");
  else if (h.service.app === "half") out.push("the service crashes at start");
  else if (h.service.timeout !== wanted) out.push(`the service runs with ${h.service.timeout} s`);
  return out;
}

/** One run of one script, from the first step to the end, to a failure or to the cut. */
export function runScript(script: Script, before: Host, wanted: number, cut: Cut, restart: Restart): { host: Host; run: Run } {
  const h: Host = { ...before, service: before.service && { ...before.service } };
  const notes: string[] = [];
  const end = (outcome: Outcome) => ({ host: h, run: { outcome, notes } });
  let changed = false;

  // 1. the user
  if (!h.user) { h.user = true; notes.push("created the user"); }
  else if (script === "steps") { notes.push("useradd: the user already exists"); return end("failed"); }

  // 2. the program
  const fetch = script === "steps" || (script === "skip" ? h.app === "none" : h.app !== "whole");
  if (cut === "download") {
    if (fetch) {
      // the comparing script writes to a second file, so a cut leaves the real name alone
      if (script !== "compare") h.app = "half";
      notes.push(script === "compare" ? "cut: half a temporary file, the real name untouched" : "cut: half a program under the real name");
    } else notes.push("cut before anything changed");
    return end("cut");
  }
  if (fetch) { h.app = "whole"; changed = true; notes.push("downloaded the program"); }
  else notes.push(script === "skip" ? "program: is there, skipped" : "program: is right");

  // 3. the settings
  const write = script === "steps" || (script === "skip" ? h.file === null : h.file !== wanted);
  if (write) { h.file = wanted; changed = true; notes.push(`wrote the settings, ${wanted} s`); }
  else notes.push(script === "skip" ? "settings: are there, skipped" : "settings: are right");
  if (cut === "settings") { notes.push("cut before the service step"); return end("cut"); }

  // 4. the service
  const now = { app: h.app as "half" | "whole", timeout: h.file! };
  if (!h.service) { h.service = now; notes.push("started the service"); }
  else if (script === "compare") {
    const stale = h.service.app !== now.app || h.service.timeout !== now.timeout;
    if (restart === "changed" ? changed : stale) { h.service = now; notes.push("restarted the service"); }
    else notes.push(restart === "changed" ? "service: nothing changed in this run" : "service: runs what is on disk");
  } else notes.push("service: is running, nothing to start");
  return end("green");
}

const side = (): Side => ({ host: empty(), last: null, lied: 0, green: 0 });
export function init(): State {
  return {
    sides: { steps: side(), skip: side(), compare: side() }, wanted: 30, cut: "download", restart: "changed", runs: 0,
    predicted: false, cutBefore: "none", found: { lie: false, follow: false, stale: false, healed: false },
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "cut": return { ...s, cut: a.cut };
    case "want": return { ...s, wanted: a.timeout };
    case "restart": return { ...s, restart: a.restart };
    case "hand": {
      const sides = { ...s.sides };
      for (const k of SCRIPTS) if (sides[k].host.file !== null) sides[k] = { ...sides[k], host: { ...sides[k].host, file: a.timeout } };
      return { ...s, sides };
    }
    case "run": {
      const sides = { ...s.sides };
      const found = { ...s.found };
      for (const k of SCRIPTS) {
        const old = s.sides[k];
        const { host, run } = runScript(k, old.host, s.wanted, s.cut, s.restart);
        const green = run.outcome === "green", bad = wrong(host, s.wanted).length > 0;
        sides[k] = { host, last: run, lied: old.lied + (green && bad ? 1 : 0), green: old.green + (green ? 1 : 0) };
        if (k === "skip" && green && host.app === "half") found.lie = true;
        if (k === "compare" && green) {
          if (bad) found.stale = true;
          else {
            if (old.host.service && old.host.service.timeout !== s.wanted) found.follow = true;
            if (s.found.stale && s.restart === "running" && old.host.file === s.wanted && old.host.service?.timeout !== s.wanted) found.healed = true;
          }
        }
      }
      // the next run is a plain one, unless the reader cuts it again
      return { ...s, sides, runs: s.runs + 1, cut: "none", cutBefore: s.cut, predicted: s.predicted || (s.cutBefore === "download" && s.cut === "none"), found };
    }
  }
}
