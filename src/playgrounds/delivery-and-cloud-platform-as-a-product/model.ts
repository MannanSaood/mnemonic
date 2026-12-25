// The way of a new service to its first release, in hours of work and hours of waiting.
//
// After this, the reader can answer: where does the time go in my company? Which improvement
// should a platform team build first? And what does it cost a team if there is no way out?
//
// A small model in working hours, eight to a day. The start values are examples and can be
// changed. Pure state + step, tested in tests/delivery-and-cloud-platform-as-a-product.test.ts.

export type StepId = "find" | "repo" | "db" | "net" | "secrets" | "watch";
export interface Time { work: number; wait: number }
export type Times = Record<StepId, Time>;
export const STEPS: { id: StepId; name: string }[] = [
  { id: "find", name: "Find out how it is done here" }, { id: "repo", name: "Repository and pipeline" }, { id: "db", name: "Get a database" },
  { id: "net", name: "Get a network opening" }, { id: "secrets", name: "Get passwords and access" }, { id: "watch", name: "Dashboard and alerts" },
];
export const EXAMPLE: Times = { find: { work: 4, wait: 8 }, repo: { work: 8, wait: 0 }, db: { work: 1, wait: 24 }, net: { work: 1, wait: 8 }, secrets: { work: 1, wait: 4 }, watch: { work: 6, wait: 0 } };

export type ThingId = "portal" | "page" | "template" | "database" | "rules" | "access";
export interface Thing { id: ThingId; name: string; weeks: number; text: string; after: Partial<Times> }
/** What a step takes once the thing exists. A step never gets slower than it was. */
export const THINGS: Thing[] = [
  { id: "portal", name: "A portal with buttons", weeks: 10, text: "All tools in one place. Each button opens the same ticket as before.", after: { find: { work: 2, wait: 4 } } },
  { id: "page", name: "A page: how to start here", weeks: 1, text: "Six steps, with links and names, kept up to date.", after: { find: { work: 1, wait: 0 } } },
  { id: "template", name: "A template with pipeline and dashboard", weeks: 2, text: "A service that runs from the first minute.", after: { repo: { work: 1, wait: 0 }, watch: { work: 1, wait: 0 } } },
  { id: "database", name: "Databases without a ticket", weeks: 3, text: "Two lines in a file. The rules of the experts are built in.", after: { db: { work: 0.5, wait: 0 } } },
  { id: "rules", name: "Openings as reviewed code", weeks: 2, text: "A change in Git, checked by a rule.", after: { net: { work: 0.5, wait: 1 } } },
  { id: "access", name: "Access by role", weeks: 2, text: "The service gets an identity, and no password is needed.", after: { secrets: { work: 0.5, wait: 0 } } },
];
export const SLOTS = 3, DAY = 8;

export interface State { times: Times; built: ThingId[]; wayOut: boolean; services: number; special: number; triedPortal: boolean }
export type Action =
  | { type: "build"; id: ThingId }
  | { type: "wayOut"; on: boolean }
  | { type: "time"; id: StepId; key: keyof Time; value: number }
  | { type: "number"; key: "services" | "special"; value: number }
  | { type: "reset" };
export const init = (): State => ({ times: EXAMPLE, built: [], wayOut: true, services: 12, special: 2, triedPortal: false });

export function now(s: State, id: StepId): Time {
  return THINGS.filter((t) => s.built.includes(t.id) && t.after[id]).reduce<Time>((a, t) => {
    const b = t.after[id] as Time;
    return { work: Math.min(a.work, b.work), wait: Math.min(a.wait, b.wait) };
  }, s.times[id]);
}
export const sum = (t: Time) => t.work + t.wait;
/** Working hours until the first release, for a team that takes the path. */
export const hours = (s: State) => STEPS.reduce((n, x) => n + sum(now(s, x.id)), 0);
export const hoursBefore = (s: State) => hours({ ...s, built: [] });
export const weeks = (s: State) => THINGS.reduce((n, t) => n + (s.built.includes(t.id) ? t.weeks : 0), 0);
/** A team with one special need: its longest step stays as it was before the platform, or everything does. */
export function specialHours(s: State): number {
  if (!s.wayOut) return hoursBefore(s);
  const longest = STEPS.reduce((a, b) => (sum(s.times[b.id]) > sum(s.times[a.id]) ? b : a));
  return hours(s) - sum(now(s, longest.id)) + sum(s.times[longest.id]);
}
/** Hours that all new services of a year save together. */
export const savedPerYear = (s: State) => (s.services - s.special) * (hoursBefore(s) - hours(s)) + s.special * (hoursBefore(s) - specialHours(s));
/** The set of at most three things that gives the shortest way. */
export function best(s: State): ThingId[] {
  let top: ThingId[] = [];
  for (const a of THINGS) for (const b of THINGS) for (const c of THINGS) {
    const built = [...new Set([a.id, b.id, c.id])];
    if (hours({ ...s, built }) < hours({ ...s, built: top })) top = built;
  }
  return top;
}

const clean = (n: number, max: number) => (Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : 0);
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "wayOut": return { ...s, wayOut: a.on };
    case "time": return { ...s, times: { ...s.times, [a.id]: { ...s.times[a.id], [a.key]: clean(a.value, 1000) } } };
    case "number": {
      const n = { ...s, [a.key]: Math.round(clean(a.value, 1000)) };
      return { ...n, special: Math.min(n.special, n.services) };
    }
    case "build": {
      if (s.built.includes(a.id)) return { ...s, built: s.built.filter((x) => x !== a.id) };
      if (s.built.length >= SLOTS) return s;
      return { ...s, built: [...s.built, a.id], triedPortal: s.triedPortal || a.id === "portal" };
    }
  }
}
