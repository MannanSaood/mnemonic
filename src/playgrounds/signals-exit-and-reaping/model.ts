// Signals, exit and reaping playground: an invoice PDF service in a container. Each render
// request starts a headless browser, which starts two helper processes of its own.
//
// After this, the reader can answer: when `docker stop` sends SIGTERM to PID 1, who actually
// receives it, and who calls wait() for processes whose parent died? (The kernel drops signals
// to PID 1 unless PID 1 has a handler; a shell wrapper keeps the app from ever seeing SIGTERM;
// orphans are reparented to PID 1, and only a PID 1 that waits for any child reaps them.
// exec form gets the signal to the app; a small init such as tini reaps the orphans.)
//
// The reader picks the entrypoint (start.sh without exec, or exec), with or without tini, and
// with or without a SIGTERM handler in the app, then runs `docker stop` and watches the
// timeline: who gets the signal, how long the stop takes, how many renders in flight are cut.
// Renders can finish, or time out and be killed (one PID or the whole process group); helper
// processes can exit. The process table shows PID, PPID and state (R running, S sleeping,
// Z zombie), so the reader sees orphans reparented to PID 1 and zombies pile up when PID 1 is
// an app that never waits for them. Break it: run hours of traffic until zombies use up the
// container's pids.max and new renders fail with EAGAIN.
//
// Rules modelled (checked against pid_namespaces(7), signal(7), wait(2), the Docker and
// Kubernetes docs, tini, and the Go, Node and libuv sources):
// - SIGTERM to PID 1 of a PID namespace is delivered only if PID 1 has a handler; SIGKILL from
//   the host always is. When PID 1 exits, the kernel SIGKILLs everything else in the namespace.
// - Go's runtime, as PID 1 with no handler, exits by itself with 128+15. Node's built-in
//   handler re-raises the signal with the default action, which the kernel drops for PID 1, so
//   Node keeps running; CPython and Rust install no SIGTERM handler.
// - A shell waiting for its foreground job collects any child (waitpid(-1)), so a shell as
//   PID 1 reaps orphans. Language runtimes wait only for the PIDs they started.
// - tini forwards signals to its one child, reaps every orphan, and exits when its child exits.
// Plain state + a pure step function, so it can be tested without a browser.

export type Entry = "shell" | "exec";
export type Lang = "go" | "python" | "typescript" | "rust";
export type Role = "init" | "shell" | "app" | "render" | "helper";
export type PState = "R" | "S" | "Z";

export interface Proc { pid: number; ppid: number; cmd: string; role: Role; state: PState; dur: number }
export interface TimelineStep { t: number; text: string; bad?: boolean }
export interface Run { config: string; lang: Lang; stopS: number; dropped: number; exit: number; zombies: number; inflight: number }
export interface Event { id: number; ok: boolean; text: string; path: string[] }

export const PIDS_MAX = 64; // the container's pids.max
export const RENDERS_PER_HOUR = 120;
export const TIMEOUTS_PER_HOUR = 4;
export const DURATIONS = [3, 6, 2, 8, 4, 5]; // seconds a render still needs, in turn
export const START_RENDERS = 3;

export interface State {
  entry: Entry;
  init: boolean;
  handler: boolean;
  grace: 10 | 30;
  up: boolean;
  procs: Proc[];
  nextPid: number;
  nextDur: number;
  uptimeH: number;
  completed: number;
  timedOut: number;
  failed: number;
  peakZombies: number;
  timeline: TimelineStep[];
  runs: Run[];
  events: Event[];
  nextEvent: number;
  prediction: "drain" | "cut" | "wait" | null;
}

export type Action =
  | { type: "config"; entry?: Entry; init?: boolean; handler?: boolean; grace?: 10 | 30 }
  | { type: "request" }
  | { type: "finish"; pid: number }
  | { type: "kill"; pid: number }
  | { type: "killGroup"; pid: number }
  | { type: "exit"; pid: number }
  | { type: "hours"; n: number }
  | { type: "stop"; lang: Lang }
  | { type: "deploy" }
  | { type: "predict"; value: "drain" | "cut" | "wait" }
  | { type: "reset" };

