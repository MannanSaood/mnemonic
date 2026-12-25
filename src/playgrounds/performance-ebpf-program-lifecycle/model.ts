// From source to a running eBPF program: who holds it?
//
// After this, the reader can answer: my agent restarts, what happens to its eBPF program, its map
// and the events in between, and which pins change that?
//
// An agent counts program starts. Five moments: loaded, attached, agent running, agent stopped,
// new agent running. The kernel frees an object when nobody holds it. An agent holds everything it
// opened, a link holds its program, a program holds its map, a pin holds what it names. Counts and
// survivors are worked out from those references alone. The rate and times are picked for the model.

export const PER_SECOND = 5;
export const RUN_S = 60, GAP_S = 8, AFTER_S = 60;
export const HAPPENED = PER_SECOND * (RUN_S + GAP_S + AFTER_S);

export type Obj = "link" | "prog" | "map";
export const OBJS: Obj[] = ["link", "prog", "map"];
export type Pins = Record<Obj, boolean>;
export const NO_PINS: Pins = { link: false, prog: false, map: false };

export type Moment = "loaded" | "attached" | "stopped" | "back";
export const MOMENTS: Moment[] = ["loaded", "attached", "stopped", "back"];

export type Holder = "agent" | "link" | "program" | "pin";
export type Holders = Record<Obj, Holder[]>;

/** Who holds each object of the first agent at a moment. An empty list means the kernel freed it. */
export function holders(pins: Pins, m: Moment): Holders {
  const agent = m === "loaded" || m === "attached";
  const link: Holder[] = [], prog: Holder[] = [], map: Holder[] = [];
  if (agent && m !== "loaded") link.push("agent");
  if (pins.link && m !== "loaded") link.push("pin");
  // The new agent takes over: it replaces the pinned link when it also shares the pinned map.
  if (m === "back" && pins.link && pins.map) link.length = 0;
  if (agent) prog.push("agent");
  if (link.length) prog.push("link");
  if (pins.prog) prog.push("pin");
  if (agent) map.push("agent");
  if (prog.length) map.push("program");
  if (pins.map) map.push("pin");
  if (m === "back" && pins.map) map.push("agent");
  return { link, prog, map };
}
export const alive = (h: Holders, o: Obj) => h[o].length > 0;

export interface Report { before: number; gap: number; after: number; reported: number; happened: number; missed: number; /** counted by the kernel, in a map the new agent does not read */ stranded: number }

/** What the new agent reports a minute after it started. */
export function report(pins: Pins): Report {
  const down = holders(pins, "stopped");
  const ran = alive(down, "link"); // the old program kept running while no agent did
  const shared = pins.map; // the new agent opens the same map
  const b = PER_SECOND * RUN_S, g = PER_SECOND * GAP_S, a = PER_SECOND * AFTER_S;
  const before = shared ? b : 0, gap = shared && ran ? g : 0;
  const reported = before + gap + a;
  // Link pinned, map not: the old program goes on counting into the map it holds.
  const stranded = !shared && ran ? b + g + a : 0;
  return { before, gap, after: a, reported, happened: b + g + a, missed: b + g + a - reported, stranded };
}
export const pinCount = (p: Pins) => OBJS.filter((o) => p[o]).length;
export const solved = (p: Pins) => report(p).missed === 0;

export type Guess = "goes-on" | "loaded-idle" | "gone";
export interface State { guess: Guess | null; moment: Moment; pins: Pins; seen: Moment[]; tried: Pins[] }
export type Action = { type: "guess"; value: Guess } | { type: "moment"; value: Moment } | { type: "pin"; obj: Obj } | { type: "reset" };
export const init = (): State => ({ guess: null, moment: "loaded", pins: NO_PINS, seen: ["loaded"], tried: [] });

export const revealed = (s: State) => s.seen.includes("stopped");
const same = (a: Pins, b: Pins) => OBJS.every((o) => a[o] === b[o]);
const finish = (s: State): State => (s.moment !== "back" || s.tried.some((t) => same(t, s.pins)) ? s : { ...s, tried: [...s.tried, s.pins] });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.value };
    case "moment": return finish({ ...s, moment: a.value, seen: s.seen.includes(a.value) ? s.seen : [...s.seen, a.value] });
    case "pin": return finish({ ...s, pins: { ...s.pins, [a.obj]: !s.pins[a.obj] } });
    case "reset": return init();
  }
}

/** One line on what happens at this moment with these pins. */
export function explain(pins: Pins, m: Moment): string {
  if (m === "loaded") return "The kernel checked the program and translated it. It has run zero times, because no event leads to it yet.";
  if (m === "attached") return "The link joins the program to the hook. Now each program start on the host runs it once and adds 1 in the map.";
  const h = holders(pins, "stopped");
  if (m === "stopped") {
    if (alive(h, "link")) return "No agent is running, and the count still goes up. The pin holds the link, the link holds the program, the program holds the map.";
    if (alive(h, "prog")) return "The program is still loaded, and nothing calls it. Its link had one holder, the agent, so the program was detached.";
    if (alive(h, "map")) return "The numbers are safe in the pinned map. The program is gone, so nobody adds to them.";
    return "The kernel closed the agent's file descriptors. Nobody held the link, so it went, then the program, then the map with the count.";
  }
  const r = report(pins);
  if (r.missed === 0) return "The new agent attached its own program to the same map, then replaced the old link. Counting never stopped.";
  if (r.stranded) return "Two programs now count each start. The old one adds to a map that the new agent does not know, and the new agent began at zero.";
  if (r.before) return `The new agent went on from the old total. The ${PER_SECOND * GAP_S} starts while no program was attached are gone for good.`;
  return "The new agent made a new map and began at zero. It has no idea that anything is missing.";
}
