// Five connections that time out, each for another reason.
//
// After this, the reader can answer: a new service times out on the database, what do I check? (The
// way there, the door, the way back, in this order.) And: what does opening the door to the world
// do? (It lets everybody in, and helps only if the door was the reason.)
//
// A small model: route tables with the most exact range winning, and rules by source and port. No
// packet is sent. Pure state + step, tested in tests/delivery-and-cloud-cloud-networks.test.ts.

export interface Route { to: string; via: string }
export interface Rule { from: string; port: number }
export interface Side { name: string; ip: string; routes: Route[]; rules: Rule[] | null }
export interface Net { from: Side; to: Side; port: number }
export interface Fix { id: string; label: string; apply: (n: Net) => Net; refused?: string }
export interface Case { id: string; title: string; net: Net; fixes: Fix[]; best: string; lesson: string }
export type Point = "there" | "door" | "back";
export interface Hop { point: Point; ok: boolean | null; text: string }

const num = (ip: string) => ip.split(".").reduce((n, p) => n * 256 + Number(p), 0);
const size = (range: string) => 2 ** (32 - Number(range.split("/")[1]));
export const inside = (ip: string, range: string) => Math.floor(num(ip) / size(range)) === Math.floor(num(range.split("/")[0]) / size(range));
export function next(routes: Route[], ip: string): Route | null {
  return routes.filter((r) => inside(ip, r.to)).sort((a, b) => size(a.to) - size(b.to))[0] ?? null;
}
const isPrivate = (ip: string) => ip.startsWith("10.");
/** The three points of the path. A later point is not reached once one has failed. */
export function path({ from, to, port }: Net): Hop[] {
  const out = next(from.routes, to.ip);
  let there = !!out, why = out ? `${out.to} goes to: ${out.via}` : `no route fits ${to.ip}`;
  if (out && out.via === "internet gateway" && isPrivate(from.ip) && !isPrivate(to.ip)) { there = false; why += ". The sender has no public address, so it is dropped"; }
  if (out && out.via === "local" && from.name.includes("other network")) { there = false; why = `${out.to} is local here, so the packet never leaves this network`; }
  const hops: Hop[] = [{ point: "there", ok: there, text: why }];
  const rule = to.rules?.find((r) => inside(from.ip, r.from) && r.port === port);
  hops.push({ point: "door", ok: !there ? null : to.rules === null || !!rule, text: to.rules === null ? "not ours, it lets us in" : rule ? `${rule.from} may use port ${port}` : `no rule for ${from.ip} on port ${port}` });
  const home = next(to.routes, from.ip), reached = there && hops[1].ok;
  hops.push({ point: "back", ok: !reached ? null : !!home, text: home ? `${home.to} goes to: ${home.via}` : `no route fits ${from.ip}` });
  return hops;
}
export const works = (n: Net) => path(n).every((h) => h.ok);
/** How many addresses the rules of the target let in. */
export const letIn = (n: Net) => (n.to.rules ?? []).reduce((sum, r) => sum + size(r.from), 0);

const LOCAL: Route = { to: "10.0.0.0/16", via: "local" };
const route = (side: "from" | "to", to: string, via: string) => (n: Net): Net => ({ ...n, [side]: { ...n[side], routes: [...n[side].routes, { to, via }] } });
const rule = (from: string) => (n: Net): Net => ({ ...n, to: { ...n.to, rules: [...(n.to.rules ?? []), { from, port: n.port }] } });
const DB = (routes: Route[], rules: Rule[]): Side => ({ name: "Database, data subnet", ip: "10.0.3.30", routes, rules });
const WORLD = "0.0.0.0/0";

