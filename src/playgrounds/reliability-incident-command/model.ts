// After this, the reader can answer: why do five engineers without roles fix an outage no faster
// than one, and what do command, operations and communication each change?
// A deterministic, minute-by-minute incident. The rules are assumptions, stated on screen:
// people without assignments start at the same graph, stakeholders interrupt whoever they find,
// and two people changing production at once undo each other's work.

export const PEOPLE = ["Ana", "Ben", "Chloe", "Dev", "Emi"] as const;
export const JOIN = 5; // minutes until everybody is in the channel
export const BRIEF = 2; // minutes the commander needs to hand out work
export const HORIZON = 160;
export const FAILED_PER_MIN = 40;
/** Places to look, most obvious first. Only the deploy is guilty. */
export const LEADS = [
  { id: "db", label: "Database", short: "DB", minutes: 12 },
  { id: "provider", label: "Card provider", short: "Card", minutes: 10 },
  { id: "deploy", label: "14:02 deploy", short: "Deploy", minutes: 10 },
  { id: "network", label: "Network", short: "Net", minutes: 10 },
] as const;
const CULPRIT = 2;
export const ROLLBACK = 5;
export const FIND_BUG = 25;
export const SHIP_FIX = 15;
export const CLASH = 12; // two uncoordinated changes: both have to be undone
export const HANDOVER = 4; // the commander finds someone to make the change

export type Role = "debug" | "command" | "ops" | "comms" | "off";
export const ROLE_NAME: Record<Role, string> = { debug: "No role", command: "Command", ops: "Operations", comms: "Communication", off: "Not on the call" };
export type Plan = "mitigate" | "cause";
export interface Config { roles: Role[]; plan: Plan; commanderDebugs: boolean }

export type Kind = "join" | "check" | "repeat" | "interrupted" | "command" | "comms" | "bug" | "change" | "clash" | "wait";
export interface Slot { kind: Kind; what: string }
export interface Run {
  config: Config;
  /** One row per person on the call, one slot per minute up to mitigation. */
  lanes: { person: string; role: Role; slots: Slot[] }[];
  mitigated: number | null;
  found: number | null;
  /** Minutes at which customers were told something. */
  updates: number[];
  failed: number;
  repeated: number;
  interrupted: number;
  clash: boolean;
}

export function simulate(config: Config): Run {
  const team = PEOPLE.map((person, i) => ({ person, role: config.roles[i], slots: [] as Slot[] })).filter((p) => p.role !== "off");
  const has = (r: Role) => team.some((p) => p.role === r);
  const commander = team.find((p) => p.role === "command");
  const comms = has("comms");
  const workers = team.filter((p) => p.role === "debug" || p.role === "ops" || (p === commander && config.commanderDebugs));
  // The commander can only hand out work while not lost in a graph of their own.
  const ordersFrom = !commander ? Infinity : config.commanderDebugs ? JOIN + LEADS[0].minutes + BRIEF : JOIN + BRIEF;

  const cleared = new Set<number>(); // leads the whole channel knows the answer to
  const claimed = new Set<number>(); // leads the commander has given to somebody
  const checkedOnce = new Set<number>();
  const st = workers.map(() => ({ lead: -1, left: 0, next: 0, first: false }));
  let found: number | null = null, stage: "look" | "handover" | "bug" | "change" | "done" = "look", stageLeft = 0, actor = -1, clash = false;
  let mitigated: number | null = null;

  for (let t = 0; t < HORIZON && mitigated === null; t++) {
    const orders = t >= ordersFrom;
    for (const p of team) {
      if (t < JOIN) { p.slots.push({ kind: "join", what: "Joining the channel" }); continue; }
      const w = workers.indexOf(p);
      if (p.role === "comms") { p.slots.push({ kind: "comms", what: "Updating customers and support" }); continue; }
      if (p.role === "command" && w < 0) { p.slots.push({ kind: "command", what: t < ordersFrom ? "Handing out the first checks" : comms ? "Tracking, deciding, assigning" : "Coordinating and answering questions" }); continue; }
      // Without a communications lead or a commander, questions land on whoever is working.
      if (!comms && (!commander || config.commanderDebugs) && (t - JOIN) % 10 >= 7) { p.slots.push({ kind: "interrupted", what: "Answering \"any update?\"" }); continue; }

      const me = st[w];
      if (stage !== "look") {
        if (w === actor) {
          const kind: Kind = stage === "bug" ? "bug" : stage === "handover" ? "wait" : clash && stageLeft > changeMinutes(config) ? "clash" : "change";
          p.slots.push({ kind, what: { wait: "Deciding who makes the change", bug: "Reading the code to find the bug", clash: "Undoing two changes made at once", change: config.plan === "mitigate" ? "Rolling back the deploy" : "Shipping a fix" }[kind as "wait" | "bug" | "clash" | "change"] });
          stageLeft--;
        } else p.slots.push({ kind: clash && stage === "change" && w === (actor === 0 ? 1 : 0) ? "clash" : "wait", what: clash && stage === "change" ? "Also changing production" : "Standing by" });
        continue;
      }
      if (commander && !config.commanderDebugs && !orders) { p.slots.push({ kind: "wait", what: "Waiting for an assignment" }); continue; }
      if (me.left === 0) {
        let lead = -1;
        if (orders) {
          lead = LEADS.findIndex((_, i) => !claimed.has(i) && !cleared.has(i));
        } else if (me.next < LEADS.length) {
          lead = me.next; // nobody said what they are doing, so everyone walks the same list
          me.next = lead + 1;
        }
        if (lead < 0) { p.slots.push({ kind: "wait", what: "Standing by" }); continue; }
        me.lead = lead; me.left = LEADS[lead].minutes; me.first = !checkedOnce.has(lead);
        checkedOnce.add(lead); claimed.add(lead);
      }
      me.left--;
      p.slots.push({ kind: me.first ? "check" : "repeat", what: (me.first ? "Checking: " : "Checking again: ") + LEADS[me.lead].label });
      if (me.left === 0) {
        cleared.add(me.lead);
        if (me.lead === CULPRIT && found === null) found = t + 1;
      }
    }
    // Move the response along once the guilty change is known.
    if (stage === "look" && found !== null) {
      const ops = workers.findIndex((p) => p.role === "ops");
      const finder = st.findIndex((m) => m.lead === CULPRIT && m.left === 0);
      actor = ops >= 0 ? ops : finder;
      clash = ops < 0 && !commander && workers.length > 1;
      if (config.plan === "cause") { stage = "bug"; stageLeft = FIND_BUG; }
      else if (ops < 0 && commander) { stage = "handover"; stageLeft = HANDOVER; }
      else { stage = "change"; stageLeft = changeMinutes(config) + (clash ? CLASH : 0); }
    } else if (stage !== "look" && stageLeft === 0) {
      if (stage === "bug" && actorNeedsHandover()) { stage = "handover"; stageLeft = HANDOVER; }
      else if (stage === "bug" || stage === "handover") { stage = "change"; stageLeft = changeMinutes(config) + (clash ? CLASH : 0); }
      else { stage = "done"; mitigated = t + 1; }
    }
  }
  function actorNeedsHandover() { return !!commander && !workers.some((p) => p.role === "ops"); }

  const end = mitigated ?? HORIZON;
  // A communications lead writes early and often. A commander alone gets to it late.
  const [first, every] = comms ? [JOIN + 5, 15] : commander && !config.commanderDebugs ? [JOIN + 20, 30] : [Infinity, 1];
  const updates: number[] = [];
  for (let t = first; t < end; t += every) updates.push(t);
  const count = (k: Kind) => team.reduce((a, p) => a + p.slots.filter((s) => s.kind === k).length, 0);
  return { config, lanes: team, mitigated, found, updates, failed: end * FAILED_PER_MIN, repeated: count("repeat"), interrupted: count("interrupted"), clash };
}
const changeMinutes = (c: Config) => (c.plan === "mitigate" ? ROLLBACK : SHIP_FIX);