// ------------------------------------------------------------------ helpers

export const find = (st: State, pid: number) => st.procs.find((p) => p.pid === pid);
export const pid1 = (st: State) => find(st, 1);
export const zombies = (st: State) => st.procs.filter((p) => p.state === "Z").length;
export const tasks = (st: State) => st.procs.length;
export const inflight = (st: State) => st.procs.filter((p) => p.role === "render" && p.state !== "Z");
export const isOrphan = (st: State, p: Proc) => p.role === "helper" && find(st, p.ppid)?.role !== "render";

export function configLabel(c: { entry: Entry; init: boolean; handler: boolean }): string {
  return `${c.entry === "shell" ? "start.sh, no exec" : "exec form"} · ${c.init ? "tini" : "no init"} · ${c.handler ? "drain handler" : "no handler"}`;
}

/** The container's starting processes for a configuration. */
function boot(entry: Entry, init: boolean): { procs: Proc[]; nextPid: number } {
  const chain: { cmd: string; role: Role }[] = [];
  if (init) chain.push({ cmd: entry === "shell" ? "tini -- ./start.sh" : "tini -- ./server", role: "init" });
  if (entry === "shell") chain.push({ cmd: "sh ./start.sh", role: "shell" });
  chain.push({ cmd: "./server", role: "app" });
  // PID 1 first; the shell's setup steps used PIDs 2-6, so later processes start at 7.
  const pids = chain.map((_, i) => (i === 0 ? 1 : 6 + i));
  const procs: Proc[] = chain.map((c, i) => ({ pid: pids[i], ppid: i === 0 ? 0 : pids[i - 1], cmd: c.cmd, role: c.role, state: "S", dur: 0 }));
  return { procs, nextPid: 20 };
}

const appPid = (st: State) => st.procs.find((p) => p.role === "app")!.pid;

/** Does `parent` call wait() for `child`? Runtimes wait only for the PIDs they started. */
function waitsFor(parent: Proc, child: Proc): boolean {
  if (parent.state === "Z") return false;
  if (parent.role === "init" || parent.role === "shell") return true; // waitpid(-1): any child
  if (parent.role === "render") return true; // the browser waits for its helpers
  return parent.role === "app" && child.role === "render"; // the runtime waits for what it spawned
}

/** A process exits. Its live children go to PID 1; it is reaped at once if its parent waits for it, else it is a zombie. */
function die(procs: Proc[], pid: number): Proc[] {
  let ps = procs.map((p) => (p.ppid === pid ? { ...p, ppid: 1 } : p));
  const me = ps.find((p) => p.pid === pid)!;
  const parent = ps.find((p) => p.pid === me.ppid);
  ps = parent && waitsFor(parent, me) ? ps.filter((p) => p.pid !== pid) : ps.map((p) => (p.pid === pid ? { ...p, state: "Z" as PState } : p));
  // Zombie children handed to a PID 1 that waits for any child are reaped now.
  const one = ps.find((p) => p.pid === 1);
  if (one && (one.role === "init" || one.role === "shell")) ps = ps.filter((p) => !(p.state === "Z" && p.ppid === 1));
  return ps;
}

function log(st: State, ok: boolean, text: string, path: string[]): State {
  return { ...st, events: [{ id: st.nextEvent, ok, text, path }, ...st.events].slice(0, 6), nextEvent: st.nextEvent + 1 };
}

function track(st: State): State {
  return { ...st, peakZombies: Math.max(st.peakZombies, zombies(st)) };
}