export const CASES: Case[] = [
  { id: "report", title: "The report job cannot reach the database", port: 5432, best: "back", lesson: "The question arrived, and the answer did not know the way.",
    from: { name: "Report job, reports network", ip: "10.1.4.40", routes: [{ to: "10.1.0.0/16", via: "local" }, { to: "10.0.0.0/16", via: "peering" }], rules: null }, to: DB([LOCAL], [{ from: "10.1.4.0/24", port: 5432 }]),
    fixes: [{ id: "world", label: "Let the whole world in on 5432", apply: rule(WORLD) }, { id: "back", label: "Data subnet: route 10.1.4.0/24 to the peering", apply: route("to", "10.1.4.0/24", "peering") }, { id: "nat", label: "Reports: route 0.0.0.0/0 to the translation gateway", apply: route("from", WORLD, "translation gateway") }] },
  { id: "app", title: "The app cannot reach the database", port: 5432, best: "app", lesson: "The door was closed for the app. Two rules open it, and one of them opens it for everybody.",
    from: { name: "App, app subnet", ip: "10.0.2.20", routes: [LOCAL], rules: null }, to: DB([LOCAL], [{ from: "10.0.1.0/24", port: 5432 }]),
    fixes: [{ id: "world", label: "Let the whole world in on 5432", apply: rule(WORLD) }, { id: "app", label: "Let 10.0.2.0/24 in on 5432", apply: rule("10.0.2.0/24") }, { id: "route", label: "App subnet: route 0.0.0.0/0 to the translation gateway", apply: route("from", WORLD, "translation gateway") }] },
  { id: "pay", title: "The app cannot reach the payment provider", port: 443, best: "nat", lesson: "A private machine needs somebody with a public address to ask for it.",
    from: { name: "App, app subnet", ip: "10.0.2.20", routes: [LOCAL], rules: null }, to: { name: "Payment provider", ip: "198.51.100.5", routes: [{ to: WORLD, via: "internet" }], rules: null },
    fixes: [{ id: "igw", label: "App subnet: route 0.0.0.0/0 to the internet gateway", apply: route("from", WORLD, "internet gateway") }, { id: "nat", label: "App subnet: route 0.0.0.0/0 to the translation gateway", apply: route("from", WORLD, "translation gateway") }] },
  { id: "web", title: "Customers cannot reach the load balancer", port: 443, best: "igw", lesson: "The subnet was called public, and it had no public route. This one route is what makes it public.",
    from: { name: "Customer", ip: "203.0.113.7", routes: [{ to: WORLD, via: "internet" }], rules: null }, to: { name: "Load balancer, subnet \"public\"", ip: "10.0.1.10", routes: [LOCAL], rules: [{ from: WORLD, port: 443 }] },
    fixes: [{ id: "all", label: "Add the same rule once more, to be sure", apply: rule(WORLD) }, { id: "igw", label: "Public subnet: route 0.0.0.0/0 to the internet gateway", apply: route("to", WORLD, "internet gateway") }] },
  { id: "merge", title: "The bought company cannot reach the database", port: 5432, best: "renumber", lesson: "The same address means two machines. No route and no rule can repair that.",
    from: { name: "Stock system, other network", ip: "10.0.7.12", routes: [LOCAL], rules: null }, to: DB([LOCAL], [{ from: "10.0.7.0/24", port: 5432 }]),
    fixes: [{ id: "world", label: "Let the whole world in on 5432", apply: rule(WORLD) }, { id: "peer", label: "Join the two networks", apply: (n: Net) => n, refused: "The cloud refuses to join them, because both use 10.0.0.0/16." },
      { id: "renumber", label: "Move their system to 10.7.0.0/16, then join", apply: (n: Net) => ({ ...n, from: { name: "Stock system, new range", ip: "10.7.7.12", routes: [{ to: "10.7.0.0/16", via: "local" }, { to: "10.0.0.0/16", via: "peering" }], rules: null }, to: DB([LOCAL, { to: "10.7.7.0/24", via: "peering" }], [{ from: "10.7.7.0/24", port: 5432 }]) }) }] },
].map(({ from, to, port, ...c }) => ({ ...c, net: { from, to, port } })) as Case[];

export interface State { at: number; fix: Record<string, string | undefined>; tries: number; wideTried: boolean }
export type Action = { type: "case"; value: number } | { type: "fix"; id: string } | { type: "undo" } | { type: "reset" };
export const init = (): State => ({ at: 0, fix: {}, tries: 0, wideTried: false });
export function current(s: State, i = s.at): Net {
  const c = CASES[i], f = c.fixes.find((x) => x.id === s.fix[c.id]);
  return f ? f.apply(c.net) : c.net;
}
export const solved = (s: State) => CASES.filter((_, i) => works(current(s, i))).length;
/** Addresses that your repairs let in, beyond those that were let in before. */
export const extraOpen = (s: State) => CASES.reduce((n, c, i) => n + Math.max(0, letIn(current(s, i)) - letIn(c.net)), 0);
export function step(s: State, a: Action): State {
  const c = CASES[s.at];
  switch (a.type) {
    case "reset": return init();
    case "case": return { ...s, at: a.value };
    case "undo": return { ...s, fix: { ...s.fix, [c.id]: undefined } };
    case "fix": return { ...s, fix: { ...s.fix, [c.id]: a.id }, tries: s.tries + 1, wideTried: s.wideTried || (c.id === "report" && a.id === "world") };
  }
}