export const PRESETS: { id: string; label: string; roles: Role[] }[] = [
  { id: "none", label: "Five people, no roles", roles: ["debug", "debug", "debug", "debug", "debug"] },
  { id: "alone", label: "Ana alone", roles: ["debug", "off", "off", "off", "off"] },
  { id: "roles", label: "Three roles", roles: ["ops", "debug", "debug", "command", "comms"] },
];

export interface State { config: Config; prediction: string | null; runs: { id: number; run: Run }[]; dirty: boolean }
export type Action =
  | { type: "predict"; value: string }
  | { type: "preset"; id: string }
  | { type: "role"; person: number; role: Role }
  | { type: "plan"; plan: Plan }
  | { type: "commanderDebugs"; on: boolean }
  | { type: "run" }
  | { type: "reset" };

export const init = (): State => ({ config: { roles: [...PRESETS[0].roles], plan: "mitigate", commanderDebugs: false }, prediction: null, runs: [], dirty: true });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.runs.length ? s : { ...s, prediction: a.value };
    case "preset": {
      const p = PRESETS.find((x) => x.id === a.id);
      return p ? { ...s, dirty: true, config: { ...s.config, roles: [...p.roles] } } : s;
    }
    case "role": {
      // Command, operations and communication each have one holder: taking one frees it elsewhere.
      const single = a.role === "command" || a.role === "ops" || a.role === "comms";
      const roles = s.config.roles.map((r, i) => (i === a.person ? a.role : single && r === a.role ? "debug" : r));
      return { ...s, dirty: true, config: { ...s.config, roles } };
    }
    case "plan": return { ...s, dirty: true, config: { ...s.config, plan: a.plan } };
    case "commanderDebugs": return { ...s, dirty: true, config: { ...s.config, commanderDebugs: a.on } };
    case "run": return { ...s, dirty: false, runs: [{ id: (s.runs[0]?.id ?? 0) + 1, run: simulate(s.config) }, ...s.runs].slice(0, 6) };
    case "reset": return init();
  }
}

export function describe(c: Config): string {
  const on = c.roles.filter((r) => r !== "off").length;
  const named = (["command", "ops", "comms"] as Role[]).filter((r) => c.roles.includes(r)).map((r) => ROLE_NAME[r].toLowerCase());
  const who = on === 1 ? "1 person" : `${on} people`;
  return `${who}, ${named.length ? named.join(" + ") : "no roles"}${c.commanderDebugs && c.roles.includes("command") ? " (commander debugs)" : ""}, ${c.plan === "mitigate" ? "roll back first" : "find the bug first"}`;
}
/** A run with these roles is possible only when somebody can work on the problem. */
export const canRun = (c: Config) => c.roles.some((r) => r === "debug" || r === "ops") || (c.commanderDebugs && c.roles.includes("command"));