/** Start one render: the browser and two helpers. Fails with EAGAIN when pids.max is reached. */
function spawnRender(st: State): { st: State; pid: number | null } {
  if (tasks(st) + 3 > PIDS_MAX) return { st: { ...st, failed: st.failed + 1 }, pid: null };
  const pid = st.nextPid;
  const app = appPid(st);
  const dur = DURATIONS[st.nextDur % DURATIONS.length];
  const procs: Proc[] = [
    ...st.procs,
    { pid, ppid: app, cmd: "chromium --headless", role: "render", state: "S", dur },
    { pid: pid + 1, ppid: pid, cmd: "chromium --type=renderer", role: "helper", state: "R", dur: 0 },
    { pid: pid + 2, ppid: pid, cmd: "chromium --type=gpu", role: "helper", state: "R", dur: 0 },
  ];
  return { st: { ...st, procs, nextPid: pid + 3, nextDur: st.nextDur + 1 }, pid };
}

function killGroup(st: State, pid: number): State {
  const helpers = st.procs.filter((p) => p.ppid === pid && p.state !== "Z").map((p) => p.pid);
  let procs = die(st.procs, pid);
  for (const h of helpers) procs = die(procs, h);
  return { ...st, procs, timedOut: st.timedOut + 1 };
}

// ------------------------------------------------------------------ init and step

export function fresh(entry: Entry, init: boolean, handler: boolean, grace: 10 | 30, runs: Run[] = [], prediction: State["prediction"] = null, nextEvent = 1): State {
  const b = boot(entry, init);
  let st: State = {
    entry, init, handler, grace, up: true, procs: b.procs, nextPid: b.nextPid, nextDur: 0,
    uptimeH: 0, completed: 0, timedOut: 0, failed: 0, peakZombies: 0,
    timeline: [], runs, events: [], nextEvent, prediction,
  };
  for (let i = 0; i < START_RENDERS; i++) st = spawnRender(st).st;
  return st;
}

export function init(): State {
  return fresh("shell", false, true, 10);
}

function name(p: Proc | undefined): string {
  return p ? `${p.pid} (${p.role === "app" ? "server" : p.role === "shell" ? "sh" : p.role === "init" ? "tini" : p.cmd})` : "?";
}

/** docker stop: SIGTERM to PID 1, SIGKILL after the grace period. Returns the stopped container. */
function stop(st: State, lang: Lang): State {
  const one = pid1(st)!;
  const live = inflight(st);
  const n = live.length;
  const longest = live.reduce((m, p) => Math.max(m, p.dur), 0);
  const g = st.grace;
  const tl: TimelineStep[] = [{ t: 0, text: `docker stop: SIGTERM to PID 1, ${name(one)}.` }];
  let stopS = 0, dropped = 0, exit = 0;

  const killAll = (t: number, why: string, code: number) => {
    tl.push({ t, text: why, bad: true });
    if (n) tl.push({ t, text: `The kernel SIGKILLs every process left in the namespace: ${n} render${n === 1 ? "" : "s"} cut mid-request.`, bad: true });
    stopS = t; dropped = n; exit = code;
  };
  const drain = (who: string) => {
    tl.push({ t: 0, text: `${who} runs its handler: stops accepting, finishes the ${n} render${n === 1 ? "" : "s"} in flight.` });
    if (longest > g) {
      const cut = live.filter((p) => p.dur > g).length;
      tl.push({ t: g, text: `Grace period over: SIGKILL. ${cut} slow render${cut === 1 ? "" : "s"} cut.`, bad: true });
      stopS = g; dropped = cut; exit = 137;
    } else {
      tl.push({ t: longest, text: `Last render done. The server exits 0${one.role === "init" ? "; tini exits with its child's status" : ""}.` });
      stopS = longest; dropped = 0; exit = 0;
    }
  };
  const ignoredThenKill = (why: string, extra?: string) => {
    tl.push({ t: 0, text: why, bad: true });
    if (extra) tl.push({ t: 0, text: extra, bad: true });
    tl.push({ t: g / 2, text: "The server keeps accepting renders. It never heard the signal.", bad: true });
    killAll(g, `${g} s grace period over: SIGKILL to PID 1 from the host, which always gets through. Exit 137.`, 137);
  };

  if (one.role === "shell") {
    ignoredThenKill("sh has no SIGTERM handler, so the kernel drops the signal: PID 1 gets only signals it handles.",
      st.handler ? "The server's drain handler never runs: sh is waiting for it and passes nothing on." : undefined);
  } else if (one.role === "app") {
    if (st.handler) drain("The server is PID 1 and");
    else if (lang === "go") killAll(0, "Go's runtime catches SIGTERM, re-raises it, sees that PID 1 ignored it, and exits 143 itself, mid-request.", 143);
    else if (lang === "typescript") ignoredThenKill("Node's built-in handler re-raises SIGTERM with the default action, and the kernel drops that for PID 1. Node keeps running.");
    else ignoredThenKill(`${lang === "python" ? "CPython" : "A Rust binary"} installs no SIGTERM handler, so the kernel drops the signal to PID 1.`);
  } else {
    const child = find(st, 7)!;
    tl.push({ t: 0, text: `tini forwards SIGTERM to its child, ${name(child)}.` });
    if (child.role === "shell") {
      tl.push({ t: 0, text: "sh is not PID 1, so the default action applies: sh dies at once (143). The server is orphaned to tini.", bad: true });
      killAll(0, "tini's child has exited, so tini exits 143. PID 1 is gone.", 143);
    } else if (st.handler) drain("The server");
    else killAll(0, "The server is not PID 1 and has no handler, so the default action applies: it dies at once (143).", 143);
  }

  const run: Run = { config: configLabel(st), lang, stopS, dropped, exit, zombies: zombies(st), inflight: n };
  return { ...st, up: false, procs: [], timeline: tl, runs: [...st.runs, run].slice(-6) };
}

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "reset":
      return init();
    case "predict":
      return { ...st, prediction: a.value };
    case "config": {
      const entry = a.entry ?? st.entry, ini = a.init ?? st.init, handler = a.handler ?? st.handler, grace = a.grace ?? st.grace;
      return fresh(entry, ini, handler, grace, st.runs, st.prediction, st.nextEvent);
    }
    case "deploy":
      return fresh(st.entry, st.init, st.handler, st.grace, st.runs, st.prediction, st.nextEvent);
    case "stop":
      if (!st.up) return st;
      return stop(st, a.lang);
  }
  if (!st.up) return st;
  switch (a.type) {
    case "request": {
      const r = spawnRender(st);
      if (r.pid === null) return log(r.st, false, `fork/exec chromium: resource temporarily unavailable (EAGAIN). ${tasks(st)} tasks, pids.max ${PIDS_MAX}.`, ["server", "clone", "EAGAIN"]);
      return log(r.st, true, `Render started: chromium ${r.pid} and helpers ${r.pid + 1}, ${r.pid + 2}.`, ["server", "fork+exec", `${r.pid}`]);
    }
    case "finish": {
      const p = find(st, a.pid);
      if (!p || p.role !== "render" || p.state === "Z") return st;
      let procs = st.procs;
      for (const h of procs.filter((x) => x.ppid === p.pid && x.state !== "Z")) procs = die(procs, h.pid);
      procs = die(procs, p.pid);
      return track(log({ ...st, procs, completed: st.completed + 1 }, true, `Render ${p.pid} done. Its helpers exited and chromium waited for them; the server waited for chromium. Nothing left behind.`, [`${p.pid + 1}`, `wait`, `${p.pid}`, "wait", "server"]));
    }
    case "kill": {
      const p = find(st, a.pid);
      if (!p || p.role !== "render" || p.state === "Z") return st;
      const kids = st.procs.filter((x) => x.ppid === p.pid && x.state !== "Z").map((x) => x.pid);
      const procs = die(st.procs, p.pid);
      const one = procs.find((x) => x.pid === 1)!;
      return track(log({ ...st, procs, timedOut: st.timedOut + 1 }, false,
        `Timeout: SIGKILL to ${p.pid} only. The server reaped it. Helpers ${kids.join(", ")} are orphans, still running, now children of PID 1 (${name(one)}).`,
        ["timeout", `kill ${p.pid}`, "orphans → 1"]));
    }
    case "killGroup": {
      const p = find(st, a.pid);
      if (!p || p.role !== "render" || p.state === "Z") return st;
      const s2 = track(killGroup(st, p.pid));
      const z = zombies(s2) - zombies(st);
      return log(s2, z === 0, z
        ? `Timeout: SIGKILL to group ${p.pid}. All three died. The server reaped chromium, but the helpers went to PID 1, which never waits for them: ${z} new zombies.`
        : `Timeout: SIGKILL to group ${p.pid}. All three died; PID 1 (${name(pid1(s2))}) waited for the orphaned helpers. No zombies.`,
        ["timeout", `kill -${p.pid}`, z ? "Z" : "reaped"]);
    }
    case "exit": {
      const p = find(st, a.pid);
      if (!p || p.role !== "helper" || p.state === "Z") return st;
      const orphan = isOrphan(st, p);
      const procs = die(st.procs, p.pid);
      const zombie = procs.some((x) => x.pid === p.pid);
      const s2 = track({ ...st, procs });
      return log(s2, !zombie, zombie
        ? `Helper ${p.pid} exited. Its parent is PID 1, the server, which never calls wait() for it: zombie, holding its PID.`
        : orphan ? `Helper ${p.pid} exited. PID 1 (${name(pid1(st))}) waits for any child, so it was reaped at once.` : `Helper ${p.pid} exited and chromium reaped it.`,
        [`${p.pid}`, "exit", zombie ? "Z" : "reaped"]);
    }
    case "hours": {
      let s = st;
      for (let h = 0; h < a.n; h++) {
        // A few renders time out and are killed with their process group...
        for (let i = 0; i < TIMEOUTS_PER_HOUR; i++) {
          const r = spawnRender(s);
          s = r.pid === null ? r.st : killGroup(r.st, r.pid);
        }
        // ...and the rest finish cleanly, if there is a PID left to start them.
        const rest = RENDERS_PER_HOUR - TIMEOUTS_PER_HOUR;
        const blocked = tasks(s) + 3 > PIDS_MAX;
        s = track({ ...s, uptimeH: s.uptimeH + 1, completed: s.completed + (blocked ? 0 : rest), failed: s.failed + (blocked ? rest : 0) });
      }
      const z = zombies(s);
      const full = tasks(s) + 3 > PIDS_MAX;
      return log(s, !full && z === 0,
        full ? `${s.uptimeH} h up: ${z} zombies and ${tasks(s)} tasks of pids.max ${PIDS_MAX}. New renders fail with EAGAIN.`
          : `${s.uptimeH} h up: ${s.timedOut} renders timed out, ${z} zombie${z === 1 ? "" : "s"}, ${tasks(s)} of ${PIDS_MAX} PIDs used.`,
        ["traffic", `+${a.n} h`, `${z} Z`]);
    }
  }
  return st;
}

/** The guided scenarios, as action lists (the tests play them). */
export const SCENARIO_DEFAULT: Action[] = [{ type: "stop", lang: "go" }];
export const SCENARIO_EXEC: Action[] = [{ type: "config", entry: "exec" }, { type: "stop", lang: "go" }];
export const SCENARIO_ZOMBIES: Action[] = [{ type: "config", entry: "exec" }, { type: "hours", n: 12 }];
export const SCENARIO_TINI: Action[] = [{ type: "config", entry: "exec", init: true }, { type: "hours", n: 12 }, { type: "stop", lang: "go" }];
